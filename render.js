// Rendering der Partitur (System mit Klammer, Taktstrichen, Instrumentensymbolen,
// Abschnittsmarken, Text-Ebene). Reine DOM-Erzeugung, keine Datenmutation hier
// (Ausnahme: Drag der Textsilben ruft über Callback ins Model zurück).
window.PG = window.PG || {};

var VIERTEL_BREITE = 46; // px, auch in style.css als Richtwert verwendet
var MAX_TAKTE_PRO_ZEILE = 4;

function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// --- Schritt 1: Zeitachse in "Takt"-Einheiten zerlegen ------------------

function baueTaktListe(lied, ansicht) {
  var zeitachse = window.PG.Model.ablaufZeitachse(lied);
  var gruppen;

  if (ansicht === "kompakt") {
    gruppen = [];
    var index = {};
    zeitachse.forEach(function (eintrag) {
      var key = eintrag.istAuftakt ? "auftakt" : eintrag.baustein.id;
      if (index[key] == null) {
        index[key] = gruppen.length;
        gruppen.push({ baustein: eintrag.baustein, istAuftakt: eintrag.istAuftakt, vorkommen: [] });
      }
      gruppen[index[key]].vorkommen.push(eintrag);
    });
  } else {
    gruppen = zeitachse.map(function (eintrag) {
      return { baustein: eintrag.baustein, istAuftakt: eintrag.istAuftakt, vorkommen: [eintrag] };
    });
  }

  var takte = [];
  gruppen.forEach(function (gruppe) {
    var b = gruppe.baustein;
    var taktGroesse = gruppe.istAuftakt ? b.laengeViertel : window.PG.Model.viertelProTakt(lied.taktart);
    var anzahlTakte = Math.max(1, Math.round(b.laengeViertel / taktGroesse));
    for (var t = 0; t < anzahlTakte; t++) {
      var vStart = t * taktGroesse;
      var vEnde = Math.min(b.laengeViertel, vStart + taktGroesse);
      takte.push({
        baustein: b,
        istAuftakt: gruppe.istAuftakt,
        vorkommen: gruppe.vorkommen,
        wiederholt: gruppe.vorkommen.length > 1,
        viertelStart: vStart,
        viertelEnde: vEnde,
        istBaustandStart: t === 0,
        istBaustandEnde: t === anzahlTakte - 1
      });
    }
  });
  return takte;
}

function inZeilenAufteilen(takte) {
  var zeilen = [];
  var aktuelle = [];
  takte.forEach(function (takt) {
    if (aktuelle.length >= MAX_TAKTE_PRO_ZEILE) {
      zeilen.push(aktuelle);
      aktuelle = [];
    }
    aktuelle.push(takt);
  });
  if (aktuelle.length) zeilen.push(aktuelle);
  return zeilen;
}

// --- Schritt 2: Rendering ------------------------------------------------

function klangzeichenFuerZelle(stimme, zelle) {
  var instr = window.PG.instrumentById(stimme.instrument);
  if (instr && instr.istBoomwhacker) return null; // Farbe statt Zeichen
  return window.PG.KLANGZEICHEN[stimme.klangart] || "●";
}

function zelleStyleUndInhalt(stimme, zelle, tonnameAnzeigen, blockStatus) {
  var instr = window.PG.instrumentById(stimme.instrument);
  var inhalt = el("div", "zelle-inhalt");
  if (instr && instr.istBoomwhacker) {
    if (zelle.anschlag) {
      inhalt.style.background = window.PG.BOOMWHACKER_FARBEN[zelle.anschlag] || "#999";
      inhalt.classList.add("zelle-farbe");
      if (tonnameAnzeigen) {
        inhalt.classList.add("zelle-tonname");
        inhalt.textContent = window.PG.NOTENNAMEN[zelle.anschlag] || "";
      }
    }
  } else if (zelle.anschlag) {
    inhalt.classList.add("zelle-klangzeichen", "klangart-" + stimme.klangart);
    inhalt.textContent = window.PG.KLANGZEICHEN[stimme.klangart] || "●";
  } else if (blockStatus === "haelt") {
    inhalt.classList.add("zelle-haelt");
  }
  if (zelle.stopp) {
    var stopp = el("span", "zelle-stopp", window.PG.STOPP_ZEICHEN);
    inhalt.appendChild(stopp);
  }
  return inhalt;
}

// Zeichnet für Schwebe-/Bewegungsklang einen Balken vom Anschlag bis zum
// nächsten Anschlag/Stopp. Gibt für jede absolute Viertel-Position zurück,
// ob sie Teil eines "offenen" (noch klingenden) Blocks ist.
function offeneBloecke(zellenGesamt) {
  var offen = false;
  return zellenGesamt.map(function (z) {
    if (z.anschlag) { offen = true; return "start"; }
    if (!offen) return "leer";
    if (z.stopp) { offen = false; return "stopp"; }
    return "haelt";
  });
}

