// Rechnet im Hintergrund: Liedtext (Whisper, auf dem Grafikchip oder dem Prozessor), Gesangstrennung
// (UVR-MDX-NET, nur Grafikchip) und gesungene Noten (GAME, Prozessor). Gestartet von erkenner.js, je
// Aufgabe ein Arbeiter.
import * as ort from "./lib/ort.webgpu.min.mjs";

const LIB = new URL("lib/", import.meta.url).href;
ort.env.wasm.wasmPaths = LIB;
ort.env.logLevel = "error";

let hoeren = null, trenner = null;

self.onmessage = async function (e) {
  const a = e.data;
  try {
    if (a.art === "text-laden") {
      await textLaden(a.modell);
      postMessage({ art: "bereit" });
    } else if (a.art === "text") {
      postMessage({ art: "ergebnis", nummer: a.nummer, wert: await text(a.ton, a.sprache) });
    } else if (a.art === "gesang") {
      const wert = await gesangTrennen(a.links, a.rechts, a.modell);
      postMessage({ art: "ergebnis", nummer: a.nummer, wert: wert }, [wert.buffer]);
    } else if (a.art === "noten") {
      postMessage({ art: "ergebnis", nummer: a.nummer, wert: await notenHoeren(a.ton, a.modell) });
    }
  } catch (fehler) {
    postMessage({ art: "fehler", nummer: a.nummer, text: String(fehler && fehler.message || fehler) });
  }
};

// --- Liedtext ---------------------------------------------------------------------

async function textLaden(m) {
  const { pipeline, env } = await import("./lib/transformers.web.min.js");
  env.allowLocalModels = false;
  env.cacheKey = m.speicher;
  env.fetch = await ausDemLager(m);
  env.backends.onnx.wasm.wasmPaths = LIB;
  const stand = {};
  hoeren = await pipeline("automatic-speech-recognition", m.name, {
    revision: m.fassung, device: m.geraet, dtype: m.art,
    progress_callback: function (p) {
      if (p.status !== "progress" || !/\.onnx$/.test(p.file)) return;
      stand[p.file] = p.loaded;
      postMessage({ art: "laden", bytes: Object.values(stand).reduce(function (n, x) { return n + x; }, 0) });
    }
  });
  // Bei Zeiten je Wort gibt die Bibliothek ihren Zwischenspeicher auf dem Grafikchip nie frei. Er wuchs so
  // mit jedem Abschnitt, bis der Arbeitsspeicher voll war (4 GB bei einem Lied von vier Minuten).
  const modell = hoeren.model, wortZeiten = modell._extract_token_timestamps;
  modell._extract_token_timestamps = function (ausgabe) {
    const zeiten = wortZeiten.apply(this, arguments);
    if (ausgabe.past_key_values) ausgabe.past_key_values.dispose();
    return zeiten;
  };
}

// Die Bibliothek fragt auch bei gespeichertem Modell noch im Netz nach und lässt dabei die Fassung weg.
// Hier zählt immer dieselbe Fassung, und was gespeichert ist, kommt ohne Netz.
async function ausDemLager(m) {
  const lager = await caches.open(m.speicher).catch(function () { return null; });
  return async function (url, wahl) {
    url = String(url).replace("/resolve/main/", "/resolve/" + m.fassung + "/");
    const da = lager && await lager.match(url);
    if (da) {
      const nurGroesse = wahl && new Headers(wahl.headers).has("Range");
      return nurGroesse ? new Response(null, { headers: da.headers }) : da;
    }
    return fetch(url, wahl);
  };
}

// Welche Sprache wird gesungen? Die Bibliothek nimmt sonst Englisch an. Das Modell selbst sagt nach dem
// Startzeichen als Erstes die Sprache voraus. Ergebnis: { sprache: "de", sicher: 0 bis 1 }
async function spracheHoeren(ton) {
  const { Tensor } = await import("./lib/transformers.web.min.js");
  const wahl = hoeren.model.generation_config, eingabe = await hoeren.processor(ton);
  const aus = await hoeren.model({
    input_features: eingabe.input_features,
    decoder_input_ids: new Tensor("int64", [BigInt(wahl.decoder_start_token_id)], [1, 1])
  });
  const werte = aus.logits.data, namen = Object.keys(wahl.lang_to_id);
  const punkte = namen.map(function (n) { return Number(werte[wahl.lang_to_id[n]]); }), hoch = Math.max.apply(null, punkte);
  const summe = punkte.reduce(function (s, p) { return s + Math.exp(p - hoch); }, 0);
  Object.values(aus).forEach(function (t) { if (t && t.dispose) t.dispose(); });
  return { sprache: namen[punkte.indexOf(hoch)].replace(/[<|>]/g, ""), sicher: 1 / summe };
}

