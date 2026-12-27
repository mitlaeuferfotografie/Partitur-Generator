// Lokaler Server: liefert die App aus und erkennt auf Wunsch gesungenen Text.
// Die Texterkennung (Whisper in ffmpeg) läuft auf diesem Computer; nichts wird
// hochgeladen und nichts zwischengespeichert.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PORT = 5179;
const ROOT = __dirname;
const MODELL = 'ggml-small-q5_1.bin'; // liegt im Ordner modelle/
const HOECHSTENS = 3 * 1024 * 1024; // 30 s Ton mit 16 kHz sind knapp 1 MB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

let kannWhisper = null;
function textBereit() {
  if (kannWhisper === null) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', windowsHide: true });
    kannWhisper = !r.error && /\bwhisper\b/.test(r.stdout);
  }
  return kannWhisper && fs.existsSync(path.join(ROOT, 'modelle', MODELL));
}

// Nur Seiten dieses Servers dürfen die Erkennung starten, keine fremde Website.
function vonHier(req) {
  const erlaubt = ['localhost:' + PORT, '127.0.0.1:' + PORT];
  const herkunft = req.headers.origin;
  return erlaubt.includes(req.headers.host) && (!herkunft || erlaubt.includes(herkunft.replace(/^http:\/\//, '')));
}

function antworte(res, code, daten) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(daten));
}

// Erwartet Rohton (16 Bit, mono, 16 kHz), antwortet mit [{ text, start, ende }] in Millisekunden.
function erkenneText(req, res) {
  const teile = [];
  let laenge = 0;
  req.on('data', (t) => {
    laenge += t.length;
    if (laenge > HOECHSTENS) req.destroy();
    else teile.push(t);
  });
  req.on('end', () => {
    const p = spawn('ffmpeg', [
      '-v', 'error', '-f', 's16le', '-ar', '16000', '-ac', '1', '-i', 'pipe:0',
      '-af', `whisper=model=${MODELL}:language=de:queue=30:use_gpu=false:max_len=1:destination=-:format=json`,
      '-f', 'null', process.platform === 'win32' ? 'NUL' : '/dev/null',
    ], { cwd: path.join(ROOT, 'modelle'), windowsHide: true });
    let aus = '';
    let fehler = '';
    p.stdout.setEncoding('utf8').on('data', (t) => { aus += t; });
    p.stderr.setEncoding('utf8').on('data', (t) => { fehler += t; });
    p.on('error', () => { if (!res.headersSent) antworte(res, 500, { fehler: 'ffmpeg wurde nicht gefunden.' }); });
    p.on('close', (code) => {
      if (res.headersSent) return;
      if (code) {
        console.error(fehler);
        antworte(res, 500, { fehler: 'Die Texterkennung ist fehlgeschlagen.' });
        return;
      }
      const woerter = [];
      aus.split('\n').forEach((zeile) => {
        try {
          const w = JSON.parse(zeile);
          woerter.push({ text: w.text.trim(), start: w.start, ende: w.end });
        } catch (e) { /* Leerzeile */ }
      });
      antworte(res, 200, woerter);
    });
    res.on('close', () => p.kill()); // Fenster geschlossen: nicht weiterrechnen
    p.stdin.on('error', () => {});
    p.stdin.end(Buffer.concat(teile));
  });
}

const server = http.createServer((req, res) => {
  const pfad = decodeURIComponent(req.url.split('?')[0]);
  if (pfad === '/api/text') {
    if (!vonHier(req)) return antworte(res, 403, { fehler: 'Nicht erlaubt.' });
    if (req.method === 'POST' && textBereit()) return erkenneText(req, res);
    return antworte(res, 200, { bereit: textBereit() });
  }

  const voll = path.join(ROOT, pfad === '/' ? 'index.html' : pfad);
  if (!voll.startsWith(ROOT + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(voll, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(voll)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
});

server.on('error', (e) => {
  console.log(e.code === 'EADDRINUSE' ? 'Der Partitur-Generator läuft schon.' : e.message);
});
// Nur von diesem Computer aus erreichbar, nicht aus dem Schulnetz.
server.listen(PORT, 'localhost', () => {
  console.log(`Partitur-Generator: http://localhost:${PORT}`);
  console.log(textBereit() ? 'Texterkennung ist bereit.' : 'Ohne Texterkennung (siehe README).');
});
