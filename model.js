// Datenmodell: Lied / Stimmen / Bausteine / Ablauf, localStorage-Autosave,
// JSON-Export/Import. Reine Datenfunktionen, kein DOM-Zugriff hier.
window.PG = window.PG || {};

window.PG.VIERTEL_PRO_TAKT = { "2/4": 2, "3/4": 3, "4/4": 4 };
window.PG.MAX_STIMMEN = 3;

var _idCounter = 0;
function neueId(prefix) {
  _idCounter += 1;
  return prefix + "_" + Date.now().toString(36) + "_" + _idCounter;
}

function viertelProTakt(taktart) {
  return window.PG.VIERTEL_PRO_TAKT[taktart] || 4;
}

// --- Zellen -----------------------------------------------------------

function leereZelle(instrumentId) {
  var instr = window.PG.instrumentById(instrumentId);
  if (instr && instr.istBoomwhacker) {
    return { anschlag: null, stopp: false };
  }
  return { anschlag: false, stopp: false };
}

function zellenFuerLaenge(instrumentId, laengeViertel, alt) {
  var zellen = [];
  for (var i = 0; i < laengeViertel; i++) {
    zellen.push((alt && alt[i]) ? alt[i] : leereZelle(instrumentId));
  }
  return zellen;
}

// Stellt sicher, dass jeder Baustein für jede Stimme ein Zellen-Array der
// richtigen Länge hat (nach Länge-Änderung, neuer Stimme, Instrumentwechsel).
function syncZellen(lied) {
  var alleBausteine = lied.bausteine.slice();
  if (lied.auftaktBaustein) alleBausteine.push(lied.auftaktBaustein);

  alleBausteine.forEach(function (b) {
    var neu = {};
    lied.stimmen.forEach(function (s) {
      var bestehend = b.zellen[s.id];
      neu[s.id] = zellenFuerLaenge(s.instrument, b.laengeViertel, bestehend);
    });
    b.zellen = neu;
  });
}

// --- Fabrikfunktionen ---------------------------------------------------

function neueStimme(instrumentId) {
  var instr = window.PG.instrumentById(instrumentId) || window.PG.INSTRUMENTE[0];
  return {
    id: neueId("stimme"),
    instrument: instr.id,
    klangart: instr.klangart,
    name: instr.name
  };
}

function neuerBaustein(typ, laengeTakte, taktart, hatText) {
  var laengeViertel = Math.max(1, laengeTakte) * viertelProTakt(taktart);
  return {
    id: neueId("baustein"),
    typ: typ,
    laengeTakte: Math.max(1, laengeTakte),
    laengeViertel: laengeViertel,
    texte: hatText ? [{ label: "Strophe 1", silben: [] }] : [],
    zellen: {}
  };
}

function neuesLied() {
  var lied = {
    titel: "",
    taktart: "4/4",
    auftakt: null,
    auftaktBaustein: null,
    tonnameAnzeigen: true,
    ansicht: "ausgeschrieben",
    stimmen: [neueStimme("boomwhacker")],
    bausteine: [],
    ablauf: []
  };
  syncZellen(lied);
  return lied;
}

// --- Bausteine / Stimmen / Ablauf verwalten -----------------------------

function baustandLaengeAendern(lied, baustein, laengeTakte) {
  baustein.laengeTakte = Math.max(1, laengeTakte);
  baustein.laengeViertel = baustein.laengeTakte * viertelProTakt(lied.taktart);
  syncZellen(lied);
}

function taktartAendern(lied, taktart) {
  lied.taktart = taktart;
  lied.bausteine.forEach(function (b) {
    b.laengeViertel = b.laengeTakte * viertelProTakt(taktart);
  });
  syncZellen(lied);
}

function auftaktSetzen(lied, viertel) {
  if (!viertel || viertel <= 0) {
    lied.auftakt = null;
    lied.auftaktBaustein = null;
    return;
  }
  lied.auftakt = { viertel: viertel };
  if (!lied.auftaktBaustein) {
    lied.auftaktBaustein = {
      id: "auftakt",
      typ: "Intro",
      istAuftakt: true,
      laengeViertel: viertel,
      texte: [{ label: "Auftakt", silben: [] }],
      zellen: {}
    };
  } else {
    lied.auftaktBaustein.laengeViertel = viertel;
  }
  syncZellen(lied);
}