function baueStimmenReihe(lied, stimme, takteZeile, zellenGesamtProBaustein) {
  var reihe = el("div", "stimmen-reihe");
  var label = el("div", "stimmen-label");
  var instr = window.PG.instrumentById(stimme.instrument);
  var symbolWrap = el("span", "stimmen-symbol");
  symbolWrap.innerHTML = ""; // per <img>, nicht als HTML-String aus Nutzertext
  var img = document.createElement("img");
  img.src = "assets/instrumente/" + (instr ? instr.symbol : "boomwhacker.svg");
  img.alt = "";
  img.className = "stimmen-symbol-bild";
  symbolWrap.appendChild(img);
  label.appendChild(symbolWrap);
  label.appendChild(el("span", "stimmen-name", stimme.name));
  reihe.appendChild(label);

  var brauchtBlockAnzeige = !!(instr && !instr.istBoomwhacker && stimme.klangart !== "punkt");

  var takteWrap = el("div", "takte-wrap");
  takteZeile.forEach(function (takt) {
    var alleZellen = takt.baustein.zellen[stimme.id] || [];
    var zellen = alleZellen.slice(takt.viertelStart, takt.viertelEnde);
    var klangartBlock = brauchtBlockAnzeige ? offeneBloecke(alleZellen) : null;

    var taktDiv = el("div", "takt" + (takt.wiederholt ? " takt-wiederholt" : ""));
    if (takt.istBaustandStart) taktDiv.classList.add("takt-anfang");
    if (takt.istBaustandEnde) taktDiv.classList.add("takt-ende");
    zellen.forEach(function (zelle, i) {
      var absIndex = takt.viertelStart + i;
      var zelleDiv = el("div", "kaestchen");
      zelleDiv.dataset.stimmeId = stimme.id;
      zelleDiv.dataset.bausteinId = takt.baustein.id;
      zelleDiv.dataset.viertel = absIndex;
      zelleDiv.dataset.istAuftakt = takt.istAuftakt ? "1" : "0";
      var blockStatus = klangartBlock ? klangartBlock[absIndex] : null;
      var inhalt = zelleStyleUndInhalt(stimme, zelle, lied.tonnameAnzeigen, blockStatus);
      zelleDiv.appendChild(inhalt);
      if (brauchtBlockAnzeige) {
        var stoppSchalter = el("button", "stopp-schalter", window.PG.STOPP_ZEICHEN);
        stoppSchalter.type = "button";
        stoppSchalter.title = "Abdämpfen an dieser Stelle";
        stoppSchalter.dataset.stoppSchalter = "1";
        zelleDiv.appendChild(stoppSchalter);
      }
      taktDiv.appendChild(zelleDiv);
    });
    takteWrap.appendChild(taktDiv);
  });
  reihe.appendChild(takteWrap);
  return reihe;
}

function baueTextReihen(lied, takteZeile) {
  // Für "ausgeschrieben" hat jede Gruppe genau ein Vorkommen; für "kompakt"
  // können mehrere Strophentexte gestapelt werden.
  var maxVorkommen = 0;
  takteZeile.forEach(function (t) { maxVorkommen = Math.max(maxVorkommen, t.vorkommen.length); });
  var reihen = [];
  for (var v = 0; v < maxVorkommen; v++) {
    var reihe = el("div", "text-reihe");
    var label = el("div", "stimmen-label text-label");
    var vorkommenBeispiel = takteZeile[0] && takteZeile[0].vorkommen[v];
    if (vorkommenBeispiel && vorkommenBeispiel.textIndex != null) {
      var baustein = takteZeile[0].baustein;
      var textObj = baustein.texte[vorkommenBeispiel.textIndex];
      label.appendChild(el("span", "text-label-name", textObj ? textObj.label : ""));
    }
    reihe.appendChild(label);
    var wrap = el("div", "takte-wrap text-takte-wrap");
    var xOffset = 0;
    takteZeile.forEach(function (takt) {
      var taktBreitePx = (takt.viertelEnde - takt.viertelStart) * VIERTEL_BREITE;
      var taktDiv = el("div", "takt text-takt");
      taktDiv.style.width = taktBreitePx + "px";
      var bausteinOriginPx = xOffset - takt.viertelStart * VIERTEL_BREITE;
      var vorkommen = takt.vorkommen[v];
      if (vorkommen && vorkommen.textIndex != null) {
        var b = takt.baustein;
        var textObj = b.texte[vorkommen.textIndex];
        if (textObj) {
          (textObj.silben || []).forEach(function (silbe, sIdx) {
            if (silbe.position >= takt.viertelStart && silbe.position < takt.viertelEnde) {
              var span = el("span", "silbe", silbe.text);
              span.style.left = (bausteinOriginPx + silbe.position * VIERTEL_BREITE) + "px";
              span.dataset.bausteinId = b.id;
              span.dataset.textIndex = vorkommen.textIndex;
              span.dataset.silbeIndex = sIdx;
              span.dataset.bausteinOriginPx = bausteinOriginPx;
              wrap.appendChild(span);
            }
          });
        }
      }
      xOffset += taktBreitePx;
      wrap.appendChild(taktDiv);
    });
    reihe.appendChild(wrap);
    reihen.push(reihe);
  }
  return reihen;
}

