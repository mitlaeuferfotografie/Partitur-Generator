// Druck-Dialog. Gedruckt wird ein eigenes, sonst unsichtbares Blatt, damit die
// Ansicht am Bildschirm unberührt bleibt.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };
  const dialog = $("dialog-druck");
  const blatt = $("druckblatt");
  const seite = document.head.appendChild(el("style"));
  let lied = null;
  let vorbereitet = false;

  function haken(ziel, wert, text, aus) {
    const label = el("label", "haken");
    const box = el("input");
    box.type = "checkbox";
    box.value = wert;
    box.checked = !aus;
    label.append(box, text);
    ziel.appendChild(label);
  }

  function gewaehlt(ziel) {
    return Array.from(ziel.querySelectorAll("input:checked"), function (b) { return b.value; });
  }

  function vorbereiten(opt) {
    const titel = (lied.titel || "Partitur").replace(/[\\"\n<]/g, " ");
    seite.textContent = "@page { size: A4 landscape; margin: 12mm 12mm 14mm;" +
      " @bottom-left { content: \"" + titel + "\"; font: 9pt system-ui; color: #55637a; }" +
      " @bottom-right { content: \"Seite \" counter(page) \" von \" counter(pages); font: 9pt system-ui; color: #55637a; } }";
    PG.Render.renderPartitur(lied, blatt, opt);
    vorbereitet = true;
  }

  function oeffnen(aktuellesLied) {
    lied = aktuellesLied;
    $("druck-stimmen").replaceChildren();
    $("druck-abschnitte").replaceChildren();
    lied.stimmen.forEach(function (s) { haken($("druck-stimmen"), s.id, s.name, s.aus); });
    lied.bausteine.filter(function (b) {
      return lied.ablauf.some(function (a) { return a.bausteinId === b.id; });
    }).forEach(function (b) { haken($("druck-abschnitte"), b.id, b.name); });
    $("druck-ansicht").value = lied.ansicht;
    $("druck-melodie").parentElement.hidden = !PG.Notenzeile.sichtbar(lied);
    $("druck-melodie").checked = false;
    pruefen();
    dialog.returnValue = "";
    dialog.showModal();
  }

  function pruefen() {
    const stimmen = gewaehlt($("druck-stimmen"));
    $("druck-ok").disabled = !stimmen.length || !gewaehlt($("druck-abschnitte")).length;
    $("druck-blass").disabled = stimmen.length === lied.stimmen.length;
  }

  dialog.addEventListener("change", pruefen);
  dialog.addEventListener("close", function () {
    if (dialog.returnValue !== "ok") return;
    const stimmen = gewaehlt($("druck-stimmen"));
    const abschnitte = gewaehlt($("druck-abschnitte"));
    const alleAbschnitte = $("druck-abschnitte").querySelectorAll("input").length === abschnitte.length;
    vorbereiten({
      ansicht: $("druck-ansicht").value,
      stimmenFilter: stimmen.length < lied.stimmen.length ? stimmen : null,
      blass: $("druck-blass").checked,
      nurBausteine: alleAbschnitte ? null : abschnitte,
      grau: $("druck-grau").checked,
      melodie: $("druck-melodie").checked
    });
    // Erst drucken, wenn die Instrumentensymbole geladen sind.
    Promise.all(Array.from(blatt.querySelectorAll("img"), function (b) { return b.decode().catch(function () {}); }))
      .then(function () { window.print(); });
  });

  // Strg+P ohne Dialog druckt die Partitur so, wie sie eingestellt ist.
  window.addEventListener("beforeprint", function () {
    if (vorbereitet) return;
    lied = PG.App.lied();
    vorbereiten({});
  });
  window.addEventListener("afterprint", function () {
    vorbereitet = false;
    blatt.replaceChildren();
  });

  PG.Print = { oeffnen: oeffnen, vorbereiten: vorbereiten };
})();
