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
      if (w === "p") { i--; j--; folge.push({ text: soll[j].text, zeit: gehoert[i].zeit }); }
      else if (w === "t") { j--; folge.push({ text: soll[j].text }); }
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
          luecke.forEach(function (w) { aus.push({ text: w.text, zeit: t }); t += silbenzahl(w.text) * schritt; });
        }
      } else if (danach && danach.zeit > mitte * 0.3) {
        let t = danach.zeit - mitte * 0.3;
        luecke.forEach(function (w) { aus.push({ text: w.text, zeit: t }); t += silbenzahl(w.text) * 0.3; });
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

  PG.Liedtext = { silbenzahl: silbenzahl, lesen: lesen, abgleichen: abgleichen, verbinden: verbinden };
})();
