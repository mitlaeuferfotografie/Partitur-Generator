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
  // offen: Das Lied wird noch eingetragen. Dann ist der letzte Akkord kein Schluss, und der erste zählt mehr.
  function passung(akkorde, tonart, offen) {
    let summe = 0, alle = 0;
    akkorde.forEach(function (a, i) {
      const stufe = leiter(tonart)[(a.grund - tonart % 12 + 12) % 12];
      const rand = i === (offen ? 0 : akkorde.length - 1) ? 1.5 : 1; // Lieder enden meist auf dem Grundton
      alle += a.gewicht;
      if (!stufe) return;
      const passt = a.art === null || a.art === stufe[0] || (tonart > 11 && a.art === "m" && stufe === IN_MOLL[7]);
      summe += a.gewicht * rand * stufe[1] * (passt ? 1 : 0.3);
    });
    return alle ? summe / alle : 0;
  }

  function tonartAus(akkorde, offen) {
    let beste = 0, wert = 0;
    TONARTEN.forEach(function (_, t) {
      const p = passung(akkorde, t, offen);
      if (p > wert + 1e-9) { wert = p; beste = t; }
    });
    return beste;
  }

  // Verwandte Tonarten liegen oft fast gleichauf, und manche Lieder wechseln die Tonart. An 22 Liedern gemessen
  // war die gedruckte Tonart 13-mal die beste, aber 21-mal unter den besten vier. Die nächsten drei stehen darum im Menü oben.
  function weitereTonarten(lied) {
    const folge = akkordfolge(lied);
    if (!folge.length) return [];
    const beste = tonartVon(Object.assign({}, lied, { tonart: null }));
    return TONARTEN.map(function (_, t) { return { t: t, p: passung(folge, t) }; })
      .filter(function (x) { return x.t !== beste; })
      .sort(function (a, b) { return b.p - a.p; }).slice(0, 3).map(function (x) { return x.t; });
  }

  function akkordfolge(lied) {
    const M = PG.Model, folge = [];
    M.zeitachse(lied).forEach(function (e) {
      gespeichert(lied, e.baustein).concat(null).forEach(function (a, i, alle) {
        const davor = folge[folge.length - 1];
        if (!a) return;
        if (i && davor && alle[i - 1] === a) davor.gewicht += 1;
        else folge.push({ grund: a.grund, art: artVon(a), gewicht: 1 });
      });
    });
    return folge;
  }

  // Steht in den letzten beiden Takten schon etwas? Vorher ist der zuletzt eingetragene Ton nicht der Schlusston.
  function schlussDa(lied, s) {
    const M = PG.Model, ende = M.zeitachse(lied).pop(), noten = ende ? linie(ende.baustein, s) : [];
    return noten.length > 0 && noten[noten.length - 1].schlag >= ende.baustein.laengeViertel - 2 * M.viertelProTakt(lied.taktart);
  }

  // Ohne Töne und Akkorde lässt sich keine Tonart erkennen.
  function tonartUnbekannt(lied) {
    return !akkordfolge(lied).length && !lied.stimmen.some(function (s) { return PG.Model.hatToene(s) && gefuelltIn(lied, s); });
  }

  function tonartVon(lied) {
    if (lied.tonart !== null && lied.tonart !== undefined) return lied.tonart;
    const M = PG.Model, folge = akkordfolge(lied);
    if (folge.length) return tonartAus(folge);
    const melodie = quelleVon(lied);
    if (melodie) return tonartDerMelodie(lied, melodie);
    // Ohne Akkorde zählen die Töne der ersten Tonstimme als Grundtöne.
    const s = lied.stimmen.find(M.hatToene);
    if (s) M.zeitachse(lied).forEach(function (e) {
      e.baustein.zellen[s.id].forEach(function (z) {
        const toene = M.toeneVon(z);
        if (toene.length) folge.push({ grund: PG.NOTENREIHE.indexOf(toene[0]) % 12, art: null, gewicht: 1 });
      });
    });
    return tonartAus(folge, !!s && !schlussDa(lied, s));
  }

  // --- Melodie ---------------------------------------------------------------------
  // Steht in der ersten Tonstimme eine Melodie, sind ihre Töne keine Grundtöne: Ein E
  // in C-Dur gehört meist zum C-Akkord und nicht zu E-Dur.

  // Töne eines Bausteins als [{ schlag, ton (0–11), dauer }]; der tiefste Ton eines Kästchens zählt.
  function linie(b, stimme) {
    const noten = [];
    b.zellen[stimme.id].forEach(function (z, i) {
      const toene = PG.Model.toeneVon(z);
      if (toene.length) noten.push({ schlag: i, ton: PG.NOTENREIHE.indexOf(toene[0]) % 12, dauer: 1 });
      else if (noten.length && !z.stopp) noten[noten.length - 1].dauer += 1;
    });
    return noten;
  }

  // Begleitstimmen wechseln den Ton höchstens zur Taktmitte. Wechselt er innerhalb eines halben
  // Taktes (3/4 und 2/4: eines Taktes), ist es eine Melodie, außer die Töne folgen den Akkorden.
  function klingtWieMelodie(lied, s, akkordeEgal) {
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart);
    const feld = PG.Model.taktMitte(vpt) || vpt;
    let bewegt = false, grundtoene = 0, alle = 0;
    lied.bausteine.forEach(function (b) {
      const fest = gespeichert(lied, b);
      linie(b, s).forEach(function (n, i, noten) {
        const davor = noten[i - 1];
        if (davor && davor.ton !== n.ton && Math.floor(davor.schlag / feld) === Math.floor(n.schlag / feld)) bewegt = true;
        alle += 1;
        if (fest[n.schlag] && fest[n.schlag].grund === n.ton) grundtoene += 1;
      });
    });
    return bewegt && (akkordeEgal || grundtoene < alle * 0.8);
  }

  // Die Melodiestimme des Liedes oder null. stimme.melodie: true/false = von Hand festgelegt,
  // sonst entscheidet das Aussehen der ersten Tonstimme. mitToenen: nur, wenn schon etwas darin steht
  function melodieVon(lied, mitToenen) {
    const M = PG.Model;
    const gefuellt = function (s) { return lied.bausteine.some(function (b) { return linie(b, s).length; }); };
    const fest = lied.stimmen.find(function (s) { return s.melodie === true && M.hatToene(s); });
    if (fest) return !mitToenen || gefuellt(fest) ? fest : null;
    const erste = lied.stimmen.find(M.hatToene);
    return erste && erste.melodie !== false && klingtWieMelodie(lied, erste) ? erste : null;
  }

  const gefuelltIn = function (lied, s) { return lied.bausteine.some(function (b) { return linie(b, s).length; }); };

  // Die Stimme, nach deren Tönen sich Tonart und Akkorde richten, oder null. Meist die Melodiestimme.
  // Auch ohne ihr Häkchen zählt eine Stimme, die wie eine Melodie in Schritten läuft: Sonst würde
  // aus jedem ihrer Töne ein eigener Akkord, etwa E-Dur mit Gis mitten in C-Dur.
  function quelleVon(lied) {
    const fest = melodieVon(lied, true);
    if (fest) return fest;
    const erste = lied.stimmen.find(function (s) { return PG.Model.hatToene(s) && gefuelltIn(lied, s); });
    return erste && klingtWieMelodie(lied, erste) && (erste.melodie !== false || schritte(lied, erste) >= 0.4) ? erste : null;
  }

  // Anteil der Tonwechsel um höchstens einen Ganzton: Melodien gehen in Schritten, Grundtöne springen.
  function schritte(lied, s) {
    let klein = 0, alle = 0;
    lied.bausteine.forEach(function (b) {
      linie(b, s).forEach(function (n, i, noten) {
        const abstand = i ? Math.abs(n.ton - noten[i - 1].ton) : 0;
        if (!abstand) return;
        alle += 1;
        if (Math.min(abstand, 12 - abstand) <= 2) klein += 1;
      });
    });
    return alle ? klein / alle : 0;
  }

  // Bis zum 27.12.2026 hielt die App jeden Melodieton für einen Grundton und hat solche Akkorde auch
  // gespeichert. Erkennt sie wieder, rechnet neu und stellt die Stimmen um, die danach geschrieben waren.
  // Echte Folgen mit einem Akkord je Schlag sehen ähnlich aus, darum nur einmal je altem Lied.
  function altesRichten(lied) {
    lied.fassung = 2;
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart), feld = PG.Model.taktMitte(vpt) || vpt;
    const quelle = lied.stimmen.find(function (s) { return s.melodie === true && M.hatToene(s) && gefuelltIn(lied, s); })
      || lied.stimmen.find(function (s) { return M.hatToene(s) && gefuelltIn(lied, s); });
    if (!quelle) return false;
    let gleiche = 0, alle = 0, schnell = false;
    lied.bausteine.forEach(function (b) {
      const fest = gespeichert(lied, b);
      if (fest.length) linie(b, quelle).forEach(function (n) {
        alle += 1;
        if (fest[n.schlag] && fest[n.schlag].grund === n.ton) gleiche += 1;
      });
      fest.forEach(function (a, i) { if (i % feld && !gleich(a, fest[i - 1])) schnell = true; });
    });
    if (!schnell || gleiche < alle * 0.8 || (quelle.melodie !== true && schritte(lied, quelle) < 0.4)) return false;

    // Welche Stimme hat bisher welchen Akkordton gespielt?
    const rollen = lied.stimmen.map(function (s) {
      if (s === quelle || !M.hatToene(s) || !gefuelltIn(lied, s)) return null;
      const rolle = AKKORDTOENE.findIndex(function (_, r) {
        return lied.bausteine.every(function (b) {
          const fest = gespeichert(lied, b);
          return b.zellen[s.id].every(function (z, i) { return !z.anschlag || !fest[i] || z.anschlag === akkordTon(fest[i], r); });
        });
      });
      return rolle < 0 ? null : rolle;
    });
    if (rolleVon(quelle) >= 0) quelle.name = PG.instrumentById(quelle.instrument).name;
    M.melodieSetzen(lied, quelle, true);
    lied.bausteine.forEach(function (b) { delete b.akkorde; });
    if (rollen.some(function (r) { return r !== null; })) {
      const akkorde = {};
      lied.bausteine.forEach(function (b) { if (linie(b, quelle).length) akkorde[b.id] = vorschlag(lied, b); });
      stimmenSetzen(lied, { akkorde: akkorde, rollen: rollen, rhythmus: "bisher" });
    }
    return true;
  }

  // Wie gut ein Ton in Dur und Moll passt, ab dem Grundton (nach Temperley)
  const PROFIL_DUR = [5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4];
  const PROFIL_MOLL = [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4];

  function tonartDerMelodie(lied, s) {
    const M = PG.Model;
    const noten = M.zeitachse(lied).flatMap(function (e) { return linie(e.baustein, s); }), fertig = schlussDa(lied, s);
    if (!noten.length) return 0;
    const letzter = noten[noten.length - 1].ton, erster = noten[0].ton;
    let beste = 0, wert = -Infinity, alle = 0;
    noten.forEach(function (n) { alle += Math.min(n.dauer, 4); });
    TONARTEN.forEach(function (_, t) {
      const profil = t < 12 ? PROFIL_DUR : PROFIL_MOLL;
      let p = 0;
      noten.forEach(function (n) { p += profil[(n.ton - t % 12 + 12) % 12] * Math.min(n.dauer, 4) / alle; });
      if (fertig && letzter === t % 12) p += 0.7; // Lieder enden fast immer auf dem Grundton
      if ([0, t < 12 ? 4 : 3, 7].includes((erster - t % 12 + 12) % 12)) p += 0.15;
      if (p > wert + 1e-9) { wert = p; beste = t; }
    });
    return beste;
  }

  // Akkorde zum Begleiten: Abstand zum Grundton, Art, Vorliebe. Die drei Hauptakkorde zuerst.
  const BEGLEITUNG_DUR = [[0, "", 0.5], [5, "", 0.3], [7, "", 0.4], [9, "m", -0.5], [2, "m", -0.7]];
  const BEGLEITUNG_MOLL = [[0, "m", 0.5], [5, "m", 0.3], [7, "", 0.4], [3, "", 0], [8, "", -0.2], [10, "", 0]];

  // Sucht zu jedem halben Takt einen Akkord, der die Melodietöne trägt, und wechselt dabei möglichst
  // nur zum Taktanfang. Beginn und Schluss stehen gern auf dem Grundakkord.
  function begleiten(lied, b, stimme, tonart) {
    const vpt = PG.Model.viertelProTakt(lied.taktart), feld = PG.Model.taktMitte(vpt) || vpt;
    const auswahl = (tonart < 12 ? BEGLEITUNG_DUR : BEGLEITUNG_MOLL).map(function (a) {
      return { grund: (tonart + a[0]) % 12, zusatz: a[1], toene: DREIKLANG[a[1]], stufe: a[0], vorliebe: a[2] };
    });
    const noten = linie(b, stimme), felder = Math.ceil(b.laengeViertel / feld);
    let wege = auswahl.map(function (a) { return { wert: a.stufe ? 0 : 1.2, folge: [] }; });
    for (let f = 0; f < felder; f++) {
      const hier = noten.filter(function (n) { return n.schlag < (f + 1) * feld && n.schlag + n.dauer > f * feld; });
      const imTakt = (f * feld) % vpt > 0;
      wege = auswahl.map(function (a, k) {
        let passt = hier.length ? a.vorliebe : 0;
        hier.forEach(function (n) {
          const ort = Math.max(0, n.schlag - f * feld);
          const gewicht = (ort === 0 ? 1.4 : 1) * (n.schlag < f * feld ? 0.5 : 1);
          const abstand = (n.ton - a.grund + 12) % 12;
          // Über der Dominante klingt auch die Septime gut (F über G in C-Dur).
          passt += gewicht * (a.toene.includes(abstand) ? 1 : a.stufe === 7 && abstand === 10 ? 0.6 : -1);
        });
        if (f === felder - 1 && !a.stufe) passt += 1.5;
        let bester = null;
        wege.forEach(function (w, v) {
          if (!f && v !== k) return;
          const p = w.wert - (v === k ? 0 : imTakt ? 1.3 : hier.length ? 0 : 0.6) + (f && auswahl[v].stufe === 7 && !a.stufe ? 0.3 : 0);
          if (!bester || p > bester.p) bester = { p: p, w: w };
        });
        return { wert: bester.p + passt, folge: bester.w.folge.concat(a) };
      });
    }
    const sieger = wege.reduce(function (x, y) { return y.wert > x.wert + 1e-9 ? y : x; });
    return Array.from({ length: b.laengeViertel }, function (_, i) { return sieger.folge[Math.floor(i / feld)]; });
  }

  // Frisch aus der Melodie bestimmte Akkorde als Takttexte, oder null ohne Melodie
  function vorschlag(lied, b) {
    let quelle = quelleVon(lied), tonart = tonartVon(lied);
    if (!quelle) { // vielleicht verdecken nur falsche gespeicherte Akkorde die Melodie
      quelle = lied.stimmen.find(function (s) { return PG.Model.hatToene(s) && gefuelltIn(lied, s); });
      if (!quelle || !klingtWieMelodie(lied, quelle, true)) return null;
      if (lied.tonart === null) tonart = tonartDerMelodie(lied, quelle);
    }
    if (!linie(b, quelle).length) return null;
    return alsTakte(begleiten(lied, b, quelle, tonart), PG.Model.viertelProTakt(lied.taktart), tonart);
  }

  // Schon festgelegte Akkorde gelten weiter, solange sie zu den Tönen des Taktes passen.
  function akkordeDerMelodie(lied, b, tonart, stimme) {
    const vpt = PG.Model.viertelProTakt(lied.taktart);
    const noten = linie(b, stimme), fest = gespeichert(lied, b);
    if (!noten.length) return fest.length ? fest : Array(b.laengeViertel).fill(null);
    const neu = begleiten(lied, b, stimme, tonart);
    if (!b.akkorde) return neu;
    return neu.map(function (a, i) {
      const takt = Math.floor(i / vpt), hier = noten.filter(function (n) { return Math.floor(n.schlag / vpt) === takt; });
      const traegt = !hier.length || hier.some(function (n) { const f = fest[n.schlag]; return !f || f.toene.some(function (t) { return (f.grund + t) % 12 === n.ton; }); });
      return traegt ? fest[i] || null : a;
    });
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
    const m = PG.Model.taktMitte(n.length);
    if (m && n.every(function (x, i) { return x === n[i < m ? 0 : m]; })) return n[0] + " " + n[m];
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
    const melodie = quelleVon(lied);
    const stimmen = lied.stimmen.filter(function (s) { return PG.Model.hatToene(s) && s !== melodie && s.melodie !== true; });
    const begleitet = stimmen.some(function (s) { return linie(b, s).length; });
    if (melodie && !(b.akkorde && begleitet)) return akkordeDerMelodie(lied, b, tonart, melodie);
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
    return alsZeilen(alsTakte(schlaege, PG.Model.viertelProTakt(lied.taktart), tonart));
  }

  function alsZeilen(takte) {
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

  const ROLLEN = ["Grundton", "Terz", "Quinte", "Grundton + Quinte", "Akkorde"]; // so heißen die Stimmen
  const AKKORDTOENE = [[0], [1], [2], [0, 2], [0, 1, 2]]; // je Rolle: welche Töne des Dreiklangs

  function rolleVon(stimme) { return stimme.name === "ganzer Akkord" ? 4 : ROLLEN.indexOf(stimme.name); }

  function akkordTon(a, rolle) {
    return AKKORDTOENE[rolle].map(function (t) { return PG.NOTENREIHE[(a.grund + a.toene[t]) % 12]; }).join("+");
  }

  // Legende: jeder benutzte Akkord mit seinen Tönen; fremd: Töne, die nicht zur Tonart gehören
  function legende(schlaege, tonart) {
    const leiterToene = (tonart < 12 ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11]).map(function (t) { return (t + tonart) % 12; });
    const liste = [];
    schlaege.forEach(function (a) {
      if (!a || liste.some(function (x) { return gleich(x.akkord, a); })) return;
      const toene = akkordTon(a, 4).split("+");
      liste.push({
        akkord: a, name: akkordGrund(a.grund, tonart) + (a.zusatz || ""), toene: toene,
        fremd: toene.filter(function (t) { return !leiterToene.includes(PG.NOTENREIHE.indexOf(t) % 12); })
      });
    });
    return liste;
  }

  const RHYTHMUS = {
    eins: function (schlag) { return schlag === 0; },
    halbe: function (schlag, vpt) { return schlag % (PG.Model.taktMitte(vpt) || vpt) === 0; },
    alle: function () { return true; },
    wechsel: function (schlag, vpt, rolle) {
      return (schlag % (PG.Model.taktMitte(vpt) || vpt) === 0) === (rolle === 0 || rolle === 3);
    }
  };

  // Ändert das Lied. wahl: { akkorde: { bausteinId: [Takttexte] }, rollen: [je Platz Index in ROLLEN oder null],
  // instrumente: [je Platz Instrument einer neuen Stimme],
  // rhythmus: "bisher" oder ein Schlüssel aus RHYTHMUS }. Bausteine ohne Akkorde bleiben unberührt.
  function stimmenSetzen(lied, wahl) {
    const M = PG.Model, vpt = M.viertelProTakt(lied.taktart), tonart = tonartVon(lied);
    const melodie = quelleVon(lied);
    if (melodie && melodie.melodie !== false && wahl.rollen[lied.stimmen.indexOf(melodie)] == null) M.melodieSetzen(lied, melodie, true); // ab jetzt gibt es Begleitstimmen, von denen sie sich unterscheiden soll
    const erste = lied.stimmen.find(function (s) { return M.hatToene(s) && s !== melodie && s.melodie !== true; }) || melodie;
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
      if (M.istBoomwhacker(s) && (s.name === PG.instrumentById(s.instrument).name || rolleVon(s) >= 0)) s.name = ROLLEN[rolle];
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
          z.anschlag = a && an ? akkordTon(a, rolle) : null;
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

  PG.Harmonie = { TONARTEN, ROLLEN, artVon, passung, tonartAus, tonartVon, tonartUnbekannt, weitereTonarten, melodieVon, quelleVon, altesRichten, vorschlag, alsZeilen, rolleVon, legende, tonname, akkordGrund, alsTakte, ausTakten, akkordeVon, alsText, leseText, stimmenSetzen };
})();
