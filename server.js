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
import { Players } from './players.js';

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
const players = new Players({ spread: readData('settings.json').spread });
let main = null;       // the player moving the real cursor
let guestGame = null;  // what the second player's pad says in a game for two, or null

const send = (ws, msg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
const toScreens = (msg) => { for (const s of screens) send(s, msg); };
const parse = (data) => { try { return JSON.parse(data); } catch { return null; } };
const control = new RemoteControl(windowsInput, {
  spread: players.spread,
  onState() {
    toScreens(control.state);
    if (main) send(main.ws, { ...control.state, n: main.n, color: main.color, main: true });
  },
});
process.on('exit', () => control.letGo()); // never leave a mouse button stuck down
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

// The first player after the main one is "player 2" in a game for two.
const second = () => players.all.find((p) => p !== main) ?? null;
const inGameForTwo = (player) => guestGame !== null && player === second();

// An extra controller points at the console page, so most of its state is fixed.
// In a game for two the second player gets that game's pad instead.
function sendGuestState(player) {
  const { aim } = player;
  const who = { n: player.n, color: player.color, main: false };
  if (inGameForTwo(player)) { send(player.ws, { ...guestState(guestGame), ...who }); return; }
  send(player.ws, { t: 'state', ref: aim.ref, paused: false, playing: false, slow: false, spread: aim.spread, zoom: 1, ...who });
}

const sendPlayers = () => toScreens({ t: 'players', players: players.summary() });

// The lowest player number connected gets the real cursor.
function pickMain() {
  const next = players.main;
  if (next !== main) {
    main = next;
    if (main) control.useAim(main.aim); else control.letGo();
    toScreens({ t: 'phone', on: !!main });
  }
  toScreens({ t: 'phone2', on: !!second() });
  for (const player of players.all) if (player !== main) sendGuestState(player);
  control.onState();
  sendPlayers();
}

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
  send(ws, { t: 'phone', on: !!main });
  send(ws, { t: 'phone2', on: !!second() });
  send(ws, { t: 'players', players: players.summary() });
  ws.on('message', (data) => {
    const msg = parse(data);
    if (msg?.t === 'playing') control.setPlaying(!!msg.on, msg.game);
    if (msg?.t === 'fx') send((msg.p === 2 ? second() : main)?.ws, { t: 'fx', buzz: msg.buzz, sound: msg.sound });
    if (msg?.t === 'guest') {
      guestGame = msg.game ?? null;
      const player = second();
      if (player) sendGuestState(player);
    }
  });
  ws.on('error', () => {});
  ws.on('close', () => { screens.delete(ws); if (!screens.size) control.setPlaying(false); });
});

const validQuaternion = (q) => Array.isArray(q) && q.length === 4 && q.every(Number.isFinite) && Math.abs(Math.hypot(...q) - 1) < 0.01;
const validId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 64;

function hello(ws, msg) {
  // The second player's own code still works: any phone just takes the next free seat.
  if (!seatOf(msg.token, sameToken)) { ws.close(4001, 'bad token'); return; }
  const player = players.join(validId(msg.device) ? msg.device : String(msg.sid));
  if (!player) { ws.close(4003, 'full'); return; }
  clearTimeout(ws.helloTimer);
  const previous = player.ws;
  player.ws = ws;
  ws.player = player;
  previous?.close(4002, 'replaced'); // the same phone, opened again
  // A reloaded page has its own idea of "forward", so it must be centered again.
  if (player.sid !== msg.sid) {
    player.sid = msg.sid;
    if (player === main) control.newPhone();
    else Object.assign(player.aim, { q: null, ref: null });
  } else if (player === main) control.letGo();
  console.log(`Phone connected as player ${player.n}`);
  pickMain();
}

// Extra controllers point at the console page and press its buttons. The
// second one is also player 2 in games for two.
function guestMessage(player, msg) {
  if (player === second()) {
    const out = fromGuest(msg);
    if (out) toScreens(out);
    if (guestGame !== null) return; // its tilt and pad belong to the game now
  }
  const { aim } = player;
  if (msg.t === 'm' && validQuaternion(msg.q) && Number.isFinite(msg.s)) {
    const screen = windowsInput.mainScreen();
    aim.aspect = screen.w / screen.h;
    aim.update(msg.q, msg.s);
    if (aim.centered) toScreens({ t: 'cursor', n: player.n, x: +aim.x.toFixed(4), y: +aim.y.toFixed(4), down: player.down });
  }
  if (msg.t !== 'b') return;
  const recenter = msg.k === 'center' || (msg.k === 'a' && msg.d && !aim.centered);
  if (recenter && msg.d && aim.center()) { sendGuestState(player); sendPlayers(); return; }
  if (msg.k === 'a' && !!msg.d !== player.down && aim.centered) {
    player.down = !!msg.d;
    toScreens({ t: 'cursor', n: player.n, x: +aim.x.toFixed(4), y: +aim.y.toFixed(4), down: player.down });
  }
  if (msg.d && (msg.k === 'plus' || msg.k === 'minus')) {
    aim.spread = Math.min(34, Math.max(8, aim.spread + (msg.k === 'plus' ? -2 : 2)));
    sendGuestState(player);
  }
}

function mainMessage(msg) {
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
    const centered = control.aim.centered;
    control.onButton(msg.k, !!msg.d);
    if (control.aim.spread !== spread) {
      players.spread = control.aim.spread;
      writeData('settings.json', { spread: control.aim.spread });
    }
    if (control.aim.centered !== centered) sendPlayers();
    toScreens(msg);
  }
}

const phoneWss = new WebSocketServer({ server: phoneServer, maxPayload: 16384 });
phoneWss.on('connection', (ws) => {
  ws.helloTimer = setTimeout(() => ws.close(4001, 'no hello'), 5000);
  ws.pongAt = performance.now();
  ws.on('pong', () => {
    ws.pongAt = performance.now();
    const player = ws.player;
    if (player?.ws !== ws || !ws.pingAt) return;
    const rtt = ws.pongAt - ws.pingAt;
    player.ping = Math.round(player.ping === null ? rtt : player.ping * 0.6 + rtt * 0.4); // a little smoothing, so the number is readable
  });
  ws.on('message', (data) => {
    const msg = parse(data);
    if (!msg) return;
    const player = ws.player;
    if (player?.ws !== ws) { if (!player && msg.t === 'hello') hello(ws, msg); return; }
    if (player === main) mainMessage(msg); else guestMessage(player, msg);
  });
  ws.on('error', () => {});
  ws.on('close', (code) => {
    clearTimeout(ws.helloTimer);
    const player = ws.player;
    if (player?.ws !== ws) return;
    players.leave(player);
    console.log(`Player ${player.n} disconnected (code ${code}${ws.timedOut ? ', missed ping' : ''})`);
    if (player === main) control.letGo(); // pickMain() then drops it and tells the PC page the phone is gone
    pickMain();
  });
});

// Measures each phone's round trip once a second, and notices a phone that
// dropped off Wi-Fi without saying goodbye.
const GIVE_UP = 6000;
setInterval(() => {
  const now = performance.now();
  for (const ws of phoneWss.clients) {
    if (now - ws.pongAt > GIVE_UP) { ws.timedOut = true; ws.terminate(); continue; }
    ws.pingAt = now;
    ws.ping();
  }
  for (const player of players.all) if (player.ping !== null) send(player.ws, { t: 'latency', ms: player.ping });
  if (players.slots.size) sendPlayers();
}, 1000).unref();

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
