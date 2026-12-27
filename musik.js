// Dialog „Aus Musikdatei“: Erkanntes anhören, korrigieren und als Lied übernehmen.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const A = PG.Analyse;
  const el = PG.el;
  const $ = function (id) { return document.getElementById(id); };
  const dialog = $("dialog-musik");

  let datei = null, klangbild = null, audio = null, optionen = null;
  let ergebnis = null; // { bpm, taktart, takte: [{zeit, text}], teile: [{start, laenge, art, typ}], ende }
  let ton = null, woerter = null; // ton: Aufnahme in 22050 Hz, woerter: [{ text, zeit }]
  let von = 0, bis = 0, gewaehlt = 0, bild = 0, aktiv = -1, geklickt = 0, lauf = 0;

  function status(text) { $("musik-status").textContent = text; }

  // --- Erkennen ----------------------------------------------------------------

  async function laden(neu) {
    const nummer = ++lauf;
    aufraeumen();
    datei = neu;
    $("musik-ergebnis").hidden = true;
    $("musik-ok").disabled = true;
    $("musik-korrektur").open = false;
    $("musik-balken").hidden = false;
    $("musik-balken").value = 0;
    status("Ich höre mir „" + datei.name + "“ an …");
    try {
      const toene = await A.dekodieren(datei);
      const m = await A.merkmale(toene, function (anteil) { if (nummer === lauf) $("musik-balken").value = anteil; });
      if (nummer !== lauf) return;
      klangbild = m;
      ton = toene;
      optionen = { tempoFaktor: 1, taktart: 0, versatz: 0 };
      auswerten();
      audio = new Audio(URL.createObjectURL(datei));
      $("musik-ergebnis").hidden = false;
    } catch (fehler) {
      if (nummer !== lauf) return;
      status(fehler.message || "Diese Datei konnte nicht gelesen werden.");
    }
    $("musik-balken").hidden = true;
  }

  function auswerten() {
    const e = A.auswerten(klangbild, optionen);
    const tonart = A.tonart(e.takte);
    ergebnis = {
      bpm: e.bpm, taktart: e.taktart, teile: e.teile, ende: e.ende,
      takte: e.takte.map(function (t) { return { zeit: t.zeit, text: A.taktText(t.akkorde, tonart) }; })
    };
    typenVorschlagen(ergebnis.teile);
    von = 0;
    bis = ergebnis.takte.length - 1;
    gewaehlt = 0;
    zeichnen();
  }

  // Ohne Text lässt sich nur raten: erster wiederkehrender Teil = Strophe, zweiter = Refrain.
  function typenVorschlagen(teile) {
    const anzahl = {};
    teile.forEach(function (t) { anzahl[t.art] = (anzahl[t.art] || 0) + 1; });
    const typen = {};
    const frei = ["Strophe", "Refrain"];
    teile.forEach(function (t, i) {
      if (typen[t.art]) return;
      if (anzahl[t.art] > 1) typen[t.art] = frei.shift() || "Zwischenteil";
      else typen[t.art] = i === 0 && teile.length > 1 ? "Intro" : i === teile.length - 1 && i > 0 ? "Outro" : "Zwischenteil";
    });
    teile.forEach(function (t) { t.typ = typen[t.art]; });
  }

  // --- Liedtext heraushören (nur mit dem lokalen Server) ---------------------------

  const LAENGE = 29, SCHRITT = 25; // Sekunden: Stücke überlappen sich, damit kein Wort zerschnitten wird

  async function textServerSuchen() {
    let bereit = false;
    try { bereit = location.protocol !== "file:" && (await (await fetch("/api/text")).json()).bereit; } catch (e) { /* kein lokaler Server */ }
    $("musik-text-feld").hidden = !bereit;
  }

  function alsRohton(beginn) {
    const n = Math.min(LAENGE * 16000, Math.floor((ton.length / A.RATE - beginn) * 16000));
    const roh = new Int16Array(n), f = A.RATE / 16000;
    for (let i = 0; i < n; i++) {
      const x = beginn * A.RATE + i * f, k = Math.floor(x), r = x - k;
      roh[i] = Math.max(-1, Math.min(1, ton[k] * (1 - r) + (ton[k + 1] || 0) * r)) * 32767;
    }
    return roh;
  }

  // Läuft nach „Weiter“, wenn das Häkchen gesetzt ist, und öffnet danach den nächsten Schritt.
  async function textErkennen() {
    const nummer = lauf;
    const anfang = Math.max(0, ergebnis.takte[von].zeit - 1), ende = Math.min(ton.length / A.RATE, ergebnis.ende);
    const stuecke = [];
    for (let t = anfang; t < ende - 1; t += SCHRITT) stuecke.push(t);
    const funde = [];
    let naechstes = 0, fertig = 0;
    const melden = function () { status("Ich höre auf den Text … " + fertig + " von " + stuecke.length + " Abschnitten. Das dauert etwa so lange wie das Lied."); };
    spielen(false);
    $("musik-ok").disabled = true;
    $("musik-ergebnis").hidden = true;
    $("musik-balken").hidden = false;
    $("musik-balken").value = 0;
    melden();
    async function arbeiter() {
      while (naechstes < stuecke.length && nummer === lauf) {
        const i = naechstes++, beginn = stuecke[i];
        const antwort = await fetch("/api/text", { method: "POST", body: alsRohton(beginn), signal: abbruch.signal });
        const daten = await antwort.json();
        if (!antwort.ok) throw new Error(daten.fehler);
        // In der Überlappung gilt bis zur Mitte das frühere, danach das spätere Stück.
        const ab = i ? beginn + (LAENGE - SCHRITT) / 2 : -1;
        const bisZeit = i + 1 < stuecke.length ? stuecke[i + 1] + (LAENGE - SCHRITT) / 2 : Infinity;
        funde[i] = daten.map(function (w) { return { text: w.text, zeit: beginn + w.start / 1000 }; })
          .filter(function (w) { return w.zeit >= ab && w.zeit < bisZeit; });
        fertig++;
        if (nummer === lauf) { $("musik-balken").value = fertig / stuecke.length; melden(); }
      }
    }
    abbruch = new AbortController();
    try {
      await Promise.all([arbeiter(), arbeiter(), arbeiter()]);
      if (nummer !== lauf) return;
      woerter = saeubern(funde.flat());
      if (woerter.length) { dialog.close("ok"); return; }
      woerter = null;
      status("Ich höre in dieser Aufnahme keinen Gesang. „Weiter“ geht es ohne Text.");
    } catch (fehler) {
      abbruch.abort();
      if (nummer !== lauf) return;
      status((fehler.message || "Die Texterkennung ist fehlgeschlagen.") + " „Weiter“ geht es ohne Text.");
    }
    $("musik-text").checked = false;
    $("musik-ok").disabled = false;
    $("musik-ergebnis").hidden = false;
    $("musik-balken").hidden = true;
  }
  let abbruch = null;

  // Entfernt Regieangaben wie [Musik] und doppelt gehörte Wörter an den Nahtstellen.
  function saeubern(liste) {
    let klammer = false;
    return liste.filter(function (w) {
      if (/[[(*♪]/.test(w.text)) klammer = true;
      const raus = klammer || !/[a-zäöüß]/i.test(w.text);
      if (/[\])*♪]/.test(w.text)) klammer = false;
      return !raus;
    }).filter(function (w, i, alle) {
      const davor = alle[i - 1];
      return !davor || w.zeit - davor.zeit > 0.15 || w.text.toLowerCase() !== davor.text.toLowerCase();
    });
  }

  function woerterMitSchlag() {
    if (!woerter) return null;
    return A.woerterAnlegen(klangbild, woerter, ergebnis.takte.map(function (t) { return t.zeit; }).concat(ergebnis.ende), ergebnis.taktart);
  }
  function textZwischen(gesetzt, vonTakt, bisTakt) {
    const t = gesetzt.filter(function (w) { return w.schlag >= vonTakt * ergebnis.taktart && w.schlag < bisTakt * ergebnis.taktart; })
      .map(function (w) { return w.text; }).join(" ");
    // Einzelne Wörter wie „Es“ oder „Am“ würden sonst als Akkord gelesen.
    return /^[A-H]\S{0,3}$/.test(t) ? t.toLowerCase() : t;
  }

  // --- Anzeigen ------------------------------------------------------------------

  function teilVon(takt) { return ergebnis.teile.find(function (t) { return takt >= t.start && takt < t.start + t.laenge; }); }
  function gleiche(teil) { return ergebnis.teile.filter(function (t) { return t.art === teil.art && t.laenge === teil.laenge; }); }

  function zeichnen() {
    const liste = $("musik-teile");
    const oben = liste.scrollTop;
    liste.replaceChildren();
    ergebnis.teile.forEach(function (teil) {
      const kasten = el("div", "musik-teil");
      const wahl = el("select");
      wahl.setAttribute("aria-label", "Bezeichnung ab Takt " + (teil.start + 1));
      PG.TYPEN.forEach(function (typ) { wahl.add(new Option(typ, typ, typ === teil.typ, typ === teil.typ)); });
      wahl.addEventListener("change", function () {
        gleiche(teil).forEach(function (t) { t.typ = wahl.value; });
        zeichnen();
      });
      const takte = el("div", "musik-takte");
      for (let i = teil.start; i < teil.start + teil.laenge; i++) takte.appendChild(taktKnopf(i));
      kasten.append(wahl, takte);
      liste.appendChild(kasten);
    });
    liste.scrollTop = oben;
    $("musik-taktart").value = String(ergebnis.taktart);
    $("musik-tempo").textContent = Math.round(ergebnis.bpm) + " Schläge pro Minute";
    $("musik-halb").disabled = optionen.tempoFaktor === 0.5;
    $("musik-doppelt").disabled = optionen.tempoFaktor === 2;
    status("„" + datei.name + "“: " + (bis - von + 1) + " Takte erkannt. Hör kurz hinein.");
    $("musik-ok").disabled = false;
    aktiv = -1;
    auswahlZeigen();
  }

  function taktKnopf(i) {
    const b = el("button", "musik-takt");
    b.type = "button";
    b.dataset.takt = i;
    b.classList.toggle("aus", i < von || i > bis);
    b.setAttribute("aria-label", "Takt " + (i + 1) + ": " + ergebnis.takte[i].text);
    b.appendChild(el("small", null, String(i + 1)));
    ergebnis.takte[i].text.split(" ").forEach(function (name) {
      const s = el("span", null, name);
      const akkord = PG.Import.leseAkkord(name, true);
      if (akkord) {
        const farbe = PG.BOOMWHACKER_FARBEN[PG.NOTENREIHE[akkord.grund]];
        s.style.background = farbe;
        s.style.color = PG.Render.schriftfarbe(farbe);
      }
      b.appendChild(s);
    });
    return b;
  }

  function knopfZu(i) { return $("musik-teile").querySelector("[data-takt='" + i + "']"); }

  function auswahlZeigen() {
    $("musik-teile").querySelectorAll(".gewaehlt").forEach(function (b) { b.classList.remove("gewaehlt"); });
    knopfZu(gewaehlt).classList.add("gewaehlt");
    $("musik-takt-nr").textContent = "Takt " + (gewaehlt + 1);
    $("musik-akkorde").value = ergebnis.takte[gewaehlt].text;
    const teil = teilVon(gewaehlt), n = gleiche(teil).length;
    $("musik-gilt").textContent = n > 1 ? "Änderungen gelten für alle " + n + " gleichen Teile." : "";
    $("musik-teilen").disabled = gewaehlt === teil.start;
    $("musik-verbinden").disabled = teil.start === 0;
  }

  // --- Anhören ---------------------------------------------------------------------

  function spielen(an) {
    if (!audio) return;
    if (an) {
      if (audio.currentTime >= ergebnis.ende) audio.currentTime = ergebnis.takte[gewaehlt].zeit;
      PG.Animation.klangwerk();
      geklickt = audio.currentTime;
      audio.play();
      cancelAnimationFrame(bild);
      mitlaufen();
    } else audio.pause();
    $("musik-spielen").textContent = an ? "❚❚ Pause" : "▶ Anhören";
  }

  function mitlaufen() {
    if (!audio || audio.paused) { $("musik-spielen").textContent = "▶ Anhören"; return; }
    bild = requestAnimationFrame(mitlaufen);
    const t = audio.currentTime;
    const takte = ergebnis.takte;
    let i = -1;
    while (i + 1 < takte.length && takte[i + 1].zeit <= t) i++;
    if (i !== aktiv) {
      const alt = aktiv >= 0 && knopfZu(aktiv);
      if (alt) alt.classList.remove("klingt");
      aktiv = i;
      if (i >= 0) {
        const b = knopfZu(i);
        b.classList.add("klingt");
        b.scrollIntoView({ block: "nearest" });
      }
    }
    // Klick auf jeder „1“, etwas im Voraus eingeplant
    if ($("musik-klick").checked) {
      takte.forEach(function (x) {
        if (x.zeit > geklickt && x.zeit <= t + 0.12) PG.Animation.klickIn(x.zeit - t);
      });
    }
    geklickt = Math.max(geklickt, t + 0.12);
  }

  function springen(takt) {
    audio.currentTime = Math.max(0, ergebnis.takte[takt].zeit);
    geklickt = audio.currentTime - 0.01;
  }

  // --- Ändern -----------------------------------------------------------------------

  function neuAuswerten(aenderung) {
    const vorher = Object.assign({}, optionen);
    Object.assign(optionen, aenderung);
    try {
      auswerten();
      geklickt = audio.currentTime;
    } catch (fehler) {
      optionen = vorher;
      status(fehler.message);
    }
  }

  function akkordeSetzen() {
    const namen = $("musik-akkorde").value.trim().split(/[\s,|]+/).filter(Boolean).map(function (w) {
      const a = PG.Import.leseAkkord(w.charAt(0).toUpperCase() + w.slice(1), true);
      return a ? a.name.replace(/^B(?![b♭])/, "Bb") : null;
    });
    if (namen.includes(null)) {
      status("„" + $("musik-akkorde").value + "“ kenne ich nicht als Akkord. Beispiele: C, Am, F#m, Bb, H.");
      return;
    }
    const teil = teilVon(gewaehlt), k = gewaehlt - teil.start;
    gleiche(teil).forEach(function (t) { ergebnis.takte[t.start + k].text = namen.join(" ") || "N.C."; });
    zeichnen();
  }

  function neueArt() { return 1 + Math.max.apply(null, ergebnis.teile.map(function (t) { return t.art; })); }

  function teilen() {
    const teil = teilVon(gewaehlt), k = gewaehlt - teil.start, arten = [neueArt(), neueArt() + 1], betroffen = gleiche(teil);
    ergebnis.teile = ergebnis.teile.flatMap(function (t) {
      if (!betroffen.includes(t)) return [t];
      return [
        { start: t.start, laenge: k, art: arten[0], typ: t.typ },
        { start: t.start + k, laenge: t.laenge - k, art: arten[1], typ: t.typ }
      ];
    });
    zeichnen();
  }

  function verbinden() {
    const teil = teilVon(gewaehlt), i = ergebnis.teile.indexOf(teil), davor = ergebnis.teile[i - 1];
    ergebnis.teile.splice(i - 1, 2, { start: davor.start, laenge: davor.laenge + teil.laenge, art: neueArt(), typ: davor.typ });
    zeichnen();
  }

  // --- Übernehmen ----------------------------------------------------------------------

  // Schreibt das Erkannte als Akkordtext; daraus baut der Import die Partitur.
  function alsText(gesetzt) {
    const zeilen = [];
    ergebnis.teile.forEach(function (teil) {
      const takte = [], erster = Math.max(von, teil.start);
      for (let i = erster; i <= Math.min(bis, teil.start + teil.laenge - 1); i++) takte.push(ergebnis.takte[i].text);
      if (!takte.length) return;
      if (zeilen.length) zeilen.push("");
      zeilen.push("[" + teil.typ + "]");
      for (let i = 0; i < takte.length; i += 4) {
        zeilen.push("| " + takte.slice(i, i + 4).join(" | ") + " |");
        const text = gesetzt && textZwischen(gesetzt, erster + i, erster + Math.min(i + 4, takte.length));
        if (text) zeilen.push(text);
      }
    });
    return zeilen.join("\n");
  }

  function aufraeumen() {
    cancelAnimationFrame(bild);
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
    }
    if (abbruch) abbruch.abort();
    audio = null;
    ton = null;
    woerter = null;
    klangbild = null;
    ergebnis = null;
  }

  function oeffnen() {
    dialog.returnValue = "";
    $("musik-datei").value = "";
    $("musik-ergebnis").hidden = true;
    $("musik-balken").hidden = true;
    $("musik-ok").disabled = true;
    status("Wähle eine Musikdatei (MP3, M4A, WAV …). Sie bleibt auf deinem Gerät und wird nicht hochgeladen.");
    dialog.showModal();
    textServerSuchen();
  }

  ["btn-musik", "start-musik"].forEach(function (id) { $(id).addEventListener("click", oeffnen); });
  $("musik-datei").addEventListener("change", function () { if (this.files[0]) laden(this.files[0]); });
  $("musik-spielen").addEventListener("click", function () { spielen(audio.paused); });
  $("musik-halb").addEventListener("click", function () { neuAuswerten({ tempoFaktor: optionen.tempoFaktor / 2, versatz: 0 }); });
  $("musik-doppelt").addEventListener("click", function () { neuAuswerten({ tempoFaktor: optionen.tempoFaktor * 2, versatz: 0 }); });
  $("musik-taktart").addEventListener("change", function () { neuAuswerten({ taktart: Number(this.value), versatz: 0 }); });
  $("musik-eins").addEventListener("click", function () { neuAuswerten({ taktart: ergebnis.taktart, versatz: optionen.versatz + 1 }); });
  $("musik-teile").addEventListener("click", function (e) {
    const b = e.target.closest(".musik-takt");
    if (!b) return;
    gewaehlt = Number(b.dataset.takt);
    springen(gewaehlt);
    auswahlZeigen();
  });
  $("musik-akkorde").addEventListener("change", akkordeSetzen);
  $("musik-akkorde").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); this.blur(); }
  });
  $("musik-ok").addEventListener("click", function (e) {
    if ($("musik-text-feld").hidden || !$("musik-text").checked) return;
    e.preventDefault();
    textErkennen();
  });
  $("musik-teilen").addEventListener("click", teilen);
  $("musik-verbinden").addEventListener("click", verbinden);
  $("musik-von").addEventListener("click", function () { von = gewaehlt; bis = Math.max(bis, von); zeichnen(); });
  $("musik-bis").addEventListener("click", function () { bis = gewaehlt; von = Math.min(von, bis); zeichnen(); });
  dialog.addEventListener("close", function () {
    lauf++;
    if (dialog.returnValue === "ok" && ergebnis) {
      const zeiten = ergebnis.takte.slice(von, bis + 1).map(function (t) { return t.zeit; });
      const gesetzt = woerterMitSchlag();
      PG.App.importOeffnen({
        text: alsText(gesetzt), taktart: ergebnis.taktart + "/4", titel: datei.name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]+/, ""),
        datei: datei, zeiten: zeiten,
        woerter: gesetzt && gesetzt.map(function (w) { return { text: w.text, schlag: w.schlag - von * ergebnis.taktart }; })
      });
    }
    aufraeumen();
  });
})();
