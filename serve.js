// Lokaler Server: liefert die App aus, erkennt auf Wunsch gesungenen Text (Whisper in
// ffmpeg) und trennt den Gesang vom Lied (trennen.py). Beides läuft auf diesem Computer;
// nichts wird hochgeladen und nichts zwischengespeichert.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const PORT = 5179;
const ROOT = __dirname;
const MODELL = 'ggml-small-q5_1.bin'; // liegt im Ordner modelle/
const TRENNER = 'UVR-MDX-NET-Inst_HQ_3.onnx'; // liegt in modelle/ oder im Ordner uvr_models des Benutzers
const HOECHSTENS = 3 * 1024 * 1024; // 30 s Ton mit 16 kHz sind knapp 1 MB

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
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

function trennerOrt() {
  return [path.join(ROOT, 'modelle', TRENNER), path.join(os.homedir(), 'uvr_models', TRENNER)].find((ort) => fs.existsSync(ort));
}
let kannTrennen = null;
function trennerBereit() {
  if (!trennerOrt()) return false;
  if (kannTrennen === null) kannTrennen = spawnSync('python', ['-c', 'import numpy, onnxruntime'], { windowsHide: true }).status === 0;
  return kannTrennen;
}

// Erwartet Rohton (16 Bit, stereo, 44,1 kHz) und schickt laufend den Gesang zurück
// (16 Bit, mono, 22,05 kHz). Die Aufnahme bleibt im Arbeitsspeicher.
function trenneGesang(req, res) {
  const p = spawn('python', [path.join(ROOT, 'trennen.py'), trennerOrt()], { windowsHide: true });
  let fehler = '';
  p.stderr.setEncoding('utf8').on('data', (t) => { fehler += t; });
  p.on('error', () => { if (!res.headersSent) antworte(res, 500, { fehler: 'Python wurde nicht gefunden.' }); });
  p.stdout.on('data', (t) => {
    if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.write(t);
  });
  p.on('close', (code) => {
    if (code) console.error(fehler);
    if (res.headersSent) return code ? res.destroy() : res.end();
    return antworte(res, 500, { fehler: 'Der Gesang ließ sich nicht abtrennen.' });
  });
  res.on('close', () => p.kill()); // Fenster geschlossen: nicht weiterrechnen
  p.stdin.on('error', () => {});
  req.pipe(p.stdin);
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

// Erwartet Rohton (16 Bit, mono, 16 kHz), antwortet mit { woerter: [{ text, start, ende }] in Millisekunden,
// sprache, sicher }. Mit ?sprache=auto erkennt das Programm die Sprache selbst und nennt sie nur im Protokoll.
function erkenneText(req, res) {
  const wunsch = new URL(req.url, 'http://localhost').searchParams.get('sprache');
  const sprache = /^(auto|[a-z]{2})$/.test(wunsch || '') ? wunsch : 'de';
  const teile = [];
  let laenge = 0;
  req.on('data', (t) => {
    laenge += t.length;
    if (laenge > HOECHSTENS) req.destroy();
    else teile.push(t);
  });
  req.on('end', () => {
    const p = spawn('ffmpeg', [
      '-v', sprache === 'auto' ? 'debug' : 'error', '-f', 's16le', '-ar', '16000', '-ac', '1', '-i', 'pipe:0',
      '-af', `whisper=model=${MODELL}:language=${sprache}:queue=30:use_gpu=false:max_len=1:destination=-:format=json`,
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
      const gehoert = /auto-detected language: (\w+) \(p = ([\d.]+)\)/.exec(fehler);
      antworte(res, 200, { woerter, sprache: gehoert ? gehoert[1] : sprache, sicher: gehoert ? Number(gehoert[2]) : 1 });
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

  if (pfad === '/api/gesang') {
    if (!vonHier(req)) return antworte(res, 403, { fehler: 'Nicht erlaubt.' });
    if (req.method === 'POST' && trennerBereit()) return trenneGesang(req, res);
    return antworte(res, 200, { bereit: trennerBereit() });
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
  console.log(trennerBereit() ? 'Melodieerkennung ist bereit.' : 'Ohne Melodieerkennung (siehe README).');
  console.log(textBereit() ? 'Texterkennung ist bereit.' : 'Ohne Texterkennung (siehe README).');
});
