// Lets a phone control this PC's cursor by pointing, and play a game on a web page.
//   PC screen:  http://localhost:7780      only reachable from this PC
//   Phone page: https://<lan-ip>:7443      HTTPS, because browsers only share motion data on secure pages
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import { makeCertificate, stillGood } from './certificate.js';
import { RemoteControl } from './remote-control.js';
import { SECOND, fromGuest, guestState, seatOf } from './second-phone.js';
import { windowsInput } from './windows-input.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SCREEN_PORT = Number(process.env.SCREEN_PORT) || 7780;
const PHONE_PORT = Number(process.env.PHONE_PORT) || 7443;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, '.data'));

// --- LAN addresses, certificate and pairing token ---------------------------

// A PC can be on several networks at once. Adapters with a made-up hardware
// address (USB tethering, virtual machines) go last: the router is the better guess.
function lanAddresses() {
  if (process.env.HOST_IP) return { ips: [process.env.HOST_IP], routerIps: [process.env.HOST_IP] };
  const found = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'));
  const madeUp = (a) => parseInt(a.mac, 16) & 2;
  const list = (keep) => found.filter(keep).map((a) => a.address);
  const routerIps = list((a) => !madeUp(a));
  return { routerIps, ips: [...routerIps, ...list(madeUp)] };
}

function readData(name) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')); } catch { return {}; }
}
function writeData(name, value) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, name), JSON.stringify(value), { mode: 0o600 });
}

// Kept on disk so the phone only has to accept the certificate once and a
// bookmarked remote keeps working. Remade when the PC joins another network.
async function loadIdentity(ips) {
  const saved = readData('identity.json');
  if (stillGood(saved, ips)) return saved;
  const token = saved.token || crypto.randomBytes(16).toString('hex');
  const identity = { token, ...await makeCertificate(ips) };
  writeData('identity.json', identity);
  return identity;
}

// --- Static files -----------------------------------------------------------

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
};

// `mounts` maps URL prefixes to folders; the first matching prefix wins.
function serveStatic(mounts) {
  return (req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { url = ''; }
    if (url === '/') url = '/index.html';
    const mount = Object.keys(mounts).find((prefix) => url.startsWith(prefix));
    const file = mount && path.join(mounts[mount], url.slice(mount.length));
    const type = file && TYPES[path.extname(file)];
    if (!type || !file.startsWith(mounts[mount] + path.sep)) { res.writeHead(404).end('Not found'); return; }
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
    });
  };
}

// --- Main -------------------------------------------------------------------

const { ips, routerIps } = lanAddresses();
if (!ips.length) { console.error('This PC is not connected to a network, so a phone cannot reach it.'); process.exit(1); }
// Tethering gets a new address every time, which must not undo an iPhone's setup.
const identity = await loadIdentity(routerIps.length ? routerIps : ips);
const links = await Promise.all(ips.map(async (ip) => {
  const url = `https://${ip}:${PHONE_PORT}/#${identity.token}`;
  const url2 = url + SECOND; // for a second player
  const qr = (u) => QRCode.toString(u, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
  return { ip, url, qr: await qr(url), url2, qr2: await qr(url2) };
}));

const pub = (dir) => path.join(ROOT, 'public', dir);
const screenServer = http.createServer(serveStatic({
  '/vendor/three/addons/': path.join(ROOT, 'node_modules/three/examples/jsm'),
  '/vendor/three/': path.join(ROOT, 'node_modules/three/build'),
  '/shared/': pub('shared'),
  '/': pub('screen'),
}));
const phonePage = serveStatic({
  '/shared/': pub('shared'),
  '/': pub('phone'),
});
const signer = new crypto.X509Certificate(identity.signer).raw;
const phoneServer = https.createServer({ key: identity.key, cert: identity.cert }, (req, res) => {
  if (req.url !== '/pc-remote.cer') { phonePage(req, res); return; }
  res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'cache-control': 'no-store' }).end(signer); // an iPhone offers to install this
});

const screens = new Set();
let phone = null;      // only one remote at a time; a newer one takes over
let sid = null;        // changes whenever the phone page is reloaded
let guest = null;      // a second phone, for a game for two: it only plays
let guestGame = null;  // what its pad says

