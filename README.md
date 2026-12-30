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

## Bedienung

Zu sehen ist nur die Partitur mit sechs Knöpfen: links „Datei“ (neues Lied, Öffnen,
Speichern) und „Bearbeiten“, rechts „Abspielen“, „Mitspielen“, „Drucken“ und „Tafel“.
Ein Klick auf den Namen der App oben links führt zur Startseite, die Partitur bleibt dort als erste Karte bereit.
Ändern lässt sich etwas erst nach „Bearbeiten“. Dann erscheinen Rückgängig, Töne,
Radierer und die Seitenspalte mit Stimmen, Abschnitten und Einstellungen.

Alle Fenster folgen denselben Regeln: Schließkreuz oben rechts, „Zurück“ oben links,
unten rechts „Abbrechen“ und daneben die Hauptaktion. Löschen hat einen Papierkorb,
kein Kreuz. Die Abspielleiste sitzt unten.

## Funktionsumfang

- **Lied einfügen:** Liedtext mit Akkorden (über den Zeilen, als `[C]` im Text
  oder ChordPro) wird zu Abschnitten, Ablauf, Silben und Boomwhacker-Tönen
  (Grundton oder ganzer Dreiklang, auf Wunsch transponiert). Kopfzeilen wie „Key“ oder „Capo“
  werden überlesen, „x2“ wiederholt die Zeile oder den Abschnitt
- **Akkorde im Netz suchen** (im Fenster „Lied einfügen“): öffnet die Suche von fünf Akkordseiten in einem
  kleinen Fenster neben der App, auf Handy und Tablet in einem neuen Tab. „Alle durchsuchen“ geht über DuckDuckGo.
  Die App liest dort nichts aus, die Treffer dienen zum Vergleichen
- **Aus Musikdatei:** Tempo, Taktanfänge, Akkorde und wiederkehrende Teile werden
  aus einer eigenen Aufnahme herausgehört, lassen sich anhören und korrigieren.
  Takte mit unsicherem Akkord tragen dort ein „?“ und bringen zwei Vorschläge mit.
  Sind Tempo oder „1“ falsch, reicht „Im Takt tippen“: vier bis acht Takte auf jede „1“ tippen.
  „Akkorde hören“ spielt die eingetragenen Akkorde zum Original, so fallen falsche auf.
  Auch Liedtext und gesungene Melodie hört die App heraus, im Browser oder schneller mit dem
  lokalen Server (siehe unten). Wer den Liedtext hat, fügt ihn im selben Dialog ein: Dann stimmen
  die Wörter, die Aufnahme liefert nur noch die Zeiten. Ein gleichbleibender Refrain genügt einmal.
  Mit Liedtext schneidet und benennt die App auch die Teile: Was sich im Text wiederholt, heißt Refrain.
  Wer einen Refrain markiert (Anfang und letzter Takt), bekommt die übrigen dazu gesucht.
  Wird die Melodie herausgehört, prüft die App die Akkorde danach noch einmal ohne den Gesang. Von Hand gesetzte Takte bleiben.
  Die Sprache (Deutsch, Englisch, Französisch, Italienisch, Spanisch) erkennt sie selbst.
  Die Animation ist danach gleich synchron
- **Mithören:** Dasselbe mit dem Ton eines anderen Browser-Tabs, zum Beispiel
  einem YouTube-Video, das dort einmal ganz abgespielt wird. Geht nur in Chrome und
  Edge am Computer. Livemusik nimmt „Mikrofon“ auf, das geht auch in Firefox (dort mit künstlichem Ton geprüft) und sollte
  auf Tablets gehen. Die Akkorde werden dabei ungenauer. „Vorsingen“ schreibt eine einzelne Stimme ohne Begleitung auf: Melodie, Tempo, Taktart, Tonart und
  dazu passende Akkorde. Der Ton bleibt im Arbeitsspeicher und
  wird beim Schließen des Fensters verworfen. Das Tempo gilt danach auch für das Video
  in der Animation. Es genügt, den Tab freizugeben. „Anderes Programm“ hört einem Musikprogramm zu, wenn der Browser für dessen Fenster Ton anbietet, sonst über den ganzen Bildschirm mit dem Ton des Computers. Beim Mitspielen läuft das Programm nicht mit, die Animation nimmt dann das Tempo ohne Musik. Ein Link ist freiwillig und darf zu jeder Seite führen, sie öffnet sich in einem neuen Tab. Wer einen YouTube-Link einfügt, findet das Video in der Animation schon vor, andere Seiten laufen nicht mit. Sekunde 0 ist der
  Start des Videos, auch wenn es still beginnt. Verrät der Ton den Start nicht, ist es der erste hörbare Ton. Dann stellt „Im Takt tippen“ (4 Takte) den
  Start ein. Hängt das Video länger als 5 Sekunden, endet das Mithören
