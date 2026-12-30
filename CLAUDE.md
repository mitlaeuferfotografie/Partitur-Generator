# Projektregeln

- Eigenständige App. **Nicht** in die Musik-Apps-Übersicht (`Musik-Apps`-Repo)
  eintragen, keinen Zurück-Link dorthin setzen.
- Verbindliche fachliche Vorgaben stehen in
  `../Spiel-mit-Partitur/Konzeptnotiz_Spiel-mit-Partitur_fuer_Code.md`
  (Abschnitte 1–9 verbindlich, Abschnitt 10 Vorschläge). Vor größeren
  Änderungen am Datenmodell oder an der Partitur-Optik dort nachlesen.
- Instrumentensymbole liegen in `assets/instrumente/` (29 SVGs, Strichstil
  `#1e293b`, 3px, viewBox 64×64) — 1:1 aus
  `../Spiel-mit-Partitur/Instrumentensymbole/` übernommen, `keyboard.svg` ist
  selbst gezeichnet. Bei neuen Symbolen
  denselben Stil verwenden.
- Keine Beispiel-Partituren mit geschützten Liedtexten ins Repo — nur
  gemeinfreie Lieder oder Platzhaltertext.
- Abschnitt 3 der Notiz („Keine laufende Markierung / kein Abspielen“) hat die
  Lehrkraft am 27.12.2026 aufgehoben: Sie wünscht die Mitspiel-Animation und
  beim Abspielen eine mitlaufende Markierung in der Partitur. Tafel und Druck bleiben
  ohne Markierung.
- Statt höchstens 3 Stimmen (Notiz, Abschnitte 3 und „Vorschläge“) sind seit dem
  27.12.2026 auf Wunsch der Lehrkraft bis zu 10 erlaubt. Eine Partiturzeile muss
  trotzdem ganz auf eine 16:9-Tafel passen (`stimmenhoehe` in `render.js`).
- Klänge werden in `klang.js` berechnet: keine Aufnahmen, keine Klangbibliothek. Ein neues
  Instrument braucht dort einen Eintrag in `STABKLANG` oder `SCHLAGKLANG`.
- Bedienung an gewohnten Stellen (Wunsch der Lehrkraft vom 27.12.2026): Schließen ist ein ✕ oben
  rechts (`data-schliessen`, nie ein Absende-Knopf), Zurück steht oben links, die Hauptaktion unten
  rechts mit „Abbrechen“ links daneben. Löschen bekommt den Papierkorb. Köpfe und Fußleisten der
  Dialoge bleiben beim Scrollen stehen (`dialog-kopf`, `dialog-fuss`).
- Wiederholungen erkennt `baueGruppen` in `render.js`, auch im Wechsel (Strophe Refrain Strophe Refrain).
- Partitur-Maße nur in `cqw` angeben, damit Bildschirm, Tafel und Druck gleich
  aussehen. Etwa 4 Takte pro Zeile (Lesbarkeit hinten im Raum).
- Auf `mitlaeuferfotografie.github.io` steht die App im eigenen Abschnitt
  „Für Lehrkräfte“ (Entscheidung der Lehrkraft vom 27.12.2026).
- Oberfläche schlank halten (Wunsch der Lehrkraft): Die Hauptansicht hat sechs
  Bedienelemente („Abspielen“ kam am 27.12.2026 auf ihren Wunsch dazu). Neue Funktionen gehören hinter „Datei“, „Bearbeiten“,
  „Weitere Optionen“ oder in die Einstellungen der Animation.
- Melodie-Zeile (Wunsch vom 27.12.2026): Notenzeile über der Partitur nur für die Lehrkraft,
  für die Kinder ist sie irrelevant. Nie auf der Tafel, im Kästchen-Druck nur mit Häkchen. Das
  Trennmodell gehört nicht ins Repo.