const send = (ws, msg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
const toScreens = (msg) => { for (const s of screens) send(s, msg); };
const parse = (data) => { try { return JSON.parse(data); } catch { return null; } };
const control = new RemoteControl(windowsInput, {
  spread: readData('settings.json').spread,
  onState() {
    toScreens(control.state);
    send(phone, control.state);
  },
});
process.on('exit', () => control.letGo()); // never leave a mouse button stuck down
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const sameToken = (t) => crypto.timingSafeEqual(digest(t), digest(identity.token));

// The screen socket carries the pairing link, so other websites open in this
// PC's browser must not be able to connect to it.
const localOrigins = new Set([`http://localhost:${SCREEN_PORT}`, `http://127.0.0.1:${SCREEN_PORT}`]);
const screenWss = new WebSocketServer({
  server: screenServer, maxPayload: 4096,
  verifyClient: ({ origin }) => localOrigins.has(origin),
});
screenWss.on('connection', (ws) => {
  screens.add(ws);
  send(ws, { t: 'info', links });
  send(ws, control.state);
  send(ws, { t: 'phone', on: !!phone });
  send(ws, { t: 'phone2', on: !!guest });
  ws.on('message', (data) => {
    const msg = parse(data);
    if (msg?.t === 'playing') control.setPlaying(!!msg.on, msg.game);
    if (msg?.t === 'fx') send(msg.p === 2 ? guest : phone, { t: 'fx', buzz: msg.buzz, sound: msg.sound });
    if (msg?.t === 'guest') { guestGame = msg.game ?? null; send(guest, guestState(guestGame)); }
  });
  ws.on('error', () => {});
  ws.on('close', () => { screens.delete(ws); if (!screens.size) control.setPlaying(false); });
});

const validQuaternion = (q) => Array.isArray(q) && q.length === 4 && q.every(Number.isFinite) && Math.abs(Math.hypot(...q) - 1) < 0.01;

const phoneWss = new WebSocketServer({ server: phoneServer, maxPayload: 16384 });
phoneWss.on('connection', (ws) => {
  const helloTimer = setTimeout(() => ws.close(4001, 'no hello'), 5000);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data) => {
    const msg = parse(data);
    if (!msg) return;
    if (ws === guest) {
      const out = fromGuest(msg);
      if (out) toScreens(out);
      return;
    }
    if (ws !== phone) {
      if (msg.t !== 'hello') return;
      const seat = seatOf(msg.token, sameToken);
      if (!seat) { ws.close(4001, 'bad token'); return; }
      clearTimeout(helloTimer);
      if (seat === 2) {
        const previous = guest;
        guest = ws;
        previous?.close(4002, 'replaced');
        send(ws, guestState(guestGame));
        toScreens({ t: 'phone2', on: true });
        console.log('Second phone connected');
        return;
      }
      const previous = phone;
      phone = ws;
      previous?.close(4002, 'replaced');
      if (sid !== msg.sid) { sid = msg.sid; control.newPhone(); } else { control.letGo(); control.onState(); }
      toScreens({ t: 'phone', on: true });
      console.log('Phone connected');
      return;
    }
    if (msg.t === 'm' && validQuaternion(msg.q) && Number.isFinite(msg.s)) {
      control.onMotion(msg.q, msg.s);
      toScreens(msg);
    }
    if (msg.t === 'touch') control.onTouch(!!msg.on, !!msg.firm);
    if (msg.t === 'zoom' && Number.isFinite(msg.by)) control.onZoom(msg.by);
    if (msg.t === 'scroll' && Number.isFinite(msg.by)) control.onScroll(msg.by, !!msg.on);
    // Typed text goes to Windows only: never to the PC page, the log or the disk.
    if (msg.t === 'text' && Number.isInteger(msg.del) && typeof msg.add === 'string') control.onText(msg.del, msg.add);
    if (msg.t === 'b') {
      const { spread } = control.aim;
      control.onButton(msg.k, !!msg.d);
      if (control.aim.spread !== spread) writeData('settings.json', { spread: control.aim.spread });
      toScreens(msg);
    }
  });
  ws.on('error', () => {});
  ws.on('close', (code) => {
    clearTimeout(helloTimer);
    if (ws === guest) {
      guest = null;
      toScreens({ t: 'phone2', on: false });
      console.log('Second phone disconnected');
      return;
    }
    if (ws !== phone) return;
    phone = null;
    control.letGo();
    toScreens({ t: 'phone', on: false });
    console.log(`Phone disconnected (code ${code}${ws.timedOut ? ', missed ping' : ''})`);
  });
});

// Notices a phone that dropped off Wi-Fi without saying goodbye.
setInterval(() => {
  for (const ws of phoneWss.clients) {
    if (!ws.alive) { ws.timedOut = true; ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 2500).unref();

function listen(server, port, host) {
  return new Promise((resolve) => {
    server.once('error', (err) => {
      console.error(err.code === 'EADDRINUSE'
        ? `Port ${port} is already in use. Is the remote already running in another window?`
        : `Could not start: ${err.message}`);
      process.exit(1);
    });
    server.listen(port, host, resolve);
  });
}
// ws re-emits server errors; listen() already reports them.
screenWss.on('error', () => {});
phoneWss.on('error', () => {});
await listen(screenServer, SCREEN_PORT, '127.0.0.1');
await listen(phoneServer, PHONE_PORT, '0.0.0.0');

const screenUrl = `http://localhost:${SCREEN_PORT}`;
console.log(`\nOpen on this PC:  ${screenUrl}\nScan the code it shows with your phone (same Wi-Fi/router).\nThe phone then controls the cursor everywhere; you can close the page.\nPress Ctrl+C to stop.\n`);
if (process.argv.includes('--open') && process.platform === 'win32') {
  spawn('cmd', ['/c', 'start', '', screenUrl], { stdio: 'ignore', detached: true }).unref();
}
