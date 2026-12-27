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

  const SEITE = { breite: 273, hoehe: 184 }; // bedruckbare Fläche in mm: A4 quer ohne Ränder
  const MELODIE = "melodie-zeile";

  // Was gedruckt wird. einzeln: jede Stimme bekommt ein eigenes Blatt.
  function einstellungen() {
    const noten = $("druck-art").value === "noten", stimmen = gewaehlt($("druck-stimmen")), abschnitte = gewaehlt($("druck-abschnitte"));
    const alle = $("druck-abschnitte").querySelectorAll("input").length === abschnitte.length;
    return {
      stimmen: stimmen.filter(function (id) { return id !== MELODIE; }), melodie: stimmen.includes(MELODIE), einzeln: $("druck-blaetter").value === "einzeln",
      takteProZeile: Number($("druck-zeile").value), ansicht: $("druck-wdh").checked ? "kompakt" : "ausgeschrieben", nurBausteine: alle ? null : abschnitte,
      echteNoten: noten, bunt: noten && $("druck-bunt").checked, grau: !noten && $("druck-grau").checked,
      blass: !noten && $("druck-blass").checked
    };
  }

  function bauen(ziel, e) {
    ziel.replaceChildren();
    const gemeinsam = { ansicht: e.ansicht, takteProZeile: e.takteProZeile, nurBausteine: e.nurBausteine, echteNoten: e.echteNoten, bunt: e.bunt, grau: e.grau };
    const blaetter = !e.einzeln
      // Ohne Kästchen-Stimmen bliebe nur die Notenzeile übrig, sie wird dann als Notenseite gedruckt.
      ? [{ stimmenFilter: e.stimmen, blass: e.blass, melodie: e.melodie, echteNoten: e.echteNoten || !e.stimmen.length }]
      : (e.melodie ? [{ stimmenFilter: [], melodie: true, echteNoten: true, zusatz: "Melodie" }] : []).concat(e.stimmen.map(function (id) {
          return { stimmenFilter: [id], zusatz: lied.stimmen.find(function (s) { return s.id === id; }).name };
        }));
    blaetter.forEach(function (b) {
      PG.Render.renderPartitur(lied, ziel.appendChild(el("article", "partitur")), Object.assign({}, gemeinsam, b));
    });
  }

  function seitenZaehlen(ziel) {
    return Array.from(ziel.children).reduce(function (summe, blatt) {
      const platz = blatt.clientWidth * SEITE.hoehe / SEITE.breite;
      let seiten = 1, belegt = 0;
      Array.from(blatt.children).forEach(function (teil) {
        if (belegt + teil.offsetHeight > platz) { seiten += 1; belegt = 0; }
        belegt += teil.offsetHeight + parseFloat(getComputedStyle(teil).marginBottom);
      });
      return summe + seiten;
    }, 0);
  }

  function seiteEinrichten() {
    const titel = (lied.titel || "Partitur").replace(/[\\"\n<]/g, " ");
    seite.textContent = "@page { size: A4 landscape; margin: 12mm 12mm 14mm;" +
      " @bottom-left { content: \"" + titel + "\"; font: 9pt system-ui; color: #55637a; }" +
      " @bottom-right { content: \"Seite \" counter(page) \" von \" counter(pages); font: 9pt system-ui; color: #55637a; } }";
    vorbereitet = true;
  }

  function oeffnen(aktuellesLied) {
    lied = aktuellesLied;
    $("druck-stimmen").replaceChildren();
    $("druck-abschnitte").replaceChildren();
    if (PG.Notenzeile.sichtbar(lied)) haken($("druck-stimmen"), MELODIE, "Melodie (Notenzeile, für dich)", $("druck-art").value !== "noten");
    lied.stimmen.forEach(function (s) { haken($("druck-stimmen"), s.id, s.name, s.aus); });
    lied.bausteine.filter(function (b) {
      return lied.ablauf.some(function (a) { return a.bausteinId === b.id; });
    }).forEach(function (b) { haken($("druck-abschnitte"), b.id, b.name); });
    $("druck-zeile").value = lied.takteProZeile;
    dialog.returnValue = "";
    dialog.showModal();
    zeigen();
  }

  function zeigen() {
    const e = einstellungen(), vorschau = $("druck-vorschau");
    const mehrfach = lied.bausteine.some(function (b) { return lied.ablauf.filter(function (a) { return a.bausteinId === b.id; }).length > 1; });
    $("druck-wdh-feld").hidden = !mehrfach;
    $("druck-grau").parentElement.hidden = e.echteNoten;
    $("druck-bunt").parentElement.hidden = !e.echteNoten;
    $("druck-blass").parentElement.hidden = e.echteNoten || e.einzeln;
    $("druck-blass").disabled = e.stimmen.length === lied.stimmen.length;
    const leer = !e.stimmen.length && !e.melodie || !gewaehlt($("druck-abschnitte")).length;
    $("druck-ok").disabled = leer;
    if (leer) {
      vorschau.replaceChildren();
      $("druck-seiten").textContent = "Wähle mindestens eine Stimme und einen Abschnitt.";
      return;
    }
    let ausgeschrieben = 0;
    if (mehrfach && e.ansicht === "kompakt") {
      bauen(vorschau, Object.assign({}, e, { ansicht: "ausgeschrieben" }));
      ausgeschrieben = seitenZaehlen(vorschau);
    }
    bauen(vorschau, e);
    const n = seitenZaehlen(vorschau);
    $("druck-seiten").textContent = "Etwa " + n + (n === 1 ? " Seite" : " Seiten") + " A4 quer" + (ausgeschrieben > n ? ", ausgeschrieben wären es " + ausgeschrieben : "");
  }

  $("druck-art").addEventListener("change", function () {
    const m = $("druck-stimmen").querySelector("[value='" + MELODIE + "']");
    if (m) m.checked = this.value === "noten"; // in echten Noten gehört die Melodie dazu, im Kinderblatt nicht
  });
  dialog.addEventListener("change", zeigen);
  dialog.addEventListener("close", function () {
    $("druck-vorschau").replaceChildren();
    if (dialog.returnValue !== "ok") return;
    seiteEinrichten();
    bauen(blatt, einstellungen());
    // Erst drucken, wenn die Instrumentensymbole geladen sind.
    Promise.all(Array.from(blatt.querySelectorAll("img"), function (b) { return b.decode().catch(function () {}); }))
      .then(function () { window.print(); });
  });

  // Strg+P ohne Dialog druckt die Partitur so, wie sie eingestellt ist.
  const SEITENTITEL = document.title;
  window.addEventListener("beforeprint", function () {
    if (!vorbereitet) {
      lied = PG.App.lied();
      seiteEinrichten();
      blatt.replaceChildren(el("article", "partitur"));
      PG.Render.renderPartitur(lied, blatt.firstChild, {});
    }
    if (lied.titel) document.title = lied.titel; // so heißt dann auch die PDF-Datei
  });
  window.addEventListener("afterprint", function () {
    vorbereitet = false;
    document.title = SEITENTITEL;
    blatt.replaceChildren();
  });

  PG.Print = { oeffnen: oeffnen };
})();