function stimmeHinzufuegen(lied, instrumentId) {
  if (lied.stimmen.length >= window.PG.MAX_STIMMEN) return null;
  var s = neueStimme(instrumentId);
  lied.stimmen.push(s);
  syncZellen(lied);
  return s;
}

function stimmeEntfernen(lied, stimmeId) {
  lied.stimmen = lied.stimmen.filter(function (s) { return s.id !== stimmeId; });
  var alle = lied.bausteine.slice();
  if (lied.auftaktBaustein) alle.push(lied.auftaktBaustein);
  alle.forEach(function (b) { delete b.zellen[stimmeId]; });
}

function stimmeInstrumentAendern(lied, stimmeId, instrumentId) {
  var s = lied.stimmen.find(function (x) { return x.id === stimmeId; });
  if (!s) return;
  var instr = window.PG.instrumentById(instrumentId);
  var warAutomatischerName = (s.name === window.PG.instrumentById(s.instrument).name);
  s.instrument = instr.id;
  s.klangart = instr.klangart;
  if (warAutomatischerName) s.name = instr.name;
  syncZellen(lied);
}

function baustandHinzufuegen(lied, typ, laengeTakte, hatText) {
  var b = neuerBaustein(typ, laengeTakte, lied.taktart, hatText);
  lied.bausteine.push(b);
  syncZellen(lied);
  return b;
}

function baustandEntfernen(lied, bausteinId) {
  lied.bausteine = lied.bausteine.filter(function (b) { return b.id !== bausteinId; });
  lied.ablauf = lied.ablauf.filter(function (a) { return a.bausteinId !== bausteinId; });
}

function baustandDuplizieren(lied, bausteinId) {
  var original = lied.bausteine.find(function (b) { return b.id === bausteinId; });
  if (!original) return null;
  var kopie = JSON.parse(JSON.stringify(original));
  kopie.id = neueId("baustein");
  kopie.typ = original.typ;
  lied.bausteine.push(kopie);
  return kopie;
}

function ablaufHinzufuegen(lied, bausteinId, textIndex) {
  lied.ablauf.push({ id: neueId("ablauf"), bausteinId: bausteinId, textIndex: (textIndex == null ? null : textIndex) });
}

function ablaufEntfernen(lied, ablaufId) {
  lied.ablauf = lied.ablauf.filter(function (a) { return a.id !== ablaufId; });
}

function ablaufVerschieben(lied, ablaufId, richtung) {
  var idx = lied.ablauf.findIndex(function (a) { return a.id === ablaufId; });
  if (idx < 0) return;
  var neuIdx = idx + richtung;
  if (neuIdx < 0 || neuIdx >= lied.ablauf.length) return;
  var tmp = lied.ablauf[idx];
  lied.ablauf[idx] = lied.ablauf[neuIdx];
  lied.ablauf[neuIdx] = tmp;
}

// Baut die lineare Zeitachse für die Darstellung: Auftakt (falls vorhanden)
// gefolgt vom Ablauf. Jeder Eintrag verweist auf Baustein + Textstrophe.
function ablaufZeitachse(lied) {
  var zeitachse = [];
  if (lied.auftaktBaustein) {
    zeitachse.push({ baustein: lied.auftaktBaustein, textIndex: 0, istAuftakt: true });
  }
  lied.ablauf.forEach(function (a) {
    var b = lied.bausteine.find(function (x) { return x.id === a.bausteinId; });
    if (b) zeitachse.push({ baustein: b, textIndex: a.textIndex, istAuftakt: false, ablaufId: a.id });
  });
  return zeitachse;
}

// --- Text / Silben -------------------------------------------------------

