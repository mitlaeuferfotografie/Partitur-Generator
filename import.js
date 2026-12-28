// Baut aus einem eingefügten Liedtext (mit oder ohne Akkorde) ein ganzes Lied:
// Abschnitte, Ablauf, Silbenverteilung und Boomwhacker-Töne zu den Akkorden.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  // --- Akkorde ---------------------------------------------------------------

  const AKKORD = /^([A-H])(#|♯|b|♭|is|es|s(?!us))?((?:maj|min|mi|dim|aug|sus|add|m|M|°|ø|\+|-|\d|[#b](?=\d)|\(|\))*)(?:\/[A-H](?:#|♯|b|♭|is|es|s)?)?$/;
  const HALBTON = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11 };
  const FUELLZEICHEN = /^(\|+|:\|+|\|+:|[-–/%.]+|N\.?C\.?|\(?x?\d+x?\)?)$/i;

  function leseAkkord(text, deutsch) {
    const m = AKKORD.exec(text);
    if (!m) return null;
    let grund = m[1] === "B" ? (deutsch ? 10 : 11) : HALBTON[m[1]];
    if (/^(#|♯|is)$/.test(m[2] || "")) grund += 1;
    // "Bb" ist auch in deutschen Texten eindeutig der Ton B.
    else if (m[2]) grund = m[1] === "B" ? 10 : grund - 1;
    const art = m[3];
    let terz = 4, quinte = 7;
    if (/^(m(?!aj)|min|mi|-)/.test(art)) terz = 3;
    if (/dim|°|ø/.test(art)) { terz = 3; quinte = 6; }
    if (/aug|\+/.test(art)) quinte = 8;
    if (/sus2/.test(art)) terz = 2;
    else if (/sus/.test(art)) terz = 5;
    return { name: text, zusatz: art, grund: (grund + 12) % 12, toene: [0, terz, quinte] };
  }

  function istAkkordzeile(zeile) {
    const woerter = zeile.trim().split(/\s+/).filter(function (w) { return !FUELLZEICHEN.test(w); });
    if (!woerter.length) return /\|.*(%|N\.?C\.?)/i.test(zeile); // "| % | N.C. |" sind auch Takte
    return woerter.length > 0 && woerter.every(function (w) { return AKKORD.test(w.replace(/^\||\|$/g, "")); });
  }

  // Mit Taktstrichen ("| C | G Am |") ist die Länge eindeutig: ein Feld = ein Takt.
  // "%" lässt den Akkord weiterklingen, "N.C." heißt: hier spielt niemand.
  function leseAkkordzeile(zeile, deutsch) {
    const felder = zeile.split(/[|:]+/).map(function (feld) {
      const akkorde = feld.trim().split(/\s+/).map(function (w) {
        return /^N\.?C\.?$/i.test(w) ? { pause: true } : leseAkkord(w, deutsch);
      }).filter(Boolean);
      akkorde.takt = akkorde.length > 0 || /%/.test(feld);
      return akkorde;
    });
    if (!zeile.includes("|")) return { akkorde: felder.flat().filter(function (a) { return !a.pause; }), felder: null };
    const gefuellt = felder.filter(function (f) { return f.takt; });
    return { akkorde: gefuellt.flat(), felder: gefuellt };
  }

  // --- Abschnitte --------------------------------------------------------------

  const KOPFWORTE = [
    ["Zwischenteil", "pre-?chorus|vor-?refrain|bridge|zwischenteil|zwischenspiel|interlude|instrumental|solo|c-teil|break"],
    ["Refrain", "refrain|ref\\.?|chorus|kehrvers|hook"],
    ["Strophe", "strophe|str\\.|verse|vers"],
    ["Intro", "intro|vorspiel|einleitung"],
    ["Outro", "outro|nachspiel|coda|schluss|ending"]
  ].map(function (p) {
    return { typ: p[0], muster: new RegExp("^(?:(\\d+)\\.?\\s*)?(?:" + p[1] + ")\\s*(\\d+)?\\s*(?:\\(?\\s*(?:x\\s*\\d+|\\d+\\s*x)\\s*\\)?)?\\s*(:.*)?$", "i") };
  });

  // Angaben über dem Lied, die nicht gesungen werden: „Key: C“, „Capo 2“, Griffbilder wie „Am x02210“
  const ANGABE = /^(?:(?:tuning|stimmung|key|tonart|tempo|bpm|difficulty|schwierigkeit|author|autor|strumming|schlagmuster|artist|interpret|album|taktart|time signature)\s*[:=]|(?:capo|kapo|kapodaster)\b\s*(?:[:=]|\d|no\b|kein)|[A-H]\S{0,7}\s*[:=]?\s*[x\d]{6}$)/i;
  const AKKORDLISTE = /^\[?(?:chords(?: used)?|chord diagrams|akkorde|griffe|verwendete akkorde)\]?\s*:?$/i;

  // „x2“, „(2x)“ oder „[x2]“ am Zeilenende: { zeile ohne den Zusatz, mal }
  function leseMal(zeile) {
    const m = /(^|[\s|\]])(?:\((?:x ?(\d)|(\d) ?x)\)|\[(?:x ?(\d)|(\d) ?x)\]|(?:x ?(\d)|(\d) ?x))\s*$/i.exec(zeile);
    const mal = m ? Number(m.slice(2).find(Boolean)) : 1;
    return mal > 1 ? { zeile: zeile.slice(0, m.index) + m[1], mal: mal } : { zeile: zeile, mal: 1 };
  }

  function leseKopf(zeile) {
    const roh = zeile.trim();
    const geklammert = /^[[(].*[\])]:?$/.test(roh);
    const text = geklammert ? roh.replace(/^[[(]|[\])]:?$/g, "").trim() : roh;
    for (const k of KOPFWORTE) {
      const m = k.muster.exec(text);
      if (m) return { typ: k.typ, rest: geklammert ? "" : (m[3] || "").slice(1).trim(), mal: leseMal(text.slice(0, text.length - (m[3] || "").length)).mal };
    }
    const nummer = /^\d+[.)]\s*(.*)$/.exec(roh);
    return nummer ? { typ: "Strophe", rest: nummer[1] } : null;
  }

  function leseDirektive(zeile) {
    const m = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i.exec(zeile.trim());
    if (!m) return null;
    const name = m[1].toLowerCase(), wert = m[2] || "";
    if (name === "title" || name === "t") return { titel: wert };
    if (name === "soc" || name === "start_of_chorus" || name === "chorus") return { kopf: { typ: "Refrain", rest: "" } };
    if (name === "sov" || name === "start_of_verse") return { kopf: { typ: "Strophe", rest: "" } };
    if (name === "sob" || name === "start_of_bridge") return { kopf: { typ: "Zwischenteil", rest: "" } };
    if (name === "comment" || name === "c") return { kopf: leseKopf(wert) };
    return {};
  }

  // Steht nirgends ein H, ist „B“ mehrdeutig: deutsch der Ton unter dem H, englisch das H selbst.
  // Dann entscheidet, was besser zur Tonart passt: in F-Dur das deutsche B, in E-Dur das H.
  function klingtNachB(akkordtext) {
    if (!/(^|[\s|/])B(?!b|♭)/.test(akkordtext) || /(^|[\s|/])(Bb|B♭)/.test(akkordtext)) return false;
    const H = PG.Harmonie;
    const passt = [false, true].map(function (deutsch) {
      const akkorde = akkordtext.split(/[\s|:]+/).map(function (w) { return leseAkkord(w, deutsch); }).filter(Boolean)
        .map(function (a) { return { grund: a.grund, art: H.artVon(a), gewicht: 1 }; });
      return H.passung(akkorde, H.tonartAus(akkorde));
    });
    return passt[1] > passt[0];
  }

  function zerlege(text) {
    const zeilen = text.replace(/\r/g, "").replace(/\u00a0/g, " ").split("\n");
    const akkordtext = zeilen.filter(istAkkordzeile).join(" ") + " " + (text.match(/\[[^\]\n]+\]/g) || []).join(" ").replace(/[[\]]/g, " ");
    const deutsch = /(^|[\s|/])H(?=[m\d\s|/]|$)/.test(akkordtext) || klingtNachB(akkordtext);

    let titel = "";
    let hatKoepfe = false;
    let abschnitt = null;
    let wartend = null; // Akkordzeile, die zur nächsten Textzeile gehört
    const abschnitte = [];

    function akkordeAblegen() {
      if (!wartend) return;
      const zeile = { text: "", akkorde: wartend.akkorde, felder: wartend.felder }, mal = wartend.mal;
      wartend = null;
      zeileAblegen(zeile, mal);
    }
    function neuerAbschnitt(typ) {
      akkordeAblegen();
      abschnitt = { typ: typ, zeilen: [] };
      abschnitte.push(abschnitt);
    }
    function zeileAblegen(zeile, mal) {
      if (!abschnitt) neuerAbschnitt(null);
      for (let i = 0; i < mal; i++) abschnitt.zeilen.push(zeile);
    }
    function lies(ganz) {
      const wdh = leseMal(ganz), zeile = wdh.zeile;
      if (!zeile.trim()) { // „x2“ in einer eigenen Zeile wiederholt den Abschnitt
        akkordeAblegen();
        if (abschnitt) abschnitt.mal = wdh.mal;
        return;
      }
      if (istAkkordzeile(zeile)) {
        akkordeAblegen();
        wartend = leseAkkordzeile(zeile, deutsch);
        wartend.mal = wdh.mal;
        return;
      }
      const inline = [];
      const rein = zeile.replace(/\[([^\]]+)\]/g, function (ganz, inhalt) {
        const akkord = leseAkkord(inhalt.trim(), deutsch);
        if (akkord) inline.push(akkord);
        return akkord ? "" : ganz;
      }).trim();
      const quelle = inline.length ? { akkorde: inline, felder: null, mal: 1 } : wartend || { akkorde: [], felder: null, mal: 1 };
      if (inline.length) akkordeAblegen();
      wartend = null;
      zeileAblegen({ text: rein, akkorde: quelle.akkorde, felder: quelle.felder }, Math.max(wdh.mal, quelle.mal));
    }

    hatKoepfe = zeilen.some(function (z) {
      const d = leseDirektive(z);
      return d ? !!d.kopf : !!leseKopf(leseMal(z).zeile);
    });
    let inListe = false; // Akkordübersicht über dem Lied, sie endet mit der Leerzeile nach den Akkorden

    zeilen.forEach(function (zeile) {
      if (/^[eBGDAEH]\|[-\d]/.test(zeile.trim())) return; // Gitarrentabulatur
      if (ANGABE.test(zeile.trim())) return;
      if (AKKORDLISTE.test(zeile.trim())) { inListe = "leer"; return; }
      if (inListe) {
        if (istAkkordzeile(zeile)) { inListe = "voll"; return; }
        if (!zeile.trim() && inListe === "leer") return;
        inListe = false;
      }
      if (!zeile.trim()) {
        akkordeAblegen();
        if (!hatKoepfe) abschnitt = null;
        return;
      }
      const direktive = leseDirektive(zeile);
      if (direktive) {
        if (direktive.titel) titel = direktive.titel;
        if (direktive.kopf) neuerAbschnitt(direktive.kopf.typ);
        return;
      }
      const wdh = leseMal(zeile), kopf = leseKopf(wdh.zeile);
      if (kopf) {
        neuerAbschnitt(kopf.typ);
        if (kopf.rest) lies(wdh.mal > 1 ? kopf.rest + " x" + wdh.mal : kopf.rest);
        abschnitt.mal = Math.max(kopf.mal || 1, kopf.rest ? 1 : wdh.mal);
        return;
      }
      lies(zeile);
    });
    akkordeAblegen();

    // Ein kurzer Vorspann ohne Akkorde vor dem ersten Abschnitt ist Titel (und Interpret).
    const erster = abschnitte[0];
    if (erster && !erster.typ && abschnitte.length > 1 && erster.zeilen.length <= (hatKoepfe ? 3 : 1) &&
        erster.zeilen.every(function (z) { return z.text && !z.akkorde.length; })) {
      titel = titel || erster.zeilen[0].text.replace(/^titel:\s*/i, "").replace(/\s+(?:chords|tabs?|akkorde)(?:\s+(?:by|von)\s.*)?$/i, "");
      abschnitte.shift();
    }
    typenRaten(abschnitte);
    return { titel: titel, abschnitte: abschnitte.flatMap(function (a) { return new Array(a.mal || 1).fill(a); }) };
  }

  function textSchluessel(abschnitt) {
    return abschnitt.zeilen.map(function (z) { return z.text.toLowerCase().replace(/[^a-zäöüß0-9]+/g, ""); }).join("|");
  }

  // Ohne Überschriften gilt: gleicher Text mehrfach = Refrain, sonst Strophe.
  function typenRaten(abschnitte) {
    const anzahl = {};
    abschnitte.forEach(function (a) {
      const k = textSchluessel(a);
      anzahl[k] = (anzahl[k] || 0) + 1;
    });
    abschnitte.forEach(function (a, i) {
      if (a.typ) return;
      const hatText = a.zeilen.some(function (z) { return z.text; });
      if (!hatText) a.typ = i === 0 ? "Intro" : i === abschnitte.length - 1 ? "Outro" : "Zwischenteil";
      else a.typ = anzahl[textSchluessel(a)] > 1 ? "Refrain" : "Strophe";
    });
  }

  // --- Lied bauen ---------------------------------------------------------------

  function takteProZeileSchaetzen(abschnitte) {
    const anzahlen = abschnitte.flatMap(function (a) { return a.zeilen; })
      .filter(function (z) { return z.text && z.akkorde.length; })
      .map(function (z) { return z.akkorde.length; })
      .sort(function (a, b) { return a - b; });
    return anzahlen.length && anzahlen[Math.floor(anzahlen.length / 2)] >= 3 ? 4 : 2;
  }

  // Akkordbeginn je Schlag einer Zeile: { schlag: akkord }
  function akkordPlan(zeile, takte, vpt) {
    const plan = {};
    if (zeile.felder) {
      zeile.felder.forEach(function (feld, t) {
        feld.forEach(function (akkord, k) { plan[t * vpt + Math.floor(k * vpt / feld.length)] = akkord; });
      });
      return plan;
    }
    const n = zeile.akkorde.length;
    const einzeln = 2 * takte - n; // so viele Takte haben nur einen Akkord, die hinteren teilen sich zwei
    zeile.akkorde.forEach(function (akkord, k) {
      let schlag;
      if (n <= takte) schlag = Math.floor(k * takte / n) * vpt;
      else if (n > 2 * takte) schlag = Math.floor(k * takte * vpt / n);
      else if (k < einzeln) schlag = k * vpt;
      else schlag = (einzeln + Math.floor((k - einzeln) / 2)) * vpt + ((k - einzeln) % 2) * Math.ceil(vpt / 2);
      plan[schlag] = akkord;
    });
    return plan;
  }

  const RHYTHMUS = {
    eins: function (schlag) { return schlag === 0; },
    halbe: function (schlag, vpt) { return schlag % (PG.Model.taktMitte(vpt) || vpt) === 0; },
    alle: function () { return true; }
  };

  // optionen: { titel, taktart, takteProZeile (0 = automatisch), stimmen: "grundton"|"dreiklang", rhythmus, transponieren }
  function bauen(text, optionen) {
    const M = PG.Model;
    const gelesen = zerlege(text);
    const lied = M.neuesLied();
    const vpt = M.viertelProTakt(optionen.taktart);
    const proZeile = optionen.takteProZeile || takteProZeileSchaetzen(gelesen.abschnitte);
    const spielt = RHYTHMUS[optionen.rhythmus];

    lied.titel = optionen.titel || gelesen.titel;
    M.taktartSetzen(lied, optionen.taktart); // stellt für 6/8 auch Tempo und Takte pro Zeile um
    if (optionen.stimmen === "dreiklang") {
      lied.stimmen = ["Grundton", "Terz", "Quinte"].map(function (name) {
        const s = M.neueStimme("boomwhacker");
        s.name = name;
        return s;
      });
    }

    const vorlagen = {}; // letzter Abschnitt je Typ, von dem Akkorde übernommen werden können
    const letzter = {};
    const toene = new Set();
    const akkordnamen = new Set();
    const uebersicht = [];

    gelesen.abschnitte.forEach(function (a) {
      // "Refrain" ohne Text darunter meint den schon bekannten Refrain.
      if (!a.zeilen.length && letzter[a.typ]) {
        lied.ablauf.push({ id: M.neueId("ablauf"), bausteinId: letzter[a.typ].id, textIndex: letzter[a.typ].texte.length ? 0 : null });
        uebersicht.push({ name: M.abschnittName(letzter[a.typ], 0), takte: letzter[a.typ].laengeTakte, wiederholt: true });
        return;
      }

      const hatAkkorde = a.zeilen.some(function (z) { return z.akkorde.length; });
      const vorlage = vorlagen[a.typ];
      if (!hatAkkorde && vorlage && vorlage.length === a.zeilen.length) {
        a.zeilen.forEach(function (z, i) { z.akkorde = vorlage[i].akkorde; z.felder = vorlage[i].felder; });
      }
      if (hatAkkorde) vorlagen[a.typ] = a.zeilen;

      let start = 0;
      let klingt = null;
      const schlaege = [], klang = []; // klang: der Akkord jedes Schlags, auch wenn niemand anschlägt
      const textzeilen = [];
      a.zeilen.forEach(function (z) {
        const takte = z.felder ? z.felder.length : z.text ? proZeile : Math.max(1, z.akkorde.length);
        const plan = akkordPlan(z, takte, vpt);
        for (let i = 0; i < takte * vpt; i++) {
          if (plan[i]) klingt = plan[i].pause ? null : plan[i];
          klang.push(klingt && Object.assign({}, klingt, { grund: (klingt.grund + optionen.transponieren + 24) % 12 }));
          schlaege.push(klingt && (plan[i] || spielt(i % vpt, vpt)) ? klingt : null);
        }
        if (z.text) textzeilen.push({ text: z.text, start: start, laenge: takte * vpt });
        start += takte * vpt;
      });

      const laengeTakte = Math.min(PG.MAX_TAKTE, start / vpt || 4);
      const folge = schlaege.map(function (s) { return s ? s.grund + ":" + s.toene.join(",") : "-"; }).join(" ");
      const silben = M.silbenAusZeilen(textzeilen);
      let b = lied.bausteine.find(function (x) { return x.typ === a.typ && x.laengeTakte === laengeTakte && x._folge === folge; });
      const bekannt = !!b;
      if (!b) {
        b = {
          id: M.neueId("baustein"), typ: a.typ, name: a.typ, laengeTakte: laengeTakte,
          laengeViertel: laengeTakte * vpt, texte: [], zellen: {}, _folge: folge
        };
        if (klang.some(Boolean)) b.akkorde = PG.Harmonie.alsTakte(klang.slice(0, laengeTakte * vpt), vpt, 0);
        lied.stimmen.forEach(function (s, nr) {
          b.zellen[s.id] = schlaege.map(function (akkord) {
            if (!akkord) return null;
            const ton = PG.NOTENREIHE[(akkord.grund + akkord.toene[nr] + optionen.transponieren + 24) % 12];
            toene.add(ton);
            akkordnamen.add(akkord.name);
            return { anschlag: ton, stopp: false };
          });
        });
        lied.bausteine.push(b);
      }

      let textIndex = null;
      if (silben.length) {
        const alsText = JSON.stringify(silben);
        textIndex = b.texte.findIndex(function (t) { return JSON.stringify(t.silben) === alsText; });
        if (textIndex < 0) {
          const nr = 1 + lied.bausteine.reduce(function (n, x) { return n + (x.typ === a.typ ? x.texte.length : 0); }, 0);
          textIndex = b.texte.length;
          b.texte.push({ label: a.typ === "Strophe" ? "Strophe " + nr : nr > 1 ? a.typ + " " + nr : a.typ, silben: silben });
        }
      }
      lied.ablauf.push({ id: M.neueId("ablauf"), bausteinId: b.id, textIndex: textIndex });
      letzter[a.typ] = b;
      uebersicht.push({ name: M.abschnittName(b, textIndex), takte: laengeTakte, wiederholt: bekannt });
    });

    // Gleiche Namen unterscheidbar machen, z. B. zwei verschiedene Zwischenteile.
    PG.TYPEN.forEach(function (typ) {
      const gleiche = lied.bausteine.filter(function (b) { return b.typ === typ; });
      if (gleiche.length > 1) gleiche.forEach(function (b, i) { b.name = typ + " " + "ABCDEFGHIJ".charAt(i); });
    });
    lied.bausteine.forEach(function (b) { delete b._folge; });
    M.syncZellen(lied);
    // Akkordnamen erst jetzt passend zur Tonart schreiben, sie steht nach allen Abschnitten fest.
    const tonart = PG.Harmonie.tonartVon(lied);
    lied.bausteine.forEach(function (b) {
      if (b.akkorde) b.akkorde = PG.Harmonie.alsTakte(PG.Harmonie.ausTakten(b.akkorde, b.laengeTakte, vpt), vpt, tonart);
    });

    return {
      lied: lied,
      uebersicht: uebersicht,
      akkorde: Array.from(akkordnamen),
      toene: PG.NOTENREIHE.filter(function (t) { return toene.has(t); }),
      takteProZeile: proZeile
    };
  }

  // Rückt die Silben eines gebauten Lieds auf die Schläge, auf denen sie gesungen werden.
  // woerter: [{ text, schlag }] ab Takt 1. Geänderte Wörter werden dazwischen verteilt.
  function silbenSetzen(lied, woerter) {
    const M = PG.Model, erledigt = new Set();
    const rein = function (t) { return t.toLowerCase().replace(/[^a-zäöüß0-9]/g, ""); };
    let start = 0;
    M.zeitachse(lied).forEach(function (e) {
      const b = e.baustein, von = start, text = b.texte[e.textIndex];
      start += b.laengeViertel;
      if (!text || erledigt.has(text)) return;
      erledigt.add(text);
      const gehoert = woerter.filter(function (w) { return w.schlag >= von && w.schlag < start; });
      const gruppen = [];
      text.silben.forEach(function (s, i) {
        if (i && text.silben[i - 1].text.endsWith("-")) gruppen[gruppen.length - 1].push(s);
        else gruppen.push([s]);
      });
      const namen = gruppen.map(function (g) { return rein(g.map(function (s) { return s.text; }).join("")); });
      const n = namen.length, m = gehoert.length;
      const laenge = Array.from({ length: n + 1 }, function () { return new Int32Array(m + 1); });
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
        laenge[i][j] = namen[i] === rein(gehoert[j].text) ? laenge[i + 1][j + 1] + 1 : Math.max(laenge[i + 1][j], laenge[i][j + 1]);
      }
      const ort = new Array(n).fill(null);
      for (let i = 0, j = 0; i < n && j < m;) {
        if (namen[i] === rein(gehoert[j].text)) { ort[i++] = gehoert[j++].schlag - von; }
        else if (laenge[i + 1][j] >= laenge[i][j + 1]) i++;
        else j++;
      }
      if (ort.every(function (o) { return o === null; })) return;
      for (let i = 0; i < n; i++) {
        if (ort[i] !== null) continue;
        let ende = i;
        while (ende < n && ort[ende] === null) ende++;
        const a = i ? ort[i - 1] : Math.max(0, ort[ende] - (ende - i)), z = ende < n ? ort[ende] : b.laengeViertel;
        const teile = ende - i + (i ? 1 : 0);
        for (let k = i; k < ende; k++) ort[k] = a + (z - a) * (k - i + (i ? 1 : 0)) / teile;
      }
      gruppen.forEach(function (g, i) {
        const platz = (i + 1 < n ? ort[i + 1] : b.laengeViertel) - ort[i];
        const schritt = Math.min(1, platz / g.length);
        g.forEach(function (s, k) { s.position = Math.round(Math.min(b.laengeViertel - 0.1, ort[i] + k * schritt) * 100) / 100; });
      });
    });
  }

  PG.Import = { istAkkordzeile: istAkkordzeile, silbenSetzen: silbenSetzen, bauen: bauen, zerlege: zerlege, leseAkkord: leseAkkord };
})();
