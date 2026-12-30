// Mitspiel-Animation: Töne fallen oder laufen auf eine Linie zu, synchron zu
// einer eigenen Musikdatei, einem YouTube-Video oder einem Metronom.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };

  // ==========================================================================
  // 1. Zeit: Umrechnung zwischen Schlägen der Partitur und Sekunden der Musik
  // ==========================================================================

  // Schlag 0 ist der Anfang der Partitur (mit Auftakt). Getippt und eingestellt
  // wird immer die „1“ des ersten vollen Taktes.
  function zeitplan(sync, vpt, auftakt) {
    const proTakt = vpt * 60 / sync.bpm;
    const anker = sync.anker;

    function taktZeit(k) {
      if (!anker) return sync.start + k * proTakt;
      const n = anker.length;
      const i = Math.min(n - 2, Math.max(0, Math.floor(k)));
      if (k >= 0 && k <= n - 1) return anker[i] + (k - i) * (anker[i + 1] - anker[i]);
      return k < 0 ? anker[0] + k * proTakt : anker[n - 1] + (k - n + 1) * proTakt;
    }
    function zeitTakt(t) {
      if (!anker) return (t - sync.start) / proTakt;
      const n = anker.length;
      if (t <= anker[0]) return (t - anker[0]) / proTakt;
      if (t >= anker[n - 1]) return n - 1 + (t - anker[n - 1]) / proTakt;
      const i = anker.findIndex(function (a, k) { return t < anker[k + 1]; });
      return i + (t - anker[i]) / (anker[i + 1] - anker[i]);
    }
    return {
      zeit: function (schlag) { return taktZeit((schlag - auftakt) / vpt); },
      schlag: function (zeit) { return zeitTakt(zeit) * vpt + auftakt; }
    };
  }

  // Macht aus getippten Taktanfängen Tempo und Start. Gleichmäßige Musik wird
  // geglättet; schwankt das Tempo, bleiben die einzelnen Taktanfänge erhalten.
  function tippenAuswerten(zeiten, vpt) {
    if (zeiten.length < 2) return null;
    const abstaende = zeiten.slice(1).map(function (t, i) { return t - zeiten[i]; });
    const mitte = abstaende.slice().sort(function (a, b) { return a - b; })[Math.floor(abstaende.length / 2)];
    const punkte = [{ k: 0, t: zeiten[0] }];
    abstaende.forEach(function (d, i) {
      const schritt = Math.round(d / mitte); // 2 = ein Takt wurde ausgelassen, 0 = doppelt getippt
      if (schritt > 0) punkte.push({ k: punkte[punkte.length - 1].k + schritt, t: zeiten[i + 1] });
    });
    const n = punkte.length;
    const mk = punkte.reduce(function (s, p) { return s + p.k; }, 0) / n;
    const mt = punkte.reduce(function (s, p) { return s + p.t; }, 0) / n;
    const oben = punkte.reduce(function (s, p) { return s + (p.k - mk) * (p.t - mt); }, 0);
    const unten = punkte.reduce(function (s, p) { return s + (p.k - mk) * (p.k - mk); }, 0);
    const proTakt = oben / unten;
    const start = mt - mk * proTakt;
    const abweichung = Math.max.apply(null, punkte.map(function (p) { return Math.abs(p.t - start - p.k * proTakt); }));
    const ergebnis = { bpm: Math.round(vpt * 60 / proTakt * 100) / 100, start: Math.round(start * 1000) / 1000, anker: null };
    if (n >= 6 && abweichung > 0.12) {
      const anker = [];
      punkte.forEach(function (p, i) {
        if (i) {
          const q = punkte[i - 1];
          for (let k = q.k + 1; k < p.k; k++) anker.push(q.t + (p.t - q.t) * (k - q.k) / (p.k - q.k));
        }
        anker.push(p.t);
      });
      // Leichtes Glätten nimmt das Zittern des Tippens heraus.
      ergebnis.anker = anker.map(function (t, i) {
        const wert = i === 0 || i === anker.length - 1 ? t : (anker[i - 1] + 2 * t + anker[i + 1]) / 4;
        return Math.round(wert * 1000) / 1000;
      });
      ergebnis.start = ergebnis.anker[0];
    }
    return ergebnis;
  }

  // ==========================================================================
  // 2. Stück: alles, was gezeichnet wird, auf einer durchgehenden Schlagachse
  // ==========================================================================

  const OHNE_MELODIE = "ohne-melodie";

  function baueStueck(lied, nurStimme) {
    const vpt = M.viertelProTakt(lied.taktart);
    const melodie = PG.Harmonie.melodieVon(lied);
    // nurStimme: "" = alle eingeschalteten, OHNE_MELODIE oder die Kennung einer Stimme
    const stimmen = lied.stimmen.filter(function (s) {
      return nurStimme && nurStimme !== OHNE_MELODIE ? s.id === nurStimme : !s.aus && !(nurStimme && s === melodie);
    });
    const noten = [], silben = [], abschnitte = [], takte = [];
    const melodiezeile = []; // nur zu hören, im Bild kommt sie nicht vor
    const zeileKlingt = !nurStimme && !lied.melodieAus && !lied.melodieStumm;
    const benutzteToene = new Set();
    const tonart = PG.Harmonie.tonartVon(lied);
    // Eine Bahn je Ton bekommen die Boomwhackers, ohne sie die erste Tonstimme. Alle anderen
    // Instrumente haben eine eigene Bahn, ihre Kästchen tragen dort Tonname und Farbe.
    // Auch die Melodie läuft in einer eigenen Bahn, sobald andere Boomwhackers begleiten.
    const mitTonbahnen = stimmen.filter(function (s) { return M.istBoomwhacker(s) && s !== melodie; });
    if (!mitTonbahnen.length && stimmen.includes(melodie) && M.istBoomwhacker(melodie)) mitTonbahnen.push(melodie);
    if (!mitTonbahnen.length) mitTonbahnen.push(stimmen.find(M.hatToene));
    let schlag = 0;

    M.zeitachse(lied).forEach(function (e) {
      const b = e.baustein;
      if (!e.istAuftakt) abschnitte.push({ schlag: schlag, name: M.abschnittName(b, e.textIndex) });
      for (let t = 0; !e.istAuftakt && t < b.laengeViertel; t += vpt) takte.push(schlag + t);
      stimmen.forEach(function (s) {
        const zellen = b.zellen[s.id];
        const bewegt = s.klangart === "bewegung" && M.klingtNach(s);
        const klaenge = M.klingtNach(s)
          ? M.bloecke(zellen).map(function (x) { 
              // Ein Keyboardton endet mit der Taste, alles andere klingt bis zum Stoppzeichen aus.
              const stopp = x.gedaempft || bewegt || s.instrument === "keyboard" || !!(zellen[x.ende] && zellen[x.ende].stopp);
              return { i: x.start, dauer: x.ende - x.start, stopp: stopp };
            })
          : zellen.map(function (z, i) { return { i: i, dauer: 0 }; }).filter(function (x) { return zellen[x.i].anschlag; });
        klaenge.forEach(function (x) {
          const toene = M.toeneVon(zellen[x.i]), wann = schlag + x.i;
          const note = { schlag: wann, dauer: x.dauer, stopp: !!x.stopp, bewegt: bewegt, instrument: s.instrument, melodie: s === melodie };
          if (!toene.length || !mitTonbahnen.includes(s)) {
            noten.push(Object.assign(note, {
              bahn: s.id, toene: toene,
              kacheln: toene.map(function (t) { return { name: PG.Harmonie.tonname(t, tonart), farbe: PG.BOOMWHACKER_FARBEN[t] }; })
            }));
            return;
          }
          toene.forEach(function (t) {
            if (noten.some(function (n) { return n.bahn === t && n.schlag === wann; })) return;
            benutzteToene.add(t);
            noten.push(Object.assign({}, note, { bahn: t, toene: [t], kacheln: [] }));
          });
        });
      });
      if (zeileKlingt) (b.melodie || []).forEach(function (n) {
        melodiezeile.push({ schlag: schlag + n.start, dauer: n.dauer, stopp: true, instrument: "keyboard", melodie: true, toene: [n.ton] });
      });
      const text = b.texte[e.textIndex];
      if (text) {
        text.silben.slice().sort(function (x, y) { return x.position - y.position; }).forEach(function (s, i) {
          silben.push({ schlag: schlag + s.position, text: s.text, neueZeile: i === 0 || !!s.neueZeile });
        });
      }
      schlag += b.laengeViertel;
    });

    const bahnen = PG.NOTENREIHE.filter(function (t) { return benutzteToene.has(t); }).map(function (t) {
      return { id: t, name: PG.Harmonie.tonname(t, tonart), farbe: PG.BOOMWHACKER_FARBEN[t] };
    });
    stimmen.forEach(function (s) {
      if (!noten.some(function (n) { return n.bahn === s.id; }) && M.hatToene(s)) return;
      const bild = new Image();
      bild.src = "assets/instrumente/" + PG.instrumentById(s.instrument).symbol;
      bahnen.push({ id: s.id, name: s.name, farbe: "#f1f5f9", bild: bild, klangart: s.klangart });
    });
    noten.sort(function (a, b) { return a.schlag - b.schlag; });

    const zeilen = [];
    silben.forEach(function (s) {
      if (s.neueZeile || !zeilen.length) zeilen.push([]);
      zeilen[zeilen.length - 1].push(s);
    });
    return {
      titel: lied.titel, vpt: vpt, laenge: schlag, auftakt: lied.auftaktBaustein ? lied.auftaktBaustein.laengeViertel : 0,
      noten: noten, melodiezeile: melodiezeile, silben: silben, zeilen: zeilen, abschnitte: abschnitte, takte: takte, bahnen: bahnen
    };
  }

  // ==========================================================================
  // 3. Zeichnen (hängt nur vom Schlag ab, daher auch für den Videoexport nutzbar)
  // ==========================================================================

  const GRUND = "#141b2b", LINIE = "#ffffff", LEISE = "#93a1b8";
  const SCHRIFT = "system-ui, 'Segoe UI', sans-serif";

  function rund(c, x, y, b, h, r) {
    c.beginPath();
    c.roundRect(x, y, b, h, Math.max(0, Math.min(r, b / 2, h / 2)));
  }

  function schreibe(c, text, x, y, groesse, farbe, ausrichtung, fett) {
    c.font = (fett ? "700 " : "500 ") + groesse + "px " + SCHRIFT;
    c.textAlign = ausrichtung || "center";
    c.textBaseline = "middle";
    c.fillStyle = farbe;
    c.fillText(text, x, y);
  }

  // Ein Ton: farbige Kapsel mit Namen, bei Instrumenten heller Kreis mit Symbol.
  function zeichneTon(c, bahn, x, y, b, h, kacheln) {
    if (kacheln && kacheln.length) { zeichneKacheln(c, kacheln, x, y, b, h); return; }
    rund(c, x - b / 2, y - h / 2, b, h, Math.min(b, h) * 0.32);
    c.fillStyle = bahn.farbe;
    c.fill();
    c.lineWidth = Math.max(2, Math.min(b, h) * 0.05);
    c.strokeStyle = "rgba(255,255,255,.85)";
    c.stroke();
    const kante = Math.min(b, h);
    if (bahn.bild) {
      if (bahn.bild.complete && bahn.bild.naturalWidth) c.drawImage(bahn.bild, x - kante * 0.4, y - kante * 0.4, kante * 0.8, kante * 0.8);
    } else {
      schreibe(c, bahn.name, x, y + kante * 0.03, kante * 0.56, PG.Render.schriftfarbe(bahn.farbe), "center", true);
    }
  }

  // Ton eines Stabspiels oder Keyboards in dessen eigener Bahn; Akkorde teilen sich die Kapsel.
  function zeichneKacheln(c, kacheln, x, y, b, h) {
    const n = kacheln.length, quer = b > h * 1.3; // sonst übereinander, tiefster Ton unten
    c.save();
    rund(c, x - b / 2, y - h / 2, b, h, Math.min(b, h) * 0.32);
    c.clip();
    kacheln.forEach(function (k, i) {
      const kb = quer ? b / n : b, kh = quer ? h : h / n;
      const kx = quer ? x - b / 2 + i * kb : x - b / 2, ky = quer ? y - h / 2 : y + h / 2 - (i + 1) * kh;
      c.fillStyle = k.farbe;
      c.fillRect(kx, ky, kb, kh);
      schreibe(c, k.name, kx + kb / 2, ky + kh / 2 + kh * 0.03, Math.min(kb * 0.7, kh * (quer ? 0.56 : 0.8), Math.min(b, h) * 0.56), PG.Render.schriftfarbe(k.farbe), "center", true);
    });
    c.restore();
    rund(c, x - b / 2, y - h / 2, b, h, Math.min(b, h) * 0.32);
    c.lineWidth = Math.max(2, Math.min(b, h) * 0.05);
    c.strokeStyle = "rgba(255,255,255,.85)";
    c.stroke();
  }

  function zeichneTreffer(c, bahn, x, y, b, h, alter, kacheln) {
    const wachsen = 1 + alter * 0.9;
    c.globalAlpha = 1 - alter;
    zeichneTon(c, bahn, x, y, b * (1 + alter * 0.25), h * (1 + alter * 0.25), kacheln);
    rund(c, x - b * wachsen / 2, y - h * wachsen / 2, b * wachsen, h * wachsen, h * 0.35);
    c.lineWidth = 5;
    c.strokeStyle = kacheln && kacheln.length ? kacheln[0].farbe : bahn.farbe;
    c.stroke();
    c.globalAlpha = 1;
  }

  const TREFFER_DAUER = 0.45; // in Schlägen

  function zeichneFallend(c, W, H, s, schlag, vorlauf) {
    const linie = H * 0.7;
    const oben = H * 0.1;
    const proSchlag = (linie - oben) / vorlauf;
    const breite = Math.min(W * 0.94 / s.bahnen.length, W * 0.13);
    const links = (W - breite * s.bahnen.length) / 2;
    const tonB = breite * 0.72;
    const tonH = Math.min(tonB, H * 0.105, proSchlag * 0.86);

    c.save();
    c.beginPath();
    c.rect(0, oben, W, H - oben);
    c.clip();
    s.bahnen.forEach(function (bahn, i) {
      c.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(255,255,255,.075)";
      c.fillRect(links + i * breite, oben, breite, linie - oben + tonH);
    });
    s.takte.forEach(function (t) {
      const y = linie - (t - schlag) * proSchlag;
      if (y < oben || y > linie) return;
      c.fillStyle = "rgba(255,255,255,.28)";
      c.fillRect(links, y - 1, breite * s.bahnen.length, 2);
    });

    c.fillStyle = LINIE;
    c.fillRect(links - 12, linie - 3, breite * s.bahnen.length + 24, 6);

    const treffer = [];
    s.noten.forEach(function (n) {
      const bis = n.schlag - schlag;
      if (bis > vorlauf + 1 || bis + Math.max(n.dauer, TREFFER_DAUER) < 0) return;
      const i = s.bahnen.findIndex(function (b) { return b.id === n.bahn; });
      const x = links + (i + 0.5) * breite;
      const y = linie - Math.max(0, bis) * proSchlag;
      if (n.dauer > 1) {
        const ende = linie - (bis + n.dauer) * proSchlag + tonH * 0.6;
        c.globalAlpha = 0.5;
        c.fillStyle = (n.kacheln[0] || s.bahnen[i]).farbe;
        rund(c, x - tonB * 0.16, ende, tonB * 0.32, Math.max(0, y - ende), tonB * 0.16);
        c.fill();
        c.globalAlpha = 1;
      }
      if (bis > 0 || bis + n.dauer > TREFFER_DAUER) zeichneTon(c, s.bahnen[i], x, y, tonB, tonH, n.kacheln);
      if (bis <= 0 && -bis < TREFFER_DAUER) treffer.push([i, x, -bis / TREFFER_DAUER, n.kacheln]);
    });
    treffer.forEach(function (t) { zeichneTreffer(c, s.bahnen[t[0]], t[1], linie, tonB, tonH, t[2], t[3]); });
    c.restore();

    s.bahnen.forEach(function (bahn, i) {
      const x = links + (i + 0.5) * breite, y = linie + tonH * 0.5 + H * 0.05;
      const h = H * 0.055;
      if (bahn.bild) {
        const name = bahn.name.length > 13 ? bahn.name.slice(0, 12) + "…" : bahn.name;
        const groesse = Math.min(H * 0.026, breite * 0.15);
        c.font = "500 " + groesse + "px " + SCHRIFT;
        schreibe(c, name, x, y, groesse * Math.min(1, breite * 0.92 / c.measureText(name).width), "#fff");
      }
      else {
        rund(c, x - tonB * 0.4, y - h / 2, tonB * 0.8, h, h * 0.3);
        c.fillStyle = bahn.farbe;
        c.fill();
        schreibe(c, bahn.name, x, y + 1, h * 0.68, PG.Render.schriftfarbe(bahn.farbe), "center", true);
      }
    });
    zeichneKaraoke(c, W, H, s, schlag);
  }

  function zeichneKaraoke(c, W, H, s, schlag) {
    let i = -1;
    s.zeilen.forEach(function (z, k) { if (z[0].schlag <= schlag + 1.5) i = k; });
    [s.zeilen[Math.max(0, i)], s.zeilen[Math.max(0, i) + 1]].forEach(function (zeile, reihe) {
      if (!zeile || (i < 0 && zeile[0].schlag - schlag > 4 * s.vpt)) return;
      let groesse = H * (reihe ? 0.032 : 0.05);
      const teile = zeile.map(function (x) { return x.text.endsWith("-") ? x.text.slice(0, -1) : x.text + " "; });
      c.font = (reihe ? "500 " : "700 ") + groesse + "px " + SCHRIFT;
      const gesamt = c.measureText(teile.join("")).width;
      if (gesamt > W * 0.92) groesse *= W * 0.92 / gesamt;
      c.font = (reihe ? "500 " : "700 ") + groesse + "px " + SCHRIFT;
      let x = (W - c.measureText(teile.join("").trimEnd()).width) / 2;
      const y = H * (reihe ? 0.955 : 0.89);
      teile.forEach(function (teil, k) {
        const farbe = reihe ? LEISE : zeile[k].schlag <= schlag ? "#ffd84d" : "#fff";
        schreibe(c, teil, x, y, groesse, farbe, "left", !reihe);
        x += c.measureText(teil).width;
      });
    });
  }

  function zeichneLaufend(c, W, H, s, schlag, vorlauf) {
    const linie = W * 0.2;
    const proSchlag = (W - linie) / vorlauf;
    const oben = H * 0.13;
    const hatText = s.silben.length > 0;
    const hoehe = Math.min((H * (hatText ? 0.83 : 0.92) - oben) / s.bahnen.length, H * 0.19);
    const unten = oben + hoehe * s.bahnen.length;
    const ton = Math.min(hoehe * 0.8, proSchlag * 0.86);
    // Hohe Töne stehen oben, wie in Noten; Instrumente darunter.
    const toene = s.bahnen.filter(function (b) { return !b.bild; }).reverse();
    const bahnen = toene.concat(s.bahnen.filter(function (b) { return b.bild; }));
    const zeileVon = function (id) { return bahnen.findIndex(function (b) { return b.id === id; }); };

    bahnen.forEach(function (bahn, i) {
      c.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(255,255,255,.075)";
      c.fillRect(0, oben + i * hoehe, W, hoehe);
    });
    s.takte.forEach(function (t) {
      const x = linie + (t - schlag) * proSchlag;
      if (x < linie || x > W) return;
      c.fillStyle = "rgba(255,255,255,.28)";
      c.fillRect(x - 1, oben, 2, unten - oben);
    });

    s.noten.forEach(function (n) {
      const bis = n.schlag - schlag;
      if (bis > vorlauf + 1 || bis + Math.max(n.dauer, TREFFER_DAUER) < 0) return;
      const i = zeileVon(n.bahn);
      const x = linie + Math.max(0, bis) * proSchlag, y = oben + (i + 0.5) * hoehe;
      if (n.dauer > 1) {
        const ende = linie + (bis + n.dauer) * proSchlag - ton * 0.6;
        c.globalAlpha = 0.5;
        c.fillStyle = (n.kacheln[0] || bahnen[i]).farbe;
        rund(c, x, y - ton * 0.15, Math.max(0, ende - x), ton * 0.3, ton * 0.15);
        c.fill();
        c.globalAlpha = 1;
      }
      if (bis > 0 || bis + n.dauer > TREFFER_DAUER) zeichneTon(c, bahnen[i], x, y, ton, ton, n.kacheln);
      if (bis <= 0 && -bis < TREFFER_DAUER) zeichneTreffer(c, bahnen[i], x, y, ton, ton, -bis / TREFFER_DAUER, n.kacheln);
    });

    c.fillStyle = LINIE;
    c.fillRect(linie - 3, oben - 12, 6, unten - oben + 24);
    bahnen.forEach(function (bahn, i) {
      const y = oben + (i + 0.5) * hoehe, h = Math.min(hoehe * 0.6, H * 0.08), x = W * 0.02;
      if (bahn.bild) {
        c.fillStyle = bahn.farbe;
        rund(c, x, y - h / 2, h, h, h * 0.25);
        c.fill();
        if (bahn.bild.complete && bahn.bild.naturalWidth) c.drawImage(bahn.bild, x + h * 0.1, y - h * 0.4, h * 0.8, h * 0.8);
        schreibe(c, bahn.name.length > 13 ? bahn.name.slice(0, 12) + "…" : bahn.name, x + h * 1.15, y, H * 0.022, "#fff", "left");
      } else {
        rund(c, x, y - h / 2, W * 0.07, h, h * 0.25);
        c.fillStyle = bahn.farbe;
        c.fill();
        schreibe(c, bahn.name, x + W * 0.035, y + 1, h * 0.62, PG.Render.schriftfarbe(bahn.farbe), "center", true);
      }
    });

    const textGroesse = Math.min(H * 0.052, proSchlag * 0.3);
    s.silben.forEach(function (x) {
      const bis = x.schlag - schlag;
      if (bis > vorlauf || bis < -vorlauf * 0.25) return;
      const jetzt = bis <= 0.05;
      c.globalAlpha = bis < 0 ? Math.max(0, 1 + bis / (vorlauf * 0.22)) : 1;
      schreibe(c, x.text, linie + bis * proSchlag, unten + H * 0.055, textGroesse, jetzt ? "#ffd84d" : "#fff", "left", true);
      c.globalAlpha = 1;
    });
  }

  function zeichne(c, W, H, s, schlag, opt) {
    c.fillStyle = GRUND;
    c.fillRect(0, 0, W, H);
    if (s.bahnen.length) (opt.stil === "laufend" ? zeichneLaufend : zeichneFallend)(c, W, H, s, schlag, opt.vorlauf * s.vpt);

    let i = -1;
    s.abschnitte.forEach(function (a, k) { if (a.schlag <= schlag + 0.01) i = k; });
    const jetzt = s.abschnitte[i], gleich = s.abschnitte[i + 1];
    schreibe(c, jetzt ? jetzt.name : s.titel || "", W * 0.02, H * 0.05, H * 0.04, "#fff", "left", true);
    if (gleich && gleich.schlag - schlag <= 2 * s.vpt) {
      schreibe(c, "gleich: " + gleich.name, W * 0.98 - (opt.rand || 0), H * 0.05, H * 0.034, "#ffd84d", "right", true);
    }
    // Einzähler im letzten Takt vor dem Start
    if (schlag < 0 && schlag >= -s.vpt) {
      const offen = schlag + s.vpt;
      c.globalAlpha = 1 - (offen % 1) * 0.6;
      schreibe(c, String(Math.floor(offen) + 1), W / 2, H * 0.38, H * 0.36, "#ffd84d", "center", true);
      c.globalAlpha = 1;
    }
  }

  // ==========================================================================
  // 4. Musikquellen mit gemeinsamer Schnittstelle
  // ==========================================================================

  let klang = null; // siehe klang.js
  function klangwerk() {
    klang = PG.Klang.werk();
    return klang;
  }

  function metronomQuelle() {
    let basis = 0, seit = null, faktor = 1;
    const zeit = function () { return seit === null ? basis : basis + (performance.now() - seit) / 1000 * faktor; };
    return {
      zeit: zeit,
      laeuft: function () { return seit !== null; },
      spielen: function () { seit = performance.now(); },
      anhalten: function () { basis = zeit(); seit = null; },
      setzen: function (t) { basis = t; if (seit !== null) seit = performance.now(); },
      tempo: function (f) { basis = zeit(); if (seit !== null) seit = performance.now(); faktor = f; },
      lautstaerke: function () {},
      fruehestens: -Infinity,
      ende: function () {}
    };
  }

  let musikdatei = null; // zuletzt gewählte Datei; bleibt bis zum Neuladen der Seite bekannt

  function dateiQuelle(datei) {
    const audio = new Audio(URL.createObjectURL(datei));
    const k = klangwerk();
    k.ctx.createMediaElementSource(audio).connect(k.summe);
    return {
      zeit: function () { return audio.currentTime; },
      laeuft: function () { return !audio.paused && !audio.ended; },
      spielen: function () { return audio.play(); },
      anhalten: function () { audio.pause(); },
      setzen: function (t) { audio.currentTime = Math.max(0, t); },
      tempo: function (f) { audio.playbackRate = f; },
      lautstaerke: function (v) { audio.volume = v; },
      fruehestens: 0,
      bereit: new Promise(function (ja, nein) {
        audio.addEventListener("canplay", ja, { once: true });
        audio.addEventListener("error", function () { nein(new Error("Diese Musikdatei kann der Browser nicht abspielen.")); }, { once: true });
      }),
      ende: function () { audio.pause(); URL.revokeObjectURL(audio.src); }
    };
  }

  let youtubeSkript = null;
  function youtubeLaden() {
    if (!youtubeSkript) {
      youtubeSkript = new Promise(function (ja, nein) {
        window.onYouTubeIframeAPIReady = ja;
        const s = el("script");
        s.src = "https://www.youtube.com/iframe_api";
        s.onerror = function () { youtubeSkript = null; nein(new Error("YouTube ist gerade nicht erreichbar.")); };
        document.head.appendChild(s);
      });
    }
    return youtubeSkript;
  }

  function youtubeId(text) {
    const m = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/.exec(text) || /^([\w-]{11})$/.exec(text.trim());
    return m ? m[1] : null;
  }

  // platz: Kasten für das sichtbare Video; melden(text) zeigt Fehler an, die erst beim Abspielen auftreten
  function youtubeQuelle(id, platz, melden) {
    const halter = el("div");
    platz.replaceChildren(halter);
    let player = null;
    let wunsch = null; // Ein frisch geladenes Video würde beim Springen loslaufen, darum erst mit „Start“
    const bereit = youtubeLaden().then(function () {
      return new Promise(function (ja, nein) {
        player = new window.YT.Player(halter, {
          host: "https://www.youtube-nocookie.com",
          videoId: id, width: "100%", height: "100%",
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: ja,
            onError: function (e) {
              const gesperrt = [101, 150, 153].includes(e.data);
              const fehler = new Error(gesperrt ? "Dieses Video darf nicht in andere Seiten eingebettet werden. Probiere eine andere Fassung des Liedes." : "Das Video wurde nicht gefunden.");
              nein(fehler);
              melden(fehler.message);
            }
          }
        });
      });
    });
    return {
      zeit: function () { return wunsch !== null ? wunsch : player.getCurrentTime() || 0; },
      laeuft: function () { return player.getPlayerState() === 1; },
      spielen: function () {
        if (wunsch !== null) player.seekTo(wunsch, true);
        wunsch = null;
        player.playVideo();
      },
      anhalten: function () { player.pauseVideo(); },
      setzen: function (t) {
        if ([-1, 5].includes(player.getPlayerState())) wunsch = Math.max(0, t);
        else player.seekTo(Math.max(0, t), true);
      },
      tempo: function (f) { player.setPlaybackRate(f); },
      lautstaerke: function (v) { player.setVolume(v * 100); },
      fruehestens: 0,
      bereit: bereit,
      ende: function () { if (player && player.destroy) player.destroy(); platz.replaceChildren(); }
    };
  }

  // Musikspieler melden ihre Zeit in groben Schritten. Diese Uhr läuft dazwischen
  // gleichmäßig weiter und zieht sanft nach, sonst ruckelt die Bewegung.
  function glatteUhr() {
    let wert = 0, zuletzt = 0, roh = null;
    return function (quelle, faktor) {
      const jetzt = performance.now();
      const gemeldet = quelle.zeit();
      if (!quelle.laeuft()) {
        wert = roh = gemeldet;
      } else {
        wert += (jetzt - zuletzt) / 1000 * faktor;
        if (gemeldet !== roh) {
          const fehler = gemeldet - wert;
          wert += Math.abs(fehler) > 0.3 ? fehler : fehler * 0.08;
          roh = gemeldet;
        }
      }
      zuletzt = jetzt;
      return wert;
    };
  }

  // ==========================================================================
  // 5. Kontrollklänge
  // ==========================================================================

  // Mitte: beide voll. Nach rechts wird das Original leiser und die Töne werden lauter, nach links umgekehrt.
  function mischen() {
    const x = anim.quelle === "metronom" ? 0.5 : $("anim-mischung").value / 100;
    if (klang) klang.toene.gain.value = 2 * x;
    if (quelle) quelle.lautstaerke(Math.min(1, 2 * (1 - x)));
  }

  function klangwahlAnpassen() {
    const wahl = $("anim-klang"), melodie = PG.Harmonie.melodieVon(lied);
    const an = lied.stimmen.filter(function (s) { return !s.aus && M.hatToene(s); });
    const zeile = baueStueck(lied, "").melodiezeile.length > 0;
    Array.from(wahl.options).forEach(function (o) {
      o.disabled = o.value === "melodie" ? !zeile && !an.includes(melodie) : o.value === "begleitung" ? !zeile && (!an.includes(melodie) || an.length < 2) : false;
    });
    if (wahl.selectedOptions[0].disabled) wahl.value = "toene";
  }

  function klick(wann, betont) { PG.Klang.klick(klang, wann, betont); }

  // ==========================================================================
  // 6. Bühne und Bedienung
  // ==========================================================================

  const dialog = $("animation");
  const buehne = $("buehne");
  const leinwand = $("buehne-bild");
  const stift = leinwand.getContext("2d");
  let lied = null, anim = null, stueck = null, plan = null, quelle = null, uhr = null;
  let faktor = 1, bild = 0, geplantBis = 0, tippen = null, aufnahme = null, ruheUhr = 0;

  function status(text) { $("anim-status").textContent = text; }

  function planen() {
    const ohneMusik = anim.quelle === "metronom";
    const sync = ohneMusik ? { bpm: anim.bpm, start: stueck.auftakt * 60 / anim.bpm, anker: null } : anim;
    plan = zeitplan(sync, stueck.vpt, stueck.auftakt);
  }

  function stueckBauen() {
    stueck = baueStueck(lied, $("anim-stimme").value);
    gezeichnet = "";
    planen();
    const sprung = $("anim-sprung");
    sprung.replaceChildren(new Option("zu einem Abschnitt …", ""), new Option("Von vorn", 0));
    stueck.abschnitte.forEach(function (a, i) { sprung.add(new Option((i + 1) + ". " + a.name, a.schlag)); });
    $("anim-position").max = stueck.laenge;
  }

  function merken() {
    planen();
    PG.App.fertig();
    anzeigen();
  }

  function anzeigen() {
    $("anim-bpm-name").textContent = lied.taktart === "6/8" ? "Achtel pro Minute" : "Schläge pro Minute";
    $("anim-bpm").value = String(anim.bpm).replace(".", ",");
    $("anim-start").value = String(anim.start).replace(".", ",");
    $("anim-quelle").value = anim.quelle;
    $("anim-datei-feld").hidden = anim.quelle !== "datei";
    $("anim-youtube-feld").hidden = anim.quelle !== "youtube";
    $("anim-sync").hidden = anim.quelle === "metronom";
    $("anim-automatik").hidden = anim.quelle !== "datei" || !quelle;
    $("anim-start-feld").hidden = $("anim-mischung-feld").hidden = anim.quelle === "metronom";
    buehne.classList.toggle("mit-video", anim.quelle === "youtube");
    $("anim-aufnahme").disabled = anim.quelle === "youtube" || !quelle;
    $("anim-aufnahme").title = anim.quelle === "youtube" ? "YouTube-Videos dürfen nicht mitgeschnitten werden." : "Animation als Videodatei speichern";
    $("anim-spielen").disabled = $("anim-tippen").disabled = !quelle;
    $("anim-dateiname").textContent = anim.dateiname ? "Zuletzt: " + anim.dateiname : "";
    $("anim-anker").textContent = anim.anker ? anim.anker.length + " Taktanfänge einzeln gemerkt (nicht ganz gleichmäßig)" : "";
  }

  function quelleSetzen(neu) {
    if (quelle) quelle.ende();
    quelle = null;
    anzeigen();
    if (!neu) return Promise.resolve();
    return (neu.bereit || Promise.resolve()).then(function () {
      if (!dialog.open) { neu.ende(); return; }
      quelle = neu;
      uhr = glatteUhr();
      quelle.tempo(faktor);
      zumSchlag(-stueck.vpt);
      anzeigen();
    }).catch(function (fehler) {
      neu.ende();
      status(fehler.message);
    });
  }

  // In dieser Sitzung selbst eingegebenes Video: Es wird beim Mitspielen gleich geladen.
  // Aus gespeicherten Partituren geht erst nach „Laden“ etwas an YouTube.
  let videoFrei = "", ladeUhr = 0;
  let neuGehoert = false; // direkt nach dem Mithören einmal zeigen, wie sich der Start einstellen lässt

  // Trägt Video oder Datei beim Lied ein. Ergebnis: Sind Tempo und Start dafür schon bekannt?
  function videoEintragen(a, id) {
    const bekannt = a.youtube === id || a.mitgehoert; // nach dem Mithören ist es wohl dasselbe Lied, sonst merkt es das Tippen
    if (!bekannt) tempoVergessen(a);
    a.quelle = "youtube";
    a.youtube = videoFrei = id;
    return bekannt;
  }
  function dateiEintragen(a, datei) {
    const bekannt = a.dateiname === datei.name;
    if (!bekannt) tempoVergessen(a); // eine andere Aufnahme hat ein anderes Tempo
    a.quelle = "datei";
    a.dateiname = datei.name;
    musikdatei = datei;
    return bekannt;
  }

  function videoLaden(id) {
    const bekannt = videoEintragen(anim, id);
    merken();
    status("Video wird geladen …");
    clearTimeout(ladeUhr);
    ladeUhr = setTimeout(function () { // z. B. wenn das Schulnetz YouTube sperrt
      if (!dialog.open || quelle || anim.quelle !== "youtube") return;
      status("YouTube antwortet nicht. Prüfe das Internet und klick noch einmal auf „Laden“.");
      einstellungen(true);
    }, 12000);
    return quelleSetzen(youtubeQuelle(id, $("buehne-video"), status)).then(function () {
      if (!quelle) return;
      clearTimeout(ladeUhr);
      status(!bekannt ? "Video geladen. Jetzt „Im Takt tippen“."
        : anim.mitgehoert ? "Video geladen, das Tempo ist bekannt. Drück Start. Passen die Töne nicht zum Lied, klick auf „Im Takt tippen“: 4 Takte reichen."
        : "Video geladen, Tempo und Start sind noch bekannt.");
    });
  }

  function quelleWaehlen(art) {
    anim.quelle = art;
    merken();
    if (art === "metronom") {
      status("Ohne Musik: Die Animation läuft im eingestellten Tempo.");
      return quelleSetzen(metronomQuelle());
    }
    if (art === "datei" && musikdatei && musikdatei.name === anim.dateiname) return dateiLaden(musikdatei);
    status(art === "datei" ? "Wähle eine Musikdatei von deinem Computer. Sie wird nicht hochgeladen."
      : anim.mitgehoert && !anim.youtube ? "Füge den Link zu dem Video ein, das du mitgehört hast. Das Tempo ist schon bekannt." : anim.youtube ? "Das Video ist eingetragen. Klick auf „Laden“." : "Füge einen YouTube-Link ein.");
    if (art === "youtube") $("anim-youtube").value = anim.youtube ? "https://youtu.be/" + anim.youtube : "";
    if (art === "youtube" && anim.youtube && anim.youtube === videoFrei) return videoLaden(anim.youtube);
    return quelleSetzen(null);
  }

  function dateiLaden(datei) {
    const bekannt = dateiEintragen(anim, datei);
    merken();
    return quelleSetzen(dateiQuelle(datei)).then(function () {
      if (quelle) status(bekannt ? "Musik geladen, Tempo und Start sind bekannt. Drück Start." : "Musik geladen. Jetzt „Automatisch anpassen“ oder selbst im Takt tippen.");
    });
  }

  // Tonklassen je Schlag ab dem ersten vollen Takt, zum Vergleich mit der Aufnahme.
  function sollToene(lied, stueck) {
    const soll = [];
    for (let i = stueck.auftakt; i < stueck.laenge; i++) soll.push([]);
    stueck.noten.forEach(function (n) {
      if (n.schlag < stueck.auftakt) return;
      n.toene.forEach(function (t) { soll[n.schlag - stueck.auftakt].push(PG.NOTENREIHE.indexOf(t) % 12); });
    });
    return soll;
  }

  // Sucht Tempo und Beginn der Partitur in einer Musikdatei
  async function anpassen(lied, datei, melden) {
    const m = await PG.Analyse.merkmale(await PG.Analyse.dekodieren(datei), melden), s = baueStueck(lied, "");
    const lage = PG.Analyse.anlegen(m, sollToene(lied, s), s.vpt);
    if (!lage) throw new Error("Hier ist kein Takt zu erkennen. Bitte im Takt tippen.");
    return PG.Analyse.synchron(lage.zeiten.slice(0, Math.max(2, Math.ceil((s.laenge - s.auftakt) / s.vpt) + 1)), s.vpt);
  }

  async function automatisch() {
    const knopf = $("anim-automatik"), fuer = quelle;
    spielen(false);
    knopf.disabled = true;
    status("Ich höre mir die Musik an …");
    try {
      const sync = await anpassen(lied, musikdatei, function (p) {
        if (quelle === fuer) status("Ich höre mir die Musik an … " + Math.round(p * 100) + " %");
      });
      if (quelle !== fuer) return;
      Object.assign(anim, sync);
      merken();
      zumSchlag(-stueck.vpt);
      status("Angepasst: " + M.schlaegeText(lied.taktart, Math.round(anim.bpm)) + " pro Minute, die Partitur beginnt bei Sekunde " +
        anim.start.toFixed(1).replace(".", ",") + ". Bitte kurz anhören; stimmt es nicht, tippe selbst mit.");
    } catch (fehler) {
      if (quelle === fuer) status(fehler.message);
    } finally {
      knopf.disabled = false;
    }
  }

  function schlagJetzt() { return quelle ? plan.schlag(uhr(quelle, faktor)) : -stueck.vpt; }

  function zumSchlag(schlag) {
    quelle.setzen(Math.max(quelle.fruehestens, plan.zeit(schlag)));
    geplantBis = -Infinity;
    uhr = glatteUhr();
  }

  function spielen(an) {
    if (!quelle) return;
    klangwerk();
    if (an) {
      if (schlagJetzt() >= stueck.laenge) zumSchlag(-stueck.vpt);
      einstellungen(!!tippen);
      mischen();
      quelle.spielen();
    } else quelle.anhalten();
    geplantBis = -Infinity;
    leisteZeigen();
  }

  function klaengePlanen(zeit) {
    const art = $("anim-klang").value;
    if (tippen) return;
    const bis = zeit + 0.15 * faktor;
    const von = Math.max(geplantBis, zeit);
    const wann = function (t) { return klang.ctx.currentTime + (t - zeit) / faktor; };
    for (let s = Math.ceil(plan.schlag(von) - 1e-6); s < Math.min(stueck.laenge, plan.schlag(bis)); s++) {
      const t = plan.zeit(s);
      if ((art === "klick" || art === "alles") && s >= -stueck.vpt && t >= von && t < bis) klick(wann(t), (((s - stueck.auftakt) % stueck.vpt) + stueck.vpt) % stueck.vpt === 0);
    }
    if (["melodie", "begleitung", "toene", "alles"].includes(art)) {
      stueck.noten.concat(stueck.melodiezeile).forEach(function (n) {
        if ((art === "melodie" && !n.melodie) || (art === "begleitung" && n.melodie)) return;
        const t = plan.zeit(n.schlag);
        if (t >= von && t < bis) PG.Klang.spielen(klang, n, wann(t), (plan.zeit(n.schlag + 1) - t) / faktor);
      });
    }
    geplantBis = bis;
  }

  let gezeichnet = ""; // was zuletzt auf der Bühne stand; in der Pause wird nur bei Änderungen neu gezeichnet
  function schleife() {
    bild = requestAnimationFrame(schleife);
    const schlag = schlagJetzt();
    const laeuft = !!quelle && quelle.laeuft();
    if (!aufnahme) {
      const dichte = Math.min(2, window.devicePixelRatio || 1);
      const b = Math.round(leinwand.clientWidth * dichte), h = Math.round(leinwand.clientHeight * dichte);
      if (leinwand.width !== b || leinwand.height !== h) { leinwand.width = b; leinwand.height = h; }
    }
    const opt = {
      stil: $("anim-stil").value, vorlauf: Number($("anim-vorlauf").value),
      rand: aufnahme || anim.quelle === "youtube" ? 0 : 60 * leinwand.width / leinwand.clientWidth // rechts oben sitzt das Schließkreuz
    };
    const bilder = stueck.bahnen.filter(function (b) { return b.bild && b.bild.complete; }).length;
    const jetzt = [schlag, leinwand.width, leinwand.height, opt.stil, opt.vorlauf, opt.rand, bilder].join();
    if (laeuft || aufnahme || jetzt !== gezeichnet) {
      zeichne(stift, leinwand.width, leinwand.height, stueck, schlag, opt);
      gezeichnet = jetzt;
      if (document.activeElement !== $("anim-position")) $("anim-position").value = Math.max(0, schlag);
    }
    if (laeuft && klang) klaengePlanen(plan.zeit(schlag));
    const knopf = laeuft ? "❚❚ Pause" : "▶ Start";
    if ($("anim-spielen").textContent !== knopf) $("anim-spielen").textContent = knopf;
    if (laeuft && schlag > stueck.laenge + 2 && !tippen) {
      quelle.anhalten();
      if (aufnahme) aufnahme.stop();
      leisteZeigen();
    }
  }

  function leisteZeigen() {
    buehne.classList.remove("ruht");
    clearTimeout(ruheUhr);
    ruheUhr = setTimeout(function () {
      if (quelle && quelle.laeuft() && $("anim-musik").hidden) buehne.classList.add("ruht");
    }, 2500);
  }

  // --- Im Takt tippen ---------------------------------------------------------------

  function tippenStarten() {
    tippen = [];
    $("anim-tippfeld").hidden = false;
    $("anim-tippen").textContent = "Fertig getippt";
    status(tippHinweis(anim));
    quelle.setzen(quelle.fruehestens);
    uhr = glatteUhr();
    spielen(true);
  }

  function tippenBeenden() {
    const passt = tippenUebernehmen(anim, tippen, stueck, lied.taktart);
    tippen = null;
    $("anim-tippfeld").hidden = true;
    $("anim-tippen").textContent = "Im Takt tippen";
    quelle.anhalten();
    if (passt) {
      merken();
      zumSchlag(-stueck.vpt);
    }
    $("anim-taktweise").hidden = !passt;
    status(passt ? passt + " Drück Start; bei Bedarf feiner oder taktweise verschieben." : ZU_WENIG);
  }

  // Trägt das Getippte in die Angaben zur Musik ein. Liefert die Meldung oder null, wenn es zu wenige Tipper waren.
  const ZU_WENIG = "Das waren zu wenige Tipper. Bitte mindestens zwei Taktanfänge.";
  function tippenUebernehmen(a, zeiten, stueck, taktart) {
    const ergebnis = tippenAuswerten(zeiten, stueck.vpt);
    if (!ergebnis) return null;
    if (a.mitgehoert) {
      const plan = zeitplan(a, stueck.vpt, stueck.auftakt);
      // Beginnt das Lied sofort, ist Takt 1 beim Tippen schon vorbei. Darum zählt der Takt, der am nächsten liegt.
      const erster = Math.max(0, Math.round((plan.schlag(zeiten[0]) - stueck.auftakt) / stueck.vpt));
      if (zeiten.length > 3 && Math.abs(ergebnis.bpm / a.bpm - 1) > 0.04) { // eine andere Aufnahme des Liedes
        const zurueck = erster * stueck.vpt * 60 / ergebnis.bpm;
        Object.assign(a, ergebnis, { mitgehoert: false });
        versetzen(a, -zurueck);
        return "Dieses Video hat ein anderes Tempo: " + M.schlaegeText(taktart, a.bpm) + " pro Minute.";
      }
      versetzen(a, verschiebungAusTippen(zeiten, function (k) { return plan.zeit(stueck.auftakt + (erster + k) * stueck.vpt); }));
      return "Passt: Der Start ist eingestellt.";
    }
    Object.assign(a, ergebnis);
    return "Passt: " + M.schlaegeText(taktart, a.bpm) + " pro Minute.";
  }
  function tippHinweis(a) {
    return a.mitgehoert ? "Tippe auf jede „1“ (Leertaste oder große Fläche), egal ab welchem Takt. 4 Takte reichen, das Tempo ist schon bekannt."
      : "Tippe ab Takt 1 der Partitur auf jede „1“ (Leertaste oder große Fläche). 8 Takte reichen, bei schwankendem Tempo das ganze Lied.";
  }

  // Beim Mithören sind Tempo und Taktanfänge genau bekannt, nur die Stille am Anfang des
  // Videos nicht. Aus den Tippern wird darum allein die Verschiebung bestimmt.
  function verschiebungAusTippen(zeiten, zeitVonTakt) {
    const erste = zeiten[0] - zeitVonTakt(0);
    let k = 0;
    const abstaende = zeiten.map(function (t) {
      while (Math.abs(t - erste - zeitVonTakt(k + 1)) < Math.abs(t - erste - zeitVonTakt(k))) k++;
      return t - zeitVonTakt(k);
    }).sort(function (a, b) { return a - b; });
    const n = abstaende.length;
    return (abstaende[Math.floor((n - 1) / 2)] + abstaende[Math.floor(n / 2)]) / 2;
  }

  // Getippt wird auf das, was zu hören ist, und das kommt etwas später aus dem Lautsprecher als die Uhr anzeigt.
  function tonVerzug() { return klangwerk().ctx.outputLatency || 0; }

  function tipp() {
    tippen.push(uhr(quelle, faktor) - tonVerzug() * faktor);
    $("anim-tippzahl").textContent = tippen.length;
  }

  function tempoVergessen(a) {
    a.anker = null;
    a.mitgehoert = false;
  }

  function versetzen(a, sekunden) {
    const runden = function (t) { return Math.round((t + sekunden) * 1000) / 1000; };
    a.start = runden(a.start);
    if (a.anker) a.anker = a.anker.map(runden);
  }
  function verschieben(sekunden) {
    versetzen(anim, sekunden);
    merken();
  }

  // --- Als Video speichern -------------------------------------------------------------

  function aufnahmeStarten() {
    const k = klangwerk();
    const typ = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find(function (t) { return MediaRecorder.isTypeSupported(t); });
    const strom = leinwand.captureStream(60);
    k.mitschnitt.stream.getAudioTracks().forEach(function (t) { strom.addTrack(t); });
    leinwand.width = 1920;
    leinwand.height = 1080;
    const teile = [];
    aufnahme = new MediaRecorder(strom, { mimeType: typ, videoBitsPerSecond: 8000000 });
    aufnahme.ondataavailable = function (e) { teile.push(e.data); };
    aufnahme.onstop = function () {
      const abgebrochen = aufnahme.abgebrochen;
      aufnahme = null;
      if (quelle) quelle.anhalten(); // beim Schließen des Fensters ist sie schon weg
      strom.getVideoTracks()[0].stop();
      $("anim-laeuft").hidden = true;
      buehne.classList.remove("nimmt-auf");
      einstellungen(true);
      if (abgebrochen) { status("Aufnahme abgebrochen."); return; }
      const a = el("a");
      a.href = URL.createObjectURL(new Blob(teile, { type: typ.split(";")[0] }));
      a.download = (lied.titel.replace(/[\\/:*?"<>|]+/g, "").trim() || "Mitspiel-Animation") + (typ.includes("mp4") ? ".mp4" : ".webm");
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      status("Video gespeichert.");
    };
    $("anim-laeuft").hidden = false;
    buehne.classList.add("nimmt-auf");
    zumSchlag(-stueck.vpt);
    aufnahme.start(1000);
    spielen(true);
  }

  // --- Öffnen und Verdrahten --------------------------------------------------------------

  function einstellungen(offen) {
    $("anim-musik").hidden = !offen;
    $("anim-musik-knopf").setAttribute("aria-expanded", String(offen));
  }

  function oeffnen() {
    lied = PG.App.lied();
    anim = lied.animation;
    const wahl = $("anim-stimme");
    wahl.replaceChildren(new Option("Alle Stimmen", ""));
    const melodie = PG.Harmonie.melodieVon(lied), an = lied.stimmen.filter(function (s) { return !s.aus; });
    if (an.includes(melodie) && an.length > 1) wahl.add(new Option("Alle ohne Melodie", OHNE_MELODIE));
    an.forEach(function (s) { wahl.add(new Option("Nur " + s.name, s.id)); });
    klangwahlAnpassen();
    const zeigen = neuGehoert && anim.mitgehoert && anim.youtube === videoFrei;
    neuGehoert = false;
    if (zeigen) $("anim-musikteil").open = true;
    einstellungen(zeigen);
    dialog.showModal();
    stueckBauen();
    quelleWaehlen(anim.quelle).then(function () {
      if (!dialog.open) return;
      // Fehlt die Musik noch, führt der Weg über die Einstellungen.
      if (!quelle) { $("anim-musikteil").open = true; einstellungen(true); }
      else $("anim-spielen").focus();
    });
    cancelAnimationFrame(bild);
    schleife();
    leisteZeigen();
  }

  dialog.addEventListener("close", function () {
    if (aufnahme) { aufnahme.abgebrochen = true; aufnahme.stop(); }
    cancelAnimationFrame(bild);
    if (quelle) quelle.ende();
    quelle = null;
    tippen = null;
    $("anim-tippfeld").hidden = $("anim-taktweise").hidden = true;
    $("anim-tippen").textContent = "Im Takt tippen";
    if (document.fullscreenElement) document.exitFullscreen();
  });

  $("btn-animation").addEventListener("click", oeffnen);
  $("anim-schliessen").addEventListener("click", function () { dialog.close(); });
  $("anim-spielen").addEventListener("click", function () { spielen(!quelle.laeuft()); });
  $("anim-position").addEventListener("input", function () { if (quelle) zumSchlag(Number(this.value)); });
  $("anim-position").addEventListener("change", function () { this.blur(); });
  $("anim-sprung").addEventListener("change", function () {
    if (this.value !== "" && quelle) zumSchlag(Number(this.value) - stueck.vpt);
    this.value = "";
  });
  $("anim-tempo").addEventListener("change", function () {
    faktor = Number(this.value);
    if (quelle) quelle.tempo(faktor);
  });
  $("anim-stimme").addEventListener("change", stueckBauen);
  $("anim-mischung").addEventListener("input", mischen);
  $("anim-musik-knopf").addEventListener("click", function () { einstellungen($("anim-musik").hidden); });
  $("anim-musik-zu").addEventListener("click", function () { einstellungen(false); $("anim-spielen").focus(); });
  $("anim-vollbild").addEventListener("click", function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else buehne.requestFullscreen().catch(function () { status("Vollbild ist hier nicht möglich."); einstellungen(true); });
  });
  $("anim-quelle").addEventListener("change", function () { quelleWaehlen(this.value); });
  $("anim-datei").addEventListener("change", function () { if (this.files[0]) dateiLaden(this.files[0]); });
  $("anim-automatik").addEventListener("click", automatisch);
  $("anim-youtube-laden").addEventListener("click", function () {
    const id = youtubeId($("anim-youtube").value);
    if (!id) { status("Das ist kein YouTube-Link."); return; }
    videoLaden(id);
  });
  $("anim-bpm").addEventListener("change", function () {
    anim.bpm = Math.min(lied.taktart === "6/8" ? 600 : 300, Math.max(30, parseFloat(this.value.replace(",", ".")) || 100));
    tempoVergessen(anim);
    merken();
    if (quelle && !quelle.laeuft()) zumSchlag(-stueck.vpt);
  });
  $("anim-start").addEventListener("change", function () {
    verschieben(Math.max(0, parseFloat(this.value.replace(",", ".")) || 0) - anim.start);
  });
  $("anim-frueher").addEventListener("click", function () { verschieben(-0.02); });
  $("anim-spaeter").addEventListener("click", function () { verschieben(0.02); });
  $("anim-takt-frueher").addEventListener("click", function () { verschieben(-stueck.vpt * 60 / anim.bpm); });
  $("anim-takt-spaeter").addEventListener("click", function () { verschieben(stueck.vpt * 60 / anim.bpm); });
  $("anim-tippen").addEventListener("click", function () { if (tippen) tippenBeenden(); else tippenStarten(); });
  $("anim-tippfeld").addEventListener("pointerdown", function (e) { e.preventDefault(); tipp(); });
  $("anim-aufnahme").addEventListener("click", function () { if (!aufnahme) aufnahmeStarten(); });
  $("anim-abbruch").addEventListener("click", function () {
    if (aufnahme) { aufnahme.abgebrochen = true; aufnahme.stop(); }
  });
  buehne.addEventListener("pointermove", leisteZeigen);
  leinwand.addEventListener("click", function () { if (quelle && !aufnahme) spielen(!quelle.laeuft()); });
  // Nach einer Auswahl soll die Leertaste wieder starten und anhalten.
  dialog.querySelectorAll(".anim-wahl").forEach(function (s) {
    s.addEventListener("change", function () { $("anim-spielen").focus(); });
  });
  document.addEventListener("keydown", function (e) {
    if (!dialog.open || e.target.matches("input:not([type=range]), select, summary")) return;
    if (e.key === " ") {
      e.preventDefault();
      if (e.repeat) return;
      if (tippen) tipp();
      else if (quelle && !aufnahme) spielen(!quelle.laeuft());
    } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && quelle && !tippen && !aufnahme) {
      e.preventDefault();
      zumSchlag(schlagJetzt() + (e.key === "ArrowRight" ? 1 : -1) * stueck.vpt);
    }
  });

  // Kurzer Klang beim Eintragen
  function vorspielen(stimme, toene) {
    const wann = klangwerk().ctx.currentTime + 0.01;
    klang.toene.gain.value = 1;
    PG.Klang.spielen(klang, { instrument: stimme.instrument, toene: toene, dauer: 0, melodie: true }, wann, 0.6);
  }

  PG.Animation = {
    vorspielen: vorspielen,
    klangwerk: klangwerk,
    klickIn: function (sekunden) { klick(klang.ctx.currentTime + Math.max(0, sekunden), true); },
    musikMerken: function (datei) { musikdatei = datei; },
    videoMerken: function (id) { videoFrei = id; neuGehoert = true; },
    musik: function () { return musikdatei; },
    dateiQuelle: dateiQuelle, youtubeQuelle: youtubeQuelle, glatteUhr: glatteUhr,
    dateiEintragen: dateiEintragen, videoEintragen: videoEintragen, anpassen: anpassen, versetzen: versetzen,
    zeitplan: zeitplan, tippenAuswerten: tippenAuswerten, tippenUebernehmen: tippenUebernehmen, tippHinweis: tippHinweis, tonVerzug: tonVerzug, ZU_WENIG: ZU_WENIG, verschiebungAusTippen: verschiebungAusTippen, baueStueck: baueStueck, zeichne: zeichne, youtubeId: youtubeId };
})();
