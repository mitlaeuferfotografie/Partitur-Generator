// Vor jedem Veröffentlichen: node fassung.js
// Hängt an jede eingebundene Datei eine Kennung aus ihrem Inhalt (style.css?v=1a2b3c4d). Browser behalten Dateien
// einige Minuten und mischten sonst nach einer neuen Fassung alte und neue. Unveränderte Dateien behalten ihre Kennung.
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');

const lies = (datei) => fs.readFileSync(path.join(__dirname, datei), 'utf8');
const kennung = (datei) => createHash('sha1').update(lies(datei).replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);

function eintragen(ziel, muster) {
  const alt = lies(ziel);
  let anzahl = 0;
  const neu = alt.replace(muster, (_, vor, datei) => { anzahl++; return `${vor}"${datei}?v=${kennung(datei)}"`; });
  if (!anzahl) throw new Error(`${ziel}: keine eingebundenen Dateien gefunden`);
  if (neu !== alt) fs.writeFileSync(path.join(__dirname, ziel), neu);
  console.log(`${ziel}: ${anzahl} Dateien, ${neu === alt ? 'nichts zu ändern' : 'Kennungen erneuert'}`);
}

// Erst erkenner.js, denn deren Kennung steht danach in index.html.
eintragen('erkenner.js', /(new Worker\()"([\w-]+\.js)(?:\?v=\w+)?"/g);
eintragen('index.html', /(<script src=|<link rel="stylesheet" href=)"([\w/.-]+\.(?:js|css))(?:\?v=\w+)?"/g);
