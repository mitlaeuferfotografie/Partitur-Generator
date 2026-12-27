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
    return { name: text, grund: (grund + 12) % 12, toene: [0, terz, quinte] };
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

  function leseKopf(zeile) {
    const roh = zeile.trim();
    const geklammert = /^[[(].*[\])]:?$/.test(roh);
    const text = geklammert ? roh.replace(/^[[(]|[\])]:?$/g, "").trim() : roh;
    for (const k of KOPFWORTE) {
      const m = k.muster.exec(text);
      if (m) return { typ: k.typ, rest: geklammert ? "" : (m[3] || "").slice(1).trim() };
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

  function zerlege(text) {
    const zeilen = text.replace(/\r/g, "").replace(/\u00a0/g, " ").split("\n");
    const akkordtext = zeilen.filter(istAkkordzeile).join(" ") + " " + (text.match(/\[[^\]\n]+\]/g) || []).join(" ").replace(/[[\]]/g, " ");
    const deutsch = /(^|[\s|/])H(?=[m\d\s|/]|$)/.test(akkordtext);

    let titel = "";
    let hatKoepfe = false;
    let abschnitt = null;
    let wartend = null; // Akkordzeile, die zur nächsten Textzeile gehört
    const abschnitte = [];

    function akkordeAblegen() {
      if (!wartend) return;
      const zeile = { text: "", akkorde: wartend.akkorde, felder: wartend.felder };
      wartend = null;
      zeileAblegen(zeile);
    }
    function neuerAbschnitt(typ) {
      akkordeAblegen();
      abschnitt = { typ: typ, zeilen: [] };
      abschnitte.push(abschnitt);
    }
    function zeileAblegen(zeile) {
      if (!abschnitt) neuerAbschnitt(null);
      abschnitt.zeilen.push(zeile);
    }
    function lies(zeile) {
      if (istAkkordzeile(zeile)) {
        akkordeAblegen();
        wartend = leseAkkordzeile(zeile, deutsch);
        return;
      }
      const inline = [];
      const rein = zeile.replace(/\[([^\]]+)\]/g, function (ganz, inhalt) {
        const akkord = leseAkkord(inhalt.trim(), deutsch);
        if (akkord) inline.push(akkord);
        return akkord ? "" : ganz;
      }).trim();
      const quelle = inline.length ? { akkorde: inline, felder: null } : wartend || { akkorde: [], felder: null };
      if (inline.length) akkordeAblegen();
      wartend = null;
      zeileAblegen({ text: rein, akkorde: quelle.akkorde, felder: quelle.felder });
    }

    hatKoepfe = zeilen.some(function (z) {
      const d = leseDirektive(z);
      return d ? !!d.kopf : !!leseKopf(z);
    });

    zeilen.forEach(function (zeile) {
      if (/^[eBGDAEH]\|[-\d]/.test(zeile.trim())) return; // Gitarrentabulatur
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
      const kopf = leseKopf(zeile);
      if (kopf) {
        neuerAbschnitt(kopf.typ);
        if (kopf.rest) lies(kopf.rest);
        return;
      }
      lies(zeile);
    });
    akkordeAblegen();

    // Ein kurzer Vorspann ohne Akkorde vor dem ersten Abschnitt ist Titel (und Interpret).
    const erster = abschnitte[0];
    if (erster && !erster.typ && abschnitte.length > 1 && erster.zeilen.length <= (hatKoepfe ? 3 : 1) &&
        erster.zeilen.every(function (z) { return z.text && !z.akkorde.length; })) {
      titel = titel || erster.zeilen[0].text.replace(/^titel:\s*/i, "");
      abschnitte.shift();
    }
    typenRaten(abschnitte);
    return { titel: titel, abschnitte: abschnitte };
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
    halbe: function (schlag, vpt) { return schlag === 0 || (vpt === 4 && schlag === 2); },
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
    lied.taktart = optionen.taktart;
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
      const schlaege = [];
      const textzeilen = [];
      a.zeilen.forEach(function (z) {
        const takte = z.felder ? z.felder.length : z.text ? proZeile : Math.max(1, z.akkorde.length);
        const plan = akkordPlan(z, takte, vpt);
        for (let i = 0; i < takte * vpt; i++) {
          if (plan[i]) klingt = plan[i].pause ? null : plan[i];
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

    return {
      lied: lied,
      uebersicht: uebersicht,
      akkorde: Array.from(akkordnamen),
      toene: PG.NOTENREIHE.filter(function (t) { return toene.has(t); }),
      takteProZeile: proZeile
    };
  }

  PG.Import = { bauen: bauen, zerlege: zerlege, leseAkkord: leseAkkord };
})();