- Bausteine (Intro, Strophe, Refrain, Zwischenteil, Outro) mit Länge in Takten,
  mehreren Textstrophen und freiem Ablauf; Taktarten 2/4, 3/4, 4/4, Auftakt
- Bis zu 10 Stimmen aus 29 Instrumenten mit eigenen SVG-Symbolen
- **Instrumente mit Tönen:** Boomwhacker, Metallophon, Xylophon, Glockenspiel,
  Klangbausteine, Bassstäbe und Keyboard tragen Tonnamen in Boomwhacker-Farben
- **Akkordstimmen:** schreibt zu einer Melodie ganze Akkorde (C = C E G), auf Wunsch
  verteilt auf mehrere Stimmen: Grundton, Terz, Quinte, Grundton + Quinte oder den
  ganzen Akkord für alle Instrumente mit Tönen, im bisherigen oder einem neuen Rhythmus. Die Akkorde kommen
  aus dem Import, sonst sucht die App sie selbst: Steht in der ersten Tonstimme eine
  Melodie, bestimmt sie daraus die Tonart und je Takt einen passenden Begleitakkord;
  stehen dort Grundtöne, ergeben diese die Akkorde. Alles lässt sich ändern
- **Rhythmus vorschlagen:** schreibt für Schlaginstrumente leichte Rhythmen auf ganzen Schlägen
  passend zum Lied: Trommeln Puls oder Metrum, Klanghölzer z. B. Antworten in den
  Gesangspausen, Triangel und Rasseln auf den langen Tönen. Jedes Tippen bringt eine neue Idee
- **Melodiestimme:** „+ Melodie“ legt sie an, bei fertigen Liedern erkennt die App sie an
  den Tönen (Häkchen „Melodie“). Jede Stimme lässt sich mit „Eingeschaltet“ aus Partitur,
  Tafel, Druck und Animation herausnehmen, ohne sie zu löschen
- **Taktarten:** 2/4, 3/4, 4/4 und 6/8. Im 6/8-Takt ist ein Kästchen ein Achtel, eine feine Linie trennt die beiden
  Schwerpunkte. 3/4 und 6/8 lassen sich ohne Verlust ineinander umstellen. Beim Heraushören aus Musik wählt man 6/8 selbst
- **Halbtöne passend zur Tonart:** in F-Dur steht „B“, in E-Dur „G♯“. Die Tonart
  wird erkannt und lässt sich unter „Bearbeiten“ rechts neben den Tönen ablesen und ändern
- Beim Eintragen erklingt der Ton (abschaltbar unter „Einstellungen“). Am PC wählen die
  Tasten C bis H den Ton und R den Radierer; nochmal drücken wechselt z. B. von E zu E♭.
  Langes Drücken oder Rechtsklick übernimmt den Ton eines Kästchens
- Die Seitenspalte lässt sich einklappen („‹“), dann wird die Partitur größer
- Kästchen antippen oder darüberwischen, fertige Begleitmuster über das
  Instrument links, Rückgängig/Wiederholen (Strg+Z / Strg+Y)
- Punkt-, Schwebe- und Bewegungsklang mit Anschlag und Stopp: Bei Schwebe- und
  Bewegungsklang setzt der erste Tipp den Anschlag, der zweite den Stopp
- **Silben:** Deutsche Wörter trennt die App beim Einfügen selbst („Son-ne“), bei vorhandenen Liedern mit
  „Silben trennen“ unter „Abschnitte und Text“. Zusammensetzungen gelingen nicht immer, jeder Bindestrich
  lässt sich ändern. Englische Lieder bleiben ungetrennt. Silben sind frei verschiebbar
- **Ganzen Liedtext einfügen:** verteilt einen Text auch nachträglich auf die Abschnitte. Hatte das Lied schon
  gehörten Text, behalten die Wörter dessen Plätze