- Text- und Melodieerkennung laufen auch im Browser (Wunsch vom 27.12.2026): Modelle nur nach
  Häkchen laden, Größe nennen, einmal laden und behalten. Kein Server, keine Musik hochladen.
  In `lib/transformers.web.min.js` sind nur die beiden ONNX-Importe auf `./ort.webgpu.min.mjs`
  umgeschrieben. `trennen.py` und `erkenner-arbeiter.js` rechnen dasselbe, Änderungen in beiden machen.
- Notenmodell GAME (Entscheidung der Lehrkraft vom 27.12.2026): kostenlos, aber nur nicht kommerziell
  (CC BY-NC-SA 4.0). Namensnennung im Dialog behalten, Modelldateien nicht ins Repo. SwiftF0 und Basic Pitch
  sind getestet und brachten nichts.
- Trennmodell aus Ultimate Vocal Remover: Namensnennung im Dialog behalten (Entscheidung der Lehrkraft vom
  27.12.2026). Eine eindeutige Lizenz des Modells fehlt. Widerspricht UVR, Trennung sofort ausbauen. Vor jedem
  neuen Modell die Lizenz des Modells selbst klären, nicht nur die des Programms oder einer Kopie.
  `UVR_MDXNET_KARA_2` (Leadstimme vom Chor trennen) brachte an drei Liedern nichts, nicht einbauen.
- Melodie-Zeile: Die Gewichte in `melodie.js` sind an vier Liedern mit gedruckten Noten geprüft
  (richtige Töne 88, 65, 92 und 69 %, das vierte ist halb gesprochen). Vor Änderungen dort neu messen. Die Noten
  sind geschützt und gehören nicht ins Repo. Silben werden vor der Melodie gesetzt, sie geben ihr den Rhythmus.
  Ohne Gewinn getestet: höhere Schwellen im Segmentierer, Ansätze nach Notenlänge gewichten, ähnliche Takte
  innerhalb eines Abschnitts mitteln. Ansätze ohne Silbe zählen kaum (`liedtext.js`, `n.silbe` an den Noten),
  das senkte die überzähligen Töne um ein Drittel. Die Wörter dabei nicht auf die Notenanfänge rücken, das kostet Töne.
- Klingt eine Melodie ganz falsch, zuerst das Tempo prüfen: Bei halbem Tempo fallen Achtel durchs Raster.
  `halbSoSchnell` in `analyse.js` verdoppelt es nur, wenn fast jeder Takt in der Mitte den Akkord wechselt
  (geprüft an elf Liedern, eins davon betroffen).
- Zwei Drittel des Tempos (punktierte Viertel als Schlag) erkennt `taktKlarheit` in `analyse.js` (28.12.2026, an zwölf
  Liedern mit Noten und ihren Hälften gemessen: drei Lieder deutlich besser, neun unverändert). Vor Änderungen neu messen.
  Ohne Gewinn getestet: ersten Akkord oder Phrasenanfänge für die Tonart werten (hängt an der Einstellung), Dur und Moll
  an die Tonart angleichen (hilft Rock, verdirbt Lieder mit Zwischendominanten).
- Synkopen und Taktart (28.12.2026, Anlass „Shivers“, 141 im 4/4, gehört als 94 im 3/4): Oft sind nur die Achtel gleichmäßig. Findet
  `festesTempo` bis 220 nichts, sucht es darum den Achtelpuls bis 340. Das starre Raster gilt dann nur, wenn es die Schläge fast so gut
  trifft wie das mitgehende (`schlagRaster`), sonst liefe es bei schwankenden Liedern weg. `andereTeilung` prüft danach, ob drei oder vier
  Schläge in den gleich langen Takt passen. Von vier auf drei gilt eine höhere Grenze, weil Swing einem Dreiertakt ähnelt. Gemessen: zwölf
  Lieder mit Noten unverändert oder minimal besser, 192 künstliche Rhythmen 87 → 96 % richtig, „Shivers“ bei jeder Länge ab 30 Sekunden
  richtig. Echte Aufnahmen im 3/4-Takt fehlten zum Prüfen.
