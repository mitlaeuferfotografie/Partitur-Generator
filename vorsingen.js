// Schreibt eine allein gesungene (oder einstimmig gespielte) Melodie auf: Töne, Tempo, Taktart, Tonart.
// Ohne Begleitung fehlen Schlagzeug und Akkorde. Alles kommt darum aus den gesungenen Tönen selbst.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const RATE = 11025, HOP = 110, SUMME = 380, KURZ = 10, LANG = 150; // gesucht wird von 73 bis 1100 Hz
  const DT = HOP / RATE;

  // --- Vom Ton zu einzelnen Noten ------------------------------------------------------

  // x: 22050 Hz mono. Ergebnis je 10 ms: Tonhöhe (0 = keine), Klarheit und Lautstärke
  async function verlauf(x, melden) {
    const n = Math.floor(x.length / 2), y = new Float32Array(n);
    for (let i = 1; i < n - 1; i++) y[i] = 0.25 * x[2 * i - 1] + 0.5 * x[2 * i] + 0.25 * x[2 * i + 1];
    const anzahl = Math.max(0, Math.floor((n - SUMME - LANG - 2) / HOP));
    const hoehe = new Float32Array(anzahl), klar = new Float32Array(anzahl), laut = new Float32Array(anzahl), hell = new Float32Array(anzahl), g = new Float32Array(LANG + 2);
    for (let f = 0; f < anzahl; f++) {
      const a = f * HOP;
      let e0 = 0;
      for (let i = 0; i < SUMME; i++) e0 += y[a + i] * y[a + i];
      let e1 = 0;
      for (let i = 0; i < SUMME; i++) e1 += y[a + KURZ - 1 + i] * y[a + KURZ - 1 + i];
      laut[f] = Math.sqrt(e0 / SUMME);
      let e = 0;
      for (let i = 0; i < SUMME; i++) { const d = y[a + i + 1] - y[a + i]; e += d * d; }
      hell[f] = Math.sqrt(e / SUMME);
      let hoechst = 0;
      for (let t = KURZ - 1; t <= LANG + 1; t++) {
        let r = 0;
        for (let i = 0; i < SUMME; i++) r += y[a + i] * y[a + i + t];
        g[t] = 2 * r / (e0 + e1 + 1e-9);
        if (t >= KURZ && t <= LANG) hoechst = Math.max(hoechst, g[t]);
        e1 += y[a + t + SUMME] * y[a + t + SUMME] - y[a + t] * y[a + t];
      }
      // Der erste hohe Gipfel ist der Grundton, spätere sind seine Vielfachen.
      for (let t = KURZ; t <= LANG; t++) {
        if (g[t] < 0.88 * hoechst || g[t] < g[t - 1] || g[t] < g[t + 1]) continue;
        const k = g[t - 1] - 2 * g[t] + g[t + 1], fein = t + (k ? 0.5 * (g[t - 1] - g[t + 1]) / k : 0);
        hoehe[f] = 69 + 12 * Math.log2(RATE / fein / 440);
        klar[f] = g[t];
        break;
      }
      if (f % 400 === 0) { melden(f / anzahl); await PG.Analyse.pause(); }
    }
    return { hoehe: hoehe, klar: klar, laut: laut, hell: hell };
  }

  function mitte(liste) { const s = Array.from(liste).sort(function (a, b) { return a - b; }); return s.length ? s[s.length >> 1] : 0; }

  // Zerlegt den Verlauf in Noten { start, ende, hoehe } mit ungerundeter Tonhöhe.
  function noten(v) {
    const n = v.hoehe.length, kraeftig = Array.from(v.laut).sort(function (a, b) { return a - b; })[Math.floor(n * 0.9)] || 1;
    const singt = v.hoehe.map(function (h, i) { return h && v.klar[i] > 0.72 && v.laut[i] > 0.09 * kraeftig ? 1 : 0; });
    const glatt = v.hoehe.map(function (h, i) {
      if (!singt[i]) return 0;
      const nah = [];
      for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (singt[k]) nah.push(v.hoehe[k]);
      return mitte(nah);
    });
    const ergebnis = [];
    for (let a = 0; a < n; a++) {
      if (!singt[a]) continue;
      let b = a;
      while (b < n && (singt[b] || singt[b + 1] || singt[b + 2])) b++;
      if (b - a >= 5) stufen(glatt, a, b).forEach(function (s) { teilen(v, s[0], s[1]).forEach(function (t) { ergebnis.push(t); }); });
      a = b;
    }
    const liste = ergebnis.map(function (t) {
      const w = [];
      for (let i = t[0] + Math.floor((t[1] - t[0]) * 0.25); i < t[1] - Math.floor((t[1] - t[0]) * 0.12); i++) if (glatt[i]) w.push(glatt[i]);
      return { start: t[0] * DT, ende: t[1] * DT, hoehe: mitte(w) };
    }).filter(function (t) { return t.hoehe && t.ende - t.start > 0.07; });
    // Ein kurzer Anschleifer gehört zum folgenden Ton.
    for (let i = liste.length - 2; i >= 0; i--) {
      const t = liste[i], n = liste[i + 1];
      if (t.ende - t.start < 0.13 && n.start - t.ende < 0.03 && Math.abs(n.hoehe - t.hoehe) < 2.5) { n.start = t.start; liste.splice(i, 1); }
    }
    // Einzelne Ausreißer um eine Oktave sind Messfehler.
    liste.forEach(function (t, i) {
      const m = mitte(liste.slice(Math.max(0, i - 4), i + 5).map(function (q) { return q.hoehe; }));
      while (t.hoehe - m > 9.5) t.hoehe -= 12;
      while (m - t.hoehe > 9.5) t.hoehe += 12;
    });
    return liste;
  }

  // Treppe mit möglichst wenigen Stufen durch den Verlauf. Das Gleiten zwischen zwei Tönen fällt einer Seite zu.
  function stufen(h, a, b) {
    let tief = Infinity, hoch = -Infinity;
    for (let i = a; i < b; i++) if (h[i]) { tief = Math.min(tief, h[i]); hoch = Math.max(hoch, h[i]); }
    const zahl = Math.round((hoch - tief) / 0.2) + 1, WECHSEL = 5;
    let wert = new Float64Array(zahl);
    const wege = [];
    for (let i = a; i < b; i++) {
      let bester = 0;
      for (let z = 1; z < zahl; z++) if (wert[z] < wert[bester]) bester = z;
      const neu = new Float64Array(zahl), weg = new Int16Array(zahl);
      for (let z = 0; z < zahl; z++) {
        const springt = wert[bester] + WECHSEL < wert[z];
        weg[z] = springt ? bester : z;
        neu[z] = (springt ? wert[bester] + WECHSEL : wert[z]) + (h[i] ? Math.min(1, Math.abs(h[i] - tief - z * 0.2)) : 0);
      }
      wert = neu;
      wege.push(weg);
    }
    let z = 0;
    for (let k = 1; k < zahl; k++) if (wert[k] < wert[z]) z = k;
    const teile = [];
    let ende = b;
    for (let i = b - 1; i >= a; i--) {
      const davor = wege[i - a][z];
      if (davor !== z || i === a) { teile.unshift([i, ende]); ende = i; }
      z = davor;
    }
    return teile;
  }

  // Derselbe Ton mehrmals: Zwischen zwei Silben wird es kurz leiser oder dumpfer (m, n, l).
  function teilen(v, a, b) {
    const dellen = [];
    for (let i = a + 8; i < b - 8; i++) {
      let tiefe = 0;
      [v.laut, v.hell].forEach(function (w) {
        if (w[i] > w[i - 1] || w[i] > w[i + 1]) return;
        let links = 0, rechts = 0;
        for (let k = 2; k <= 11; k++) { if (i - k >= a) links = Math.max(links, w[i - k]); if (i + k < b) rechts = Math.max(rechts, w[i + k]); }
        tiefe = Math.max(tiefe, 1 - w[i] / Math.min(links, rechts));
      });
      if (tiefe < 0.3) continue;
      const vorige = dellen[dellen.length - 1];
      if (!vorige || i - vorige.ort > 11) dellen.push({ ort: i, tiefe: tiefe });
      else if (tiefe > vorige.tiefe) dellen[dellen.length - 1] = { ort: i, tiefe: tiefe };
    }
    // Schnell und regelmäßig ist es keine Silbe, sondern das Beben der Stimme.
    const echt = dellen.filter(function (d, i) {
      const nah = [dellen[i - 1], dellen[i + 1]].filter(function (e) { return e && Math.abs(e.ort - d.ort) < 25; });
      return !nah.length || nah.every(function (e) { return d.tiefe > 1.6 * e.tiefe; });
    });
    const orte = [a].concat(echt.map(function (d) { return d.ort; }), b);
    return orte.slice(0, -1).map(function (o, i) { return [o, orte[i + 1]]; });
  }

  // --- Töne: Tonart und Stimmlage -----------------------------------------------
  // Wer ohne Instrument singt, liegt oft zwischen zwei Klaviertönen. Einzeln gerundet spränge die Melodie dann um Halbtöne.
  // Darum wird die Lage fürs ganze Lied gesucht, zusammen mit der Tonart. Wandern darf sie nur langsam, benannt wird nach dem Anfang.

  const DUR = [0, 2, 4, 5, 7, 9, 11], MOLL = [0, 2, 3, 5, 7, 8, 10];
  const PROFIL = [[5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4], [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4]];

  function runden(liste) {
    const FEIN = 0.1, WEITE = 20, zahl = 2 * WEITE + 1; // Stimmung von -2 bis +2 Halbtönen
    let bestes = null;
    for (let tonart = 0; tonart < 24; tonart++) {
      const grund = tonart % 12, moll = tonart > 11, leiter = moll ? MOLL : DUR;
      const fremd = Array.from({ length: 12 }, function (_, k) {
        const s = (k - grund + 12) % 12;
        return leiter.includes(s) ? 0 : moll && s === 11 ? 0.6 : moll && s === 9 ? 1.5 : 3;
      });
      let wert = new Float64Array(zahl).fill(Infinity);
      for (let z = -5; z <= 5; z++) wert[WEITE + z] = 0;
      const wege = [], toene = [];
      liste.forEach(function (n, i) {
        const neu = new Float64Array(zahl).fill(Infinity), weg = new Int16Array(zahl), ton = new Int16Array(zahl);
        const gewicht = Math.min(1, 0.35 + 2 * (n.ende - n.start));
        for (let z = 0; z < zahl; z++) {
          let p = Infinity;
          for (let k = Math.max(0, z - 3); k <= Math.min(zahl - 1, z + 3); k++) {
            const q = wert[k] + (i ? 1.2 * (z - k) * (z - k) : z === k ? 0 : Infinity);
            if (q < p) { p = q; weg[z] = k; }
          }
          if (p === Infinity) continue;
          const h = n.hoehe - (z - WEITE) * FEIN;
          let am = Infinity;
          for (let t = Math.floor(h) - 1; t <= Math.floor(h) + 2; t++) {
            const q = gewicht * Math.min(8, Math.pow((h - t) / 0.3, 2) / 2) + fremd[(t + 120) % 12];
            if (q < am) { am = q; ton[z] = t; }
          }
          neu[z] = p + am;
        }
        wert = neu; wege.push(weg); toene.push(ton);
      });
      let z = 0;
      for (let k = 1; k < zahl; k++) if (wert[k] < wert[z]) z = k;
      let kosten = wert[z];
      const folge = [];
      for (let i = liste.length - 1; i >= 0; i--) { folge.unshift(toene[i][z]); z = wege[i][z]; }
      let profil = 0, dauer = 0;
      folge.forEach(function (t, i) {
        const d = Math.min(1, liste[i].ende - liste[i].start);
        profil += d * PROFIL[moll ? 1 : 0][(t - grund + 120) % 12];
        dauer += d;
      });
      kosten -= 5 * profil / (dauer || 1);
      if ((folge[folge.length - 1] - grund + 120) % 12 === 0) kosten -= 4; // Lieder enden fast immer auf dem Grundton
      if ([0, moll ? 3 : 4, 7].includes((folge[0] - grund + 120) % 12)) kosten -= 1;
      if (moll) kosten += 1.5;
      if (!bestes || kosten < bestes.kosten) bestes = { kosten: kosten, tonart: tonart, toene: folge };
    }
    return bestes;
  }

  // --- Rhythmus: Tempo, Taktart und Notenlängen ----------------------------------------------
  // Gesucht wird der einfachste Rhythmus, der zu den Abständen der Töne passt. Das Tempo darf schwanken, und
  // nach einem Atemzug darf es verspätet weitergehen.

  const LAENGEN = [[1, 1.2], [2, 0], [3, 1.3], [4, 0.2], [5, 4], [6, 0.6], [7, 4], [8, 0.8], [10, 3], [12, 1.6], [16, 2.5]]; // in Achteln, mit Abzug

  // Wie ungewöhnlich eine Note dieser Länge an dieser Stelle im Takt ist
  function stelle(pos, k, m, sechs) {
    const halb = m === 8 ? 4 : sechs ? 3 : 0;
    let p = pos === 0 ? 0 : pos === halb ? 0.3 : sechs ? 0.7 : pos % 2 ? 0.9 : 0.6;
    if (k >= 4 && pos !== 0 && pos !== halb) p += m === 6 && !sechs && pos === 2 ? 0.6 : 1.3;
    if (k >= 6 && pos !== 0) p += 0.8;
    if (pos + k > m && (pos + k) % m) p += 1.5; // über den Taktstrich gehalten
    return p;
  }

  function rhythmus(liste, m, beginn, o) {
    const n = liste.length, tempi = [];
    const tief = o.bpm ? o.bpm * 0.85 : 50, hoch = o.bpm ? o.bpm * 1.18 : 180;
    for (let bpm = tief; bpm <= hoch; bpm *= 1.03) tempi.push(30 / bpm); // Sekunden je Achtel
    const zahl = tempi.length, breite = zahl * m;
    let wert = new Float64Array(breite).fill(Infinity);
    tempi.forEach(function (e, t) {
      const x = Math.log2(30 / e / (o.bpm || 118)) / (o.bpm ? 0.12 : 0.42);
      wert[t * m + beginn] = (x > 0 ? 3 : 1.5) * x * x + (m === 6 ? 1.5 : 0);
    });
    const wege = [];
    for (let i = 0; i < n - 1; i++) {
      const neu = new Float64Array(breite).fill(Infinity), weg = new Int32Array(breite);
      const abstand = liste[i + 1].start - liste[i].start, pause = Math.max(0, liste[i + 1].start - liste[i].ende);
      for (let t = 0; t < zahl; t++) {
        const e = tempi[t];
        LAENGEN.forEach(function (l) {
          const soll = l[0] * e;
          if (l[0] > 1 && soll > abstand * 1.7 || l[0] < 16 && soll < abstand * 0.45) return;
          let atem = 0;
          if (pause > 0.1 && abstand > soll) atem = Math.min(pause, 0.7, abstand - soll);
          const x = (abstand - atem - soll) / (0.035 + 0.075 * soll), grund = l[1] + Math.min(12, x * x / 2) + (atem > 0.03 ? 0.4 + 2.2 * atem / e / 2 : 0);
          for (let pos = 0; pos < m; pos++) {
            const w = wert[t * m + pos];
            if (w === Infinity) continue;
            const p = w + grund + stelle(pos, l[0], m, o.sechs), nach = (pos + l[0]) % m;
            for (let u = Math.max(0, t - 2); u <= Math.min(zahl - 1, t + 2); u++) {
              const q = p + 0.35 * (u - t) * (u - t);
              if (q < neu[u * m + nach]) { neu[u * m + nach] = q; weg[u * m + nach] = (t * m + pos) * 32 + l[0]; }
            }
          }
        });
      }
      wert = neu; wege.push(weg);
    }
    let bester = 0, kosten = Infinity;
    for (let z = 0; z < breite; z++) {
      const pos = z % m, p = wert[z] + (pos === 0 ? 0 : m === 8 && pos === 4 ? 0.7 : pos % 2 ? 6 : 3);
      if (p < kosten) { kosten = p; bester = z; }
    }
    if (kosten === Infinity) return null;
    const laengen = new Array(n), tempo = new Array(n);
    for (let i = n - 1, z = bester; i >= 0; i--) {
      tempo[i] = tempi[Math.floor(z / m)];
      if (!i) break;
      const w = wege[i - 1][z];
      laengen[i - 1] = w % 32;
      z = Math.floor(w / 32);
    }
    const frei = m - bester % m, letzte = (liste[n - 1].ende - liste[n - 1].start) / tempo[n - 1];
    laengen[n - 1] = Math.max(1, Math.min(frei, Math.round(letzte * 1.15 / 2) * 2 || 1));
    return { kosten: kosten, laengen: laengen, tempo: tempo, m: m, beginn: beginn };
  }

  // Passt je Takt ein Akkord der Tonart zur Melodie? Falsch liegende Taktstriche fallen so auf.
  function klangKosten(r, toene, tonart) {
    const moll = tonart > 11, m = r.m, takte = [];
    let pos = r.beginn;
    r.laengen.forEach(function (k, i) {
      const t = Math.floor(pos / m);
      (takte[t] = takte[t] || []).push([toene[i], Math.min(k, m - pos % m) * (pos % m === 0 ? 1.6 : pos % 2 ? 0.7 : 1)]);
      pos += k;
    });
    const dreiklaenge = (moll ? [[0, 3, 7], [5, 8, 0], [7, 11, 2], [3, 7, 10]] : [[0, 4, 7], [5, 9, 0], [7, 11, 2, 5]]);
    let summe = 0, alle = 0;
    takte.forEach(function (t) {
      const ganz = t.reduce(function (s, x) { return s + x[1]; }, 0);
      summe += Math.min.apply(null, dreiklaenge.map(function (d, i) {
        return t.reduce(function (s, x) { return s + (d.includes((x[0] - tonart % 12 + 120) % 12) ? 0 : x[1]); }, 0) + (i ? 0.1 * ganz : 0);
      }));
      alle += ganz;
    });
    return summe / (alle || 1);
  }

  // Kehrt der Rhythmus nach einem oder zwei Takten wieder?
  function wiederkehr(r) {
    const an = [];
    let pos = r.beginn;
    r.laengen.forEach(function (k) { an[pos] = 1; pos += k; });
    const gleich = function (d) {
      let ja = 0, alle = 0;
      for (let i = r.beginn; i + d < pos; i++) if (an[i] || an[i + d]) { alle++; if (an[i] && an[i + d]) ja++; }
      return alle ? ja / alle : 0;
    };
    return Math.max(gleich(r.m), gleich(2 * r.m));
  }

  // Wann im Lied ein Achtel erklingt: zwischen den Tönen gleichmäßig verteilt
  function uhr(liste, r) {
    const orte = [];
    let pos = r.beginn;
    r.laengen.forEach(function (k) { orte.push(pos); pos += k; });
    const n = orte.length;
    return {
      orte: orte, schluss: pos,
      zeit: function (p) {
        if (p <= orte[0]) return liste[0].start - (orte[0] - p) * r.tempo[0];
        if (p >= orte[n - 1]) return liste[n - 1].start + (p - orte[n - 1]) * r.tempo[n - 1];
        let i = 0;
        while (orte[i + 1] <= p) i++;
        return liste[i].start + (liste[i + 1].start - liste[i].start) * (p - orte[i]) / (orte[i + 1] - orte[i]);
      }
    };
  }

  // Getippt wurde auf jede „1“: Abstand der Tipper vom nächsten Taktanfang, in Achteln
  function neben(liste, r, tipper) {
    const u = uhr(liste, r), starts = [];
    for (let p = 0; p <= u.schluss; p += r.m) starts.push(u.zeit(p));
    return tipper.reduce(function (s, t) { return s + Math.min.apply(null, starts.map(function (z) { return Math.abs(z - t); })) / r.tempo[0]; }, 0);
  }

  // m: aus hoeren(). optionen wie bei PG.Analyse.auswerten: tempoFaktor, taktart (0 = selbst finden), versatz in Schlägen,
  // dazu tipper: { zeiten, dauer } oder nichts
  function auswerten(m, optionen) {
    const o = Object.assign({ tempoFaktor: 1, taktart: 0, versatz: 0 }, optionen), liste = m.liste;
    if (liste.length < 6) throw new Error("Ich höre zu wenige gesungene Töne. Sing bitte das ganze Lied, möglichst nah am Mikrofon.");
    const h = m.gerundet = m.gerundet || runden(liste);
    const suchen = function (arten, bpm, sechs) { // bpm: Viertel pro Minute oder eine Funktion der Taktlänge
      let bestes = null;
      arten.forEach(function (a) {
        for (let beginn = 0; beginn < a; beginn++) {
          const r = rhythmus(liste, a, beginn, { bpm: typeof bpm === "function" ? bpm(a) : bpm, sechs: sechs });
          if (!r) continue;
          r.summe = r.kosten + (beginn === 0 ? 0 : beginn >= a - 2 ? 0.8 : beginn % 2 ? 3 : 1.6)
            + 0.6 * liste.length * klangKosten(r, h.toene, h.tonart) - 0.1 * liste.length * wiederkehr(r);
          if (o.tipper) r.summe += 3 * neben(liste, r, o.tipper.zeiten);
          if (!bestes || r.summe < bestes.summe) bestes = r;
        }
      });
      if (!bestes) throw new Error("Zu diesem Tempo passen die gesungenen Töne nicht.");
      return bestes;
    };
    const sechs = o.taktart === 6, achtel = sechs ? 6 : 2 * o.taktart || 8;
    let r;
    if (o.tipper) {
      r = suchen(o.taktart ? [achtel === 4 ? 8 : achtel] : [8, 6], function (a) { return 30 * (o.taktart ? achtel : a) / o.tipper.dauer; }, sechs);
    } else {
      r = m.rhythmus = m.rhythmus || suchen([8, 6]);
      const art = o.taktart ? (achtel === 6 ? 6 : 8) : r.m;
      if (o.tempoFaktor !== 1 || art !== r.m || sechs) r = suchen([art], 30 / mitte(r.tempo) * o.tempoFaktor, sechs);
    }
    const proTakt = o.taktart ? achtel : r.m, schritt = sechs ? 1 : 2;
    const beginn = (((r.beginn - o.versatz * schritt) % proTakt) + proTakt) % proTakt;
    r = Object.assign({}, r, { m: proTakt, beginn: beginn });
    const u = uhr(liste, r), takte = Math.ceil(u.schluss / proTakt), starts = [];
    for (let i = 0; i <= takte; i++) starts.push(u.zeit(i * proTakt));
    // Kinder und Erwachsene singen in verschiedenen Lagen, geschrieben wird in der Mitte des Notensystems.
    const lage = 12 * Math.round((67 - mitte(h.toene)) / 12);
    const melodie = h.toene.map(function (ton, i) {
      const k = r.laengen[i], gesungen = (liste[i].ende - liste[i].start) / r.tempo[i];
      // Wer deutlich früher aufhört, macht eine Pause.
      const dauer = k >= 4 && gesungen < 0.55 * k ? Math.max(2, 2 * Math.ceil(gesungen / 2)) : k;
      return { start: u.orte[i] / schritt, dauer: dauer / schritt, ton: ton + lage };
    });
    const taktart = proTakt / schritt, achtelZeit = mitte(r.tempo);
    return {
      r: r, toene: h.toene, tonart: h.tonart, bpm: 60 / achtelZeit / schritt, taktart: taktart, melodie: melodie,
      takte: akkorde(melodie, taktart, takte, h.tonart).map(function (text, i) { return { zeit: starts[i], text: text, oder: null }; }),
      ende: starts[takte], teile: [{ start: 0, laenge: takte, art: 0, typ: "Strophe" }]
    };
  }

  // Zu einer Melodie allein gibt es keine gehörten Akkorde. harmonie.js schlägt passende vor, wie beim Eintragen von Hand.
  function akkorde(melodie, taktart, takte, tonart) {
    const M = PG.Model, lied = M.neuesLied();
    M.taktartSetzen(lied, taktart === 6 ? "6/8" : taktart + "/4");
    const b = M.bausteinHinzufuegen(lied, "Strophe", takte);
    M.ablaufHinzufuegen(lied, b.id);
    b.melodie = melodie;
    lied.tonart = tonart;
    PG.Melodie.alsStimme(lied);
    const text = PG.Harmonie.vorschlag(lied, b) || [];
    return Array.from({ length: takte }, function (_, i) { return text[i] || "N.C."; });
  }

  // Setzt die Töne in das fertige Lied. Wiederholte Teile behalten die Töne vom ersten Mal.
  function eintragen(lied, melodie, transponieren) {
    let ab = 0;
    PG.Model.zeitachse(lied).forEach(function (e) {
      if (e.istAuftakt) return;
      const b = e.baustein, laenge = b.laengeViertel;
      if (!b.melodie) b.melodie = melodie.filter(function (n) { return n.start >= ab && n.start < ab + laenge; }).map(function (n) {
        return { start: n.start - ab, dauer: Math.min(n.dauer, ab + laenge - n.start), ton: n.ton + transponieren };
      });
      ab += laenge;
    });
  }

  // toene: Noten aus einem Modell ({ start, dauer, ton }) oder null, dann sucht die App sie selbst.
  async function hoeren(x, melden, toene) {
    const vomModell = toene && toene.length >= 6;
    return {
      modell: !!vomModell,
      liste: vomModell ? toene.map(function (n) { return { start: n.start, ende: n.start + n.dauer, hoehe: n.ton }; }) : noten(await verlauf(x, melden || function () {}))
    };
  }

  PG.Vorsingen = { hoeren: hoeren, auswerten: auswerten, eintragen: eintragen, runden: runden };
})();
