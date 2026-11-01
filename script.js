// UI-Verdrahtung: Editor-Formulare, Kästchen-Eingabe, Text-Drag, Tafel-Vollbild.
(function () {
  "use strict";
  var M = window.PG.Model;
  var lied = normalisieren(M.autosaveLaden()) || M.neuesLied();

  function normalisieren(geladen) {
    if (!geladen) return null;
    if (geladen.tonnameAnzeigen == null) geladen.tonnameAnzeigen = true;
    if (!geladen.ansicht) geladen.ansicht = "ausgeschrieben";
    M.syncZellen(geladen);
    return geladen;
  }

  function findBaustein(id) {
    if (lied.auftaktBaustein && lied.auftaktBaustein.id === id) return lied.auftaktBaustein;
    return lied.bausteine.find(function (b) { return b.id === id; });
  }

  // --- DOM-Referenzen -----------------------------------------------
  var elTitel = document.getElementById("lied-titel");
  var elTaktart = document.getElementById("lied-taktart");
  var elAuftakt = document.getElementById("lied-auftakt");
  var elTonname = document.getElementById("lied-tonname");
  var elAnsicht = document.getElementById("lied-ansicht");
  var elStimmenListe = document.getElementById("stimmen-liste");
  var elBausteineListe = document.getElementById("bausteine-liste");
  var elAblaufListe = document.getElementById("ablauf-liste");
  var elAblaufAuswahl = document.getElementById("ablauf-baustein-auswahl");
  var elPartitur = document.getElementById("partitur-container");
  var elPalette = document.getElementById("boomwhacker-palette");

  // --- Rendering der Editor-Panels -------------------------------------

  function render() {
    elTitel.value = lied.titel || "";
    elTaktart.value = lied.taktart;
    elAuftakt.value = lied.auftakt ? lied.auftakt.viertel : 0;
    elTonname.checked = !!lied.tonnameAnzeigen;
    elAnsicht.value = lied.ansicht;

    renderStimmen();
    renderBausteine();
    renderAblauf();
    window.PG.Render.renderPartitur(lied, elPartitur, {});
    M.autosave(lied);
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function renderStimmen() {
    elStimmenListe.innerHTML = "";
    lied.stimmen.forEach(function (s) {
      var zeile = el("div", "stimme-zeile");

      var nameInput = document.createElement("input");
      nameInput.type = "text";
      nameInput.value = s.name;
      nameInput.className = "stimme-name-input";
      nameInput.addEventListener("change", function () {
        s.name = nameInput.value || s.name;
        render();
      });

      var instrSelect = document.createElement("select");
      window.PG.INSTRUMENTE.forEach(function (i) {
        var o = document.createElement("option");
        o.value = i.id; o.textContent = i.name;
        if (i.id === s.instrument) o.selected = true;
        instrSelect.appendChild(o);
      });
      instrSelect.addEventListener("change", function () {
        M.stimmeInstrumentAendern(lied, s.id, instrSelect.value);
        render();
      });

      var klangartSelect = document.createElement("select");
      [["punkt", "Punktklang ●"], ["schwebe", "Schwebeklang ○"], ["bewegung", "Bewegungsklang ∿"]].forEach(function (p) {
        var o = document.createElement("option");
        o.value = p[0]; o.textContent = p[1];
        if (p[0] === s.klangart) o.selected = true;
        klangartSelect.appendChild(o);
      });
      var instrInfo = window.PG.instrumentById(s.instrument);
      klangartSelect.disabled = !!(instrInfo && instrInfo.istBoomwhacker);
      klangartSelect.addEventListener("change", function () {
        s.klangart = klangartSelect.value;
        render();
      });

      var entfernenBtn = document.createElement("button");
      entfernenBtn.type = "button";
      entfernenBtn.textContent = "✕";
      entfernenBtn.title = "Stimme entfernen";
      entfernenBtn.disabled = lied.stimmen.length <= 1;
      entfernenBtn.addEventListener("click", function () {
        if (confirm("Stimme \"" + s.name + "\" wirklich entfernen?")) {
          M.stimmeEntfernen(lied, s.id);
          render();
        }
      });

      zeile.appendChild(instrSelect);
      zeile.appendChild(nameInput);
      zeile.appendChild(klangartSelect);
      zeile.appendChild(entfernenBtn);
      elStimmenListe.appendChild(zeile);
    });

    document.getElementById("btn-stimme-hinzufuegen").disabled = lied.stimmen.length >= M.MAX_STIMMEN;
  }

  function renderBausteine() {
    elBausteineListe.innerHTML = "";
    lied.bausteine.forEach(function (b) {
      elBausteineListe.appendChild(baustandZeile(b));
    });

    elAblaufAuswahl.innerHTML = "";
    lied.bausteine.forEach(function (b) {
      var o = document.createElement("option");
      o.value = b.id;
      o.textContent = b.typ + " (" + b.laengeTakte + " Takte)";
      elAblaufAuswahl.appendChild(o);
    });
  }

  function baustandZeile(b) {
    var box = el("div", "baustein-box");
    var kopf = el("div", "baustein-kopf");
    kopf.appendChild(el("strong", null, b.typ));

    var laengeInput = document.createElement("input");
    laengeInput.type = "number";
    laengeInput.min = "1";
    laengeInput.max = "32";
    laengeInput.value = b.laengeTakte;
    laengeInput.className = "baustein-laenge-input";
    laengeInput.title = "Länge in Takten";
    laengeInput.addEventListener("change", function () {
      var v = parseInt(laengeInput.value, 10) || 1;
      M.baustandLaengeAendern(lied, b, v);
      render();
    });
    kopf.appendChild(laengeInput);
    kopf.appendChild(el("span", "baustein-laenge-label", "Takte"));

    var duplizierenBtn = document.createElement("button");
    duplizierenBtn.type = "button";
    duplizierenBtn.textContent = "⧉ Duplizieren";
    duplizierenBtn.addEventListener("click", function () {
      M.baustandDuplizieren(lied, b.id);
      render();
    });
    kopf.appendChild(duplizierenBtn);

    var entfernenBtn = document.createElement("button");
    entfernenBtn.type = "button";
    entfernenBtn.textContent = "✕ Löschen";
    entfernenBtn.addEventListener("click", function () {
      if (confirm("Baustein \"" + b.typ + "\" wirklich löschen? Er wird auch aus dem Ablauf entfernt.")) {
        M.baustandEntfernen(lied, b.id);
        render();
      }
    });
    kopf.appendChild(entfernenBtn);
    box.appendChild(kopf);

    var texteBox = el("div", "baustein-texte");
    b.texte.forEach(function (t, textIndex) {
      texteBox.appendChild(textZeile(b, t, textIndex));
    });
    var textHinzuBtn = document.createElement("button");
    textHinzuBtn.type = "button";
    textHinzuBtn.textContent = "+ Strophe/Text";
    textHinzuBtn.addEventListener("click", function () {
      M.baustandTextHinzufuegen(b, "Strophe " + (b.texte.length + 1), "");
      render();
    });
    texteBox.appendChild(textHinzuBtn);
    box.appendChild(texteBox);

    return box;
  }

  function textZeile(baustein, t, textIndex) {
    var zeile = el("div", "text-zeile");
    var labelInput = document.createElement("input");
    labelInput.type = "text";
    labelInput.className = "text-label-input";
    labelInput.value = t.label;
    labelInput.addEventListener("change", function () {
      t.label = labelInput.value || t.label;
      render();
    });

    var textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "text-inhalt-input";
    textInput.value = M.baustandTextAlsString(baustein, textIndex);
    textInput.placeholder = "Text eingeben (Wörter per Leerzeichen, Silben per Bindestrich)";
    textInput.addEventListener("change", function () {
      M.baustandTextAktualisieren(baustein, textIndex, textInput.value);
      render();
    });

    var entfernenBtn = document.createElement("button");
    entfernenBtn.type = "button";
    entfernenBtn.textContent = "✕";
    entfernenBtn.addEventListener("click", function () {
      M.baustandTextEntfernen(baustein, textIndex);
      render();
    });

    zeile.appendChild(labelInput);
    zeile.appendChild(textInput);
    zeile.appendChild(entfernenBtn);
    return zeile;
  }

  function renderAblauf() {
    elAblaufListe.innerHTML = "";
    lied.ablauf.forEach(function (eintrag, idx) {
      var b = findBaustein(eintrag.bausteinId);
      if (!b) return;
      var zeile = el("div", "ablauf-zeile");
      zeile.appendChild(el("span", "ablauf-typ", b.typ));

      var textSelect = document.createElement("select");
      var keinOption = document.createElement("option");
      keinOption.value = "";
      keinOption.textContent = "— kein Text —";
      textSelect.appendChild(keinOption);
      b.texte.forEach(function (t, i) {
        var o = document.createElement("option");
        o.value = String(i);
        o.textContent = t.label;
        if (eintrag.textIndex === i) o.selected = true;
        textSelect.appendChild(o);
      });
      if (eintrag.textIndex == null) keinOption.selected = true;
      textSelect.addEventListener("change", function () {
        eintrag.textIndex = textSelect.value === "" ? null : parseInt(textSelect.value, 10);
        render();
      });
      zeile.appendChild(textSelect);

      var hoch = document.createElement("button");
      hoch.type = "button"; hoch.textContent = "↑";
      hoch.disabled = idx === 0;
      hoch.addEventListener("click", function () { M.ablaufVerschieben(lied, eintrag.id, -1); render(); });

      var runter = document.createElement("button");
      runter.type = "button"; runter.textContent = "↓";
      runter.disabled = idx === lied.ablauf.length - 1;
      runter.addEventListener("click", function () { M.ablaufVerschieben(lied, eintrag.id, 1); render(); });

      var entfernen = document.createElement("button");
      entfernen.type = "button"; entfernen.textContent = "✕";
      entfernen.addEventListener("click", function () { M.ablaufEntfernen(lied, eintrag.id); render(); });

      zeile.appendChild(hoch);
      zeile.appendChild(runter);
      zeile.appendChild(entfernen);
      elAblaufListe.appendChild(zeile);
    });
  }

  // --- Toolbar-Events -----------------------------------------------

  elTitel.addEventListener("change", function () { lied.titel = elTitel.value; render(); });
  elTaktart.addEventListener("change", function () { M.taktartAendern(lied, elTaktart.value); render(); });
  elAuftakt.addEventListener("change", function () {
    var v = parseInt(elAuftakt.value, 10) || 0;
    M.auftaktSetzen(lied, v);
    render();
  });
  elTonname.addEventListener("change", function () { lied.tonnameAnzeigen = elTonname.checked; render(); });
  elAnsicht.addEventListener("change", function () { lied.ansicht = elAnsicht.value; render(); });

  document.getElementById("btn-stimme-hinzufuegen").addEventListener("click", function () {
    M.stimmeHinzufuegen(lied, "boomwhacker");
    render();
  });

  document.getElementById("btn-baustein-hinzufuegen").addEventListener("click", function () {
    var typ = document.getElementById("neuer-baustein-typ").value;
    var laenge = parseInt(document.getElementById("neuer-baustein-laenge").value, 10) || 1;
    var hatText = document.getElementById("neuer-baustein-text").checked;
    M.baustandHinzufuegen(lied, typ, laenge, hatText);
    render();
  });

  document.getElementById("btn-ablauf-hinzufuegen").addEventListener("click", function () {
    var bausteinId = elAblaufAuswahl.value;
    if (!bausteinId) return;
    var b = findBaustein(bausteinId);
    M.ablaufHinzufuegen(lied, bausteinId, b && b.texte.length ? 0 : null);
    render();
  });

  document.getElementById("btn-speichern").addEventListener("click", function () {
    M.liedDownload(lied);
  });

  document.getElementById("btn-laden").addEventListener("click", function () {
    document.getElementById("datei-laden").click();
  });
  document.getElementById("datei-laden").addEventListener("change", function (e) {
    var datei = e.target.files[0];
    if (!datei) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        lied = normalisieren(M.liedAusJSON(reader.result));
        render();
      } catch (err) {
        alert("Datei konnte nicht geladen werden: " + err.message);
      }
    };
    reader.readAsText(datei);
    e.target.value = "";
  });

  document.getElementById("btn-beispiel").addEventListener("click", function () {
    fetch("beispiel-lied.json").then(function (r) { return r.text(); }).then(function (text) {
      lied = normalisieren(M.liedAusJSON(text));
      render();
    }).catch(function () {
      alert("Beispiel konnte nicht geladen werden.");
    });
  });

  document.getElementById("btn-drucken").addEventListener("click", function () {
    window.PG.Print.oeffnenDialog(lied);
  });

  document.getElementById("btn-tafel").addEventListener("click", function () {
    var ziel = document.getElementById("panel-partitur");
    if (ziel.requestFullscreen) ziel.requestFullscreen();
    document.body.classList.add("tafel-modus");
  });
  document.addEventListener("fullscreenchange", function () {
    if (!document.fullscreenElement) document.body.classList.remove("tafel-modus");
  });

  // --- Kästchen-Eingabe -----------------------------------------------

  function zelleVon(stimmeId, bausteinId, viertel) {
    var b = findBaustein(bausteinId);
    if (!b) return null;
    var arr = b.zellen[stimmeId];
    return arr ? arr[viertel] : null;
  }

  elPartitur.addEventListener("click", function (e) {
    var stoppSchalter = e.target.closest(".stopp-schalter");
    var kaestchen = e.target.closest(".kaestchen");
    if (!kaestchen) return;
    var stimmeId = kaestchen.dataset.stimmeId;
    var bausteinId = kaestchen.dataset.bausteinId;
    var viertel = parseInt(kaestchen.dataset.viertel, 10);
    var zelle = zelleVon(stimmeId, bausteinId, viertel);
    if (!zelle) return;
    var stimme = lied.stimmen.find(function (s) { return s.id === stimmeId; });

    if (stoppSchalter) {
      zelle.stopp = !zelle.stopp;
      render();
      return;
    }

    var instr = window.PG.instrumentById(stimme.instrument);
    if (instr && instr.istBoomwhacker) {
      zeigePalette(kaestchen, zelle);
    } else {
      zelle.anschlag = !zelle.anschlag;
      if (!zelle.anschlag) zelle.stopp = false;
      render();
    }
  });

  function zeigePalette(kaestchen, zelle) {
    elPalette.innerHTML = "";
    window.PG.NOTENREIHE.forEach(function (note) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "palette-schwatch";
      btn.style.background = window.PG.BOOMWHACKER_FARBEN[note];
      btn.title = window.PG.NOTENNAMEN[note];
      btn.textContent = window.PG.NOTENNAMEN[note];
      btn.addEventListener("click", function () {
        zelle.anschlag = note;
        elPalette.hidden = true;
        render();
      });
      elPalette.appendChild(btn);
    });
    var leerenBtn = document.createElement("button");
    leerenBtn.type = "button";
    leerenBtn.className = "palette-leeren";
    leerenBtn.textContent = "Leeren (Pause)";
    leerenBtn.addEventListener("click", function () {
      zelle.anschlag = null;
      elPalette.hidden = true;
      render();
    });
    elPalette.appendChild(leerenBtn);

    var rect = kaestchen.getBoundingClientRect();
    elPalette.style.top = (rect.bottom + window.scrollY + 4) + "px";
    elPalette.style.left = (rect.left + window.scrollX) + "px";
    elPalette.hidden = false;
  }

  document.addEventListener("click", function (e) {
    if (elPalette.hidden) return;
    if (elPalette.contains(e.target) || e.target.closest(".kaestchen")) return;
    elPalette.hidden = true;
  });

  // --- Text-Silben verschieben -----------------------------------------

  var drag = null;
  elPartitur.addEventListener("pointerdown", function (e) {
    var silbe = e.target.closest(".silbe");
    if (!silbe) return;
    drag = {
      el: silbe,
      startX: e.clientX,
      startLeft: parseFloat(silbe.style.left) || 0,
      bausteinId: silbe.dataset.bausteinId,
      textIndex: parseInt(silbe.dataset.textIndex, 10),
      silbeIndex: parseInt(silbe.dataset.silbeIndex, 10),
      bausteinOriginPx: parseFloat(silbe.dataset.bausteinOriginPx) || 0
    };
    silbe.classList.add("silbe-wird-gezogen");
    e.preventDefault();
  });
  document.addEventListener("pointermove", function (e) {
    if (!drag) return;
    var deltaX = e.clientX - drag.startX;
    drag.el.style.left = (drag.startLeft + deltaX) + "px";
  });
  document.addEventListener("pointerup", function () {
    if (!drag) return;
    var finalLeft = parseFloat(drag.el.style.left) || 0;
    var neuePosition = (finalLeft - drag.bausteinOriginPx) / window.PG.Render.VIERTEL_BREITE;
    var baustein = findBaustein(drag.bausteinId);
    if (baustein) {
      M.silbePositionSetzen(baustein, drag.textIndex, drag.silbeIndex, neuePosition);
    }
    drag = null;
    render();
  });

  // --- Start -----------------------------------------------------------

  window.PG.App = { render: render, getLied: function () { return lied; } };
  render();
})();
