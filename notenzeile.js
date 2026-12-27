// Die Melodie-Zeile: eine schmale Notenzeile über jeder Partiturzeile, gedacht für die Lehrkraft.
// Jede Note steht genau über dem Schlag, auf dem sie erklingt. Maße in Zehntel cqw.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const NS = "http://www.w3.org/2000/svg";
  const BREITE = 873; // Blatt ohne Klammer und Instrumentenspalte (100 − 1,1 − 11,6 cqw)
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

  // Zerlegt eine Dauer in schreibbare Notenwerte; über den Taktstrich geht es mit einem Bindebogen.
  function werte(start, dauer, vpt) {
    const teile = [], ende = start + dauer;
    for (let t = start; t < ende - 1e-6;) {
      const platz = Math.min(ende, (Math.floor(t / vpt + 1e-6) + 1) * vpt) - t;
      const erlaubt = t % 1 ? [1.5, 1, 0.5] : [4, 3, 2, 1.5, 1, 0.5];
      const d = erlaubt.find(function (x) { return x <= platz + 1e-6; }) || platz;
      teile.push({ start: t, dauer: d });
      t += d;
    }
    return teile;
  }

  function pausen(noten, von, bis, vpt) {
    const liste = [];
    let t = von;
    noten.concat({ start: bis, dauer: 0 }).forEach(function (n) {
      if (n.start > t) werteOhnePunkt(t, Math.min(bis, n.start) - t, vpt).forEach(function (p) { liste.push(p); });
      t = Math.max(t, n.start + n.dauer);
    });
    return liste;
  }
  function werteOhnePunkt(start, dauer, vpt) {
    const teile = [];
    for (let t = start; t < start + dauer - 1e-6;) {
      const rest = start + dauer - t, imTakt = t % vpt;
      const d = !imTakt && rest >= vpt ? vpt : t % 1 ? 0.5 : imTakt % 2 === 0 && rest >= 2 && vpt === 4 ? 2 : rest >= 1 ? 1 : 0.5;
      teile.push({ start: t, dauer: d, ganz: d === vpt });
      t += d;
    }
    return teile;
  }

  // --- Zeichnen ----------------------------------------------------------------------------

  function sichtbar(lied) { return !lied.melodieAus && lied.bausteine.some(function (b) { return b.melodie; }); }

  // Einmal je Partitur: Tonumfang und damit Höhe aller Zeilen
  function rahmen(lied, tonart) {
    const v = vorzeichnung(tonart);
    let hoch = 41.5, tief = 26.5;
    lied.bausteine.concat(lied.auftaktBaustein || []).forEach(function (b) {
      (b.melodie || []).forEach(function (n) {
        const stufe = schreibweise(n.ton, v).stufe;
        hoch = Math.max(hoch, stufe + 2);
        tief = Math.min(tief, stufe - 2);
      });
    });
    return { v: v, tonart: tonart, hoch: hoch, tief: tief, hoehe: (hoch - tief) * HALB };
  }

  function linien(svg, r, breite) {
    for (let i = 0; i < 5; i++) {
      const y = (r.hoch - UNTEN - 2 * i) * HALB;
      svg.appendChild(s("line", { x1: 0, x2: breite, y1: y, y2: y }, "notenlinie"));
    }
  }

  function kopf(r) {
    const breite = 62, svg = s("svg", { viewBox: "0 0 " + breite + " " + r.hoehe, "aria-hidden": "true" }, "notenkopf");
    const y = function (stufe) { return (r.hoch - stufe) * HALB; };
    linien(svg, r, breite);
    svg.appendChild(zeichen(SCHLUESSEL, 12, y(32)));
    svg.appendChild(s("circle", { cx: 12 - 0.55 * LINIE, cy: y(32) + 2.4 * LINIE, r: 2 }, "voll"));
    const n = Math.abs(r.v.anzahl);
    for (let i = 0; i < n; i++) svg.appendChild(zeichen(VORZEICHEN[Math.sign(r.v.anzahl)], 27 + i * 6, y((r.v.anzahl > 0 ? LAGE_KREUZ : LAGE_BE)[i])));
    return svg;
  }

  // stuecke: zusammenhängende Takte eines Abschnitts in dieser Partiturzeile (render.js)
  function zeile(system, stuecke, r, vpt) {
    const schlag = BREITE / system.spalten, svg = s("svg", { viewBox: "0 0 " + BREITE + " " + r.hoehe }, "notenzeile");
    const y = function (stufe) { return (r.hoch - stufe) * HALB; };
    linien(svg, r, schlag * system.schlaege);
    system.takte.forEach(function (t) {
      if (t.spalte) svg.appendChild(s("line", { x1: t.spalte * schlag, x2: t.spalte * schlag, y1: y(38), y2: y(30) }, "notenlinie"));
    });
    svg.appendChild(s("line", { x1: schlag * system.schlaege - 1, x2: schlag * system.schlaege - 1, y1: y(38), y2: y(30) }, "notenlinie"));

    stuecke.forEach(function (st) {
      const b = st.gruppe.baustein, takt = b.istAuftakt ? b.laengeViertel : vpt;
      const x = function (t) { return (st.spalte + t - st.start) * schlag + EINZUG; };
      const flaeche = s("rect", { x: st.spalte * schlag, y: 0, width: (st.ende - st.start) * schlag, height: r.hoehe }, "notenflaeche");
      flaeche.dataset.baustein = b.id;
      flaeche.dataset.von = st.start;
      flaeche.dataset.bis = st.ende;
      svg.appendChild(flaeche);
      const noten = (b.melodie || []).map(function (n, nr) { return Object.assign({ nr: nr }, n); });
      const hier = noten.filter(function (n) { return n.start < st.ende && n.start + n.dauer > st.start; });

      const vor = hier.map(function (n) { const a = Math.max(n.start, st.start); return { start: a, dauer: Math.min(n.start + n.dauer, st.ende) - a }; });
      pausen(vor, st.start, st.ende, takt).forEach(function (p) {
        if (p.dauer >= 2 || p.ganz) {
          const mitte = p.ganz ? x(p.start) - EINZUG + takt * schlag / 2 : x(p.start);
          svg.appendChild(s("rect", { x: mitte - 4, y: p.ganz ? y(36) : y(34) - HALB, width: 8, height: HALB }, "pause voll"));
        } else if (p.dauer >= 1) svg.appendChild(zeichen(PAUSE_VIERTEL, x(p.start), y(34), "strich pause"));
        else {
          svg.appendChild(s("circle", { cx: x(p.start) - 2, cy: y(35), r: 1.5 }, "pause voll"));
          svg.appendChild(s("path", { d: "M" + (x(p.start) - 2) + " " + y(35) + "q3 2 5 -1.5l-3 " + LINIE * 1.8 }, "strich pause"));
        }
      });

      const gesetzt = {}; // Vorzeichen gelten bis zum Taktende
      let taktNr = -1, balken = null;
      hier.forEach(function (n) {
        const w = schreibweise(n.ton, r.v), yy = y(w.stufe), rauf = w.stufe < 34;
        const g = s("g", {}, "note");
        g.dataset.baustein = b.id;
        g.dataset.nr = n.nr;
        g.dataset.von = n.start;
        g.dataset.bis = n.start + n.dauer;
        const titel = s("title", {});
        titel.textContent = tonname(n.ton, r.tonart);
        g.appendChild(titel);
        let davor = n.start < st.start ? x(st.start) - EINZUG - 4 : null;
        werte(n.start, n.dauer, takt).forEach(function (teil) {
          if (teil.start < st.start || teil.start >= st.ende) return;
          const xx = x(teil.start);
          if (Math.floor(teil.start / takt) !== taktNr) {
            taktNr = Math.floor(teil.start / takt);
            Object.keys(gesetzt).forEach(function (k) { delete gesetzt[k]; });
          }
          const gilt = gesetzt[w.stufe] === undefined ? r.v.je[w.stamm] : gesetzt[w.stufe];
          if (gilt !== w.a && davor === null) {
            g.appendChild(zeichen(VORZEICHEN[w.a], xx - 9, yy));
            gesetzt[w.stufe] = w.a;
          }
          for (let h = 28; h >= w.stufe; h -= 2) g.appendChild(s("line", { x1: xx - 7, x2: xx + 7, y1: y(h), y2: y(h) }, "notenlinie hilfslinie"));
          for (let h = 40; h <= w.stufe; h += 2) g.appendChild(s("line", { x1: xx - 7, x2: xx + 7, y1: y(h), y2: y(h) }, "notenlinie hilfslinie"));
          g.appendChild(s("ellipse", { cx: xx, cy: yy, rx: 4.2, ry: 2.9, transform: "rotate(-18 " + xx.toFixed(1) + " " + yy.toFixed(1) + ")" }, teil.dauer >= 2 ? "leer" : "voll"));
          if (teil.dauer === 3 || teil.dauer === 1.5) g.appendChild(s("circle", { cx: xx + 7.5, cy: yy - (w.stufe % 2 ? 0 : HALB), r: 1.3 }, "voll"));
          if (teil.dauer < 4) {
            const hx = xx + (rauf ? 3.9 : -3.9);
            let hy = yy + (rauf ? -20 : 20);
            // Zwei Achtel auf einem Schlag bekommen einen gemeinsamen Balken.
            const zuZweit = balken && balken.start === teil.start - 0.5 && teil.dauer === 0.5 && teil.start % 1;
            if (zuZweit) {
              const oben = balken.rauf, bx = xx + (oben ? 3.9 : -3.9), ende = oben ? Math.min(balken.y, yy) - 19 : Math.max(balken.y, yy) + 19;
              balken.hals.setAttribute("y2", ende);
              balken.fahne.remove();
              g.appendChild(s("line", { x1: bx, x2: bx, y1: yy, y2: ende }, "hals"));
              g.appendChild(s("line", { x1: balken.x, x2: bx, y1: ende, y2: ende }, "balken"));
              balken = null;
            } else {
              const hals = g.appendChild(s("line", { x1: hx, x2: hx, y1: yy, y2: hy }, "hals"));
              balken = null;
              if (teil.dauer === 0.5) {
                const fahne = g.appendChild(s("path", { d: "M" + hx.toFixed(1) + " " + hy.toFixed(1) + (rauf ? "q1 5 5 7q2 3 0 6" : "q1 -5 5 -7q2 -3 0 -6") }, "strich"));
                if (teil.start % 1 === 0) balken = { start: teil.start, rauf: rauf, x: hx, y: yy, hals: hals, fahne: fahne };
              }
            }
          }
          if (davor !== null) {
            const u = rauf ? 1 : -1, ay = yy + u * 5;
            g.appendChild(s("path", { d: "M" + (davor + 3).toFixed(1) + " " + ay.toFixed(1) + "Q" + ((davor + xx) / 2).toFixed(1) + " " + (ay + u * 5).toFixed(1) + " " + (xx - 3).toFixed(1) + " " + ay.toFixed(1) }, "strich"));
          }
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
