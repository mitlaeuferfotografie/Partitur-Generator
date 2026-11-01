# 📋 Partitur-Generator

Ein Arbeitswerkzeug für Musik-Lehrkräfte (Grundschule), um vereinfachte
**Spiel-mit-Partituren** für Boomwhackers und Klassen-Instrumentarium selbst zu
erstellen: Kästchen statt Noten, Boomwhacker-Farben bzw. Klangzeichen, Liedtext
klein darüber, mehrere Stimmen untereinander. Gedacht zum Anzeigen an der
digitalen Tafel (Vollbild) und zum Ausdrucken (Gesamtpartitur oder
Einzelstimme).

Diese App ist **eigenständig** und gehört nicht zur „Musik-Apps“-Familie
desselben Accounts (kein Zurück-Link dorthin).

Fachlicher Hintergrund und Entscheidungen stehen in
[`Konzeptnotiz_Spiel-mit-Partitur_fuer_Code.md`](../Spiel-mit-Partitur/Konzeptnotiz_Spiel-mit-Partitur_fuer_Code.md)
(im Musikunterricht-Ordner, nicht Teil dieses Repos).

## Funktionsumfang (Version 1)

- Lied anlegen: Titel, Taktart (2/4, 3/4, 4/4), Auftakt (in Vierteln)
- Bausteine (Intro, Strophe, Refrain, Zwischenteil, Outro) mit Länge in Takten,
  beliebig vielen Textstrophen und freiem Ablauf (Bausteine mehrfach nutzbar)
- Bis zu 3 Stimmen, je ein Instrument aus 27 Klassen-Instrumenten (eigene
  SVG-Symbole) oder Boomwhacker
- Klangarten Punkt-/Schwebe-/Bewegungsklang mit automatischer Anschlag/Stopp-
  Logik (pro Stimme änderbar)
- Text-Ebene: Silben/Wörter frei über den Kästchen verschiebbar (Startzustand
  gleichmäßig verteilt)
- Zwei Ansichten: ausgeschrieben (linear) und kompakt (mit Wiederholungen,
  gestapelten Strophentexten)
- Tonname im Kästchen (abschaltbar)
- Tafel-Vollbild
- Speichern/Laden als `.json`-Datei, Autosave im Browser (`localStorage`)
- Druck über den Browser (Gesamtpartitur oder gefilterte Einzelstimme(n))

Vanilla HTML/CSS/JS, kein Build-Schritt, kein Backend.

## Lokal starten

```bash
node serve.js
```

Dann `http://localhost:5179` öffnen. (Ein einfacher `fetch()`-Aufruf für das
Beispiellied braucht einen Server statt `file://`.)

## Dateien

```
index.html                 Einzige HTML-Seite (Editor + Tafel-Ansicht)
style.css
model.js                   Datenmodell, localStorage, JSON-Export/Import
render.js                  Partitur-Rendering
print.js                   Druck-Dialog
script.js                  UI-Verdrahtung
data/instrumente.js        Instrumentenkatalog
data/boomwhacker-farben.js Boomwhacker-Farbkonstanten
assets/instrumente/*.svg   27 Instrumentensymbole
beispiel-lied.json         Beispiel mit gemeinfreiem Liedtext (Platzhalter)
```

## Hinweise

- **Boomwhacker-Chromatik:** Für die diatonischen Grundfarben gibt die
  Lehrkraft die Farben vor. Für die chromatischen Zwischentöne (C♯, D♯, F♯,
  G♯, A♯) gibt es keine einheitliche offizielle Hex-Tabelle; sie wurden in
  `data/boomwhacker-farben.js` als Mischfarbe der Nachbartöne gewählt und
  sollten bei Bedarf mit dem echten Boomwhacker-Set abgeglichen werden.
- **Urheberrecht:** Nur gemeinfreie Liedtexte oder Platzhaltertext ins
  öffentliche Repo. Das Beispiellied nutzt das traditionelle, gemeinfreie Lied
  „Alle meine Entchen“.
- **Impressum:** Offen, siehe Abschnitt 9 der Konzeptnotiz — muss vor
  Veröffentlichung auf das Impressum von `mitlaeuferfotografie.github.io`
  verlinkt werden (aktuell Platzhalter-Link in `index.html`).