- „Im Takt tippen“ gibt es an drei Stellen (Wunsch vom 28.12.2026): Mitspielen und Partituransicht (`tippenUebernehmen` in `animation.js`)
  stellen den Start der Töne zur Aufnahme ein. In der Korrektur beim Heraushören (`ausTippern` in `analyse.js`) geben die Tipper Tempo, Taktlänge
  und „1“ vor, eingerastet wird auf die Einsätze der Musik. Taktart danach ändern behält die getippte Taktlänge. Simuliert mit ungenauen Tippern
  an zwölf Liedern: meist 96 bis 100 % der Taktanfänge richtig, schwächer nur, wo die Aufnahme stockt.
  Zwei Dinge halten die Tipper genau: Die geglättete Uhr muss beim Tippen in jedem Bild gefragt werden, sonst gleicht sie sich nicht ab, und die
  Verzögerung des Lautsprechers (`tonVerzug`) wird abgezogen. Ohne beides kamen die Töne bei „Shivers“ 42 bis 47 ms zu spät, danach 4 bis 5 ms.
  Bei mitgehörten Liedern darf ab jedem Takt getippt werden, es zählt der nächstliegende. Stimmt der Takt nicht, helfen „1 Takt früher/später“.
  Raster zwischen den Schlägen (30.12.2026, Anlass „Wo ist mein Teddy“, Betonung auf 1, 2und, 4und): Das Raster saß auf den Achteln dazwischen, darum lag jede getippte
  „1“ 0,3 s daneben. Das ist keine Verspätung beim Tippen (so stand es hier zuerst). Tippen: `ausTippern` prüft auch das um eine halbe Schlaglänge versetzte Raster
  (`halbVersetzt`), an fünf künstlichen Synkopen-Stücken 0 → 100 % richtig, an 15 anderen 90 bis 100 %, solange die Tipper höchstens 0,15 s danebenliegen.
  Automatik: `klangZwischenSchlaegen` vergleicht, ob der Klang zwischen den Schlägen stärker wechselt als darauf. Über 1,15 rückt das Raster. „Teddy“ liegt bei 1,20
  (Ausschnitte 1,09 bis 1,37), 54 andere Aufnahmen (18 Lieder, zwölf auch mit Raum- und Handyklang) bei höchstens 1,11 („Shivers“), kein Fehlalarm. Die „1“ sitzt bei
  „Teddy“ dann ohne Tippen auf 0,04 s genau. Es gab nur dieses eine echte Beispiel, bei weiteren die Grenze nachprüfen. Werden Akkorde synkopisch vorgezogen, greift es nicht.
- „Akkorde hören“ beim Korrigieren (`akkordeMitspielen` in `musik.js`, Wunsch vom 30.12.2026): spielt die eingetragenen Akkorde zum Original, das dabei auf 60 % leiser wird.
- Tonart: Automatisch ist kaum mehr zu holen (28.12.2026, 22 Lieder). Ohne Gewinn getestet: Vorzeichen aus Klang, Bass, Gesang
  oder Akkordtönen zählen, Dominante–Grundakkord, Schlussakkord, Liedanfang stärker werten, alles zusammen. Etliche Lieder
  wechseln die Tonart oder liegen zwischen Dur und Moll. Darum stehen die nächsten drei Tonarten im Menü oben (`weitereTonarten`).
- Ganzen Liedtext einfügen (`PG.Liedtext.einsetzen`, Wunsch vom 28.12.2026): Steht schon gehörter Text in der Partitur, behält der
  neue seine Plätze (an acht Liedern 63 bis 100 % der Wörter im richtigen Abschnitt, im Mittel 88). Ohne gehörten Text zählen nur
  Art und Länge der Abschnitte. Das stimmt bei richtigen Abschnitten, bei herausgehörten nur etwa zur Hälfte, darum die Meldung „bitte prüfen“.
