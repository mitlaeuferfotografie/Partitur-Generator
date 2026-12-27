// Beispiel mit gemeinfreiem Lied. Als Skript statt JSON, damit es auch ohne
// Server (Doppelklick auf index.html) geladen werden kann.
window.PG = window.PG || {};

window.PG.beispielLied = function () {
  "use strict";
  const M = window.PG.Model;
  const lied = M.neuesLied();
  lied.titel = "Alle meine Entchen";
  ["klanghoelzer", "triangel"].forEach(function (id) { M.stimmeHinzufuegen(lied, id); });

  const b = M.bausteinHinzufuegen(lied, "Strophe", 10);
  const melodie = "CDEF G.G. AAAA G... AAAA G... FFFF E.E. DDDD C...".replace(/ /g, "");
  const takte = [
    "Al-le mei-ne|0 1 2 3", "Ent-chen|0 2", "schwim-men auf dem|0 1 2 3", "See,|0",
    "schwim-men auf dem|0 1 2 3", "See,|0", "Köpf-chen in das|0 1 2 3", "Was-ser,|0 2",
    "Schwänz-chen in die|0 1 2 3", "Höh.|0"
  ];
  const silben = [];
  takte.forEach(function (takt, t) {
    const teile = takt.split("|");
    const orte = teile[1].split(" ").map(Number);
    M.silbenAusText(teile[0], 4).forEach(function (s, i) {
      const silbe = { text: s.text, position: t * 4 + orte[i] };
      if (i === 0 && [2, 4, 6, 8].includes(t)) silbe.neueZeile = true;
      silben.push(silbe);
    });
  });
  b.texte[0].silben = silben;

  const stimme = lied.stimmen.map(function (s) { return b.zellen[s.id]; });
  Array.from(melodie).forEach(function (ton, i) {
    stimme[0][i].anschlag = ton === "." ? null : ton;
    stimme[1][i].anschlag = i % 2 === 0;
  });
  [4, 12, 20, 28, 36].forEach(function (i) {
    stimme[2][i].anschlag = true;
    if (i < 36) stimme[2][i + 3].stopp = true;
  });
  M.ablaufHinzufuegen(lied, b.id);
  return lied;
};