// Verteilt die Wörter eines Strophentexts gleichmäßig über die Kästchen des
// Bausteins (Startzustand). Worttrennung per Leerzeichen; Silbentrennung
// erfolgt durch Bindestriche in der Eingabe (keine automatische Trennung).
function silbenAusText(text, laengeViertel) {
  var woerter = (text || "").trim().split(/\s+/).filter(function (w) { return w.length > 0; });
  if (!woerter.length) return [];
  var schritt = laengeViertel / woerter.length;
  return woerter.map(function (wort, i) {
    return { text: wort, position: Math.round((i * schritt) * 100) / 100 };
  });
}

function baustandTextHinzufuegen(baustein, label, text) {
  baustein.texte.push({ label: label, silben: silbenAusText(text, baustein.laengeViertel) });
}

function baustandTextAktualisieren(baustein, textIndex, text) {
  var t = baustein.texte[textIndex];
  if (!t) return;
  t.silben = silbenAusText(text, baustein.laengeViertel);
}

function baustandTextAlsString(baustein, textIndex) {
  var t = baustein.texte[textIndex];
  if (!t) return "";
  return t.silben.slice().sort(function (a, b) { return a.position - b.position; })
    .map(function (s) { return s.text; }).join(" ");
}

function baustandTextEntfernen(baustein, textIndex) {
  baustein.texte.splice(textIndex, 1);
}

function silbePositionSetzen(baustein, textIndex, silbeIndex, neuePosition) {
  var t = baustein.texte[textIndex];
  if (!t || !t.silben[silbeIndex]) return;
  var max = Math.max(0, baustein.laengeViertel - 0.1);
  t.silben[silbeIndex].position = Math.min(max, Math.max(0, neuePosition));
}

// --- Speichern / Laden ---------------------------------------------------

var STORAGE_KEY = "partitur-generator:lied";

function autosave(lied) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lied));
  } catch (e) { /* localStorage evtl. nicht verfügbar - kein Abbruch */ }
}

function autosaveLaden() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function liedZuJSON(lied) {
  return JSON.stringify({ app: "Partitur-Generator", version: 1, lied: lied }, null, 2);
}

function liedAusJSON(text) {
  var daten = JSON.parse(text);
  var lied = daten.lied || daten; // falls jemand nur das Lied-Objekt speichert
  if (!lied.stimmen || !lied.bausteine || !lied.ablauf) {
    throw new Error("Datei enthält keine gültige Partitur.");
  }
  syncZellen(lied);
  return lied;
}

function liedDownload(lied, dateiname) {
  var blob = new Blob([liedZuJSON(lied)], { type: "application/json" });
  var url = URL.createObjectURL(blob);
  var a = document.createElement("a");
  a.href = url;
  a.download = dateiname || ((lied.titel || "partitur").replace(/[^\w\-]+/g, "_") + ".partitur.json");
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

window.PG.Model = {
  neuesLied: neuesLied,
  neueStimme: neueStimme,
  neuerBaustein: neuerBaustein,
  neueId: neueId,
  viertelProTakt: viertelProTakt,
  leereZelle: leereZelle,
  syncZellen: syncZellen,
  baustandLaengeAendern: baustandLaengeAendern,
  taktartAendern: taktartAendern,
  auftaktSetzen: auftaktSetzen,
  stimmeHinzufuegen: stimmeHinzufuegen,
  stimmeEntfernen: stimmeEntfernen,
  stimmeInstrumentAendern: stimmeInstrumentAendern,
  baustandHinzufuegen: baustandHinzufuegen,
  baustandEntfernen: baustandEntfernen,
  baustandDuplizieren: baustandDuplizieren,
  ablaufHinzufuegen: ablaufHinzufuegen,
  ablaufEntfernen: ablaufEntfernen,
  ablaufVerschieben: ablaufVerschieben,
  ablaufZeitachse: ablaufZeitachse,
  silbenAusText: silbenAusText,
  baustandTextHinzufuegen: baustandTextHinzufuegen,
  baustandTextAktualisieren: baustandTextAktualisieren,
  baustandTextAlsString: baustandTextAlsString,
  baustandTextEntfernen: baustandTextEntfernen,
  silbePositionSetzen: silbePositionSetzen,
  autosave: autosave,
  autosaveLaden: autosaveLaden,
  liedZuJSON: liedZuJSON,
  liedAusJSON: liedAusJSON,
  liedDownload: liedDownload
};