- Strophe, Refrain und Schnitte (`gliedern` in `liedtext.js`, 28.12.2026): `analyse.js` schneidet, wo sich Akkorde wiederholen, das ist oft
  nicht der Beginn des Refrains. Darum schneidet `gliedern` dort nach, wo die Wiederkehr des Textes springt, benennt (wiederholter Text =
  Refrain) und legt gleich benannte Nachbarn zusammen. Gemessen an zwölf Liedern mit Noten (Gehörtes aus der getrennten Stimme) und elf davon
  (ganze Aufnahme): Schnitte auf einen Takt genau (F-Maß) 52 statt 41 und 50 statt 37 %, Teile je Lied 7,8 statt 11,5 (richtig 7,4), Takte
  in der richtigen Art 73 und 78 % (ohne Text 42 und 45 %). Hat die Lehrkraft geschnitten, verbunden oder benannt, bleiben die Schnitte.
  Acht Popsongs über YouTube: richtige Art 79 % (ohne Text 40), Schnitte 62 statt 52, Teile 11,5 statt 14,8 (richtig 8,9). Die drei
  englischen darunter liegen bei 85 % richtiger Art, auf Deutsch gehört waren es 62. Einzelne Teile zählen beim Ersatz für die Schwelle
  nicht mit, sonst verdrängt ein kurzer Schluss den Refrain.
  Ohne Gewinn getestet: Teile ganz neu nach dem Text schneiden, mehrfach nachschneiden, niedrigere oder nur relative Schwelle,
  Teile bis drei Takte immer an den Nachbarn hängen. Vor Änderungen mit beiden Arten zu hören messen.
  Ebenfalls verworfen (28.12.2026, zwölf Lieder mit Noten und zehn Popsongs): Teile bevorzugt auf dem Grundton beginnen lassen, Teile mit gleichen
  Akkorden nach dem Text trennen, Raster nach Gesangspausen schieben. Die ersten beiden halfen nur „Über den Wolken“ (Schnitte 0 auf 48 und 59 %), an den
  neun anderen Popsongs blieb es bei 55 %. Schwach sind Lieder mit derselben Akkordschleife in Strophe und Refrain.
- Schleifenlieder und Akkorde (`schleife`, `aufSchleife`, `mitAehnlichen` in `analyse.js`, 28.12.2026, Anlass „Shivers“): Kehren mindestens 95 % der
  Takte nach vier oder acht Takten wieder, rücken die Schnitte an den Anfang der Schleife. Das trifft „Shivers“ und vier von fünfzehn Popsongs, kein
  Lied mit Noten. Unter 95 % verrutscht das Raster unterwegs, dann schadet es. Akkorde zählen zur Hälfte aus ähnlich klingenden Stellen mit:
  zwölf Lieder mit Noten 75,3 → 77,0 % (eins schlechter, 84 → 80), „Shivers“ 83 → 93 %, Tempo und Taktart an 168 Stücken unverändert.
  Ohne Gewinn: leiterfremde Akkorde abwerten (75,3 → 73,7 %), Schleifenlieder nur nach dem Text schneiden.
- Typische Stufenfolgen (I–V–vi–IV usw.) als Vorwissen getestet (Frage der Lehrkraft, 28.12.2026), nicht eingebaut. Häufigkeiten aus 22 Liedern,
  gemessen immer am ausgelassenen Lied. Akkorde bei schwachem Gewicht: Lieder mit Noten 77,1 → 77,5 %, zehn Popsongs 79,4 → 80,8 %. Fast so viel
  bringt schon die Häufigkeit der Stufen allein. Stärker gewichtet verlieren Lieder mit Blues- oder Zwischendominanten bis zu 22 Punkte.
  Das Gewicht an das Lied anzupassen half nicht. Tonart: kein Gewinn, auch nicht mit den gedruckten Akkorden.