- Ansicht ausgeschrieben oder kompakt
- **Tafel:** Vollbild, seitenweise (Tippen rechts/links, Pfeiltasten)
- **Druck:** A4 quer mit Vorschau und Seitenzahl. Als Kästchen oder in echten Noten (Notenköpfe
  auf Wunsch in Boomwhacker-Farben, Schlaginstrumente auf einer Linie), alle Stimmen zusammen
  oder jede auf eigenem Blatt. Wiederholungen werden nur einmal gedruckt, mit Wiederholungszeichen, Anzahl und
  Ablauf in der Kopfzeile. Auswahl von Stimmen und Abschnitten, Takte pro Zeile, S/W-Modus.
  „Als PDF speichern“ bietet der Druckdialog des Browsers
- **Mitspiel-Animation:** Töne fallen oder laufen auf eine Linie zu, synchron zu
  eigener Musikdatei, YouTube-Video oder Metronom. Synchronisiert wird
  automatisch (Musikdatei) oder durch Tippen auf die „1“ jedes Taktes. Export als Video (nicht bei YouTube)
- **Abspielen:** spielt die Partitur mit einem eigenen Klang je Instrument, die Melodie etwas
  lauter. Eine Markierung läuft in der Partitur mit, ein Klick in die Partitur springt dorthin. Die Klänge werden im Browser berechnet, es gibt keine Aufnahmen
- **Original mitlaufen lassen:** In der Abspielleiste läuft auf Wunsch die eigene Musikdatei oder das
  YouTube-Video mit. Regler für die Lautstärke, „Töne früher“ und „Töne später“ für den genauen Einsatz,
  „Im Takt tippen“ stellt den Start nach vier Takten selbst ein, danach lässt er sich auch taktweise verschieben.
  Bei einer unbekannten Datei sucht die App Tempo und Beginn selbst
- **Melodie-Zeile:** schmale Notenzeile über der Partitur, nur für die Lehrkraft. Auf der
  Tafel fehlt sie immer, im Druck nur auf Wunsch. Sie entsteht aus einer Aufnahme (lokal wird
  der Gesang abgetrennt, sonst genügt eine Datei „nur Gesang“) oder von Hand: unter „Bearbeiten“, „Stimmen“
  anlegen und beim Bearbeiten in die Notenlinien tippen. Ein Tipp auf „Melodie“ schaltet den
  Ton ab, blendet sie aus oder schreibt sie vereinfacht als Stimme in die Partitur
- **Hörprobe:** In der Animation spielt die App die Melodie, die Begleitung oder alle Töne
  zum Original mit, mit Regler für die Lautstärke
- Speichern/Öffnen als `.partitur.json`, Autosave im Browser

Vanilla HTML/CSS/JS, kein Build-Schritt, kein Backend. Nur vor dem Veröffentlichen läuft einmal
`node fassung.js`, damit Browser geänderte Dateien sofort neu laden. Einzige Bibliotheken sind
Transformers.js und ONNX Runtime Web in `lib/`, geladen nur für Akkordmodell, Text- und Melodieerkennung.
Musikdateien bleiben auf dem Gerät. YouTube wird erst geladen, wenn man den Link in derselben Sitzung
selbst eingegeben hat (beim Mithören oder in der Animation). Bei gespeicherten Partituren
genügt ein Klick auf „Laden“. Die Akkordsuche schickt das Suchwort erst beim Klick an die gewählte Seite.

## Lokal starten

Doppelklick auf `Partitur-Generator starten.cmd`, oder `node serve.js` und dann
`http://localhost:5179` öffnen. Bis auf YouTube, Texterkennung und Gesangstrennung funktioniert
auch ein Doppelklick auf `index.html`.

### Akkorde, Text und Melodie im Browser erkennen

Ohne Einrichtung, auch auf GitHub Pages. Die Lehrkraft setzt das Häkchen, der Browser lädt das
Modell einmal von Hugging Face (dabei erfährt Hugging Face die IP-Adresse) und behält es im
Browserspeicher (`partitur-modelle`). Beim nächsten Mal ist das Häkchen schon gesetzt, das für die
Akkorde verschwindet, das Modell läuft dann immer mit.

