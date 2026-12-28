// Rhythmusvorschläge für Instrumente ohne Töne: leichte Muster auf ganzen Schlägen, passend
// zum Lied. Reine Rechnung, kein Zugriff auf die Oberfläche.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;
  const TROMMELN = ["rahmentrommel", "handtrommel", "djembe", "pauke", "ruehrtrommel"];

  // --- Was im Lied passiert ---------------------------------------------------------

  // Wann gesungen oder die Melodie gespielt wird, als [{ schlag, dauer }]
  function einsaetze(lied, b) {
    const quelle = PG.Harmonie.quelleVon(lied);
    const noten = quelle ? b.zellen[quelle.id].map(function (z, i) { return z.anschlag ? i : -1; }).filter(function (i) { return i >= 0; }) : [];
    const text = b.texte.find(function (t) { return t.silben.length; });
    const orte = noten.length ? noten : text ? text.silben.map(function (s) { return Math.floor(s.position); }) : [];
    const sortiert = Array.from(new Set(orte)).sort(function (x, y) { return x - y; });
    return sortiert.map(function (s, i) { return { schlag: s, dauer: (i + 1 < sortiert.length ? sortiert[i + 1] : b.laengeViertel) - s }; });
  }

  // --- Muster: je Schlag "x" = anschlagen, "s" = stoppen, "" = nichts -------------------

  function leer(b) { return Array(b.laengeViertel).fill(""); }

  function aufSchlaegen(schlaege) {
    return function (lied, b, vpt) { return leer(b).map(function (_, i) { return schlaege.includes(i % vpt) ? "x" : ""; }); };
  }
  const metrum = aufSchlaegen([0]);
  function puls(lied, b, vpt) { return aufSchlaegen(vpt === 6 ? [0, 3] : [0, 1, 2, 3])(lied, b, vpt); }

  function textrhythmus(lied, b) {
    const r = leer(b);
    einsaetze(lied, b).forEach(function (e) { r[e.schlag] = "x"; });
    return r;
  }

  // Spielt in die Lücken: dort, wo ein langer Ton klingt oder Pause ist
  function antwort(lied, b, vpt) {
    const r = leer(b);
    einsaetze(lied, b).forEach(function (e) {
      for (let i = e.schlag + 1; i < Math.min(e.schlag + e.dauer, e.schlag + (vpt === 6 ? 6 : 4)); i++) if (vpt !== 6 || i % 3 === 0) r[i] = "x";
    });
    return r;
  }

  // Ein gehaltener Klang vom Schlag `von` bis zum Stopp auf `bis`
  function halten(r, von, bis) {
    r[von] = "x";
    if (bis > von && bis < r.length) r[bis] = "s";
  }

  function langeToene(lied, b, vpt) {
    const r = leer(b);
    for (let t = 0; t < b.laengeViertel; t += vpt) {
      const lang = einsaetze(lied, b).filter(function (e) { return e.schlag >= t && e.schlag < t + vpt && Math.min(e.dauer, t + vpt - e.schlag) >= 2; })
        .sort(function (x, y) { return y.dauer - x.dauer; })[0];
      if (lang) halten(r, lang.schlag, t + vpt - 1);
    }
    return r;
  }

  // Jeder n-te Takt ab Takt `ab` klingt ganz.
  function takte(n, ab) {
    return function (lied, b, vpt) {
      const r = leer(b);
      for (let t = ab * vpt; t < b.laengeViertel; t += n * vpt) halten(r, t, t + vpt - 1);
      return r;
    };
  }

  // --- Auswahl je Instrument: leicht zuerst ------------------------------------------------

  function ideen(lied, s) {
    const vpt = PG.Model.viertelProTakt(lied.taktart);
    const P = { name: vpt === 6 ? "Puls auf Schlag 1 und 4" : "Puls, jeder Schlag", muster: puls }, E = { name: "Metrum, Betonung auf der 1", muster: metrum };
    const refrain = lied.bausteine.some(function (b) { return b.typ === "Refrain"; }) && lied.bausteine.some(function (b) { return b.typ !== "Refrain"; });
    const L = { name: "klingt auf den langen Tönen", muster: langeToene };
    if (s.klangart === "schwebe") return [L, { name: "klingt in jedem zweiten Takt", muster: takte(2, 0) }, { name: "klingt alle vier Takte", muster: takte(4, 0) }];
    if (s.klangart === "bewegung") return [L, { name: "klingt in jedem zweiten Takt", muster: takte(2, 1) }, { name: "klingt in jedem Takt", muster: takte(1, 0) }];
    const halbe = vpt === 4 ? [{ name: "auf Schlag 1 und 3", muster: aufSchlaegen([0, 2]) }] : [];
    if (TROMMELN.includes(s.instrument)) {
      const wechsel = refrain ? [{
        name: "Metrum, im Refrain Puls",
        muster: function (l, b, v) { return (b.typ === "Refrain" ? puls : metrum)(l, b, v); }
      }] : [];
      return (s.instrument === "pauke" ? [E].concat(halbe, wechsel, P) : [P, E].concat(wechsel, halbe));
    }
    const gegen = { 2: ["auf Schlag 2", [1]], 3: ["auf Schlag 2 und 3", [1, 2]], 4: ["auf Schlag 2 und 4", [1, 3]], 6: ["schaukelnd auf 1, 3, 4 und 6", [0, 2, 3, 5]] }[vpt];
    return (halbe.length ? halbe : [E]).concat(
      { name: "Antwort, wenn der Gesang Pause hat", muster: antwort }, { name: gegen[0], muster: aufSchlaegen(gegen[1]) },
      { name: "Textrhythmus, spielt die Silben mit", muster: textrhythmus }, P);
  }

  // Alle Vorschläge für eine Stimme mit fertigen Mustern; was im ganzen Lied leer bliebe oder doppelt ist, fällt weg.
  function vorschlaege(lied, s) {
    const vpt = PG.Model.viertelProTakt(lied.taktart), gesehen = new Set();
    return ideen(lied, s).map(function (x) {
      const muster = lied.bausteine.map(function (b) { return x.muster(lied, b, vpt); });
      return { name: x.name, muster: muster, kennung: muster.map(function (m) { return m.join(","); }).join("|") };
    }).filter(function (x) {
      if (!x.kennung.includes("x") || gesehen.has(x.kennung)) return false;
      gesehen.add(x.kennung);
      return true;
    });
  }

  function kennungVon(lied, s) {
    return lied.bausteine.map(function (b) { return b.zellen[s.id].map(function (z) { return z.anschlag ? "x" : z.stopp ? "s" : ""; }).join(","); }).join("|");
  }

  // Schreibt den nächsten Vorschlag in alle Abschnitte und gibt seinen Namen zurück (null: kein Platz für Rhythmus).
  // Beim ersten Mal der leichteste, den noch kein anderes Schlaginstrument spielt, danach reihum.
  function vorschlagen(lied, s) {
    const liste = vorschlaege(lied, s);
    if (!liste.length) return null;
    const jetzt = liste.findIndex(function (x) { return x.kennung === kennungVon(lied, s); });
    const andere = new Set(lied.stimmen.filter(function (x) { return x !== s && !x.aus && !PG.Model.hatToene(x); }).map(kennungVon.bind(null, lied)));
    const reihe = liste.slice(jetzt + 1).concat(liste.slice(0, Math.max(0, jetzt)));
    const wahl = jetzt >= 0 ? reihe[0] || liste[0] : reihe.find(function (x) { return !andere.has(x.kennung); }) || reihe[0];
    lied.bausteine.forEach(function (b, i) {
      b.zellen[s.id].forEach(function (z, k) {
        z.anschlag = wahl.muster[i][k] === "x" ? true : null;
        z.stopp = wahl.muster[i][k] === "s";
      });
    });
    PG.Model.syncZellen(lied);
    return wahl.name;
  }

  PG.Rhythmus = { vorschlaege: vorschlaege, vorschlagen: vorschlagen };
})();
