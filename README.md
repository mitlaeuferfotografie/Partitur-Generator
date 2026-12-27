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

## Funktionsumfang

- **Lied einfügen:** Liedtext mit Akkorden (über den Zeilen, als `[C]` im Text
  oder ChordPro) wird zu Abschnitten, Ablauf, Silben und Boomwhacker-Tönen
  (Grundton oder ganzer Dreiklang, auf Wunsch transponiert)
- **Aus Musikdatei:** Tempo, Taktanfänge, Akkorde und wiederkehrende Teile werden
  aus einer eigenen Aufnahme herausgehört, lassen sich anhören und korrigieren.
  Text wird nicht erkannt. Die Animation ist danach gleich synchron
- Bausteine (Intro, Strophe, Refrain, Zwischenteil, Outro) mit Länge in Takten,
  mehreren Textstrophen und freiem Ablauf; Taktarten 2/4, 3/4, 4/4, Auftakt
- Bis zu 3 Stimmen aus 28 Instrumenten mit eigenen SVG-Symbolen
- Kästchen antippen oder darüberwischen, fertige Begleitmuster über das
  Instrument links, Rückgängig/Wiederholen (Strg+Z / Strg+Y)
- Punkt-, Schwebe- und Bewegungsklang mit Anschlag und Stopp: Bei Schwebe- und
  Bewegungsklang setzt der erste Tipp den Anschlag, der zweite den Stopp
- Silben frei verschiebbar; getrennt wird nur an eingegebenen Bindestrichen
- Ansicht ausgeschrieben oder kompakt
- **Tafel:** Vollbild, seitenweise (Tippen rechts/links, Pfeiltasten)
- **Druck:** A4 quer, Auswahl von Stimmen und Abschnitten, S/W-Modus
- **Mitspiel-Animation:** Töne fallen oder laufen auf eine Linie zu, synchron zu
  eigener Musikdatei, YouTube-Video oder Metronom. Synchronisiert wird
  automatisch (Musikdatei) oder durch Tippen auf die „1“ jedes Taktes. Export als Video (nicht bei YouTube)
- Speichern/Öffnen als `.partitur.json`, Autosave im Browser

Vanilla HTML/CSS/JS, kein Build-Schritt, kein Backend. Musikdateien bleiben auf
dem Gerät. YouTube wird erst geladen, wenn man dort auf „Laden“ klickt.

## Lokal starten

```bash
node serve.js
```

Dann `http://localhost:5179` öffnen. Bis auf YouTube funktioniert auch ein
Doppelklick auf `index.html`.

## Dateien

```
index.html                 Einzige HTML-Seite
style.css                  Partitur-Maße in cqw (Prozent der Blattbreite)
model.js                   Datenmodell, Speichern/Laden
import.js                  Liedtext mit Akkorden -> Lied
render.js                  Partitur als CSS-Raster (ein Raster je System)
print.js                   Druck-Dialog und Druckblatt
script.js                  Oberfläche, Kästchen-Eingabe, Tafel
analyse.js                 Musikerkennung (reine Rechnung, ohne Oberfläche)
musik.js                   Dialog „Aus Musikdatei“
animation.js               Mitspiel-Animation, Synchronisation, Videoexport
data/instrumente.js        Instrumentenkatalog
data/boomwhacker-farben.js Farbkonstanten
data/beispiel-lied.js      Beispiel „Alle meine Entchen“ (gemeinfrei)
assets/instrumente/*.svg   Instrumentensymbole
```

## Hinweise

- **Boomwhacker-Chromatik:** Die Farben der Halbtöne sind Mischfarben der
  Nachbartöne und sollten mit dem echten Set abgeglichen werden.
- **Agogo** ist als Punktklang voreingestellt (in der Konzeptnotiz nicht
  festgelegt).
- **Musikerkennung:** Ergebnis ist ein Entwurf. Verglichen mit gedruckten Noten
  stimmten bei neun Aufnahmen je nach Lied etwa 70 bis 100 % der Schläge; am besten bei klarer
  Begleitung und gleichmäßigem Tempo, schwächer bei jazzigen Akkorden. Erkannt
  werden nur Dur- und Moll-Dreiklänge.
- **Urheberrecht:** Nur gemeinfreie Liedtexte oder Platzhaltertext ins Repo.
- **Spotify/YouTube:** Eine automatische Analyse von Songs dieser Dienste ist
  nicht vorgesehen: Spotify hat die Analyse-Schnittstelle für neue Apps
  geschlossen, YouTube untersagt das Herauslösen der Tonspur.