- Unsichere Takte (`zweifel` in `analyse.js`, 28.12.2026): Liegt der gewählte Akkord nur knapp vor dem nächstbesten, steht beim Korrigieren ein ?
  am Takt, dazu zwei Vorschläge und „Stimmt so“. Leiterfremde Akkorde brauchen den doppelten Vorsprung. Gemessen an zwölf Liedern mit Noten und
  zehn Popsongs (ohne zwei Lieder unter 60 % richtiger Akkorde): markiert 17 und 12 % der Takte, davon falsch 45 und 41 %, gefunden 59 und 29 % der falschen Takte,
  einer der beiden Vorschläge stimmt bei 45 und 62 %. Kein ? heißt also nicht „richtig“. Akkorde, Tempo und Teile bleiben davon unberührt.
- Akkordmodell ChordNet aus ChordMini (17 MB, dazu 7 MB Rechenwerk) ist seit dem 29.12.2026 als zweite Meinung eingebaut (`akkordeHoeren` in
  `erkenner-arbeiter.js`, `mitModell` in `analyse.js`). Entscheidung der Lehrkraft: einmal per Häkchen zustimmen, danach läuft es immer mit. Gewicht 0,05: Zwölf Lieder
  mit Noten 87,2 → 88,9 %, fünf Popsongs über YouTube 85 → 89 %. Neun von 17 Liedern sind mehr als einen Punkt besser, keins mehr als einen Punkt
  schlechter. Tempo, Taktart und Teile bleiben gleich, denn es zählt erst nach dem Gliedern. Allein ist es nicht besser (84 und 85 %), stärker gewichtet
  verlieren einzelne Lieder. Kein verlässlicher Gewinn bei der Tonart, und als Zweifelsmarke taugt es an Popsongs nicht (findet 21 % der falschen Takte).
  Der Browser rechnet dasselbe wie das Original (Abweichung unter 0,001), 4 bis 7 Sekunden je Lied. In Hintergrund-Tabs waren es bis zu 30.
  Das Modell nimmt immer genau 16 Fenster auf einmal.
  Lizenz (29.12.2026 nachgelesen): Die Autoren legen die Modelldatei in ihr Repo `ptnghia-j/ChordMini`, das unter MIT steht. Ihre README bezieht MIT aber auf
  Code, Einstellungen und Doku und nennt die Modelldateien nicht. „MIT“ für das Modell sagt nur die Umwandlung `musetric/chordmini-onnx`. Trainiert ist es
  unter anderem mit Daten, die die Autoren selbst nicht weitergeben dürfen. Darum nicht ins Repo legen, solange die Autoren das nicht bestätigen, und die
  Namensnennung im Dialog behalten. Bestätigen sie es, kann die Datei ins Repo und das Häkchen entfallen.
- Akkorde ohne Gesang (`ohneGesang` in `analyse.js`, 30.12.2026, Anlass „Ayelevi“: Em und Dm genau dort, wo H, G, E und A, F gesungen werden): Ist die Stimme für die
  Melodie getrennt, zieht die App sie von der Aufnahme ab und hört die Akkorde neu (80 % Begleitung, 20 % ganze Aufnahme). Takte, Teile und von Hand gesetzte Takte
  (`hand`) bleiben. Zwölf Lieder mit Noten 87,2 → 89,6 %, mit ChordNet 88,9 → 90,7 %. Mit ChordNet verliert kein Lied mehr als einen Punkt, ohne eines fünf (97 → 92). Ganz ohne die ganze Aufnahme
  verlor eines vier bis sieben Punkte. „Ayelevi“ selbst ist nicht nachgemessen, es gab nur die Partitur.
  Offen: Bei reinen Trommelstellen erfindet die App Akkorde (Handtrommeln klingen nach Es oder Fis). Der Anteil der stärksten Töne taugt nicht als Merkmal, er ist bei
  gestimmten Trommeln höher als bei Musik.
