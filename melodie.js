// Hört aus einer Aufnahme die gesungene Melodie heraus: ein Ton je Schlag.
// Reine Rechnung ohne Oberfläche; alles bleibt auf dem Gerät.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const RATE = PG.Analyse.RATE;
  const N = 4096, FENSTER = 2048, HOP = 512; // 93 ms Ton, alle 23 ms
  const TIEF = 45, HOCH = 81, FEIN = 5; // gesucht wird von A bis a'' in Fünftel-Halbtönen
  const ZUSTAENDE = (HOCH - TIEF) * FEIN + 1;
  const SCHWELLE = 0.36; // ab dieser Güte gilt ein Fenster als gesungen
  const SPRUNG = 12; // so viele Fünftel-Halbtöne darf die Stimme zwischen zwei Fenstern gleiten

  // --- Verlauf der Tonhöhe -------------------------------------------------------------
  // Eine Stimme besteht aus Grundton und Obertönen. Für jede mögliche Tonhöhe wird aufsummiert,
  // wie stark ihre Obertonreihe klingt; der Weg mit der größten Summe ist die Melodie.

  async function verlauf(x, melden) {
    const anzahl = Math.floor(x.length / HOP), rechne = PG.Analyse.spektrum(N, FENSTER);
    let a = new Float64Array(N / 2), b = new Float64Array(N / 2);
    const reihen = []; // je Zustand die Stützstellen seiner Obertöne im Spektrum
    for (let z = 0; z < ZUSTAENDE; z++) {
      const f = 440 * Math.pow(2, (TIEF + z / FEIN - 69) / 12), liste = [];
      for (let h = 1; h <= 10 && f * h < 5000; h++) liste.push(f * h * N / RATE, Math.pow(0.84, h - 1));
      reihen.push(liste);
    }
    const guete = [], pegel = new Float32Array(anzahl);
    for (let i = 0; i < anzahl; i += 2) {
      rechne(x, i * HOP, (i + 1) * HOP, a, b);
      [a, b].forEach(function (mag, nr) {
        if (i + nr >= anzahl) return;
        let summe = 0;
        const w = new Float64Array(N / 2);
        for (let k = 8; k < N / 2; k++) { summe += mag[k] * mag[k]; w[k] = Math.sqrt(mag[k]); }
        // Von jedem Bereich den Durchschnitt abziehen: Rauschen und Schlagzeug fallen weg, Obertöne ragen heraus.
        const weite = 14, lauf = new Float64Array(N / 2 + 1);
        for (let k = 0; k < N / 2; k++) lauf[k + 1] = lauf[k] + w[k];
        const s = new Float64Array(N / 2);
        let norm = 0;
        for (let k = 8; k < 1000; k++) {
          s[k] = w[k] - (lauf[Math.min(N / 2, k + weite)] - lauf[Math.max(0, k - weite)]) / (Math.min(N / 2, k + weite) - Math.max(0, k - weite));
          norm += Math.max(0, s[k]) * Math.max(0, s[k]);
        }
        norm = Math.sqrt(norm) || 1;
        const g = new Float32Array(ZUSTAENDE);
        for (let z = 0; z < ZUSTAENDE; z++) {
          const r = reihen[z];
          let p = 0;
          for (let h = 0; h < r.length; h += 2) {
            const k = Math.floor(r[h]), rest = r[h] - k;
            p += r[h + 1] * Math.max(-0.5, s[k] * (1 - rest) + s[k + 1] * rest);
          }
          g[z] = p / norm;
        }
        guete.push(g);
        pegel[i + nr] = Math.sqrt(summe);
      });
      if (i % 200 === 0) { melden(i / anzahl); await PG.Analyse.pause(); }
    }
    return folgen(guete, pegel);
  }

  // Bester Weg durch alle Fenster. Der letzte Zustand bedeutet: hier singt niemand.
  function folgen(guete, pegel) {
    const n = guete.length, stumm = ZUSTAENDE;
    const sortiert = Array.from(pegel).sort(function (p, q) { return p - q; }), laut = sortiert[Math.floor(n * 0.9)] || 1;
    let wert = new Float64Array(ZUSTAENDE + 1);
    const wege = [];
    guete.forEach(function (g, i) {
      const neu = new Float64Array(ZUSTAENDE + 1), weg = new Int16Array(ZUSTAENDE + 1);
      let bester = 0;
      for (let z = 1; z < ZUSTAENDE; z++) if (wert[z] > wert[bester]) bester = z;
      const einstieg = wert[stumm] - 0.4;
      for (let z = 0; z < ZUSTAENDE; z++) {
        let p = Math.max(einstieg, wert[bester] - 0.7), von = einstieg >= wert[bester] - 0.7 ? stumm : bester;
        for (let k = Math.max(0, z - SPRUNG); k <= Math.min(ZUSTAENDE - 1, z + SPRUNG); k++) {
          const q = wert[k] - 0.035 * Math.abs(k - z);
          if (q > p) { p = q; von = k; }
        }
        neu[z] = p + g[z];
        weg[z] = von;
      }
      const leise = Math.max(0, Math.log10(laut * 0.12 / (pegel[i] + 1e-9)));
      const halten = wert[stumm], aufhoeren = wert[bester] - 0.4;
      neu[stumm] = Math.max(halten, aufhoeren) + SCHWELLE + 0.6 * leise;
      weg[stumm] = halten >= aufhoeren ? stumm : bester;
      wert = neu;
      wege.push(weg);
    });
    let z = 0;
    for (let k = 1; k <= ZUSTAENDE; k++) if (wert[k] > wert[z]) z = k;
    const hoehe = new Float32Array(n), sicher = new Float32Array(n);
    for (let i = n - 1; i >= 0; i--) {
      hoehe[i] = z === stumm ? 0 : TIEF + z / FEIN;
      sicher[i] = z === stumm ? 0 : Math.max(0, guete[i][z]);
      z = wege[i][z];
    }
    return { hoehe: hoehe, sicher: sicher, pegel: pegel, schritt: HOP / RATE };
  }

  // --- Vom Verlauf zu Noten ------------------------------------------------------------

  const TEILUNG = 2; // Achtel
  const MITTE = 71; // h': um diese Höhe herum liegt eine Melodie gut im Notensystem
  const DUR = [0, 2, 4, 5, 7, 9, 11];

  function mitte(werte) { return werte.slice().sort(function (a, b) { return a - b; })[Math.floor(werte.length / 2)]; }

  function leiter(tonart) { return DUR.map(function (t) { return (t + (tonart % 12) + (tonart >= 12 ? 3 : 0)) % 12; }); }

  // Wie weit die Aufnahme neben 440 Hz liegt, in Halbtönen
  function verstimmung(v) {
    let sin = 0, cos = 0;
    v.hoehe.forEach(function (h, i) {
      if (!h) return;
      sin += v.sicher[i] * Math.sin(2 * Math.PI * h);
      cos += v.sicher[i] * Math.cos(2 * Math.PI * h);
    });
    return Math.atan2(sin, cos) / (2 * Math.PI);
  }

  // Was in jedem Achtel eines Durchgangs zu hören ist: Anteil je Halbton, Anteil Stille, Neueinsatz.
  function felderVon(v, zeiten, vonTakt, takte, vpt, stimmung) {
    const felder = [], proTakt = vpt * TEILUNG;
    for (let f = 0; f < takte * proTakt; f++) {
      const t = vonTakt + Math.floor(f / proTakt), dauer = zeiten[t + 1] - zeiten[t];
      if (!dauer) return null;
      const a = Math.round((zeiten[t] + dauer * (f % proTakt) / proTakt) / v.schritt), z = Math.round((zeiten[t] + dauer * (f % proTakt + 1) / proTakt) / v.schritt);
      const feld = { toene: new Map(), stille: 0, neu: 0 };
      let summe = 0;
      for (let i = a; i < z; i++) {
        const h = v.hoehe[i];
        // Am Anfang gleitet die Stimme oft noch zum Ton hin, das zählt weniger.
        const w = i - a < (z - a) * 0.25 ? 0.5 : 1;
        summe += w;
        if (!h) { feld.stille += w; continue; }
        const ton = Math.round(h - stimmung), daneben = h - stimmung - ton;
        feld.toene.set(ton, (feld.toene.get(ton) || 0) + w * (1 - Math.abs(daneben)));
      }
      feld.toene.forEach(function (w, ton) { feld.toene.set(ton, w / summe); });
      feld.stille /= summe || 1;
      // Neue Silbe: kurz vor oder nach der Grenze wird es leise und dann wieder laut.
      let tal = Infinity, davor = 0, danach = 0;
      for (let k = -8; k <= 6; k++) {
        const p = v.hoehe[a + k] ? v.pegel[a + k] : (v.pegel[a + k] || 0) * 0.5;
        if (k < -3) davor = Math.max(davor, p);
        if (k >= -5 && k <= 3) tal = Math.min(tal, p);
        if (k > 0) danach = Math.max(danach, p);
      }
      feld.neu = 1 - tal / (Math.min(davor, danach) || 1);
      felder.push(feld);
    }
    return felder;
  }

  // Mittelt mehrere Durchgänge desselben Abschnitts; hohe und tiefe Stimmen werden auf eine Lage gebracht.
  function mitteln(durchgaenge) {
    const lage = durchgaenge.map(function (felder) {
      const toene = [];
      felder.forEach(function (f) { f.toene.forEach(function (w, ton) { if (w > 0.3) toene.push(ton); }); });
      return toene.length >= felder.length * 0.08 ? mitte(toene) : null; // null: hier wird nicht gesungen
    });
    const gesungen = durchgaenge.filter(function (d, i) { return lage[i] !== null; }), lagen = lage.filter(function (l) { return l !== null; });
    if (!gesungen.length) return null;
    return gesungen[0].map(function (nichts, f) {
      const neu = { toene: new Map(), stille: 0, neu: 0 };
      gesungen.forEach(function (felder, i) {
        const versatz = 12 * Math.round((MITTE - 1 - lagen[i]) / 12);
        neu.stille += felder[f].stille / gesungen.length;
        neu.neu += felder[f].neu / gesungen.length;
        felder[f].toene.forEach(function (w, ton) { neu.toene.set(ton + versatz, (neu.toene.get(ton + versatz) || 0) + w / gesungen.length); });
      });
      return neu;
    });
  }

  // Wählt je Achtel den Ton: Was klingt, zählt am meisten; Töne der Tonart und ruhige Verläufe werden bevorzugt.
  function notenAus(felder, tonleiter) {
    const stufen = [0];
    for (let t = 53; t <= 88; t++) stufen.push(t);
    let wert = stufen.map(function () { return 0; });
    const wege = [];
    felder.forEach(function (f) {
      const weg = [];
      wert = stufen.map(function (ton, k) {
        let p = -Infinity;
        wert.forEach(function (w, j) {
          const q = w - (j === k ? 0 : !ton || !stufen[j] ? 0.12 : 0.12 + 0.012 * Math.abs(stufen[j] - ton));
          if (q > p) { p = q; weg[k] = j; }
        });
        const klingt = !ton ? f.stille * 0.8 : (f.toene.get(ton) || 0) + 0.25 * ((f.toene.get(ton - 1) || 0) + (f.toene.get(ton + 1) || 0));
        return p + klingt - (ton && !tonleiter.includes(ton % 12) ? 0.2 : 0);
      });
      wege.push(weg);
    });
    let k = wert.indexOf(Math.max.apply(null, wert));
    const folge = [];
    for (let i = felder.length - 1; i >= 0; i--) { folge.unshift(stufen[k]); k = wege[i][k]; }
    const noten = [];
    folge.forEach(function (ton, i) {
      const letzte = noten[noten.length - 1], dran = letzte && letzte.start + letzte.dauer === i / TEILUNG;
      if (!ton) {
        // Ein einzelnes stilles Achtel ist meist nur Luftholen.
        if (dran && folge[i + 1] && i % TEILUNG) letzte.dauer += 1 / TEILUNG;
        return;
      }
      if (dran && letzte.ton === ton && felder[i].neu < (i % TEILUNG ? 0.75 : 0.6)) letzte.dauer += 1 / TEILUNG;
      else noten.push({ start: i / TEILUNG, dauer: 1 / TEILUNG, ton: ton });
    });
    return noten;
  }

  // Schreibt die Melodie in die Abschnitte des Lieds. zeiten: Beginn aller Takte und das Ende.
  // Ergebnis: Anteil der Schläge mit einem Ton (0 = keine Stimme gefunden).
  function eintragen(lied, v, zeiten, transponieren) {
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart), stimmung = verstimmung(v), durchgaenge = new Map();
    let takt = 0;
    M.zeitachse(lied).forEach(function (e) {
      if (e.istAuftakt) return;
      const takte = e.baustein.laengeTakte, felder = takt + takte < zeiten.length ? felderVon(v, zeiten, takt, takte, vpt, stimmung) : null;
      if (felder) durchgaenge.set(e.baustein, (durchgaenge.get(e.baustein) || []).concat([felder]));
      takt += takte;
    });
    // Die Tonart der Akkorde gilt, außer die Melodie passt klar besser zu einer anderen.
    const anteil = new Array(12).fill(0);
    let gesamt = 0;
    durchgaenge.forEach(function (liste) { liste.flat().forEach(function (f) { f.toene.forEach(function (w, ton) { anteil[ton % 12] += w; gesamt += w; }); }); });
    if (!gesamt) return 0;
    const passt = function (t) { return leiter(t).reduce(function (n, ton) { return n + anteil[ton]; }, 0) / gesamt; };
    let tonart = PG.Harmonie.tonartVon(lied) - transponieren;
    tonart = tonart >= 12 ? 12 + (tonart + 24) % 12 : (tonart + 24) % 12;
    for (let t = 0; t < 12; t++) if (passt(t) > passt(tonart) + 0.1) tonart = t;
    let toene = 0, schlaege = 0;
    durchgaenge.forEach(function (liste, b) {
      const felder = mitteln(liste);
      schlaege += b.laengeViertel;
      if (!felder) return;
      b.melodie = notenAus(felder, leiter(tonart)).map(function (n) { return { start: n.start, dauer: n.dauer, ton: n.ton + transponieren }; });
      b.melodie.forEach(function (n) { toene += n.dauer; });
    });
    return toene / schlaege;
  }

  // Schreibt die Melodie-Zeile als Stimme für Boomwhackers und Stabspiele: ein Ton je Schlag,
  // alles in die Oktave C bis c'. Es zählt der Ton, der in diesem Schlag am längsten klingt.
  function alsStimme(lied) {
    const M = PG.Model;
    M.melodieHinzufuegen(lied);
    const stimme = lied.stimmen[0];
    lied.bausteine.concat(lied.auftaktBaustein || []).forEach(function (b) {
      const zellen = b.zellen[stimme.id];
      for (let i = 0; i < b.laengeViertel; i++) {
        let beste = null, laenge = 0;
        (b.melodie || []).forEach(function (n) {
          const d = Math.min(i + 1, n.start + n.dauer) - Math.max(i, n.start);
          if (d > laenge) { beste = n; laenge = d; }
        });
        if (beste && (beste.start >= i || !i)) zellen[i] = { anschlag: PG.NOTENREIHE[beste.ton === 72 ? 12 : beste.ton % 12], stopp: false };
      }
    });
  }

  PG.Melodie = { verlauf: verlauf, eintragen: eintragen, alsStimme: alsStimme };
})();