function baueAbschnittsmarken(takteZeile) {
  var reihe = el("div", "marken-reihe");
  reihe.appendChild(el("div", "stimmen-label"));
  var wrap = el("div", "takte-wrap");
  takteZeile.forEach(function (takt) {
    var breite = (takt.viertelEnde - takt.viertelStart) * VIERTEL_BREITE;
    var taktDiv = el("div", "takt marken-takt");
    taktDiv.style.width = breite + "px";
    if (takt.istBaustandStart) {
      var text = takt.istAuftakt ? "Auftakt" : takt.baustein.typ;
      if (takt.wiederholt) text += " ⟲";
      taktDiv.appendChild(el("span", "abschnittsmarke", text));
    }
    wrap.appendChild(taktDiv);
  });
  reihe.appendChild(wrap);
  return reihe;
}

function baueTaktnummern(takteZeile, zaehlerRef) {
  var reihe = el("div", "nummern-reihe");
  reihe.appendChild(el("div", "stimmen-label"));
  var wrap = el("div", "takte-wrap");
  takteZeile.forEach(function (takt) {
    var breite = (takt.viertelEnde - takt.viertelStart) * VIERTEL_BREITE;
    var taktDiv = el("div", "takt nummern-takt");
    taktDiv.style.width = breite + "px";
    if (takt.istAuftakt) {
      taktDiv.appendChild(el("span", "taktnummer", ""));
    } else {
      zaehlerRef.n += 1;
      taktDiv.appendChild(el("span", "taktnummer", String(zaehlerRef.n)));
    }
    wrap.appendChild(taktDiv);
  });
  reihe.appendChild(wrap);
  return reihe;
}

function renderPartitur(lied, container, optionen) {
  optionen = optionen || {};
  var blasseStimmen = optionen.blasseStimmen !== false;
  var sichtbareStimmen = (optionen.stimmenFilter && !blasseStimmen)
    ? lied.stimmen.filter(function (s) { return optionen.stimmenFilter.indexOf(s.id) !== -1; })
    : lied.stimmen;

  container.innerHTML = "";
  container.classList.toggle("partitur-tonname-aus", !lied.tonnameAnzeigen);

  var kopf = el("div", "partitur-kopf");
  kopf.appendChild(el("h2", "partitur-titel", lied.titel || "(ohne Titel)"));
  kopf.appendChild(el("div", "partitur-taktart", "Takt: " + lied.taktart));
  container.appendChild(kopf);

  var takte = baueTaktListe(lied, lied.ansicht || "ausgeschrieben");
  if (!takte.length) {
    container.appendChild(el("p", "partitur-leer", "Noch keine Bausteine im Ablauf."));
    return;
  }
  var zeilen = inZeilenAufteilen(takte);
  var zaehlerRef = { n: 0 };

  zeilen.forEach(function (takteZeile) {
    var system = el("div", "system");
    system.appendChild(baueAbschnittsmarken(takteZeile));
    baueTextReihen(lied, takteZeile).forEach(function (r) { system.appendChild(r); });

    var klammerWrap = el("div", "klammer-wrap");
    var klammer = el("div", "klammer");
    klammerWrap.appendChild(klammer);
    var stimmenBereich = el("div", "stimmen-bereich");
    sichtbareStimmen.forEach(function (stimme) {
      var istAktiv = !optionen.stimmenFilter || optionen.stimmenFilter.indexOf(stimme.id) !== -1;
      var reihe = baueStimmenReihe(lied, stimme, takteZeile);
      if (optionen.stimmenFilter && !istAktiv && blasseStimmen) reihe.classList.add("stimme-blass");
      stimmenBereich.appendChild(reihe);
    });
    klammerWrap.appendChild(stimmenBereich);
    system.appendChild(klammerWrap);

    system.appendChild(baueTaktnummern(takteZeile, zaehlerRef));
    container.appendChild(system);
  });
}

window.PG.Render = {
  renderPartitur: renderPartitur,
  baueTaktListe: baueTaktListe,
  VIERTEL_BREITE: VIERTEL_BREITE,
  MAX_TAKTE_PRO_ZEILE: MAX_TAKTE_PRO_ZEILE
};
