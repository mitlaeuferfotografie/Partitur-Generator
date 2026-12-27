// Oberfläche: Editor, Kästchen-Eingabe, Text verschieben, Import, Tafel.
(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };

  let lied = M.autosaveLaden() || M.neuesLied();
  const partitur = $("partitur");

  // --- Verlauf (Rückgängig) und Neuzeichnen --------------------------------------

  let stand = JSON.stringify(lied);
  let undo = [];
  let redo = [];

  // Zeigt eine Änderung an, ohne sie schon in den Verlauf zu schreiben (z. B. beim Tippen).
  function zeigen() {
    const leer = !lied.bausteine.length;
    $("start").hidden = !leer;
    $("werkzeuge").hidden = leer;
    partitur.parentElement.hidden = leer;
    ["btn-speichern", "btn-drucken", "btn-animation", "btn-tafel"].forEach(function (id) { $(id).disabled = !lied.ablauf.length; });
    if (!leer) PG.Render.renderPartitur(lied, partitur, { interaktiv: true });
    const hatBoomwhacker = lied.stimmen.some(M.istBoomwhacker);
    $("toene").hidden = $("btn-halbtoene").hidden = !hatBoomwhacker;
    M.autosave(JSON.stringify(lied));
  }

  function fertig() {
    const neu = JSON.stringify(lied);
    if (neu !== stand) {
      undo.push(stand);
      if (undo.length > 100) undo.shift();
      redo = [];
      stand = neu;
    }
    zeigen();
    editorPlanen();
  }

  function verlauf(von, nach) {
    if (!von.length) return;
    nach.push(stand);
    stand = von.pop();
    lied = JSON.parse(stand);
    zeigen();
    editorPlanen();
  }

  function ersetzen(neuesLied, text) {
    lied = neuesLied;
    fertig();
    window.scrollTo(0, 0);
    if (text) melden(text);
  }

  let meldungsUhr = 0;
  function melden(text) {
    $("meldung").textContent = text;
    $("meldung").hidden = false;
    clearTimeout(meldungsUhr);
    meldungsUhr = setTimeout(function () { $("meldung").hidden = true; }, 4000);
  }

  // Die Editor-Listen werden erst neu gebaut, wenn kein Klick mehr läuft. Sonst
  // verschwände der Knopf unter dem Finger, sobald ein Textfeld verlassen wird.
  let zeigerUnten = false;
  let editorFaellig = false;
  function editorPlanen() {
    editorFaellig = true;
    if (!zeigerUnten) setTimeout(editorWennFaellig, 0);
  }
  function editorWennFaellig() {
    if (!editorFaellig || zeigerUnten) return;
    editorFaellig = false;
    const aktiv = document.activeElement && document.activeElement.dataset.fokus;
    renderEditor();
    const ziel = aktiv && document.querySelector('[data-fokus="' + CSS.escape(aktiv) + '"]');
    if (ziel) ziel.focus({ preventScroll: true });
  }
  window.addEventListener("pointerdown", function () { zeigerUnten = true; }, true);
  ["pointerup", "pointercancel"].forEach(function (art) {
    window.addEventListener(art, function () {
      zeigerUnten = false;
      setTimeout(editorWennFaellig, 0);
    }, true);
  });

  // --- Editor ----------------------------------------------------------------------

  function knopf(text, titel, aktion, gesperrt) {
    const b = el("button", "knopf knopf-klein", text);
    b.type = "button";
    b.title = titel;
    if (text.length < 3) b.setAttribute("aria-label", titel);
    b.disabled = !!gesperrt;
    b.addEventListener("click", aktion);
    return b;
  }

  function eingabe(art, wert, name, fokus, beiAenderung) {
    const e = el(art === "textarea" ? "textarea" : "input");
    if (art !== "textarea") e.type = art;
    e.value = wert;
    e.setAttribute("aria-label", name);
    e.dataset.fokus = fokus;
    e.addEventListener("change", function () { beiAenderung(e.value); fertig(); });
    return e;
  }

  function auswahl(optionen, wert, name, fokus, beiAenderung) {
    const s = el("select");
    optionen.forEach(function (o) { s.add(new Option(o[1], o[0])); });
    s.value = wert;
    s.setAttribute("aria-label", name);
    s.dataset.fokus = fokus;
    s.addEventListener("change", function () { beiAenderung(s.value); fertig(); });
    return s;
  }

  function zeile() {
    const z = el("div", "zeile");
    z.append.apply(z, arguments);
    return z;
  }

  function renderEditor() {
    $("lied-titel").value = lied.titel;
    $("lied-taktart").value = lied.taktart;
    $("lied-zeile").value = lied.takteProZeile;
    $("lied-ansicht").value = lied.ansicht;
    $("lied-tonname").checked = lied.tonnameAnzeigen;
    $("lied-neue-zeile").checked = lied.abschnittNeueZeile;
    const auftakt = $("lied-auftakt");
    auftakt.replaceChildren();
    for (let i = 0; i < M.viertelProTakt(lied.taktart); i++) {
      auftakt.add(new Option(i === 0 ? "keiner" : i === 1 ? "1 Schlag" : i + " Schläge", i));
    }
    auftakt.value = lied.auftaktBaustein ? lied.auftaktBaustein.laengeViertel : 0;
    $("feld-auftakt-text").hidden = !lied.auftaktBaustein;
    if (lied.auftaktBaustein) $("lied-auftakt-text").value = M.textAlsString(lied.auftaktBaustein, 0);

    $("stimmen-liste").replaceChildren.apply($("stimmen-liste"), lied.stimmen.map(stimmenEintrag));
    $("btn-stimme-neu").disabled = lied.stimmen.length >= PG.MAX_STIMMEN;
    $("bausteine-liste").replaceChildren.apply($("bausteine-liste"), lied.bausteine.map(bausteinEintrag));
    $("ablauf-liste").replaceChildren.apply($("ablauf-liste"), lied.ablauf.map(ablaufEintrag));
    $("ablauf-neu").replaceChildren.apply($("ablauf-neu"), lied.bausteine.map(function (b) {
      return knopf("+ " + b.name, b.name + " an den Ablauf anhängen", function () { M.ablaufHinzufuegen(lied, b.id); fertig(); });
    }));
    $("btn-zurueck").disabled = !undo.length;
    $("btn-vor").disabled = !redo.length;
  }

  function stimmenEintrag(s) {
    const e = el("div", "eintrag");
    const bild = el("img");
    bild.src = "assets/instrumente/" + PG.instrumentById(s.instrument).symbol;
    bild.alt = "";
    const instrument = auswahl(PG.INSTRUMENTE.map(function (i) { return [i.id, i.name]; }), s.instrument, "Instrument", "instr-" + s.id,
      function (wert) { M.instrumentSetzen(lied, s, wert); });
    const weg = knopf("✕", "Stimme entfernen", function () {
      M.stimmeEntfernen(lied, s.id);
      fertig();
      melden("Stimme entfernt. Mit „Rückgängig“ kommt sie zurück.");
    }, lied.stimmen.length === 1);
    e.appendChild(zeile(bild, instrument, weg));
    const name = eingabe("text", s.name, "Name der Stimme", "name-" + s.id, function (wert) {
      s.name = wert.trim() || PG.instrumentById(s.instrument).name;
    });
    const zweite = zeile(name);
    if (!M.istBoomwhacker(s)) {
      zweite.appendChild(auswahl([["punkt", "● Punktklang"], ["schwebe", "○ Schwebeklang"], ["bewegung", "∿ Bewegungsklang"]],
        s.klangart, "Klangart", "klang-" + s.id, function (wert) { s.klangart = wert; }));
    }
    e.appendChild(zweite);
    return e;
  }

  function bausteinEintrag(b) {
    const e = el("div", "eintrag baustein");
    const laenge = eingabe("number", b.laengeTakte, "Länge in Takten", "laenge-" + b.id, function (wert) {
      M.bausteinLaengeSetzen(lied, b, parseInt(wert, 10));
    });
    laenge.min = 1;
    laenge.max = PG.MAX_TAKTE;
    laenge.className = "schmal";
    e.appendChild(zeile(
      eingabe("text", b.name, "Name des Bausteins", "bname-" + b.id, function (wert) { b.name = wert.trim() || b.typ; }),
      laenge, "Takte",
      knopf("⧉", "Baustein kopieren (für eine abweichende Begleitung)", function () {
        const kopie = M.bausteinDuplizieren(lied, b.id);
        M.ablaufHinzufuegen(lied, kopie.id);
        fertig();
        melden("Kopie angelegt und ans Ende des Ablaufs gesetzt.");
      }),
      knopf("✕", "Baustein löschen", function () {
        M.bausteinEntfernen(lied, b.id);
        fertig();
        melden("Baustein gelöscht. Mit „Rückgängig“ kommt er zurück.");
      })
    ));

    b.texte.forEach(function (t, i) {
      const kasten = el("div", "textkasten");
      kasten.appendChild(zeile(
        eingabe("text", t.label, "Name des Textes", "label-" + b.id + i, function (wert) { t.label = wert; }),
        knopf("Neu verteilen", "Silben wieder gleichmäßig über die Kästchen verteilen", function () { M.textNeuVerteilen(b, i); fertig(); }),
        knopf("✕", "Text entfernen", function () { M.textEntfernen(lied, b, i); fertig(); })
      ));
      const feld = eingabe("textarea", M.textAlsString(b, i), "Liedtext", "text-" + b.id + i, function (wert) { M.textSetzen(b, i, wert); });
      feld.placeholder = "Liedtext, Silben mit Bindestrich trennen: Al-le mei-ne Ent-chen";
      kasten.appendChild(feld);
      e.appendChild(kasten);
    });
    e.appendChild(knopf("+ Textstrophe", "Weiteren Text zur selben Begleitung hinzufügen", function () { M.textHinzufuegen(b); fertig(); }));
    return e;
  }

  function ablaufEintrag(a, i) {
    const b = M.bausteinVon(lied, a.bausteinId);
    const li = el("li", "zeile");
    li.appendChild(el("span", "name", (i + 1) + ". " + b.name));
    if (b.texte.length) {
      const optionen = b.texte.map(function (t, n) { return [n, t.label]; }).concat([["", "ohne Text"]]);
      li.appendChild(auswahl(optionen, a.textIndex == null ? "" : a.textIndex, "Text", "ablauf-" + a.id, function (wert) {
        a.textIndex = wert === "" ? null : Number(wert);
      }));
    }
    li.append(
      knopf("↑", "Nach oben", function () { M.ablaufVerschieben(lied, a.id, -1); fertig(); }, i === 0),
      knopf("↓", "Nach unten", function () { M.ablaufVerschieben(lied, a.id, 1); fertig(); }, i === lied.ablauf.length - 1),
      knopf("✕", "Aus dem Ablauf nehmen", function () { M.ablaufEntfernen(lied, a.id); fertig(); })
    );
    return li;
  }

  $("lied-titel").addEventListener("input", function () { lied.titel = this.value; zeigen(); });
  $("lied-titel").addEventListener("change", fertig);
  $("lied-taktart").addEventListener("change", function () { M.taktartSetzen(lied, this.value); fertig(); });
  $("lied-auftakt").addEventListener("change", function () { M.auftaktSetzen(lied, Number(this.value)); fertig(); });
  $("lied-auftakt-text").addEventListener("change", function () { M.textSetzen(lied.auftaktBaustein, 0, this.value); fertig(); });
  $("lied-zeile").addEventListener("change", function () { lied.takteProZeile = Number(this.value); fertig(); });
  $("lied-ansicht").addEventListener("change", function () { lied.ansicht = this.value; fertig(); });
  $("lied-tonname").addEventListener("change", function () { lied.tonnameAnzeigen = this.checked; fertig(); });
  $("lied-neue-zeile").addEventListener("change", function () { lied.abschnittNeueZeile = this.checked; fertig(); });
  $("btn-stimme-neu").addEventListener("click", function () {
    const frei = ["klanghoelzer", "triangel", "boomwhacker"].find(function (id) {
      return !lied.stimmen.some(function (s) { return s.instrument === id; });
    });
    M.stimmeHinzufuegen(lied, frei || "boomwhacker");
    fertig();
  });
  PG.TYPEN.forEach(function (t) { $("neu-typ").add(new Option(t)); });
  $("neu-typ").value = "Strophe";
  $("btn-baustein-neu").addEventListener("click", function () {
    const laenge = Math.min(PG.MAX_TAKTE, Math.max(1, parseInt($("neu-laenge").value, 10) || 4));
    M.ablaufHinzufuegen(lied, M.bausteinHinzufuegen(lied, $("neu-typ").value, laenge).id);
    fertig();
  });
  $("btn-zurueck").addEventListener("click", function () { verlauf(undo, redo); });
  $("btn-vor").addEventListener("click", function () { verlauf(redo, undo); });

  // --- Menü 1–4 ----------------------------------------------------------------------

  function menue(offen) {
    $("editor").hidden = !offen;
    $("btn-menue").setAttribute("aria-expanded", String(offen));
    try { localStorage.setItem("partitur-generator:editor-offen", offen ? "1" : "0"); } catch (e) { /* nur Komfort */ }
  }
  $("btn-menue").addEventListener("click", function () { menue($("editor").hidden); });
  try { menue(localStorage.getItem("partitur-generator:editor-offen") === "1"); } catch (e) { /* bleibt zu */ }

  // --- Datei und Start ------------------------------------------------------------------

  function beispiel() { ersetzen(PG.beispielLied()); }
  $("btn-speichern").addEventListener("click", function () { M.liedDownload(lied); });
  ["btn-oeffnen", "start-oeffnen"].forEach(function (id) {
    $(id).addEventListener("click", function () { $("datei-oeffnen").click(); });
  });
  $("datei-oeffnen").addEventListener("change", function () {
    const datei = this.files[0];
    this.value = "";
    if (!datei) return;
    datei.text().then(function (text) {
      ersetzen(M.liedAusJSON(text), "„" + datei.name + "“ geöffnet.");
    }).catch(function () {
      melden("Diese Datei ist keine Partitur aus dem Partitur-Generator.");
    });
  });
  $("start-beispiel").addEventListener("click", beispiel);
  $("start-leer").addEventListener("click", function () {
    M.ablaufHinzufuegen(lied, M.bausteinHinzufuegen(lied, "Strophe", 4).id);
    fertig();
    menue(true);
    $("lied-titel").focus();
  });
  $("btn-neu").addEventListener("click", function () { ersetzen(M.neuesLied(), "Neues Lied. Das alte holt „Strg+Z“ zurück."); });
  $("btn-drucken").addEventListener("click", function () { PG.Print.oeffnen(lied); });

  // --- Kästchen füllen --------------------------------------------------------------------

  let ton = "C";
  let radieren = false;
  let halbtoene = false;

  function renderToene() {
    const reihe = PG.NOTENREIHE.filter(function (n) { return halbtoene || !n.includes("#"); });
    $("toene").replaceChildren.apply($("toene"), reihe.map(function (n) {
      const b = el("button", "tonknopf", PG.NOTENNAMEN[n]);
      const farbe = PG.BOOMWHACKER_FARBEN[n];
      b.type = "button";
      b.style.background = farbe;
      b.style.color = PG.Render.schriftfarbe(farbe);
      b.setAttribute("aria-pressed", String(!radieren && n === ton));
      b.addEventListener("click", function () { ton = n; radieren = false; renderToene(); });
      return b;
    }));
    $("btn-radierer").setAttribute("aria-pressed", String(radieren));
    $("btn-halbtoene").setAttribute("aria-pressed", String(halbtoene));
  }
  $("btn-radierer").addEventListener("click", function () { radieren = !radieren; renderToene(); });
  $("btn-halbtoene").addEventListener("click", function () { halbtoene = !halbtoene; renderToene(); });

  function zelleVon(e) {
    const zellen = M.bausteinVon(lied, e.dataset.baustein).zellen[e.dataset.stimme];
    return { zellen: zellen, index: Number(e.dataset.schlag), stimme: lied.stimmen.find(function (s) { return s.id === e.dataset.stimme; }) };
  }

  // Was ein Tipp auf dieses Kästchen bewirkt. Beim Wischen gilt derselbe Wert für alle weiteren.
  function neuerWert(ziel) {
    const z = ziel.zellen[ziel.index];
    const leer = { anschlag: null, stopp: false };
    if (radieren) return leer;
    if (M.istBoomwhacker(ziel.stimme)) return z.anschlag === ton ? leer : { anschlag: ton, stopp: false };
    if (!M.klingtNach(ziel.stimme)) return { anschlag: !z.anschlag, stopp: false };
    if (z.stopp) return leer;
    if (!z.anschlag) return { anschlag: true, stopp: false };
    // Zweiter Tipp: Stopp, aber nur wenn davor etwas klingt, das man abdämpfen kann.
    const davor = M.bloecke(ziel.zellen).some(function (b) { return b.ende === ziel.index && !b.gedaempft; });
    return davor ? { anschlag: false, stopp: true } : leer;
  }

  let malen = null;
  let ziehen = null;

  function anmalen(e) {
    const ziel = zelleVon(e);
    if (!malen.wert) malen.wert = neuerWert(ziel);
    ziel.zellen[ziel.index] = Object.assign({}, malen.wert);
    e.classList.add("gemalt");
    malen.gemalt = true;
  }

  partitur.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || document.body.classList.contains("tafel")) return;
    const silbe = e.target.closest(".silbe");
    if (silbe) {
      e.preventDefault();
      const reihe = silbe.parentElement;
      ziehen = {
        e: silbe, x: e.clientX, links: parseFloat(silbe.style.left),
        proPixel: 100 / reihe.clientWidth, spalten: Number(reihe.dataset.spalten), delta: 0
      };
      silbe.classList.add("gezogen");
      return;
    }
    const zelle = e.target.closest(".zelle");
    if (zelle) malen = { start: zelle, letzte: zelle, stimme: zelle.dataset.stimme, wert: null, gemalt: false };
  });

  window.addEventListener("pointermove", function (e) {
    if (ziehen) {
      ziehen.delta = (e.clientX - ziehen.x) * ziehen.proPixel;
      ziehen.e.style.left = ziehen.links + ziehen.delta + "%";
      return;
    }
    if (!malen) return;
    const unter = document.elementFromPoint(e.clientX, e.clientY);
    const zelle = unter && unter.closest("#partitur .zelle");
    if (!zelle || zelle === malen.letzte || zelle.dataset.stimme !== malen.stimme) return;
    if (!malen.gemalt) anmalen(malen.start);
    // Bei schnellem Wischen auch die übersprungenen Kästchen füllen.
    const reihe = Array.from(partitur.querySelectorAll('.zelle[data-stimme="' + CSS.escape(malen.stimme) + '"]'));
    const von = reihe.indexOf(malen.letzte), bis = reihe.indexOf(zelle);
    const gleicheZeile = malen.letzte.parentElement === zelle.parentElement;
    malen.letzte = zelle;
    if (gleicheZeile) reihe.slice(Math.min(von, bis), Math.max(von, bis) + 1).forEach(anmalen);
    else anmalen(zelle);
  });

  window.addEventListener("pointerup", function () {
    if (ziehen) {
      const d = ziehen.e.dataset;
      const b = M.bausteinVon(lied, d.baustein);
      const alt = b.texte[d.text].silben[d.silbe].position;
      M.silbePositionSetzen(b, Number(d.text), Number(d.silbe), alt + ziehen.delta / 100 * ziehen.spalten);
      ziehen = null;
      fertig();
    } else if (malen) {
      if (!malen.gemalt) anmalen(malen.start);
      malen = null;
      fertig();
    }
  });
  window.addEventListener("pointercancel", function () {
    const gemalt = malen && malen.gemalt;
    malen = null;
    if (ziehen) { ziehen = null; zeigen(); }
    if (gemalt) fertig();
  });

  // --- Begleitmuster ----------------------------------------------------------------------------

  partitur.addEventListener("click", function (e) {
    const kopf = e.target.closest("button.instrument");
    if (!kopf) return;
    const b = M.bausteinVon(lied, kopf.dataset.baustein);
    const s = lied.stimmen.find(function (x) { return x.id === kopf.dataset.stimme; });
    const vpt = M.viertelProTakt(lied.taktart);
    const muster = {
      2: [["Schlag 1", [0]], ["Schlag 2", [1]]],
      3: [["Schlag 1", [0]], ["Schlag 2 + 3", [1, 2]]],
      4: [["Schlag 1", [0]], ["Schlag 1 + 3", [0, 2]], ["Schlag 2 + 4", [1, 3]]]
    }[vpt].concat([["Jeder Schlag", [0, 1, 2, 3]]]);
    const kasten = $("muster");
    const titel = b.name + ": " + s.name + (M.istBoomwhacker(s) ? " mit Ton " + PG.NOTENNAMEN[ton] : "");
    const reihe = el("div", "knopfreihe");
    function wahl(text, aktion) {
      reihe.appendChild(knopf(text, text, function () { aktion(); kasten.hidden = true; fertig(); }));
    }
    muster.forEach(function (m) {
      wahl(m[0], function () { M.musterSetzen(lied, b, s.id, m[1], M.istBoomwhacker(s) ? ton : true); });
    });
    wahl("Ersten Takt überall wiederholen", function () { M.ersterTaktAufAlle(lied, b, s.id); });
    wahl("Leeren", function () { M.musterSetzen(lied, b, s.id, [], null); });
    kasten.replaceChildren(el("p", null, titel), reihe);
    const r = kopf.getBoundingClientRect();
    kasten.style.left = r.left + window.scrollX + "px";
    kasten.style.top = r.bottom + window.scrollY + 4 + "px";
    kasten.hidden = false;
    reihe.firstChild.focus({ preventScroll: true });
    kasten.scrollIntoView({ block: "nearest" });
  });
  window.addEventListener("pointerdown", function (e) {
    if (!e.target.closest("#muster")) $("muster").hidden = true;
  });

  // --- Lied einfügen ----------------------------------------------------------------------------------

  const dialog = $("dialog-import");
  for (let i = -5; i <= 6; i++) {
    $("import-transponieren").add(new Option(i === 0 ? "wie im Original" : (i > 0 ? "+" : "−") + Math.abs(i) + (Math.abs(i) === 1 ? " Halbton" : " Halbtöne"), i, i === 0, i === 0));
  }

  let importMusik = null; // { datei, zeiten }: kommt aus „Aus Musikdatei“ und hält die Animation synchron

  function importOeffnen(musik) {
    importMusik = musik && musik.datei ? musik : null;
    if (importMusik) {
      $("import-text").value = musik.text;
      $("import-titel").value = musik.titel;
      $("import-taktart").value = musik.taktart;
      $("import-transponieren").value = "0";
    }
    $("import-hinweis").textContent = importMusik
      ? "Diese Akkorde stammen aus der Aufnahme. Unter jede Akkordzeile kannst du den Liedtext schreiben (Silben mit Bindestrich trennen). Lass die Anzahl der Takte gleich, dann läuft die Animation synchron zur Musik."
      : $("import-hinweis").dataset.text;
    dialog.returnValue = "";
    importVorschau();
    dialog.showModal();
    $("import-text").focus();
    $("import-text").setSelectionRange(0, 0);
    $("import-text").scrollTop = 0;
  }

  function importErgebnis() {
    return PG.Import.bauen($("import-text").value, {
      titel: $("import-titel").value.trim(),
      taktart: $("import-taktart").value,
      takteProZeile: Number($("import-takte").value),
      stimmen: $("import-stimmen").value,
      rhythmus: $("import-rhythmus").value,
      transponieren: Number($("import-transponieren").value)
    });
  }

  function importVorschau() {
    const kasten = $("import-vorschau");
    const e = importErgebnis();
    kasten.replaceChildren();
    $("import-ok").disabled = !e.uebersicht.length;
    $("import-titel").placeholder = e.lied.titel;
    if (!e.uebersicht.length) return;
    kasten.appendChild(el("strong", null, "Das wird daraus:"));
    const liste = el("ol");
    e.uebersicht.forEach(function (a) { liste.appendChild(el("li", null, a.name + ", " + a.takte + (a.takte === 1 ? " Takt" : " Takte"))); });
    kasten.appendChild(liste);
    if (!e.toene.length) {
      kasten.appendChild(el("span", null, "Keine Akkorde gefunden. Die Kästchen bleiben leer."));
      return;
    }
    kasten.appendChild(el("strong", null, "Benötigte Boomwhackers:"));
    const toene = el("div", "tonliste");
    e.toene.forEach(function (n) {
      const chip = el("span", null, PG.NOTENNAMEN[n]);
      chip.style.background = PG.BOOMWHACKER_FARBEN[n];
      chip.style.color = PG.Render.schriftfarbe(PG.BOOMWHACKER_FARBEN[n]);
      toene.appendChild(chip);
    });
    kasten.appendChild(toene);
  }

  ["btn-import", "start-import"].forEach(function (id) {
    $(id).addEventListener("click", function () { importOeffnen(null); });
  });
  dialog.addEventListener("input", importVorschau);
  dialog.addEventListener("close", function () {
    if (dialog.returnValue !== "ok") return;
    const neu = importErgebnis().lied;
    if (importMusik && importMusik.zeiten.length > 1) {
      Object.assign(neu.animation, { quelle: "datei", dateiname: importMusik.datei.name },
        PG.Analyse.synchron(importMusik.zeiten, M.viertelProTakt(neu.taktart)));
      PG.Animation.musikMerken(importMusik.datei);
    }
    ersetzen(neu, "Partitur erstellt. Mit „Rückgängig“ kommt das vorige Lied zurück.");
    $("import-text").value = "";
    $("import-titel").value = "";
  });

  // --- Tafel: seitenweise, ohne Bedienelemente -----------------------------------------------------------

  let seiten = [];
  let seite = 0;
  let ruheUhr = 0;
  const leiste = $("tafel-leiste");
  const inTafel = function () { return document.body.classList.contains("tafel"); };

  function seitenBauen() {
    const kopf = partitur.querySelector(".partitur-kopf");
    const systeme = Array.from(partitur.querySelectorAll(".system"));
    [kopf].concat(systeme).forEach(function (s) { s.hidden = false; });
    PG.Render.passeTextAn(partitur);
    const platz = window.innerHeight * 0.95;
    const hoehe = function (e) { return e.offsetHeight + parseFloat(getComputedStyle(e).marginBottom); };
    seiten = [[kopf]];
    let belegt = hoehe(kopf);
    systeme.forEach(function (s) {
      const h = hoehe(s);
      const aktuelle = seiten[seiten.length - 1];
      if (belegt + h > platz && aktuelle.some(function (x) { return x !== kopf; })) {
        seiten.push([]);
        belegt = 0;
      }
      seiten[seiten.length - 1].push(s);
      belegt += h;
    });
    blaettern(0);
  }

  function blaettern(richtung) {
    seite = Math.min(seiten.length - 1, Math.max(0, seite + richtung));
    seiten.forEach(function (inhalt, i) { inhalt.forEach(function (e) { e.hidden = i !== seite; }); });
    $("tafel-seite").textContent = (seite + 1) + " / " + seiten.length;
    $("tafel-zurueck").disabled = seite === 0;
    $("tafel-vor").disabled = seite === seiten.length - 1;
  }

  function leisteZeigen() {
    leiste.classList.remove("ruht");
    clearTimeout(ruheUhr);
    ruheUhr = setTimeout(function () { leiste.classList.add("ruht"); }, 3000);
  }

  function tafelAn() {
    document.body.classList.add("tafel");
    $("meldung").hidden = true;
    leiste.hidden = false;
    seite = 0;
    seitenBauen();
    leisteZeigen();
    // Ohne Vollbildrecht (z. B. in einer Vorschau) füllt die Tafel einfach das Fenster.
    document.documentElement.requestFullscreen().catch(function () {});
  }
  function tafelAus() {
    if (!inTafel()) return;
    document.body.classList.remove("tafel");
    leiste.hidden = true;
    if (document.fullscreenElement) document.exitFullscreen();
    zeigen();
  }
  $("btn-tafel").addEventListener("click", tafelAn);
  $("tafel-ende").addEventListener("click", tafelAus);
  $("tafel-vor").addEventListener("click", function () { blaettern(1); });
  $("tafel-zurueck").addEventListener("click", function () { blaettern(-1); });
  document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement) tafelAus(); });
  window.addEventListener("pointermove", function () { if (inTafel()) leisteZeigen(); });
  partitur.parentElement.addEventListener("click", function (e) {
    if (inTafel()) blaettern(e.clientX > window.innerWidth / 2 ? 1 : -1);
  });

  let groesseUhr = 0;
  window.addEventListener("resize", function () {
    clearTimeout(groesseUhr);
    groesseUhr = setTimeout(function () {
      if (inTafel()) seitenBauen();
      else if (lied.bausteine.length) PG.Render.passeTextAn(partitur);
    }, 100);
  });

  window.addEventListener("keydown", function (e) {
    if (inTafel()) {
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) blaettern(1);
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) blaettern(-1);
      else if (e.key === "Escape") tafelAus();
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === "Escape") $("muster").hidden = true;
    const imText = e.target.closest && e.target.closest("input, textarea, dialog");
    if (!(e.ctrlKey || e.metaKey) || imText) return;
    const taste = e.key.toLowerCase();
    if (taste === "z" && !e.shiftKey) verlauf(undo, redo);
    else if (taste === "y" || (taste === "z" && e.shiftKey)) verlauf(redo, undo);
    else return;
    e.preventDefault();
  });

  // --- Start ------------------------------------------------------------------------------------------------

  PG.App = { lied: function () { return lied; }, fertig: fertig, melden: melden, importOeffnen: importOeffnen };
  renderToene();
  renderEditor();
  zeigen();
})();
