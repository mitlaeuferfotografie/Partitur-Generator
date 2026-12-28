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
    // Wiederholungszeichen nur, wenn die Durchgänge wirklich direkt aufeinander folgen: ein Abschnitt
    // allein (A A A) oder mehrere immer im selben Wechsel (Strophe Refrain Strophe Refrain).
    for (let i = 0; i < gruppen.length;) {
      const g = gruppen[i], n = g.stellen.length, breite = n > 1 ? g.stellen[1] - g.stellen[0] : 1, block = gruppen.slice(i, i + breite);
      const passt = n > 1 && block.length === breite && block.every(function (x, k) {
        return x.stellen.length === n && x.stellen.every(function (s, d) { return s === g.stellen[0] + d * breite + k; });
      });
      if (n > 1 && !(passt && breite > 1)) g.name = g.baustein.name + " (" + n + "×)";
      if (!passt) { i += 1; continue; }
      if (breite > 1) block.forEach(function (x) { x.name = x.baustein.name; });
      g.wdhAnfang = true;
      block[breite - 1].wdhEnde = true;
      if (breite > 1) block[breite - 1].mal = n + "×";
      i += breite;
    }
    return gruppen;
  }

  function baueSysteme(lied, gruppen, takteProZeile) {
    const vpt = M.viertelProTakt(lied.taktart);
    const systeme = [];
    let s = null;
    let nummer = 0;
    gruppen.forEach(function (g) {
      const laenge = g.baustein.laengeViertel;
      for (let start = 0; start < laenge; start += vpt) {
        const nurAuftakt = s && s.takte.every(function (t) { return t.gruppe.istAuftakt; });
        const voll = s && s.takte.filter(function (t) { return !t.gruppe.istAuftakt; }).length >= takteProZeile;
        if (!s || voll || (start === 0 && lied.abschnittNeueZeile && !nurAuftakt)) {
          s = { takte: [], schlaege: 0 };
          systeme.push(s);
        }
        const ende = Math.min(laenge, start + vpt);
        if (!g.istAuftakt) nummer += 1;
        s.takte.push({
          gruppe: g, start: start, ende: ende, spalte: s.schlaege,
          nummer: g.istAuftakt ? null : nummer, erster: start === 0, letzter: ende === laenge,
          wdhAnfang: start === 0 && !!g.wdhAnfang, wdhEnde: ende === laenge && !!g.wdhEnde, schluss: ende === laenge && g === gruppen[gruppen.length - 1]
        });
        s.schlaege += ende - start;
      }
    });
    systeme.forEach(function (x) { x.spalten = Math.max(x.schlaege, takteProZeile * vpt); });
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
    const markenHoehe = system.takte.some(function (t) { return t.erster || t.wdhEnde && t.gruppe.mal; }) ? "var(--marken)" : ".4cqw";
    e.style.gridTemplateRows = [markenHoehe].concat(mitNoten ? [opt.noten.hoehe / 10 + "cqw"] : [],
      Array(textzeilen).fill("var(--text)"), stimmen.map(function (s, i) { return opt.echteNoten ? opt.staebe[i].hoehe / 10 + "cqw" : "calc(var(--stimme) * " + opt.hoehen[i] + ")"; }), "var(--nummern)").join(" ");

    if (stimmen.length) e.appendChild(setze(el("div", "klammer"), 1, 1, ersteStimme, stimmen.length));

    system.takte.forEach(function (t) {
      const spalte = ERSTE_SPALTE + t.spalte;
      if (t.erster) e.appendChild(setze(el("div", "marke", t.gruppe.name), spalte, system.spalten - t.spalte, 1));
      if (t.wdhEnde && t.gruppe.mal) e.appendChild(setze(el("div", "marke mal", t.gruppe.mal), spalte, t.ende - t.start, 1));
      const klasse = "taktstrich" + (t.wdhAnfang ? " wdh-anfang" : "");
      if (!opt.echteNoten) e.appendChild(setze(el("div", klasse), spalte, 1, ersteStimme, stimmen.length));
      if (t.nummer) e.appendChild(setze(el("div", "taktnummer", t.nummer), spalte, 1, nummernZeile));
      if (t.wdhEnde && !opt.echteNoten) {
        e.appendChild(setze(el("div", "taktstrich am-ende wdh-ende"), spalte + t.ende - t.start - 1, 1, ersteStimme, stimmen.length));
      }
    });
    const letzteSpalte = ERSTE_SPALTE + system.schlaege - 1;
    if (!opt.echteNoten) e.appendChild(setze(el("div", "taktstrich am-ende" + (istLetztes ? " schluss" : "")), letzteSpalte, 1, ersteStimme, stimmen.length));

    if (mitNoten) {
      const kopf = el("button", "notenname");
      kopf.type = "button";
      kopf.title = "Melodie: hören, ausblenden oder als Stimme übernehmen";
      kopf.append(el("span", null, "Melodie"), PG.Notenzeile.kopf(opt.noten, opt.echteNoten && istErstes));
      e.appendChild(setze(kopf, 1, 2, 2));
      if (!opt.echteNoten) e.appendChild(setze(el("div", "notengrund"), 1, 2 + system.spalten, 2));
      const noten = PG.Notenzeile.zeile(system, stuecke, opt.noten, M.viertelProTakt(lied.taktart), { erste: true, letzte: true });
      e.appendChild(setze(noten, ERSTE_SPALTE, system.spalten, 2));
    }
    zeichneText(e, system, stuecke, textzeilen, 2 + mitNoten);

    stimmen.forEach(function (stimme, nr) {
      const zeile = ersteStimme + nr;
      const instr = PG.instrumentById(stimme.instrument);
      const blass = opt.stimmenFilter && !opt.stimmenFilter.includes(stimme.id);
      const teile = [];
      if (opt.echteNoten) {
        const r = opt.staebe[nr], name = el("div", "notenname");
        name.append(el("span", null, !istErstes && stimme.name === instr.name ? instr.kurz : stimme.name), PG.Notenzeile.kopf(r, istErstes));
        e.appendChild(setze(name, 2, 1, zeile));
        const lage = { erste: nr === 0, letzte: nr === stimmen.length - 1 };
        e.appendChild(setze(PG.Notenzeile.zeile(system, stuecke, r, M.viertelProTakt(lied.taktart), lage), ERSTE_SPALTE, system.spalten, zeile));
        return;
      }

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
          const mitte = lied.taktart === "6/8" && !st.gruppe.istAuftakt && i % 6 === 2; // Linie vor dem zweiten Schwerpunkt
          const zelle = el("div", mitte ? "zelle mitte" : "zelle");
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
  function stimmenhoehe(hoehen, textzeilen) {
    const platz = 40 - 2.5 * Math.max(0, textzeilen - 1); // cqw bei Bildformat 16:9, neben Titel, Marken und Text
    const summe = hoehen.reduce(function (n, h) { return n + h; }, 0);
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

  // Verkleinert den Liedtext, damit sich Nachbarsilben nicht überdecken. Was dann noch zu dicht
  // steht, rückt etwas nach rechts.
  function passeTextAn(container) {
    const zeilen = Array.from(container.querySelectorAll(".textzeile"));
    zeilen.forEach(function (z) {
      z.style.removeProperty("--skala");
      z.querySelectorAll(".silbe").forEach(function (s) { s.style.marginLeft = ""; });
    });
    const faktoren = zeilen.map(function (z) {
      const felder = Array.from(z.querySelectorAll(".silbe"), function (s) {
        return { links: s.offsetLeft, breite: s.offsetWidth };
      }).sort(function (a, b) { return a.links - b.links; });
      const summe = felder.reduce(function (n, f) { return n + f.breite + 1; }, 0);
      z.dataset.eng = summe ? Math.min(1, z.clientWidth / summe) : 1;
      return felder.reduce(function (min, f, i) {
        const platz = (i + 1 < felder.length ? felder[i + 1].links : z.clientWidth) - f.links;
        return f.breite > 0 ? Math.min(min, platz / (f.breite + 1)) : min;
      }, 1);
    });
    // Eine gemeinsame Größe wirkt ruhiger; nur sehr volle Zeilen weichen ab.
    const gemeinsam = Math.max(0.75, Math.min.apply(null, faktoren.concat(1)));
    zeilen.forEach(function (z, i) {
      const kleinste = Math.min(0.7, +z.dataset.eng * 0.97);
      z.style.setProperty("--skala", Math.max(0.4, kleinste, Math.min(gemeinsam, faktoren[i])).toFixed(3));
    });
    const plaetze = zeilen.map(function (z) {
      const felder = Array.from(z.querySelectorAll(".silbe"), function (s) {
        return { s: s, soll: s.offsetLeft, links: s.offsetLeft, breite: s.offsetWidth };
      }).sort(function (a, b) { return a.links - b.links; });
      felder.forEach(function (f, i) {
        if (i) f.links = Math.max(f.links, felder[i - 1].links + felder[i - 1].breite);
      });
      let ende = z.clientWidth;
      for (let i = felder.length - 1; i >= 0 && felder[i].links + felder[i].breite > ende; i--) {
        felder[i].links = Math.max(0, ende - felder[i].breite);
        ende = felder[i].links;
      }
      return { felder: felder, breite: z.clientWidth };
    });
    plaetze.forEach(function (p) {
      p.felder.forEach(function (f) {
        if (f.links !== f.soll) f.s.style.marginLeft = ((f.links - f.soll) / p.breite * 100).toFixed(3) + "%";
      });
    });
  }

  // opt: { ansicht, interaktiv, stimmenFilter, blass, nurBausteine, grau, melodie: Melodie-Zeile zeigen,
  //   echteNoten: alle Stimmen als Noten, bunt: Notenköpfe farbig, takteProZeile, zusatz: steht hinter dem Titel }
  function renderPartitur(lied, container, opt) {
    opt = Object.assign({ tonart: PG.Harmonie.tonartVon(lied) }, opt);
    const ansicht = opt.ansicht || lied.ansicht;
    const druck = !!opt.echteNoten;
    opt.noten = opt.melodie && PG.Notenzeile.sichtbar(lied) ? PG.Notenzeile.rahmen(lied, opt.tonart, { druck: druck, bunt: opt.bunt }) : null;
    const stimmen = lied.stimmen.filter(function (s) {
      return opt.stimmenFilter && opt.stimmenFilter.includes(s.id) || !s.aus && (!opt.stimmenFilter || opt.blass);
    });
    if (druck) opt.staebe = stimmen.map(function (s) { return PG.Notenzeile.rahmen(lied, opt.tonart, { stimme: s, druck: true, bunt: opt.bunt }); });
    const systeme = baueSysteme(lied, baueGruppen(lied, ansicht, opt.nurBausteine), opt.takteProZeile || lied.takteProZeile);

    const kopf = el("header", "partitur-kopf");
    kopf.appendChild(el("h2", null, (lied.titel || "Ohne Titel") + (opt.zusatz ? ": " + opt.zusatz : "")));
    if (ansicht === "kompakt" && !opt.nurBausteine) {
      const folge = M.zeitachse(lied).filter(function (e) { return !e.istAuftakt; })
        .map(function (e) { return M.abschnittName(e.baustein, e.textIndex); });
      if (folge.length > 1) kopf.appendChild(el("p", "ablauf-zeile", folge.join("  →  ")));
    }
    kopf.appendChild(el("span", "taktart", lied.taktart + "-Takt"));

    const textzeilen = Math.max.apply(null, [0].concat(systeme.map(function (s) {
      return Math.max.apply(null, s.takte.map(function (t) { return t.gruppe.texte.length; }));
    })));
    opt.hoehen = stimmen.map(function (s) { return zeilenhoehe(lied, s); });
    container.style.setProperty("--stimme", stimmenhoehe(opt.hoehen, textzeilen));
    container.classList.toggle("grau", !!opt.grau);
    container.classList.toggle("noten-blatt", druck);
    // Unveränderte Systeme bleiben stehen. Das spart beim Bearbeiten langer Lieder fast die ganze Arbeit.
    if (container.contains(marke)) markierungWeg(container);
    const vorrat = new Map(), allgemein = druck ? null : JSON.stringify([Object.assign({}, lied, { titel: 0, bausteine: 0, auftaktBaustein: 0, ablauf: 0, animation: 0 }),
      stimmen, Object.assign({}, opt, { zusatz: 0 })]);
    (gezeichnet.get(container) || []).forEach(function (s) {
      // Beim Tippen, Ziehen oder Auswählen wurde hier von Hand etwas verändert.
      if (s.inhalt && !s.element.querySelector(".gemalt, .gezogen, .gewaehlt")) vorrat.set(s.inhalt, s.element);
    });
    systeme.forEach(function (s, i) {
      const erstes = i === 0, letztes = i === systeme.length - 1;
      s.inhalt = druck ? null : allgemein + JSON.stringify([erstes, letztes, s.spalten]) + inhaltVon(s, stimmen);
      s.element = vorrat.get(s.inhalt);
      vorrat.delete(s.inhalt);
      if (s.element) s.element.hidden = false;
      else s.element = zeichneSystem(lied, s, stimmen, opt, erstes, letztes);
    });
    einsetzen(container, [kopf].concat(systeme.map(function (s) { return s.element; })));
    gezeichnet.set(container, systeme);
    passeTextAn(container);
  }

  // Alles aus den Abschnitten, was in diesem System zu sehen ist. Ist es gleich geblieben, sieht das
  // System gleich aus. Wer in zeichneSystem etwas Neues aus dem Lied liest, muss es hier ergänzen.
  function inhaltVon(system, stimmen) {
    return JSON.stringify([system.takte.map(function (t) {
      return Object.assign({}, t, { gruppe: [t.gruppe.baustein.id, t.gruppe.name, t.gruppe.mal, t.gruppe.texte] });
    }), baueStuecke(system).map(function (st) {
      const b = st.gruppe.baustein, hier = function (von, bis) { return von < st.ende && bis > st.start; };
      return [b.istAuftakt, b.laengeViertel, stimmen.map(function (s) {
        const zellen = b.zellen[s.id];
        return [zellen.slice(st.start, st.ende), M.klingtNach(s) && M.bloecke(zellen).filter(function (x) { return hier(x.start, x.ende); })
          .map(function (x) { return [x, zellen[x.start]]; })];
      }), st.gruppe.texte.map(function (nr) {
        const text = b.texte[nr];
        return [text.label, text.silben.map(function (s, i) { return s.position >= st.start && s.position < st.ende ? [i, s] : 0; }).filter(Boolean)];
      }), (b.melodie || []).map(function (n, nr) { return hier(n.start, n.start + n.dauer) ? [nr, n] : 0; }).filter(Boolean)];
    })]);
  }

  // Wie replaceChildren, aber was schon an seinem Platz steht, bleibt unberührt.
  function einsetzen(container, neu) {
    const bleibt = new Set(neu);
    Array.from(container.childNodes).forEach(function (e) { if (!bleibt.has(e)) e.remove(); });
    neu.forEach(function (e, i) { if (container.childNodes[i] !== e) container.insertBefore(e, container.childNodes[i] || null); });
  }

  // --- Markierung beim Abspielen ------------------------------------------------

  const gezeichnet = new WeakMap(); // Blatt -> Systeme
  const marke = el("div", "laufmarke");
  let markiert = null; // System, in dem die Markierung steht
  let zuletzt = null; // { system, takt, i, noten }: solange der Schlag derselbe ist, ändern sich nur die Noten

  function markierungWeg(container) {
    container.querySelectorAll(".note.klingt").forEach(function (n) { n.classList.remove("klingt"); });
    marke.remove();
    zuletzt = null;
  }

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
    if (!system) {
      if (zuletzt || markiert) markierungWeg(container);
      markiert = null;
      return;
    }
    if (!zuletzt || zuletzt.system !== system || zuletzt.takt !== takt || zuletzt.i !== i) markeSetzen(container, system, takt, i);
    zuletzt.noten.forEach(function (n) {
      const an = rest >= n.von && rest < n.bis;
      if (an !== n.an) { n.an = an; n.e.classList.toggle("klingt", an); }
    });
  }

  function markeSetzen(container, system, takt, i) {
    container.querySelectorAll(".note.klingt").forEach(function (n) { n.classList.remove("klingt"); });
    const zeilen = getComputedStyle(system.element).gridTemplateRows.split(" ").length;
    setze(marke, ERSTE_SPALTE + takt.spalte + i - takt.start, 1, 2, zeilen - 2);
    if (marke.parentElement !== system.element) system.element.appendChild(marke);
    const noten = system.element.querySelectorAll('.note[data-baustein="' + CSS.escape(takt.gruppe.baustein.id) + '"]');
    zuletzt = { system: system, takt: takt, i: i, noten: Array.from(noten, function (n) { return { e: n, von: +n.dataset.von, bis: +n.dataset.bis, an: false }; }) };
    if (markiert === system) return;
    markiert = system;
    const r = system.element.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) {
      const ruhig = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      system.element.scrollIntoView({ block: "center", behavior: ruhig ? "auto" : "smooth" });
    }
  }

  // Welcher Schlag des Liedes liegt unter dem Zeiger? null, wenn dort keiner ist.
  function schlagBei(container, lied, e) {
    const s = (gezeichnet.get(container) || []).find(function (x) { return x.element.contains(e.target); });
    const zelle = s && Array.from(s.element.querySelectorAll(".zelle")).find(function (z) {
      const r = z.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX < r.right;
    });
    if (!zelle) return null;
    const spalte = parseInt(zelle.style.gridColumn, 10) - ERSTE_SPALTE;
    const t = s.takte.find(function (x) { return spalte >= x.spalte && spalte < x.spalte + x.ende - x.start; });
    return M.zeitachse(lied).slice(0, t.gruppe.stellen[0]).reduce(function (n, x) { return n + x.baustein.laengeViertel; }, 0) + t.start + spalte - t.spalte;
  }

  PG.el = el;
  PG.Render = { renderPartitur: renderPartitur, markiere: markiere, schlagBei: schlagBei, passeTextAn: passeTextAn, vorschau: vorschau, schriftfarbe: schriftfarbe };
})();