- Schlagmodell Beat This (kleine Fassung, 10 MB, MIT) am 29.12.2026 lokal getestet, nicht eingebaut. Zwölf Lieder mit Noten: Es hört denselben Puls wie
  die App oder dessen Hälfte. Die Akkorde fielen von 77,0 auf 71 bis 73 %, seine Taktanfänge brachten nichts (76 bis 77 %). Die Datei aus dem Netz
  (`songbird-models`) rechnet nur bis 300 Bilder (6 s) richtig, gemessen wurde darum in kurzen Stücken. Das große Modell ist nicht getestet.
- Maßstab bei den zwölf Liedern mit Noten: In drei davon sind die gedruckten Takte halb oder doppelt so lang wie die der App. Die Akkorde stimmen dort
  weitgehend, zählten aber als falsch. Mit angepasster Taktlänge liegt die App bei 87 statt 77 % (29.12.2026). Bei den Popsongs betrifft es
  „Three Little Birds“ und „An Wunder“.
- „So funktioniert die App“ auf der Startseite (Wunsch vom 28.12.2026): Ändert sich ein Verfahren oder Modell, den Text dort mitändern.
- Refrain markieren (`refrainSuchen` und `refrainEinsetzen` in `liedtext.js`, Wunsch vom 28.12.2026): Die Lehrkraft zeigt einen Refrain, die App
  sucht die übrigen nur über die Akkorde, verglichen mit dem Durchschnitt des Liedes. Das geht sofort, auch ohne Text. Mit Text und Markierung:
  richtige Art 93 statt 69 % (sieben Lieder mit Noten), 77 statt 68 % (zehn Popsongs), Schnitte 72 statt 55 und 68 statt 50 %. Sind die Akkorde
  überall gleich (Grenze: mehr als 70 % des Liedes wären Refrain), sucht sie nicht, sondern bittet um weitere Markierungen. Der Text allein war
  zum Suchen schlechter als die Akkorde. Markierte Refrains auf dieselben Akkorde zu bringen, machte sie nicht richtiger.
- Sprache des Liedtextes (`liedsprache` in `musik.js`, Wunsch vom 28.12.2026): Drei Stellen im Lied werden ohne Vorgabe gehört, danach gilt
  eine Sprache fürs ganze Lied, im Zweifel Deutsch. Der Server liest sie aus dem Protokoll von ffmpeg, der Browser fragt das Modell nach dem
  Sprachzeichen (`spracheHoeren`), die Bibliothek nähme sonst Englisch an. Kostet im Browser fast keine Zeit, am Server je Probe etwa die Hälfte mehr.
- Silben (`silben.js`, Wunsch vom 28.12.2026): Nur Regeln, kein Wörterbuch (die freien sind groß oder unter GPL). 97 % der Wörter aus zwölf Liedern
  wie bei LibreOffice. Getrennt wird erst nach der Melodie, sie richtet sich nach den Wortanfängen. Bindestriche der Lehrkraft bleiben.
- 6/8-Takt (Wunsch vom 28.12.2026): Ein Kästchen ist ein Achtel, `laengeViertel`, `vpt` und Schläge zählen überall Kästchen. `M.taktMitte` nennt
  den zweiten Schwerpunkt. In den Noten ist `teil.wert` der Notenwert in Vierteln, `dauer` zählt Kästchen. Beim Heraushören sucht `achtelRaster`
  in `analyse.js` das passende Tempo. Von selbst schlägt die App 6/8 nie vor (nur ein Testlied steht im 6/8, es klang als 4/4).
  Die Tonart steht als Auswahl rechts in der Tonleiste.
- Tonart beim Eintragen von Hand (28.12.2026): Der letzte Ton gilt erst als Schlusston, wenn in den letzten beiden Takten etwas steht
  (`schlussDa`). An 21 Fassungen von Kinderliedern stimmt die Anzeige so während des Tippens zu 80 statt 44 %, am Ende unverändert 21 von 21,
  an zwölf Liedern mit Noten 6 von 12 nur aus der Melodie. Akkorde sagen mehr als die Melodie allein.
