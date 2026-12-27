// Klänge der Instrumente. Alles wird berechnet (Web Audio), es gibt keine Aufnahmen:
// Stab- und Tasteninstrumente aus Teiltönen, Trommeln und Rasseln aus Schwingung und Rauschen.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  // --- Klangwerk: ein gemeinsamer Ausgang mit etwas Raumklang --------------------------

  let klang = null; // { ctx, summe, toene, mitschnitt }

  function werk() {
    if (!klang) {
      const ctx = new AudioContext(), summe = ctx.createGain(), mitschnitt = ctx.createMediaStreamDestination();
      summe.connect(ctx.destination);
      summe.connect(mitschnitt);
      klang = { ctx: ctx, summe: summe, toene: eingang(ctx, summe), mitschnitt: mitschnitt };
    }
    klang.ctx.resume();
    return klang;
  }

  // Alle Instrumente laufen durch einen kleinen Raum und einen Begrenzer, damit viele Töne nicht übersteuern.
  function eingang(ctx, ziel) {
    const toene = ctx.createGain(), hall = ctx.createConvolver(), hallAnteil = ctx.createGain(), begrenzer = ctx.createDynamicsCompressor();
    const n = Math.round(ctx.sampleRate * 1.1), antwort = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let seite = 0; seite < 2; seite++) {
      const x = antwort.getChannelData(seite);
      let weich = 0;
      for (let i = 0; i < n; i++) {
        weich += ((Math.random() * 2 - 1) - weich) * 0.35; // gedämpfte Höhen wie in einem Klassenraum
        x[i] = weich * Math.pow(1 - i / n, 4);
      }
    }
    hall.buffer = antwort;
    hallAnteil.gain.value = 0.3;
    // Sicherung gegen Knacken: bis 0,6 unverändert, darüber weich auf höchstens 0,95 gestaucht
    const vorher = ctx.createGain(), kappe = ctx.createWaveShaper();
    vorher.gain.value = 0.25;
    kappe.curve = Float32Array.from({ length: 4097 }, function (_, i) {
      const x = (i / 2048 - 1) * 4, a = Math.abs(x);
      return a <= 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
    });
    begrenzer.threshold.value = -20;
    begrenzer.ratio.value = 4;
    begrenzer.attack.value = 0.001;
    begrenzer.release.value = 0.2;
    const luft = ctx.createGain(); // Platz nach oben für viele Stimmen zugleich
    luft.gain.value = 0.5;
    toene.connect(luft).connect(begrenzer);
    luft.connect(hall).connect(hallAnteil).connect(begrenzer);
    begrenzer.connect(vorher).connect(kappe).connect(ziel);
    return toene;
  }

  // --- Bausteine -----------------------------------------------------------------------

  // Schwingung, die sofort da ist und in `lang` Sekunden verklingt. nach: Zielfrequenz (Trommelfell)
  function schwingung(k, ziel, wann, freq, laut, lang, nach) {
    if (freq > 14000) return;
    const o = k.ctx.createOscillator(), g = k.ctx.createGain();
    o.frequency.setValueAtTime(freq, wann);
    if (nach) o.frequency.exponentialRampToValueAtTime(nach, wann + lang * 0.35);
    g.gain.setValueAtTime(0, wann);
    g.gain.linearRampToValueAtTime(laut, wann + 0.003);
    g.gain.exponentialRampToValueAtTime(laut / 1000, wann + lang);
    o.connect(g).connect(ziel);
    o.start(wann);
    o.stop(wann + lang);
  }

  const rauschspeicher = new WeakMap();
  function rauschen(k, ziel, wann, art, freq, guete, laut, lang, anstieg) {
    if (!rauschspeicher.has(k.ctx)) {
      const b = k.ctx.createBuffer(1, k.ctx.sampleRate * 2, k.ctx.sampleRate), x = b.getChannelData(0);
      for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
      rauschspeicher.set(k.ctx, b);
    }
    const q = k.ctx.createBufferSource(), f = k.ctx.createBiquadFilter(), g = k.ctx.createGain();
    q.buffer = rauschspeicher.get(k.ctx);
    q.loop = true;
    f.type = art;
    f.frequency.value = freq;
    f.Q.value = guete;
    g.gain.setValueAtTime(0, wann);
    g.gain.linearRampToValueAtTime(laut, wann + (anstieg || 0.002));
    g.gain.exponentialRampToValueAtTime(laut / 1000, wann + lang);
    q.connect(f).connect(g).connect(ziel);
    q.start(wann, Math.random());
    q.stop(wann + lang);
  }

  // --- Instrumente mit Tönen --------------------------------------------------------------
  // teile: [Vielfaches des Grundtons, Lautstärke, Ausklang in Sekunden]; tock: Anschlaggeräusch [Frequenz, Lautstärke]

  const STABKLANG = {
    boomwhacker:      { oktave: 0, teile: [[1, 0.34, 0.75], [2, 0.12, 0.4], [3, 0.07, 0.25], [4, 0.02, 0.15]], tock: [700, 0.3] },
    klangbaustein:    { oktave: 0, teile: [[1, 0.28, 2.6], [2, 0.03, 1.2], [3.98, 0.06, 0.9]], tock: [1800, 0.05] },
    metallophon:      { oktave: 0, teile: [[1, 0.27, 3], [3.99, 0.09, 1.3], [9.5, 0.02, 0.3]], tock: [2500, 0.06] },
    glockenspiel:     { oktave: 1, teile: [[1, 0.2, 2.4], [2.76, 0.07, 1.1], [5.4, 0.03, 0.5]], tock: [5000, 0.05] },
    xylophon:         { oktave: 1, teile: [[1, 0.45, 0.6], [3, 0.14, 0.24], [6.1, 0.04, 0.08]], tock: [2200, 0.2] },
    klangstaebe_holz: { oktave: -1, teile: [[1, 0.5, 1.3], [2, 0.12, 0.6], [4, 0.09, 0.25]], tock: [500, 0.25] },
    keyboard:         { oktave: 0, teile: [[1, 0.2, 2.4], [2, 0.09, 1.7], [3, 0.04, 1.1], [4, 0.025, 0.8], [6, 0.01, 0.4]], tock: [1500, 0.03] }
  };

  // ton: Tonname oder, in der Melodie-Zeile, die MIDI-Nummer der wirklichen Tonhöhe
  function stab(k, ziel, wann, art, ton) {
    const freq = typeof ton === "number" ? 440 * Math.pow(2, (ton - 69) / 12) : 261.63 * Math.pow(2, PG.NOTENREIHE.indexOf(ton) / 12 + art.oktave);
    art.teile.forEach(function (t) { schwingung(k, ziel, wann, freq * t[0], t[1], t[2]); });
    rauschen(k, ziel, wann, "lowpass", art.tock[0], 0.7, art.tock[1], 0.05);
  }

  // --- Rhythmusinstrumente -----------------------------------------------------------------

  function trommel(tief, lang, fell) {
    return function (k, z, t) {
      schwingung(k, z, t, tief * 1.7, 0.6, lang, tief);
      schwingung(k, z, t, tief * 2.4, 0.15, lang * 0.4);
      rauschen(k, z, t, "bandpass", fell, 0.8, 0.35, 0.09);
    };
  }
  function holz(freq, zweite) {
    return function (k, z, t) {
      schwingung(k, z, t, freq, 0.6, 0.12);
      schwingung(k, z, t, freq * zweite, 0.24, 0.07);
      rauschen(k, z, t, "bandpass", freq * 1.5, 2, 0.2, 0.02);
    };
  }
  function metall(freq, teile, lang, laut) {
    return function (k, z, t) { teile.forEach(function (v, i) { schwingung(k, z, t, freq * v, laut / (1 + i * 0.5), lang / (1 + i * 0.35)); }); };
  }
  function schelle(freq, laut) {
    return function (k, z, t) {
      rauschen(k, z, t, "highpass", freq, 0.7, laut, 0.16, 0.006);
      [1, 1.19, 1.43].forEach(function (v) { schwingung(k, z, t, freq * 0.9 * v, laut * 0.12, 0.2); });
    };
  }
  function koerner(freq, laut, lang) {
    return function (k, z, t) { rauschen(k, z, t, "bandpass", freq, 1.2, laut, lang, 0.02); };
  }
  // Mehrere kurze Geräusche hintereinander
  function folge(anzahl, abstand, einzeln, leiser) {
    return function (k, z, t) {
      for (let i = 0; i < anzahl; i++) {
        const g = k.ctx.createGain();
        g.gain.value = Math.pow(leiser, i);
        g.connect(z);
        einzeln(k, g, t + i * abstand);
      }
    };
  }

  const SCHLAGKLANG = {
    klanghoelzer: holz(2300, 1.47),
    triangel: metall(1650, [1, 2.41, 3.17, 4.3, 5.2], 2.4, 0.11),
    rahmentrommel: trommel(95, 0.55, 700),
    handtrommel: trommel(150, 0.35, 1100),
    djembe: function (k, z, t) { trommel(80, 0.45, 900)(k, z, t); rauschen(k, z, t, "bandpass", 1900, 1, 0.25, 0.05); },
    schellen: schelle(6500, 0.5),
    tambourin: function (k, z, t) { schelle(5800, 0.5)(k, z, t); rauschen(k, z, t, "bandpass", 500, 1, 0.2, 0.06); },
    schellenkranz: schelle(7200, 0.5),
    glockenkranz: folge(3, 0.045, metall(3100, [1, 1.5, 2.1], 0.35, 0.1), 0.8),
    becken: function (k, z, t) {
      rauschen(k, z, t, "highpass", 4200, 0.5, 0.3, 2, 0.004);
      metall(520, [1, 1.48, 2.13, 3.4], 1.4, 0.03)(k, z, t);
    },
    zimbel: metall(1250, [1, 1.01, 2.32, 3.86], 2.6, 0.12),
    holzblocktrommel: holz(820, 1.6),
    roehrentrommel: holz(560, 1.5),
    ruehrtrommel: folge(2, 0.07, trommel(170, 0.16, 1500), 0.7),
    pauke: trommel(65, 1.3, 400),
    rassel: koerner(5200, 0.9, 0.12),
    cabasa: koerner(7500, 0.9, 0.16),
    guiro: folge(9, 0.018, koerner(2600, 0.35, 0.025), 0.97),
    regenmacher: koerner(3200, 0.4, 0.9),
    kastagnetten: folge(2, 0.055, holz(1900, 1.7), 0.8),
    vibraslap: folge(16, 0.035, holz(2500, 1.3), 0.86),
    agogo: metall(780, [1, 1.51, 2.67, 3.9], 0.5, 0.18)
  };

  // --- Ein Kästchen spielen --------------------------------------------------------------------

  // k: Klangwerk; note: siehe baueStueck in animation.js; schlag: Länge eines Schlags in Sekunden
  function spielen(k, note, wann, schlag) {
    const aus = k.ctx.createGain(), dauer = note.dauer * schlag;
    aus.gain.setValueAtTime(note.melodie ? 1 : 0.7, wann); // die Melodie steht im Vordergrund
    if (note.stopp) aus.gain.setTargetAtTime(0, wann + dauer - 0.03, 0.04);
    aus.connect(k.toene);
    const stabklang = STABKLANG[note.instrument];
    const abstand = schlag / 2; // Bewegungsklänge werden bis zum Ende in Achteln weitergespielt
    for (let i = 0; i < (note.bewegt ? Math.max(1, Math.round(dauer / abstand)) : 1); i++) {
      if (stabklang) note.toene.forEach(function (t) { stab(k, aus, wann + i * abstand, stabklang, t); });
      else SCHLAGKLANG[note.instrument](k, aus, wann + i * abstand);
    }
  }

  function klick(k, wann, betont) {
    schwingung(k, k.summe, wann, betont ? 1600 : 1100, 0.25, 0.06);
  }

  // --- Partitur abspielen ------------------------------------------------------------------------

  let lauf = null; // { gruppe, uhr, beiSchlag }

  function stoppen() {
    if (!lauf) return;
    const alt = lauf;
    lauf = null;
    clearInterval(alt.uhr);
    alt.gruppe.gain.setTargetAtTime(0, klang.ctx.currentTime, 0.04);
    setTimeout(function () { alt.gruppe.disconnect(); }, 400);
    alt.beiSchlag(null);
  }

  // holeStueck liefert den aktuellen Stand, so wirken Änderungen auch während des Abspielens
  // beiSchlag(schlag) meldet jedes Bild, was gerade klingt, und null am Ende.
  function abspielen(holeStueck, bpm, beiSchlag) {
    stoppen();
    const k = werk(), schlag = 60 / bpm, start = k.ctx.currentTime + 0.12, gruppe = k.ctx.createGain();
    k.toene.gain.value = 1;
    gruppe.connect(k.toene);
    const ziel = { ctx: k.ctx, toene: gruppe };
    let bisher = 0; // Schläge, die schon eingeplant sind
    function planen() {
      // Im Hintergrund ruft der Browser nur einmal pro Sekunde auf, dann weiter vorausplanen.
      const bis = Math.max(bisher, (k.ctx.currentTime - start + (document.hidden ? 1.6 : 0.4)) / schlag);
      const stueck = holeStueck();
      stueck.noten.concat(stueck.melodiezeile).forEach(function (n) {
        if (n.schlag >= bisher && n.schlag < bis) PG.Klang.spielen(ziel, n, Math.max(k.ctx.currentTime, start + n.schlag * schlag), schlag);
      });
      bisher = bis;
      if (k.ctx.currentTime > start + stueck.laenge * schlag + 1.2) stoppen();
    }
    lauf = { gruppe: gruppe, uhr: setInterval(planen, 100), beiSchlag: beiSchlag };
    const dieser = lauf;
    planen();
    (function bild() {
      if (lauf !== dieser) return;
      beiSchlag((k.ctx.currentTime - (k.ctx.outputLatency || 0) - start) / schlag);
      requestAnimationFrame(bild);
    })();
  }

  PG.Klang = { werk: werk, eingang: eingang, spielen: spielen, klick: klick, abspielen: abspielen, stoppen: stoppen, laeuft: function () { return !!lauf; }, INSTRUMENTE: Object.keys(STABKLANG).concat(Object.keys(SCHLAGKLANG)) };
})();
