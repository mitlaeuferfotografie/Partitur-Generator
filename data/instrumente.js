// Instrumentenkatalog. Klangart je Instrument nach Konzeptnotiz Abschnitt 4
// (Vorgabe, pro Stimme in der App überschreibbar). Klangzeichen gelten je
// Klangart für alle Instrumente außer Boomwhacker (dort zählt die Farbe).
window.PG = window.PG || {};

// punkt = Punktklang (einzelne Kästchen), schwebe = Schwebeklang, bewegung = Bewegungsklang
window.PG.KLANGZEICHEN = {
  punkt: "●",
  schwebe: "○",
  bewegung: "∿"
};
window.PG.STOPP_ZEICHEN = "✕";

// melodisch: spielt Töne, die Kästchen tragen dann Tonnamen und Boomwhacker-Farben
window.PG.INSTRUMENTE = [
  { id: "boomwhacker", name: "Boomwhacker", kurz: "Bwh.", symbol: "boomwhacker.svg", klangart: "punkt", melodisch: true },
  { id: "klanghoelzer", name: "Klanghölzer", kurz: "Klh.", symbol: "klanghoelzer.svg", klangart: "punkt" },
  { id: "triangel", name: "Triangel", kurz: "Trgl.", symbol: "triangel.svg", klangart: "schwebe" },
  { id: "rahmentrommel", name: "Rahmentrommel", kurz: "Rtr.", symbol: "rahmentrommel.svg", klangart: "punkt" },
  { id: "handtrommel", name: "Handtrommel", kurz: "Htr.", symbol: "handtrommel.svg", klangart: "punkt" },
  { id: "djembe", name: "Djembe", kurz: "Djb.", symbol: "djembe.svg", klangart: "punkt" },
  { id: "schellen", name: "Schellenstab", kurz: "Schst.", symbol: "schellen.svg", klangart: "bewegung" },
  { id: "tambourin", name: "Schellentrommel / Tambourin", kurz: "Tamb.", symbol: "tambourin.svg", klangart: "bewegung" },
  { id: "schellenkranz", name: "Schellenkranz", kurz: "Schkr.", symbol: "schellenkranz.svg", klangart: "bewegung" },
  { id: "glockenkranz", name: "Glockenkranz", kurz: "Glkr.", symbol: "glockenkranz.svg", klangart: "bewegung" },
  { id: "becken", name: "Becken", kurz: "Bck.", symbol: "becken.svg", klangart: "schwebe" },
  { id: "zimbel", name: "Zimbel", kurz: "Zmb.", symbol: "zimbel.svg", klangart: "schwebe" },
  { id: "klangbaustein", name: "Klangstäbe Metall / Klangbaustein", kurz: "Klgb.", symbol: "klangbaustein.svg", klangart: "schwebe", melodisch: true },
  { id: "klangstaebe_holz", name: "Bassstäbe", kurz: "Bass", symbol: "klangstaebe_holz.svg", klangart: "punkt", melodisch: true, oktave: -1 },
  { id: "holzblocktrommel", name: "Holzblocktrommel", kurz: "Hbtr.", symbol: "holzblocktrommel.svg", klangart: "punkt" },
  { id: "roehrentrommel", name: "Röhrentrommel", kurz: "Rhtr.", symbol: "roehrentrommel.svg", klangart: "punkt" },
  { id: "ruehrtrommel", name: "Rührtrommel", kurz: "Rütr.", symbol: "ruehrtrommel.svg", klangart: "bewegung" },
  { id: "pauke", name: "Pauke", kurz: "Pk.", symbol: "pauke.svg", klangart: "punkt" },
  { id: "rassel", name: "Rassel", kurz: "Ras.", symbol: "rassel.svg", klangart: "bewegung" },
  { id: "cabasa", name: "Cabasa", kurz: "Cab.", symbol: "cabasa.svg", klangart: "bewegung" },
  { id: "guiro", name: "Guiro", kurz: "Guiro", symbol: "guiro.svg", klangart: "bewegung" },
  { id: "regenmacher", name: "Regenmacher / Oceandrum", kurz: "Regm.", symbol: "regenmacher.svg", klangart: "bewegung" },
  { id: "kastagnetten", name: "Kastagnetten", kurz: "Kast.", symbol: "kastagnetten.svg", klangart: "punkt" },
  { id: "vibraslap", name: "Vibraslap", kurz: "Vibr.", symbol: "vibraslap.svg", klangart: "bewegung" },
  { id: "glockenspiel", name: "Glockenspiel", kurz: "Glsp.", symbol: "glockenspiel.svg", klangart: "schwebe", melodisch: true },
  { id: "metallophon", name: "Metallophon", kurz: "Mtph.", symbol: "metallophon.svg", klangart: "schwebe", melodisch: true },
  { id: "xylophon", name: "Xylophon", kurz: "Xyl.", symbol: "xylophon.svg", klangart: "punkt", melodisch: true },
  { id: "keyboard", name: "Keyboard", kurz: "Keyb.", symbol: "keyboard.svg", klangart: "schwebe", melodisch: true },
  { id: "agogo", name: "Agogo", kurz: "Ago.", symbol: "agogo.svg", klangart: "punkt" }
];

window.PG.instrumentById = function (id) {
  return window.PG.INSTRUMENTE.find(function (i) { return i.id === id; });
};