- Akkordsuche (`AKKORDSEITEN` in `script.js`, Wunsch vom 28.12.2026): Nur Links auf die Suchseiten. Ultimate Guitar verbietet in seinen
  Nutzungsbedingungen das Auslesen durch Programme, darum keine Treffer, Sterne oder Akkorde in die App holen. Einbetten sperren fast alle
  Seiten. Das kleine Fenster öffnet ein leerer Rahmen (`suchrahmen`): So ist es wiederverwendbar, und die fremde Seite kann die App nicht umleiten.
- Mithören: Nötig ist nur der freigegebene Tab, der Link ist freiwillig und eingeklappt. Er ist für jede Seite offen (`linkLesen` in `musik.js`, Wunsch vom 29.12.2026). Keinen Dienst fest einbinden und Spotify nirgends nennen: Es gibt
  keinen Ton heraus und verbietet das Auswerten. Der Hinweis „Nutze nur Quellen, bei denen du das darfst“ bleibt. YouTube wird am Namen der Seite erkannt,
  nicht nur am Muster der Adresse, sonst gälten fremde Links als YouTube-Video.
- Stille am Videoanfang (30.12.2026, Anlass „Wo ist mein Teddy“: Die Partitur lief beim Mitspielen 1,15 s voraus, von der Lehrkraft nachgestellt): Bis dahin zählte die Aufnahme ab dem ersten
  hörbaren Ton. Läuft ein Video mit Opus-Ton (so liefert YouTube ihn Chrome meist), ist der Ton schon ab dem Start nicht mehr exakt null, bei stehendem Video schon.
  `vorlaufMerken` in `musik.js` hebt diese Stille auf. Gemessen in Chrome mit 0,95 s Stille: Start 0,949 statt 0,02 s. Bei AAC bleibt die Stille exakt null, dort gilt
  weiter der erste hörbare Ton. Mit einem echten YouTube-Video ist es nicht geprüft. Nach dem Mithören bleibt der Takt auch bei einem anderen Link erhalten, das Tippen
  übernimmt ein anderes Tempo nur bei mehr als 4 % Abweichung.
- „Anderes Programm“ beim Mithören (`FREIGABE` in `musik.js`, Wunsch vom 29.12.2026): Welche Programme laufen, verrät der Browser nicht, ausgesucht wird
  nur in seinem Freigabefenster. Ob Chrome unter Windows den Ton eines einzelnen Fensters liefert (`windowAudio`, seit Chrome 141), ist nicht dokumentiert.
  Mit VLC hat es bei der Lehrkraft in Chrome geklappt (29.12.2026), ob über das Fenster oder den ganzen Bildschirm, ist nicht festgehalten.
  Minimierte Fenster fehlen in der Auswahl. Ausweg ist der ganze Bildschirm mit Systemton.
- Mikrofon beim Mithören (`mikrofonStarten` in `musik.js`, Wunsch vom 29.12.2026, für Livemusik): läuft über AudioContext und AudioWorklet, damit es ohne Chrome
  geht. Die Filter für Gespräche (Echo, Rauschen, Lautstärke) müssen aus bleiben. Endet nur mit „Fertig gehört“. In Browsern ohne Tab-Ton sind die Teile mit
  `data-nur-tab` ausgeblendet. Geprüft in Chrome und Firefox 162 mit künstlichem Ton, nicht mit echtem Mikrofon, nicht auf dem iPad. Nachgestellter Raumklang
  (Nachhall 0,35 und 0,7 s, Rauschen, wenig Bass) an zwölf Liedern mit Noten: 87 → 71 und 73 % ohne ChordNet, Tempo in zehn bzw. elf Liedern gleich.
  Der Hinweis auf Stimmen im Raum bleibt stehen.
