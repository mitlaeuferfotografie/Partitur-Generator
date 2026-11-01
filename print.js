// Druck-Dialog: Auswahl Gesamtpartitur oder Einzelstimme(n), dann
// Browser-Druck (liefert über "Als PDF speichern" automatisch den Export).
window.PG = window.PG || {};

(function () {
  var dialog, stimmenAuswahlDiv, btnStart, btnAbbrechen;
  var aktuellesLied = null;

  function init() {
    dialog = document.getElementById("druck-dialog");
    stimmenAuswahlDiv = document.getElementById("druck-stimmen-auswahl");
    btnStart = document.getElementById("btn-druck-start");
    btnAbbrechen = document.getElementById("btn-druck-abbrechen");

    btnStart.addEventListener("click", starteDruck);
    btnAbbrechen.addEventListener("click", schliesseDialog);
    window.addEventListener("afterprint", function () {
      if (window.PG.App) window.PG.App.render();
    });
  }

  function oeffnenDialog(lied) {
    aktuellesLied = lied;
    stimmenAuswahlDiv.innerHTML = "";
    lied.stimmen.forEach(function (s, i) {
      var label = document.createElement("label");
      label.className = "checkbox-feld";
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = s.id;
      cb.checked = (i === 0);
      cb.className = "druck-stimme-checkbox";
      label.appendChild(cb);
      label.appendChild(document.createTextNode(" " + s.name));
      stimmenAuswahlDiv.appendChild(label);
    });
    dialog.hidden = false;
  }

  function schliesseDialog() {
    dialog.hidden = true;
  }

  function starteDruck() {
    var umfang = document.querySelector('input[name="druck-umfang"]:checked').value;
    var stimmenFilter = null;
    if (umfang === "einzel") {
      stimmenFilter = Array.prototype.slice.call(document.querySelectorAll(".druck-stimme-checkbox:checked"))
        .map(function (cb) { return cb.value; });
      if (!stimmenFilter.length) {
        alert("Bitte mindestens eine Stimme auswählen.");
        return;
      }
    }
    var blass = document.getElementById("druck-blass").checked;
    var container = document.getElementById("partitur-container");
    window.PG.Render.renderPartitur(aktuellesLied, container, {
      stimmenFilter: stimmenFilter,
      blasseStimmen: blass
    });
    schliesseDialog();
    window.setTimeout(function () {
      window.print();
    }, 50);
  }

  document.addEventListener("DOMContentLoaded", init);

  window.PG.Print = { oeffnenDialog: oeffnenDialog };
})();
