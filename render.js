// Zeichnet die Partitur. Jedes System ist ein einziges CSS-Raster (Klammer |
// Instrument | ein Feld je Schlag), deshalb stehen Marken, Text, Kästchen,
// Taktstriche und Taktnummern ohne Nachrechnen genau übereinander.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const M = PG.Model;
  const ERSTE_SPALTE = 3; // Klammer und Instrument belegen Spalte 1 und 2

  function el(tag, klasse, text) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }

  function svg(klasse, breite, pfad) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 " + breite + " 40");
    s.setAttribute("class", klasse);
    s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", pfad);
    s.appendChild(p);
    return s;
  }

  const KREIS = "M20 7a13 13 0 1 1 0 26a13 13 0 1 1 0-26z";

  function klangzeichen(klangart, felder) {
    if (klangart === "punkt") return svg("zeichen zeichen-punkt", 40, KREIS);
    if (klangart === "schwebe") return svg("zeichen", 40, KREIS);
    let pfad = "M4 20";
    for (let x = 4; x < felder * 40 - 8; x += 16) pfad += "q4 -14 8 0t8 0";
    const welle = svg("zeichen zeichen-welle", felder * 40, pfad);
    welle.setAttribute("preserveAspectRatio", "none");
    return welle;
  }

  function stoppzeichen() {
    return svg("zeichen zeichen-stopp", 40, "M12 12L28 28M28 12L12 28");
  }

  // Dunkle oder weiße Schrift, je nachdem was auf der Farbe besser lesbar ist.
  function schriftfarbe(hex) {
    const k = [1, 3, 5].map(function (i) {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    const hell = 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
    return 1.05 / (hell + 0.05) >= (hell + 0.05) / 0.062 ? "#fff" : "#0f172a";
  }

  // --- Ablauf in Gruppen, Takte und Systeme zerlegen -------------------------

  function baueGruppen(lied, ansicht, nurBausteine) {
    const achse = M.zeitachse(lied).filter(function (e) {
      return !nurBausteine || (!e.istAuftakt && nurBausteine.includes(e.baustein.id));
    });
    const gruppen = [];
    achse.forEach(function (e, i) {
      let g = ansicht === "kompakt" && gruppen.find(function (x) { return x.baustein === e.baustein; });
      if (!g) {
        g = { baustein: e.baustein, istAuftakt: e.istAuftakt, texte: [], stellen: [], name: M.abschnittName(e.baustein, e.textIndex) };
        gruppen.push(g);
      }
      g.stellen.push(i);
      const text = e.baustein.texte[e.textIndex];
      if (text && text.silben.length && !g.texte.includes(e.textIndex)) g.texte.push(e.textIndex);
    });
    gruppen.forEach(function (g) {
      const n = g.stellen.length;
      if (n > 1) g.name = g.baustein.name + " (" + n + "×)";
      // Wiederholungszeichen nur, wenn die Durchgänge wirklich direkt aufeinander folgen.
      g.wiederholung = n > 1 && g.stellen[n - 1] - g.stellen[0] === n - 1;
    });
    return gruppen;
  }

  function baueSysteme(lied, gruppen) {
    const vpt = M.viertelProTakt(lied.taktart);
    const systeme = [];
    let s = null;
    let nummer = 0;
    gruppen.forEach(function (g) {
      const laenge = g.baustein.laengeViertel;
      for (let start = 0; start < laenge; start += vpt) {
        const nurAuftakt = s && s.takte.every(function (t) { return t.gruppe.istAuftakt; });
        const voll = s && s.takte.filter(function (t) { return !t.gruppe.istAuftakt; }).length >= lied.takteProZeile;
        if (!s || voll || (start === 0 && lied.abschnittNeueZeile && !nurAuftakt)) {
          s = { takte: [], schlaege: 0 };
          systeme.push(s);
        }
        const ende = Math.min(laenge, start + vpt);
        if (!g.istAuftakt) nummer += 1;
        s.takte.push({
          gruppe: g, start: start, ende: ende, spalte: s.schlaege,
          nummer: g.istAuftakt ? null : nummer, erster: start === 0, letzter: ende === laenge
        });
        s.schlaege += ende - start;
      }
    });
    systeme.forEach(function (x) { x.spalten = Math.max(x.schlaege, lied.takteProZeile * vpt); });
    return systeme;
  }

  // Zusammenhängende Takte desselben Abschnitts innerhalb eines Systems.
  function baueStuecke(system) {
    const stuecke = [];
    system.takte.forEach(function (t) {
      const letztes = stuecke[stuecke.length - 1];
      if (letztes && letztes.gruppe === t.gruppe) letztes.ende = t.ende;
      else stuecke.push({ gruppe: t.gruppe, start: t.start, ende: t.ende, spalte: t.spalte });
    });
    return stuecke;
  }

  // --- Zeichnen ----------------------------------------------------------------

  function setze(e, spalte, breite, zeile, hoehe) {
    e.style.gridColumn = spalte + " / span " + breite;
    e.style.gridRow = zeile + " / span " + (hoehe || 1);
    return e;
  }

  function zeichneSystem(lied, system, stimmen, opt, istErstes, istLetztes) {
    const stuecke = baueStuecke(system);
    const textzeilen = Math.max.apply(null, stuecke.map(function (x) { return x.gruppe.texte.length; }));
    const mitNoten = opt.noten ? 1 : 0; // Melodie-Zeile zwischen Marken und Text
    const ersteStimme = 2 + mitNoten + textzeilen;
    const nummernZeile = ersteStimme + stimmen.length;
    const e = el("section", "system");
    e.style.gridTemplateColumns = "var(--klammer) var(--instrument) repeat(" + system.spalten + ", minmax(0, 1fr))";
    const markenHoehe = system.takte.some(function (t) { return t.erster; }) ? "var(--marken)" : ".4cqw";
    e.style.gridTemplateRows = [markenHoehe].concat(mitNoten ? [opt.noten.hoehe / 10 + "cqw"] : [],
      Array(textzeilen).fill("var(--text)"), stimmen.map(function (s) { return "calc(var(--stimme) * " + zeilenhoehe(lied, s) + ")"; }), "var(--nummern)").join(" ");

    e.appendChild(setze(el("div", "klammer"), 1, 1, ersteStimme, stimmen.length));

    system.takte.forEach(function (t) {
      const spalte = ERSTE_SPALTE + t.spalte;
      if (t.erster) e.appendChild(setze(el("div", "marke", t.gruppe.name), spalte, system.spalten - t.spalte, 1));
      const klasse = "taktstrich" + (t.erster && t.gruppe.wiederholung ? " wdh-anfang" : "");
      e.appendChild(setze(el("div", klasse), spalte, 1, ersteStimme, stimmen.length));
      if (t.nummer) e.appendChild(setze(el("div", "taktnummer", t.nummer), spalte, 1, nummernZeile));
      if (t.letzter && t.gruppe.wiederholung) {
        e.appendChild(setze(el("div", "taktstrich am-ende wdh-ende"), spalte + t.ende - t.start - 1, 1, ersteStimme, stimmen.length));
      }
    });
    const letzteSpalte = ERSTE_SPALTE + system.schlaege - 1;
    e.appendChild(setze(el("div", "taktstrich am-ende" + (istLetztes ? " schluss" : "")), letzteSpalte, 1, ersteStimme, stimmen.length));

    if (mitNoten) {
      const kopf = el("button", "notenname");
      kopf.type = "button";
      kopf.title = "Melodie: hören, ausblenden oder als Stimme übernehmen";
      kopf.append(el("span", null, "Melodie"), PG.Notenzeile.kopf(opt.noten));
      e.appendChild(setze(kopf, 1, 2, 2));
      e.appendChild(setze(el("div", "notengrund"), 1, 2 + system.spalten, 2));
      const noten = PG.Notenzeile.zeile(system, stuecke, opt.noten, M.viertelProTakt(lied.taktart));
      e.appendChild(setze(noten, ERSTE_SPALTE, system.spalten, 2));
    }
    zeichneText(e, system, stuecke, textzeilen, 2 + mitNoten);

    stimmen.forEach(function (stimme, nr) {
      const zeile = ersteStimme + nr;
      const instr = PG.instrumentById(stimme.instrument);
      const blass = opt.stimmenFilter && !opt.stimmenFilter.includes(stimme.id);
      const teile = [];

      const kopf = el(opt.interaktiv ? "button" : "div", "instrument");
      const bild = el("img");
      bild.src = "assets/instrumente/" + instr.symbol;
      bild.alt = "";
      kopf.appendChild(bild);
      const kurz = !istErstes && stimme.name === instr.name;
      kopf.appendChild(el("span", null, kurz ? instr.kurz : stimme.name));
      kopf.title = opt.interaktiv ? "Begleitmuster für " + stimme.name : stimme.name;
      kopf.dataset.stimme = stimme.id;
      kopf.dataset.baustein = system.takte[0].gruppe.baustein.id;
      teile.push(setze(kopf, 2, 1, zeile));

      stuecke.forEach(function (st) {
        const zellen = st.gruppe.baustein.zellen[stimme.id];
        for (let i = st.start; i < st.ende; i++) {
          const zelle = el("div", "zelle");
          zelle.dataset.stimme = stimme.id;
          zelle.dataset.baustein = st.gruppe.baustein.id;
          zelle.dataset.schlag = i;
          const spalte = ERSTE_SPALTE + st.spalte + i - st.start;
          fuelleZelle(zelle, stimme, zellen[i], lied, opt);
          teile.push(setze(zelle, spalte, 1, zeile));
        }
        if (M.klingtNach(stimme)) zeichneBloecke(teile, stimme, zellen, st, zeile, lied, opt);
      });
      teile.forEach(function (x) {
        if (blass) x.classList.add("blass");
        e.appendChild(x);
      });
    });
    return e;
  }

  // Akkorde stehen übereinander im Kästchen und brauchen mehr Platz, damit man sie hinten im Raum lesen kann.
  function zeilenhoehe(lied, stimme) {
    let meiste = 1;
    lied.bausteine.forEach(function (b) { b.zellen[stimme.id].forEach(function (z) { meiste = Math.max(meiste, M.toeneVon(z).length); }); });
    return meiste > 2 ? 1.5 : meiste > 1 ? 1.2 : 1;
  }

  // Viele Stimmen werden flacher gezeichnet, damit eine Zeile der Partitur noch ganz auf die Tafel passt.
  function stimmenhoehe(lied, stimmen, textzeilen) {
    const platz = 40 - 2.5 * Math.max(0, textzeilen - 1); // cqw bei Bildformat 16:9, neben Titel, Marken und Text
    const summe = stimmen.reduce(function (n, s) { return n + zeilenhoehe(lied, s); }, 0);
    return Math.min(4.7, platz / summe).toFixed(2) + "cqw";
  }

  function tonkasten(wert, lied, opt) {
    const toene = M.toeneVon(wert).map(function (note) {
      const farbe = PG.BOOMWHACKER_FARBEN[note];
      const ton = el("div", "ton", opt.grau || lied.tonnameAnzeigen ? PG.Harmonie.tonname(note, opt.tonart) : "");
      if (!opt.grau) {
        ton.style.background = farbe;
        ton.style.color = schriftfarbe(farbe);
      }
      return ton;
    });
    if (toene.length === 1) return toene[0];
    const stapel = el("div", "tonstapel");
    stapel.append.apply(stapel, toene);
    return stapel;
  }

  function fuelleZelle(zelle, stimme, wert, lied, opt) {
    if (M.toeneVon(wert).length && !M.klingtNach(stimme)) {
      zelle.appendChild(tonkasten(wert, lied, opt));
      return;
    }
    if (!M.klingtNach(stimme)) {
      if (wert.anschlag) zelle.appendChild(klangzeichen("punkt", 1));
      return;
    }
    if (wert.stopp && !wert.anschlag) zelle.appendChild(stoppzeichen());
  }

  // Zeigt beim Drücken und Wischen schon den neuen Inhalt, bevor die Partitur neu gezeichnet wird.
  function vorschau(zelle, stimme, wert, lied) {
    zelle.replaceChildren();
    if (M.toeneVon(wert).length) zelle.appendChild(tonkasten(wert, lied, { tonart: PG.Harmonie.tonartVon(lied) }));
    else if (wert.anschlag) zelle.appendChild(klangzeichen(stimme.klangart, 1));
    else if (wert.stopp) zelle.appendChild(stoppzeichen());
  }

  function zeichneBloecke(teile, stimme, zellen, stueck, zeile, lied, opt) {
    M.bloecke(zellen).forEach(function (b) {
      const von = Math.max(b.start, stueck.start);
      const bis = Math.min(b.ende, stueck.ende);
      if (von >= bis) return;
      const block = el("div", "block block-" + stimme.klangart);
      if (b.start < von) block.classList.add("kommt-von-links");
      if (b.ende > bis) block.classList.add("geht-weiter");
      if (stimme.klangart === "bewegung") {
        block.appendChild(klangzeichen("bewegung", bis - von));
      } else {
        if (b.start === von && M.toeneVon(zellen[b.start]).length) {
          const kopf = el("div", "blockton");
          kopf.style.flexBasis = 100 / (bis - von) + "%";
          kopf.appendChild(tonkasten(zellen[b.start], lied, opt));
          block.classList.add("mit-ton");
          block.appendChild(kopf);
        } else if (b.start === von) block.appendChild(klangzeichen("schwebe", 1));
        block.appendChild(el("span", "nachklang"));
      }
      if (b.gedaempft && b.ende === bis) block.appendChild(stoppzeichen());
      teile.push(setze(block, ERSTE_SPALTE + stueck.spalte + von - stueck.start, bis - von, zeile));
    });
  }

  function zeichneText(e, system, stuecke, textzeilen, ersteZeile) {
    for (let r = 0; r < textzeilen; r++) {
      const zeile = setze(el("div", "textzeile" + (r === 0 ? " oben" : "")), ERSTE_SPALTE, system.spalten, ersteZeile + r);
      zeile.dataset.spalten = system.spalten;
      if (textzeilen > 1) {
        const text = stuecke[0].gruppe.baustein.texte[stuecke[0].gruppe.texte[r]];
        if (text) e.appendChild(setze(el("div", "textname", text.label), 2, 1, ersteZeile + r));
      }
      stuecke.forEach(function (st) {
        const textIndex = st.gruppe.texte[r];
        if (textIndex == null) return;
        st.gruppe.baustein.texte[textIndex].silben.forEach(function (silbe, i) {
          if (silbe.position < st.start || silbe.position >= st.ende) return;
          const s = el("span", "silbe", silbe.text);
          s.style.left = (st.spalte + silbe.position - st.start) / system.spalten * 100 + "%";
          s.dataset.baustein = st.gruppe.baustein.id;
          s.dataset.text = textIndex;
          s.dataset.silbe = i;
          zeile.appendChild(s);
        });
      });
      e.appendChild(zeile);
    }
  }

  // Verkleinert den Liedtext so weit, dass sich Nachbarsilben nicht überdecken.
  function passeTextAn(container) {
    const zeilen = Array.from(container.querySelectorAll(".textzeile"));
    zeilen.forEach(function (z) { z.style.removeProperty("--skala"); });
    const faktoren = zeilen.map(function (z) {
      const felder = Array.from(z.querySelectorAll(".silbe"), function (s) {
        return { links: s.offsetLeft, breite: s.offsetWidth };
      }).sort(function (a, b) { return a.links - b.links; });
      return felder.reduce(function (min, f, i) {
        const platz = (i + 1 < felder.length ? felder[i + 1].links : z.clientWidth) - f.links;
        return f.breite > 0 ? Math.min(min, platz / (f.breite + 1)) : min;
      }, 1);
    });
    // Eine gemeinsame Größe wirkt ruhiger; nur sehr volle Zeilen weichen ab.
    const gemeinsam = Math.max(0.75, Math.min.apply(null, faktoren.concat(1)));
    zeilen.forEach(function (z, i) {
      z.style.setProperty("--skala", Math.max(0.5, Math.min(gemeinsam, faktoren[i])).toFixed(3));
    });
  }

  // opt: { ansicht, interaktiv, stimmenFilter, blass, nurBausteine, grau, melodie: Melodie-Zeile zeigen }
  function renderPartitur(lied, container, opt) {
    opt = Object.assign({ tonart: PG.Harmonie.tonartVon(lied) }, opt);
    const ansicht = opt.ansicht || lied.ansicht;
    opt.noten = opt.melodie && PG.Notenzeile.sichtbar(lied) ? PG.Notenzeile.rahmen(lied, opt.tonart) : null;
    const stimmen = lied.stimmen.filter(function (s) {
      return opt.stimmenFilter && opt.stimmenFilter.includes(s.id) || !s.aus && (!opt.stimmenFilter || opt.blass);
    });
    const systeme = baueSysteme(lied, baueGruppen(lied, ansicht, opt.nurBausteine));

    const kopf = el("header", "partitur-kopf");
    kopf.appendChild(el("h2", null, lied.titel || "Ohne Titel"));
    if (ansicht === "kompakt" && !opt.nurBausteine) {
      const folge = M.zeitachse(lied).filter(function (e) { return !e.istAuftakt; })
        .map(function (e) { return M.abschnittName(e.baustein, e.textIndex); });
      kopf.appendChild(el("p", "ablauf-zeile", folge.join("  →  ")));
    }
    kopf.appendChild(el("span", "taktart", lied.taktart + "-Takt"));

    const textzeilen = Math.max.apply(null, [0].concat(systeme.map(function (s) {
      return Math.max.apply(null, s.takte.map(function (t) { return t.gruppe.texte.length; }));
    })));
    container.style.setProperty("--stimme", stimmenhoehe(lied, stimmen, textzeilen));
    container.classList.toggle("grau", !!opt.grau);
    container.replaceChildren(kopf);
    systeme.forEach(function (s, i) {
      s.element = zeichneSystem(lied, s, stimmen, opt, i === 0, i === systeme.length - 1);
      container.appendChild(s.element);
    });
    gezeichnet.set(container, systeme);
    passeTextAn(container);
  }

  // --- Markierung beim Abspielen ------------------------------------------------

  const gezeichnet = new WeakMap(); // Blatt -> Systeme
  const marke = el("div", "laufmarke");
  let markiert = null; // System, in dem die Markierung steht

  // Hebt den Schlag hervor, der gerade klingt; schlag zählt über das ganze Lied, null räumt auf.
  // Kompakte Ansicht: Beim Wiederholen springt die Markierung in denselben Abschnitt zurück.
  function markiere(container, lied, schlag) {
    let rest = schlag, stelle = -1;
    if (schlag !== null && schlag >= 0) {
      stelle = M.zeitachse(lied).findIndex(function (e) {
        if (rest < e.baustein.laengeViertel) return true;
        rest -= e.baustein.laengeViertel;
        return false;
      });
    }
    const i = Math.floor(rest);
    let takt = null;
    const system = stelle >= 0 && (gezeichnet.get(container) || []).find(function (s) {
      takt = s.takte.find(function (t) { return t.gruppe.stellen.includes(stelle) && i >= t.start && i < t.ende; });
      return takt;
    });
    container.querySelectorAll(".note.klingt").forEach(function (n) { n.classList.remove("klingt"); });
    if (!system) {
      marke.remove();
      markiert = null;
      return;
    }
    const zeilen = getComputedStyle(system.element).gridTemplateRows.split(" ").length;
    setze(marke, ERSTE_SPALTE + takt.spalte + i - takt.start, 1, 2, zeilen - 2);
    if (marke.parentElement !== system.element) system.element.appendChild(marke);
    system.element.querySelectorAll('.note[data-baustein="' + CSS.escape(takt.gruppe.baustein.id) + '"]').forEach(function (n) {
      if (rest >= n.dataset.von && rest < n.dataset.bis) n.classList.add("klingt");
    });
    if (markiert === system) return;
    markiert = system;
    const r = system.element.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      system.element.scrollIntoView({ block: "center", behavior: ruhig ? "auto" : "smooth" });
    }
  }

  PG.el = el;
  PG.Render = { renderPartitur: renderPartitur, markiere: markiere, passeTextAn: passeTextAn, vorschau: vorschau, schriftfarbe: schriftfarbe };
})();
