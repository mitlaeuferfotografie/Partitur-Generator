// Trennt deutsche Wörter in Singsilben: „Sonne“ wird „Son-ne“, „aber“ wird „a-ber“. Nur Regeln, kein
// Wörterbuch. Zusammensetzungen gelingen nicht immer, die Lehrkraft kann jeden Bindestrich ändern.
window.PG = window.PG || {};

(function () {
  "use strict";
  const PG = window.PG;

  const VORSILBEN = ("auseinander wieder unter hinter gegen durch über empor nieder fort heim ent ver zer auf aus ein vor her hin mit " +
    "weg los nach zurück zusammen be ge er un an ab um zu da").split(" ").sort(function (a, b) { return b.length - a.length; });
  // Womit nach einer Vorsilbe oder in Zusammensetzungen ein neues Wort mit Vokal beginnt
  const MIT_VOKAL = "(?:abend|abenteuer|acht|affe|all|alt|ander|anfang|angel|angst|anstalt|anlass|antwort|apfel|arbeit|arm|art|atem|atm|aufgang|auf|auge|aus|eck|ehr|eier|eil|einander|ein|eis|elefant|" +
    "end|engel|ente|erde|ernst|esel|ess|eule|igel|inne|insel|irr|obacht|öffn|ohr|ordn|ort|übe|uhr|um|unter)";
  // Damit kann ein Wort beginnen
  const ANLAUT = /^(?:schl|schm|schn|schr|schw|str|spr|spl|pfl|pfr|st|sp|pf|bl|br|dr|fl|fr|gl|gr|gn|kl|kn|kr|pl|pr|tr|zw|qu|sch|ch|ph|th|[bcdfghjklmnprstvwxz])?[aeiouyäöü]/;
  const ENDUNG = /^(?:e|e[nrsml]|e[nr]s|ern|eln|ere[nrsm]?|ig.*|isch.*|ung.*|in|innen|lich.*|lein.*|los.*|ling.*|ler.*|ner.*|nis.*)$/;
  // Zweite Wortteile, deren Anfang sonst an die Silbe davor rutscht
  const GRUNDWORT = "(?:gespenst|stiefel|tochter|(?<!g)lied)";
  const AUSNAHMEN = {
    einmaleins: "ein-mal-eins",
    abend: "a-bend", ananas: "a-na-nas", bleistift: "blei-stift", knoblauch: "knob-lauch", rathaus: "rat-haus", museum: "mu-se-um",
    drehorgel: "dreh-or-gel", baustelle: "bau-stel-le", donnerstag: "don-ners-tag", dienstag: "diens-tag", samstag: "sams-tag", geburtstag: "ge-burts-tag"
  };

  // --- Ein Wortteil ohne Vorsilbe ---------------------------------------------------------------

  // An welchen Stellen im klein geschriebenen Wort wird getrennt?
  function grenzen(w, ab, aus) {
    const rest = w.slice(ab);
    const fertig = Object.keys(AUSNAHMEN).find(function (x) { return rest.startsWith(x) && (rest.length - x.length < 3 || ANLAUT.test(rest.slice(x.length))); });
    if (fertig) {
      let ort = ab;
      AUSNAHMEN[fertig].split("-").slice(0, -1).forEach(function (s) { aus.add(ort += s.length); });
      if (/^[aeiouäöü]/.test(rest.slice(fertig.length))) aus.add(ab + fertig.length - 1);
      else if (rest.length - fertig.length > 2) { aus.add(ab + fertig.length); grenzen(w, ab + fertig.length, aus); }
      return;
    }
    const vorsilbe = VORSILBEN.find(function (v) {
      const danach = rest.slice(v.length);
      if (!rest.startsWith(v) || danach.length < 3 || !/[aeiouyäöü]/.test(danach)) return false;
      if (/^[aeiouyäöü]/.test(danach)) return new RegExp("^" + MIT_VOKAL).test(danach);
      return ANLAUT.test(danach) && !/^st(?:e|e[nrsm]|ens|ern)$/.test(danach);
    });
    if (vorsilbe) {
      einfach(w, ab, ab + vorsilbe.length, aus);
      aus.add(ab + vorsilbe.length);
      grenzen(w, ab + vorsilbe.length, aus);
      return;
    }
    const fuge = new RegExp("^(.{2,}(?:e[nrl]s?|ern)|(?:haus|mittag|rings|nacht|wald|schul))" + MIT_VOKAL + "|^(.*[aeiouäöü].+)(?:abend|" + GRUNDWORT + ")").exec(rest);
    if (fuge) {
      const ort = ab + (fuge[1] || fuge[2]).length;
      einfach(w, ab, ort, aus);
      aus.add(ort);
      grenzen(w, ort, aus);
      return;
    }
    einfach(w, ab, w.length, aus);
  }

  function einfach(w, ab, bis, aus) {
    const teil = w.slice(ab, bis);
    const vokale = /äu|au|eu|ei|ai|oi|ou|ie|aa|ee|oo|[aeiouäöü]y|ui$|[aeiouyäöü]/g, kerne = [];
    for (let m = vokale.exec(teil); m; m = vokale.exec(teil)) {
      if (m[0] === "u" && teil[m.index - 1] === "q" || m[0] === "y" && !m.index) continue;
      const getrennt = m[0] === "ie" && /(?:famil|fer|lin|lil|ital|span|petersil|brasil|austral|kastan)$/.test(teil.slice(0, m.index)) ||
        m[0] === "eu" && /^eums?$/.test(teil.slice(m.index));
      if (getrennt) { kerne.push([m.index, 1], [m.index + 1, 1]); continue; }
      kerne.push([m.index, m[0].length]);
    }
    for (let i = 1; i < kerne.length; i++) {
      const von = kerne[i - 1][0] + kerne[i - 1][1], laute = teil.slice(von, kerne[i][0]);
      aus.add(ab + kerne[i][0] - anlaut(laute, teil.slice(0, von), teil.slice(kerne[i][0])));
    }
  }

  // Wie viele der Buchstaben zwischen zwei Vokalen gehören zur nächsten Silbe?
  function anlaut(laute, davor, danach) {
    if (!laute) return 0;
    if (/sch$/.test(laute) && danach === "en" && /(?:häu|mäu|bis|gläs|rös|näs|päus|radies)$/.test(davor + laute.slice(0, -3))) return 2;
    const z = laute.match(/sch|ch|ck|ph|th|qu|./g), n = z.length, ende = z[n - 1];
    if (n === 1) return ende.length;
    const paar = z[n - 2] + ende, lang = z.slice(-3).join("");
    if (/^s[pt]r$/.test(lang)) return n > 3 || lang === "spr" ? 3 : 2; // „As-tro-naut“, aber „Re-gen-strei-fen“
    if (/^pf[lr]$/.test(lang) && !ENDUNG.test(danach)) return 3;
    if (ENDUNG.test(danach) || ENDUNG.test(ende + danach) && /[ln]/.test(ende)) return ende.length;
    if (/^sch[lmnrw]$/.test(paar)) return paar.length;
    if (/^(?:[bfgkp][lr]|[dt]r|kn|zw)$/.test(paar)) {
      const vorher = z[n - 3] || "";
      if (vorher === "n" && /^(?:g[lr]|dr)$/.test(paar) || /[lr]/.test(vorher) && paar === "dr") return ende.length;
      return 2;
    }
    if (n > 2 && paar === "sp") return 2;
    if (n > 2 && paar === "pf" && z[n - 3] !== "m") return 2;
    if (n > 2 && paar === "st") {
      if (/^ern/.test(danach)) return davor.length > 3 ? 2 : 1;
      return /^(?:e(?:[nrsml]|$)|ag|i[gn])/.test(danach) ? 1 : 2;
    }
    return ende.length;
  }

  // --- Wörter und Lieder ------------------------------------------------------------------------

  function wortTrennen(wort) {
    const treffer = /^([^a-zäöüß]*)([a-zäöüß]+)([^a-zäöüß]*)$/i.exec(wort); // auch mit Satzzeichen, aber ohne Bindestrich
    if (!treffer || treffer[2].length < 3) return wort;
    const aus = new Set(), kern = treffer[2], klein = kern.toLowerCase();
    grenzen(klein, 0, aus);
    const orte = Array.from(aus).filter(function (o) { return o > 0 && o < kern.length; }).sort(function (a, b) { return a - b; });
    const teile = orte.concat(kern.length).map(function (o, i) { return kern.slice(i ? orte[i - 1] : 0, o); });
    // Jede Silbe braucht einen Vokal, sonst bleibt das Wort lieber ganz.
    return teile.every(function (t) { return /[aeiouyäöü]/i.test(t); }) ? treffer[1] + teile.join("-") + treffer[3] : wort;
  }

  // Die Regeln gelten nur für Deutsch. Englische Lieder bleiben, wie sie sind.
  function deutsch(woerter) {
    const zahl = function (liste) { return woerter.filter(function (w) { return liste.includes(w.toLowerCase().replace(/[^a-zäöüß']/g, "")); }).length; };
    return zahl(" der die das und ich du ist nicht ein eine wir es zu den mit auf im sie ihr".split(" ")) >=
      zahl(" the you and i to a my me it of is i'm that your on for be we don't are with".split(" "));
  }

  // Trennt alle Wörter eines Lieds, die noch keinen Bindestrich haben. Jedes Wort behält seinen Platz,
  // die neuen Silben folgen bis zum nächsten Wort. Ergebnis: Anzahl der getrennten Wörter.
  function trennen(lied) {
    const texte = lied.bausteine.concat(lied.auftaktBaustein || []).flatMap(function (b) {
      return b.texte.map(function (t) { return { b: b, t: t }; });
    });
    if (!deutsch(texte.flatMap(function (x) { return x.t.silben.map(function (s) { return s.text; }); }))) return 0;
    let anzahl = 0;
    texte.forEach(function (x) {
      const alt = x.t.silben.slice().sort(function (a, b) { return a.position - b.position; });
      x.t.silben = alt.flatMap(function (s, i) {
        if (s.text.endsWith("-") || i && alt[i - 1].text.endsWith("-")) return [s];
        const teile = wortTrennen(s.text).split("-");
        if (teile.length < 2 || s.text.includes("-")) return [s];
        anzahl++;
        const platz = (i + 1 < alt.length ? alt[i + 1].position : x.b.laengeViertel) - s.position, schritt = Math.min(1, platz / teile.length);
        return teile.map(function (t, k) {
          return Object.assign({}, k ? {} : s, {
            text: t + (k + 1 < teile.length ? "-" : ""),
            position: Math.round(Math.min(Math.max(s.position, x.b.laengeViertel - 0.1), s.position + k * schritt) * 100) / 100
          });
        });
      });
    });
    return anzahl;
  }

  PG.Silben = { wortTrennen: wortTrennen, deutsch: deutsch, trennen: trennen };
})();