- Lied vom Handy über das Mikrofon (30.12.2026, Anlass „Wo ist mein Teddy“: fis-Moll in fast jedem Takt). Nachgestellt an zwölf Liedern mit Noten (kaum etwas unter
  550 Hz, Nachhall 0,3 s, Rauschen): Akkorde 87 → 56 %. Typisch ist die Mollparallele oder der Mollakkord eine Terz höher, weil der Bass fehlt und der Gesang hervortritt.
  Bei zwei Liedern halbiert oder verschiebt sich das Tempo. `ohneGesang` hebt es auf 64 %, mit sauber getrennter Stimme gerechnet, also bestenfalls. Ohne Gewinn: Obertöne
  in den Akkordmustern stärker (38 bis 53 %), Bass weglassen (56 %), ChordNet mit jedem Gewicht (52 bis 57 %), Klang ausgleichen (58 %).
- Mikrofon und Tonuhr (gefunden am 30.12.2026): Bleibt der Lautsprecher 30 Sekunden still, spart Chrome Strom, und der AudioContext läuft zu langsam. Von 40 Sekunden
  Aufnahme fehlten 5, danach stimmte kein Tempo mehr. Darum gibt das Worklet in `mikrofonStarten` 1e-6 statt 0 aus. Nicht entfernen, Aufnahmen immer über 30 Sekunden testen.
- „Vorsingen“ (`vorsingen.js`, 30.12.2026, Anlass: ein vorgesungenes „Hänschen klein“ kam unbrauchbar heraus): Der Weg für Musik braucht Schlagzeug, Bass und Akkorde. Bei
  einer Stimme allein lag er an zwölf nachgestellten Kinderliedern bei Akkorden und Tonart fast immer daneben, und die Melodie hängt daran. Der eigene Weg geht umgekehrt:
  Töne, Tonart samt Stimmlage (fast fest), einfachster Rhythmus, Taktart, dann Akkorde aus `harmonie.js`. Gemessen an 36 nachgestellten Fassungen (ungenaue Töne und Zeiten, Atempausen,
  Nachhall): Töne 96 %, Notenlängen 91 %, Taktart und „1“ 94 %, Tonart 100 %, Tempo 97 %, bei deutlich unsauberem Gesang 92, 82, 100 und 96, 100 und 88 %.
  Die Stimme war künstlich, eine echte Aufnahme ohne Begleitung fehlte. An getrennten Stimmen aus vier Liedern mit Noten hört GAME mehr richtige Töne als die eigene
  Suche (89, 66, 49 und 53 gegen 73, 43, 35 und 45 %), an künstlichen gleich viele. Darum nimmt „Vorsingen“ GAME, wenn es schon geladen ist, lädt es aber nicht eigens.
- Lieder, die sofort bei 0 beginnen, verloren den ersten Takt (gefunden am 29.12.2026, trifft vor allem das Mithören, weil dort die Stille am Anfang wegfällt).
  `festesRaster` ergänzt den ersten Schlag nun. Künstliche Stücke in drei Tempi, 3/4 und 4/4: alle zehn Takte da, zwölf Lieder mit Noten und fünf Popsongs unverändert.
- Vor jedem Commit, der Skripte oder `style.css` ändert, `node fassung.js` laufen lassen (28.12.2026). Es hängt Kennungen an die eingebundenen
  Dateien. Ohne sie mischte Chrome nach einer Veröffentlichung die neue Seite mit altem Code, der Klick zur Startseite tat dann nichts.
- Partitur zeichnen: `renderPartitur` lässt unveränderte Systeme stehen. Liest `zeichneSystem` oder die Notenzeile
  etwas Neues aus dem Lied, muss es auch in `inhaltVon` stehen, sonst bleibt die alte Zeile sichtbar. Jede
  Änderung am Lied muss über `zeigen()` laufen, daran hängt auch das Abspielen (`PG.App.stand`).
