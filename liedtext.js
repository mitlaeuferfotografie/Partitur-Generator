// Bringt den Liedtext mit der Aufnahme zusammen: Ein eingefügter Text bekommt die Zeiten der gehörten
// Wörter, und jede Silbe sucht sich die Note, auf der sie gesungen wird. Reine Rechnung ohne Oberfläche.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  function rein(wort) { return wort.toLowerCase().replace(/[^a-zäöüß0-9]/g, ""); }

  // So viele Silben hat ein Wort. Bindestriche gelten, sonst zählen die Vokale (ei, au, ie … als einer).
  function silbenzahl(wort) {
    const teile = wort.split("-").filter(rein);
    if (teile.length > 1) return teile.reduce(function (n, t) { return n + silbenzahl(t); }, 0);
    return Math.max(1, (wort.toLowerCase().replace(/qu/g, "q").match(/äu|au|eu|ei|ai|ie|aa|ee|oo|[aeiouyäöü]/g) || []).length);
  }

  // --- Eingefügten Text lesen --------------------------------------------------------------

  // Ergebnis: [{ text, zeile: beginnt eine Zeile, abschnitt: beginnt einen Abschnitt }]
  // Überschriften, Akkorde und Strophennummern fallen weg.
  function lesen(text) {
    const woerter = [];
    let abschnitt = true;
    text.split(/\r?\n/).forEach(function (roh) {
      const zeile = roh.replace(/\[[^\]]*\]|\([^)]*\)/g, " ").replace(/^\s*\(?\d+[.)]\s*/, "").trim();
      const kopf = /^(strophe|vers|refrain|chorus|bridge|zwischenteil|intro|outro)\s*\d*\s*:?$/i.test(zeile);
      if (!zeile || kopf) { abschnitt = true; return; }
      if (PG.Import.istAkkordzeile(zeile)) return;
      // „Re - gen“ und „Re- gen“ aus Notenheften wieder zusammensetzen
      const teile = zeile.replace(/\s+-\s+|-\s+(?=[a-zäöüß])/g, "-").split(/\s+/).filter(rein);
      teile.forEach(function (t, i) { woerter.push({ text: t, zeile: !i, abschnitt: !i && abschnitt }); });
      if (teile.length) abschnitt = false;
    });
    return woerter;
  }

  // 0 = gleich, 1 = völlig verschieden
  function unterschied(a, b) {
    if (a === b) return 0;
    let zeile = Array.from({ length: b.length + 1 }, function (x, j) { return j; });
    for (let i = 1; i <= a.length; i++) {
      const neu = [i];
      for (let j = 1; j <= b.length; j++) neu.push(Math.min(neu[j - 1] + 1, zeile[j] + 1, zeile[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      zeile = neu;
    }
    return zeile[b.length] / Math.max(a.length, b.length);
  }

  // --- Eingefügter Text und gehörte Wörter ---------------------------------------------------

  // gehoert: [{ text, zeit }]. Der Text darf den Refrain nur einmal enthalten: Am Ende einer Zeile darf
  // die Zuordnung zu einem anderen Abschnitt springen. Ergebnis wie gehoert, mit den richtigen Wörtern.
  function abgleichen(gehoert, text) {
    const soll = lesen(text), n = gehoert.length, m = soll.length;
    if (!n || !m) return gehoert;
    const ist = gehoert.map(function (w) { return rein(w.text); }), ziel = soll.map(function (w) { return rein(w.text); });
    const HOEREN = 1, LESEN = 0.7, breite = m + 1;
    const wert = [], weg = []; // weg: "p" Paar, "h" gehörtes Wort zu viel, "t" Textwort nicht gehört, Zahl = gesprungen von
    const anfang = function (j) { return j === m || soll[j].zeile; };
    for (let i = 0; i <= n; i++) {
      const w = new Float64Array(breite).fill(Infinity), von = new Array(breite).fill(null);
      for (let j = 0; j <= m; j++) {
        if (!i) { if (j < m && soll[j].zeile) w[j] = soll[j].abschnitt ? 0 : 0.5; continue; }
        const paar = j ? wert[i - 1][j - 1] + 1.4 * unterschied(ist[i - 1], ziel[j - 1]) : Infinity, zuviel = wert[i - 1][j] + HOEREN;
        w[j] = Math.min(paar, zuviel);
        von[j] = paar <= zuviel ? "p" : "h";
      }
      const auslassen = function () {
        for (let j = 1; j <= m; j++) if (w[j - 1] + LESEN < w[j]) { w[j] = w[j - 1] + LESEN; von[j] = "t"; }
      };
      auslassen();
      let bester = -1;
      for (let j = 0; j <= m; j++) if (anfang(j) && w[j] < Infinity && (bester < 0 || w[j] < w[bester])) bester = j;
      if (i && bester >= 0) {
        const p = w[bester];
        for (let j = 0; j < m; j++) {
          const q = p + (soll[j].abschnitt ? 1 : 2);
          if (soll[j].zeile && j !== bester && q < w[j]) { w[j] = q; von[j] = bester; }
        }
        auslassen();
      }
      wert.push(w);
      weg.push(von);
    }
    let j = 0;
    for (let k = 0; k <= m; k++) if (wert[n][k] < wert[n][j]) j = k;
    const folge = []; // rückwärts: { text, zeit } oder ohne Zeit, wenn nicht gehört
    let zuviel = [];
    const ablegen = function () { if (zuviel.length > 2) folge.push.apply(folge, zuviel); zuviel = []; }; // einzelne sind meist zerlegte Wörter
    for (let i = n; i > 0 || weg[i][j] !== null;) {
      const w = weg[i][j];
      if (w === "h") { i--; zuviel.push(gehoert[i]); continue; }
      ablegen();
      if (w === "p") { i--; j--; folge.push({ text: soll[j].text, zeit: gehoert[i].zeit, stelle: j }); }
      else if (w === "t") { j--; folge.push({ text: soll[j].text, stelle: j }); }
      else j = w;
    }
    ablegen();
    return zeitenErgaenzen(folge.reverse());
  }

  // Überhörte Wörter liegen zwischen ihren Nachbarn. Ist dort kein Platz, wurden sie nicht gesungen.
  function zeitenErgaenzen(folge) {
    const aus = [];
    for (let i = 0; i < folge.length; i++) {
      if (folge[i].zeit !== undefined) { aus.push(folge[i]); continue; }
      let ende = i;
      while (ende < folge.length && folge[ende].zeit === undefined) ende++;
      const luecke = folge.slice(i, ende), davor = aus[aus.length - 1], danach = folge[ende];
      const zahl = function (l) { return l.reduce(function (s, w) { return s + silbenzahl(w.text); }, 0); };
      const mitte = zahl(luecke), vorn = davor ? silbenzahl(davor.text) : 0;
      if (davor && danach) {
        const schritt = (danach.zeit - davor.zeit) / (mitte + vorn);
        if (schritt > 0.1) {
          let t = davor.zeit + vorn * schritt;
          luecke.forEach(function (w) { aus.push({ text: w.text, zeit: t, stelle: w.stelle }); t += silbenzahl(w.text) * schritt; });
        }
      } else if (danach && danach.zeit > mitte * 0.3) {
        let t = danach.zeit - mitte * 0.3;
        luecke.forEach(function (w) { aus.push({ text: w.text, zeit: t, stelle: w.stelle }); t += silbenzahl(w.text) * 0.3; });
      }
      i = ende - 1;
    }
    return aus;
  }

  // --- Silben und Noten ----------------------------------------------------------------------

  // Jede Silbe bekommt der Reihe nach eine gesungene Note. Übrige Noten sind Schleifer oder zerteilte
  // Töne. Setzt n.silbe an den Noten: true = hier beginnt eine Silbe.
  function verbinden(woerter, noten) {
    const silben = [];
    woerter.forEach(function (w, i) {
      const n = silbenzahl(w.text), bis = i + 1 < woerter.length ? woerter[i + 1].zeit : w.zeit + n * 0.4;
      const schritt = Math.min(0.4, Math.max(0.05, (bis - w.zeit) / n));
      for (let k = 0; k < n; k++) silben.push(w.zeit + k * schritt);
    });
    noten.forEach(function (x) { x.silbe = false; });
    const S = silben.length, N = noten.length;
    if (!S || !N) { noten.forEach(function (x) { delete x.silbe; }); return; }
    const OHNE = 0.4, wert = [new Float64Array(N + 1)], weg = [];
    const uebrig = noten.map(function (x) { return 0.15 + 0.95 * Math.min(1, x.dauer / 0.19); }); // kurze Noten fallen leichter weg
    for (let j = 1; j <= N; j++) wert[0][j] = wert[0][j - 1] + uebrig[j - 1];
    for (let i = 1; i <= S; i++) {
      const w = new Float64Array(N + 1), von = new Uint8Array(N + 1);
      w[0] = i * OHNE; von[0] = 1;
      for (let j = 1; j <= N; j++) {
        const d = noten[j - 1].start - silben[i - 1] + 0.23; // die Texterkennung meldet Wörter etwas zu spät
        const paar = wert[i - 1][j - 1] + d * d, ohne = wert[i - 1][j] + OHNE, weiter = w[j - 1] + uebrig[j - 1];
        w[j] = Math.min(paar, ohne, weiter);
        von[j] = w[j] === paar ? 0 : w[j] === ohne ? 1 : 2;
      }
      wert.push(w);
      weg.push(von);
    }
    for (let i = S, j = N; i > 0;) {
      const v = weg[i - 1][j];
      if (v === 2) { j--; continue; }
      i--;
      if (v === 1) continue;
      j--;
      noten[j].silbe = true;
    }
  }

  // --- Ganzen Text auf ein fertiges Lied verteilen ----------------------------------------------

  // Der Import hält einen kurzen Anfang für den Titel. Fällt dabei eine ganze Strophe weg, war es keiner.
  function zerlegen(text) {
    const woerter = function (abschnitte) {
      return abschnitte.reduce(function (n, a) { return n + lesen(a.zeilen.map(function (z) { return z.text; }).join("\n")).length; }, 0);
    };
    const alle = lesen(text).length;
    const versuche = [text, "x\n\n" + text, "[Strophe]\n" + text].map(function (t) { return PG.Import.zerlege(t).abschnitte; });
    return versuche.find(function (a) { return woerter(a) > alle - 8; }) || versuche[0];
  }

  // [{ typ, zeilen, silben }], dazu sicher: Überschriften oder ein wiederholter Absatz verraten den Refrain
  function absaetze(text) {
    const liste = [];
    let refrain = null;
    zerlegen(text).forEach(function (a) {
      let zeilen = a.zeilen.map(function (z) { return z.text; }).filter(function (z) { return lesen(z).length; });
      if (!zeilen.length && a.typ === "Refrain" && refrain) zeilen = refrain; // nur „Refrain“ heißt: noch einmal
      if (!zeilen.length) return;
      if (a.typ === "Refrain") refrain = zeilen;
      const silben = lesen(zeilen.join("\n")).reduce(function (n, w) { return n + silbenzahl(w.text); }, 0);
      liste.push({ typ: a.typ, zeilen: zeilen, silben: silben });
    });
    liste.sicher = liste.some(function (a) { return a.typ !== "Strophe"; });
    return liste;
  }

  // Steht schon Text in der Partitur, bleiben seine Plätze: nur die Wörter werden ersetzt.
  // Ergebnis je Teil des Ablaufs: { silben, absatz } oder null, wenn der Text ein ganz anderer ist
  function anVorhandenem(achse, liste) {
    const JE_VIERTEL = 0.5; // abgleichen rechnet in Sekunden
    const alt = [];
    let start = 0;
    achse.forEach(function (e) {
      const text = e.baustein.texte[e.textIndex];
      (text ? text.silben : []).forEach(function (s, i) {
        if (i && text.silben[i - 1].text.endsWith("-")) alt[alt.length - 1].text += s.text;
        else alt.push({ text: s.text, zeit: (start + s.position) * JE_VIERTEL });
      });
      start += e.baustein.laengeViertel;
    });
    if (alt.length < 8) return null;
    const text = liste.map(function (a) { return a.zeilen.join("\n"); }).join("\n\n"), soll = lesen(text);
    const neu = abgleichen(alt, text), jeZeit = new Map(neu.map(function (w) { return [w.zeit, w]; }));
    const treffer = alt.filter(function (w) {
      const x = jeZeit.get(w.zeit);
      return x && x.stelle !== undefined && unterschied(rein(w.text), rein(x.text)) < 0.5;
    }).length;
    if (treffer < alt.length * 0.35) return null;
    let nr = -1;
    const absatzVon = soll.map(function (w) { return w.abschnitt ? ++nr : nr; });
    start = 0;
    return achse.map(function (e) {
      const von = start, bis = start += e.baustein.laengeViertel;
      const hier = neu.filter(function (w) { return w.zeit / JE_VIERTEL >= von - 0.001 && w.zeit / JE_VIERTEL < bis - 0.001; });
      const silben = [], stimmen = {};
      hier.forEach(function (w, i) {
        const ort = w.zeit / JE_VIERTEL - von, ende = i + 1 < hier.length ? hier[i + 1].zeit / JE_VIERTEL - von : e.baustein.laengeViertel;
        const teile = PG.Model.silbenAusText(w.text, 1), schritt = Math.min(1, (ende - ort) / teile.length);
        teile.forEach(function (s, k) {
          const silbe = { text: s.text, position: Math.round(Math.min(e.baustein.laengeViertel - 0.1, ort + k * schritt) * 100) / 100 };
          if (!k && silben.length && w.stelle !== undefined && soll[w.stelle].zeile) silbe.neueZeile = true;
          silben.push(silbe);
        });
        if (w.stelle !== undefined) stimmen[absatzVon[w.stelle]] = (stimmen[absatzVon[w.stelle]] || 0) + 1;
      });
      const wer = Object.keys(stimmen).sort(function (a, b) { return stimmen[b] - stimmen[a]; })[0];
      return silben.length ? { silben: silben, absatz: wer === undefined ? null : Number(wer) } : null;
    });
  }

  // Ohne vorhandenen Text: Absätze der Reihe nach auf die Teile legen. Es zählen die Art (Strophe, Refrain)
  // und ob die Länge passt. Ein Absatz darf über mehrere kurze Teile gehen, mehrere Absätze in einen langen Teil,
  // und der Refrain darf wiederkehren, auch wenn er nur einmal im Text steht.
  function derReiheNach(achse, liste) {
    const n = achse.length, m = liste.length;
    const singt = function (typ) { return typ === "Strophe" || typ === "Refrain"; };
    const artKosten = function (e, a) {
      const typ = e.baustein.typ;
      if (!liste.sicher) return singt(typ) ? 0 : typ === "Zwischenteil" ? 0.1 : 0.5;
      return typ === a.typ ? 0 : singt(typ) && singt(a.typ) ? 0.3 : typ === "Zwischenteil" ? 0.1 : 0.8;
    };
    let bestes = null;
    for (let jeTakt = 2; jeTakt < 15; jeTakt *= 1.2) {
      const wert = Array.from({ length: n + 1 }, function () { return new Float64Array(m + 1).fill(Infinity); });
      const weg = Array.from({ length: n + 1 }, function () { return []; });
      wert[0][0] = 0;
      const gehe = function (i, j, i2, j2, kosten, absatz) {
        const w = wert[i][j] + kosten;
        if (w < wert[i2][j2]) { wert[i2][j2] = w; weg[i2][j2] = { i: i, j: j, absatz: absatz }; }
      };
      for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
        if (wert[i][j] === Infinity) continue;
        if (j < m) gehe(i, j, i, j + 1, 2.5, null);
        if (i === n) continue;
        const b = achse[i].baustein; // Zwischenteile sind oft nur falsch geraten, lange bleiben selten ohne Gesang
        gehe(i, j, i + 1, j, singt(b.typ) ? 1.2 : b.typ === "Zwischenteil" ? 0.9 * Math.min(1, b.laengeTakte / 8) : 0.1, null);
        const legen = function (nummern, j2, extra) {
          const silben = nummern.reduce(function (s, x) { return s + liste[x].silben; }, 0);
          let takte = 0, art = 0;
          for (let k = 1; k <= (nummern.length > 1 ? 1 : 5) && i + k <= n; k++) {
            takte += achse[i + k - 1].baustein.laengeTakte;
            art += artKosten(achse[i + k - 1], liste[nummern[0]]);
            gehe(i, j, i + k, j2, extra + art / k + 0.25 * (k - 1) + Math.abs(Math.log(silben / (takte * jeTakt))), nummern);
          }
        };
        if (j < m) legen([j], j + 1, 0);
        if (j + 1 < m) legen([j, j + 1], j + 2, 0.25);
        if (j + 2 < m) legen([j, j + 1, j + 2], j + 3, 0.5);
        for (let r = j - 1; r >= 0; r--) if (liste[r].typ === "Refrain") { legen([r], j, 0.4); break; }
      }
      if (!bestes || wert[n][m] < bestes.kosten) bestes = { kosten: wert[n][m], weg: weg };
    }
    const aus = new Array(n).fill(null);
    for (let i = n, j = m; i || j;) {
      const w = bestes.weg[i][j];
      if (w.absatz) aufteilen(achse.slice(w.i, i), w.absatz, liste).forEach(function (x, k) { aus[w.i + k] = x; });
      i = w.i;
      j = w.j;
    }
    // Trägt ein Abschnitt überall sonst den Refrain, gehört er auch auf die leere Stelle.
    aus.forEach(function (x, i) {
      if (x || !liste.sicher) return;
      const andere = aus.filter(function (y, k) { return y && achse[k].baustein === achse[i].baustein; });
      if (andere.length && andere.every(function (y) { return liste[y.absatz].typ === "Refrain"; })) aus[i] = Object.assign({}, andere[0]);
    });
    return aus;
  }

  function aufteilen(teile, nummern, liste) {
    let stuecke = nummern.flatMap(function (x) { return liste[x].zeilen; }), trenner = "\n";
    if (stuecke.length < teile.length) { stuecke = stuecke.join(" ").split(/\s+/); trenner = " "; }
    const zahl = stuecke.map(function (z) { return z.split(/\s+/).reduce(function (n, w) { return n + (rein(w) ? silbenzahl(w) : 0); }, 0); });
    const summe = zahl.reduce(function (a, b) { return a + b; }, 0);
    const takte = teile.reduce(function (n, e) { return n + e.baustein.laengeTakte; }, 0);
    let bisher = 0, grenze = 0, k = 0;
    const inhalt = teile.map(function () { return []; });
    grenze = teile[0].baustein.laengeTakte / takte;
    stuecke.forEach(function (z, i) {
      const mitte = (bisher + zahl[i] / 2) / summe;
      while (k + 1 < teile.length && mitte > grenze) grenze += teile[++k].baustein.laengeTakte / takte;
      inhalt[k].push(z);
      bisher += zahl[i];
    });
    return teile.map(function (e, i) {
      const silben = PG.Model.silbenAusText(inhalt[i].join(trenner), e.baustein.laengeViertel);
      return silben.length ? { silben: silben, absatz: nummern[0] } : null;
    });
  }

  // Was keinen Platz fand: { absaetze: Anzahl, anteil: der Wörter }. Verglichen werden Paare benachbarter Wörter.
  function ohnePlatz(liste, plan) {
    const paare = function (woerter) { return woerter.slice(1).map(function (w, i) { return woerter[i] + " " + w; }); };
    const wort = function (text) { return lesen(text).map(function (w) { return rein(w.text); }); };
    const da = new Set(paare(plan.filter(Boolean).flatMap(function (x) {
      return wort(x.silben.map(function (s) { return s.text + (s.text.endsWith("-") ? "" : " "); }).join("").replace(/-/g, ""));
    })));
    let weg = 0, alle = 0, absaetze = 0;
    liste.forEach(function (a) {
      const p = paare(wort(a.zeilen.join("\n"))), ohne = p.filter(function (x) { return !da.has(x); }).length;
      alle += p.length;
      weg += ohne;
      if (ohne > p.length * 0.6) absaetze++;
    });
    return { absaetze: absaetze, anteil: alle ? weg / alle : 0 };
  }

  // Setzt den Text ins Lied ein. Ergebnis: { teile: so viele haben jetzt Text, fehlt: siehe ohnePlatz,
  // genau: der Text ließ sich mit dem schon vorhandenen abgleichen }
  function einsetzen(lied, text) {
    const M = PG.Model, liste = absaetze(text);
    if (!liste.length || !lied.ablauf.length) return null;
    const mitAuftakt = M.zeitachse(lied);
    let plan = anVorhandenem(mitAuftakt, liste);
    const genau = !!plan;
    if (plan) {
      if (lied.auftaktBaustein) {
        const auftakt = plan.shift();
        lied.auftaktBaustein.texte[0].silben = auftakt ? auftakt.silben : [];
      }
    } else plan = derReiheNach(mitAuftakt.filter(function (e) { return !e.istAuftakt; }), liste);

    artenRichten(lied, plan, liste);
    lied.bausteine.forEach(function (b) { b.texte = []; });
    const nummer = {}, zahl = {}, teilNr = {}, teileJe = {};
    const artVon = function (i) { return M.bausteinVon(lied, lied.ablauf[i].bausteinId).typ; };
    plan.forEach(function (x, i) {
      if (!x || x.absatz === null) return;
      const davor = i && plan[i - 1] && plan[i - 1].absatz === x.absatz;
      x.lauf = davor ? plan[i - 1].lauf : i; // ein Absatz über mehrere Teile
      teileJe[x.lauf] = (teileJe[x.lauf] || 0) + 1;
    });
    plan.forEach(function (x, i) {
      const a = lied.ablauf[i], b = M.bausteinVon(lied, a.bausteinId), typ = artVon(i);
      a.textIndex = null;
      if (!x) return;
      const wort = function (t) { return t.silben.map(function (s) { return s.text; }).join(" "); };
      const da = b.texte.findIndex(function (t) { return wort(t) === wort(x); });
      if (da >= 0) { a.textIndex = da; return; }
      const wer = typ + (x.absatz === null ? "-" + i : x.absatz);
      if (!nummer[wer]) nummer[wer] = zahl[typ] = (zahl[typ] || 0) + 1;
      let name = typ === "Strophe" || nummer[wer] > 1 ? typ + " " + nummer[wer] : typ;
      if (typ === "Strophe" && teileJe[x.lauf] > 1) name += "abcdefghij".charAt(teilNr[x.lauf] = teilNr[x.lauf] === undefined ? 0 : teilNr[x.lauf] + 1);
      a.textIndex = b.texte.length;
      b.texte.push({ label: name, silben: x.silben });
    });
    return { teile: plan.filter(Boolean).length, fehlt: ohnePlatz(liste, plan), genau: genau };
  }

  // Die Namen Strophe und Refrain waren aus den Akkorden geraten. Der Text weiß es besser. Haben Strophe und
  // Refrain dieselben Akkorde, bekommt der Refrain einen eigenen Abschnitt.
  function artenRichten(lied, plan, liste) {
    if (!liste.sicher) return;
    const M = PG.Model;
    const vonSelbst = function (b) { return new RegExp("^" + b.typ + "( [A-J])?$").test(b.name); };
    const frei = lied.bausteine.filter(vonSelbst);
    lied.bausteine.slice().forEach(function (b) {
      if (!frei.includes(b)) return;
      const jeArt = {};
      plan.forEach(function (x, i) {
        if (lied.ablauf[i].bausteinId !== b.id || !x || x.absatz === null) return;
        const typ = liste[x.absatz].typ;
        (jeArt[typ] = jeArt[typ] || []).push(lied.ablauf[i]);
      });
      const arten = Object.keys(jeArt);
      if (!arten.length) return;
      const eigene = jeArt[b.typ] ? b.typ : arten.sort(function (x, y) { return jeArt[y].length - jeArt[x].length; })[0];
      arten.forEach(function (typ) {
        if (typ === eigene) return;
        const neu = M.bausteinDuplizieren(lied, b.id);
        neu.typ = neu.name = typ;
        frei.push(neu);
        jeArt[typ].forEach(function (a) { a.bausteinId = neu.id; });
      });
      b.typ = b.name = eigene;
    });
    PG.TYPEN.forEach(function (typ) {
      const gleiche = frei.filter(function (b) { return b.typ === typ; });
      gleiche.forEach(function (b, i) { b.name = gleiche.length > 1 ? typ + " " + "ABCDEFGHIJ".charAt(i) : typ; });
    });
  }

  PG.Liedtext = { silbenzahl: silbenzahl, lesen: lesen, abgleichen: abgleichen, verbinden: verbinden, einsetzen: einsetzen };
})();
