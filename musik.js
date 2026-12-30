// Dialog „Aus Musikdatei“ und „Mithören“: Erkanntes anhören, korrigieren und als Lied übernehmen.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const A = PG.Analyse;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };
  const dialog = $("dialog-musik");

  let datei = null, name = "", klangbild = null, audio = null, optionen = null;
  let ergebnis = null; // { bpm, taktart, takte: [{zeit, text, oder: [text, text] oder null}], teile: [{start, laenge, art, typ}], ende }
  let ton = null, woerter = null; // ton: Aufnahme in 22050 Hz, woerter: [{ text, zeit }]
  let von = 0, bis = 0, gewaehlt = 0, bild = 0, aktiv = -1, geklickt = 0, lauf = 0;

  let tippen = null; // Sekunden der getippten „1“, solange getippt wird
  let getippt = null; // { zeiten, dauer }: danach richtet sich das Raster, bis das Tippen verworfen wird

  function status(text) { if ($("musik-status").textContent !== text) $("musik-status").textContent = text; } // sonst liest die Sprachausgabe es immer wieder vor

  // --- Erkennen ----------------------------------------------------------------

  async function laden(neu) {
    aufraeumen();
    datei = neu;
    name = "„" + datei.name + "“";
    await erkennen(function () { return A.dekodieren(neu); }, neu);
  }

  // tonHolen: liefert die Aufnahme als Mono-Ton; klang: Datei zum Anhören, sonst wird sie aus dem Ton gebaut;
  // solo: Es singt nur eine Stimme, siehe vorsingen.js
  async function erkennen(tonHolen, klang, solo) {
    const nummer = ++lauf;
    $("musik-ergebnis").hidden = true;
    $("musik-ok").disabled = true;
    $("musik-korrektur").open = false;
    $("musik-balken").hidden = false;
    $("musik-balken").value = 0;
    status("Ich werte " + name + " aus …");
    try {
      const toene = await tonHolen();
      await genauGeprueft;
      if (nummer !== lauf) return;
      let klangAnteil = 0, modellAnteil = null;
      const balken = function () { if (nummer === lauf) $("musik-balken").value = modellAnteil === null ? klangAnteil : (klangAnteil + modellAnteil) / 2; };
      const zweite = solo ? null : genauHoeren(toene, function (anteil) { modellAnteil = anteil; balken(); }); // läuft im Hintergrund mit
      const m = await A.merkmale(toene, function (anteil) { klangAnteil = anteil; balken(); });
      m.modell = await zweite;
      if (solo) m.solo = await soloHoeren(toene, nummer);
      if (nummer !== lauf) return;
      klangbild = m;
      ton = toene;
      optionen = { tempoFaktor: 1, taktart: 0, versatz: 0 };
      getippt = null;
      auswerten();
      audio = new Audio(URL.createObjectURL(klang || alsWav(toene)));
      $("musik-ergebnis").hidden = false;
    } catch (fehler) {
      if (nummer !== lauf) return;
      status(fehler.message || "Diese Aufnahme konnte nicht ausgewertet werden.");
    }
    $("musik-balken").hidden = true;
  }

  // Das Notenmodell hört genauer, wird hier aber nur genutzt, wenn es schon auf dem Gerät liegt.
  async function soloHoeren(toene, nummer) {
    let noten = null;
    if (notenGehen && !fehlt.noten) {
      abbruch = new AbortController();
      try {
        noten = await PG.Erkenner.noten(toene, abbruch.signal, function (anteil, art) {
          if (nummer === lauf) ladeStand("Ich schreibe die Noten … " + Math.round(anteil * 100) + " %", anteil, art, false);
        });
      } catch (fehler) { /* dann sucht die App die Töne selbst */ }
    }
    return PG.Vorsingen.hoeren(toene, function (anteil) { if (nummer === lauf) $("musik-balken").value = anteil; }, noten);
  }

  // Zweite Meinung zu den Akkorden (ChordNet, siehe erkenner.js): Beim ersten Mal stimmt die Lehrkraft dem Laden zu, danach
  // läuft das Modell immer mit. Klappt es nicht, bleibt es bei der eigenen Erkennung.
  let genau = { geht: false, da: false }, genauGeprueft = null, genauAbbruch = null;
  const GENAU_HINWEIS = $("musik-genau-feld").querySelector("small").textContent;

  async function genauSuchen() {
    const geht = !(await PG.Erkenner.pruefen()).text;
    genau = { geht: geht, da: geht && await PG.Erkenner.vorhanden("akkorde") };
    $("musik-genau").checked = $("musik-genau").disabled = false; // gesperrt bleibt es sonst nach einer Text- oder Melodieerkennung
    $("musik-genau-feld").querySelector("small").textContent = GENAU_HINWEIS;
    $("musik-genau-feld").hidden = !geht || genau.da;
  }

  async function genauHoeren(toene, melden) {
    if (!genau.da && !(genau.geht && $("musik-genau").checked)) return null;
    const neu = !genau.da, abbruch = genauAbbruch = new AbortController();
    $("musik-genau").disabled = true;
    try {
      melden(0);
      const modell = await PG.Erkenner.akkorde(toene, abbruch.signal, function (anteil, art) {
        if (abbruch.signal.aborted) return;
        if (art === "rechnen") melden(anteil);
        if (neu) status(art === "laden" ? "Ich lade das Akkordmodell, nur beim ersten Mal … " + Math.round(anteil * 100) + " %" : "Ich werte " + name + " aus …");
      });
      genau.da = true;
      $("musik-genau-feld").hidden = true;
      return modell;
    } catch (fehler) {
      if (!abbruch.signal.aborted) {
        $("musik-genau").checked = false;
        $("musik-genau-feld").hidden = false;
        $("musik-genau-feld").querySelector("small").textContent = "(hat nicht geklappt: " + fehler.message + " Die Akkorde sind ohne das Modell erkannt.)";
      }
      return null;
    } finally { $("musik-genau").disabled = false; }
  }

  // Häkchen erst nach dem Auswerten gesetzt: Das Modell hört das Lied nach.
  async function genauNachholen() {
    const nummer = lauf, m = klangbild;
    if (!$("musik-genau").checked || !m || !ton || !ergebnis) return;
    $("musik-balken").hidden = false;
    $("musik-balken").value = 0;
    $("musik-ok").disabled = true;
    const modell = await genauHoeren(ton, function (anteil) { if (nummer === lauf) $("musik-balken").value = anteil; });
    if (nummer !== lauf || klangbild !== m) return;
    $("musik-balken").hidden = true;
    m.modell = modell;
    if (modell) neuAuswerten({});
    else zeichnen();
  }

  // --- Mithören: Ton eines anderen Browser-Tabs oder Programms -------------------------

  // Nur Chrome und Edge am Computer geben den Ton eines Tabs weiter.
  const KANN_MITHOEREN = "CaptureController" in window && !!navigator.mediaDevices && !!navigator.mediaDevices.getDisplayMedia && "MediaStreamTrackProcessor" in window;
  const KANN_MIKROFON = !!navigator.mediaDevices && !!navigator.mediaDevices.getUserMedia && "AudioWorkletNode" in window;
  const LEISE = 0.0005, STILLE = 5, HOECHSTENS = 900; // Pegel; Sekunden Stille bis zum Ende; längste Aufnahme
  const SEITENTITEL = document.title;

  // Welche Programme offen sind, erfährt die App nicht. Aussuchen kann man sie nur im Freigabefenster des Browsers.
  // Bietet der für ein Fenster keinen Ton an, bleibt der ganze Bildschirm mit dem Ton des Computers.
  const FREIGABE = {
    tab: { monitorTypeSurfaces: "exclude", systemAudio: "exclude" },
    programm: { monitorTypeSurfaces: "include", systemAudio: "include", windowAudio: "window" }
  };
  const OHNE_TON = {
    tab: "Der Ton wurde nicht freigegeben. Wähle einen Browser-Tab (kein Fenster) und schalte unten „Tab-Audio“ ein.",
    window: "Für dieses Fenster kam kein Ton mit. Klick noch einmal auf „Anderes Programm“, wähle den ganzen Bildschirm und schalte dort den Ton ein.",
    programm: "Der Ton wurde nicht freigegeben. Klick noch einmal auf „Anderes Programm“ und schalte im Freigabefenster den Ton ein."
  };
  let ausProgramm = false; // Das zuletzt mitgehörte Lied lief nicht in einem Browser-Tab.

  let mithoeren = null; // { strom, leser, stuecke, laenge, still, rate … } solange die App zuhört

  async function mithoerenStarten(programm) {
    aufraeumen();
    const nummer = ++lauf;
    datei = null;
    name = "das mitgehörte Lied";
    $("musik-ergebnis").hidden = true;
    $("musik-ok").disabled = true;
    knoepfeSperren(true);
    let strom = null, flaeche = "";
    try {
      strom = await navigator.mediaDevices.getDisplayMedia(Object.assign({
        video: programm ? { frameRate: 1, displaySurface: "window" } : { frameRate: 1 },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: false },
        selfBrowserSurface: "exclude", surfaceSwitching: "exclude"
      }, programm ? FREIGABE.programm : FREIGABE.tab));
      flaeche = strom.getVideoTracks()[0].getSettings().displaySurface;
      if (!strom.getAudioTracks().length) throw new Error(!programm ? OHNE_TON.tab : OHNE_TON[flaeche === "window" ? "window" : "programm"]);
      if (nummer !== lauf) throw new Error("");
    } catch (fehler) {
      if (strom) strom.getTracks().forEach(function (t) { t.stop(); });
      if (nummer !== lauf) return;
      knoepfeSperren(false);
      status(fehler.name === "NotAllowedError" ? (programm ? "Es wurde nichts ausgewählt." : "Es wurde kein Tab ausgewählt.") : fehler.message || "Mithören ist hier nicht möglich.");
      return;
    }
    // Der Datenstrom wird direkt gelesen: Anders als über einen AudioContext geht so auch dann
    // nichts verloren, wenn der Computer gerade viel zu tun hat.
    const leser = new MediaStreamTrackProcessor({ track: strom.getAudioTracks()[0], maxBufferSize: 500 }).readable.getReader();
    const m = zuhoeren(strom, leser, flaeche);
    lesen(m);
    status(flaeche === "browser" ? "Ich bin bereit. Spiel das Lied jetzt im anderen Tab von Anfang an ab."
      : flaeche === "monitor" ? "Ich bin bereit und höre alles, was der Computer abspielt. Spiel nur das Lied ab, von Anfang an."
      : "Ich bin bereit. Spiel das Lied jetzt in deinem Programm von Anfang an ab.");
  }

  async function lesen(m) {
    for (;;) {
      const teil = await m.leser.read();
      if (teil.done) return;
      const daten = teil.value, n = daten.numberOfFrames, mono = new Float32Array(n), kanal = new Float32Array(n);
      const seite = kannTrennen ? new Int16Array(n) : null; // Unterschied links/rechts, den braucht die Gesangstrennung
      for (let k = 0; k < daten.numberOfChannels; k++) {
        daten.copyTo(kanal, { planeIndex: k, format: "f32-planar" });
        for (let i = 0; i < n; i++) mono[i] += kanal[i] / daten.numberOfChannels;
        if (seite && daten.numberOfChannels === 2) for (let i = 0; i < n; i++) seite[i] += (k ? -0.5 : 0.5) * kanal[i] * 32767;
      }
      m.rate = daten.sampleRate;
      const luecke = m.ende === null ? 0 : (daten.timestamp - m.ende) / 1e6; // Sekunden ohne Daten
      m.ende = daten.timestamp + daten.duration;
      daten.close();
      if (mithoeren !== m) return;
      if (luecke > 0.005 && m.laenge) hinhoeren(m, new Float32Array(Math.round(Math.min(luecke, STILLE) * m.rate)));
      if (mithoeren !== m) return;
      hinhoeren(m, mono, seite);
    }
  }

  function minuten(sekunden) { return Math.floor(sekunden / 60) + ":" + String(Math.floor(sekunden % 60)).padStart(2, "0"); }

  // Läuft ein Video, das still beginnt, ist der Ton meist schon nicht mehr genau null (Tonformat Opus). Diese Stille gehört zum
  // Video und zählt mit, sonst liefe die Partitur beim Mitspielen voraus. Steht das Video noch, kommen nur Nullen.
  const VORLAUF = 20; // Sekunden; länger ist es ein Grundrauschen
  function vorlaufMerken(m, stueck, seite, spitze) {
    if (m.flaeche !== "browser" || m.rauscht) return;
    m.nullen = spitze ? 0 : m.nullen + stueck.length;
    if (m.nullen > 0.3 * m.rate) m.vorlauf = [];
    else if (spitze || m.vorlauf.length) m.vorlauf.push({ stueck: stueck, seite: seite });
    if (m.vorlauf.length * stueck.length > VORLAUF * m.rate) {
      m.rauscht = true;
      m.vorlauf = [];
    }
  }

  function hinhoeren(m, stueck, seite) {
    let spitze = 0;
    for (let i = 0; i < stueck.length; i++) spitze = Math.max(spitze, Math.abs(stueck[i]));
    if (!m.laenge) {
      if (spitze < LEISE) { vorlaufMerken(m, stueck, seite, spitze); return; } // Das Lied hat noch nicht begonnen.
      m.vorlauf.forEach(function (v) {
        m.stuecke.push(v.stueck);
        m.seiten.push(v.seite);
        m.laenge += v.stueck.length;
      });
    }
    m.zuletzt = performance.now();
    m.stuecke.push(stueck);
    m.seiten.push(seite);
    m.laenge += stueck.length;
    m.still = spitze < LEISE ? m.still + stueck.length : 0;
    const sekunden = Math.floor(m.laenge / m.rate), zeit = minuten(sekunden);
    $("musik-balken").hidden = false;
    m.pegel = Math.max(spitze, m.pegel * 0.97);
    $("musik-balken").value = Math.min(1, m.pegel);
    const text = "Ich höre zu … " + zeit + (m.flaeche === "mikrofon" ? ". Klick am Ende auf „" + $("musik-tab").textContent + "“." : ". Lass das Lied bis zum Ende laufen.");
    if ($("musik-status").textContent !== text) {
      status(text);
      document.title = "● " + zeit + " Ich höre zu";
    }
    if ((m.flaeche !== "mikrofon" && m.still > STILLE * m.rate) || // eine Pause beim Spielen ist noch nicht das Ende
      sekunden >= HOECHSTENS) mithoerenBeenden();
  }

  const MIKRO_FEHLER = {
    NotAllowedError: "Das Mikrofon ist nicht erlaubt. Erlaube es über das Symbol links neben der Adresse und klick noch einmal.",
    NotFoundError: "Es wurde kein Mikrofon gefunden.",
    NotReadableError: "Das Mikrofon lässt sich nicht öffnen. Vielleicht benutzt es gerade ein anderes Programm."
  };

  // Livemusik. Der Ton läuft über einen AudioContext, damit es auch in Firefox und Safari geht.
  // solo: Es singt nur eine Stimme.
  async function mikrofonStarten(solo) {
    aufraeumen();
    const nummer = ++lauf;
    datei = null;
    name = "das mitgehörte Lied";
    $("musik-ergebnis").hidden = true;
    $("musik-ok").disabled = true;
    knoepfeSperren(true);
    const kontext = new AudioContext(); // noch im Klick, sonst bleibt er in Safari stumm
    let strom = null, knoten;
    try {
      kontext.resume();
      // Die Filter für Gespräche würden Musik als Störung entfernen.
      strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      // Nach 30 Sekunden Stille am Lautsprecher spart Chrome Strom, die Tonuhr läuft dann zu langsam und es fehlen Stücke der
      // Aufnahme. Darum gibt das Programm einen unhörbar kleinen Wert aus.
      const programm = URL.createObjectURL(new Blob(['registerProcessor("mikro",class extends AudioWorkletProcessor{constructor(){super();this.puffer=new Float32Array(4096);this.n=0}'
        + 'process(ein,aus){for(const x of aus[0])x.fill(1e-6);const k=ein[0];if(k.length)for(let i=0;i<k[0].length;i++){let s=0;for(const x of k)s+=x[i];this.puffer[this.n++]=s/k.length;'
        + 'if(this.n===4096){this.port.postMessage(this.puffer);this.n=0}}return true}})'], { type: "text/javascript" }));
      try { await kontext.audioWorklet.addModule(programm); } finally { URL.revokeObjectURL(programm); }
      knoten = new AudioWorkletNode(kontext, "mikro");
      if (nummer !== lauf) throw new Error("");
    } catch (fehler) {
      if (strom) strom.getTracks().forEach(function (t) { t.stop(); });
      kontext.close();
      if (nummer !== lauf) return;
      knoepfeSperren(false);
      status(MIKRO_FEHLER[fehler.name] || "Das Mikrofon lässt sich hier nicht benutzen.");
      return;
    }
    const m = zuhoeren(strom, { cancel: function () { kontext.close(); } }, "mikrofon");
    m.rate = kontext.sampleRate;
    m.solo = solo;
    if (solo) $("musik-tab").textContent = "Fertig gesungen";
    knoten.port.onmessage = function (e) {
      if (mithoeren === m) hinhoeren(m, e.data, kannTrennen ? new Int16Array(e.data.length) : null);
    };
    kontext.createMediaStreamSource(strom).connect(knoten);
    knoten.connect(kontext.destination); // hält die Verarbeitung in Gang
    status(solo ? "Ich höre zu. Sing jetzt los." : "Ich höre zu. Spiel jetzt los.");
  }

  function knoepfeSperren(zu) { ["musik-tab", "musik-programm", "musik-mikro", "musik-solo"].forEach(function (id) { $(id).disabled = zu; }); }

  // Gemeinsamer Anfang für Tab, Programm und Mikrofon
  function zuhoeren(strom, leser, flaeche) {
    const m = mithoeren = { strom: strom, leser: leser, stuecke: [], seiten: [], laenge: 0, still: 0, vorlauf: [], nullen: 0, rate: 0, ende: null, zuletzt: 0, pegel: 0, flaeche: flaeche };
    ausProgramm = flaeche !== "browser"; // Auch über „Anderes Programm“ lässt sich ein Tab wählen.
    const seit = performance.now();
    m.wache = setInterval(function () { // falls bei Stille gar keine Daten mehr kommen
      if (!m.laenge && !m.gewarnt && performance.now() - seit > 15000) {
        m.gewarnt = true;
        status(flaeche === "mikrofon" ? "Bisher kommt kein Ton an. Prüfe, ob das Mikrofon eingeschaltet und das richtige ausgewählt ist."
          : "Bisher kommt kein Ton an. Läuft das Lied schon? Dann klick auf „Fertig gehört“ und " + (flaeche === "window"
          ? "danach auf „Anderes Programm“. Nimm dort den ganzen Bildschirm mit Ton." : "gib den Ton noch einmal frei."));
      }
      if (m.laenge && performance.now() - m.zuletzt > STILLE * 1000) mithoerenBeenden();
    }, 1000);
    strom.getTracks().forEach(function (t) { t.addEventListener("ended", function () { if (mithoeren === m) mithoerenBeenden(); }); });
    knoepfeSperren(false);
    $("musik-tab").textContent = "Fertig gehört";
    $("musik-tab").hidden = false;
    $("musik-programm").hidden = $("musik-mikro").hidden = $("musik-solo").hidden = true;
    document.title = "● Bereit zum Mithören";
    return m;
  }

  // Liefert { adresse, youtube: Kennung des Videos oder null } oder null, wenn der Text keine Internetadresse ist.
  function linkLesen(text) {
    const roh = text.trim();
    if (/^[\w-]{11}$/.test(roh)) return { adresse: "https://www.youtube.com/watch?v=" + roh, youtube: roh };
    let url;
    try { url = new URL(/^[a-z][a-z\d+.-]*:/i.test(roh) ? roh : "https://" + roh); } catch (e) { return null; }
    if (!/^https?:$/.test(url.protocol) || !/[^.]\.[^.]/.test(url.hostname)) return null;
    // Andere Seiten haben manchmal ähnlich gebaute Adressen, darum zählt zuerst der Name der Seite.
    const id = /(^|\.)(youtube(-nocookie)?\.com|youtu\.be)$/i.test(url.hostname) ? PG.Animation.youtubeId(url.href) : null;
    return { adresse: id ? "https://www.youtube.com/watch?v=" + id : url.href, youtube: id };
  }

  // Aus dem mitgehörten Tab lässt sich die Adresse nicht auslesen, deshalb wird sie vorher eingefügt.
  function seiteOeffnen() {
    const link = linkLesen($("musik-link").value);
    if (!link) { status("Das ist kein Link. Kopiere die Adresse der Seite aus der Adressleiste."); $("musik-link").focus(); return; }
    status("");
    window.open(link.adresse, "_blank", "noopener");
  }

  function mithoerenAus() {
    if (mithoeren) {
      clearInterval(mithoeren.wache);
      mithoeren.leser.cancel();
      mithoeren.strom.getTracks().forEach(function (t) { t.stop(); });
    }
    mithoeren = null;
    $("musik-tab").textContent = "Tab auswählen";
    $("musik-tab").hidden = $("musik-programm").hidden = !KANN_MITHOEREN;
    $("musik-mikro").hidden = $("musik-solo").hidden = !KANN_MIKROFON;
    knoepfeSperren(false);
    document.title = SEITENTITEL;
  }

  function mithoerenBeenden() {
    const m = mithoeren;
    mithoerenAus();
    $("musik-balken").hidden = true;
    if (!m.laenge) { status(m.flaeche === "window" ? "Aus diesem Fenster kam kein Ton. Klick noch einmal auf „Anderes Programm“ und wähle den ganzen Bildschirm mit Ton."
      : m.flaeche === "mikrofon" ? "Vom Mikrofon kam kein Ton. Prüfe, ob es eingeschaltet und das richtige ausgewählt ist."
      : m.flaeche === "monitor" ? "Es kam kein Ton. Prüfe, ob das Lied läuft und der Computer nicht stumm ist." : "Aus diesem Tab kam kein Ton. Prüfe, ob „Tab-Audio“ eingeschaltet und das Video nicht stumm ist."); return; }
    const roh = new Float32Array(m.laenge);
    let n = 0, spitze = 0;
    const seite = kannTrennen ? new Int16Array(m.laenge) : null;
    m.stuecke.forEach(function (s, i) {
      roh.set(s, n);
      if (seite && m.seiten[i]) seite.set(m.seiten[i], n);
      n += s.length;
    });
    // Sekunde 0 ist der Start des Videos, sonst der erste hörbare Ton, damit das Video später zur Animation passt.
    const anfang = roh.findIndex(function (x) { return m.vorlauf.length ? x !== 0 : Math.abs(x) >= LEISE; });
    const schluss = roh.length - Math.max(0, m.still - m.rate), lied = roh.subarray(anfang, schluss);
    if (lied.length < (m.solo ? 5 : 10) * m.rate) { status(m.solo ? "Das waren weniger als 5 Sekunden. Sing bitte das ganze Lied." : "Das waren weniger als 10 Sekunden. Spiel bitte das ganze Lied ab."); return; }
    for (let i = 0; i < lied.length; i++) spitze = Math.max(spitze, Math.abs(lied[i]));
    for (let i = 0; i < lied.length; i++) lied[i] *= 0.9 / spitze; // leise abgespielte Videos ausgleichen
    const stereo = seite && function () {
      const links = new Float32Array(lied.length), rechts = new Float32Array(lied.length);
      for (let i = 0; i < lied.length; i++) {
        const s = seite[anfang + i] / 32767 * 0.9 / spitze;
        links[i] = lied[i] + s;
        rechts[i] = lied[i] - s;
      }
      return umrechnen([links, rechts], m.rate, 44100);
    };
    erkennen(async function () { return (await umrechnen([lied], m.rate, A.RATE))[0]; }, null, m.solo).then(function () {
      if (ergebnis) stereoHolen = stereo;
      if (ergebnis && document.hidden) document.title = "✓ Fertig gehört";
    });
  }

  // Bringt die Aufnahme (ein oder zwei Kanäle) auf eine andere Abtastrate.
  async function umrechnen(kanaele, rate, ziel) {
    const laenge = kanaele[0].length, rechner = new OfflineAudioContext(kanaele.length, Math.ceil(laenge * ziel / rate), ziel);
    const puffer = rechner.createBuffer(kanaele.length, laenge, rate), quelle = rechner.createBufferSource();
    kanaele.forEach(function (x, k) { puffer.copyToChannel(x, k); });
    quelle.buffer = puffer;
    quelle.connect(rechner.destination);
    quelle.start();
    const fertig = await rechner.startRendering();
    return kanaele.map(function (x, k) { return fertig.getChannelData(k); });
  }

  function alsWav(x) {
    const kopf = new DataView(new ArrayBuffer(44)), werte = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) werte[i] = Math.max(-1, Math.min(1, x[i])) * 32767;
    const text = function (ort, t) { for (let i = 0; i < 4; i++) kopf.setUint8(ort + i, t.charCodeAt(i)); };
    text(0, "RIFF"); kopf.setUint32(4, 36 + werte.byteLength, true); text(8, "WAVE"); text(12, "fmt ");
    kopf.setUint32(16, 16, true); kopf.setUint16(20, 1, true); kopf.setUint16(22, 1, true);
    kopf.setUint32(24, A.RATE, true); kopf.setUint32(28, A.RATE * 2, true); kopf.setUint16(32, 2, true); kopf.setUint16(34, 16, true);
    text(36, "data"); kopf.setUint32(40, werte.byteLength, true);
    return new Blob([kopf, werte], { type: "audio/wav" });
  }

  function auswerten() {
    if (klangbild.solo) ergebnis = PG.Vorsingen.auswerten(klangbild.solo, optionen);
    else ausKlang();
    von = 0;
    bis = ergebnis.takte.length - 1;
    gewaehlt = 0;
    refrainAb = null;
    zeichnen();
  }

  function ausKlang() {
    const e = A.auswerten(klangbild, optionen);
    const tonart = A.tonart(e.takte);
    ergebnis = {
      bpm: e.bpm, taktart: e.taktart, teile: e.teile, ende: e.ende,
      takte: e.takte.map(function (t) {
        return { zeit: t.zeit, text: A.taktText(t.akkorde, tonart), oder: t.oder && t.oder.map(function (a) { return A.taktText(a, tonart); }) };
      })
    };
    typenVorschlagen(ergebnis.teile);
  }

  // Ohne Text lässt sich nur raten, mit Text weiß es später PG.Liedtext.gliedern besser: erster wiederkehrender Teil = Strophe, zweiter = Refrain.
  function typenVorschlagen(teile) {
    const anzahl = {};
    teile.forEach(function (t) { anzahl[t.art] = (anzahl[t.art] || 0) + 1; });
    const typen = {};
    const frei = ["Strophe", "Refrain"];
    teile.forEach(function (t, i) {
      if (typen[t.art]) return;
      if (anzahl[t.art] > 1) typen[t.art] = frei.shift() || "Zwischenteil";
      else typen[t.art] = i === 0 && teile.length > 1 ? "Intro" : i === teile.length - 1 && i > 0 ? "Outro" : "Zwischenteil";
    });
    teile.forEach(function (t) { t.typ = typen[t.art]; });
  }

  // --- Melodie aus der Gesangsstimme ------------------------------------------------

  // Wer rechnet: "server" (lokales Programm), "browser" (erkenner.js) oder null
  let textWeg = null, trennWeg = null;
  let fehlt = { text: false, gesang: false, noten: false }; // Modell für den Browser noch nicht geladen
  let notenGehen = false; // der Browser kann das Notenmodell rechnen, auch wenn der Server den Gesang trennt
  let kannTrennen = false; // der Gesang lässt sich vom Lied trennen
  let stereoHolen = null; // liefert die Aufnahme als [links, rechts] mit 44100 Hz
  let gesang = null; // Verlauf der gesungenen Tonhöhe (melodie.js)
  let stimme = null; // die vom Lied getrennte Stimme in 22050 Hz

  function solo() { return !!klangbild && !!klangbild.solo; } // dann steht die Melodie schon fest
  function melodieGewollt() { return !solo() && (!!$("musik-gesang").files[0] || kannTrennen && $("musik-melodie").checked); }
  function textGewollt() { return !$("musik-text-feld").hidden && $("musik-text").checked; }

  // Der lokale Server ist schneller und hat Vorrang, sonst rechnet der Browser. Was bereitsteht, ist gleich
  // eingeschaltet. Fehlt dem Browser das Modell noch, entscheidet die Lehrkraft über das Laden.
  let warum = "";
  async function wegeSuchen() {
    const server = await Promise.all([serverKann("/api/text"), serverKann("/api/gesang")]);
    const gruende = await PG.Erkenner.pruefen();
    textWeg = server[0] ? "server" : gruende.text ? null : "browser";
    trennWeg = server[1] ? "server" : gruende.gesang ? null : "browser";
    warum = textWeg && trennWeg ? "" : textWeg ? "Die Melodie lässt sich hier nicht heraushören. " + gruende.gesang
      : "Liedtext und Melodie lassen sich hier nicht heraushören. " + gruende.text;
    kannTrennen = !!trennWeg;
    fehlt = {
      text: textWeg === "browser" && !(await PG.Erkenner.vorhanden("text")),
      gesang: trennWeg === "browser" && !(await PG.Erkenner.vorhanden("gesang")),
      noten: !gruende.text && !(await PG.Erkenner.vorhanden("noten"))
    };
    notenGehen = !gruende.text;
    $("musik-text-feld").hidden = $("musik-liedtext").hidden = !textWeg;
    $("musik-melodie-feld").hidden = !trennWeg;
    $("musik-probe").hidden = !textWeg && !trennWeg;
    $("musik-text").checked = !!textWeg && !fehlt.text;
    $("musik-melodie").checked = !!trennWeg && !fehlt.gesang && !fehlt.noten;
    [["text", ["text"]], ["melodie", ["gesang", "noten"]], ["stimme", ["noten"]]].forEach(function (p) {
      const laden = p[1].filter(function (art) { return fehlt[art]; });
      $("musik-" + p[0] + "-laden").textContent = laden.length ? "(einmalig " + PG.Erkenner.megabyte(laden) + " MB laden)" : "";
    });
    dauerZeigen();
  }
  async function serverKann(pfad) {
    try { return location.protocol !== "file:" && (await (await fetch(pfad)).json()).bereit === true; } catch (e) { return false; }
  }

  function dauerZeigen() {
    $("musik-nachweis").hidden = !(notenGehen && melodieGewollt() || solo() && klangbild.solo.modell);
    $("musik-nachweis-trennen").hidden = !(trennWeg && !solo() && $("musik-melodie").checked && !$("musik-gesang").files[0]);
    if (!textWeg && !trennWeg) {
      $("musik-dauer").textContent = warum;
      return;
    }
    const eigene = !!$("musik-gesang").files[0], melodie = !!trennWeg && !solo() && $("musik-melodie").checked;
    const anteil = (textGewollt() ? textWeg === "server" ? 0.4 : 0.55 : 0) + (eigene ? 0.35 : melodie ? trennWeg === "server" ? 1.2 : 1.5 : 0);
    const dauer = klangbild ? Math.max(1, Math.round(klangbild.dauer * anteil / 60)) : 0;
    const satz = !anteil ? "" : "Das dauert nach „Weiter“ ungefähr " + dauer + (dauer === 1 ? " Minute." : " Minuten.") + " Du kannst es dann auch überspringen.";
    const laden = fehlt.text || fehlt.gesang || fehlt.noten && (trennWeg || eigene) ? " Beim ersten Mal lädt der Browser dafür ein Sprach- oder Musikmodell von Hugging Face (USA) und behält es auf diesem Gerät. Deine Musik wird nicht hochgeladen." : "";
    $("musik-dauer").textContent = (satz + laden + (warum && " " + warum)).trim();
  }

  function ladeStand(was, anteil, art, neu) {
    $("musik-balken").value = art === "laden" && !neu ? 0 : anteil; // Gespeichertes ist sofort da
    status(art === "laden" && neu ? "Ich lade das Modell, nur beim ersten Mal … " + Math.round(anteil * 100) + " %" : was);
  }

  async function dateiStereo(quelle) {
    const puffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await quelle.arrayBuffer());
    return [puffer.getChannelData(0), puffer.getChannelData(puffer.numberOfChannels > 1 ? 1 : 0)];
  }

  async function gesangTrennen() {
    const nummer = lauf, kanaele = await (datei ? dateiStereo(datei) : stereoHolen());
    if (trennWeg === "browser") {
      return PG.Erkenner.gesang(kanaele, abbruch.signal, function (anteil, art) {
        if (nummer !== lauf) return;
        if (art === "rechnen") fehlt.gesang = false;
        ladeStand("Ich trenne die Stimme vom Lied … " + Math.round(anteil * 100) + " %", anteil, art, fehlt.gesang);
      });
    }
    const roh = new Int16Array(kanaele[0].length * 2), laenge = kanaele[0].length >> 1;
    for (let i = 0; i < kanaele[0].length; i++) for (let k = 0; k < 2; k++) roh[2 * i + k] = Math.max(-1, Math.min(1, kanaele[k][i])) * 32767;
    const melden = function (anteil) {
      $("musik-balken").value = anteil;
      status("Ich trenne die Stimme vom Lied … " + Math.round(anteil * 100) + " %");
    };
    melden(0);
    const antwort = await fetch("/api/gesang", { method: "POST", body: roh, signal: abbruch.signal });
    if (!antwort.ok) throw new Error((await antwort.json()).fehler);
    const leser = antwort.body.getReader(), bytes = new Uint8Array(laenge * 2 + 2);
    let n = 0;
    for (;;) {
      const teil = await leser.read();
      if (teil.done) break;
      bytes.set(teil.value.subarray(0, bytes.length - n), n);
      n += teil.value.length;
      if (nummer === lauf) melden(Math.min(1, n / 2 / laenge));
    }
    return Float32Array.from(new Int16Array(bytes.buffer), function (x) { return x / 32768; });
  }

  // Ohne das Modell (kein Netz, zu wenig Speicher) geht es weiter, nur gröber. Darum ist das kein Abbruch.
  async function notenHoeren() {
    const nummer = lauf;
    try {
      return await PG.Erkenner.noten(stimme, abbruch.signal, function (anteil, art) {
        if (nummer !== lauf) return;
        if (art === "rechnen") fehlt.noten = false;
        ladeStand("Ich schreibe die Noten … " + Math.round(anteil * 100) + " %", anteil, art, fehlt.noten);
      });
    } catch (fehler) { return undefined; }
  }

  // Läuft nach „Weiter“. Ergebnis: false, wenn der Dialog mit einer Meldung offen bleiben soll.
  async function melodieErkennen() {
    const eigene = $("musik-gesang").files[0];
    const nummer = lauf;
    beschaeftigt(true);
    try {
      if (eigene) status("Ich höre auf die Melodie …");
      stimme = eigene ? await A.dekodieren(eigene) : await gesangTrennen();
      if (nummer !== lauf) return false;
      if (Math.abs(stimme.length / A.RATE - klangbild.dauer) > 4) throw new Error("Die Gesangsdatei ist nicht so lang wie das Lied. Gehört sie dazu?");
      await akkordeOhneGesang(nummer);
      if (nummer !== lauf) return false;
      const verlauf = await PG.Melodie.verlauf(stimme, function (anteil) { if (nummer === lauf) $("musik-balken").value = anteil; });
      if (nummer !== lauf) return false;
      if (notenGehen) { verlauf.noten = await notenHoeren(); verlauf.grob = !verlauf.noten; }
      if (nummer !== lauf) return false;
      gesang = verlauf;
      return true;
    } catch (fehler) {
      if (nummer !== lauf) return false;
      beschaeftigt(false);
      $("musik-melodie").checked = false;
      $("musik-gesang").value = "";
      status((fehler.message || "Die Melodieerkennung ist fehlgeschlagen.") + " „Weiter“ geht es ohne Melodie.");
      return false;
    }
  }

  // Sobald die Stimme getrennt ist, hört die App die Akkorde noch einmal ohne sie. Von Hand gesetzte Takte bleiben.
  async function akkordeOhneGesang(nummer) {
    if (klangbild.begleitung) return;
    status("Ich höre die Akkorde noch einmal ohne den Gesang …");
    const m = klangbild;
    if (!await A.ohneGesang(m, ton, stimme, function (anteil) { if (nummer === lauf) $("musik-balken").value = anteil; }) || nummer !== lauf) return;
    const e = A.auswerten(m, optionen), tonart = A.tonart(e.takte);
    if (e.takte.length !== ergebnis.takte.length) return;
    e.takte.forEach(function (neu, i) {
      const alt = ergebnis.takte[i], text = A.taktText(neu.akkorde, tonart);
      if (alt.hand) return;
      if (alt.text !== text) ergebnis.neuGehoert = true;
      alt.text = text;
      alt.oder = neu.oder && neu.oder.map(function (a) { return A.taktText(a, tonart); });
    });
  }

  function beschaeftigt(an) {
    if (an) spielen(false);
    $("musik-ok").disabled = an;
    $("musik-ohne").hidden = !an;
    $("musik-genau").disabled = an;
    $("musik-ergebnis").hidden = an;
    $("musik-balken").hidden = !an;
    $("musik-balken").value = 0;
  }

  // --- Liedtext heraushören ----------------------------------------------------------

  const LAENGE = 29, SCHRITT = 25; // Sekunden: Stücke überlappen sich, damit kein Wort zerschnitten wird

  function alsRohton(ton, beginn) {
    const n = Math.min(LAENGE * 16000, Math.floor((ton.length / A.RATE - beginn) * 16000));
    const roh = new Int16Array(n), f = A.RATE / 16000;
    for (let i = 0; i < n; i++) {
      const x = beginn * A.RATE + i * f, k = Math.floor(x), r = x - k;
      roh[i] = Math.max(-1, Math.min(1, ton[k] * (1 - r) + (ton[k + 1] || 0) * r)) * 32767;
    }
    return roh;
  }

  // Läuft nach „Weiter“, wenn das Häkchen gesetzt ist, und öffnet danach den nächsten Schritt.
  // Aus der getrennten Stimme stimmen mehr Wörter (vier Lieder: 88 statt 85 %). Ist sie für die Melodie
  // schon da, hört die App darauf, sonst auf die ganze Aufnahme.
  async function textErkennen() {
    const nummer = lauf;
    beschaeftigt(true);
    try {
      let gefunden = await worteAus(stimme || ton);
      if (nummer === lauf && !gefunden.length && stimme) gefunden = await worteAus(ton);
      if (nummer !== lauf) return;
      if (gefunden.length) { woerter = gefunden; dialog.close("ok"); return; }
      status("Ich höre in dieser Aufnahme keinen Gesang. „Weiter“ geht es ohne Text.");
    } catch (fehler) {
      abbruch.abort();
      if (nummer !== lauf) return;
      status((fehler.message || "Die Texterkennung ist fehlgeschlagen.") + " „Weiter“ geht es ohne Text.");
    }
    $("musik-text").checked = false;
    beschaeftigt(false);
  }

  async function worteAus(ton) {
    const nummer = lauf;
    const anfang = Math.max(0, ergebnis.takte[von].zeit - 1), ende = Math.min(ton.length / A.RATE, ergebnis.ende);
    const stuecke = [];
    for (let t = anfang; t < ende - 1; t += SCHRITT) stuecke.push(t);
    const funde = [];
    let naechstes = 0, fertig = 0, erwartet = textWeg === "browser" ? 10 : 30; // Sekunden je Abschnitt, nach dem ersten gemessen
    const laufend = new Map();
    // Ein Abschnitt meldet erst am Ende etwas. Bis dahin rückt der Balken nach der erwarteten Dauer vor.
    const melden = function () {
      let stand = fertig;
      laufend.forEach(function (seit) {
        const x = (performance.now() - seit) / 1000 / erwartet;
        stand += x < 1 ? 0.85 * x : 0.97 - 0.12 * Math.exp(1 - x); // dauert es länger, wird er langsamer statt stehen zu bleiben
      });
      $("musik-balken").value = Math.max($("musik-balken").value, stand / stuecke.length);
      status("Ich höre auf den Text … Abschnitt " + Math.min(fertig + 1, stuecke.length) + " von " + stuecke.length);
    };
    const ohr = textWeg === "browser" ? await PG.Erkenner.text(abbruch.signal, function (anteil, art) {
      if (nummer !== lauf) return;
      if (art === "rechnen") fehlt.text = false;
      ladeStand("Ich starte die Texterkennung …", anteil, art, fehlt.text);
    }) : { hoeren: serverHoeren, schliessen: function () {} };
    $("musik-balken").value = 0;
    const uhr = setInterval(function () { if (nummer === lauf) melden(); }, 300);
    // Drei Stellen im Lied hört die App ohne Vorgabe, dann steht die Sprache fest. Was dazu passt, gilt schon.
    const proben = Array.from(new Set([0.25, 0.5, 0.75].map(function (x) { return Math.floor(x * stuecke.length); }))), stimmen = [];
    let reihe = proben, sprache = "auto";
    async function arbeiter() {
      while (naechstes < reihe.length && nummer === lauf) {
        const i = reihe[naechstes++], beginn = stuecke[i], seit = performance.now();
        laufend.set(i, seit);
        const antwort = await ohr.hoeren(alsRohton(ton, beginn), sprache), daten = antwort.woerter;
        if (sprache === "auto") stimmen.push({ stueck: i, sprache: antwort.sprache, sicher: antwort.sicher });
        // In der Überlappung gilt bis zur Mitte das frühere, danach das spätere Stück.
        const ab = i ? beginn + (LAENGE - SCHRITT) / 2 : -1;
        const bisZeit = i + 1 < stuecke.length ? stuecke[i + 1] + (LAENGE - SCHRITT) / 2 : Infinity;
        funde[i] = daten.map(function (w) { return { text: w.text, zeit: beginn + w.start / 1000 }; })
          .filter(function (w) { return w.zeit >= ab && w.zeit < bisZeit; });
        fertig++;
        laufend.delete(i);
        erwartet = (performance.now() - seit) / 1000;
        if (nummer === lauf) melden();
      }
    }
    const alle = function () { return Promise.all(textWeg === "browser" ? [arbeiter()] : [arbeiter(), arbeiter(), arbeiter()]); };
    try {
      await alle();
      sprache = liedsprache(stimmen);
      const passt = stimmen.filter(function (s) { return s.sprache === sprache; }).map(function (s) { return s.stueck; });
      reihe = stuecke.map(function (_, i) { return i; }).filter(function (i) { return !passt.includes(i); });
      naechstes = 0;
      fertig = passt.length;
      await alle();
    } finally { clearInterval(uhr); ohr.schliessen(); }
    return schreibung(saeubern(funde.flat()), liedtitel());
  }
  // Im Zweifel Deutsch: Eine andere Sprache gilt nur, wenn die Mehrheit der Proben sie deutlich hört. Bei
  // Vorspielen ohne Gesang rät das Modell irgendeine.
  function liedsprache(stimmen) {
    const summe = function (s) { return stimmen.reduce(function (n, x) { return n + (x.sprache === s ? x.sicher : 0); }, 0); };
    return ["en", "fr", "it", "es"].find(function (s) {
      const zahl = stimmen.filter(function (x) { return x.sprache === s; }).length;
      return zahl >= Math.min(2, stimmen.length) && summe(s) / zahl > 0.6 && summe(s) > summe("de");
    }) || "de";
  }
  async function serverHoeren(roh, sprache) {
    const antwort = await fetch("/api/text?sprache=" + sprache, { method: "POST", body: roh, signal: abbruch.signal });
    const daten = await antwort.json();
    if (!antwort.ok) throw new Error(daten.fehler);
    return daten;
  }
  let abbruch = null;

  function liedtitel() { return !datei ? "" : datei.name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]+/, ""); }

  // Gesungen klingen lange E oft wie Ä, dann schreibt die Erkennung „Rägen“. Steht dasselbe Wort mit E
  // im Titel oder deutlich öfter im Text, gilt diese Schreibweise. Umgekehrt genauso.
  function schreibung(liste, titel) {
    const rein = function (t) { return t.toLowerCase().replace(/[^a-zäöüß]/g, ""); }, gleich = function (t) { return t.replace(/ä/g, "e"); };
    const zahl = {}, imTitel = titel.normalize("NFC").split(/[^A-Za-zÄÖÜäöüß]+/).map(rein).filter(function (t) { return t.length > 3; });
    liste.forEach(function (w) { const t = rein(w.text); zahl[t] = (zahl[t] || 0) + 1; });
    return liste.map(function (w) {
      const t = rein(w.text);
      let ziel = t;
      imTitel.forEach(function (x) { // auch in Zusammensetzungen wie Regenschirm
        const i = gleich(t).indexOf(gleich(x));
        if (i >= 0) ziel = ziel.slice(0, i) + x + ziel.slice(i + x.length);
      });
      if (ziel === t) Object.keys(zahl).forEach(function (x) { if (gleich(x) === gleich(t) && zahl[x] >= 3 * zahl[t]) ziel = x; });
      if (ziel === t) return w;
      let i = 0; // nur die Buchstaben tauschen, Satzzeichen und Großschreibung bleiben
      return { text: w.text.replace(/[a-zäöüß]/gi, function (b) { const n = ziel[i++]; return b === b.toLowerCase() ? n : n.toUpperCase(); }), zeit: w.zeit };
    });
  }

  // Entfernt Regieangaben wie [Musik] und doppelt gehörte Wörter an den Nahtstellen.
  function saeubern(liste) {
    let klammer = false;
    return ohneSchleifen(liste.filter(function (w) {
      if (/[[(*♪]/.test(w.text)) klammer = true;
      const raus = klammer || !/[a-zäöüß]/i.test(w.text);
      if (/[\])*♪]/.test(w.text)) klammer = false;
      return !raus;
    }).filter(function (w, i, alle) {
      const davor = alle[i - 1];
      return !davor || w.zeit - davor.zeit > 0.15 || w.text.toLowerCase() !== davor.text.toLowerCase();
    }));
  }

  // Manchmal hängt die Erkennung fest und schreibt dieselben Wörter dutzendfach. Ab fünf gleichen Folgen
  // hintereinander (ein einzelnes Wort: ab sieben, „la la la“ ist erlaubt) bleiben zwei stehen.
  function ohneSchleifen(liste) {
    const worte = liste.map(function (w) { return w.text.toLowerCase().replace(/[^a-zäöüß]/g, ""); }), bleibt = [];
    for (let i = 0; i < liste.length;) {
      let laenge = 1, mal = 1;
      for (let l = 1; l <= 12; l++) {
        let n = l;
        while (i + n < worte.length && worte[i + n] === worte[i + n - l]) n++;
        const folgen = Math.floor(n / l);
        if (folgen >= (l === 1 ? 7 : 5) && l * folgen > laenge * mal) { laenge = l; mal = folgen; }
      }
      bleibt.push.apply(bleibt, liste.slice(i, i + laenge * Math.min(mal, 2)));
      i += laenge * mal;
    }
    return bleibt;
  }

  // Der eingefügte Text ist genauer als der gehörte und zeigt auch, wie viele Töne gesungen werden.
  function woerterMitSchlag() {
    if (!woerter) return null;
    const eigener = $("musik-eigener-text").value, richtig = eigener.trim() ? PG.Liedtext.abgleichen(woerter, eigener) : woerter;
    if (gesang && gesang.noten) PG.Liedtext.verbinden(richtig, gesang.noten);
    return A.woerterAnlegen(klangbild, richtig, ergebnis.takte.map(function (t) { return t.zeit; }).concat(ergebnis.ende), ergebnis.taktart);
  }
  function textZwischen(gesetzt, vonTakt, bisTakt) {
    const t = gesetzt.filter(function (w) { return w.schlag >= vonTakt * ergebnis.taktart && w.schlag < bisTakt * ergebnis.taktart; })
      .map(function (w) { return w.text; }).join(" ");
    // Einzelne Wörter wie „Es“ oder „Am“ würden sonst als Akkord gelesen.
    return /^[A-H]\S{0,3}$/.test(t) ? t.toLowerCase() : t;
  }

  // --- Anzeigen ------------------------------------------------------------------

  function teilVon(takt) { return ergebnis.teile.find(function (t) { return takt >= t.start && takt < t.start + t.laenge; }); }
  function gleiche(teil) { return ergebnis.teile.filter(function (t) { return t.art === teil.art && t.laenge === teil.laenge; }); }

  function zeichnen() {
    const liste = $("musik-teile");
    const oben = liste.scrollTop;
    liste.replaceChildren();
    ergebnis.teile.forEach(function (teil) {
      const kasten = el("div", "musik-teil");
      const wahl = el("select");
      wahl.setAttribute("aria-label", "Bezeichnung ab Takt " + (teil.start + 1));
      PG.TYPEN.forEach(function (typ) { wahl.add(new Option(typ, typ, typ === teil.typ, typ === teil.typ)); });
      wahl.addEventListener("change", function () {
        gleiche(teil).forEach(function (t) { t.typ = wahl.value; t.vonHand = true; t.markiert = t.markiert && t.typ === "Refrain"; });
        geschnitten();
        zeichnen();
      });
      const takte = el("div", "musik-takte");
      for (let i = teil.start; i < teil.start + teil.laenge; i++) takte.appendChild(taktKnopf(i));
      kasten.append(wahl, takte);
      liste.appendChild(kasten);
    });
    liste.scrollTop = oben;
    $("musik-nachweis-akkorde").hidden = !klangbild.modell;
    $("musik-melodie-feld").hidden = solo() || !trennWeg;
    $("musik-taktart").value = String(ergebnis.taktart);
    $("musik-tempo").textContent = Math.round(ergebnis.bpm) + (ergebnis.taktart === 6 ? " Achtel pro Minute" : " Schläge pro Minute");
    $("musik-halb").disabled = optionen.tempoFaktor === 0.5;
    $("musik-doppelt").disabled = optionen.tempoFaktor === 2;
    $("musik-tippen-weg").hidden = !getippt;
    status((datei ? name : (solo() ? "Vorgesungen (" : "Mitgehört (") + minuten(klangbild.dauer) + ")") + ": " + (bis - von + 1) + " Takte erkannt" + (solo() ? ", " + PG.Harmonie.TONARTEN[ergebnis.tonart] : "") + ". Hör kurz hinein.");
    $("musik-ok").disabled = false;
    dauerZeigen();
    const unsicher = ergebnis.takte.filter(function (t, i) { return t.oder && i >= von && i <= bis; }).length;
    $("musik-unsicher").textContent = unsicher ? "(" + (unsicher === 1 ? "1 Takt" : unsicher + " Takte") + " mit ? prüfen)" : "";
    aktiv = -1;
    auswahlZeigen();
  }

  function taktKnopf(i) {
    const b = el("button", "musik-takt");
    b.type = "button";
    b.dataset.takt = i;
    b.classList.toggle("aus", i < von || i > bis);
    b.classList.toggle("unsicher", !!ergebnis.takte[i].oder);
    b.setAttribute("aria-label", "Takt " + (i + 1) + ": " + ergebnis.takte[i].text + (ergebnis.takte[i].oder ? ", unsicher" : ""));
    b.appendChild(el("small", null, String(i + 1)));
    ergebnis.takte[i].text.split(" ").forEach(function (name) {
      const s = el("span", null, name);
      const akkord = PG.Import.leseAkkord(name, true);
      if (akkord) {
        const farbe = PG.BOOMWHACKER_FARBEN[PG.NOTENREIHE[akkord.grund]];
        s.style.background = farbe;
        s.style.color = PG.Render.schriftfarbe(farbe);
      }
      b.appendChild(s);
    });
    return b;
  }

  function knopfZu(i) { return $("musik-teile").querySelector("[data-takt='" + i + "']"); }

  function auswahlZeigen() {
    $("musik-teile").querySelectorAll(".gewaehlt").forEach(function (b) { b.classList.remove("gewaehlt"); });
    knopfZu(gewaehlt).classList.add("gewaehlt");
    $("musik-takt-nr").textContent = "Takt " + (gewaehlt + 1);
    $("musik-akkorde").value = ergebnis.takte[gewaehlt].text;
    const teil = teilVon(gewaehlt), n = gleiche(teil).length;
    $("musik-gilt").textContent = n > 1 ? "Änderungen gelten für alle " + n + " gleichen Teile." : "";
    const oder = refrainAb === null && ergebnis.takte[gewaehlt].oder;
    $("musik-zweifel").hidden = !oder;
    if (oder) ["musik-oder-1", "musik-oder-2"].forEach(function (id, i) {
      $(id).textContent = oder[i];
      $(id).hidden = i > 0 && oder[i] === oder[0];
    });
    if (refrainAb !== null) $("musik-gilt").textContent = "Klick jetzt auf den letzten Takt des Refrains.";
    $("musik-refrain").textContent = refrainAb !== null ? "Abbrechen" : teil.markiert ? "Kein Refrain" : "Refrain beginnt hier";
    ["musik-teilen", "musik-verbinden", "musik-von", "musik-bis"].forEach(function (id) { $(id).hidden = refrainAb !== null; });
    $("musik-akkorde").disabled = refrainAb !== null;
    if (refrainAb !== null) return;
    $("musik-teilen").disabled = gewaehlt === teil.start;
    $("musik-verbinden").disabled = teil.start === 0;
  }

  // --- Anhören ---------------------------------------------------------------------

  function spielen(an) {
    if (!audio) return;
    if (an) {
      if (audio.currentTime >= ergebnis.ende) audio.currentTime = ergebnis.takte[gewaehlt].zeit;
      PG.Animation.klangwerk();
      geklickt = audio.currentTime - 0.01;
      lautstaerke();
      audio.play();
      cancelAnimationFrame(bild);
      mitlaufen();
    } else audio.pause();
    $("musik-spielen").textContent = an ? "❚❚ Pause" : "▶ Anhören";
  }

  // Neben den Akkorden tritt das Original etwas zurück.
  function lautstaerke() { if (audio) audio.volume = $("musik-mitklang").checked && !tippen ? 0.6 : 1; }

  function mitlaufen() {
    if (!audio || audio.paused) {
      $("musik-spielen").textContent = "▶ Anhören";
      mitklangAus();
      if (tippen) tippenBeenden(); // Lied zu Ende oder angehalten
      return;
    }
    bild = requestAnimationFrame(mitlaufen);
    if (tippen) return; // Klick und Markierung säßen ja noch falsch
    const t = audio.currentTime;
    const takte = ergebnis.takte;
    let i = -1;
    while (i + 1 < takte.length && takte[i + 1].zeit <= t) i++;
    if (i !== aktiv) {
      const alt = aktiv >= 0 && knopfZu(aktiv);
      if (alt) alt.classList.remove("klingt");
      aktiv = i;
      if (i >= 0) {
        const b = knopfZu(i);
        b.classList.add("klingt");
        b.scrollIntoView({ block: "nearest" });
      }
    }
    // Klick auf jeder „1“, etwas im Voraus eingeplant
    if ($("musik-klick").checked) {
      takte.forEach(function (x) {
        if (x.zeit > geklickt && x.zeit <= t + 0.12) PG.Animation.klickIn(x.zeit - t);
      });
    }
    if ($("musik-mitklang").checked) akkordeMitspielen(geklickt, t);
    geklickt = Math.max(geklickt, t + 0.12);
  }

  // Die eingetragenen Akkorde klingen zum Original: So hört man, wo einer nicht passt.
  let mitklang = null; // Ausgang der gerade klingenden Akkorde

  function akkordeMitspielen(ab, t) {
    const takte = ergebnis.takte, vpt = ergebnis.taktart, faellig = [];
    takte.forEach(function (x, i) {
      const ende = i + 1 < takte.length ? takte[i + 1].zeit : ergebnis.ende;
      if (ende <= ab || x.zeit > t + 0.12) return;
      const schlag = (ende - x.zeit) / vpt;
      for (let v = 0; v < vpt; v++) {
        const zeit = x.zeit + v * schlag;
        if (zeit > ab && zeit <= t + 0.12) faellig.push({ takt: i, v: v, zeit: zeit, schlag: schlag });
      }
    });
    if (!faellig.length) return;
    const klang = PG.Klang.werk(), schlaege = PG.Harmonie.ausTakten(takte.map(function (x) { return x.text; }), takte.length, vpt);
    if (!mitklang) {
      mitklang = klang.ctx.createGain();
      mitklang.connect(klang.toene);
    }
    faellig.forEach(function (f) {
      const da = schlaege.slice(f.takt * vpt, (f.takt + 1) * vpt), a = da[f.v];
      const gleich = function (b) { return b && a && b.grund === a.grund && b.toene.join() === a.toene.join(); };
      if (!a || (f.v && gleich(da[f.v - 1]))) return;
      let lang = 1;
      while (f.v + lang < vpt && gleich(da[f.v + lang])) lang++;
      // Grundton als Bass, der Dreiklang in enger Lage um das mittlere C
      const toene = [36 + a.grund + (a.grund < 4 ? 12 : 0)].concat(a.toene.map(function (h) { return 55 + (a.grund + h + 5) % 12; }));
      PG.Klang.spielen({ ctx: klang.ctx, toene: mitklang }, { instrument: "keyboard", toene: toene, dauer: lang, stopp: true, melodie: true }, klang.ctx.currentTime + Math.max(0, f.zeit - t), f.schlag);
    });
  }

  function mitklangAus() {
    if (!mitklang) return;
    const alt = mitklang;
    mitklang = null;
    alt.gain.setTargetAtTime(0, PG.Klang.werk().ctx.currentTime, 0.03);
    setTimeout(function () { alt.disconnect(); }, 400);
  }

  function springen(takt) {
    mitklangAus();
    audio.currentTime = Math.max(0, ergebnis.takte[takt].zeit);
    geklickt = audio.currentTime - 0.01;
  }

  // --- Ändern -----------------------------------------------------------------------

  function neuAuswerten(aenderung) {
    const vorher = Object.assign({}, optionen);
    Object.assign(optionen, aenderung);
    try {
      auswerten();
      geklickt = audio.currentTime;
    } catch (fehler) {
      optionen = vorher;
      status(fehler.message);
    }
  }

  // --- Im Takt tippen: gibt Tempo und „1“ vor, die genauen Zeiten kommen aus der Musik -------------

  function tippenStarten() {
    tippen = [];
    $("musik-korrektur").classList.add("tippt");
    $("musik-tippfeld").hidden = false;
    $("musik-tippzahl").textContent = "0";
    $("musik-tippen").textContent = "Fertig getippt";
    $("musik-ok").disabled = true;
    $("musik-tippfeld").focus();
    spielen(true);
    status("Tippe auf jede „1“ (Leertaste oder große Fläche), 4 bis 8 Takte lang. Du kannst mitten im Lied anfangen.");
  }

  function tippenAus() {
    tippen = null;
    $("musik-korrektur").classList.remove("tippt");
    $("musik-tippfeld").hidden = true;
    $("musik-tippen").textContent = "Im Takt tippen";
  }

  function tippenBeenden() {
    const zeiten = tippen;
    tippenAus();
    spielen(false);
    $("musik-ok").disabled = false;
    if (zeiten.length < 4) { status("Das waren zu wenige Tipper. Bitte mindestens vier Takte."); return; }
    const vorher = getippt, dauer = 60 / PG.Animation.tippenAuswerten(zeiten, 1).bpm;
    // Passt die gehörte Taktlänge, war nur die „1“ falsch: Die Taktart bleibt.
    const gleich = Math.abs(dauer * ergebnis.bpm / 60 / ergebnis.taktart - 1) < 0.06;
    getippt = { zeiten: zeiten, dauer: dauer };
    if (!tippenAnwenden(gleich ? ergebnis.taktart : 0)) { getippt = vorher; return; }
    ergebnis.takte.forEach(function (t, i) { if (t.zeit < zeiten[0] + 0.2) gewaehlt = i; });
    springen(gewaehlt);
    auswahlZeigen();
    status("Passt: " + PG.Model.schlaegeText(ergebnis.taktart === 6 ? "6/8" : ergebnis.taktart + "/4", Math.round(ergebnis.bpm)) + " pro Minute. Hör kurz hinein. Stimmt die Taktart nicht, wähle sie aus, die Taktlänge bleibt.");
  }

  function tippenAnwenden(taktart) {
    const raster = klangbild.raster, vorher = optionen;
    try {
      optionen = solo() ? { tempoFaktor: 1, taktart: taktart, versatz: 0, tipper: getippt } : A.ausTippern(klangbild, getippt.zeiten, getippt.dauer, taktart);
      auswerten();
      geklickt = audio.currentTime;
      return true;
    } catch (fehler) {
      klangbild.raster = raster;
      optionen = vorher;
      status(fehler.message);
      return false;
    }
  }

  function tipp() {
    tippen.push(audio.currentTime - PG.Animation.tonVerzug());
    $("musik-tippzahl").textContent = tippen.length;
  }

  function tippenVerwerfen() {
    getippt = null;
    delete klangbild.raster;
    neuAuswerten({ tempoFaktor: 1, taktart: 0, versatz: 0, tipper: null });
  }

  function akkordeSetzen() {
    const namen = $("musik-akkorde").value.trim().split(/[\s,|]+/).filter(Boolean).map(function (w) {
      const a = PG.Import.leseAkkord(w.charAt(0).toUpperCase() + w.slice(1), true);
      return a ? a.name.replace(/^B(?![b♭])/, "Bb") : null;
    });
    if (namen.includes(null)) {
      status("„" + $("musik-akkorde").value + "“ kenne ich nicht als Akkord. Beispiele: C, Am, F#m, Bb, H.");
      return;
    }
    taktSetzen(namen.join(" ") || "N.C.");
  }

  // Gilt auch für die gleichen Teile. Was die Lehrkraft gesetzt oder bestätigt hat, ist nicht mehr unsicher.
  function taktSetzen(text) {
    const teil = teilVon(gewaehlt), k = gewaehlt - teil.start;
    gleiche(teil).forEach(function (t) { Object.assign(ergebnis.takte[t.start + k], { text: text, oder: null, hand: true }); });
    zeichnen();
  }

  // Ab jetzt bleiben die Schnitte, und markierte Refrains gehören zum neuen Stand der Teile.
  function geschnitten() {
    ergebnis.vonHand = true;
    if (ergebnis.refrain) ergebnis.refrain.basis = null;
  }

  // --- Refrain markieren: Anfang wählen, letzten Takt anklicken, die übrigen findet die App ---

  let refrainAb = null; // erster Takt, solange der letzte noch fehlt

  function refrainStand() {
    const r = ergebnis.refrain || (ergebnis.refrain = { hand: [], nicht: [], basis: null });
    if (!r.basis) {
      r.basis = ergebnis.teile;
      r.hand = ergebnis.teile.filter(function (t) { return t.markiert; });
    }
    return r;
  }

  function refrainKnopf() {
    const teil = teilVon(gewaehlt);
    if (refrainAb !== null) refrainAb = null;
    else if (teil.markiert) {
      const r = refrainStand();
      const rest = ergebnis.teile.filter(function (t) { return t.markiert && t !== teil; });
      r.nicht.push(teil);
      r.hand = r.hand.filter(function (h) { return h.start !== teil.start; });
      ergebnis.teile = PG.Liedtext.refrainEinsetzen(r.basis, rest);
      zeichnen();
      return;
    } else refrainAb = gewaehlt;
    auswahlZeigen();
  }

  function refrainBis(takt) {
    if (takt <= refrainAb) { $("musik-gilt").textContent = "Der letzte Takt muss hinter Takt " + (refrainAb + 1) + " liegen."; return; }
    const neu = { start: refrainAb, laenge: takt - refrainAb + 1 }, r = refrainStand();
    const daneben = function (x) { return x.start + x.laenge <= neu.start || x.start >= neu.start + neu.laenge; };
    refrainAb = null;
    r.nicht = r.nicht.filter(daneben);
    r.hand = r.hand.filter(daneben);
    const akkorde = ergebnis.takte.map(function (t) { return t.text; });
    const weitere = PG.Liedtext.refrainSuchen(akkorde, neu.start, neu.laenge, r.nicht.concat(r.hand));
    r.hand.push(neu);
    ergebnis.teile = PG.Liedtext.refrainEinsetzen(r.basis, r.hand.concat(weitere || []));
    zeichnen();
    const n = weitere ? weitere.length : 0;
    $("musik-gilt").textContent = !weitere ? "Die Akkorde sind im ganzen Lied fast gleich. Markiere die anderen Refrains bitte auch."
      : !n ? "Keinen weiteren Refrain gefunden. Fehlt einer, markiere ihn auch."
      : n === 1 ? "Noch einen Refrain gefunden, bitte prüfen." : "Noch " + n + " Refrains gefunden, bitte prüfen.";
  }

  function neueArt() { return 1 + Math.max.apply(null, ergebnis.teile.map(function (t) { return t.art; })); }

  function teilen() {
    const teil = teilVon(gewaehlt), k = gewaehlt - teil.start, arten = [neueArt(), neueArt() + 1], betroffen = gleiche(teil);
    ergebnis.teile = ergebnis.teile.flatMap(function (t) {
      if (!betroffen.includes(t)) return [t];
      return [
        { start: t.start, laenge: k, art: arten[0], typ: t.typ, vonHand: t.vonHand },
        { start: t.start + k, laenge: t.laenge - k, art: arten[1], typ: t.typ, vonHand: t.vonHand }
      ];
    });
    geschnitten();
    zeichnen();
  }

  function verbinden() {
    const teil = teilVon(gewaehlt), i = ergebnis.teile.indexOf(teil), davor = ergebnis.teile[i - 1];
    ergebnis.teile.splice(i - 1, 2, { start: davor.start, laenge: davor.laenge + teil.laenge, art: neueArt(), typ: davor.typ, vonHand: davor.vonHand });
    geschnitten();
    zeichnen();
  }

  // --- Übernehmen ----------------------------------------------------------------------

  // Schreibt das Erkannte als Akkordtext; daraus baut der Import die Partitur.
  function alsText(gesetzt) {
    const zeilen = [];
    ergebnis.teile.forEach(function (teil) {
      const takte = [], erster = Math.max(von, teil.start);
      for (let i = erster; i <= Math.min(bis, teil.start + teil.laenge - 1); i++) takte.push(ergebnis.takte[i].text);
      if (!takte.length) return;
      if (zeilen.length) zeilen.push("");
      zeilen.push("[" + teil.typ + "]");
      for (let i = 0; i < takte.length; i += 4) {
        zeilen.push("| " + takte.slice(i, i + 4).join(" | ") + " |");
        const text = gesetzt && textZwischen(gesetzt, erster + i, erster + Math.min(i + 4, takte.length));
        if (text) zeilen.push(text);
      }
    });
    return zeilen.join("\n");
  }

  function aufraeumen() {
    mithoerenAus();
    cancelAnimationFrame(bild);
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
    }
    if (abbruch) abbruch.abort();
    if (genauAbbruch) genauAbbruch.abort();
    audio = null;
    ton = null;
    woerter = null;
    klangbild = null;
    ergebnis = null;
    stereoHolen = null;
    gesang = stimme = null;
  }

  // „Zurück“ aus dem nächsten Schritt: Erkanntes und Korrekturen sind noch da.
  function zurueck() {
    dialog.returnValue = "";
    beschaeftigt(false);
    zeichnen();
    dialog.showModal();
  }

  function oeffnen(mit) {
    dialog.returnValue = "";
    $("musik-titel").textContent = mit ? "Mithören" : "Aus Musikdatei";
    $("musik-datei").hidden = mit;
    $("musik-mithoeren").hidden = !mit;
    $("musik-datei").value = $("musik-link").value = $("musik-gesang").value = "";
    $("musik-stimme").open = $("musik-liedtext").open = $("musik-link-feld").open = false;
    $("musik-eigener-text").value = "";
    $("musik-stimme").hidden = mit;
    $("musik-ergebnis").hidden = true;
    $("musik-balken").hidden = true;
    $("musik-ok").disabled = true;
    $("musik-ohne").hidden = true;
    status(mit ? "" : "Wähle eine Musikdatei (MP3, M4A, WAV …). Sie bleibt auf deinem Gerät und wird nicht hochgeladen.");
    dialog.showModal();
    if (mit) $(KANN_MITHOEREN ? "musik-tab" : "musik-mikro").focus();
    genauGeprueft = genauSuchen();
    wegeSuchen();
  }

  ["btn-musik", "start-musik"].forEach(function (id) { $(id).addEventListener("click", function () { oeffnen(false); }); });
  ["btn-mithoeren", "start-mithoeren"].forEach(function (id) {
    $(id).disabled = !KANN_MITHOEREN && !KANN_MIKROFON;
    $(id).addEventListener("click", function () { oeffnen(true); });
  });
  if (!KANN_MITHOEREN) {
    document.querySelectorAll("[data-nur-tab]").forEach(function (e) { e.hidden = true; });
    $("musik-mikro").classList.add("knopf-haupt");
    $("btn-mithoeren").textContent = KANN_MIKROFON ? "Mithören (Mikrofon)" : "Mithören (nur Chrome, Edge)";
    $("start-mithoeren").querySelector("span")
      .textContent = (KANN_MIKROFON ? "Die App hört über das Mikrofon zu. " : "") + "Den Ton anderer Tabs geben nur Chrome und Edge am Computer weiter.";
  }
  $("musik-tab").addEventListener("click", function () { if (mithoeren) mithoerenBeenden(); else mithoerenStarten(false); });
  $("musik-programm").addEventListener("click", function () { mithoerenStarten(true); });
  $("musik-mikro").addEventListener("click", function () { mikrofonStarten(false); });
  $("musik-solo").addEventListener("click", function () { mikrofonStarten(true); });
  $("musik-link-auf").addEventListener("click", seiteOeffnen);
  $("musik-link").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); seiteOeffnen(); }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && !mithoeren) document.title = SEITENTITEL; });
  $("musik-datei").addEventListener("change", function () { if (this.files[0]) laden(this.files[0]); });
  $("musik-genau").addEventListener("change", genauNachholen);
  $("musik-spielen").addEventListener("click", function () { spielen(audio.paused); });
  $("musik-halb").addEventListener("click", function () { neuAuswerten({ tempoFaktor: optionen.tempoFaktor / 2, versatz: 0 }); });
  $("musik-doppelt").addEventListener("click", function () { neuAuswerten({ tempoFaktor: optionen.tempoFaktor * 2, versatz: 0 }); });
  $("musik-taktart").addEventListener("change", function () {
    if (getippt) tippenAnwenden(Number(this.value));
    else neuAuswerten({ taktart: Number(this.value), versatz: 0 });
  });
  $("musik-tippen").addEventListener("click", function () { if (tippen) tippenBeenden(); else tippenStarten(); });
  $("musik-tippen-weg").addEventListener("click", tippenVerwerfen);
  $("musik-tippfeld").addEventListener("pointerdown", function (e) { e.preventDefault(); tipp(); });
  document.addEventListener("keydown", function (e) {
    if (!tippen || e.key !== " ") return;
    e.preventDefault();
    if (!e.repeat) tipp();
  });
  $("musik-mitklang").addEventListener("change", function () {
    lautstaerke();
    if (!this.checked) mitklangAus();
  });
  $("musik-eins").addEventListener("click", function () { neuAuswerten({ taktart: ergebnis.taktart, versatz: optionen.versatz + 1 }); });
  $("musik-teile").addEventListener("click", function (e) {
    const b = e.target.closest(".musik-takt");
    if (!b) return;
    if (refrainAb !== null) { refrainBis(Number(b.dataset.takt)); return; }
    gewaehlt = Number(b.dataset.takt);
    springen(gewaehlt);
    auswahlZeigen();
  });
  $("musik-akkorde").addEventListener("change", akkordeSetzen);
  ["musik-oder-1", "musik-oder-2"].forEach(function (id) { $(id).addEventListener("click", function () { taktSetzen(this.textContent); }); });
  $("musik-stimmt").addEventListener("click", function () { taktSetzen(ergebnis.takte[gewaehlt].text); });
  $("musik-akkorde").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); this.blur(); }
  });
  $("musik-ok").addEventListener("click", async function (e) {
    const text = textGewollt() && !woerter, melodie = melodieGewollt() && !gesang;
    if (!text && !melodie) return;
    e.preventDefault();
    abbruch = new AbortController();
    if (melodie && !await melodieErkennen()) return;
    if (text) textErkennen();
    else dialog.close("ok");
  });
  $("musik-ohne").addEventListener("click", function () { dialog.close("ok"); });
  $("musik-eigener-text").addEventListener("input", function () {
    if (!this.value.trim() || $("musik-text").checked) return;
    $("musik-text").checked = true; // ohne die Texterkennung weiß die App nicht, wann welches Wort kommt
    dauerZeigen();
  });
  $("musik-gesang").addEventListener("change", function () { gesang = null; dauerZeigen(); });
  ["musik-text", "musik-melodie"].forEach(function (id) { $(id).addEventListener("change", dauerZeigen); });
  $("musik-refrain").addEventListener("click", refrainKnopf);
  $("musik-teilen").addEventListener("click", teilen);
  $("musik-verbinden").addEventListener("click", verbinden);
  $("musik-von").addEventListener("click", function () { von = gewaehlt; bis = Math.max(bis, von); zeichnen(); });
  $("musik-bis").addEventListener("click", function () { bis = gewaehlt; von = Math.min(von, bis); zeichnen(); });
  dialog.addEventListener("close", function () {
    lauf++;
    tippenAus();
    if (abbruch) abbruch.abort();
    spielen(false);
    if (dialog.returnValue === "ok" && ergebnis) {
      const zeiten = ergebnis.takte.slice(von, bis + 1).map(function (t) { return t.zeit; });
      if (gesang && gesang.noten) gesang.noten.forEach(function (n) { delete n.silbe; });
      const gesetzt = textGewollt() ? woerterMitSchlag() : null;
      if (gesetzt) ergebnis.teile = PG.Liedtext.gliedern(ergebnis.teile, gesetzt, ergebnis.taktart, ergebnis.vonHand);
      PG.App.importOeffnen({
        text: alsText(gesetzt), taktart: ergebnis.taktart === 6 ? "6/8" : ergebnis.taktart + "/4", titel: liedtitel(),
        gesang: melodieGewollt() ? gesang : null, ende: bis + 1 < ergebnis.takte.length ? ergebnis.takte[bis + 1].zeit : ergebnis.ende,
        datei: datei, zeiten: zeiten, youtube: datei ? null : (linkLesen($("musik-link").value) || {}).youtube, programm: !datei && ausProgramm,
        neuGehoert: !!ergebnis.neuGehoert,
        solo: solo() ? { tonart: ergebnis.tonart, bpm: ergebnis.bpm, melodie: ergebnis.melodie.filter(function (n) { return n.start >= von * ergebnis.taktart; }).map(function (n) { return Object.assign({}, n, { start: n.start - von * ergebnis.taktart }); }) } : null,
        woerter: gesetzt && gesetzt.map(function (w) { return { text: w.text, schlag: w.schlag - von * ergebnis.taktart }; })
      });
    } else aufraeumen();
  });

  PG.Musik = { zurueck: zurueck, aufraeumen: aufraeumen };
})();
