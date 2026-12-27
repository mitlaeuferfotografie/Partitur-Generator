// Tonart, Tonnamen passend zur Tonart, Akkorde je Baustein und daraus gebaute
// Boomwhacker-Stimmen. Reine Rechnung, kein Zugriff auf die Oberfläche.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  // --- Tonart ------------------------------------------------------------------
  // Tonarten 0–11 sind Dur (C, Des, D …), 12–23 Moll auf demselben Grundton.

  const DUR = ["C", "Des", "D", "Es", "E", "F", "Fis", "G", "As", "A", "B", "H"];
  const MOLL = ["c", "cis", "d", "dis", "e", "f", "fis", "g", "gis", "a", "b", "h"];
  const QUINTEN = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]; // Vorzeichen der Durtonarten, ♭ negativ
  const TONARTEN = DUR.map(function (n) { return n + "-Dur"; }).concat(MOLL.map(function (n) { return n + "-Moll"; }));

  // Leitereigene Akkorde: Abstand zum Grundton -> [Art, Gewicht]
  const IN_DUR = { 0: ["", 1.3], 2: ["m", 0.8], 4: ["m", 0.7], 5: ["", 1.05], 7: ["", 1.1], 9: ["m", 0.9], 11: ["dim", 0.2] };
  const IN_MOLL = { 0: ["m", 1.3], 2: ["dim", 0.2], 3: ["", 0.9], 5: ["m", 1], 7: ["", 1.1], 8: ["", 0.9], 10: ["", 0.9] };
  const leiter = function (tonart) { return tonart < 12 ? IN_DUR : IN_MOLL; };

  function artVon(akkord) {
    return akkord.toene[1] !== 3 ? "" : akkord.toene[2] === 6 ? "dim" : "m";
  }

  // akkorde: [{ grund, art ("", "m", "dim" oder null = unbekannt), gewicht }] in zeitlicher Folge
  function passung(akkorde, tonart) {
    let summe = 0, alle = 0;
    akkorde.forEach(function (a, i) {
      const stufe = leiter(tonart)[(a.grund - tonart % 12 + 12) % 12];
      const rand = i === akkorde.length - 1 ? 1.5 : 1; // Lieder enden meist auf dem Grundton
      alle += a.gewicht;
      if (!stufe) return;
      const passt = a.art === null || a.art === stufe[0] || (tonart > 11 && a.art === "m" && stufe === IN_MOLL[7]);
      summe += a.gewicht * rand * stufe[1] * (passt ? 1 : 0.3);
    });
    return alle ? summe / alle : 0;
  }

  function tonartAus(akkorde) {
    let beste = 0, wert = 0;
    TONARTEN.forEach(function (_, t) {
      const p = passung(akkorde, t);
      if (p > wert + 1e-9) { wert = p; beste = t; }
    });
    return beste;
  }

  function tonartVon(lied) {
    if (lied.tonart !== null && lied.tonart !== undefined) return lied.tonart;
    const M = PG.Model, folge = [];
    M.zeitachse(lied).forEach(function (e) {
      gespeichert(lied, e.baustein).concat(null).forEach(function (a, i, alle) {
        const davor = folge[folge.length - 1];
        if (!a) return;
        if (i && davor && alle[i - 1] === a) davor.gewicht += 1;
        else folge.push({ grund: a.grund, art: artVon(a), gewicht: 1 });
      });
    });
    if (folge.length) return tonartAus(folge);
    // Ohne Akkorde zählen die Töne der ersten Tonstimme als Grundtöne.
    const s = lied.stimmen.find(M.hatToene);
    if (s) M.zeitachse(lied).forEach(function (e) {
      e.baustein.zellen[s.id].forEach(function (z) {
        const toene = M.toeneVon(z);
        if (toene.length) folge.push({ grund: PG.NOTENREIHE.indexOf(toene[0]) % 12, art: null, gewicht: 1 });
      });
    });
    return tonartAus(folge);
  }

  // --- Tonnamen ------------------------------------------------------------------

  const KREUZ = { 1: ["C", 7], 3: ["D", 9], 6: ["F", 6], 8: ["G", 8], 10: ["A", 10] };
  const BE = { 1: "D", 3: "E", 6: "G", 8: "A", 10: "B" };
  const STAMM = { 0: "C", 2: "D", 4: "E", 5: "F", 7: "G", 9: "A", 11: "H" };

  // Ein Halbton heißt in einem Lied überall gleich: so, wie er in der Tonart (und ihren
  // üblichen Nachbarakkorden) geschrieben wird. Kinder suchen ja immer dasselbe Rohr.
  function mitKreuz(ton, tonart) {
    const q = QUINTEN[tonart < 12 ? tonart : (tonart - 12 + 3) % 12];
    const grenze = tonart < 12 ? (q > 0 ? q + 7 : q + 8) : (q >= -3 ? Math.max(6, q + 8) : q + 8);
    return KREUZ[ton][1] <= grenze;
  }

  // Name auf der Partitur: „F♯“, „E♭“ und auf Deutsch „B“ statt „B♭“
  function tonname(note, tonart) {
    const i = PG.NOTENREIHE.indexOf(note), ton = i % 12;
    if (i === 12) return "c'";
    if (STAMM[ton]) return STAMM[ton];
    return mitKreuz(ton, tonart) ? KREUZ[ton][0] + "♯" : ton === 10 ? "B" : BE[ton] + "♭";
  }

  // Grundton eines Akkordsymbols: „F#“, „Eb“, „Bb“. „Bb“ bleibt auch englisch gelesen eindeutig.
  function akkordGrund(ton, tonart) {
    return STAMM[ton] || (mitKreuz(ton, tonart) ? KREUZ[ton][0] + "#" : BE[ton] + "b");
  }

  function gleich(a, b) {
    return a === b || !!(a && b && a.grund === b.grund && a.toene.join() === b.toene.join());
  }

  // --- Akkorde je Baustein -----------------------------------------------------------
  // baustein.akkorde: je Takt ein Text wie "F", "Bb C" oder "N.C." (niemand spielt)

  function taktText(akkorde, tonart) {
    const n = akkorde.map(function (a) { return a ? akkordGrund(a.grund, tonart) + (a.zusatz || "") : "N.C."; });
    if (n.every(function (x) { return x === n[0]; })) return n[0];
    if (n.length === 4 && n[0] === n[1] && n[2] === n[3]) return n[0] + " " + n[2];
    return n.join(" ");
  }

  function alsTakte(schlaege, vpt, tonart) {
    const takte = [];
    for (let i = 0; i < schlaege.length; i += vpt) takte.push(taktText(schlaege.slice(i, i + vpt), tonart));
    return takte;
  }

  // Je Schlag ein Akkord oder null; fehlende Takte ergeben null.
  function ausTakten(takte, anzahl, vpt) {
    const schlaege = [];
    let klingt = null;
    for (let t = 0; t < anzahl; t++) {
      const text = String(takte[t] || "").trim();
      const namen = text.split(/\s+/).filter(Boolean);
      const gelesen = namen.map(function (n) { return /^(N\.?C\.?|[-–])$/i.test(n) ? null : n === "%" ? klingt : PG.Import.leseAkkord(n, true); });
      for (let v = 0; v < vpt; v++) {
        klingt = gelesen.length ? gelesen[Math.floor(v * gelesen.length / vpt)] : null;
        schlaege.push(klingt);
      }
    }
    return schlaege;
  }

  function gespeichert(lied, b) {
    return b.akkorde ? ausTakten(b.akkorde, b.laengeTakte, PG.Model.viertelProTakt(lied.taktart)) : [];
  }

  const DREIKLANG = { "": [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6] };

  // Sucht den Akkord zu den Tönen eines Schlags; toene[0] ist der Ton der ersten Stimme.
  function errate(toene, tonart) {
    let bester = null, wert = -Infinity;
    for (let grund = 0; grund < 12; grund++) {
      const stufe = leiter(tonart)[(grund - tonart % 12 + 12) % 12];
      Object.keys(DREIKLANG).forEach(function (art) {
        const eigen = stufe && stufe[0] === art;
        const drin = toene.filter(function (t) { return DREIKLANG[art].includes((t - grund + 12) % 12); }).length;
        const p = drin * 10 + (grund === toene[0] ? 6 : 0) + (eigen ? 2 : art === "" ? 0.5 : art === "dim" ? -1 : 0);
        if (p > wert) { wert = p; bester = { grund: grund, zusatz: art, toene: DREIKLANG[art] }; }
      });
    }
    return bester;
  }

  // Akkorde eines Bausteins je Schlag. Wurde die erste Tonstimme danach von
  // Hand geändert, gilt für diese Schläge der aus den Tönen erratene Akkord.
  function akkordeVon(lied, b, tonart) {
    const stimmen = lied.stimmen.filter(PG.Model.hatToene);
    const fest = gespeichert(lied, b);
    let erraten = null;
    const ergebnis = [];
    for (let i = 0; i < b.laengeViertel; i++) {
      const toene = stimmen.flatMap(function (s) { return PG.Model.toeneVon(b.zellen[s.id][i]); })
        .map(function (t) { return PG.NOTENREIHE.indexOf(t) % 12; });
      const erster = stimmen.length && PG.Model.toeneVon(b.zellen[stimmen[0].id][i]).length ? toene[0] : null;
      const da = fest[i];
      const kennt = function (a, ton) { return a.toene.some(function (t) { return (a.grund + t) % 12 === ton; }); };
      if (da && erster !== null && kennt(da, erster)) erraten = null;
      else if (erster !== null) erraten = errate(toene, tonart);
      else if (da === null || (da && fest[i - 1] !== da)) erraten = null; // gespeicherter Akkord oder Pause beginnt
      if (!da && erster === null && toene.length && !(erraten && toene.every(kennt.bind(null, erraten)))) erraten = errate(toene, tonart);
      ergebnis.push(erraten || da || null);
    }
    // Pausen am Anfang gehören zum ersten Akkord ihres Taktes.
    const vpt = PG.Model.viertelProTakt(lied.taktart);
    for (let i = ergebnis.length - 2; i >= 0; i--) if (!ergebnis[i] && !fest[i] && (i + 1) % vpt) ergebnis[i] = ergebnis[i + 1];
    return ergebnis;
  }

  // Text für das Eingabefeld: vier Takte pro Zeile
  function alsText(lied, b, tonart) {
    const schlaege = akkordeVon(lied, b, tonart);
    if (!schlaege.some(Boolean)) return "";
    const takte = alsTakte(schlaege, PG.Model.viertelProTakt(lied.taktart), tonart);
    const zeilen = [];
    for (let i = 0; i < takte.length; i += 4) zeilen.push("| " + takte.slice(i, i + 4).join(" | ") + " |");
    return zeilen.join("\n").replace(/N\.C\./g, "–");
  }

  // Liest das Eingabefeld: { takte, fehler: [unlesbare Wörter] }
  function leseText(text) {
    const takte = [], fehler = [];
    text.split("\n").forEach(function (zeile) {
      zeile = zeile.trim().replace(/^\||\|$/g, "");
      if (!zeile.trim()) return;
      zeile.split("|").forEach(function (feld) {
        const worte = feld.trim().split(/\s+/).filter(Boolean);
        worte.forEach(function (w) { if (!/^(N\.?C\.?|[-–%])$/i.test(w) && !PG.Import.leseAkkord(w, true)) fehler.push(w); });
        takte.push(worte.join(" ") || "%");
      });
    });
    return { takte: takte, fehler: fehler };
  }

  // --- Stimmen aus Akkorden -------------------------------------------------------------

  const ROLLEN = ["Grundton", "Terz", "Quinte", "Grundton + Quinte", "ganzer Akkord"];
  const AKKORDTOENE = [[0], [1], [2], [0, 2], [0, 1, 2]]; // je Rolle: welche Töne des Dreiklangs

  const RHYTHMUS = {
    eins: function (schlag) { return schlag === 0; },
    halbe: function (schlag, vpt) { return schlag === 0 || (vpt === 4 && schlag === 2); },
    alle: function () { return true; },
    wechsel: function (schlag, vpt, rolle) {
      if (rolle === 0 || rolle === 3) return schlag === 0 || (vpt === 4 && schlag === 2);
      return vpt === 4 ? schlag % 2 === 1 : schlag > 0;
    }
  };

  // Ändert das Lied. wahl: { akkorde: { bausteinId: [Takttexte] }, rollen: [je Platz Index in ROLLEN oder null],
  // instrumente: [je Platz Instrument einer neuen Stimme],
  // rhythmus: "bisher" oder ein Schlüssel aus RHYTHMUS }. Bausteine ohne Akkorde bleiben unberührt.
  function stimmenSetzen(lied, wahl) {
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart), tonart = tonartVon(lied);
    const erste = lied.stimmen.find(M.hatToene);
    const hatte = new Set(lied.stimmen.filter(function (s) { return lied.bausteine.some(function (b) { return b.zellen[s.id].some(function (z) { return z.anschlag; }); }); })
      .map(function (s) { return s.id; }));
    // Der Rhythmus der ersten Stimme wird vorab gemerkt, sie kann selbst neu gesetzt werden.
    const vorbild = {};
    lied.bausteine.forEach(function (b) { vorbild[b.id] = erste ? b.zellen[erste.id].map(function (z) { return !!z.anschlag; }) : []; });

    wahl.rollen.forEach(function (rolle, platz) {
      if (rolle === null) return;
      let s = lied.stimmen[platz];
      if (!s) {
        s = M.neueStimme((wahl.instrumente || [])[platz] || "boomwhacker");
        lied.stimmen.push(s);
        M.syncZellen(lied);
      }
      if (M.istBoomwhacker(s) && (s.name === PG.instrumentById(s.instrument).name || ROLLEN.includes(s.name))) s.name = ROLLEN[rolle];
      lied.bausteine.forEach(function (b) {
        const takte = wahl.akkorde[b.id];
        if (!takte || !takte.length) return;
        const akkorde = ausTakten(takte, b.laengeTakte, vpt), zellen = b.zellen[s.id];
        const eigener = hatte.has(s.id) ? zellen.map(function (z) { return !!z.anschlag; }) : vorbild[b.id];
        const bisher = wahl.rhythmus === "bisher" && eigener.some(Boolean);
        const spielt = RHYTHMUS[wahl.rhythmus] || RHYTHMUS.eins;
        const haelt = M.klingtNach(s);
        let klingt = null; // bei Schwebeklang: der Akkord, der noch nachklingt
        zellen.forEach(function (z, i) {
          const a = akkorde[i];
          // Ein neuer Akkord mitten im Takt braucht einen Anschlag, außer beim Wechselspiel.
          const neu = i % vpt > 0 && !gleich(a, akkorde[i - 1]) && wahl.rhythmus !== "wechsel";
          const an = bisher ? eigener[i] : spielt(i % vpt, vpt, rolle) || neu;
          z.anschlag = a && an ? AKKORDTOENE[rolle].map(function (t) { return PG.NOTENREIHE[(a.grund + a.toene[t]) % 12]; }).join("+") : null;
          // Wechselt der Akkord ohne neuen Anschlag, muss der alte Klang abgedämpft werden.
          z.stopp = haelt && !z.anschlag && !!klingt && !gleich(klingt, a);
          if (z.anschlag) klingt = a;
          else if (z.stopp) klingt = null;
        });
      });
    });
    lied.bausteine.forEach(function (b) {
      const takte = wahl.akkorde[b.id];
      if (takte && takte.length) b.akkorde = alsTakte(ausTakten(takte, b.laengeTakte, vpt), vpt, tonart);
    });
    M.syncZellen(lied);
  }

  PG.Harmonie = { TONARTEN, ROLLEN, artVon, passung, tonartAus, tonartVon, tonname, akkordGrund, alsTakte, ausTakten, akkordeVon, alsText, leseText, stimmenSetzen };
})();
