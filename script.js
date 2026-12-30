// Oberfläche: Editor, Kästchen-Eingabe, Text verschieben, Import, Tafel.
(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };

  let lied = M.autosaveLaden() || M.neuesLied();
  const GERICHTET = "In diesem Lied steckten noch falsche Akkorde aus einer früheren Version. Sie sind jetzt neu aus der Melodie bestimmt.";
  let bearbeiten = false;
  let daheim = false; // Startseite aufgerufen, obwohl schon ein Lied da ist
  const partitur = $("partitur");

  // Vorlieben gelten für dieses Gerät, nicht für das Lied.
  function vorliebe(name, wert) {
    try {
      if (wert === undefined) return localStorage.getItem("partitur-generator:" + name);
      localStorage.setItem("partitur-generator:" + name, wert);
    } catch (e) { /* privater Modus: Vorliebe gilt nur bis zum Schließen */ }
    return null;
  }
  let hoerbar = vorliebe("hoeren") !== "nein";
  let spalteZu = vorliebe("spalte") === "zu";

  // --- Verlauf (Rückgängig) und Neuzeichnen --------------------------------------

  let stand = JSON.stringify(lied);
  let undo = [];
  let redo = [];

  let fassung = 0; // zählt jede Änderung am Lied

  // Zeigt eine Änderung an, ohne sie schon in den Verlauf zu schreiben (z. B. beim Tippen).
  function zeigen() {
    fassung += 1;
    const leer = daheim || !lied.bausteine.length;
    $("start").hidden = !leer;
    $("start-weiter").hidden = !daheim;
    if (daheim) $("start-weiter").firstChild.textContent = "Weiter mit " + (lied.titel ? "„" + lied.titel + "“" : "deiner Partitur");
    $("hauptmenue").hidden = leer && !bearbeiten; // die Startseite zeigt alle Wege als Karten
    $("werkzeuge").hidden = leer || !bearbeiten;
    $("editor").hidden = !bearbeiten || (spalteZu && !leer);
    partitur.parentElement.hidden = leer;
    ["btn-speichern", "btn-drucken", "btn-abspielen", "btn-animation", "btn-tafel", "btn-melodiezeile"].forEach(function (id) { $(id).disabled = !lied.ablauf.length; });
    if (!leer) PG.Render.renderPartitur(lied, partitur, { interaktiv: bearbeiten, melodie: true });
    $("btn-melodiezeile").textContent = PG.Notenzeile.sichtbar(lied) ? "Melodie-Zeile ausblenden" : hatMelodie() ? "Melodie-Zeile zeigen" : "Melodie-Zeile anlegen";
    const mitToenen = lied.stimmen.some(M.hatToene);
    $("toene").hidden = $("btn-halbtoene").hidden = !mitToenen;
    $("btn-akkorde").disabled = !mitToenen && lied.stimmen.length >= PG.MAX_STIMMEN;
    renderToene();
    M.autosave(JSON.stringify(lied));
  }

  function fertig() {
    $("meldung").hidden = true; // ihr „Rückgängig“ gälte sonst der falschen Änderung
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
    daheim = false;
    nach.push(stand);
    stand = von.pop();
    lied = JSON.parse(stand);
    zeigen();
    editorPlanen();
  }

  // Ohne Töne gibt es noch nichts zu spielen, dann geht es gleich mit dem Bearbeiten weiter.
  function ersetzen(neuesLied, text, zurueck) {
    PG.Spieler.schliessen();
    daheim = false;
    lied = neuesLied;

    const gefuellt = lied.bausteine.some(function (b) {
      return lied.stimmen.some(function (s) { return b.zellen[s.id].some(function (z) { return z.anschlag; }); });
    });
    fertig();
    modus(lied.bausteine.length > 0 && !gefuellt);
    window.scrollTo(0, 0);
    if (text) melden(text, zurueck);
  }

  function altesPruefen() {
    if (lied.fassung !== 1) return;
    lied.fassung = 2;
    stand = JSON.stringify(lied); // dahin führt „Rückgängig“ zurück, und dabei bleibt es dann
    if (PG.Harmonie.altesRichten(lied)) {
      fertig();
      melden(GERICHTET, true);
    } else zeigen();
  }

  let meldungsUhr = 0;
  // knopfWahl: true = „Rückgängig“ anbieten, sonst [Aufschrift, Aktion]
  function melden(text, knopfWahl) {
    const kasten = $("meldung");
    kasten.textContent = text;
    if (knopfWahl === true) knopfWahl = ["Rückgängig", function () { verlauf(undo, redo); }];
    if (knopfWahl) {
      const b = el("button", null, knopfWahl[0]);
      b.type = "button";
      b.addEventListener("click", function () { kasten.hidden = true; knopfWahl[1](); });
      kasten.appendChild(b);
    }
    kasten.hidden = false;
    clearTimeout(meldungsUhr);
    meldungsUhr = setTimeout(function () { kasten.hidden = true; }, knopfWahl ? 8000 : 4000);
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
    const gruppen = {}; // dritter Eintrag: Überschrift, unter der die Option steht
    optionen.forEach(function (o) {
      if (o[2] && !gruppen[o[2]]) {
        gruppen[o[2]] = el("optgroup");
        gruppen[o[2]].label = o[2];
        s.appendChild(gruppen[o[2]]);
      }
      (gruppen[o[2]] || s).appendChild(new Option(o[1], o[0]));
    });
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

  // Oben, was die App hört und was fast genauso gut passt, darunter alle übrigen Tonarten
  function tonartenZeigen() {
    const H = PG.Harmonie, weitere = H.weitereTonarten(lied);
    const eintrag = function (t) { return new Option(H.TONARTEN[t], t); };
    const gruppe = function (name, toene) {
      const g = el("optgroup");
      g.label = name;
      g.append.apply(g, toene.map(eintrag));
      return g;
    };
    const uebrige = H.TONARTEN.map(function (_, t) { return t; }).filter(function (t) { return !weitere.includes(t); });
    $("lied-tonart").replaceChildren(
      new Option(H.tonartUnbekannt(lied) ? "noch offen" : H.TONARTEN[H.tonartVon(Object.assign({}, lied, { tonart: null }))] + " (automatisch)", ""),
      ...(weitere.length ? [gruppe("Passt auch", weitere), gruppe("Alle anderen", uebrige)] : uebrige.map(eintrag))
    );
  }

  function renderEditor() {
    $("lied-titel").value = lied.titel;
    $("lied-taktart").value = lied.taktart;
    $("lied-zeile").value = lied.takteProZeile;
    tonartenZeigen();
    $("lied-tonart").value = lied.tonart === null ? "" : lied.tonart;
    $("lied-ansicht").value = lied.ansicht;
    $("lied-tonname").checked = lied.tonnameAnzeigen;
    $("lied-neue-zeile").checked = lied.abschnittNeueZeile;
    const auftakt = $("lied-auftakt");
    auftakt.replaceChildren();
    for (let i = 0; i < M.viertelProTakt(lied.taktart); i++) {
      auftakt.add(new Option(i ? M.schlaegeText(lied.taktart, i) : "keiner", i));
    }
    auftakt.value = lied.auftaktBaustein ? lied.auftaktBaustein.laengeViertel : 0;
    $("feld-auftakt-text").hidden = !lied.auftaktBaustein;
    if (lied.auftaktBaustein) $("lied-auftakt-text").value = M.textAlsString(lied.auftaktBaustein, 0);

    $("stimmen-liste").replaceChildren.apply($("stimmen-liste"), lied.stimmen.map(stimmenEintrag));
    $("btn-stimme-neu").disabled = $("btn-melodie").disabled = lied.stimmen.length >= PG.MAX_STIMMEN;
    $("btn-melodie").hidden = !!PG.Harmonie.melodieVon(lied);
    $("bausteine-liste").replaceChildren.apply($("bausteine-liste"), lied.bausteine.map(bausteinEintrag));
    $("ablauf-liste").replaceChildren.apply($("ablauf-liste"), lied.ablauf.map(ablaufEintrag));
    $("ablauf-neu").replaceChildren.apply($("ablauf-neu"), lied.bausteine.map(function (b) {
      return knopf("+ " + b.name, b.name + " an den Ablauf anhängen", function () { M.ablaufHinzufuegen(lied, b.id); fertig(); });
    }));
    $("btn-zurueck").disabled = !undo.length;
    $("btn-vor").disabled = !redo.length;
  }

  function hakenFeld(text, an, fokus, beiAenderung, gesperrt) {
    const label = el("label", "haken"), box = el("input");
    box.type = "checkbox";
    box.checked = an;
    box.disabled = !!gesperrt;
    box.dataset.fokus = fokus;
    box.addEventListener("change", function () { beiAenderung(box.checked); fertig(); });
    label.append(box, text);
    return label;
  }

  function rhythmusVorschlagen(s) {
    const name = PG.Rhythmus.vorschlagen(lied, s);
    if (!name) return;
    fertig();
    melden(s.name + ": " + name + ". Noch einmal tippen bringt eine andere Idee.", true);
  }

  function stimmenEintrag(s) {
    const e = el("div", "eintrag");
    const bild = el("img");
    bild.src = "assets/instrumente/" + PG.instrumentById(s.instrument).symbol;
    bild.alt = "";
    const instrument = auswahl(PG.INSTRUMENTE.map(function (i) { return [i.id, i.name, i.melodisch ? "Mit Tönen" : "Rhythmus"]; }), s.instrument, "Instrument", "instr-" + s.id,
      function (wert) { M.instrumentSetzen(lied, s, wert); });
    const weg = knopf("🗑", "Stimme löschen", function () {
      M.stimmeEntfernen(lied, s.id);
      fertig();
      melden("Stimme entfernt.", true);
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
    const sichtbar = lied.stimmen.filter(function (x) { return !x.aus; });
    const schalter = el("div", "schalter");
    schalter.appendChild(hakenFeld("Eingeschaltet", !s.aus, "an-" + s.id, function (an) { if (an) delete s.aus; else s.aus = true; }, !s.aus && sichtbar.length === 1));
    if (M.hatToene(s)) schalter.appendChild(hakenFeld("Melodie", PG.Harmonie.melodieVon(lied) === s, "melodie-" + s.id, function (an) {
      M.melodieSetzen(lied, s, an);
      if (an) PG.Harmonie.altesRichten(lied);
    }));
    e.appendChild(schalter);
    if (!M.hatToene(s)) {
      const vorschlag = knopf("Rhythmus vorschlagen", "Schreibt einen leichten Rhythmus passend zum Lied", function () { rhythmusVorschlagen(s); }, !lied.bausteine.length);
      vorschlag.dataset.fokus = "rhythmus-" + s.id;
      e.appendChild(vorschlag);
    }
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
      eingabe("text", b.name, "Name des Abschnitts", "bname-" + b.id, function (wert) { b.name = wert.trim() || b.typ; }),
      laenge, "Takte",
      knopf("⧉", "Abschnitt kopieren (für eine abweichende Begleitung)", function () {
        const kopie = M.bausteinDuplizieren(lied, b.id);
        M.ablaufHinzufuegen(lied, kopie.id);
        fertig();
        melden("Kopie angelegt und ans Ende gesetzt.");
      }),
      knopf("🗑", "Abschnitt löschen", function () {
        M.bausteinEntfernen(lied, b.id);
        fertig();
        melden("Abschnitt gelöscht.", true);
      })
    ));

    b.texte.forEach(function (t, i) {
      const kasten = el("div", "textkasten");
      kasten.appendChild(zeile(
        eingabe("text", t.label, "Name des Textes", "label-" + b.id + i, function (wert) { t.label = wert; }),
        knopf("Neu verteilen", "Silben wieder gleichmäßig über die Kästchen verteilen", function () { M.textNeuVerteilen(b, i); fertig(); }),
        knopf("🗑", "Text löschen", function () { M.textEntfernen(lied, b, i); fertig(); })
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
      knopf("🗑", "Aus der Reihenfolge nehmen", function () { M.ablaufEntfernen(lied, a.id); fertig(); })
    );
    return li;
  }

  $("lied-titel").addEventListener("input", function () { lied.titel = this.value; zeigen(); });
  $("lied-titel").addEventListener("change", fertig);
  $("lied-taktart").addEventListener("change", function () { M.taktartSetzen(lied, this.value); fertig(); });
  $("lied-tonart").addEventListener("change", function () { lied.tonart = this.value === "" ? null : Number(this.value); fertig(); });
  $("lied-auftakt").addEventListener("change", function () { M.auftaktSetzen(lied, Number(this.value)); fertig(); });
  $("lied-auftakt-text").addEventListener("change", function () { M.textSetzen(lied.auftaktBaustein, 0, this.value); fertig(); });
  $("lied-zeile").addEventListener("change", function () { lied.takteProZeile = Number(this.value); fertig(); });
  $("lied-ansicht").addEventListener("change", function () { lied.ansicht = this.value; fertig(); });
  $("lied-tonname").addEventListener("change", function () { lied.tonnameAnzeigen = this.checked; fertig(); });
  $("lied-neue-zeile").addEventListener("change", function () { lied.abschnittNeueZeile = this.checked; fertig(); });
  $("btn-melodie").addEventListener("click", function () {
    M.melodieHinzufuegen(lied);
    fertig();
    melden("Die Melodiestimme steht ganz oben. Trag dort die Töne ein.");
  });
  $("btn-stimme-neu").addEventListener("click", function () {
    const frei = ["klanghoelzer", "triangel", "boomwhacker"].concat(PG.INSTRUMENTE.map(function (i) { return i.id; })).find(function (id) {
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
  $("btn-text-verteilen").addEventListener("click", function () {
    const text = $("ganzer-text-feld").value;
    if (!lied.ablauf.length) { melden("Leg zuerst einen Abschnitt an, dann hat der Text einen Platz."); return; }
    const r = PG.Liedtext.einsetzen(lied, text);
    if (!r) { melden("Füge zuerst den Liedtext ein."); return; }
    $("ganzer-text-feld").value = "";
    $("ganzer-text").open = false;
    fertig();
    const n = r.fehlt.absaetze;
    melden((r.genau ? "Text eingesetzt." : "Text nach Länge verteilt, bitte prüfen.") +
      (n ? " " + (n === 1 ? "Ein Absatz fand" : n + " Absätze fanden") + " keinen Platz." : r.fehlt.anteil > 0.1 ? " Einige Wörter fanden keinen Platz." : ""), true);
  });
  $("btn-silben").addEventListener("click", function () {
    const n = PG.Silben.trennen(lied);
    if (!n) { melden("Hier gibt es nichts zu trennen."); return; }
    fertig();
    melden((n === 1 ? "Ein Wort" : n + " Wörter") + " getrennt. Stimmt eine Stelle nicht, verschiebe den Bindestrich im Text.", true);
  });
  $("btn-zurueck").addEventListener("click", function () { verlauf(undo, redo); });
  $("btn-vor").addEventListener("click", function () { verlauf(redo, undo); });

  // --- Menü 1–4 ----------------------------------------------------------------------

  // Außerhalb des Bearbeitens ist nur die Partitur zu sehen, und nichts lässt sich versehentlich ändern.
  function modus(an) {
    bearbeiten = an;
    if (an) tonWaehlen();
    document.body.classList.toggle("bearbeiten", an);
    $("btn-menue").setAttribute("aria-pressed", String(an));
    $("btn-menue").textContent = an ? "Fertig" : "Bearbeiten";
    $("muster").hidden = true;
    zeigen();
  }
  $("btn-menue").addEventListener("click", function () { modus(!bearbeiten); });

  function spalteSetzen(zu) {
    spalteZu = zu;
    $("btn-spalte").textContent = zu ? "› Stimmen und Text" : "‹";
    $("btn-spalte").title = zu ? "Seitenspalte zeigen" : "Seitenspalte einklappen, die Partitur wird größer";
    $("btn-spalte").setAttribute("aria-label", zu ? "Stimmen und Text: Seitenspalte zeigen" : "Seitenspalte einklappen");
  }
  $("btn-spalte").addEventListener("click", function () {
    spalteSetzen(!spalteZu);
    vorliebe("spalte", spalteZu ? "zu" : "offen");
    zeigen();
  });
  spalteSetzen(spalteZu);

  $("app-hoeren").checked = hoerbar;
  $("app-hoeren").addEventListener("change", function () {
    hoerbar = this.checked;
    vorliebe("hoeren", hoerbar ? "ja" : "nein");
  });

  document.addEventListener("click", function (e) {
    document.querySelectorAll(".menue[open]").forEach(function (m) {
      if (!m.contains(e.target) || e.target.closest(".menue-liste button")) m.open = false;
    });
  });
  document.addEventListener("keydown", function (e) {
    const offen = e.key === "Escape" && document.querySelector(".menue[open]");
    if (!offen) return;
    offen.open = false;
    offen.querySelector("summary").focus();
  });

  // --- Datei und Start ------------------------------------------------------------------

  // Das Lied bleibt dabei, wie es ist, und liegt auf der Startseite als erste Karte bereit.
  function startseite(an) {
    if (an && !lied.bausteine.length) { window.scrollTo(0, 0); return; }
    PG.Spieler.schliessen();
    $("meldung").hidden = true; // ihr „Rückgängig“ gehört zur Partitur
    daheim = an;
    modus(false);
    if (!an) PG.Render.passeTextAn(partitur); // das Fenster kann inzwischen anders groß sein
    window.scrollTo(0, 0);
  }
  ["btn-start", "btn-startseite"].forEach(function (id) { $(id).addEventListener("click", function () { startseite(true); }); });
  $("start-weiter").addEventListener("click", function () { startseite(false); });

  function beispiel() {
    const ersetzt = lied.bausteine.length > 0;
    ersetzen(PG.beispielLied(), ersetzt ? "Beispiel geöffnet." : "", true);
  }
  $("btn-speichern").addEventListener("click", function () { M.liedDownload(lied); });
  ["btn-oeffnen", "start-oeffnen"].forEach(function (id) {
    $(id).addEventListener("click", function () { $("datei-oeffnen").click(); });
  });
  $("datei-oeffnen").addEventListener("change", function () {
    const datei = this.files[0];
    this.value = "";
    if (!datei) return;
    datei.text().then(function (text) {
      ersetzen(M.liedAusJSON(text), "„" + datei.name + "“ geöffnet.", true);
      altesPruefen();
    }).catch(function () {
      melden("Diese Datei ist keine Partitur aus dem Partitur-Generator.");
    });
  });
  ["btn-beispiel", "start-beispiel"].forEach(function (id) { $(id).addEventListener("click", beispiel); });
  ["btn-neu", "start-leer"].forEach(function (id) {
    $(id).addEventListener("click", function () {
      const ersetzt = lied.bausteine.length > 0, neu = M.neuesLied();
      spalteSetzen(false); // dort stehen Titel und Stimmen, die jetzt dran sind
      M.ablaufHinzufuegen(neu, M.bausteinHinzufuegen(neu, "Strophe", 4).id);
      ersetzen(neu, ersetzt ? "Neues, leeres Lied." : "", true);
      $("lied-titel").focus();
    });
  });
  $("btn-drucken").addEventListener("click", function () { PG.Print.oeffnen(lied); });

  // --- Kästchen füllen --------------------------------------------------------------------

  let ton = "C";
  let radieren = false;
  let alleToene = false; // sonst nur die Töne, die im Lied vorkommen

  function benutzteToene() {
    const benutzt = new Set();
    lied.bausteine.concat(lied.auftaktBaustein || []).forEach(function (b) {
      lied.stimmen.forEach(function (s) { b.zellen[s.id].forEach(function (z) { M.toeneVon(z).forEach(function (t) { benutzt.add(t); }); }); });
    });
    return benutzt;
  }
  function tonWaehlen() {
    const benutzt = benutzteToene();
    if (benutzt.size && !benutzt.has(ton)) ton = PG.NOTENREIHE.find(function (n) { return benutzt.has(n); });
  }

  function tonNehmen(n) {
    ton = n;
    radieren = false;
    renderToene();
    hoeren(lied.stimmen.find(M.hatToene), { anschlag: n });
  }

  // Buchstabe = Ton mit diesem Namen. Töne aus dem Lied zuerst, nochmal drücken wechselt z. B. von E zu E♭.
  function tonZurTaste(taste) {
    const tonart = PG.Harmonie.tonartVon(lied), benutzt = benutzteToene();
    const passend = function (b) {
      return PG.NOTENREIHE.filter(function (n) { return PG.Harmonie.tonname(n, tonart)[0].toUpperCase() === b; });
    };
    let wahl = passend(taste);
    if (!wahl.length && taste === "B") wahl = passend("H"); // in Kreuz-Tonarten gibt es kein B
    wahl = wahl.filter(function (n) { return benutzt.has(n); }).concat(wahl.filter(function (n) { return !benutzt.has(n); }));
    return wahl.length ? wahl[(wahl.indexOf(ton) + 1) % wahl.length] : null;
  }

  function hoeren(stimme, wert) {
    if (!hoerbar || !stimme || !wert.anschlag) return;
    PG.Animation.vorspielen(stimme, M.toeneVon(wert));
  }

  function renderToene() {
    const tonart = PG.Harmonie.tonartVon(lied);
    const benutzt = benutzteToene();
    const reihe = PG.NOTENREIHE.filter(function (n) { 
      return alleToene || n === ton || (benutzt.size ? benutzt.has(n) : !n.includes("#"));
    });
    $("toene").replaceChildren.apply($("toene"), reihe.map(function (n) {
      const b = el("button", "tonknopf", PG.Harmonie.tonname(n, tonart));
      const farbe = PG.BOOMWHACKER_FARBEN[n];
      b.type = "button";
      b.style.background = farbe;
      b.style.color = PG.Render.schriftfarbe(farbe);
      b.setAttribute("aria-pressed", String(!radieren && n === ton));
      b.title = "Taste " + b.textContent[0].toUpperCase();
      b.addEventListener("click", function () { tonNehmen(n); });
      return b;
    }));
    $("btn-radierer").setAttribute("aria-pressed", String(radieren));
    $("btn-halbtoene").setAttribute("aria-expanded", String(alleToene));
    $("btn-halbtoene").textContent = alleToene ? "weniger Töne" : "weitere Töne";
  }
  $("btn-radierer").addEventListener("click", function () { radieren = !radieren; renderToene(); });
  $("btn-halbtoene").addEventListener("click", function () { alleToene = !alleToene; renderToene(); });

  function zelleVon(e) {
    const zellen = M.bausteinVon(lied, e.dataset.baustein).zellen[e.dataset.stimme];
    return { zellen: zellen, index: Number(e.dataset.schlag), stimme: lied.stimmen.find(function (s) { return s.id === e.dataset.stimme; }) };
  }

  // Was ein Tipp auf dieses Kästchen bewirkt. Beim Wischen gilt derselbe Wert für alle weiteren.
  function neuerWert(ziel) {
    const z = ziel.zellen[ziel.index];
    const leer = { anschlag: null, stopp: false };
    if (radieren) return leer;
    const wert = M.hatToene(ziel.stimme) ? ton : true;
    if (!M.klingtNach(ziel.stimme)) return z.anschlag === wert ? leer : { anschlag: wert, stopp: false };
    if (z.stopp) return leer;
    if (z.anschlag !== wert) return { anschlag: wert, stopp: false };
    // Zweiter Tipp: Stopp, aber nur wenn davor etwas klingt, das man abdämpfen kann.
    const davor = M.bloecke(ziel.zellen).some(function (b) { return b.ende === ziel.index && !b.gedaempft; });
    return davor ? { anschlag: false, stopp: true } : leer;
  }

  let malen = null;
  let ziehen = null;

  function anmalen(e) {
    const ziel = zelleVon(e);
    ziel.zellen[ziel.index] = Object.assign({}, malen.wert);
    e.classList.add("gemalt");
    PG.Render.vorschau(e, ziel.stimme, malen.wert, lied);
    malen.gemalt = true;
    einmalHoeren(ziel.stimme);
  }
  function einmalHoeren(stimme) {
    if (!malen.gehoert) hoeren(stimme, malen.wert);
    malen.gehoert = true;
  }

  // Der Ton, der in diesem Kästchen klingt, auch wenn er schon früher angeschlagen wurde
  function klingenderTon(ziel) {
    const block = M.klingtNach(ziel.stimme) && M.bloecke(ziel.zellen).find(function (b) { return b.start <= ziel.index && ziel.index < b.ende; });
    return M.toeneVon(ziel.zellen[block ? block.start : ziel.index])[0];
  }
  function tonAufnehmen(n) {
    malenAbbrechen();
    tonNehmen(n);
    melden("Ton " + PG.Harmonie.tonname(n, PG.Harmonie.tonartVon(lied)) + " ausgewählt.");
  }
  function malenAbbrechen() {
    if (!malen) return;
    clearTimeout(malen.uhr);
    malen = null;
    zeigen();
  }

  partitur.addEventListener("contextmenu", function (e) {
    const zelle = bearbeiten && e.target.closest(".zelle");
    if (!zelle) return;
    e.preventDefault();
    if (malen && malen.gemalt) return;
    const n = klingenderTon(zelleVon(zelle));
    if (n && (n !== ton || radieren)) tonAufnehmen(n);
  });

  partitur.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 || document.body.classList.contains("tafel")) return;
    if (!bearbeiten) {
      if (e.target.closest(".zelle, .silbe, .instrument")) melden("Zum Ändern erst „Bearbeiten“ einschalten.", ["Bearbeiten", function () { modus(true); }]);
      return;
    }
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
    if (!zelle || malen) return;
    const ziel = zelleVon(zelle);
    malen = { start: zelle, letzte: zelle, stimme: zelle.dataset.stimme, wert: neuerWert(ziel), gemalt: false, gehoert: false, uhr: 0 };
    zelle.classList.add("gemalt");
    // Mit dem Finger könnte es noch ein Rollen der Seite werden, deshalb dort erst der Rahmen.
    if (e.pointerType !== "touch") {
      PG.Render.vorschau(zelle, ziel.stimme, malen.wert, lied);
      einmalHoeren(ziel.stimme);
    }
    const n = klingenderTon(ziel);
    if (n && (n !== ton || radieren)) malen.uhr = setTimeout(function () { tonAufnehmen(n); }, 550);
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
    clearTimeout(malen.uhr);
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
      clearTimeout(malen.uhr);
      if (!malen.gemalt) anmalen(malen.start);
      malen = null;
      fertig();
    }
  });
  window.addEventListener("pointercancel", function () {
    const gemalt = malen && malen.gemalt;
    if (gemalt) malen = null;
    else malenAbbrechen();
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
      4: [["Schlag 1", [0]], ["Schlag 1 + 3", [0, 2]], ["Schlag 2 + 4", [1, 3]]],
      6: [["Schlag 1", [0]], ["Schlag 1 + 4", [0, 3]], ["Schaukeln: 1, 3, 4, 6", [0, 2, 3, 5]]]
    }[vpt].concat([["Jeder Schlag", [0, 1, 2, 3, 4, 5]]]);
    const kasten = $("muster");
    const titel = b.name + ": " + s.name + (M.hatToene(s) ? " mit Ton " + PG.Harmonie.tonname(ton, PG.Harmonie.tonartVon(lied)) : "");
    const reihe = el("div", "knopfreihe");
    function wahl(text, aktion) {
      reihe.appendChild(knopf(text, text, function () { aktion(); kasten.hidden = true; fertig(); }));
    }
    muster.forEach(function (m) {
      wahl(m[0], function () { M.musterSetzen(lied, b, s.id, m[1], M.hatToene(s) ? ton : true); });
    });
    if (!M.hatToene(s)) reihe.appendChild(knopf("Passend zum Lied", "Schreibt einen leichten Rhythmus für das ganze Lied", function () {
      kasten.hidden = true;
      rhythmusVorschlagen(s);
    }));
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
    if (e.target.closest("#muster")) return;
    $("muster").hidden = true;
    partitur.querySelectorAll(".note.gewaehlt").forEach(function (n) { n.classList.remove("gewaehlt"); });
  });

  // --- Melodie-Zeile ----------------------------------------------------------------------------

  function hatMelodie() { return lied.bausteine.some(function (b) { return b.melodie; }); }

  // Kleines Fenster an einem Element; aktionen: [[Aufschrift, Titel, Aktion, gesperrt]]
  function kaestchen(ort, titel, aktionen) {
    const kasten = $("muster"), reihe = el("div", "knopfreihe"), r = ort.getBoundingClientRect();
    aktionen.forEach(function (a) { reihe.appendChild(knopf(a[0], a[1], a[2], a[3])); });
    kasten.replaceChildren(el("p", null, titel), reihe);
    kasten.hidden = false;
    kasten.style.left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - kasten.offsetWidth - 8)) + window.scrollX + "px";
    kasten.style.top = r.bottom + window.scrollY + 6 + "px";
    kasten.scrollIntoView({ block: "nearest" });
    return reihe;
  }

  $("btn-melodiezeile").addEventListener("click", function () {
    if (PG.Notenzeile.sichtbar(lied)) lied.melodieAus = true;
    else {
      delete lied.melodieAus;
      if (!hatMelodie()) {
        lied.bausteine.forEach(function (b) { b.melodie = []; });
        modus(true);
        fertig();
        melden("Tippe in die Notenlinien, um Töne zu setzen. Ein Tipp auf eine Note ändert sie.");
        return;
      }
    }
    fertig();
  });

  function melodieMenue(ort) {
    const zu = function (aktion) { return function () { $("muster").hidden = true; aktion(); }; };
    const leer = !lied.bausteine.some(function (b) { return b.melodie && b.melodie.length; });
    kaestchen(ort, "Melodie-Zeile (nur für dich, nicht auf der Tafel)", [
      [lied.melodieStumm ? "Beim Abspielen mithören" : "Beim Abspielen stumm", "Ton der Melodie-Zeile", zu(function () {
        if (lied.melodieStumm) delete lied.melodieStumm; else lied.melodieStumm = true;
        fertig();
      })],
      ["Als Stimme übernehmen", "Schreibt die Melodie vereinfacht als Stimme in die Partitur", zu(function () {
        PG.Melodie.alsStimme(lied);
        lied.melodieStumm = true; // sonst klänge sie doppelt
        fertig();
        melden("Die Melodie steht jetzt auch als Stimme in der Partitur, auf ganze Schläge vereinfacht.", true);
      }), leer || lied.stimmen.length >= PG.MAX_STIMMEN],
      ["Ausblenden", "Zurückholen: „Bearbeiten“, „Stimmen“, „Melodie-Zeile zeigen“", zu(function () { lied.melodieAus = true; fertig(); })],
      ["Löschen", "Alle Noten der Melodie-Zeile entfernen", zu(function () {
        lied.bausteine.concat(lied.auftaktBaustein || []).forEach(function (b) { delete b.melodie; });
        fertig();
        melden("Melodie-Zeile gelöscht.", true);
      })]
    ]);
  }

  let gewaehlteNote = null; // { b, start }

  function noteHoeren(n) {
    if (hoerbar) PG.Klang.spielen(PG.Klang.werk(), { instrument: "keyboard", toene: [n.ton], dauer: 1, stopp: true, melodie: true }, PG.Klang.werk().ctx.currentTime, 0.5);
  }

  function noteAendern(art) {
    const b = M.bausteinVon(lied, gewaehlteNote.b), nr = b.melodie.findIndex(function (n) { return n.start === gewaehlteNote.start; }), n = b.melodie[nr];
    if (!n) return;
    const danach = b.melodie[nr + 1], platz = (danach ? danach.start : b.laengeViertel) - n.start;
    if (art === "weg") b.melodie.splice(nr, 1);
    if (art === "hoeher") n.ton = Math.min(M.TON_HOCH, n.ton + 1);
    if (art === "tiefer") n.ton = Math.max(M.TON_TIEF, n.ton - 1);
    if (art === "laenger") n.dauer = Math.min(platz, n.dauer + 0.5);
    if (art === "kuerzer") n.dauer = Math.max(0.5, n.dauer - 0.5);
    fertig();
    if (art === "weg") { gewaehlteNote = null; $("muster").hidden = true; return; }
    if (art === "hoeher" || art === "tiefer") noteHoeren(n);
    noteZeigen(art);
  }

  function noteZeigen(zuletzt) {
    const b = M.bausteinVon(lied, gewaehlteNote.b), nr = b.melodie.findIndex(function (n) { return n.start === gewaehlteNote.start; }), n = b.melodie[nr];
    const e = partitur.querySelector('.note[data-baustein="' + CSS.escape(b.id) + '"][data-nr="' + nr + '"]');
    e.classList.add("gewaehlt");
    const lang = M.schlaegeText(lied.taktart, n.dauer);
    const reihe = kaestchen(e, PG.Notenzeile.tonname(n.ton, PG.Harmonie.tonartVon(lied)) + ", " + lang, [
      ["↑", "Halbton höher (Pfeil hoch)", function () { noteAendern("hoeher"); }], ["↓", "Halbton tiefer (Pfeil runter)", function () { noteAendern("tiefer"); }],
      ["kürzer", "Halben Schlag kürzer (Pfeil links)", function () { noteAendern("kuerzer"); }], ["länger", "Halben Schlag länger (Pfeil rechts)", function () { noteAendern("laenger"); }],
      ["Löschen", "Note löschen (Entf)", function () { noteAendern("weg"); }]
    ]);
    reihe.children[{ hoeher: 0, tiefer: 1, kuerzer: 2, laenger: 3 }[zuletzt] || 0].focus({ preventScroll: true });
  }

  partitur.addEventListener("click", function (e) {
    if (inTafel()) return;
    const kopf = e.target.closest(".notenname"), note = e.target.closest(".note"), flaeche = e.target.closest(".notenflaeche");
    if (kopf) melodieMenue(kopf);
    if (!note && !flaeche) return;
    if (!bearbeiten && PG.Spieler.offen()) return;
    if (!bearbeiten) { melden("Zum Ändern erst „Bearbeiten“ einschalten.", ["Bearbeiten", function () { modus(true); }]); return; }
    if (note) {
      const b = M.bausteinVon(lied, note.dataset.baustein), n = b.melodie[note.dataset.nr];
      partitur.querySelectorAll(".note.gewaehlt").forEach(function (x) { x.classList.remove("gewaehlt"); });
      gewaehlteNote = { b: b.id, start: n.start };
      noteHoeren(n);
    } else {
      const ziel = PG.Notenzeile.stelle(flaeche, e.clientX, e.clientY, lied);
      noteHoeren(M.noteSetzen(ziel.b, ziel.start, ziel.ton));
      gewaehlteNote = { b: ziel.b.id, start: ziel.start };
      fertig();
    }
    noteZeigen();
  });
  $("muster").addEventListener("keydown", function (e) {
    const art = { ArrowUp: "hoeher", ArrowDown: "tiefer", ArrowLeft: "kuerzer", ArrowRight: "laenger", Delete: "weg", Backspace: "weg" }[e.key];
    if (!art || !partitur.querySelector(".note.gewaehlt")) return;
    e.preventDefault();
    e.stopPropagation();
    noteAendern(art);
  });

  // --- Lied einfügen ----------------------------------------------------------------------------------

  const dialog = $("dialog-import");
  for (let i = -5; i <= 6; i++) {
    $("import-transponieren").add(new Option(i === 0 ? "wie im Original" : (i > 0 ? "+" : "−") + Math.abs(i) + (Math.abs(i) === 1 ? " Halbton" : " Halbtöne"), i, i === 0, i === 0));
  }

  let importMusik = null; // { datei, zeiten }: kommt aus der Musikerkennung (ohne datei: mitgehört) und hält die Animation synchron

  function importOeffnen(musik) {
    importMusik = musik && musik.zeiten ? musik : null;
    if (importMusik) {
      $("import-text").value = musik.text;
      $("import-titel").value = musik.titel;
      $("import-taktart").value = musik.taktart;
      $("import-transponieren").value = "0";
    }
    $("import-hinweis").textContent = importMusik
      ? (importMusik.woerter ? "Akkorde und Text sind herausgehört: Bitte prüfe sie." : (importMusik.solo ? "Die Akkorde sind ein Vorschlag, passend zu deiner Melodie." : "Die Akkorde sind herausgehört.") + " Darunter kannst du den Liedtext schreiben.") + (importMusik.neuGehoert ? " Einige Akkorde sind neu: Die App hat sie noch einmal ohne den Gesang gehört." : "") + " Lass die Anzahl der Takte gleich, dann bleibt die Animation synchron."
      : $("import-hinweis").dataset.text;
    $("import-zurueck").hidden = !importMusik;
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

  // Der zweite Schwerpunkt liegt im 6/8-Takt auf der 4.
  function rhythmusNamen(id, taktart) {
    const achtel = taktart === "6/8", wechsel = $(id).querySelector('[value="wechsel"]');
    $(id).querySelector('[value="halbe"]').textContent = achtel ? "auf Schlag 1 und 4" : "auf Schlag 1 und 3";
    if (wechsel) wechsel.textContent = achtel ? "im Wechsel (Grundton auf 1 und 4, die anderen dazwischen)" : "im Wechsel (Grundton auf 1 und 3, die anderen auf 2 und 4)";
  }

  function importVorschau() {
    rhythmusNamen("import-rhythmus", $("import-taktart").value);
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
    kasten.appendChild(tonliste(e.toene, PG.Harmonie.tonartVon(e.lied)));
  }

  function tonliste(toene, tonart) {
    const liste = el("div", "tonliste");
    toene.forEach(function (n) {
      const chip = el("span", null, PG.Harmonie.tonname(n, tonart));
      chip.style.background = PG.BOOMWHACKER_FARBEN[n];
      chip.style.color = PG.Render.schriftfarbe(PG.BOOMWHACKER_FARBEN[n]);
      liste.appendChild(chip);
    });
    return liste;
  }

  ["btn-import", "start-import"].forEach(function (id) {
    $(id).addEventListener("click", function () { importOeffnen(null); });
  });
  $("import-zurueck").addEventListener("click", function () { dialog.close("zurueck"); });
  dialog.addEventListener("input", importVorschau);
  dialog.addEventListener("close", function () {
    if (dialog.returnValue === "zurueck") { PG.Musik.zurueck(); return; }
    PG.Musik.aufraeumen();
    if (dialog.returnValue !== "ok") return;
    const neu = importErgebnis().lied;
    let ohneStimme = false;
    if (importMusik && importMusik.zeiten.length > 1) {
      Object.assign(neu.animation, importMusik.datei ? { quelle: "datei", dateiname: importMusik.datei.name }
        // Ein Programm kann beim Mitspielen nicht mitlaufen, dann gilt das Tempo ohne Musik.
        : { quelle: importMusik.programm && !importMusik.youtube ? "metronom" : "youtube", mitgehoert: true, youtube: importMusik.youtube || "" },
        PG.Analyse.synchron(importMusik.zeiten, M.viertelProTakt(neu.taktart)));
      if (importMusik.solo) { // Vorgesungenes wird nicht aufgehoben, darum läuft das Lied im gleichmäßigen Tempo.
        Object.assign(neu.animation, { mitgehoert: false, bpm: Math.round(importMusik.solo.bpm), start: 0, anker: null });
      }
      // zuerst die Silben, sie geben der Melodie den Rhythmus
      if (importMusik.woerter && neu.taktart === importMusik.taktart) PG.Import.silbenSetzen(neu, importMusik.woerter);
      if (importMusik.gesang && neu.taktart === importMusik.taktart) {
        ohneStimme = !PG.Melodie.eintragen(neu, importMusik.gesang, importMusik.zeiten.concat(importMusik.ende), Number($("import-transponieren").value));
      }
      if (importMusik.solo && neu.taktart === importMusik.taktart) {
        const um = Number($("import-transponieren").value), t = importMusik.solo.tonart;
        PG.Vorsingen.eintragen(neu, importMusik.solo.melodie, um);
        neu.tonart = (t % 12 + um + 24) % 12 + (t > 11 ? 12 : 0);
      }
      if (importMusik.datei) PG.Animation.musikMerken(importMusik.datei);
      if (importMusik.youtube) PG.Animation.videoMerken(importMusik.youtube);
    }
    if ($("import-silben").checked) PG.Silben.trennen(neu); // nach der Melodie, sie richtet sich nach den Wortanfängen
    ersetzen(neu, ohneStimme ? "Partitur erstellt. Eine gesungene Melodie war nicht zu erkennen."
      : importMusik && importMusik.gesang && importMusik.gesang.grob ? "Partitur erstellt. Die Melodie ist gröber als sonst, das Notenmodell ließ sich nicht laden." : "Partitur erstellt.", true);
    $("import-text").value = "";
    $("import-titel").value = "";
  });

  // --- Akkorde im Netz suchen: öffnet nur die Suche der Seiten, liest dort nichts aus -------------------

  const AKKORDSEITEN = [
    ["Ultimate Guitar", "ultimate-guitar.com", "https://www.ultimate-guitar.com/search.php?search_type=title&value="],
    ["Chordify", "chordify.net", "https://chordify.net/search/"],
    ["Songsterr", "songsterr.com", "https://www.songsterr.com/?pattern="],
    ["Hooktheory", "hooktheory.com", "https://www.hooktheory.com/theorytab/search?q="],
    ["Lieder-Archiv", "lieder-archiv.de", "https://www.lieder-archiv.de/liedsuche/?search="]
  ];
  // Das Fenster gehört einem leeren Rahmen: So lässt es sich wiederverwenden, und die fremde Seite kann die App nicht umleiten.
  const suchrahmen = document.body.appendChild(el("iframe"));
  suchrahmen.hidden = true;

  function akkordeSuchen(seite) {
    const wort = $("suche-text").value.trim();
    if (!wort) { $("suche-text").focus(); return; }
    const adresse = seite ? seite[2] + encodeURIComponent(wort)
      : "https://duckduckgo.com/?q=" + encodeURIComponent(wort + " (" + AKKORDSEITEN.map(function (s) { return "site:" + s[1]; }).join(" OR ") + ")");
    // Schmales Fenster am rechten Rand. Handys und Tablets machen daraus einen neuen Tab.
    const breite = Math.min(560, Math.round(screen.availWidth * 0.4));
    const fenster = suchrahmen.contentWindow.open(adresse, "akkordsuche", "popup,width=" + breite + ",height=" + screen.availHeight + ",top=0,left=" + ((screen.availLeft || 0) + screen.availWidth - breite));
    $("suche-hinweis").textContent = fenster ? $("suche-hinweis").dataset.text : "Der Browser hat das Fenster blockiert. Erlaube Pop-ups für diese Seite und klicke noch einmal.";
    if (fenster) fenster.focus();
  }

  [null].concat(AKKORDSEITEN).forEach(function (seite) {
    const knopf = el("button", "knopf knopf-klein", seite ? seite[0] : "Alle durchsuchen");
    knopf.type = "button";
    knopf.addEventListener("click", function () { akkordeSuchen(seite); });
    $("suche-seiten").appendChild(knopf);
  });
  $("suche-text").addEventListener("keydown", function (e) {
    if (e.key !== "Enter") return;
    e.preventDefault(); // sonst entstünde gleich eine Partitur
    akkordeSuchen(null);
  });
  $("akkordsuche").addEventListener("toggle", function () {
    if (!$("akkordsuche").open) return;
    if (!$("suche-text").value) $("suche-text").value = $("import-titel").value;
    $("suche-text").focus();
  });

  // --- Akkordstimmen: Töne aus den Akkorden erzeugen ----------------------------------------------------

  const stimmenDialog = $("dialog-akkorde");

  // Eine Zeile je Stimme: Instrument und Töne. rolle: Vorschlag oder undefined
  function akkordeReihe(platz, rolle) {
    const s = lied.stimmen[platz];
    const wahl = el("select");
    wahl.dataset.platz = platz;
    wahl.setAttribute("aria-label", "Töne der " + (platz + 1) + ". Stimme");
    wahl.add(new Option(s ? "bleibt so" : "keine", ""));
    [[4, "ganzer Akkord"], [0, "nur Grundton"], [1, "nur Terz"], [2, "nur Quinte"], [3, "Grundton + Quinte"]].forEach(function (r) { wahl.add(new Option(r[1], r[0])); });
    if (s && !M.hatToene(s)) wahl.disabled = true;
    if (rolle !== undefined) wahl.value = rolle;
    const e = el("div", "akkorde-stimme");
    const links = el("label", "feld", (platz + 1) + ". " + (s ? "Stimme" : "neue Stimme"));
    const instrument = el("select");
    instrument.dataset.instrument = platz;
    if (s) {
      instrument.add(new Option(s.name, s.instrument));
      instrument.disabled = true;
    } else {
      PG.INSTRUMENTE.filter(function (i) { return i.melodisch; }).forEach(function (i) { instrument.add(new Option(i.name, i.id)); });
      // Übliche Aufgabe des Instruments vorschlagen: Bass spielt Grundtöne, Keyboard ganze Akkorde.
      instrument.addEventListener("input", function () {
        const ueblich = { klangstaebe_holz: 0, keyboard: 4 }[instrument.value];
        if (ueblich !== undefined) wahl.value = ueblich;
        else if (wahl.value === "") wahl.value = 1;
      });
    }
    links.appendChild(instrument);
    const rechts = el("div", "feld");
    rechts.appendChild(wahl);
    e.append(links, rechts);
    $("akkorde-stimmen").appendChild(e);
    $("btn-akkorde-mehr").hidden = platz + 1 >= PG.MAX_STIMMEN;
  }
  $("btn-akkorde-mehr").addEventListener("click", function () {
    // Als Nächstes der Akkordton, den noch niemand spielt
    const da = Array.from(stimmenDialog.querySelectorAll("[data-platz]")).map(function (w, i) { return w.value === "" ? lied.stimmen[i] ? PG.Harmonie.rolleVon(lied.stimmen[i]) : -1 : Number(w.value); });
    akkordeReihe($("akkorde-stimmen").children.length, [0, 1, 2].find(function (r) { return !da.includes(r); }) || 0);
    $("akkorde-stimmen").lastChild.querySelector("select").focus();
    akkordeVorschau();
  });

  function akkordeOeffnen() {
    const H = PG.Harmonie, tonart = H.tonartVon(lied);
    $("akkorde-tonart").textContent = H.TONARTEN[tonart];
    rhythmusNamen("akkorde-rhythmus", lied.taktart);
    $("akkorde-bausteine").replaceChildren.apply($("akkorde-bausteine"), lied.bausteine.map(function (b) {
      const e = el("label", "feld", b.name + " (" + b.laengeTakte + (b.laengeTakte === 1 ? " Takt)" : " Takte)"));
      const feld = el("textarea");
      feld.dataset.baustein = b.id;
      feld.spellcheck = false;
      feld.value = H.alsText(lied, b, tonart);
      feld.rows = Math.max(1, Math.ceil(b.laengeTakte / 4));
      feld.placeholder = "| C | F | G | C |";
      e.append(feld, el("small", "warnung"));
      return e;
    }));

    // Volle Stimmen bleiben zunächst, leere und neue bekommen die fehlenden Akkordtöne.
    const gefuellt = function (s) { return lied.bausteine.some(function (b) { return b.zellen[s.id].some(function (z) { return z.anschlag; }); }); };
    const vergeben = new Set(lied.stimmen.filter(gefuellt).map(H.rolleVon));
    const melodie = H.quelleVon(lied);
    $("btn-akkorde-neu").hidden = !lied.bausteine.some(function (b) { return H.vorschlag(lied, b); });
    const erste = lied.stimmen.find(function (s) { return M.hatToene(s) && s !== melodie; });
    if (erste && gefuellt(erste) && H.rolleVon(erste) < 0) vergeben.add(0); // spielt schon die Grundtöne
    // Zu einer Melodie gehören ganze Akkorde in einer Stimme. Sind mehrere Stimmen leer oder ist
    // der Akkord schon aufgeteilt, bekommt jede einen Akkordton.
    const leere = lied.stimmen.filter(function (s) { return M.hatToene(s) && s !== melodie && !gefuellt(s); }).length;
    const aufgeteilt = [0, 1, 2].some(function (r) { return vergeben.has(r); });
    const offen = vergeben.has(4) ? [] : melodie && leere < 2 && !aufgeteilt ? [4] : [0, 1, 2];
    const naechste = function () {
      const rolle = offen.find(function (r) { return !vergeben.has(r); });
      vergeben.add(rolle);
      return rolle;
    };
    $("akkorde-stimmen").replaceChildren();
    lied.stimmen.forEach(function (s, platz) { akkordeReihe(platz, s !== melodie && M.hatToene(s) && !gefuellt(s) ? naechste() : undefined); });
    for (let platz = lied.stimmen.length; platz < PG.MAX_STIMMEN; platz++) {
      const rolle = naechste();
      if (rolle === undefined) break;
      akkordeReihe(platz, rolle);
    }
    $("akkorde-rhythmus").value = melodie && !(erste && gefuellt(erste)) ? "eins" : "bisher"; // im Rhythmus der Melodie wären Begleittöne zu unruhig
    stimmenDialog.returnValue = "";
    akkordeVorschau();
    stimmenDialog.showModal();
    const feld = $("akkorde-bausteine").querySelector("textarea");
    if (feld) feld.focus();
  }

  $("btn-akkorde-neu").addEventListener("click", function () {
    stimmenDialog.querySelectorAll("textarea").forEach(function (feld) {
      const takte = PG.Harmonie.vorschlag(lied, M.bausteinVon(lied, feld.dataset.baustein));
      if (takte) feld.value = PG.Harmonie.alsZeilen(takte);
    });
    akkordeVorschau();
  });

  // Führt die Auswahl an einer Kopie aus und meldet, was nicht passt.
  function akkordeErgebnis() {
    const kopie = JSON.parse(JSON.stringify(lied));
    const akkorde = {};
    let stimmt = true;
    stimmenDialog.querySelectorAll("textarea").forEach(function (feld) {
      const gelesen = PG.Harmonie.leseText(feld.value), b = M.bausteinVon(kopie, feld.dataset.baustein);
      let text = "";
      if (gelesen.fehler.length) text = "Kein Akkord: " + gelesen.fehler.join(", ");
      else if (gelesen.takte.length && gelesen.takte.length !== b.laengeTakte) text = "Hier stehen " + gelesen.takte.length + " Takte, der Abschnitt hat " + b.laengeTakte + ".";
      feld.nextElementSibling.textContent = text;
      if (text) stimmt = false;
      akkorde[b.id] = gelesen.takte;
    });
    const plaetze = Array.from(stimmenDialog.querySelectorAll("[data-platz]")).map(function (w, i) {
      return { rolle: w.value === "" ? null : Number(w.value), instrument: stimmenDialog.querySelector('[data-instrument="' + i + '"]').value };
    }).filter(function (p, i) { return i < kopie.stimmen.length || p.rolle !== null; }); // abgewählte neue Stimmen lassen keine Lücke
    const rollen = plaetze.map(function (p) { return p.rolle; });
    const etwas = rollen.some(function (r) { return r !== null; }) && Object.values(akkorde).some(function (t) { return t.length; });
    if (stimmt) PG.Harmonie.stimmenSetzen(kopie, { akkorde: akkorde, rollen: rollen, instrumente: plaetze.map(function (p) { return p.instrument; }), rhythmus: $("akkorde-rhythmus").value });
    return { lied: kopie, akkorde: akkorde, lesbar: stimmt, gueltig: stimmt && etwas };
  }

  function akkordeVorschau() {
    const e = akkordeErgebnis(), kasten = $("akkorde-vorschau");
    $("akkorde-ok").disabled = !e.gueltig;
    kasten.replaceChildren();
    if (!e.lesbar) return;
    const tonart = PG.Harmonie.tonartVon(lied);
    const alle = lied.bausteine.flatMap(function (b) { return PG.Harmonie.ausTakten(e.akkorde[b.id], b.laengeTakte, M.viertelProTakt(lied.taktart)); });
    kasten.appendChild(el("strong", null, "Diese Akkorde kommen vor:"));
    PG.Harmonie.legende(alle, tonart).forEach(function (a) {
      const reihe = el("div", "akkorde-reihe");
      reihe.append(el("span", null, a.name), tonliste(a.toene, tonart));
      if (a.fremd.length) {
        const namen = a.fremd.map(function (t) { return PG.Harmonie.tonname(t, tonart); }).join(" und ");
        reihe.append(el("small", "warnung", namen + (a.fremd.length > 1 ? " gehören" : " gehört") + " nicht zu " + PG.Harmonie.TONARTEN[tonart]));
      }
      kasten.appendChild(reihe);
    });
    if (!e.gueltig) return;
    kasten.appendChild(el("strong", null, "Diese Töne braucht jede Stimme:"));
    e.lied.stimmen.filter(M.hatToene).forEach(function (s) {
      const benutzt = new Set();
      e.lied.bausteine.forEach(function (b) { b.zellen[s.id].forEach(function (z) { M.toeneVon(z).forEach(function (t) { benutzt.add(t); }); }); });
      const reihe = el("div", "akkorde-reihe");
      reihe.append(el("span", null, s.name), tonliste(PG.NOTENREIHE.filter(function (t) { return benutzt.has(t); }), tonart));
      kasten.appendChild(reihe);
    });
  }

  $("btn-akkorde").addEventListener("click", akkordeOeffnen);
  stimmenDialog.addEventListener("input", akkordeVorschau);
  stimmenDialog.addEventListener("close", function () {
    if (stimmenDialog.returnValue !== "ok") return;
    const e = akkordeErgebnis();
    if (!e.gueltig) return;
    lied = e.lied;
    fertig();
    melden("Stimmen angepasst.", true);
  });

  // --- Abspielen -------------------------------------------------------------------------------------

  $("btn-abspielen").addEventListener("click", function () {
    const stueck = PG.Animation.baueStueck(lied, "");
    if (!stueck.noten.length && !stueck.melodiezeile.length) { melden("Hier gibt es noch nichts zu hören. Trag unter „Bearbeiten“ zuerst Töne ein."); return; }
    PG.Spieler.umschalten();
  });
  // Ein Klick in die Partitur springt dorthin, solange die Abspielleiste offen ist.
  partitur.addEventListener("click", function (e) {
    if (bearbeiten || inTafel() || !PG.Spieler.offen() || e.target.closest("button")) return;
    const schlag = PG.Render.schlagBei(partitur, lied, e);
    if (schlag !== null) PG.Spieler.springen(schlag);
  });
  // Dort laufen eigene Klänge, oder es gibt keinen Stopp-Knopf.
  ["btn-animation", "btn-tafel", "btn-musik", "btn-mithoeren"].forEach(function (id) { $(id).addEventListener("click", function () { PG.Spieler.schliessen(); }); });

  // Schließkreuz und „Abbrechen“ in allen Fenstern. Beide sind keine Absende-Knöpfe,
  // sonst würde die Eingabetaste in einem Textfeld das Fenster verwerfen.
  document.addEventListener("click", function (e) {
    const b = e.target.closest("[data-schliessen]");
    if (b) b.closest("dialog").close("abbrechen");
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
    $("tafel-ende").classList.remove("ruht");
    clearTimeout(ruheUhr);
    ruheUhr = setTimeout(function () { leiste.classList.add("ruht"); $("tafel-ende").classList.add("ruht"); }, 3000);
  }

  function tafelAn() {
    document.body.classList.add("tafel");
    $("meldung").hidden = true;
    leiste.hidden = $("tafel-ende").hidden = false;
    seite = 0;
    if (PG.Notenzeile.sichtbar(lied)) PG.Render.renderPartitur(lied, partitur, {}); // die Kinder brauchen die Melodie-Zeile nicht
    seitenBauen();
    leisteZeigen();
    // Ohne Vollbildrecht (z. B. in einer Vorschau) füllt die Tafel einfach das Fenster.
    document.documentElement.requestFullscreen().catch(function () {});
  }
  function tafelAus() {
    if (!inTafel()) return;
    document.body.classList.remove("tafel");
    leiste.hidden = $("tafel-ende").hidden = true;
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
      else if (lied.bausteine.length && !daheim) PG.Render.passeTextAn(partitur);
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (!document.querySelector("dialog[open]")) $("btn-speichern").click();
      return;
    }
    const imText = e.target.closest && e.target.closest("input, textarea, select, dialog");
    if (bearbeiten && !imText && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && !document.querySelector("dialog[open]")) {
      const buchstabe = e.key.toUpperCase();
      if (buchstabe === "R") $("btn-radierer").click();
      else if (/^[A-H]$/.test(buchstabe) && !$("toene").hidden) {
        const n = tonZurTaste(buchstabe);
        if (n) tonNehmen(n);
      }
    }
    if (!(e.ctrlKey || e.metaKey) || imText) return;
    const taste = e.key.toLowerCase();
    if (taste === "z" && !e.shiftKey) verlauf(undo, redo);
    else if (taste === "y" || (taste === "z" && e.shiftKey)) verlauf(redo, undo);
    else return;
    e.preventDefault();
  });

  // --- Start ------------------------------------------------------------------------------------------------

  PG.App = { lied: function () { return lied; }, stand: function () { return fassung; }, fertig: fertig, melden: melden, importOeffnen: importOeffnen, partitur: partitur };
  renderToene();
  renderEditor();
  zeigen();
  altesPruefen();
})();
