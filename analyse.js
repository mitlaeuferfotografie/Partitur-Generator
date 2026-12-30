// Hört aus einer Musikdatei Tempo, Taktanfänge, Akkorde und Wiederholungen heraus.
// Reine Rechnung ohne Oberfläche; alles bleibt auf dem Gerät.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const RATE = 22050; // Abtastrate, mit der gerechnet wird
  const HOP_EINSATZ = 256; // 11,6 ms: Raster für Toneinsätze
  const HOP_KLANG = 1024; // 46 ms: Raster für Tonhöhen
  const DT = HOP_EINSATZ / RATE;

  // ==========================================================================
  // 1. Merkmale: Toneinsätze und Tonhöhen über die Zeit
  // ==========================================================================

  // Betragsspektren zweier Fenster auf einmal (eines im Real-, eines im Imaginärteil).
  // breite: Länge des Tonausschnitts, falls kürzer als n (feinere Zeit bei gleicher Auflösung)
  function spektrum(n, breite) {
    const b0 = breite || n, rand = (n - b0) / 2;
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), fenster = new Float64Array(n), umkehr = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
    for (let i = 0; i < n; i++) {
      fenster[i] = i < rand || i >= n - rand ? 0 : 0.5 - 0.5 * Math.cos(2 * Math.PI * (i - rand) / b0);
      umkehr[i] = (umkehr[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
    }
    const re = new Float64Array(n), im = new Float64Array(n);
    return function (x, mitteA, mitteB, a, b) {
      for (let i = 0; i < n; i++) {
        const k = umkehr[i];
        re[k] = (x[mitteA - n / 2 + i] || 0) * fenster[i];
        im[k] = (x[mitteB - n / 2 + i] || 0) * fenster[i];
      }
      for (let g = 2; g <= n; g <<= 1) {
        const h = g >> 1, schritt = n / g;
        for (let s = 0; s < n; s += g) {
          for (let j = 0; j < h; j++) {
            const c = cos[j * schritt], d = sin[j * schritt], p = s + j, q = p + h;
            const r = re[q] * c - im[q] * d, m = re[q] * d + im[q] * c;
            re[q] = re[p] - r; im[q] = im[p] - m;
            re[p] += r; im[p] += m;
          }
        }
      }
      for (let k = 1; k < n / 2; k++) {
        const l = n - k;
        a[k] = Math.hypot(re[k] + re[l], im[k] - im[l]) / 2;
        b[k] = Math.hypot(im[k] + im[l], re[l] - re[k]) / 2;
      }
    };
  }

  // Gibt der Oberfläche kurz Zeit. Kein setTimeout: Das bremst der Browser in Hintergrund-Tabs stark.
  function pause() {
    return new Promise(function (r) {
      const kanal = new MessageChannel();
      kanal.port1.onmessage = function () { kanal.port1.close(); r(); };
      kanal.port2.postMessage(0);
    });
  }

  async function einsaetze(x, melden) {
    const N = 1024, anzahl = Math.floor(x.length / HOP_EINSATZ);
    const rechne = spektrum(N);
    const baender = [];
    for (let f = 60; f < 10000; f *= 1.16) {
      const von = Math.max(1, Math.round(f * N / RATE)), bis = Math.max(von + 1, Math.round(f * 1.16 * N / RATE));
      if (!baender.length || baender[baender.length - 1][0] !== von) baender.push([von, bis]);
    }
    const alle = new Float32Array(anzahl), tief = new Float32Array(anzahl), gesang = new Float32Array(anzahl), pegel = new Float32Array(anzahl);
    const a = new Float64Array(N / 2), b = new Float64Array(N / 2);
    let vorher = new Float64Array(baender.length);
    for (let i = 0; i < anzahl; i += 2) {
      rechne(x, i * HOP_EINSATZ, (i + 1) * HOP_EINSATZ, a, b);
      [a, b].forEach(function (mag, nr) {
        const t = i + nr;
        if (t >= anzahl) return;
        const jetzt = new Float64Array(baender.length);
        let fluss = 0, bass = 0, stimme = 0;
        baender.forEach(function (band, k) {
          let summe = 0;
          for (let j = band[0]; j < band[1]; j++) summe += mag[j];
          pegel[t] += summe;
          jetzt[k] = Math.log1p(summe * 2);
          const plus = Math.max(0, jetzt[k] - vorher[k]);
          fluss += plus;
          const f = band[0] * RATE / N;
          if (f < 160) bass += plus;
          if (f > 280 && f < 3500) stimme += plus;
        });
        vorher = jetzt;
        alle[t] = fluss;
        tief[t] = bass;
        gesang[t] = stimme;
      });
      if (i % 2000 === 0) { melden(0.3 * i / anzahl); await pause(); }
    }
    return { alle: schaerfen(alle), tief: schaerfen(tief), gesang: schaerfen(gesang), pegel: pegel };
  }

  // Zieht den gleitenden Mittelwert ab und bringt alles auf vergleichbare Größe.
  function schaerfen(werte) {
    const n = werte.length, w = Math.round(0.4 / DT), summe = new Float64Array(n + 1), neu = new Float32Array(n);
    for (let i = 0; i < n; i++) summe[i + 1] = summe[i] + werte[i];
    let quadrat = 0;
    for (let i = 0; i < n; i++) {
      const von = Math.max(0, i - w), bis = Math.min(n, i + w);
      neu[i] = Math.max(0, werte[i] - (summe[bis] - summe[von]) / (bis - von));
      quadrat += neu[i] * neu[i];
    }
    const norm = Math.sqrt(quadrat / n) || 1;
    for (let i = 0; i < n; i++) neu[i] /= norm;
    return neu;
  }

  async function tonhoehen(x, melden) {
    const N = 8192, anzahl = Math.floor(x.length / HOP_KLANG);
    const rechne = spektrum(N);
    const a = new Float64Array(N / 2), b = new Float64Array(N / 2);
    const von = Math.floor(45 * N / RATE), bis = Math.ceil(2100 * N / RATE);
    const spitzen = []; // je Fenster: abwechselnd Tonhöhe (in Halbtönen) und Stärke
    let sin = 0, cos = 0;
    for (let i = 0; i < anzahl; i += 2) {
      rechne(x, i * HOP_KLANG, (i + 1) * HOP_KLANG, a, b);
      [a, b].forEach(function (mag, nr) {
        if (i + nr >= anzahl) return;
        const liste = [];
        for (let k = von; k < bis; k++) {
          if (mag[k] <= mag[k - 1] || mag[k] < mag[k + 1] || mag[k] < 0.05) continue;
          const l = Math.log(mag[k - 1] + 1e-9), m = Math.log(mag[k]), r = Math.log(mag[k + 1] + 1e-9);
          const versatz = Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / (l - 2 * m + r) || 0));
          const midi = 69 + 12 * Math.log2((k + versatz) * RATE / N / 440);
          liste.push(midi, mag[k]);
          if (midi > 50) {
            sin += Math.sqrt(mag[k]) * Math.sin(2 * Math.PI * midi);
            cos += Math.sqrt(mag[k]) * Math.cos(2 * Math.PI * midi);
          }
        }
        spitzen.push(liste);
      });
      if (i % 300 === 0) { melden(0.3 + 0.7 * i / anzahl); await pause(); }
    }
    const stimmung = Math.atan2(sin, cos) / (2 * Math.PI); // Abweichung von 440 Hz in Halbtönen
    const klang = [], bass = [];
    spitzen.forEach(function (liste) {
      const c = new Float64Array(12), t = new Float64Array(12);
      for (let k = 0; k < liste.length; k += 2) {
        const midi = liste[k] - stimmung, ton = Math.round(midi), daneben = midi - ton;
        const w = Math.sqrt(liste[k + 1]) * Math.exp(-daneben * daneben / 0.08);
        const klasse = ((ton % 12) + 12) % 12;
        c[klasse] += w * Math.exp(-Math.pow((midi - 60) / 15, 2) / 2);
        if (midi < 55) t[klasse] += w * Math.exp(-Math.pow((midi - 42) / 8, 2) / 2);
      }
      klang.push(c);
      bass.push(t);
    });
    return { klang: klang, bass: bass };
  }

  // Liest eine Musikdatei als Mono-Ton in der Rechenrate (nur im Browser).
  async function dekodieren(datei) {
    let puffer;
    try {
      puffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await datei.arrayBuffer());
    } catch (fehler) {
      throw new Error("Diese Datei kann der Browser nicht als Musik lesen.");
    }
    if (puffer.duration > 900) throw new Error("Die Aufnahme ist länger als 15 Minuten. Bitte ein einzelnes Lied wählen.");
    const mono = new Float32Array(puffer.length);
    for (let k = 0; k < puffer.numberOfChannels; k++) {
      const x = puffer.getChannelData(k);
      for (let i = 0; i < mono.length; i++) mono[i] += x[i] / puffer.numberOfChannels;
    }
    return mono;
  }

  // samples: Float32Array, mono, 22050 Hz
  async function merkmale(samples, melden) {
    const m = melden || function () {};
    const e = await einsaetze(samples, m);
    const t = await tonhoehen(samples, m);
    return { einsatz: e.alle, tief: e.tief, gesang: e.gesang, pegel: e.pegel, klang: t.klang, bass: t.bass, dauer: samples.length / RATE };
  }

  // Gesungene Töne klingen für die Akkordsuche wie Akkorde. Ist die Stimme getrennt (stimme, 22050 Hz), zählt darum vor allem der
  // Rest der Aufnahme. Legt m.begleitung an und liefert true, sobald die Stimme wirklich zur Aufnahme passt.
  const OHNE_STIMME = 0.8;
  async function ohneGesang(m, lied, stimme, melden) {
    const n = Math.min(lied.length, stimme.length);
    let mal = 0, laut = 0, leise = 0;
    for (let i = 0; i < n; i++) { mal += lied[i] * stimme[i]; laut += lied[i] * lied[i]; leise += stimme[i] * stimme[i]; }
    if (!(mal / Math.sqrt(laut * leise) > 0.2)) return false; // kein Gesang, oder die Datei ist verschoben
    const rest = Float32Array.from(lied), faktor = mal / leise;
    for (let i = 0; i < n; i++) rest[i] -= faktor * stimme[i];
    const t = await tonhoehen(rest, melden);
    const mischen = function (ganz, ohne) {
      return ganz.map(function (c, i) { return ohne[i] ? c.map(function (x, k) { return (1 - OHNE_STIMME) * x + OHNE_STIMME * ohne[i][k]; }) : c; });
    };
    m.begleitung = { klang: mischen(m.klang, t.klang), bass: mischen(m.bass, t.bass) };
    return true;
  }

  // ==========================================================================
  // 2. Schläge
  // ==========================================================================

  function hoerbar(m) {
    const sortiert = Float32Array.from(m.pegel).sort();
    const schwelle = sortiert[Math.floor(sortiert.length * 0.9)] * 0.04;
    let von = 0, bis = m.pegel.length - 1;
    while (von < bis && m.pegel[von] < schwelle) von++;
    while (bis > von && m.pegel[bis] < schwelle) bis--;
    return [von * DT, bis * DT];
  }

  // Schläge pro Minute: Wie gut passt das Stück zu sich selbst, um n Schläge verschoben?
  function tempoSchaetzen(env) {
    const max = Math.round(6 / DT), n = env.length, selbst = new Float64Array(max + 2);
    for (let l = 1; l <= max + 1; l++) {
      let s = 0;
      for (let i = l; i < n; i++) s += env[i] * env[i - l];
      selbst[l] = s / (n - l);
    }
    const wert = function (l) { const i = Math.floor(l); return i > max ? 0 : selbst[i] + (l - i) * (selbst[i + 1] - selbst[i]); };
    let bestes = 0, tempo = 100;
    for (let bpm = 50; bpm <= 200; bpm *= 1.002) {
      const l = 60 / bpm / DT;
      const passt = wert(l) + wert(2 * l) + 0.5 * wert(3 * l) + wert(4 * l) - 0.6 * wert(1.5 * l);
      const p = passt * Math.exp(-Math.pow(Math.log2(bpm / 108) / 0.75, 2) / 2);
      if (p > bestes) { bestes = p; tempo = bpm; }
    }
    return tempo;
  }

  // Beste Kette von Schlägen: starke Einsätze, möglichst gleichmäßige Abstände.
  function schlaegeFinden(env, bpm) {
    const periode = 60 / bpm / DT, n = env.length;
    const weich = new Float32Array(n);
    for (let i = 0; i < n; i++) for (let k = -3; k <= 3; k++) weich[i] += (env[i + k] || 0) * Math.exp(-k * k / 4);
    const punkte = new Float64Array(n), herkunft = new Int32Array(n).fill(-1);
    const von = Math.round(periode * 0.6), bis = Math.round(periode * 1.7);
    const strafe = [];
    for (let d = von; d <= bis; d++) strafe.push(150 * Math.pow(Math.log(d / periode), 2));
    for (let i = 0; i < n; i++) {
      let best = 0, k = -1;
      for (let d = von; d <= bis && d <= i; d++) {
        const p = punkte[i - d] - strafe[d - von];
        if (p > best) { best = p; k = i - d; }
      }
      punkte[i] = weich[i] + best;
      herkunft[i] = k;
    }
    let ende = n - 1;
    for (let i = Math.max(0, n - 1 - Math.round(periode * 1.2)); i < n; i++) if (punkte[i] > punkte[ende]) ende = i;
    const kette = [];
    for (let i = ende; i >= 0; i = herkunft[i]) { kette.unshift(i * DT); if (herkunft[i] < 0) break; }
    return kette;
  }

  // Wie stark steckt dieses Tempo in den Toneinsätzen?
  function tempoStaerke(env, bpm) {
    const w = 2 * Math.PI * bpm / 60 * DT, c = Math.cos(w), d = Math.sin(w);
    let x = 1, y = 0, re = 0, im = 0;
    for (let i = 0; i < env.length; i++) {
      re += env[i] * x; im += env[i] * y;
      const h = x * c - y * d;
      y = x * d + y * c;
      x = h;
    }
    return Math.hypot(re, im);
  }

  // Gleichmäßig eingespielte Musik verrät ihr Tempo als scharfe Spitze im Spektrum
  // der Toneinsätze. Liefert null, wenn das Tempo schwankt.
  function festesTempo(env) {
    const n = env.length;
    const staerke = function (bpm) { return tempoStaerke(env, bpm); };
    const schritt = Math.min(0.2, 12 / (n * DT));
    const werte = [];
    const suchen = function (von, bis) {
      for (let bpm = von; bpm <= bis; bpm += schritt) werte.push([staerke(bpm), bpm]);
      const spitze = werte.reduce(function (p, q) { return q[0] > p[0] ? q : p; });
      const verwandt = function (bpm) {
        return [0.25, 0.5, 1, 2].some(function (f) { return Math.abs(bpm - spitze[1] * f) < 4; });
      };
      const rest = werte.reduce(function (m, q) { return verwandt(q[1]) ? m : Math.max(m, q[0]); }, 0);
      if (spitze[0] < rest * 1.7) return null;
      let best = spitze;
      for (let d = -schritt; d <= schritt; d += schritt / 20) {
        const p = staerke(spitze[1] + d);
        if (p > best[0]) best = [p, spitze[1] + d];
      }
      return best[1];
    };
    // Bei Synkopen sind oft nur die Achtel gleichmäßig zu hören (282 bei Tempo 141). Darum als Zweites der Achtelpuls.
    let bpm = suchen(60, 220);
    const ausAchteln = !bpm;
    if (ausAchteln) {
      bpm = suchen(220 + schritt, 340);
      if (!bpm) return null;
      if (bpm > 220) bpm /= 2;
    }
    const fern = function (x) { return Math.abs(Math.log2(x / 108)); };
    if (fern(bpm / 2) < fern(bpm)) bpm /= 2;
    return { bpm: bpm, ausAchteln: ausAchteln };
  }

  // Festes Raster: Tempo und Versatz, bei denen die Schläge die Einsätze am besten treffen.
  function festesRaster(env, bpm) {
    const am = function (t) {
      const i = t / DT, k = Math.floor(i), r = i - k;
      return (env[k] || 0) * (1 - r) + (env[k + 1] || 0) * r;
    };
    const dauer = env.length * DT, mitte = dauer / 2;
    let best = { p: -1 };
    for (let k = -8; k <= 8; k++) {
      const d = 60 / bpm * (1 + k * 0.002 / mitte); // höchstens 16 ms Abweichung am Rand
      for (let v = 0; v < 1; v += 0.01) {
        let p = 0;
        for (let t = (mitte + v * d) % d; t < dauer; t += d) p += am(t);
        if (p > best.p) best = { p: p, d: d, start: (mitte + v * d) % d };
      }
    }
    const zeiten = [];
    // Beginnt das Lied sofort, liegt der erste Schlag gemessen knapp vor 0. Ohne ihn fehlte der ganze erste Takt.
    if (best.start > best.d - 0.02) zeiten.push(0);
    for (let t = best.start; t < dauer; t += best.d) zeiten.push(t);
    return { fest: true, zeiten: zeiten, schlag: best.d };
  }

  function schlagRaster(env) {
    const t = festesTempo(env);
    if (!t) return freiesRaster(env, tempoSchaetzen(env));
    return t.ausAchteln ? passendesRaster(env, t.bpm) : festesRaster(env, t.bpm);
  }

  // Das Tempo stimmt, aber das Lied kann zwischendurch stocken. Dann muss das Raster mitgehen.
  function passendesRaster(env, bpm) {
    const fest = festesRaster(env, bpm), frei = freiesRaster(env, bpm);
    frei.gemessen = true; // Tempo nicht mehr auf das 1,5-Fache prüfen
    const treffer = function (raster) {
      return raster.zeiten.reduce(function (s, zeit) {
        const i = Math.round(zeit / DT);
        return s + Math.max(env[i - 1] || 0, env[i] || 0, env[i + 1] || 0);
      }, 0) / raster.zeiten.length;
    };
    return treffer(fest) > treffer(frei) * 0.85 ? fest : frei;
  }

  function freiesRaster(env, bpm) {
    const kette = schlaegeFinden(env, bpm);
    if (kette.length < 8) throw new Error("In dieser Datei ist kein Takt zu erkennen.");
    const abstaende = kette.slice(1).map(function (t, i) { return t - kette[i]; }).sort(function (a, b) { return a - b; });
    return { fest: false, zeiten: glaetten(kette), schlag: abstaende[Math.floor(abstaende.length / 2)] };
  }

  function glaetten(z) {
    return z.map(function (t, i) { return i && i < z.length - 1 ? (z[i - 1] + 2 * t + z[i + 1]) / 4 : t; });
  }

  function tempoAendern(raster, faktor) {
    const z = raster.zeiten;
    let neu = z;
    if (faktor > 1) neu = z.flatMap(function (t, i) {
      return Array.from({ length: i < z.length - 1 ? faktor : 1 }, function (_, k) { return k ? t + (z[i + 1] - t) * k / faktor : t; });
    });
    if (faktor === 0.5) {
      const summe = function (r) { return z.reduce(function (s, t, i) { return s + (i % 2 === r ? raster.staerke[i] : 0); }, 0); };
      const r = summe(1) > summe(0) ? 1 : 0;
      neu = z.filter(function (t, i) { return i % 2 === r; });
    }
    return { fest: raster.fest, zeiten: neu, schlag: raster.schlag / faktor };
  }

  // ==========================================================================
  // 3. Akkorde und Takte
  // ==========================================================================

  function normiert(v) {
    let s = 0;
    for (const x of v) s += x * x;
    s = Math.sqrt(s) || 1;
    return Array.from(v, function (x) { return x / s; });
  }
  function aehnlich(a, b) { return a.reduce(function (s, x, i) { return s + x * b[i]; }, 0); }

  function zentriert(v) {
    const mittel = v.reduce(function (s, x) { return s + x; }, 0) / v.length;
    return normiert(v.map(function (x) { return x - mittel; }));
  }

  // Klang zwischen zwei Zeitpunkten; der Rand wird ausgespart, dort klingt noch der Nachbar.
  function klangZwischen(reihe, von, bis) {
    const dt = HOP_KLANG / RATE, c = new Float64Array(12), rand = (bis - von) * 0.12;
    const a = Math.round((von + rand) / dt), b = Math.max(a + 1, Math.round((bis - rand) / dt));
    for (let i = a; i < b && i < reihe.length; i++) for (let k = 0; k < 12; k++) c[k] += reihe[i][k];
    return c;
  }

  // Muster für 12 Dur- und 12 Moll-Dreiklänge mit etwas Obertonanteil; je einmal
  // ohne und mit kleiner Septime, gezählt wird beides als derselbe Dreiklang.
  const MUSTER = [];
  for (let art = 0; art < 2; art++) {
    for (let g = 0; g < 12; g++) {
      const toene = [[0, 1], [art ? 3 : 4, 0.85], [7, 0.9]];
      MUSTER.push([toene, toene.concat([[10, 0.6]])].map(function (liste) {
        const v = new Float64Array(12);
        liste.forEach(function (t) {
          const ton = (g + t[0]) % 12;
          v[ton] += t[1];
          v[(ton + 7) % 12] += t[1] * 0.18;
          v[(ton + 4) % 12] += t[1] * 0.06;
        });
        return normiert(v);
      }));
    }
  }
  const BASS = 0.15;

  function akkordPunkte(klang, bass) {
    const k = normiert(klang), b = normiert(bass);
    return MUSTER.map(function (m, i) {
      const g = i % 12;
      return Math.max(aehnlich(k, m[0]), aehnlich(k, m[1]) - 0.02) + BASS * b[g] + BASS * 0.25 * b[(g + 7) % 12];
    });
  }

  // Zweite Meinung vom Modell ChordNet (erkenner.js), falls geladen: m.modell. Sie zählt nur schwach mit. Allein ist das
  // Modell nicht besser, mit höherem Gewicht werden einzelne Lieder schlechter.
  const ZWEITE = 0.05;
  function mitModell(punkte, modell, von, bis) {
    const anzahl = modell.werte.length / 24, a = Math.min(anzahl - 1, Math.max(0, Math.round(von / modell.schritt)));
    const b = Math.min(anzahl, Math.max(a + 1, Math.round(bis / modell.schritt)));
    return punkte.map(function (p, k) {
      let summe = 0;
      for (let i = a; i < b; i++) summe += modell.werte[i * 24 + k];
      return p + ZWEITE * summe / (b - a);
    });
  }

  const SPRUNG = 7;

  // Taktart und Lage der „1“: Akkorde wechseln und Bässe setzen bevorzugt dort ein.
  function taktFinden(schlagklang, betont, taktart, versatz) {
    const n = schlagklang.length;
    const neu = schlagklang.map(function (c, i) {
      if (i < 2 || i > n - 2) return 0;
      const vor = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (k) { return schlagklang[i - 1][k] + schlagklang[i - 2][k]; });
      const nach = vor.map(function (x, k) { return c[k] + (schlagklang[i + 1] || c)[k]; });
      return 1 - aehnlich(normiert(vor), normiert(nach));
    });
    const z = function (werte) {
      const mittel = werte.reduce(function (s, x) { return s + x; }, 0) / n;
      const streu = Math.sqrt(werte.reduce(function (s, x) { return s + (x - mittel) * (x - mittel); }, 0) / n) || 1;
      return werte.map(function (x) { return Math.max(-2, Math.min(3, (x - mittel) / streu)); });
    };
    const a = z(neu), b = z(betont);
    const kandidaten = [];
    (taktart ? [taktart] : [4, 3]).forEach(function (m) {
      for (let r = 0; r < m; r++) {
        let s = 0, anzahl = 0;
        for (let i = r; i < n; i += m) { s += a[i] + 0.45 * b[i]; anzahl++; }
        // Bei längeren Takten ist ein zufällig hoher Wert wahrscheinlicher, daher Wurzel aus m.
        kandidaten.push({ takt: m, p: s / anzahl / Math.sqrt(m - 1 || 1) * (m === 3 && !taktart ? 0.75 : 1) });
      }
    });
    kandidaten.sort(function (x, y) { return y.p - x.p; });
    const m = kandidaten[0].takt;
    // Aufnahmen schieben manchmal Schläge ein (Pause, halber Takt). Ein einzelner
    // Takt darf deshalb kürzer oder länger sein, wenn danach alles besser passt.
    const laengen = { 2: [3], 3: [2, 4, 5], 4: [3, 5, 6], 6: [3, 9] }[m];
    const summe = [], herkunft = [];
    for (let i = 0; i < n; i++) {
      let best = i < m ? 0 : -Infinity, k = -1;
      if (i >= m) { best = summe[i - m]; k = i - m; }
      laengen.forEach(function (l) {
        if (i >= l && summe[i - l] - SPRUNG > best) { best = summe[i - l] - SPRUNG; k = i - l; }
      });
      summe.push(best + a[i] + 0.45 * b[i]);
      herkunft.push(k);
    }
    let i = n - m;
    for (let k = n - m; k < n; k++) if (summe[k] > summe[i]) i = k;
    const anfaenge = [];
    for (; i >= 0; i = herkunft[i]) anfaenge.unshift(i);
    const schub = versatz ? ((versatz % m) + m) % m : 0;
    return { takt: m, anfaenge: anfaenge.map(function (x) { return x + schub; }).filter(function (x) { return x < n; }) };
  }

  // Beste Akkordfolge: Wechsel kosten etwas, auf der „1“ am wenigsten.
  function akkordFolge(punkte, takt) {
    const kosten = function (i) {
      const s = i % takt;
      if (s === 0) return 0.05;
      return (takt === 4 && s === 2) || (takt === 6 && s === 3) ? 0.12 : takt === 2 ? 0.25 : 0.8;
    };
    let vorher = null;
    const wege = [];
    punkte.forEach(function (p, i) {
      const wert = p.map(function (x, a) { return x * 1.6; });
      if (!vorher) { vorher = wert; wege.push(null); return; }
      let b = 0;
      vorher.forEach(function (x, a) { if (x > vorher[b]) b = a; });
      const weg = new Int8Array(24);
      vorher = wert.map(function (x, a) {
        const wechsel = vorher[b] - kosten(i);
        weg[a] = vorher[a] >= wechsel ? a : b;
        return x + Math.max(vorher[a], wechsel);
      });
      wege.push(weg);
    });
    const folge = new Array(punkte.length);
    let a = vorher.indexOf(Math.max.apply(null, vorher));
    for (let i = punkte.length - 1; i >= 0; i--) { folge[i] = a; if (i) a = wege[i][a]; }
    return folge;
  }

  // Wo liegt der gewählte Akkord nur knapp vor dem nächstbesten? Leiterfremde Akkorde brauchen mehr Vorsprung.
  // Ergebnis je Takt: null oder zwei andere Fassungen des Taktes (Akkorde je Schlag).
  function zweifel(takte, punkte, takt) {
    const t0 = tonart(takte), grundton = t0 < 12 ? t0 : (t0 + 3) % 12;
    const eigen = function (a) { return (a < 12 ? [0, 5, 7] : [2, 4, 9]).includes((a - grundton + 24) % 12); };
    const stellen = takte.map(function (t, nr) {
      const teile = [];
      for (let von = 0; von < takt;) {
        const akkord = t.akkorde[von];
        let bis = von;
        while (bis < takt && t.akkorde[bis] === akkord) bis++;
        const summe = punkte[0].map(function () { return 0; });
        for (let i = von; i < bis; i++) punkte[nr * takt + i].forEach(function (x, a) { summe[a] += x / (bis - von); });
        const andere = summe.map(function (_, a) { return a; }).filter(function (a) { return a !== akkord; }).sort(function (a, b) { return summe[b] - summe[a]; });
        teile.push({ von: von, bis: bis, akkord: akkord, andere: andere, abstand: summe[akkord] - summe[andere[0]] });
        von = bis;
      }
      return teile;
    });
    const mitte = stellen.map(function (teile) { return Math.min.apply(null, teile.map(function (s) { return s.abstand; })); })
      .sort(function (a, b) { return a - b; })[stellen.length >> 1];
    return stellen.map(function (teile, nr) {
      const enge = function (s) { return s.abstand / mitte / (eigen(s.akkord) ? 0.4 : 0.8); };
      const s = teile.reduce(function (a, b) { return enge(b) < enge(a) ? b : a; });
      if (!(enge(s) < 1)) return null;
      const mit = function (neu) { return takte[nr].akkorde.map(function (a, i) { return i >= s.von && i < s.bis ? neu : a; }); };
      const nachbar = teile.find(function (x) { return x !== s; });
      return [mit(s.andere[0]), nachbar ? takte[nr].akkorde.map(function () { return nachbar.akkord; }) : mit(s.andere[1])];
    });
  }

  // ==========================================================================
  // 4. Wiederholungen
  // ==========================================================================

  const GLEICH = 0.75;

  // Wie ähnlich klingt jeder Takt jedem anderen? taktklang: je Takt ein Vektor je Schlag.
  function vergleichen(taktklang) {
    return taktklang.map(function (x) {
      return taktklang.map(function (y) { return x.reduce(function (s, v, q) { return s + aehnlich(v, y[q]); }, 0) / x.length; });
    });
  }

  // Ähnlichkeit zweier Takte samt ihrer Nachbarn: Ein einzelner Takt kann zufällig passen.
  function umgebung(tafel, i, j, weite) {
    let summe = 0, zahl = 0;
    for (let k = -weite; k <= weite; k++) {
      if (tafel[i + k] === undefined || tafel[i + k][j + k] === undefined) continue;
      summe += tafel[i + k][j + k];
      zahl++;
    }
    return zahl > weite ? summe / zahl : 0;
  }

  // Viele Popsongs laufen ganz über dieselben vier oder acht Takte. Ergebnis: { laenge, beginn } oder null.
  function schleife(tafel) {
    for (const laenge of [4, 8]) {
      const n = tafel.length - laenge;
      if (n < 2 * laenge) return null;
      let zahl = 0, beginn = -1;
      for (let i = 0; i < n; i++) if (umgebung(tafel, i, i + laenge, 1) > 0.6) { zahl++; if (beginn < 0) beginn = i; }
      if (zahl >= 0.95 * n) return { laenge: laenge, beginn: beginn % laenge };
    }
    return null;
  }

  // In solchen Liedern verraten die Akkorde nicht, wo ein Teil beginnt, wohl aber, wo die Schleife beginnt. Dorthin rücken die Schnitte.
  function aufSchleife(teile, s, n) {
    const schnitte = Array.from(new Set(teile.map(function (t) {
      return t.start ? Math.max(0, s.beginn + Math.round((t.start - s.beginn) / s.laenge) * s.laenge) : 0;
    }))).filter(function (x) { return x < n; }).sort(function (a, b) { return a - b; });
    return schnitte.map(function (von, i) {
      const bis = i + 1 < schnitte.length ? schnitte[i + 1] : n;
      const anteil = function (t) { return Math.min(bis, t.start + t.laenge) - Math.max(von, t.start); };
      return { start: von, laenge: bis - von, art: teile.reduce(function (a, b) { return anteil(b) > anteil(a) ? b : a; }).art };
    });
  }

  // Klingt eine Stelle samt Umgebung wie andere, zählen deren Akkorde zur Hälfte mit. Das mittelt Gesang und
  // Geräusche heraus, auch wo die Teile falsch geschnitten sind. punkte: je Schlag 24 Akkordwerte.
  function mitAehnlichen(punkte, tafel, takt) {
    return tafel.flatMap(function (_, t) {
      const andere = tafel.map(function (_, j) { return { takt: j, gewicht: j === t ? 0 : 2 * umgebung(tafel, t, j, 2) - 1 }; })
        .filter(function (x) { return x.gewicht > 0; }).sort(function (a, b) { return b.gewicht - a.gewicht; }).slice(0, 12);
      const summe = andere.reduce(function (s, x) { return s + x.gewicht; }, 0), anteil = 0.5 * Math.min(1, summe);
      return punkte.slice(t * takt, (t + 1) * takt).map(function (hier, q) {
        if (!summe) return hier;
        return hier.map(function (x, a) {
          return (1 - anteil) * x + anteil * andere.reduce(function (s, y) { return s + y.gewicht * punkte[y.takt * takt + q][a]; }, 0) / summe;
        });
      });
    });
  }

  // Sucht wiederkehrende Teile: immer zuerst den, der am meisten Takte abdeckt.
  // Was übrig bleibt, kommt nur einmal vor.
  function gliedern(tafel) {
    const n = tafel.length;
    const gleich = function (i, j, laenge) {
      let s = 0, schlechtester = 1;
      for (let k = 0; k < laenge; k++) {
        s += tafel[i + k][j + k];
        schlechtester = Math.min(schlechtester, tafel[i + k][j + k]);
      }
      return (s / laenge + schlechtester) / 2 >= GLEICH; // ein abweichender Takt macht zwei Teile verschieden
    };
    const belegt = new Array(n).fill(false);
    const frei = function (i, laenge) {
      for (let k = i; k < i + laenge; k++) if (k >= n || belegt[k]) return false;
      return true;
    };
    // Übliche Längen werden bevorzugt, ganz kurze Schnipsel nicht.
    const gewicht = function (l) { return l === 4 ? 0.75 : l % 4 === 0 ? 1 : l % 2 === 0 ? 0.8 : 0.7; };
    const teile = [];
    let art = 0;
    for (;;) {
      let best = null;
      for (let laenge = 4; laenge <= 16; laenge++) {
        for (let i = 0; i + 2 * laenge <= n; i++) {
          if (!frei(i, laenge)) continue;
          const orte = [i];
          for (let j = i + laenge; j + laenge <= n; j++) {
            if (j >= orte[orte.length - 1] + laenge && frei(j, laenge) && gleich(i, j, laenge)) orte.push(j);
          }
          const wert = orte.length * laenge * gewicht(laenge);
          if (orte.length > 1 && (!best || wert > best.wert)) best = { wert: wert, orte: orte, laenge: laenge };
        }
      }
      if (!best) break;
      best.orte.forEach(function (o) {
        teile.push({ start: o, laenge: best.laenge, art: art });
        belegt.fill(true, o, o + best.laenge);
      });
      art++;
    }
    for (let i = 0; i < n; i++) {
      if (belegt[i]) continue;
      let ende = i;
      while (ende < n && !belegt[ende]) ende++;
      teile.push({ start: i, laenge: ende - i, art: art++ });
      i = ende;
    }
    teile.sort(function (x, y) { return x.start - y.start; });
    const nummern = {};
    teile.forEach(function (t) {
      if (!(t.art in nummern)) nummern[t.art] = Object.keys(nummern).length;
      t.art = nummern[t.art];
    });
    return teile;
  }

  // ==========================================================================
  // 5. Alles zusammen
  // ==========================================================================

  // Ergebnis: takte: [{ zeit, akkorde, oder }], oder = zwei andere Fassungen, wenn der Takt unsicher ist, sonst null.
  // optionen: { tempoFaktor: 0.5|1|2, taktart: 0 (automatisch, nie 6)|2|3|4|6 (6/8), versatz: Schläge }
  function auswerten(m, optionen) {
    if (!m.raster) {
      // Das Messfenster reicht in die Zukunft, Einsätze erscheinen darum 7 ms zu früh.
      const messen = function (raster) { raster.zeiten = raster.zeiten.map(function (t) { return t + 0.007; }); return raster; };
      const setzen = function (raster) {
        m.raster = raster;
        raster.staerke = raster.zeiten.map(function (t) { return m.tief[Math.round(t / DT)] || 0; });
      };
      const raster = messen(schlagRaster(m.einsatz));
      setzen(raster);
      const e = taktweise(m, {});
      if (halbSoSchnell(e)) setzen(tempoAendern(m.raster, 2));
      else if (!raster.fest && !raster.gemessen && e.bpm * 1.5 < 200) {
        setzen(messen(freiesRaster(m.einsatz, e.bpm * 1.5)));
        if (taktKlarheit(taktweise(m, {})) < taktKlarheit(e) + 0.04) setzen(raster);
      }
      const gehoert = taktweise(m, {});
      if (andereTeilung(m, gehoert.taktart) > ANDERS[gehoert.taktart]) {
        const bpm = gehoert.bpm * (gehoert.taktart === 3 ? 4 / 3 : 3 / 4);
        setzen(messen(m.raster.fest ? festesRaster(m.einsatz, bpm) : freiesRaster(m.einsatz, bpm)));
      }
      if (klangZwischenSchlaegen(m) > ZWISCHEN) m.raster = halbVersetzt(m);
    }
    return taktweise(m, optionen);
  }

  // Bei Synkopen (Betonung auf 1, 2und, 4und) sitzt das Raster manchmal auf den Achteln zwischen den Schlägen.
  function halbVersetzt(m) {
    const alt = m.raster, z = alt.zeiten;
    const zeiten = z.map(function (t, i) { return t + (i + 1 < z.length ? z[i + 1] - t : alt.schlag) / 2; });
    if (zeiten[0] >= alt.schlag) zeiten.unshift(zeiten[0] - alt.schlag);
    return Object.assign({}, alt, { zeiten: zeiten, staerke: zeiten.map(function (t) { return m.tief[Math.round(t / DT)] || 0; }) });
  }

  // Akkorde wechseln eher auf den Schlägen als dazwischen. Über 1: Der Klang ändert sich zwischen den Schlägen stärker.
  const ZWISCHEN = 1.15;
  function klangZwischenSchlaegen(m) {
    const z = m.raster.zeiten, halb = m.raster.schlag / 2;
    const eins = m.klang.map(function (c) { const n = Math.hypot.apply(null, c) || 1; return c.map(function (x) { return x / n; }); });
    const wechsel = function (t) { return 1 - aehnlich(normiert(klangZwischen(eins, t - halb, t)), normiert(klangZwischen(eins, t, t + halb))); };
    let auf = 1e-6, dazwischen = 0;
    for (let i = 1; i + 2 < z.length; i++) {
      auf += wechsel(z[i]);
      dazwischen += wechsel((z[i] + z[i + 1]) / 2);
    }
    return dazwischen / auf;
  }

  // Ein gleich langer Takt lässt sich in drei oder in vier Schläge teilen. Synkopen wie 3+3+2 klingen für die
  // Tempomessung nach drei Schlägen (141 im 4/4-Takt wird zu 106 im 3/4-Takt). Verglichen werden die Einsätze an den
  // Stellen, die nur zur anderen Teilung gehören, mit denen, die nur zur gehörten gehören. Über 1 heißt: andere Teilung.
  // Für drei statt vier Schläge ist die Grenze höher, weil ein Swing-Lied 1,4 erreicht.
  const ANDERS = { 3: 1, 4: 3 };
  function andereTeilung(m, takt) {
    const z = m.raster.zeiten;
    // Geschwungene Achtel (Shuffle) treffen im 4/4-Takt auch auf Sechstel. Für drei Schläge müssen darum der zweite und
    // der dritte Schlag beide zu hören sein, der schwächere zählt.
    const mittel = function (stelle, lage) {
      let summe = 0, anzahl = 0;
      for (let i = lage; i + takt < z.length; i += takt) {
        const k = Math.floor(stelle * takt + 1e-9), t = z[i + k] + (z[i + k + 1] - z[i + k]) * (stelle * takt - k);
        const f = Math.round((t - 0.007) / DT); // die 7 ms aus auswerten zurück
        summe += Math.max(m.einsatz[f - 1] || 0, m.einsatz[f] || 0, m.einsatz[f + 1] || 0);
        anzahl++;
      }
      return anzahl ? summe / anzahl : 0;
    };
    const alle = function (stellen, lage) {
      return stellen.reduce(function (s, x) { return s + mittel(x, lage); }, 0) / stellen.length;
    };
    let wert = 0;
    for (let lage = 0; lage < takt; lage++) {
      const p = takt === 3
        ? alle([1 / 8, 1 / 4, 3 / 8, 5 / 8, 3 / 4, 7 / 8], lage) / (alle([1 / 6, 1 / 3, 2 / 3, 5 / 6], lage) || 0.01)
        : Math.min(mittel(1 / 3, lage), mittel(2 / 3, lage)) / (alle([1 / 4, 3 / 4], lage) || 0.01);
      wert = Math.max(wert, p);
    }
    return wert;
  }

  // Wechselt der Akkord in fast jedem Takt genau in der Mitte, sind es in Wahrheit zwei Takte: Das Tempo ist
  // halb so hoch geschätzt, und Achtel neben dem Schlag fielen in der Melodie durchs Raster.
  function halbSoSchnell(e) {
    if (e.taktart !== 4 || e.bpm > 100) return false;
    const doppelt = e.takte.filter(function (t) {
      const a = t.akkorde.map(function (x) { return JSON.stringify(x); });
      return a[0] === a[1] && a[1] !== a[2] && a[2] === a[3];
    });
    return doppelt.length >= e.takte.length * 0.9;
  }

  // Wechselt der Klang über den Taktstrich stärker als im Takt? Etwa 0 heißt: Die Taktstriche liegen irgendwo.
  // So fällt auf, wenn punktierte Viertel als Schlag gehört wurden und das Tempo nur zwei Drittel beträgt.
  // Gemessen an zwölf Liedern und ihren Hälften: falsch 0 bis 0,17, mit 1,5-fachem Tempo dort immer mindestens
  // 0,08 mehr, bei richtig gehörten mindestens 0,1 weniger.
  function taktKlarheit(e) {
    const summe = [0, 0], anzahl = [0, 0], laenge = function (v) { return Math.sqrt(aehnlich(v, v)) || 1; };
    e.schlagklang.forEach(function (v, i, alle) {
      if (!i) return;
      const strich = i % e.taktart ? 0 : 1;
      summe[strich] += aehnlich(v, alle[i - 1]) / laenge(v) / laenge(alle[i - 1]);
      anzahl[strich]++;
    });
    return summe[0] / anzahl[0] - summe[1] / anzahl[1];
  }

  // Im 6/8-Takt zählt die App Achtel. Gehört hat sie meist punktierte Viertel (drei Achtel) oder Viertel (zwei).
  function achtelRaster(m) {
    if (m.raster.achtel) return m.raster.achtel;
    let beste = -Infinity;
    [3, 2, 1].forEach(function (teile) {
      const raster = tempoAendern(m.raster, teile);
      if (raster.schlag < 0.13 || raster.schlag > 0.45) return;
      raster.staerke = raster.zeiten.map(function (t) { return m.tief[Math.round(t / DT)] || 0; });
      let wert;
      try { wert = taktKlarheit(taktweise(m, { taktart: 6 }, raster)); } catch (fehler) { return; }
      if (wert > beste) { beste = wert; m.raster.achtel = raster; }
    });
    return m.raster.achtel || m.raster;
  }

  function taktweise(m, optionen, schlaege) {
    const o = Object.assign({ tempoFaktor: 1, taktart: 0, versatz: 0 }, optionen);
    const raster = schlaege || tempoAendern(o.taktart === 6 ? achtelRaster(m) : m.raster, o.tempoFaktor);
    const grenzen = hoerbar(m);
    const zeiten = raster.zeiten.filter(function (t) { return t > grenzen[0] - raster.schlag * 0.5 && t < grenzen[1] + raster.schlag * 0.25; });
    const ende = zeiten[zeiten.length - 1] + raster.schlag;
    const bisZeit = function (i) { return i + 1 < zeiten.length ? zeiten[i + 1] : ende; };
    const klang = zeiten.map(function (t, i) { return klangZwischen(m.klang, t, bisZeit(i)); });
    const bass = zeiten.map(function (t, i) { return klangZwischen(m.bass, t, bisZeit(i)); });
    const betont = zeiten.map(function (t) {
      const i = Math.round(t / DT);
      let w = 0;
      for (let k = -3; k <= 3; k++) w = Math.max(w, m.tief[i + k] || 0);
      return w;
    });
    const lage = taktFinden(klang, betont, o.taktart, o.versatz);
    const takt = lage.takt;
    // Je Takt genau so viele Schläge, wie die Taktart hat; überzählige klingen im letzten mit.
    const einzeln = [], zeitTakt = [], schlagklang = [], spannen = [];
    lage.anfaenge.forEach(function (von, t) {
      const bis = lage.anfaenge[t + 1] === undefined ? von + takt : lage.anfaenge[t + 1];
      if (bis > zeiten.length) return;
      zeitTakt.push(zeiten[von]);
      for (let s = 0; s < takt; s++) {
        const i = Math.min(von + s, bis - 1);
        einzeln.push(akkordPunkte(klang[i], bass[i]));
        spannen.push([zeiten[i], bisZeit(i)]);
        schlagklang.push(zentriert(Array.from(klang[i])));
      }
    });
    const anzahl = zeitTakt.length;
    if (anzahl < 2) throw new Error("Die Aufnahme ist zu kurz.");
    const taktklang = zeitTakt.map(function (_, t) { return einzeln.slice(t * takt, (t + 1) * takt).map(zentriert); });
    const tafel = vergleichen(taktklang), rund = schleife(tafel);
    const teile = rund ? aufSchleife(gliedern(tafel), rund, anzahl) : gliedern(tafel);

    // Begleitung ohne Gesang und zweite Meinung zählen erst nach dem Gliedern: Takte und Teile bleiben davon unberührt.
    if (m.begleitung) {
      spannen.forEach(function (s, i) { einzeln[i] = akkordPunkte(klangZwischen(m.begleitung.klang, s[0], s[1]), klangZwischen(m.begleitung.bass, s[0], s[1])); });
    }
    if (m.modell) einzeln.forEach(function (p, i) { einzeln[i] = mitModell(p, m.modell, spannen[i][0], spannen[i][1]); });

    // Was sich wiederholt, wird gemeinsam gehört: Das mittelt Gesang und Geräusche heraus.
    const gemeinsam = einzeln.slice();
    teile.forEach(function (teil) {
      const gleiche = teile.filter(function (x) { return x.art === teil.art && x.laenge === teil.laenge; });
      if (gleiche.length < 2) return;
      for (let i = 0; i < teil.laenge * takt; i++) {
        gemeinsam[teil.start * takt + i] = einzeln[0].map(function (_, a) {
          return gleiche.reduce(function (s, g) { return s + einzeln[g.start * takt + i][a]; }, 0) / gleiche.length;
        });
      }
    });
    const punkte = mitAehnlichen(gemeinsam, tafel, takt), folge = akkordFolge(punkte, takt);

    const takte = [];
    for (let t = 0; t < anzahl; t++) {
      takte.push({ zeit: zeitTakt[t], akkorde: folge.slice(t * takt, (t + 1) * takt) });
    }
    zweifel(takte, punkte, takt).forEach(function (z, t) { takte[t].oder = z; });
    // Wiederholungen bekommen dieselben Akkorde wie ihr erstes Auftreten.
    teile.forEach(function (teil) {
      const vorbild = teile.find(function (x) { return x.art === teil.art && x.laenge === teil.laenge; });
      for (let k = 0; k < teil.laenge; k++) {
        takte[teil.start + k].akkorde = takte[vorbild.start + k].akkorde.slice();
        takte[teil.start + k].oder = takte[vorbild.start + k].oder;
      }
    });
    return {
      schlagklang: schlagklang, bpm: 60 / raster.schlag, fest: raster.fest, taktart: takt, teile: teile, takte: takte,
      ende: Math.min(ende, zeitTakt[anzahl - 1] + takt * raster.schlag)
    };
  }

  // Legt eine vorhandene Partitur an die Aufnahme an: In welchem Takt der Musik
  // beginnt sie? soll: je Schlag ab dem ersten vollen Takt die Tonklassen (0 bis 11).
  function anlegen(m, soll, takt) {
    const lagen = [];
    [1, 0.5, 2].forEach(function (faktor) {
      let e;
      try { e = auswerten(m, { tempoFaktor: faktor, taktart: takt }); } catch (fehler) { return; }
      const laenge = e.schlagklang.length;
      for (let t = 0; t < e.takte.length; t++) {
        let s = 0, anzahl = 0;
        for (let i = 0; i < soll.length && t * takt + i < laenge; i++) {
          soll[i].forEach(function (ton) { s += e.schlagklang[t * takt + i][ton]; anzahl++; });
        }
        const ueberlappt = Math.min(soll.length, laenge - t * takt) / soll.length;
        if (t && ueberlappt < 0.6) break;
        // Ohne Töne (nur Rhythmusinstrumente) bleibt es beim ersten Takt der Musik.
        const p = (anzahl ? s / anzahl * Math.sqrt(Math.min(1, ueberlappt)) : 0) - (faktor === 1 ? 0 : 0.03);
        lagen.push({ p: p, faktor: faktor, takt: t, zeiten: e.takte.slice(t).map(function (x) { return x.zeit; }), toene: anzahl });
      }
    });
    if (!lagen.length) return null;
    const beste = lagen.reduce(function (a, b) { return b.p > a.p ? b : a; });
    // Spätere Strophen klingen oft ebenso gut: Gemeint ist die erste, die passt.
    return lagen.find(function (l) { return l.faktor === beste.faktor && l.p >= beste.p * 0.85; });
  }

  // Taktanfänge als Angabe für die Animation: gleichmäßig = Tempo und Start, sonst einzeln.
  function synchron(zeiten, vpt) {
    const n = zeiten.length - 1;
    const runden = function (t) { return Math.round(t * 1000) / 1000; };
    const abstaende = zeiten.slice(1).map(function (t, i) { return t - zeiten[i]; }).sort(function (a, b) { return a - b; });
    const dauer = (zeiten[n] - zeiten[0]) / n;
    const gleich = zeiten.every(function (t, i) { return Math.abs(t - zeiten[0] - i * dauer) < 0.02; });
    const takt = gleich ? dauer : abstaende[Math.floor(n / 2)];
    return { bpm: Math.round(vpt * 60 / takt * 1000) / 1000, start: runden(zeiten[0]), anker: gleich ? null : zeiten.map(runden) };
  }

  // Im Takt getippt (Sekunden, je eine „1“; dauer: Länge eines Taktes): Tempo, Taktart und „1“ kommen vom Tippen, die
  // genauen Zeiten aus der Musik. Ersetzt das Raster in m und liefert die Optionen für auswerten.
  // taktart 0: 4/4, wenn die Einsätze nicht deutlich für 3/4 sprechen.
  const TIPP_SPAET = 0.03, TIPP_BETONT = 0.1; // Sekunden
  function ausTippern(m, tipper, dauer, taktart) {
    const env = m.einsatz;
    const setzen = function (takt) {
      const grob = 60 * takt / dauer, schritt = Math.min(0.2, 12 / (env.length * DT));
      let best = [0, grob];
      // Getippt wird auf wenige Prozent genau. Oft sind die Achtel deutlicher als die Schläge.
      [1, 2].forEach(function (k) {
        for (let bpm = grob * 0.96; bpm <= grob * 1.04; bpm += schritt / k / 4) {
          const p = tempoStaerke(env, bpm * k);
          if (p > best[0]) best = [p, bpm];
        }
      });
      m.raster = passendesRaster(env, best[1]);
      m.raster.zeiten = m.raster.zeiten.map(function (t) { return t + 0.007; }); // siehe auswerten
      m.raster.staerke = m.raster.zeiten.map(function (t) { return m.tief[Math.round(t / DT)] || 0; });
      if (takt === 6) m.raster.achtel = m.raster;
    };
    let takt = taktart || (240 / dauer > 210 ? 2 : 4);
    setzen(takt);
    if (!taktart && takt === 4 && andereTeilung(m, 4) > ANDERS[4]) setzen(takt = 3);
    // Welcher Schlag ist die „1“? Es zählt, wie nah die Tipper liegen und wie betont er ist. Treffen die Tipper
    // zwischen die Schläge, rückt das Raster um eine halbe Schlaglänge (siehe halbVersetzt).
    const pruefen = function () {
      const starts = taktweise(m, { taktart: takt }).takte.map(function (t) { return t.zeit; }), schlag = m.raster.schlag;
      const kosten = Array.from({ length: takt }, function (_, k) {
        const laut = starts.reduce(function (s, z) {
          const i = Math.round((z + k * schlag) / DT);
          return s + [m.einsatz, m.tief].reduce(function (x, q) { return x + Math.max(q[i - 1] || 0, q[i] || 0, q[i + 1] || 0); }, 0);
        }, 1e-6) / starts.length;
        return tipper.reduce(function (s, t) {
          const davor = starts.filter(function (z) { return z <= t; }).pop(), x = (t - (davor === undefined ? starts[0] : davor)) / schlag - k;
          return s + Math.abs((x - takt * Math.round(x / takt)) * schlag - TIPP_SPAET);
        }, 0) / tipper.length - TIPP_BETONT * Math.log(laut);
      });
      const wert = Math.min.apply(null, kosten);
      return { wert: wert, versatz: kosten.indexOf(wert) };
    };
    let best = pruefen();
    if (takt !== 6) {
      const gerade = m.raster;
      m.raster = halbVersetzt(m);
      const versetzt = pruefen();
      if (versetzt.wert < best.wert) best = versetzt;
      else m.raster = gerade;
    }
    return { tempoFaktor: 1, taktart: takt, versatz: best.versatz };
  }

  function silbenzahl(wort) { return Math.max(1, (wort.toLowerCase().match(/[aeiouyäöü]+/g) || []).length); }

  // Setzt gehörte Wörter auf das Schlagraster. Die Zeiten der Texterkennung sind nur
  // ungefähr; Einsätze im Stimmbereich und die Reihenfolge rücken sie zurecht.
  // woerter: [{ text, zeit }], zeiten: Taktanfänge und Ende. Ergebnis: [{ text, schlag }].
  function woerterAnlegen(m, woerter, zeiten, vpt) {
    const takte = zeiten.length - 1;
    const dauer = (zeiten[takte] - zeiten[0]) / takte / vpt;
    const teilung = vpt === 6 ? 1 : dauer > 0.55 ? 4 : 2; // Achtel, bei langsamem Zählen Sechzehntel
    const proTakt = vpt * teilung, felder = [];
    for (let t = 0; t < takte; t++) for (let k = 0; k < proTakt; k++) felder.push(zeiten[t] + (zeiten[t + 1] - zeiten[t]) * k / proTakt);
    const einsatz = felder.map(function (zeit) {
      const i = Math.round(zeit / DT);
      let w = 0;
      for (let k = -3; k <= 3; k++) w = Math.max(w, m.gesang[i + k] || 0);
      return Math.min(3, w);
    });
    const liste = woerter.filter(function (w) { return w.zeit > zeiten[0] - dauer * 2 && w.zeit < zeiten[takte]; });
    if (!liste.length) return [];
    const feldDauer = dauer / teilung, weite = vpt === 6 ? 6 : Math.ceil(2.5 * teilung);
    const lage = liste.map(function (w) {
      let i = felder.findIndex(function (z) { return z > w.zeit; });
      if (i < 0) i = felder.length;
      return i ? i - 1 + (w.zeit - felder[i - 1]) / feldDauer : (w.zeit - felder[0]) / feldDauer;
    });
    const kosten = function (i, k) {
      const d = (k - lage[i]) / (vpt === 6 ? 2 : teilung);
      // Nach einem Satzzeichen beginnt es gern auf der „1“, sonst eher auf einem vollen Schlag.
      const neuerSatz = !i || /[,.!?]$/.test(liste[i - 1].text);
      const betont = k % proTakt === 0 ? (neuerSatz ? 1 : 0.5) : k % (vpt === 6 ? 3 : teilung) === 0 ? 0.25 : 0;
      return d * d * (d < 0 ? 2 : 1) - 0.3 * einsatz[k] - betont;
    };
    let vorher = new Map();
    const wege = [];
    liste.forEach(function (w, i) {
      const neu = new Map(), weg = new Map(), mitte = Math.round(lage[i]);
      const noetig = i ? Math.max(1, Math.round(silbenzahl(liste[i - 1].text) * 0.13 / feldDauer)) : 0;
      for (let k = Math.max(0, mitte - weite); k <= Math.min(felder.length - 1, mitte + weite); k++) {
        if (!i) { neu.set(k, kosten(i, k)); continue; }
        let best = Infinity, von = -1;
        vorher.forEach(function (p, j) {
          if (j > k) return;
          const p2 = p + 0.3 / teilung * Math.abs(k - j - (lage[i] - lage[i - 1])) + 2 * Math.max(0, noetig - (k - j)) + (j === k ? 6 : 0);
          if (p2 < best) { best = p2; von = j; }
        });
        if (von >= 0) { neu.set(k, best + kosten(i, k)); weg.set(k, von); }
      }
      if (!neu.size) { // Lücke in der Kette: hier neu ansetzen
        vorher.forEach(function (p, j) { neu.set(j, p + 10); weg.set(j, j); });
      }
      vorher = neu;
      wege.push(weg);
    });
    let k = -1, best = Infinity;
    vorher.forEach(function (p, j) { if (p < best) { best = p; k = j; } });
    const ergebnis = [];
    for (let i = liste.length - 1; i >= 0; i--) {
      ergebnis.unshift({ text: liste[i].text, schlag: k / teilung });
      if (i) k = wege[i].get(k);
    }
    return ergebnis;
  }

  // tonart bestimmt, ob ein Halbton mit # oder b geschrieben wird
  function akkordName(i, tonart) { return PG.Harmonie.akkordGrund(i % 12, tonart || 0) + (i >= 12 ? "m" : ""); }

  // takte: [{ akkorde: [0–23 je Schlag] }]
  function tonart(takte) {
    return PG.Harmonie.tonartAus(takte.flatMap(function (t) { return t.akkorde; }).filter(Number.isInteger)
      .map(function (a) { return { grund: a % 12, art: a >= 12 ? "m" : "", gewicht: 1 }; }));
  }

  // Kurzschreibweise eines Taktes: "C", "C G" oder bei ungleicher Aufteilung je Schlag ein Akkord.
  function taktText(akkorde, tonart) {
    const n = akkorde.map(function (a) { return typeof a === "number" ? akkordName(a, tonart) : a; });
    if (n.every(function (x) { return x === n[0]; })) return n[0];
    if (n.length === 4 && n[0] === n[1] && n[2] === n[3]) return n[0] + " " + n[2];
    return n.join(" ");
  }

  PG.Analyse = { RATE: RATE, ausTippern: ausTippern, spektrum: spektrum, pause: pause, merkmale: merkmale, ohneGesang: ohneGesang, auswerten: auswerten, dekodieren: dekodieren, anlegen: anlegen, synchron: synchron, woerterAnlegen: woerterAnlegen, akkordName: akkordName, tonart: tonart, taktText: taktText };
})();
