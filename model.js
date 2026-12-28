// Datenmodell: Lied / Stimmen / Bausteine / Ablauf, Autosave, JSON-Export/Import.
// Reine Datenfunktionen, kein Zugriff auf die Oberfläche.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  // Kästchen je Takt. Ein Kästchen ist ein Viertel, im 6/8-Takt ein Achtel.
  PG.VIERTEL_PRO_TAKT = { "2/4": 2, "3/4": 3, "4/4": 4, "6/8": 6 };
  PG.MAX_STIMMEN = 10;
  PG.MAX_TAKTE = 64;
  PG.TYPEN = ["Intro", "Strophe", "Refrain", "Zwischenteil", "Outro"];

  let zaehler = 0;
  function neueId(prefix) {
    zaehler += 1;
    return prefix + "_" + Date.now().toString(36) + "_" + zaehler;
  }

  function viertelProTakt(taktart) {
    return PG.VIERTEL_PRO_TAKT[taktart] || 4;
  }

  // Zweiter Schwerpunkt im Takt: Schlag 3 im 4/4, Schlag 4 im 6/8, sonst keiner (0)
  function taktMitte(vpt) { return vpt === 4 ? 2 : vpt === 6 ? 3 : 0; }
  function schlaegeText(taktart, anzahl) {
    const zahl = String(anzahl).replace(".", ",");
    return taktart === "6/8" ? zahl + " Achtel" : anzahl === 0.5 ? "ein halber Schlag" : zahl + (anzahl === 1 ? " Schlag" : " Schläge");
  }

  function begrenze(wert, min, max) {
    return Math.min(max, Math.max(min, wert));
  }

  function istBoomwhacker(stimme) {
    return stimme.instrument === "boomwhacker";
  }

  // Spielt die Stimme Töne (Boomwhacker, Stabspiele, Keyboard)?
  function hatToene(stimme) {
    return !!PG.instrumentById(stimme.instrument).melodisch;
  }

  // Töne eines Kästchens, der tiefste zuerst. Mehrere gleichzeitige stehen als "F+A+C" im anschlag.
  function toeneVon(zelle) {
    return typeof zelle.anschlag === "string" ? zelle.anschlag.split("+") : [];
  }

  // Schwebe- und Bewegungsklang werden zu Blöcken zusammengefasst (Konzeptnotiz Abschnitt 4).
  function klingtNach(stimme) {
    return !istBoomwhacker(stimme) && stimme.klangart !== "punkt";
  }

  // --- Zellen -------------------------------------------------------------

  function passendeZelle(stimme, alt) {
    const anschlag = alt ? alt.anschlag : null;
    if (hatToene(stimme)) {
      const nurSchlag = anschlag === true; // aus älteren Partituren oder von einem Instrument ohne Töne
      const ton = nurSchlag && istBoomwhacker(stimme) ? "C" : anschlag;
      const gueltig = typeof ton === "string" && ton.split("+").every(function (t) { return PG.BOOMWHACKER_FARBEN[t]; });
      return { anschlag: gueltig ? ton : ton === true ? true : null, stopp: klingtNach(stimme) && !!(alt && alt.stopp) };
    }
    return { anschlag: !!anschlag, stopp: !!(alt && alt.stopp) };
  }

  function alleBausteine(lied) {
    return lied.auftaktBaustein ? lied.bausteine.concat(lied.auftaktBaustein) : lied.bausteine;
  }

  function syncZellen(lied) {
    alleBausteine(lied).forEach(function (b) {
      const neu = {};
      lied.stimmen.forEach(function (s) {
        const alt = (b.zellen && b.zellen[s.id]) || [];
        neu[s.id] = Array.from({ length: b.laengeViertel }, function (_, i) { return passendeZelle(s, alt[i]); });
      });
      b.zellen = neu;
    });
  }

  // Blöcke vom Anschlag bis zum nächsten Anschlag oder Stopp. `ende` ist exklusiv.
  function bloecke(zellen) {
    const liste = [];
    let offen = null;
    zellen.forEach(function (z, i) {
      if ((z.anschlag || z.stopp) && offen) {
        offen.ende = i;
        liste.push(offen);
        offen = null;
      }
      if (z.anschlag) {
        offen = { start: i, ende: zellen.length };
        if (z.stopp) {
          offen.ende = i + 1;
          offen.gedaempft = true;
          liste.push(offen);
          offen = null;
        }
      }
    });
    if (offen) liste.push(offen);
    return liste;
  }

  // --- Text / Silben -------------------------------------------------------

  // Eine Silbe, die im Wort weitergeht, endet auf "-". Getrennt wird nur dort,
  // wo Bindestriche stehen. Die setzt die Lehrkraft oder silben.js.
  function zerlegeZeile(zeile) {
    const silben = [];
    zeile.trim().split(/\s+/).filter(Boolean).forEach(function (wort) {
      const teile = wort.split("-");
      teile.forEach(function (teil, i) {
        if (!teil) return;
        const gehtWeiter = teile.slice(i + 1).some(Boolean);
        silben.push(teil + (gehtWeiter ? "-" : ""));
      });
    });
    return silben;
  }

  // Schätzt nur, wie viel Platz ein ungetrenntes Wort braucht.
  function silbenGewicht(text) {
    if (text.endsWith("-")) return 1;
    const vokale = text.match(/[aeiouyäöüéèà]+/gi);
    return Math.max(1, vokale ? vokale.length : 1);
  }

  // zeilen: [{ text, start, laenge }] in Vierteln
  function silbenAusZeilen(zeilen) {
    const ergebnis = [];
    zeilen.forEach(function (zeile) {
      const silben = zerlegeZeile(zeile.text);
      const summe = silben.reduce(function (s, t) { return s + silbenGewicht(t); }, 0);
      if (!summe) return;
      const schritt = zeile.laenge / summe;
      const raster = schritt >= 1 ? 1 : schritt >= 0.5 ? 0.5 : 0.05;
      let bisher = 0;
      silben.forEach(function (text, i) {
        const roh = Math.floor((bisher * schritt) / raster + 0.001) * raster;
        const silbe = { text: text, position: Math.round((zeile.start + roh) * 100) / 100 };
        if (i === 0 && ergebnis.length) silbe.neueZeile = true;
        ergebnis.push(silbe);
        bisher += silbenGewicht(text);
      });
    });
    return ergebnis;
  }

  function silbenAusText(text, laengeViertel) {
    const zeilen = (text || "").split("\n").filter(function (z) { return z.trim(); });
    const anteil = laengeViertel / (zeilen.length || 1);
    return silbenAusZeilen(zeilen.map(function (z, i) {
      return { text: z, start: i * anteil, laenge: anteil };
    }));
  }

  function textAlsString(baustein, textIndex) {
    const t = baustein.texte[textIndex];
    if (!t) return "";
    return t.silben.reduce(function (summe, s, i) {
      if (i === 0) return s.text;
      const davor = t.silben[i - 1].text;
      const trenner = s.neueZeile ? "\n" : davor.endsWith("-") ? "" : " ";
      return summe + trenner + s.text;
    }, "");
  }

  function textSetzen(baustein, textIndex, text) {
    const t = baustein.texte[textIndex];
    const neu = silbenAusText(text, baustein.laengeViertel);
    // Gleiche Silbenzahl heißt: nur ein Tippfehler korrigiert, Positionen bleiben.
    if (neu.length === t.silben.length) {
      neu.forEach(function (s, i) { s.position = t.silben[i].position; });
    } else {
      // Gleich viele Wörter: Nur die Trennung hat sich geändert, jedes Wort bleibt an seinem Platz.
      const anfaenge = function (silben) {
        return silben.map(function (s, i) { return i; }).filter(function (i) { return !i || !silben[i - 1].text.endsWith("-"); });
      };
      const alt = anfaenge(t.silben), jetzt = anfaenge(neu);
      if (alt.length === jetzt.length) jetzt.forEach(function (von, w) {
        const ort = t.silben[alt[w]].position, bis = w + 1 < jetzt.length ? jetzt[w + 1] : neu.length;
        const platz = (w + 1 < alt.length ? t.silben[alt[w + 1]].position : baustein.laengeViertel) - ort, schritt = Math.max(0, Math.min(1, platz / (bis - von)));
        for (let i = von; i < bis; i++) neu[i].position = Math.round(Math.min(ort + (i - von) * schritt, Math.max(ort, baustein.laengeViertel - 0.1)) * 100) / 100;
      });
    }
    t.silben = neu;
  }

  function textNeuVerteilen(baustein, textIndex) {
    baustein.texte[textIndex].silben = silbenAusText(textAlsString(baustein, textIndex), baustein.laengeViertel);
  }

  function textHinzufuegen(baustein) {
    const nr = baustein.texte.length + 1;
    baustein.texte.push({ label: baustein.typ === "Strophe" ? "Strophe " + nr : "Text " + nr, silben: [] });
  }

  function textEntfernen(lied, baustein, textIndex) {
    baustein.texte.splice(textIndex, 1);
    lied.ablauf.forEach(function (a) {
      if (a.bausteinId !== baustein.id || a.textIndex == null) return;
      if (a.textIndex === textIndex) a.textIndex = baustein.texte.length ? 0 : null;
      else if (a.textIndex > textIndex) a.textIndex -= 1;
    });
  }

  function silbePositionSetzen(baustein, textIndex, silbeIndex, position) {
    const silbe = baustein.texte[textIndex].silben[silbeIndex];
    silbe.position = Math.round(begrenze(position, 0, baustein.laengeViertel - 0.1) * 100) / 100;
  }

  function silbenSkalieren(baustein, faktor) {
    baustein.texte.forEach(function (t) {
      t.silben.forEach(function (s) { s.position = Math.round(s.position * faktor * 100) / 100; });
    });
  }

  // --- Lied, Stimmen, Bausteine, Ablauf ------------------------------------

  // --- Melodie-Zeile: Noten für die Lehrkraft über der Partitur --------------
  // baustein.melodie: [{ start, dauer, ton }] in Schlägen (Schritte von 0,5) und als MIDI-Ton,
  // nach start geordnet, nie zwei Töne zugleich.

  const TON_TIEF = 48, TON_HOCH = 91;

  function melodieSaeubern(noten, laenge) {
    const halb = function (x) { return Math.round(Number(x) * 2) / 2; };
    const liste = noten.map(function (n) { return { start: halb(n.start), dauer: halb(n.dauer), ton: Math.round(Number(n.ton)) }; })
      .filter(function (n) { return n.start >= 0 && n.start < laenge && n.dauer > 0 && n.ton >= TON_TIEF && n.ton <= TON_HOCH; })
      .sort(function (a, b) { return a.start - b.start; })
      .filter(function (n, i, alle) { return !i || n.start > alle[i - 1].start; });
    liste.forEach(function (n, i) { n.dauer = Math.min(n.dauer, (i + 1 < liste.length ? liste[i + 1].start : laenge) - n.start); });
    return liste;
  }

  function noteSetzen(baustein, start, ton) {
    const noten = baustein.melodie || (baustein.melodie = []);
    const danach = noten.find(function (n) { return n.start > start; });
    noten.forEach(function (n) { if (n.start < start) n.dauer = Math.min(n.dauer, start - n.start); });
    const neu = { start: start, dauer: Math.min(start % 1 ? 0.5 : 1, (danach ? danach.start : baustein.laengeViertel) - start), ton: ton };
    baustein.melodie = noten.filter(function (n) { return n.start !== start; }).concat(neu).sort(function (a, b) { return a.start - b.start; });
    return neu;
  }

  function neueStimme(instrumentId) {
    const instr = PG.instrumentById(instrumentId);
    return { id: neueId("stimme"), instrument: instr.id, klangart: instr.klangart, name: instr.name };
  }

  function neuesLied() {
    return {
      fassung: 2, // 1 = kann noch falsche Akkorde aus der Zeit vor der Melodieerkennung enthalten (harmonie.js, altesRichten)
      titel: "",
      taktart: "4/4",
      auftaktBaustein: null,
      tonart: null, // null = automatisch, sonst 0–23 (siehe harmonie.js)
      tonnameAnzeigen: true,
      ansicht: "ausgeschrieben",
      takteProZeile: 4,
      abschnittNeueZeile: true,
      stimmen: [neueStimme("boomwhacker")],
      bausteine: [],
      ablauf: [],
      // quelle: metronom | datei | youtube; start: Sekunde, in der Takt 1 beginnt;
      // anker: Zeiten aller Taktanfänge, falls das Tempo der Musik schwankt
      animation: { quelle: "metronom", youtube: "", mitgehoert: false, dateiname: "", bpm: 100, start: 0, anker: null }
    };
  }

  function bausteinHinzufuegen(lied, typ, laengeTakte) {
    const hatText = typ === "Strophe" || typ === "Refrain";
    const b = {
      id: neueId("baustein"),
      typ: typ,
      name: typ,
      laengeTakte: laengeTakte,
      laengeViertel: laengeTakte * viertelProTakt(lied.taktart),
      texte: hatText ? [{ label: typ === "Strophe" ? "Strophe 1" : typ, silben: [] }] : [],
      zellen: {}
    };
    lied.bausteine.push(b);
    syncZellen(lied);
    return b;
  }

  function bausteinLaengeSetzen(lied, baustein, laengeTakte) {
    const alt = baustein.laengeViertel;
    baustein.laengeTakte = begrenze(laengeTakte || 1, 1, PG.MAX_TAKTE);
    baustein.laengeViertel = baustein.laengeTakte * viertelProTakt(lied.taktart);
    // Beim Verlängern bleiben die Silben stehen, beim Kürzen müssen alle sichtbar bleiben.
    if (baustein.laengeViertel < alt) silbenSkalieren(baustein, baustein.laengeViertel / alt);
    if (baustein.melodie) baustein.melodie = melodieSaeubern(baustein.melodie, baustein.laengeViertel);
    syncZellen(lied);
  }

  // 3/4 und 6/8 haben dieselben Kästchen: zwei Takte werden zu einem oder umgekehrt, nichts geht verloren.
  function umTakten(lied, taktart) {
    const hin = taktart === "6/8", H = PG.Harmonie;
    if (!lied.bausteine.length || lied.bausteine.some(function (b) { return hin ? b.laengeTakte % 2 : b.laengeTakte * 2 > PG.MAX_TAKTE; })) return false;
    const tonart = H.tonartVon(lied);
    lied.bausteine.forEach(function (b) {
      if (b.akkorde) b.akkorde = H.alsTakte(H.ausTakten(b.akkorde, b.laengeTakte, hin ? 3 : 6), hin ? 6 : 3, tonart);
      b.laengeTakte = hin ? b.laengeTakte / 2 : b.laengeTakte * 2;
    });
    const anker = lied.animation.anker;
    if (anker) lied.animation.anker = hin ? anker.filter(function (_, i) { return i % 2 === 0; })
      : anker.flatMap(function (t, i) { return i + 1 < anker.length ? [t, Math.round((t + anker[i + 1]) * 500) / 1000] : [t]; });
    lied.taktart = taktart;
    if (lied.auftaktBaustein) auftaktSetzen(lied, lied.auftaktBaustein.laengeViertel);
    syncZellen(lied);
    return true;
  }

  function taktartSetzen(lied, taktart) {
    const alt = viertelProTakt(lied.taktart);
    const neu = viertelProTakt(taktart);
    if (alt === neu) return;
    if (taktart === "6/8" || lied.taktart === "6/8") {
      const hin = taktart === "6/8";
      if (hin && lied.takteProZeile === 4) lied.takteProZeile = 2;
      else if (!hin && lied.takteProZeile === 2) lied.takteProZeile = 4;
    }
    if (alt + neu === 9 && umTakten(lied, taktart)) return;
    // Gezählt werden im 6/8-Takt Achtel, das Metronom schlägt also doppelt so schnell.
    if ((alt === 6 || neu === 6) && lied.animation.quelle === "metronom") lied.animation.bpm = Math.max(30, lied.animation.bpm * (neu === 6 ? 2 : 0.5));
    lied.taktart = taktart;
    lied.bausteine.forEach(function (b) {
      Object.keys(b.zellen).forEach(function (id) {
        const zellen = [];
        for (let t = 0; t < b.laengeTakte; t++) {
          for (let v = 0; v < neu; v++) zellen.push(v < alt ? b.zellen[id][t * alt + v] : null);
        }
        b.zellen[id] = zellen;
      });
      b.laengeViertel = b.laengeTakte * neu;
      if (b.melodie) b.melodie = melodieSaeubern(b.melodie.filter(function (n) { return n.start % alt < neu; }).map(function (n) {
        return { start: Math.floor(n.start / alt) * neu + n.start % alt, dauer: n.dauer, ton: n.ton };
      }), b.laengeViertel);
      silbenSkalieren(b, neu / alt);
    });
    if (lied.auftaktBaustein) auftaktSetzen(lied, lied.auftaktBaustein.laengeViertel);
    syncZellen(lied);
  }

  // Ein Auftakt ist immer kürzer als ein ganzer Takt.
  function auftaktSetzen(lied, viertel) {
    viertel = begrenze(viertel || 0, 0, viertelProTakt(lied.taktart) - 1);
    if (!viertel) {
      lied.auftaktBaustein = null;
      return;
    }
    const b = lied.auftaktBaustein || {
      id: "auftakt", typ: "Auftakt", name: "Auftakt", istAuftakt: true, zellen: {},
      laengeViertel: viertel, texte: [{ label: "Auftakt", silben: [] }]
    };
    if (viertel < b.laengeViertel) silbenSkalieren(b, viertel / b.laengeViertel);
    b.laengeViertel = viertel;
    if (b.melodie) b.melodie = melodieSaeubern(b.melodie, viertel);
    lied.auftaktBaustein = b;
    syncZellen(lied);
  }

  function stimmeHinzufuegen(lied, instrumentId) {
    if (lied.stimmen.length >= PG.MAX_STIMMEN) return;
    lied.stimmen.push(neueStimme(instrumentId));
    syncZellen(lied);
  }

  function stimmeEntfernen(lied, stimmeId) {
    lied.stimmen = lied.stimmen.filter(function (s) { return s.id !== stimmeId; });
    syncZellen(lied);
  }

  // Höchstens eine Stimme ist die Melodie. false heißt: ausdrücklich keine Melodie.
  function melodieSetzen(lied, stimme, an) {
    const name = PG.instrumentById(stimme.instrument).name;
    if (an) lied.stimmen.forEach(function (s) { if (s !== stimme && s.melodie) melodieSetzen(lied, s, false); });
    stimme.melodie = an;
    if (an && stimme.name === name) stimme.name = "Melodie";
    else if (!an && stimme.name === "Melodie") stimme.name = name;
  }

  function melodieHinzufuegen(lied) {
    if (lied.stimmen.length >= PG.MAX_STIMMEN) return;
    const s = neueStimme("xylophon");
    lied.stimmen.unshift(s);
    melodieSetzen(lied, s, true);
    syncZellen(lied);
  }

  function instrumentSetzen(lied, stimme, instrumentId) {
    const alt = PG.instrumentById(stimme.instrument);
    const neu = PG.instrumentById(instrumentId);
    if (stimme.name === alt.name) stimme.name = neu.name;
    stimme.instrument = neu.id;
    stimme.klangart = neu.klangart;
    if (!neu.melodisch && stimme.melodie) melodieSetzen(lied, stimme, false);
    syncZellen(lied);
  }

  function bausteinVon(lied, id) {
    return alleBausteine(lied).find(function (b) { return b.id === id; });
  }

  function bausteinEntfernen(lied, id) {
    lied.bausteine = lied.bausteine.filter(function (b) { return b.id !== id; });
    lied.ablauf = lied.ablauf.filter(function (a) { return a.bausteinId !== id; });
  }

  function bausteinDuplizieren(lied, id) {
    const index = lied.bausteine.findIndex(function (b) { return b.id === id; });
    const kopie = JSON.parse(JSON.stringify(lied.bausteine[index]));
    kopie.id = neueId("baustein");
    kopie.name = kopie.name + " (Kopie)";
    lied.bausteine.splice(index + 1, 0, kopie);
    return kopie;
  }

  function ablaufHinzufuegen(lied, bausteinId) {
    const b = bausteinVon(lied, bausteinId);
    // Beim erneuten Einfügen rückt automatisch die nächste Textstrophe nach.
    const schonDa = lied.ablauf.filter(function (a) { return a.bausteinId === bausteinId; }).length;
    const textIndex = b.texte.length ? Math.min(schonDa, b.texte.length - 1) : null;
    lied.ablauf.push({ id: neueId("ablauf"), bausteinId: bausteinId, textIndex: textIndex });
  }

  function ablaufEntfernen(lied, id) {
    lied.ablauf = lied.ablauf.filter(function (a) { return a.id !== id; });
  }

  function ablaufVerschieben(lied, id, richtung) {
    const von = lied.ablauf.findIndex(function (a) { return a.id === id; });
    const nach = von + richtung;
    if (nach < 0 || nach >= lied.ablauf.length) return;
    lied.ablauf.splice(nach, 0, lied.ablauf.splice(von, 1)[0]);
  }

  function zeitachse(lied) {
    const achse = lied.auftaktBaustein
      ? [{ baustein: lied.auftaktBaustein, textIndex: 0, istAuftakt: true }] : [];
    lied.ablauf.forEach(function (a) {
      achse.push({ baustein: bausteinVon(lied, a.bausteinId), textIndex: a.textIndex, istAuftakt: false });
    });
    return achse;
  }

  function abschnittName(baustein, textIndex) {
    const text = baustein.texte[textIndex];
    return baustein.typ === "Strophe" && text ? text.label : baustein.name;
  }

  // --- Begleitmuster ---------------------------------------------------------

  // schlaege: Schläge im Takt (ab 0), die gefüllt werden; wert: Ton oder true
  function musterSetzen(lied, baustein, stimmeId, schlaege, wert) {
    const vpt = viertelProTakt(lied.taktart);
    baustein.zellen[stimmeId].forEach(function (z, i) {
      z.anschlag = schlaege.includes(i % vpt) ? wert : null;
      z.stopp = false;
    });
    syncZellen(lied);
  }

  function ersterTaktAufAlle(lied, baustein, stimmeId) {
    const vpt = viertelProTakt(lied.taktart);
    const zellen = baustein.zellen[stimmeId];
    zellen.forEach(function (z, i) { zellen[i] = Object.assign({}, zellen[i % vpt]); });
  }

  // --- Speichern / Laden -------------------------------------------------------

  // Bringt fremde oder ältere Dateien auf den aktuellen Stand.
  function normalisieren(roh) {
    if (!roh || !Array.isArray(roh.stimmen) || !Array.isArray(roh.bausteine) || !Array.isArray(roh.ablauf)) {
      throw new Error("Die Datei enthält keine gültige Partitur.");
    }
    const lied = neuesLied();
    lied.fassung = roh.fassung === 2 ? 2 : 1;
    lied.titel = String(roh.titel || "");
    if (PG.VIERTEL_PRO_TAKT[roh.taktart]) lied.taktart = roh.taktart;
    lied.tonnameAnzeigen = roh.tonnameAnzeigen !== false;
    lied.abschnittNeueZeile = roh.abschnittNeueZeile !== false;
    if (roh.ansicht === "kompakt") lied.ansicht = "kompakt";
    lied.takteProZeile = begrenze(parseInt(roh.takteProZeile, 10) || 4, 1, 8);

    if (roh.melodieAus === true) lied.melodieAus = true; // Melodie-Zeile ausgeblendet
    if (roh.melodieStumm === true) lied.melodieStumm = true; // Melodie-Zeile klingt beim Abspielen nicht mit
    if (Number.isInteger(roh.tonart) && roh.tonart >= 0 && roh.tonart < 24) lied.tonart = roh.tonart;

    const stimmen = roh.stimmen.slice(0, PG.MAX_STIMMEN).filter(function (s) { return PG.instrumentById(s.instrument); });
    if (stimmen.length) {
      lied.stimmen = stimmen.map(function (s) {
        const instr = PG.instrumentById(s.instrument);
        const stimme = {
          id: String(s.id), instrument: instr.id, name: String(s.name || instr.name),
          klangart: !istBoomwhacker(s) && PG.KLANGZEICHEN[s.klangart] ? s.klangart : instr.klangart
        };
        if (typeof s.melodie === "boolean" && instr.melodisch) stimme.melodie = s.melodie;
        if (s.aus === true) stimme.aus = true; // ausgeschaltet: bleibt gespeichert, ist aber nirgends zu sehen
        return stimme;
      });
      if (lied.stimmen.every(function (s) { return s.aus; })) delete lied.stimmen[0].aus;
    }

    function texteVon(b) {
      return (b.texte || []).map(function (t) {
        return {
          label: String(t.label || ""),
          silben: (t.silben || []).map(function (s) {
            const silbe = { text: String(s.text), position: Number(s.position) || 0 };
            if (s.neueZeile) silbe.neueZeile = true;
            return silbe;
          })
        };
      });
    }

    lied.bausteine = roh.bausteine.map(function (b) {
      const takte = begrenze(parseInt(b.laengeTakte, 10) || 1, 1, PG.MAX_TAKTE);
      const typ = PG.TYPEN.includes(b.typ) ? b.typ : "Strophe";
      const neu = {
        id: String(b.id), typ: typ, name: String(b.name || typ), laengeTakte: takte,
        laengeViertel: takte * viertelProTakt(lied.taktart), texte: texteVon(b), zellen: b.zellen || {}
      };
      if (Array.isArray(b.akkorde)) neu.akkorde = b.akkorde.slice(0, PG.MAX_TAKTE).map(String);
      if (Array.isArray(b.melodie)) neu.melodie = melodieSaeubern(b.melodie, neu.laengeViertel);
      return neu;
    });
    if (roh.auftaktBaustein) {
      auftaktSetzen(lied, parseInt(roh.auftaktBaustein.laengeViertel, 10));
      if (lied.auftaktBaustein) {
        const texte = texteVon(roh.auftaktBaustein);
        if (texte.length) lied.auftaktBaustein.texte = texte;
        lied.auftaktBaustein.zellen = roh.auftaktBaustein.zellen || {};
        if (Array.isArray(roh.auftaktBaustein.melodie)) lied.auftaktBaustein.melodie = melodieSaeubern(roh.auftaktBaustein.melodie, lied.auftaktBaustein.laengeViertel);
      }
    }
    roh.ablauf.forEach(function (a) {
      const b = lied.bausteine.find(function (x) { return x.id === String(a.bausteinId); });
      if (!b) return;
      lied.ablauf.push({ id: neueId("ablauf"), bausteinId: b.id, textIndex: b.texte[a.textIndex] ? a.textIndex : null });
    });
    const a = roh.animation;
    if (a) {
      const ziel = lied.animation;
      if (["metronom", "datei", "youtube"].includes(a.quelle)) ziel.quelle = a.quelle;
      if (/^[\w-]{11}$/.test(a.youtube)) ziel.youtube = a.youtube;
      ziel.mitgehoert = a.mitgehoert === true; // Tempo stammt vom Mithören, beim Tippen wird nur der Start bestimmt
      ziel.dateiname = String(a.dateiname || "");
      ziel.bpm = begrenze(Number(a.bpm) || 100, 30, 300);
      ziel.start = Number(a.start) || 0;
      if (Array.isArray(a.anker) && a.anker.length > 1 && a.anker.every(Number.isFinite)) ziel.anker = a.anker;
    }
    syncZellen(lied);
    return lied;
  }

  const SPEICHER = "partitur-generator:lied";

  function autosave(json) {
    try { localStorage.setItem(SPEICHER, json); } catch (e) { /* privater Modus: ohne Autosave weiter */ }
  }

  function autosaveLaden() {
    try { return normalisieren(JSON.parse(localStorage.getItem(SPEICHER))); } catch (e) { return null; }
  }

  function liedAusJSON(text) {
    const daten = JSON.parse(text);
    return normalisieren(daten.lied || daten);
  }

  function liedDownload(lied) {
    const inhalt = JSON.stringify({ app: "Partitur-Generator", version: 2, lied: lied }, null, 2);
    const url = URL.createObjectURL(new Blob([inhalt], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = (lied.titel.replace(/[\\/:*?"<>|]+/g, "").trim() || "Partitur") + ".partitur.json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  PG.Model = {
    TON_TIEF, TON_HOCH, noteSetzen, melodieSaeubern,
    neueId, viertelProTakt, taktMitte, schlaegeText, istBoomwhacker, hatToene, toeneVon, klingtNach, bloecke, syncZellen,
    silbenAusText, silbenAusZeilen, textAlsString, textSetzen, textNeuVerteilen, textHinzufuegen, textEntfernen,
    silbePositionSetzen, neuesLied, neueStimme, bausteinHinzufuegen, bausteinLaengeSetzen, taktartSetzen,
    auftaktSetzen, stimmeHinzufuegen, stimmeEntfernen, instrumentSetzen, melodieSetzen, melodieHinzufuegen, bausteinVon, bausteinEntfernen,
    bausteinDuplizieren, ablaufHinzufuegen, ablaufEntfernen, ablaufVerschieben, zeitachse, abschnittName,
    musterSetzen, ersterTaktAufAlle, normalisieren, autosave, autosaveLaden, liedAusJSON, liedDownload
  };
})();