// ton: 16 kHz, höchstens 30 Sekunden. Antwort wie vom lokalen Server, Zeiten in ms
async function text(ton, sprache) {
  const dauer = ton.length / 16000, woerter = [], gehoert = sprache === "auto" ? await spracheHoeren(ton) : { sprache: sprache || "de", sicher: 1 };
  const r = await hoeren(ton, { language: gehoert.sprache, task: "transcribe", return_timestamps: "word" });
  (r.chunks || []).forEach(function (c) {
    const wort = c.text.trim(), start = c.timestamp[0], davor = woerter[woerter.length - 1];
    if (!wort || start == null || start >= dauer) return;
    if (davor && /^[-–'’]/.test(wort)) davor.text += wort; // „Beat“ + „-Box“
    else woerter.push({ text: wort, start: Math.round(start * 1000), ende: Math.round((c.timestamp[1] == null ? dauer : c.timestamp[1]) * 1000) });
  });
  return { woerter: woerter, sprache: gehoert.sprache, sicher: gehoert.sicher };
}

// --- Gesang vom Lied trennen: dieselbe Rechnung wie trennen.py ------------------------

const N = 6144, HOP = 1024, BAENDER = 3072, FENSTER = 256, RAND = 8, AUSGLEICH = 1.022;
const SCHRITT = FENSTER - 2 * RAND;

// Komplexe schnelle Fourier-Transformation für Längen 3 · 2^k. fft(re, im) rechnet am Ort.
function fourier(n) {
  const m = n / 3, bits = Math.log2(m);
  const um = new Uint16Array(m), c = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < m; i++) for (let b = 0; b < bits; b++) if (i >> b & 1) um[i] |= 1 << (bits - 1 - b);
  for (let i = 0; i < n; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = -Math.sin(2 * Math.PI * i / n); }
  const tr = new Float64Array(n), ti = new Float64Array(n), W = Math.sqrt(3) / 2;
  return function (re, im) {
    for (let d = 0; d < 3; d++) {
      const o = d * m;
      for (let i = 0; i < m; i++) { const q = 3 * um[i] + d; tr[o + i] = re[q]; ti[o + i] = im[q]; }
      for (let g = 2; g <= m; g <<= 1) {
        const h = g >> 1, sprung = n / g;
        for (let i = 0; i < m; i += g) for (let k = 0; k < h; k++) {
          const p = o + i + k, q = p + h, wr = c[k * sprung], wi = s[k * sprung];
          const xr = tr[q] * wr - ti[q] * wi, xi = tr[q] * wi + ti[q] * wr;
          tr[q] = tr[p] - xr; ti[q] = ti[p] - xi; tr[p] += xr; ti[p] += xi;
        }
      }
    }
    for (let k = 0; k < m; k++) {
      const br = tr[m + k] * c[k] - ti[m + k] * s[k], bi = tr[m + k] * s[k] + ti[m + k] * c[k];
      const er = tr[2 * m + k] * c[2 * k] - ti[2 * m + k] * s[2 * k], ei = tr[2 * m + k] * s[2 * k] + ti[2 * m + k] * c[2 * k];
      const ar = tr[k], ai = ti[k], pr = br + er, pi = bi + ei, dr = W * (br - er), di = W * (bi - ei);
      re[k] = ar + pr; im[k] = ai + pi;
      re[m + k] = ar - pr / 2 + di; im[m + k] = ai - pi / 2 - dr;
      re[2 * m + k] = ar - pr / 2 - di; im[2 * m + k] = ai - pi / 2 + dr;
    }
  };
}

// davor: Bytes, die für diese Aufgabe schon geladen sind
async function modellHolen(m, davor) {
  const lager = await caches.open(m.speicher).catch(function () { return null; });
  const da = lager && await lager.match(m.url);
  if (da) return new Uint8Array(await da.arrayBuffer());
  const antwort = await fetch(m.url);
  if (!antwort.ok) throw new Error("Das Modell ließ sich nicht laden (" + antwort.status + ").");
  const daten = new Uint8Array(m.bytes), leser = antwort.body.getReader();
  let n = 0;
  for (;;) {
    const teil = await leser.read();
    if (teil.done) break;
    if (n + teil.value.length > m.bytes) throw new Error("Das Modell hat eine unerwartete Größe.");
    daten.set(teil.value, n);
    n += teil.value.length;
    postMessage({ art: "laden", bytes: (davor || 0) + n });
  }
  if (n !== m.bytes) throw new Error("Das Modell wurde nicht vollständig geladen.");
  if (lager) await lager.put(m.url, new Response(daten)).catch(function () { /* kein Platz: nächstes Mal neu laden */ });
  return daten;
}

// links, rechts: 44100 Hz. Ergebnis: nur der Gesang, mono, 22050 Hz
async function gesangTrennen(links, rechts, m) {
  const laenge = links.length, aus = new Float32Array(laenge >> 1);
  let spitze = 0;
  for (let i = 0; i < laenge; i++) spitze = Math.max(spitze, Math.abs(links[i]), Math.abs(rechts[i]));
  if (!spitze) return aus;
  trenner = trenner || await ort.InferenceSession.create(await modellHolen(m), { executionProviders: [m.geraet] });
  postMessage({ art: "bereit" });

  const laut = 0.9 / spitze, anzahl = Math.floor((laenge + N / 2) / HOP) + 1;
  const hann = Float64Array.from({ length: N }, function (_, i) { return 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); });
  const halb = N / 2, hop = HOP / 2, vor = fourier(N), zurueck = fourier(halb);
  const gewicht = new Float64Array(hop);
  for (let i = 0; i < halb; i++) gewicht[i % hop] += hann[2 * i] * hann[2 * i];
  const puffer = new Float64Array(SCHRITT * hop + halb);
  const re = new Float64Array(N), im = new Float64Array(N), sr = new Float64Array(halb), si = new Float64Array(halb);
  const E = BAENDER * FENSTER, x = new Float32Array(4 * E); // Reihenfolge: links re, im, rechts re, im
  let geschrieben = -halb / 2; // das vorangestellte halbe Fenster wird nicht ausgegeben

  for (let start = 0; start < anzahl; start += SCHRITT) {
    x.fill(0);
    for (let k = 0; k < FENSTER; k++) {
      const f = start - RAND + k;
      if (f < 0 || f >= anzahl) continue;
      for (let i = 0; i < N; i++) {
        const q = f * HOP + i - N / 2, w = q >= 0 && q < laenge ? hann[i] * laut : 0;
        re[i] = w && w * links[q];
        im[i] = w && w * rechts[q];
      }
      vor(re, im); // beide Kanäle in einem Durchgang
      for (let b = 0; b < BAENDER; b++) {
        const g = (N - b) % N, o = b * FENSTER + k;
        x[o] = (re[b] + re[g]) / 2; x[E + o] = (im[b] - im[g]) / 2;
        x[2 * E + o] = (im[b] + im[g]) / 2; x[3 * E + o] = (re[g] - re[b]) / 2;
      }
    }
    const eingang = x.slice();
    for (let c = 0; c < 4; c++) eingang.fill(0, c * E, c * E + 3 * FENSTER);
    const t = new ort.Tensor("float32", eingang, [1, 4, BAENDER, FENSTER]);
    const antwort = await trenner.run({ [trenner.inputNames[0]]: t });
    const y = antwort[trenner.outputNames[0]].data;

    const teil = function (c, o) { return (x[c * E + o] - y[c * E + o] * AUSGLEICH + x[(c + 2) * E + o] - y[(c + 2) * E + o] * AUSGLEICH) / 2; };
    for (let k = 0; k < SCHRITT; k += 2) { // je zwei Fenster in einem Durchgang zurückrechnen
      sr.fill(0); si.fill(0);
      for (let b = 0; b < halb / 2; b++) {
        const o = b * FENSTER + RAND + k, ar = teil(0, o), ai = b && teil(1, o), br = teil(0, o + 1), bi = b && teil(1, o + 1);
        // Summe A + iB, konjugiert, damit die Vorwärts- zur Rückwärtsrechnung wird
        sr[b] = ar - bi; si[b] = -(ai + br);
        if (b) { sr[halb - b] = ar + bi; si[halb - b] = -(br - ai); }
      }
      zurueck(sr, si);
      for (let i = 0; i < halb; i++) {
        const w = hann[2 * i] / halb / 2;
        puffer[k * hop + i] += sr[i] * w;
        puffer[(k + 1) * hop + i] -= si[i] * w;
      }
    }
    for (let i = 0; i < SCHRITT * hop; i++, geschrieben++) {
      if (geschrieben >= 0 && geschrieben < aus.length) aus[geschrieben] = Math.max(-1, Math.min(1, puffer[i] / gewicht[i % hop]));
    }
    puffer.copyWithin(0, SCHRITT * hop);
    puffer.fill(0, halb);
    postMessage({ art: "anteil", wert: Math.min(1, Math.max(0, geschrieben) / aus.length) });
  }
  return aus;
}

