/* Text-, Gesangs- und Akkorderkennung im Browser, ohne den lokalen Server. Die Modelle lädt der Browser
   einmal von Hugging Face und behält sie. Die Musik verlässt das Gerät nicht. */
window.PG = window.PG || {};

(function (PG) {
  "use strict";

  const SPEICHER = "partitur-modelle";
  const HF = "https://huggingface.co/";
  const WHISPER = { name: "onnx-community/whisper-small_timestamped", fassung: "65caa70f294b46e1c33ff820aae6b16d048ab818", speicher: SPEICHER };
  const AUF_CHIP = Object.assign({
    geraet: "webgpu", art: { encoder_model: "q4", decoder_model_merged: "q4f16" }, bytes: 66178491 + 145778021,
    dateien: ["encoder_model_q4", "decoder_model_merged_q4f16"]
  }, WHISPER);
  const AUF_PROZESSOR = Object.assign({
    geraet: "wasm", art: { encoder_model: "q8", decoder_model_merged: "q8" }, bytes: 92240498 + 156795750,
    dateien: ["encoder_model_quantized", "decoder_model_merged_quantized"]
  }, WHISPER);
  const GESANG = {
    url: HF + "Politrees/UVR_resources/resolve/929e057b81aa49bc2e6490bef8671f47b2c120f6/models/MDXNet/UVR-MDX-NET-Inst_HQ_3.onnx",
    geraet: "webgpu", speicher: SPEICHER, bytes: 66759214
  };
  // GAME von Team OpenVPI, unveränderte Dateien der Fassung 1.0.3, nur nicht kommerziell (CC BY-NC-SA 4.0)
  const NOTEN = {
    url: HF + "aaatmy/game-small-onnx/resolve/da403f8b7740260d2833cad59a429439805fab53/", speicher: SPEICHER,
    dateien: [{ name: "encoder", bytes: 10805372 }, { name: "segmenter", bytes: 20906659 }, { name: "estimator", bytes: 19335163 },
      { name: "dur2bd", bytes: 2632 }, { name: "bd2dur", bytes: 4569 }]
  };
  NOTEN.bytes = NOTEN.dateien.reduce(function (n, d) { return n + d.bytes; }, 0);
  // ChordNet aus ChordMini. Ob das Modell selbst frei ist, sagen die Autoren nicht ausdrücklich, darum nie ins Repo legen.
  const AKKORDE = {
    url: HF + "musetric/chordmini-onnx/resolve/8ab85fc0f61439900cd07ac21257a43eac57075c/chordnet.onnx", speicher: SPEICHER, bytes: 17080550
  };
  const RECHENWERK = 27e6; // lib/*.wasm, kommt von der App-Seite
  let TEXT = AUF_PROZESSOR;

  function dateien(art) {
    if (art === "gesang") return [GESANG.url];
    if (art === "akkorde") return [AKKORDE.url];
    if (art === "noten") return NOTEN.dateien.map(function (d) { return NOTEN.url + d.name + ".onnx"; });
    return TEXT.dateien.map(function (d) { return HF + TEXT.name + "/resolve/" + TEXT.fassung + "/onnx/" + d + ".onnx"; });
  }

  // Ergebnis: { text, gesang }, jeweils leer, wenn es geht, sonst der Grund als Satz.
  let gruende = null;
  async function pruefen() {
    if (gruende) return gruende;
    let grund = "";
    if (location.protocol === "file:") grund = "Öffne die App über die Internetseite oder mit „Partitur-Generator starten“.";
    else if (!window.caches || !window.WebAssembly) grund = "Dieser Browser kann das nicht. Nimm am Computer das aktuelle Chrome oder Edge.";
    if (grund) return gruende = { text: grund, gesang: grund };
    const chip = navigator.gpu ? await navigator.gpu.requestAdapter().catch(function () { return null; }) : null;
    const taugt = !!chip && chip.features.has("shader-f16") && !(chip.info && chip.info.isFallbackAdapter);
    TEXT = taugt ? AUF_CHIP : AUF_PROZESSOR;
    return gruende = { text: "", gesang: taugt ? "" : "Dafür braucht es am Computer das aktuelle Chrome oder Edge und einen neueren Grafikchip." };
  }

  async function vorhanden(art) {
    try {
      const lager = await caches.open(SPEICHER);
      const da = await Promise.all(dateien(art).map(function (url) { return lager.match(url); }));
      return da.every(Boolean);
    } catch (e) { return false; }
  }

  function megabyte(arten) {
    const bytes = arten.reduce(function (n, art) { return n + { text: TEXT, gesang: GESANG, noten: NOTEN }[art].bytes; }, RECHENWERK);
    return Math.round(bytes / 1e7) * 10;
  }

  function arbeiter(signal, laden) {
    const w = new Worker("erkenner-arbeiter.js?v=7de78668", { type: "module" });
    const offen = {};
    let nummer = 0, anteil = null, abgebrochen = false;
    function alleAblehnen(fehler) { Object.keys(offen).forEach(function (n) { offen[n].nein(fehler); delete offen[n]; }); }
    function ende() { abgebrochen = true; w.terminate(); alleAblehnen(new Error("Abgebrochen.")); }
    if (signal) signal.addEventListener("abort", ende);
    w.onerror = function () { alleAblehnen(new Error("Die Erkennung ließ sich in diesem Browser nicht starten.")); };
    w.onmessage = function (e) {
      const a = e.data;
      if (a.art === "laden") laden(a.bytes);
      else if (a.art === "anteil") { if (anteil) anteil(a.wert); }
      else if (a.art === "bereit") { laden(null); if (offen.bereit) { offen.bereit.ja(); delete offen.bereit; } }
      else {
        const o = offen[a.nummer] || offen.bereit;
        delete offen[offen[a.nummer] ? a.nummer : "bereit"];
        if (o) a.art === "ergebnis" ? o.ja(a.wert) : o.nein(new Error(verstaendlich(a.text)));
      }
    };
    function schicken(nachricht, mit, schluessel) {
      if (abgebrochen) return Promise.reject(new Error("Abgebrochen."));
      return new Promise(function (ja, nein) {
        nachricht.nummer = schluessel || ++nummer;
        offen[nachricht.nummer] = { ja: ja, nein: nein };
        w.postMessage(nachricht, mit || []);
      });
    }
    return { schicken: schicken, ende: ende, beiAnteil: function (f) { anteil = f; } };
  }

  function verstaendlich(text) {
    if (/fetch|network|load|geladen|laden/i.test(text)) return "Das Modell ließ sich nicht laden. Prüfe die Internetverbindung.";
    if (/memory|alloc|device.*lost|out of/i.test(text)) return "Der Speicher dieses Geräts reicht dafür nicht.";
    return "Die Erkennung ist auf diesem Gerät fehlgeschlagen.";
  }

  function behalten() { // damit der Browser die Modelle nicht bei Platzmangel löscht; Firefox würde nachfragen
    if (navigator.storage && navigator.storage.persist && !/Firefox/.test(navigator.userAgent)) navigator.storage.persist().catch(function () {});
  }

  // melden(anteil, art): art "laden" (Modell aus dem Netz) oder "rechnen"
  function ladeMelder(m, melden) {
    return function (bytes) { melden(bytes === null ? 0 : Math.min(1, bytes / m.bytes), bytes === null ? "rechnen" : "laden"); };
  }

  // Liefert { hoeren(Int16Array mit 16 kHz, Sprache oder "auto") -> { woerter: [{ text, start, ende }], sprache, sicher }, schliessen() }
  async function text(signal, melden) {
    behalten();
    const a = arbeiter(signal, ladeMelder(TEXT, melden));
    await a.schicken({ art: "text-laden", modell: TEXT }, null, "bereit");
    return {
      hoeren: function (roh, sprache) {
        const ton = Float32Array.from(roh, function (x) { return x / 32768; });
        return a.schicken({ art: "text", ton: ton, sprache: sprache }, [ton.buffer]);
      },
      schliessen: a.ende
    };
  }

  // kanaele: [links, rechts] mit 44100 Hz. Ergebnis: Gesang als Float32Array mit 22050 Hz
  async function gesang(kanaele, signal, melden) {
    behalten();
    const a = arbeiter(signal, ladeMelder(GESANG, melden));
    a.beiAnteil(function (wert) { melden(wert, "rechnen"); });
    const links = kanaele[0].slice(), rechts = kanaele[1].slice();
    try { return await a.schicken({ art: "gesang", links: links, rechts: rechts, modell: GESANG }, [links.buffer, rechts.buffer]); }
    finally { a.ende(); }
  }

  // stimme: nur der Gesang, 22050 Hz. Ergebnis: [{ start, dauer, ton }] in Sekunden und MIDI-Tonhöhe
  async function noten(stimme, signal, melden) {
    behalten();
    const a = arbeiter(signal, ladeMelder(NOTEN, melden)), ton = Float32Array.from(stimme);
    a.beiAnteil(function (wert) { melden(wert, "rechnen"); });
    try { return await a.schicken({ art: "noten", ton: ton, modell: NOTEN }, [ton.buffer]); }
    finally { a.ende(); }
  }

  // ton: das Lied, 22050 Hz mono. Ergebnis: { schritt: Sekunden je Bild, werte: je Bild 24 Wahrscheinlichkeiten (C-Dur bis h-Moll) }
  async function akkorde(lied, signal, melden) {
    behalten();
    const a = arbeiter(signal, ladeMelder(AKKORDE, melden)), ton = Float32Array.from(lied);
    a.beiAnteil(function (wert) { melden(wert, "rechnen"); });
    try { return { schritt: 2048 / 22050, werte: await a.schicken({ art: "akkorde", ton: ton, modell: AKKORDE }, [ton.buffer]) }; }
    finally { a.ende(); }
  }

  PG.Erkenner = { pruefen: pruefen, vorhanden: vorhanden, megabyte: megabyte, text: text, gesang: gesang, noten: noten, akkorde: akkorde };
})(window.PG);
