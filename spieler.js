// Abspielen in der Partitur: Leiste am unteren Rand, auf Wunsch mit der Originalaufnahme.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const A = PG.Animation;
  const $ = function (id) { return document.getElementById(id); };
  const leiste = $("spieler");

  let quelle = null; // Uhr des Abspielens: das Klangwerk oder die Originalaufnahme
  let original = false;
  let uhr = null, startZeit = null; // siehe jetzt()
  let gruppe = null, takt = 0, bild = 0, ladeNr = 0;
  let geplant = 0; // bis zu dieser Sekunde der Aufnahme sind die Töne schon eingeplant
  let schieben = false; // der Regler wird gerade gezogen
  let tippen = null; // Sekunden der getippten „1“, solange getippt wird

  function status(text) {
    $("spieler-status").textContent = text;
    $("spieler-status").hidden = !text;
  }

  // --- Zeit ---------------------------------------------------------------------------------

  // Ohne Original gibt das Klangwerk selbst den Takt an, genauer geht es nicht.
  function klangQuelle() {
    const ctx = PG.Klang.werk().ctx;
    let basis = 0, seit = null;
    const zeit = function () { return seit === null ? basis : basis + ctx.currentTime - seit; };
    return {
      zeit: zeit,
      laeuft: function () { return seit !== null; },
      spielen: function () { seit = ctx.currentTime; },
      anhalten: function () { basis = zeit(); seit = null; },
      setzen: function (t) { basis = t; if (seit !== null) seit = ctx.currentTime; },
      klangzeit: function (t) { return seit + t - basis; },
      lautstaerke: function () {},
      fruehestens: -Infinity,
      ende: function () {}
    };
  }

  // Aufnahmen beginnen erst kurz nach „Start“ zu klingen. Bis sich ihre Zeit bewegt, wartet alles.
  function klingt() { return quelle.laeuft() && (!original || quelle.zeit() !== startZeit); }
  function neueUhr() {
    startZeit = geplant = quelle.zeit();
    const glatt = A.glatteUhr(), waechter = { zeit: function () { return quelle.zeit(); }, laeuft: klingt };
    uhr = original ? function () { return glatt(waechter, 1); } : quelle.zeit;
  }

  let gebaut = { stand: -1, stueck: null }; // die Töne des Lieds, neu gesammelt nur nach einer Änderung
  function lage() {
    const lied = PG.App.lied(), a = lied.animation;
    if (gebaut.stand !== PG.App.stand()) gebaut = { stand: PG.App.stand(), stueck: A.baueStueck(lied, "") };
    const stueck = gebaut.stueck;
    const sync = original ? a : { bpm: a.bpm, start: stueck.auftakt * 60 / a.bpm, anker: null };
    return { lied: lied, stueck: stueck, plan: A.zeitplan(sync, stueck.vpt, stueck.auftakt) };
  }

  // --- Klänge -------------------------------------------------------------------------------

  // Eingeplante Töne lassen sich nur gemeinsam abbrechen, darum hängen sie an einem Regler.
  function neueGruppe() {
    const k = PG.Klang.werk(), alt = gruppe;
    if (alt) {
      alt.gain.setTargetAtTime(0, k.ctx.currentTime, 0.04);
      setTimeout(function () { alt.disconnect(); }, 400);
    }
    gruppe = k.ctx.createGain();
    gruppe.connect(k.toene);
  }

  function mischen() {
    const x = $("spieler-mischung").value / 100;
    PG.Klang.werk().toene.gain.value = original ? 2 * x : 1;
    if (original) quelle.lautstaerke(Math.min(1, 2 * (1 - x)));
  }

  // Änderungen an der Partitur wirken sofort, siehe lage().
  function planen() {
    if (!quelle || tippen || !klingt()) return; // beim Tippen klingt nur die Aufnahme
    const l = lage(), k = PG.Klang.werk(), ziel = { ctx: k.ctx, toene: gruppe };
    const t = uhr(), jetzt = k.ctx.currentTime; // direkt nacheinander gelesen, sonst verrutschen die Töne
    const klangzeit = quelle.klangzeit || function (x) { return jetzt + x - t; };
    // Im Hintergrund ruft der Browser nur einmal pro Sekunde auf, dann weiter vorausplanen.
    const von = Math.max(geplant, t - 0.3), bis = Math.max(geplant, t + (document.hidden ? 1.6 : 0.3));
    l.stueck.noten.concat(l.stueck.melodiezeile).forEach(function (n) {
      const wann = l.plan.zeit(n.schlag);
      if (wann >= von && wann < bis) PG.Klang.spielen(ziel, n, Math.max(jetzt, klangzeit(wann)), l.plan.zeit(n.schlag + 1) - wann);
    });
    geplant = bis;
    if (l.plan.schlag(t) > l.stueck.laenge + 1.5) {
      spielen(false);
      springen(0);
    }
  }

  // --- Anzeige ------------------------------------------------------------------------------

  function zeigen() {
    const l = lage(), latenz = quelle.laeuft() ? PG.Klang.werk().ctx.outputLatency || 0 : 0;
    const schlag = l.plan.schlag(uhr() - latenz), nr = l.stueck.takte.filter(function (t) { return t <= schlag + 1e-6; }).length;
    PG.Render.markiere(PG.App.partitur, l.lied, schlag);
    const text = "Takt " + Math.max(1, nr) + " von " + l.stueck.takte.length, regler = $("spieler-position"), ziel = String(Math.max(0, Math.round(schlag)));
    if (regler.max !== String(l.stueck.laenge - 1)) regler.max = l.stueck.laenge - 1;
    if (!schieben && regler.value !== ziel) regler.value = ziel;
    if ($("spieler-takt").textContent !== text) $("spieler-takt").textContent = text;
    knoepfe();
  }
  function knoepfe() {
    const an = laeuft();
    if ($("spieler-start").dataset.an === String(an)) return;
    $("spieler-start").dataset.an = an;
    $("spieler-start").textContent = an ? "❚❚" : "▶";
    $("spieler-start").setAttribute("aria-label", an ? "Pause" : "Abspielen");
    $("btn-abspielen").textContent = an ? "❚❚ Pause" : "▶ Abspielen";
  }
  function schleife() {
    bild = requestAnimationFrame(schleife);
    if (tippen) uhr(); // sie gleicht sich nur ab, wenn sie laufend gefragt wird
    else if (quelle && quelle.laeuft()) zeigen();
    else if (quelle) knoepfe();
  }

  // --- Bedienung ----------------------------------------------------------------------------

  function laeuft() { return !!quelle && quelle.laeuft(); }

  function oeffnen() {
    if (quelle) return;
    leiste.hidden = false;
    document.body.classList.add("mit-spieler");
    quelle = klangQuelle();
    neueGruppe();
    springen(0);
    takt = setInterval(planen, 100);
    schleife();
  }

  function schliessen() {
    ladeNr++;
    if (!quelle) return;
    tippenAus();
    clearInterval(takt);
    cancelAnimationFrame(bild);
    quelle.anhalten();
    quelle.ende();
    neueGruppe(); // lässt die letzten Töne ausklingen
    quelle = null;
    original = false;
    $("spieler-original").checked = false;
    einrichten();
    $("spieler-wahl").hidden = $("spieler-taktweise").hidden = true;
    status("");
    leiste.hidden = true;
    document.body.classList.remove("mit-spieler");
    knoepfe();
    PG.Render.markiere(PG.App.partitur, PG.App.lied(), null);
  }

  // Mit Original geht es einen Takt früher los, damit man hineinhören kann.
  function springen(schlag) {
    const l = lage(), ab = l.plan.zeit(original && schlag === 0 ? -l.stueck.vpt : schlag);
    quelle.setzen(Math.max(quelle.fruehestens, original ? ab : ab - 0.05));
    neueGruppe();
    neueUhr();
    zeigen();
  }

  function spielen(an) {
    if (an) {
      mischen();
      neueUhr();
      const los = quelle.spielen();
      planen();
      Promise.resolve(los).catch(function () { status("Drück noch einmal auf ▶."); });
    } else {
      quelle.anhalten();
      neueGruppe();
    }
    knoepfe();
  }

  function umschalten() {
    if (!quelle) oeffnen();
    if (tippen) tippenBeenden();
    else spielen(!quelle.laeuft());
  }

  // --- Im Takt tippen: legt fest, wann in der Aufnahme die Partitur beginnt ------------------

  function tippenStarten() {
    spielen(false);
    tippen = [];
    leiste.classList.add("tippt");
    $("spieler-wahl").hidden = true;
    $("spieler-tippfeld").hidden = false;
    $("spieler-tippzahl").textContent = "0";
    $("spieler-tippen").textContent = "Fertig getippt";
    $("spieler-tippfeld").focus();
    PG.Render.markiere(PG.App.partitur, PG.App.lied(), null); // sie liefe ja noch falsch mit
    status(A.tippHinweis(PG.App.lied().animation));
    quelle.setzen(quelle.fruehestens);
    spielen(true);
  }

  function tippenAus() {
    tippen = null;
    leiste.classList.remove("tippt");
    $("spieler-tippfeld").hidden = true;
    $("spieler-tippen").textContent = "Im Takt tippen";
  }

  function tippenBeenden() {
    const lied = PG.App.lied(), passt = A.tippenUebernehmen(lied.animation, tippen, lage().stueck, lied.taktart);
    tippenAus();
    spielen(false);
    if (passt) PG.App.fertig();
    springen(0);
    $("spieler-taktweise").hidden = !passt;
    status(passt ? passt + " Drück ▶; bei Bedarf feiner oder taktweise verschieben." : A.ZU_WENIG);
  }

  function tipp() {
    tippen.push(uhr() - A.tonVerzug());
    $("spieler-tippzahl").textContent = tippen.length;
  }

  // --- Originalaufnahme ---------------------------------------------------------------------

  function einrichten() {
    $("spieler-anpassen").hidden = !original;
    $("spieler-video").hidden = !$("spieler-video").childElementCount;
  }

  // Tauscht die Uhr aus und macht an derselben Stelle weiter.
  function wechseln(neu, mitOriginal) {
    const l = lage(), schlag = Math.max(0, Math.floor(l.plan.schlag(uhr()))), lief = quelle.laeuft();
    quelle.anhalten();
    if (quelle !== neu) quelle.ende();
    quelle = neu;
    original = mitOriginal;
    $("spieler-original").checked = mitOriginal;
    einrichten();
    mischen();
    springen(schlag);
    if (lief) spielen(true);
  }

  async function laden(neu, bekannt, danach) {
    const nr = ++ladeNr;
    $("spieler-wahl").hidden = true;
    $("spieler-video").hidden = !$("spieler-video").childElementCount;
    PG.App.fertig();
    try {
      await neu.bereit;
      if (nr === ladeNr && !bekannt) await danach(nr);
    } catch (fehler) {
      neu.ende();
      if (nr !== ladeNr) return;
      $("spieler-original").checked = original;
      einrichten();
      status(fehler.message);
      return;
    }
    if (nr !== ladeNr) { neu.ende(); return; }
    wechseln(neu, true);
  }

  function dateiLaden(datei) {
    const lied = PG.App.lied(), bekannt = A.dateiEintragen(lied.animation, datei);
    status("");
    return laden(A.dateiQuelle(datei), bekannt, async function (nr) {
      const sync = await A.anpassen(lied, datei, function (p) {
        if (nr === ladeNr) status("Ich suche den Takt in der Aufnahme … " + Math.round(p * 100) + " %");
      });
      if (nr !== ladeNr) return;
      Object.assign(PG.App.lied().animation, sync);
      PG.App.fertig();
      status("Angepasst. Passt es nicht genau, hilft „Töne früher“ oder „Töne später“.");
    });
  }

  function videoLaden(id) {
    const bekannt = A.videoEintragen(PG.App.lied().animation, id);
    status("Video wird geladen …");
    return laden(A.youtubeQuelle(id, $("spieler-video"), status), bekannt, async function () {}).then(function () {
      if (!original) return;
      status(bekannt ? "" : "Der Takt dieses Videos ist noch nicht bekannt. Leg ihn mit „Im Takt tippen“ fest.");
    });
  }

  function wahlZeigen() {
    const a = PG.App.lied().animation;
    $("spieler-wahl").hidden = false;
    $("spieler-datei").value = "";
    $("spieler-link").value = a.youtube ? "https://youtu.be/" + a.youtube : "";
    status(a.quelle === "datei" && a.dateiname ? "Zuletzt gehörte „" + a.dateiname + "“ dazu. Wähle die Datei bitte noch einmal, der Browser darf sie nicht behalten." : "");
  }

  function originalWaehlen() {
    const a = PG.App.lied().animation, datei = A.musik();
    if (a.quelle === "youtube" && a.youtube) videoLaden(a.youtube);
    else if (datei && datei.name === a.dateiname) dateiLaden(datei);
    else { $("spieler-original").checked = false; wahlZeigen(); }
  }

  $("spieler-original").addEventListener("change", function () {
    ladeNr++;
    status("");
    if (this.checked) originalWaehlen();
    else if (original) wechseln(klangQuelle(), false);
    else einrichten();
  });
  $("spieler-datei").addEventListener("change", function () { if (this.files[0]) dateiLaden(this.files[0]); });
  function linkLaden() {
    const id = A.youtubeId($("spieler-link").value);
    if (id) videoLaden(id); else status("Das ist kein YouTube-Link.");
  }
  $("spieler-laden").addEventListener("click", linkLaden);
  $("spieler-link").addEventListener("keydown", function (e) { if (e.key === "Enter") linkLaden(); });
  $("spieler-andere").addEventListener("click", function () { if ($("spieler-wahl").hidden) wahlZeigen(); else $("spieler-wahl").hidden = true; });
  $("spieler-start").addEventListener("click", umschalten);
  $("spieler-zu").addEventListener("click", schliessen);
  $("spieler-mischung").addEventListener("input", mischen);
  $("spieler-position").addEventListener("input", function () { schieben = true; springen(Number(this.value)); });
  $("spieler-position").addEventListener("change", function () { schieben = false; this.blur(); });
  // Schritt in Sekunden oder als ganzer Takt
  [["spieler-frueher", -0.02], ["spieler-spaeter", 0.02], ["spieler-takt-frueher", "-1"], ["spieler-takt-spaeter", "1"]].forEach(function (x) {
    $(x[0]).addEventListener("click", function () {
      const a = PG.App.lied().animation;
      A.versetzen(a, typeof x[1] === "number" ? x[1] : x[1] * lage().stueck.vpt * 60 / a.bpm);
      PG.App.fertig();
      neueGruppe();
      geplant = uhr();
      status("Die Partitur beginnt jetzt bei Sekunde " + PG.App.lied().animation.start.toFixed(2).replace(".", ",") + ".");
    });
  });
  $("spieler-tippen").addEventListener("click", function () { if (tippen) tippenBeenden(); else tippenStarten(); });
  $("spieler-tippfeld").addEventListener("pointerdown", function (e) { e.preventDefault(); tipp(); });
  document.addEventListener("keydown", function (e) {
    if (tippen && e.key === " ") {
      e.preventDefault();
      if (!e.repeat) tipp();
      return;
    }
    if (!quelle || e.repeat || document.querySelector("dialog[open]") || e.target.closest("input:not([type=range]):not([type=checkbox]), select, textarea, button, summary")) return;
    if (e.key === " ") { e.preventDefault(); umschalten(); }
  });

  PG.Spieler = { umschalten: umschalten, springen: springen, schliessen: schliessen, laeuft: laeuft, offen: function () { return !!quelle; } };
})();
