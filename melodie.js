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

  // So laut ist der Gesang an seinen kräftigen Stellen.
  function lautstaerke(pegel) {
    return Array.from(pegel).sort(function (p, q) { return p - q; })[Math.floor(pegel.length * 0.9)] || 1;
  }

  // Bester Weg durch alle Fenster. Der letzte Zustand bedeutet: hier singt niemand.
  function folgen(guete, pegel) {
    const n = guete.length, stumm = ZUSTAENDE;
    const laut = lautstaerke(pegel);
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
    return { hoehe: hoehe, sicher: sicher, pegel: pegel, guete: guete, schritt: HOP / RATE };
  }

  // --- Vom Verlauf zu Noten ------------------------------------------------------------

  let teilung = 2; // Felder je Schlag: immer Achtel, im 6/8-Takt ist der Schlag schon eins
  const MITTE = 71; // h': um diese Höhe herum liegt eine Melodie gut im Notensystem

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

  // Gewichte, eingestellt an zwei Liedern mit gedruckten Noten und an einem dritten geprüft.
  const OHNE_MODELL = {
    kurve: 0.7, messung: 0.3, modell: 0, // Anteile: fertige Tonkurve, feine Messwerte, Noten aus dem Modell
    wechsel: 0.02, weite: 0.002, // Abzug für einen neuen Ton und je Halbton Abstand
    fremd: 0.45, akkord: 0.04, // Abzug für Töne, die in der Nähe nicht vorkommen; Zuschlag im Akkord
    silbe: 0.05, ohneSilbe: 0.025, einsatz: 0.5, neuAb: 0.6, // Töne beginnen mit einer Silbe oder einem Einsatz
    stille: 0.45, stilleBeiSilbe: 0.55, ruhe: 0,
    nachbar: 0.2, leiter: 0 // Anteil der Halbtöne daneben; Abzug für Töne außerhalb der Tonleiter
  };
  // Mit den Noten aus dem Modell (v.noten). ruhe: wie viel dessen Pausen zählen
  const MIT_MODELL = {
    kurve: 0.1, messung: 0.33, modell: 0.36, wechsel: 0.022, weite: 0.007, fremd: 0.45, akkord: 0.03,
    silbe: 0.01, ohneSilbe: 0.03, einsatz: 2.2, neuAb: 1.7, stille: 0.3, stilleBeiSilbe: 0.75, ruhe: 0.65,
    // Ist bekannt, auf welchen Noten eine Silbe beginnt (liedtext.js): übrige Noten zählen kaum als Einsatz,
    // und ein neuer Ton ohne Silbe kostet mehr.
    rest: 0.2, ohneNote: 0.1,
    nachbar: 0.35, leiter: 0.3 // Halb Gesprochenes liegt oft einen Halbton daneben
  };

  // Was in jedem Achtel eines Durchgangs zu hören ist
  // still: Lautstärke, unter der niemand singt
  function felderVon(v, zeiten, vonTakt, takte, vpt, stimmung, still, g) {
    const felder = [], proTakt = vpt * teilung;
    for (let f = 0; f < takte * proTakt; f++) {
      const t = vonTakt + Math.floor(f / proTakt), dauer = zeiten[t + 1] - zeiten[t];
      if (!dauer) return null;
      const a = Math.round((zeiten[t] + dauer * (f % proTakt) / proTakt) / v.schritt), z = Math.round((zeiten[t] + dauer * (f % proTakt + 1) / proTakt) / v.schritt);
      const feld = { toene: new Float64Array(128), stille: 0, neu: 0 };
      let summe = 0;
      for (let i = a; i < z; i++) {
        // Am Anfang gleitet die Stimme oft noch zum Ton hin, das zählt weniger.
        const h = v.hoehe[i], w = i - a < (z - a) * 0.25 ? 0.5 : 1;
        summe += w;
        if (!h) { feld.stille += w; continue; }
        const ton = Math.round(h - stimmung);
        feld.toene[ton] += w * (1 - Math.abs(h - stimmung - ton)) * g.kurve;
        const mess = v.guete[i]; // auch die Nachbartöne merken, falls sich die Tonkurve geirrt hat
        for (let k = Math.max(TIEF + 1, ton - 14); k <= Math.min(HOCH - 1, ton + 14); k++) {
          const m = Math.round((k + stimmung - TIEF) * FEIN);
          feld.toene[k] += w * g.messung * Math.max(0, Math.max(mess[m - 1] || 0, mess[m] || 0, mess[m + 1] || 0));
        }
      }
      for (let k = 0; k < 128; k++) feld.toene[k] /= summe || 1;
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
      if (v.noten) {
        const lang = dauer / proTakt, t0 = zeiten[t] + (f % proTakt) * lang, ab = t0 + 0.15 * lang, ende = t0 + lang;
        let klang = 0;
        feld.neu = 0;
        v.noten.forEach(function (n) {
          if (n.start >= t0 - lang / 2 && n.start < t0 + lang / 2) feld.neu = Math.max(feld.neu, n.silbe === false ? g.rest : 1);
          const teil = (Math.min(ende, n.start + n.dauer) - Math.max(ab, n.start)) / (ende - ab), ton = Math.round(n.ton - stimmung);
          if (teil <= 0) return;
          klang += teil;
          feld.toene[ton] += g.modell * teil * (1 - Math.abs(n.ton - stimmung - ton));
        });
        feld.stille = feld.stille * (1 - g.ruhe) + Math.max(0, 1 - klang) * g.ruhe;
      }
      feld.gesang = v.pegel.slice(a, z).some(function (p) { return p > still; });
      let lage = 0; // stärkster Ton, für die Oktavlage
      for (let k = 1; k < 128; k++) if (feld.toene[k] > feld.toene[lage]) lage = k;
      feld.lage = feld.stille < 0.5 ? lage : 0;
      felder.push(feld);
    }
    return felder;
  }

  // Männer, Frauen und Chor singen in verschiedenen Oktaven. Je zwei Takte wird die passende
  // Verschiebung gesucht; sie wechselt nur, wenn sich das klar lohnt.
  function oktaven(felder, proTakt) {
    const block = 2 * proTakt, moeglich = [-24, -12, 0, 12, 24], n = Math.ceil(felder.length / block), wege = [];
    let wert = moeglich.map(function () { return 0; });
    for (let b = 0; b < n; b++) {
      const weg = [], toene = felder.slice(b * block, (b + 1) * block).map(function (f) { return f.lage; }).filter(Boolean);
      const neu = moeglich.map(function (o, k) {
        let p = Infinity;
        wert.forEach(function (w, j) { const q = w + (j === k ? 0 : 5); if (q < p) { p = q; weg[k] = j; } });
        return p + toene.reduce(function (s, t) { return s + Math.pow(Math.max(0, Math.abs(t + o - MITTE + 3) - 4) / 6, 2); }, 0);
      });
      wert = neu; wege.push(weg);
    }
    let k = wert.indexOf(Math.min.apply(null, wert));
    const o = new Array(n);
    for (let b = n - 1; b >= 0; b--) { o[b] = moeglich[k]; k = wege[b][k]; }
    return felder.map(function (f, i) { return o[Math.floor(i / block)]; });
  }

  // Mittelt mehrere Durchgänge desselben Abschnitts in gemeinsamer Oktavlage.
  // mitSilben: Die Noten wissen schon, wo eine Silbe beginnt. Der Text sagt dann nur noch, wo keine Pause ist.
  function mitteln(durchgaenge, proTakt, mitSilben) {
    const gesungen = durchgaenge.filter(function (d) { return d.felder.filter(function (f) { return f.lage; }).length >= d.felder.length * 0.08; });
    if (!gesungen.length) return null;
    const lagen = gesungen.map(function (d) { return oktaven(d.felder, proTakt); }), mitText = gesungen.filter(function (d) { return d.silben; });
    return gesungen[0].felder.map(function (nichts, f) {
      const neu = { toene: new Float64Array(128), stille: 0, neu: 0, gesang: 0, silbe: mitText.length && !mitSilben ? 0 : -1, text: 0 };
      gesungen.forEach(function (d, i) {
        const x = d.felder[f], o = lagen[i][f];
        neu.stille += x.stille / gesungen.length;
        neu.neu += x.neu / gesungen.length;
        if (x.gesang) neu.gesang += 1 / gesungen.length;
        for (let k = 30; k < 100; k++) if (x.toene[k]) neu.toene[k + o] += x.toene[k] / gesungen.length;
        if (d.silben && d.silben.has(f)) neu.text += 1 / mitText.length;
      });
      if (!neu.silbe) neu.silbe = neu.text;
      return neu;
    });
  }

  const LEITER = [0, 2, 4, 5, 7, 9, 11];

  // Welche der zwölf Töne in der Nähe eines Takts vorkommen, in den Akkorden und im Gesang. So darf
  // die Tonart mitten im Lied wechseln. Töne außerhalb der passendsten Tonleiter zählen weniger, außer im Akkord.
  function umfeld(felder, akkorde, proTakt, g) {
    const takte = felder.length / proTakt, je = [];
    for (let t = 0; t < takte; t++) {
      const w = new Float64Array(12);
      let s = 0;
      for (let i = t * proTakt; i < (t + 1) * proTakt; i++) for (let k = 0; k < 128; k++) { w[k % 12] += felder[i].toene[k]; s += felder[i].toene[k]; }
      for (let k = 0; k < 12; k++) w[k] /= s || 1;
      (akkorde[t] || []).forEach(function (ton) { w[ton] += 0.25; });
      je.push(w);
    }
    return je.map(function (nichts, t) {
      const w = new Float64Array(12);
      je.forEach(function (x, u) { const nah = Math.exp(-Math.abs(u - t) / 2.5); for (let k = 0; k < 12; k++) w[k] += nah * x[k]; });
      const grenze = Array.from(w).sort(function (a, b) { return b - a; })[5] || 1;
      const leitern = w.map(function (nichts, grund) { return LEITER.reduce(function (s, x) { return s + w[(grund + x) % 12]; }, 0); });
      const grund = leitern.indexOf(Math.max.apply(null, leitern));
      return w.map(function (x, k) {
        const passt = LEITER.includes((k - grund + 12) % 12) || (akkorde[t] || []).includes(k);
        return Math.min(1, x / grenze) * (passt ? 1 : 1 - g.leiter);
      });
    });
  }

  // Wählt je Achtel den Ton und die Stellen, an denen ein Ton neu beginnt.
  function notenAus(felder, nah, akkorde, proTakt, g, mitModell, mitSilben) {
    const stufen = [0];
    for (let t = 53; t <= 88; t++) stufen.push(t);
    let wert = stufen.map(function () { return 0; });
    const wege = [];
    felder.forEach(function (f, i) {
      const weg = [], t = Math.floor(i / proTakt), beginn = f.silbe < 0 && mitModell ? f.neu : f.silbe, einsatz = beginn < 0 ? 0 : g.silbe * beginn - (mitSilben ? g.ohneNote : g.ohneSilbe) * (1 - beginn);
      wert = stufen.map(function (ton, k) {
        let p = -Infinity;
        wert.forEach(function (w, j) {
          const q = w - (j === k ? 0 : !ton ? g.wechsel : (stufen[j] ? g.wechsel + g.weite * Math.abs(stufen[j] - ton) : g.wechsel) - einsatz);
          if (q > p) { p = q; weg[k] = j; }
        });
        // Singt nur einer von drei Durchgängen (etwa der Chor am Schluss), bleibt die Stelle eine Pause.
        if (!ton) return p + f.stille * g.stille + (f.gesang < 0.45 ? 0.3 : 0) - g.stilleBeiSilbe * f.text;
        const klingt = f.toene[ton] + g.nachbar * (f.toene[ton - 1] + f.toene[ton + 1]);
        return p + klingt - g.fremd * (1 - nah[t][ton % 12]) + ((akkorde[t] || []).includes(ton % 12) ? g.akkord : 0);
      });
      wege.push(weg);
    });
    let k = wert.indexOf(Math.max.apply(null, wert));
    const folge = [];
    for (let i = felder.length - 1; i >= 0; i--) { folge.unshift(stufen[k]); k = wege[i][k]; }
    const noten = [];
    folge.forEach(function (ton, i) {
      const letzte = noten[noten.length - 1], dran = letzte && letzte.start + letzte.dauer === i / teilung, f = felder[i];
      if (!ton) {
        // Ein einzelnes stilles Achtel ist meist nur Luftholen.
        if (dran && folge[i + 1] && i % teilung) letzte.dauer += 1 / teilung;
        return;
      }
      const neu = f.silbe < 0 ? f.neu >= (mitModell ? 0.5 : i % teilung ? 0.75 : 0.6) : f.silbe + g.einsatz * f.neu >= g.neuAb;
      if (dran && letzte.ton === ton && !neu) letzte.dauer += 1 / teilung;
      else noten.push({ start: i / teilung, dauer: 1 / teilung, ton: ton });
    });
    return noten;
  }

  // Töne der Akkorde je Takt, als Zahlen 0 bis 11
  function akkordToene(b) {
    return (b.akkorde || []).map(function (t) {
      const s = new Set();
      String(t).split(/\s+/).forEach(function (name) {
        const a = PG.Import.leseAkkord(name, true);
        if (a && !a.pause) a.toene.forEach(function (x) { s.add((a.grund + x + 24) % 12); });
      });
      return Array.from(s);
    });
  }

  // Schreibt die Melodie in die Abschnitte des Lieds. zeiten: Beginn aller Takte und das Ende.
  // v: aus verlauf(), dazu v.noten, wenn das Modell gerechnet hat. Sitzen die Silben schon, geben sie
  // vor, wo ein Ton beginnt; genauer geht es, wenn die Noten selbst n.silbe kennen.
  // Ergebnis: Anteil der Schläge mit einem Ton (0 = keine Stimme gefunden).
  function eintragen(lied, v, zeiten, transponieren) {
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart);
    teilung = vpt === 6 ? 1 : 2;
    const proTakt = vpt * teilung, stimmung = verstimmung(v), still = 0.1 * lautstaerke(v.pegel), durchgaenge = new Map(), g = v.noten ? MIT_MODELL : OHNE_MODELL, mitSilben = !!v.noten && v.noten.some(function (n) { return n.silbe; });
    let takt = 0;
    M.zeitachse(lied).forEach(function (e) {
      if (e.istAuftakt) return;
      const takte = e.baustein.laengeTakte, felder = takt + takte < zeiten.length ? felderVon(v, zeiten, takt, takte, vpt, stimmung, still, g) : null, text = e.baustein.texte[e.textIndex];
      const silben = text && text.silben.length ? new Set(text.silben.map(function (s) { return Math.round(s.position * teilung); })) : null;
      if (felder) durchgaenge.set(e.baustein, (durchgaenge.get(e.baustein) || []).concat([{ felder: felder, silben: silben }]));
      takt += takte;
    });
    let toene = 0, schlaege = 0;
    durchgaenge.forEach(function (liste, b) {
      const felder = mitteln(liste, proTakt, mitSilben), akkorde = akkordToene(b).map(function (a) { return a.map(function (x) { return (x - transponieren + 24) % 12; }); });
      schlaege += b.laengeViertel;
      if (!felder) return;
      b.melodie = notenAus(felder, umfeld(felder, akkorde, proTakt, g), akkorde, proTakt, g, !!v.noten, mitSilben).map(function (n) { return { start: n.start, dauer: n.dauer, ton: n.ton + transponieren }; });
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
