// Notenzeilen: die Melodie-Zeile über der Partitur (gedacht für die Lehrkraft) und beim Drucken
// auf Wunsch jede Stimme in echten Noten.
// Jede Note steht genau über dem Schlag, auf dem sie erklingt. Maße in Zehntel cqw.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const NS = "http://www.w3.org/2000/svg";
  const BREITE = 873; // Blatt ohne Klammer und Instrumentenspalte (100 − 1,1 − 11,6 cqw)
  const BREITE_DRUCK = 819; // Notenseiten haben eine breitere Spalte für Namen, Schlüssel und Taktart (17 cqw)
  const LINIE = 6.4, HALB = LINIE / 2; // Abstand der Notenlinien; eine Stufe ist ein halber Abstand
  const UNTEN = 30; // e' auf der untersten Linie (Oktave × 7 + Stammton)
  const EINZUG = 9; // so weit steht der Notenkopf hinter dem Beginn seines Schlags
  const NATUR = [0, 2, 4, 5, 7, 9, 11];
  const QUINTEN = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]; // Vorzeichen je Dur-Tonart, + Kreuze, − b
  const KREUZE = [3, 0, 4, 1, 5, 2, 6], BES = [6, 2, 5, 1, 4, 0, 3];
  const LAGE_KREUZ = [38, 35, 39, 36, 33, 37, 34], LAGE_BE = [34, 37, 33, 36, 32, 35, 31];

  const SCHLUESSEL = "M.1.45C-.55.4-.65-.5.1-.6C1.05-.7 1.25.95.1 1C-1.15 1.05-1.5-.4-.8-1.35C-.25-2.05.7-2.7.65-3.75C.6-4.5.2-4.55 0-4C-.3-3.1.12-.6.38 1.9C.45 2.75-.2 3-.6 2.6";
  const PAUSE_VIERTEL = "M-.35-1.4L.45-.45C.05-.1 0 .2.5.8C-.3.5-.55.9 0 1.5";
  const VORZEICHEN = {
    1: "M-.25-1.1V1.3M.25-1.3V1.1M-.55-.3L.55-.6M-.55.6L.55.3",
    "-1": "M-.35-1.9V.6C.1.4.5 0 .35-.35C.2-.6-.2-.4-.35-.1",
    0: "M-.3-1.4V.6L.3.4M.3 1.4V-.6L-.3-.4"
  };

  function s(tag, werte, klasse) {
    const e = document.createElementNS(NS, tag);
    Object.keys(werte).forEach(function (k) { e.setAttribute(k, typeof werte[k] === "number" ? Math.round(werte[k] * 100) / 100 : werte[k]); });
    if (klasse) e.setAttribute("class", klasse);
    return e;
  }
  function zeichen(pfad, x, y, klasse) { return s("path", { d: pfad, transform: "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ") scale(" + LINIE + ")" }, "zeichnung " + (klasse || "strich")); }

  // --- Tonhöhe und Vorzeichen --------------------------------------------------------------

  function vorzeichnung(tonart) {
    const q = QUINTEN[(tonart + (tonart >= 12 ? 3 : 0)) % 12], je = new Array(7).fill(0);
    (q > 0 ? KREUZE : BES).slice(0, Math.abs(q)).forEach(function (n) { je[n] = Math.sign(q); });
    return { anzahl: q, je: je, tonart: tonart };
  }

  // MIDI-Ton -> Stufe im Notensystem und Versetzung, möglichst ohne zusätzliches Vorzeichen
  function schreibweise(ton, v) {
    // Halbtöne heißen wie überall in der App: B statt Ais, sonst je nach Tonart ♯ oder ♭
    const zusatz = /^B$|b$/.test(PG.Harmonie.akkordGrund(ton % 12, v.tonart)) ? -1 : 1, moeglich = [];
    for (let n = 0; n < 7; n++) for (let a = -1; a <= 1; a++) {
      if ((NATUR[n] + a - ton) % 12 === 0) moeglich.push({ stamm: n, a: a, wert: a === v.je[n] ? 0 : a === 0 ? 1 : a === zusatz ? 2 : 3 });
    }
    const m = moeglich.sort(function (x, y) { return x.wert - y.wert; })[0];
    return { stufe: (Math.round((ton - m.a - NATUR[m.stamm]) / 12) - 1) * 7 + m.stamm, stamm: m.stamm, a: m.a };
  }
  function tonAusStufe(stufe, tonart) {
    const stamm = stufe % 7;
    return (Math.floor(stufe / 7) + 1) * 12 + NATUR[stamm] + vorzeichnung(tonart).je[stamm];
  }

  // --- Notenwerte --------------------------------------------------------------------------

  // Ein Kästchen ist ein Viertel, im 6/8-Takt ein Achtel. teil.wert ist der Notenwert in Vierteln.
  // m: { takt: Kästchen je Takt (beim Auftakt dessen Länge), achtel: 6/8-Takt, vor: was dem Auftakt zum ganzen Takt fehlt }
  function mass(b, vpt) {
    return { takt: b.istAuftakt ? b.laengeViertel : vpt, achtel: vpt === 6, vor: b.istAuftakt ? vpt - b.laengeViertel : 0 };
  }

  // Im 6/8-Takt bleiben Noten und Pausen in ihrer Dreiergruppe, nur ein ganzer Takt ist eine punktierte Halbe.
  function werteAchtel(start, dauer, m, erlaubt) {
    const teile = [], ende = start + dauer;
    for (let t = start; t < ende - 1e-6;) {
      const ort = (t + m.vor) % 6, rest = ende - t;
      const d = !ort && rest >= 6 ? 6 : erlaubt.find(function (x) { return x <= rest + 1e-6 && ort % 3 + x <= 3 && (ort % 1 === 0 || x < 1); }) || rest;
      teile.push({ start: t, dauer: d, wert: d / 2 });
      t += d;
    }
    return teile;
  }

  // Zerlegt eine Dauer in schreibbare Notenwerte; über den Taktstrich geht es mit einem Bindebogen.
  function werte(start, dauer, m) {
    if (m.achtel) return werteAchtel(start, dauer, m, [3, 2, 1, 0.5]);
    const vpt = m.takt;
    const teile = [], ende = start + dauer;
    for (let t = start; t < ende - 1e-6;) {
      const platz = Math.min(ende, (Math.floor(t / vpt + 1e-6) + 1) * vpt) - t;
      const erlaubt = t % 1 ? [1.5, 1, 0.5] : [4, 3, 2, 1.5, 1, 0.5];
      const d = erlaubt.find(function (x) { return x <= platz + 1e-6; }) || platz;
      teile.push({ start: t, dauer: d, wert: d });
      t += d;
    }
    return teile;
  }

  function pausen(noten, von, bis, m) {
    const liste = [];
    let t = von;
    noten.concat({ start: bis, dauer: 0 }).forEach(function (n) {
      if (n.start > t) werteOhnePunkt(t, Math.min(bis, n.start) - t, m).forEach(function (p) { liste.push(p); });
      t = Math.max(t, n.start + n.dauer);
    });
    return liste;
  }
  function werteOhnePunkt(start, dauer, m) {
    if (m.achtel) return werteAchtel(start, dauer, m, [2, 1, 0.5]).map(function (p) { p.ganz = p.dauer === 6; return p; });
    const teile = [], vpt = m.takt;
    for (let t = start; t < start + dauer - 1e-6;) {
      const rest = start + dauer - t, imTakt = t % vpt;
      const d = !imTakt && rest >= vpt ? vpt : t % 1 ? 0.5 : imTakt % 2 === 0 && rest >= 2 && vpt === 4 ? 2 : rest >= 1 ? 1 : 0.5;
      teile.push({ start: t, dauer: d, wert: d, ganz: d === vpt });
      t += d;
    }
    return teile;
  }

  // --- Zeichnen ----------------------------------------------------------------------------

  function sichtbar(lied) { return !lied.melodieAus && lied.bausteine.some(function (b) { return b.melodie; }); }

  // Klänge einer Stimme als Noten: ein Kästchen ist ein Viertel (im 6/8-Takt ein Achtel), nachklingende Töne haben ihre wirkliche Länge.
  // Geschrieben wird wie in Orff-Noten c' bis c''; Glockenspiel und Xylophon klingen höher, Bassstäbe tiefer.
  function vonStimme(stimme) {
    return function (b) {
      const zellen = b.zellen[stimme.id];
      const note = function (start, dauer) {
        return { start: start, dauer: dauer, toene: M.toeneVon(zellen[start]).map(function (t) { return 60 + PG.NOTENREIHE.indexOf(t); }) };
      };
      if (!M.klingtNach(stimme)) return zellen.flatMap(function (z, i) { return z.anschlag ? [note(i, 1)] : []; });
      return M.bloecke(zellen).map(function (x) { return Object.assign(note(x.start, x.ende - x.start), { wirbel: stimme.klangart === "bewegung" }); });
    };
  }
  function vonMelodie(b) {
    return (b.melodie || []).map(function (n, nr) { return { nr: nr, start: n.start, dauer: n.dauer, toene: [n.ton] }; });
  }

  // Einmal je Partitur und Notenzeile: Tonumfang und damit Höhe aller Zeilen.
  // wahl: { stimme, druck: eigene Notenseite mit mehr Platz für Namen und Vorzeichen, bunt }
  function rahmen(lied, tonart, wahl) {
    const w = wahl || {}, v = vorzeichnung(tonart), von = w.stimme ? vonStimme(w.stimme) : vonMelodie;
    const einlinig = !!w.stimme && !M.hatToene(w.stimme);
    let hoch = einlinig ? 41 : 41.5, tief = einlinig ? 30.5 : 26.5;
    lied.bausteine.concat(lied.auftaktBaustein || []).forEach(function (b) {
      von(b).forEach(function (n) {
        n.toene.forEach(function (ton) {
          const stufe = schreibweise(ton, v).stufe;
          hoch = Math.max(hoch, stufe + 2);
          tief = Math.min(tief, stufe - 2);
        });
      });
    });
    return {
      v: v, tonart: tonart, hoch: hoch, tief: tief, hoehe: (hoch - tief) * HALB, von: von, einlinig: einlinig, bunt: w.bunt,
      breite: w.druck ? BREITE_DRUCK : BREITE, einzug: w.druck ? 13.5 : EINZUG, druck: !!w.druck, taktart: lied.taktart
    };
  }

  function linien(svg, r, breite) {
    (r.einlinig ? [34] : [30, 32, 34, 36, 38]).forEach(function (stufe) {
      const y = (r.hoch - stufe) * HALB;
      svg.appendChild(s("line", { x1: 0, x2: breite, y1: y, y2: y }, "notenlinie"));
    });
  }

  function kopf(r, mitTakt) {
    const breite = r.druck ? 82 : 62, svg = s("svg", { viewBox: "0 0 " + breite + " " + r.hoehe, "aria-hidden": "true" }, "notenkopf" + (r.druck ? " breit" : ""));
    const y = function (stufe) { return (r.hoch - stufe) * HALB; };
    linien(svg, r, breite);
    if (r.einlinig) [9, 15].forEach(function (x) { svg.appendChild(s("rect", { x: x, y: y(36), width: 3, height: 4 * HALB }, "voll")); });
    else {
      svg.appendChild(zeichen(SCHLUESSEL, 12, y(32)));
      svg.appendChild(s("circle", { cx: 12 - 0.55 * LINIE, cy: y(32) + 2.4 * LINIE, r: 2 }, "voll"));
    }
    const n = r.einlinig ? 0 : Math.abs(r.v.anzahl);
    for (let i = 0; i < n; i++) svg.appendChild(zeichen(VORZEICHEN[Math.sign(r.v.anzahl)], 27 + i * 6, y((r.v.anzahl > 0 ? LAGE_KREUZ : LAGE_BE)[i])));
    if (mitTakt) r.taktart.split("/").forEach(function (ziffer, i) {
      const z = s("text", { x: breite - 12, y: y(i ? 30 : 34) }, "taktziffer");
      z.textContent = ziffer;
      svg.appendChild(z);
    });
    return svg;
  }

  // Taktstriche der Notenseiten. Sie laufen durch alle Stimmen, darum bis zum Rand der Zeile.
  function taktstriche(svg, system, r, schlag, lage) {
    const y = function (stufe) { return (r.hoch - stufe) * HALB; };
    const y1 = lage.erste ? y(r.einlinig ? 36 : 38) : 0, y2 = lage.letzte ? y(r.einlinig ? 32 : 30) : r.hoehe;
    const strich = function (x, dick) { svg.appendChild(s("line", { x1: x, x2: x, y1: y1, y2: y2 }, dick ? "taktlinie dick" : "taktlinie")); };
    const punkte = function (x) { [33, 35].forEach(function (stufe) { svg.appendChild(s("circle", { cx: x, cy: y(stufe), r: 1.4 }, "voll")); }); };
    system.takte.forEach(function (t) {
      const a = t.spalte * schlag, e = (t.spalte + t.ende - t.start) * schlag;
      if (t.wdhAnfang) { strich(a + 1, true); strich(a + 4); punkte(a + 7); }
      if (t.wdhEnde) { strich(e - 1, true); strich(e - 4); punkte(e - 7); }
      else if (t.schluss) { strich(e - 1, true); strich(e - 4); }
      else strich(e);
    });
  }

  // stuecke: zusammenhängende Takte eines Abschnitts in dieser Partiturzeile (render.js)
  // lage: nur für Notenseiten, { erste, letzte } Stimme der Klammer
  function zeile(system, stuecke, r, vpt, lage) {
    const schlag = r.breite / system.spalten, svg = s("svg", { viewBox: "0 0 " + r.breite + " " + r.hoehe }, "notenzeile" + (r.druck ? " druck" : ""));
    const y = function (stufe) { return (r.hoch - stufe) * HALB; };
    linien(svg, r, schlag * system.schlaege);
    if (r.druck) taktstriche(svg, system, r, schlag, lage);
    else {
      system.takte.forEach(function (t) {
        if (t.spalte) svg.appendChild(s("line", { x1: t.spalte * schlag, x2: t.spalte * schlag, y1: y(38), y2: y(30) }, "notenlinie"));
      });
      svg.appendChild(s("line", { x1: schlag * system.schlaege - 1, x2: schlag * system.schlaege - 1, y1: y(38), y2: y(30) }, "notenlinie"));
    }

    stuecke.forEach(function (st) {
      const b = st.gruppe.baustein, m = mass(b, vpt), takt = m.takt;
      const x = function (t) { return (st.spalte + t - st.start) * schlag + r.einzug; };
      const flaeche = s("rect", { x: st.spalte * schlag, y: 0, width: (st.ende - st.start) * schlag, height: r.hoehe }, "notenflaeche");
      flaeche.dataset.baustein = b.id;
      flaeche.dataset.von = st.start;
      flaeche.dataset.bis = st.ende;
      svg.appendChild(flaeche);
      const hier = r.von(b).map(function (n) {
        // Ein Schlaginstrument klingt aus, dafür braucht es keine Bindebögen über den Taktstrich.
        return n.toene.length ? n : Object.assign(n, { dauer: Math.min(n.dauer, takt - n.start % takt) });
      }).filter(function (n) { return n.start < st.ende && n.start + n.dauer > st.start; });

      const vor = hier.map(function (n) { const a = Math.max(n.start, st.start); return { start: a, dauer: Math.min(n.start + n.dauer, st.ende) - a }; });
      pausen(vor, st.start, st.ende, m).forEach(function (p) {
        if (p.wert >= 2 || p.ganz) {
          const mitte = p.ganz ? x(p.start) - r.einzug + takt * schlag / 2 : x(p.start);
          svg.appendChild(s("rect", { x: mitte - 4, y: r.einlinig ? y(34) - (p.ganz ? 0 : HALB) : p.ganz ? y(36) : y(34) - HALB, width: 8, height: HALB }, "pause voll"));
        } else if (p.wert >= 1) svg.appendChild(zeichen(PAUSE_VIERTEL, x(p.start), y(34), "strich pause"));
        else {
          svg.appendChild(s("circle", { cx: x(p.start) - 2, cy: y(35), r: 1.5 }, "pause voll"));
          svg.appendChild(s("path", { d: "M" + (x(p.start) - 2) + " " + y(35) + "q3 2 5 -1.5l-3 " + LINIE * 1.8 }, "strich pause"));
          if (p.wert < 0.5) { // Sechzehntelpause
            svg.appendChild(s("circle", { cx: x(p.start) - 3.4, cy: y(33), r: 1.5 }, "pause voll"));
            svg.appendChild(s("path", { d: "M" + (x(p.start) - 3.4) + " " + y(33) + "q3 2 5 -1.5" }, "strich pause"));
          }
        }
      });

      const gesetzt = {}; // Vorzeichen gelten bis zum Taktende
      let taktNr = -1, balken = null;
      hier.forEach(function (n) {
        const koepfe = n.toene.length ? n.toene.map(function (ton) { return Object.assign({ ton: ton }, schreibweise(ton, r.v)); })
          .sort(function (p, q) { return p.stufe - q.stufe; }) : [{ stufe: 34 }];
        const tiefste = koepfe[0].stufe, hoechste = koepfe[koepfe.length - 1].stufe;
        const rauf = r.einlinig || tiefste + hoechste < 68;
        const g = s("g", {}, "note");
        if (n.nr !== undefined) {
          g.dataset.baustein = b.id;
          g.dataset.nr = n.nr;
          g.dataset.von = n.start;
          g.dataset.bis = n.start + n.dauer;
          const titel = s("title", {});
          titel.textContent = tonname(n.toene[0], r.tonart);
          g.appendChild(titel);
        }
        let davor = n.start < st.start ? x(st.start) - r.einzug - 4 : null;
        werte(n.start, n.dauer, m).forEach(function (teil) {
          if (teil.start < st.start || teil.start >= st.ende) return;
          const xx = x(teil.start), unten = y(tiefste), oben = y(hoechste);
          if (Math.floor(teil.start / takt) !== taktNr) {
            taktNr = Math.floor(teil.start / takt);
            Object.keys(gesetzt).forEach(function (k) { delete gesetzt[k]; });
          }
          for (let h = 28; h >= tiefste; h -= 2) g.appendChild(s("line", { x1: xx - 7, x2: xx + 7, y1: y(h), y2: y(h) }, "notenlinie hilfslinie"));
          for (let h = 40; h <= hoechste; h += 2) g.appendChild(s("line", { x1: xx - 7, x2: xx + 7, y1: y(h), y2: y(h) }, "notenlinie hilfslinie"));
          let versetzt = null, vorzeichen = 0;
          koepfe.forEach(function (w, i) {
            const yy = y(w.stufe);
            // Zwei Nachbartöne passen nicht übereinander, der zweite rückt auf die andere Seite des Halses.
            versetzt = i && w.stufe - koepfe[i - 1].stufe < 2 && !versetzt;
            const kx = xx + (versetzt ? 7.8 : 0);
            if (w.ton !== undefined) {
              const gilt = gesetzt[w.stufe] === undefined ? r.v.je[w.stamm] : gesetzt[w.stufe];
              if (gilt !== w.a && davor === null) {
                g.appendChild(zeichen(VORZEICHEN[w.a], xx - 9 - 5 * (vorzeichen++ % 2), yy));
                gesetzt[w.stufe] = w.a;
              }
            }
            const leer = teil.wert >= 2;
            const kopf = g.appendChild(s("ellipse", { cx: kx, cy: yy, rx: 4.2, ry: 2.9, transform: "rotate(-18 " + kx.toFixed(1) + " " + yy.toFixed(1) + ")" }, leer ? "leer" : "voll"));
            if (r.bunt && w.ton !== undefined) {
              kopf.classList.add("bunt");
              kopf.style.fill = PG.BOOMWHACKER_FARBEN[PG.NOTENREIHE[w.ton === 72 ? 12 : w.ton % 12]];
              if (leer) g.appendChild(s("ellipse", { cx: kx, cy: yy, rx: 2, ry: 1.1, transform: "rotate(-18 " + kx.toFixed(1) + " " + yy.toFixed(1) + ")" }, "loch"));
            }
            if (teil.wert === 3 || teil.wert === 1.5) g.appendChild(s("circle", { cx: kx + 7.5, cy: yy - (w.stufe % 2 ? 0 : HALB), r: 1.3 }, "voll"));
          });
          if (teil.wert < 4) {
            const hx = xx + (rauf ? 3.9 : -3.9), fuss = rauf ? unten : oben, spitze = rauf ? oben : unten, hy = spitze + (rauf ? -20 : 20);
            // Achtel auf einem Schlag bekommen einen gemeinsamen Balken, im 6/8-Takt bis zu drei.
            const gruppe = Math.floor((teil.start + m.vor) / (m.achtel ? 3 : 1));
            if (balken && balken.ende === teil.start && teil.wert === 0.5 && balken.gruppe === gruppe) {
              const auf = balken.rauf, bx = xx + (auf ? 3.9 : -3.9);
              balken.spitze = auf ? Math.min(balken.spitze, oben) : Math.max(balken.spitze, unten);
              balken.fahne.remove();
              balken.haelse.push(g.appendChild(s("line", { x1: bx, x2: bx, y1: auf ? unten : oben, y2: 0 }, "hals")));
              balken.striche.push(g.appendChild(s("line", { x1: balken.x, x2: bx, y1: 0, y2: 0 }, "balken")));
              const ende = String(Math.round((balken.spitze + (auf ? -19 : 19)) * 100) / 100);
              balken.haelse.forEach(function (h) { h.setAttribute("y2", ende); });
              balken.striche.forEach(function (h) { h.setAttribute("y1", ende); h.setAttribute("y2", ende); });
              balken.x = bx;
              balken.ende = teil.start + teil.dauer;
            } else {
              const hals = g.appendChild(s("line", { x1: hx, x2: hx, y1: fuss, y2: hy }, "hals"));
              balken = null;
              if (teil.wert <= 0.5) {
                const wehen = function (weg) {
                  return g.appendChild(s("path", { d: "M" + hx.toFixed(1) + " " + (hy + (rauf ? weg : -weg)).toFixed(1) + (rauf ? "q1 5 5 7q2 3 0 6" : "q1 -5 5 -7q2 -3 0 -6") }, "strich"));
                };
                const fahne = wehen(0);
                if (teil.wert < 0.5) wehen(5); // Sechzehntel
                else if (teil.start % 1 === 0) balken = { ende: teil.start + teil.dauer, gruppe: gruppe, rauf: rauf, x: hx, spitze: spitze, haelse: [hals], striche: [], fahne: fahne };
              }
            }
          }
          if (n.wirbel) [0, 3.5].forEach(function (d) { // Wirbel, Schütteln, Reiben: zwei Schrägstriche am Hals
            const wx = xx + (teil.wert < 4 ? (rauf ? 3.9 : -3.9) : 0), wy = (rauf ? oben - 11 : unten + 11) + d;
            g.appendChild(s("line", { x1: wx - 3.5, x2: wx + 3.5, y1: wy + 1.5, y2: wy - 1.5 }, "balken wirbel"));
          });
          if (davor !== null) koepfe.forEach(function (w, i) {
            const u = koepfe.length > 1 ? (i ? -1 : 1) : rauf ? 1 : -1, ay = y(w.stufe) + u * (koepfe.length > 1 ? 3.5 : 5);
            g.appendChild(s("path", { d: "M" + (davor + 3).toFixed(1) + " " + ay.toFixed(1) + "Q" + ((davor + xx) / 2).toFixed(1) + " " + (ay + u * 5).toFixed(1) + " " + (xx - 3).toFixed(1) + " " + ay.toFixed(1) }, "strich"));
          });
          davor = xx;
        });
        svg.appendChild(g);
      });
    });
    return svg;
  }

  function tonname(ton, tonart) { return PG.Harmonie.akkordGrund(((ton % 12) + 12) % 12, tonart).replace("#", "♯").replace(/^([A-H])b$/, "$1♭"); }

  // Wohin ein Tipp in die Notenlinien zeigt: { b, start (in halben Schlägen), ton }
  function stelle(flaeche, x, y, lied) {
    const kasten = flaeche.getBoundingClientRect(), r = rahmen(lied, PG.Harmonie.tonartVon(lied)), d = flaeche.dataset;
    const t = Number(d.von) + (x - kasten.left) / kasten.width * (d.bis - d.von) - 0.05;
    const stufe = Math.round(r.hoch - (y - kasten.top) / kasten.height * (r.hoch - r.tief));
    return {
      b: M.bausteinVon(lied, d.baustein), start: Math.min(d.bis - 0.5, Math.max(d.von, Math.floor(t * 2) / 2)),
      ton: Math.min(M.TON_HOCH, Math.max(M.TON_TIEF, tonAusStufe(stufe, r.tonart)))
    };
  }

  PG.Notenzeile = { sichtbar: sichtbar, rahmen: rahmen, kopf: kopf, zeile: zeile, tonname: tonname, stelle: stelle };
})();