| | Modell | Laden | Dauer (Core i5-1345U) | Voraussetzung |
|---|---|---|---|---|
| Akkorde (zweite Meinung) | ChordNet aus ChordMini | 25 MB | 4 bis 7 Sekunden je Lied | aktueller Browser |
| Liedtext | `whisper-small_timestamped` | 240 MB, ohne Grafikchip 280 MB | knapp halbe Liedlänge | aktueller Browser |
| Gesang vom Lied trennen | `UVR-MDX-NET-Inst_HQ_3` | 90 MB | knapp eine Liedlänge | WebGPU mit `shader-f16` (Chrome, Edge) |
| Noten aus dem Gesang | GAME 1.0.3 small | 50 MB | knapp ein Drittel der Liedlänge | aktueller Browser |

Der Text ist so genau wie mit dem lokalen Server (73 statt 72 % und 81 statt 81 % der Wörter),
die getrennte Stimme ist gleich (Korrelation 1,0000). Die Trennung allein auf dem Prozessor
dauert dreieinhalb Liedlängen und wird darum nicht angeboten. Auf dem iPad ist nichts davon
erprobt. Die Modellfassungen sind in `erkenner.js` festgeschrieben.

Das Akkordmodell ChordNet stammt aus [ChordMini](https://github.com/ptnghia-j/ChordMini) von Nghia Phan und weiteren
(steht im Dialog), geladen als `musetric/chordmini-onnx`. Es zählt nur schwach mit: Gegenüber der App allein stiegen die richtigen
Akkorde an zwölf Liedern mit gedruckten Noten von 87 auf 89 % und an fünf Popsongs von 85 auf 89 %. Das Projekt steht unter MIT, die Autoren nennen
die Modelldatei dabei aber nicht ausdrücklich (Stand 29.12.2026). Sie liegt darum nicht im Repo. Lädt sie nicht, arbeitet die App wie ohne Modell.

Das Trennmodell stammt aus [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui) (UVR) von
Anjok07, aufr33 und weiteren. UVR bittet Entwickler, die seine Modelle nutzen, um Namensnennung nach der MIT-Lizenz
(steht im Dialog), nennt für dieses Modell aber keine eigene Lizenz (Stand 27.12.2026). Es liegt nicht im Repo.

Das Notenmodell [GAME](https://github.com/openvpi/GAME) stammt von Team OpenVPI. Seine Dateien stehen unter
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.de): Namensnennung (steht im Dialog),
nur nicht kommerziell. Sie liegen nicht im Repo, der Browser lädt sie unverändert von der Kopie
`aaatmy/game-small-onnx`, weil GitHub Browsern den Abruf nicht erlaubt. GAME rechnet immer im Browser, auch
wenn der lokale Server den Gesang trennt. Lädt es nicht, entsteht die Melodie wie früher nur aus der
Tonkurve, und die App sagt das.

Jede gehörte oder eingefügte Silbe sucht sich eine Note (`liedtext.js`). Übrige Noten sind meist zerteilte
Töne und beginnen in der Melodie-Zeile keinen neuen Ton. An drei Liedern mit gedruckten Noten sank die Zahl der
überzähligen Töne damit von 75 auf rund 50, die richtigen Tonhöhen blieben etwa gleich (90, 63 und 92 statt 88, 65 und 93 %).
Töne neben der Tonart zählen etwas weniger, denn halb Gesprochenes liegt oft einen Halbton daneben. Das hob ein
viertes Lied von 60 auf 69 % (die drei ersten danach 88, 65 und 92 %). Ganz genau wird die Melodie dort nicht.
Wechselt der Akkord in fast jedem Takt in der Mitte, verdoppelt die App das geschätzte Tempo (`halbSoSchnell`).
Der eingefügte Text verbessert vor allem die Wörter, für den Rhythmus reicht der gehörte fast genauso.

Verglichen wurde auch das größere Modell `large-v3-turbo` (574 MB, lokal): beim einen Lied 81 statt
72 %, beim anderen fehlte eine halbe Strophe (70 statt 81 %), bei fast dreifacher Dauer. Es blieb darum bei „small“.

### Texterkennung mit dem lokalen Server einrichten

Schneller als im Browser. Der Server hat Vorrang, wenn er läuft. Nötig sind Node.js, ein
ffmpeg mit Whisper-Filter (`ffmpeg -filters` zeigt `whisper`) und das Modell
`ggml-small-q5_1.bin` (190 MB, MIT-Lizenz) von
<https://huggingface.co/ggerganov/whisper.cpp> im Ordner `modelle/`. Der Ordner
wird nicht ins Repo aufgenommen. Die Aufnahme bleibt auf dem Computer.

Gemessen an fünf Liedern: je nach Lied 71 bis 95 % der Wörter richtig. Die Wörter
sitzen (an zwei Liedern gemessen) zu rund 90 % höchstens einen Schlag daneben. Dauer: etwa ein
Drittel der Liedlänge. Aus der abgetrennten Gesangsstimme stimmten an vier Liedern mit gedrucktem Text mehr Wörter (96, 79, 90 und 86
statt 93, 76, 84 und 85 %). Ist sie für die Melodie schon da, hört die App darauf, sonst auf die ganze Aufnahme.

### Melodieerkennung mit dem lokalen Server einrichten

Nötig sind Python mit `numpy` und `onnxruntime` und das
Modell `UVR-MDX-NET-Inst_HQ_3.onnx` (67 MB, aus Ultimate Vocal Remover) von
<https://github.com/TRvlvr/model_repo/releases> in `modelle/` oder im Ordner `uvr_models`
des Benutzers. Die Aufnahme bleibt auf dem Computer, und die abgetrennte Stimme wird nicht
gespeichert. Dauer: halb bis eineinhalbmal so lange wie das Lied (gemessen: 90 s für 184 s, 61 s für 40 s).

Erkannt werden ein Ton zur Zeit und ganze oder halbe Schläge. Gesprochenes, Chorsatz und
Verzierungen gehen schief. Abschnitte, die mehrmals vorkommen, werden gemittelt. Verglichen mit
gedruckten Noten stimmten bei drei Liedern 89, 65 und 93 % der Töne (das zweite mit viel Chor), beim
Rhythmus 92 bis 96 %. Ohne das Notenmodell sind es 84, 63 und 86 % und 85 bis 88 %.

## Dateien

```
index.html                 Einzige HTML-Seite
style.css                  Partitur-Maße in cqw (Prozent der Blattbreite)
model.js                   Datenmodell, Speichern/Laden
import.js                  Liedtext mit Akkorden -> Lied
harmonie.js                Tonart, Tonnamen, Akkorde und Akkordstimmen
render.js                  Partitur als CSS-Raster (ein Raster je System)
print.js                   Druck-Dialog und Druckblatt
script.js                  Oberfläche, Kästchen-Eingabe, Tafel
analyse.js                 Musikerkennung (reine Rechnung, ohne Oberfläche)
musik.js                   Dialog „Aus Musikdatei“ und „Mithören“
rhythmus.js                Rhythmusvorschläge für Schlaginstrumente
liedtext.js                Eingefügten Liedtext am Gehörten ausrichten, Teile schneiden und benennen, Silben auf Noten legen
silben.js                  Deutsche Wörter in Singsilben trennen
melodie.js                 Gesungene Tonhöhe verfolgen und in Noten umsetzen
vorsingen.js               Allein Gesungenes aufschreiben: Töne, Rhythmus, Tonart, Akkorde
notenzeile.js              Notenbild (SVG): Melodie-Zeile und Druck in echten Noten
klang.js                   Instrumentenklänge
spieler.js                 Abspielleiste, Original mitlaufen lassen
animation.js               Mitspiel-Animation, Synchronisation, Videoexport
erkenner.js                Text-, Gesangs- und Notenerkennung im Browser: Modelle, Prüfung, Fortschritt
erkenner-arbeiter.js       Die Rechnung dazu im Hintergrund (Web Worker)
lib/                       Transformers.js 4.3.2 (Apache 2.0), ONNX Runtime Web 1.31.0-dev (MIT)
serve.js                   Lokaler Server mit Texterkennung und Gesangstrennung
trennen.py                 Trennt den Gesang vom Lied (aufgerufen von serve.js)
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
- **Spotify/YouTube:** Eine Analyse direkt aus dem Link ist nicht vorgesehen: Spotify
  hat die Analyse-Schnittstelle für neue Apps geschlossen, YouTube untersagt das
  Herunterladen. „Mithören“ lädt und speichert nichts; ob die Bedingungen des
  jeweiligen Dienstes es abdecken, muss die Lehrkraft selbst einschätzen.