// --- Gesungene Noten ----------------------------------------------------------------
// GAME teilt den Gesang in Noten (segmenter) und bestimmt deren Höhe (estimator). Der Segmentierer
// verbessert sein Ergebnis in mehreren Schritten; zwei waren im Vergleich so genau wie die üblichen acht.

const STUECK = 16, UEBERLAPP = 2, SCHRITTE = 2; // Sekunden je Stück, Sekunden davor und danach

// ton: nur der Gesang, mono, 22050 Hz. Ergebnis: [{ start, dauer, ton }] in Sekunden und MIDI-Tonhöhe
async function notenHoeren(ton, m) {
  const teile = {}, noten = [], RATE = 22050, laenge = ton.length / RATE;
  let geladen = 0;
  for (const d of m.dateien) {
    const daten = await modellHolen({ url: m.url + d.name + ".onnx", bytes: d.bytes, speicher: m.speicher }, geladen);
    teile[d.name] = await ort.InferenceSession.create(daten, { executionProviders: ["wasm"] });
    geladen += d.bytes;
  }
  postMessage({ art: "bereit" });
  const zahl = function (x) { return new ort.Tensor("float32", [x], []); }, liste = function (x) { return new ort.Tensor("float32", [x], [1]); };
  const ganz = function (x, form) { return new ort.Tensor("int64", [BigInt(x)], form); };

  for (let beginn = 0; beginn < laenge; beginn += STUECK) {
    const von = Math.max(0, beginn - UEBERLAPP), bis = Math.min(laenge, beginn + STUECK + UEBERLAPP);
    const n = Math.floor((bis - von) * RATE), x = new Float32Array(2 * n), dauer = n / RATE;
    let spitze = 0;
    for (let i = 0; i < n; i++) { // das Modell erwartet 44100 Hz
      const p = ton[von * RATE + i], q = ton[von * RATE + i + 1] || 0;
      x[2 * i] = p; x[2 * i + 1] = (p + q) / 2;
      spitze = Math.max(spitze, Math.abs(p));
    }
    if (dauer > 0.5 && spitze > 0.003) {
      const e = await teile.encoder.run({ waveform: new ort.Tensor("float32", x, [1, 2 * n]), duration: liste(dauer) });
      const bekannt = (await teile.dur2bd.run({ durations: new ort.Tensor("float32", [dauer], [1, 1]), maskT: e.maskT })).boundaries;
      let grenzen = bekannt;
      for (let s = 0; s < SCHRITTE; s++) {
        grenzen = (await teile.segmenter.run({
          x_seg: e.x_seg, language: ganz(0, [1]), known_boundaries: bekannt, prev_boundaries: grenzen,
          t: liste(s / SCHRITTE), maskT: e.maskT, threshold: zahl(0.2), radius: ganz(2, [])
        })).boundaries;
      }
      const d = await teile.bd2dur.run({ boundaries: grenzen, maskT: e.maskT });
      const h = await teile.estimator.run({ x_est: e.x_est, boundaries: grenzen, maskT: e.maskT, maskN: d.maskN, threshold: zahl(0.2) });
      let zeit = von;
      for (let i = 0; i < d.durations.data.length; i++) {
        const lang = d.durations.data[i];
        // Aus der Überlappung zählt eine Note zu dem Stück, in dem sie beginnt.
        if (d.maskN.data[i] && h.presence.data[i] && zeit >= beginn && zeit < beginn + STUECK) noten.push({ start: zeit, dauer: lang, ton: h.scores.data[i] });
        zeit += lang;
      }
    }
    postMessage({ art: "anteil", wert: Math.min(1, (beginn + STUECK) / laenge) });
  }
  return noten;
}
