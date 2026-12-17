import * as THREE from 'three';
import { Aim, SwingDetector } from '/shared/motion.js';
import { GAMES } from './games.js';
import { Tennis } from './tennis.js';
import { createLabView } from './lab-view.js';
import { createTennisView } from './tennis-view.js';
import { createPlayers } from './players.js';
import { play, unlockSound } from '/shared/sound.js';

const $ = (sel) => document.querySelector(sel);

const aim = new Aim(); // the server moves the cursor; here it only poses the 3D remote and racket
const aim2 = new Aim(); // a second phone, in a game for two
const swings = new SwingDetector();
const game = new Tennis();
const held = new Set();
const games = new Map(); // the ones that plug in, by id

let view = 'home';
let phoneOn = false;
let phone2On = false;
let link = null;     // the pairing link shown, with the one for a second player
let wasOn = false;    // a phone has been connected since this page opened
let pairWanted = false; // the code is open to add another controller
let ws = null;
let bestSwing = 0;
let readings = 0;

// --- Phone link -------------------------------------------------------------

function connect() {
  ws = new WebSocket(`ws://${location.host}/`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onopen = () => {
    setOnline(true);
    sendPlaying();
  };
  ws.onclose = () => {
    setOnline(false);
    players.set([]);
    setPhone(false);
    $('#pair-title').textContent = 'The remote program stopped. Start it again.';
    setTimeout(connect, 1000);
  };
}

const send = (msg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
const fx = (buzz, sound) => send({ t: 'fx', buzz, sound });
const playing = () => games.get(view)?.playing() ?? (view === 'tennis' && ['wait', 'incoming', 'outgoing'].includes(game.state));
const sendPlaying = () => {
  // While a round is on, the game owns the whole screen: the console's bars step aside.
  document.body.classList.toggle('in-round', playing());
  send({ t: 'playing', on: playing(), game: games.get(view)?.phone });
  send({ t: 'guest', game: games.get(view)?.phone2 ?? null });
};

function setOnline(on) {
  $('#link-state').textContent = on ? 'Online' : 'Offline';
  $('#link-state').classList.toggle('on', on);
}

function setPhone(on) {
  phoneOn = on;
  wasOn ||= on;
  held.clear();
  if (!on) pairWanted = false;
  refreshOverlays();
}

// Once a phone is connected the code hides, but it can be opened again to add another one.
function showPair(on) {
  pairWanted = on;
  refreshOverlays();
  if (on) $('#pair-close').focus({ preventScroll: true });
}

function refreshOverlays() {
  const pairing = !phoneOn || pairWanted;
  $('#pair').hidden = !pairing;
  $('#pair-close').hidden = !phoneOn;
  $('#pair-title').textContent = phoneOn ? 'Scan with another phone to join' : wasOn ? 'Phone disconnected. Scan to reconnect.' : 'Scan this with your phone';
  $('#calibrate').hidden = !phoneOn || aim.centered || pairing;
}

function showLink(links, chosen) {
  link = chosen;
  for (const g of games.values()) g.second?.();
  $('#qr').innerHTML = chosen.qr; // made by our own server
  $('#pair-url').textContent = chosen.url;
  $('#pair-other').hidden = links.length < 2;
  $('#pair-other .bar').replaceChildren(...links.map((link) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = link.ip;
    btn.setAttribute('aria-pressed', link === chosen);
    btn.addEventListener('click', () => showLink(links, link));
    return btn;
  }));
}

// A second phone only plays: what it sends goes to the game open now, and nowhere else.
function onSecond(msg) {
  const g = games.get(view);
  if (msg.t === 'm') { aim2.update(msg.q, msg.s); g?.motion2?.(msg.s); }
  if (msg.t === 'b') g?.button2?.(msg.k, !!msg.d);
}

function onMessage(msg) {
  if (msg.p === 2) {
    onSecond(msg);
  } else if (msg.t === 'phone2') {
    phone2On = msg.on;
    for (const g of games.values()) g.second?.();
  } else if (msg.t === 'info') {
    showLink(msg.links, msg.links[0]);
  } else if (msg.t === 'state') {
    aim.ref = msg.ref;
    refreshOverlays();
  } else if (msg.t === 'phone') {
    setPhone(msg.on);
  } else if (msg.t === 'players') {
    const before = players.count;
    players.set(msg.players);
    if (players.count > before && pairWanted) showPair(false); // the new controller is in
  } else if (msg.t === 'cursor') {
    players.cursor(msg);
  } else if (msg.t === 'm') {
    readings++;
    aim.update(msg.q, msg.s);
    const swing = swings.update(msg.q, msg.s);
    if (swing && aim.centered) onSwing(swing);
    games.get(view)?.motion?.(msg.s);
  } else if (msg.t === 'b') {
    if (msg.k === 'a' && playing()) games.get(view)?.pad?.(!!msg.d);
    games.get(view)?.button?.(msg.k, !!msg.d);
    if (msg.d) held.add(msg.k); else held.delete(msg.k);
    if (msg.d && msg.k === 'home' && playing()) go('home');
  }
}

// --- Buttons and swings -----------------------------------------------------

let callTimer = 0;
function call(text, ms) {
  const el = $('#call');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(callTimer);
  callTimer = setTimeout(() => el.classList.remove('on'), ms);
}

function onSwing({ speed, strength }) {
  if (view === 'lab' && !held.has('a')) {
    bestSwing = Math.max(bestSwing, speed);
    $('#swing-speed').textContent = `${Math.round(speed)}°/s`;
    $('#swing-bar').style.transform = `scaleX(${Math.max(0.04, strength)})`;
    $('#swing-best').textContent = `Best: ${Math.round(bestSwing)}°/s`;
    fx(20 + strength * 60, 'whiff');
    play('whiff');
  }
  if (view === 'tennis') game.swing(strength);
  games.get(view)?.swing?.({ speed, strength });
}

// --- Views ------------------------------------------------------------------

function go(next) {
  games.get(view)?.leave?.();
  view = next;
  for (const [id, { el }] of games) el.classList.toggle('on', id === next);
  games.get(next)?.enter?.();
  document.body.dataset.view = next;
  if (next === 'tennis') { game.reset(); showTennisMenu('Tennis', 'Your player runs for you. Swing when the ring closes on the ball: early sends it left, late sends it right. Hold your phone tight, there’s no wrist strap.', 'Play'); }
  sendPlaying();
}

for (const btn of document.querySelectorAll('[data-go]')) btn.addEventListener('click', () => go(btn.dataset.go));
$('#clear-paint').addEventListener('click', () => paint.clearRect(0, 0, innerWidth, innerHeight));
$('#pair-close').addEventListener('click', () => showPair(false));
document.addEventListener('click', () => { unlockSound(); play('select'); });
document.addEventListener('keydown', unlockSound);

// Like a console menu: arrow keys move between the game tiles, Escape closes the code.
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && pairWanted) { showPair(false); return; }
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step || view !== 'home' || !$('#pair').hidden) return;
  const tiles = [...document.querySelectorAll('.tiles button')];
  const at = tiles.indexOf(document.activeElement);
  tiles[at < 0 ? 0 : (at + step + tiles.length) % tiles.length].focus();
  e.preventDefault();
});

const players = createPlayers({ bar: $('#players'), layer: $('#ghosts'), onAdd: () => showPair(true) });

// The phone buzzes softly when the cursor lands on a button.
document.addEventListener('pointerover', (e) => {
  const btn = e.target.closest?.('button');
  if (btn && !btn.contains(e.relatedTarget)) { fx(12, 'hover'); play('hover'); }
});

let penAt = null;
$('#paint').addEventListener('pointermove', (e) => {
  const to = e.buttons & 1 ? [e.clientX, e.clientY] : null;
  if (to && penAt) {
    paint.beginPath();
    paint.moveTo(...penAt);
    paint.lineTo(...to);
    paint.stroke();
  }
  penAt = to;
});

// Tennis
function showTennisMenu(title, text, button) {
  $('#tennis-title').textContent = title;
  $('#tennis-text').textContent = text;
  $('#tennis-play').textContent = button;
  $('#tennis-menu').hidden = false;
  showScore();
}
function showScore() {
  $('#score-you').textContent = game.score.you;
  $('#score-cpu').textContent = game.score.cpu;
}
$('#tennis-play').addEventListener('click', () => {
  game.start();
  $('#tennis-menu').hidden = true;
  showScore();
  sendPlaying();
  call('Get ready', 1000);
});

const REASONS = {
  winner: 'Point!',
  miss: 'Missed it',
  whiff: 'Swung too soon',
  'out-early': 'Out! Swing a little later',
  'out-late': 'Out! Swing a little sooner',
};

function onGameEvent(event) {
  if (event.type === 'hit') { fx(35 + event.strength * 60, 'hit'); play('hit'); }
  if (event.type === 'serve' || event.type === 'return') { tennisView.cpuHit(); play('hit'); }
  if (event.type === 'whiff') { fx(15, 'whiff'); play('whiff'); }
  if (event.type === 'bounce') play('bounce');
  if (event.type === 'point') {
    showScore();
    call(REASONS[event.reason], 1300);
    play(event.winner === 'you' ? 'win' : 'lose');
  }
  if (event.type === 'over') {
    const rally = `Your longest rally was ${game.best} ${game.best === 1 ? 'hit' : 'hits'}.`;
    showTennisMenu(event.winner === 'you' ? 'You win!' : 'The computer wins', rally, 'Play again');
    sendPlaying();
  }
}

// --- Drawing ----------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('#scene'), antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
const labView = createLabView();
const tennisView = createTennisView();
const paint = $('#paint').getContext('2d');

function resize() {
  const ratio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  for (const { camera } of [labView, tennisView]) {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  $('#paint').width = innerWidth * ratio;
  $('#paint').height = innerHeight * ratio;
  paint.scale(ratio, ratio);
  Object.assign(paint, { lineWidth: 9, lineCap: 'round', lineJoin: 'round', strokeStyle: '#e2574c' });
}
addEventListener('resize', resize);
resize();

// The games that plug in. games.js says what they get and give.
for (const create of GAMES) {
  const second = {
    aim: aim2,
    on: () => phone2On,
    fx: (buzz, sound) => send({ t: 'fx', p: 2, buzz, sound }),
    link: () => (link?.qr2 ? { url: link.url2, qr: link.qr2 } : null), // the code a second phone scans
  };
  const added = create({ renderer, aim, fx, play, go, update: sendPlaying, ready: () => phoneOn && aim.centered, second });
  games.set(added.id, added);
  added.el.classList.add('view');
  $('#calibrate').before(added.el); // with the other views, under the overlays
  for (const btn of added.el.querySelectorAll('[data-go]')) btn.addEventListener('click', () => go(btn.dataset.go));
  if (added.css) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: added.css }));

  const tile = document.createElement('button');
  tile.type = 'button';
  tile.innerHTML = `${added.icon}<span>${added.name}</span>`; // from our own files
  tile.addEventListener('click', () => go(added.id));
  $('[data-go=lab]').before(tile);
  const fit = () => added.resize?.(innerWidth, innerHeight);
  addEventListener('resize', fit);
  fit();
}
$('.tiles').classList.toggle('many', $('.tiles').children.length > 2);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  games.get(view)?.frame?.(dt, now);
  if (view === 'lab') {
    labView.update(aim.sceneQuaternion(), held);
    renderer.render(labView.scene, labView.camera);
  } else if (view === 'tennis') {
    if (phoneOn && aim.centered) game.update(dt); // pauses while the phone is away
    game.takeEvents().forEach(onGameEvent);
    tennisView.update(game, aim.sceneQuaternion(), dt);
    renderer.render(tennisView.scene, tennisView.camera);
  }
});

function showClock() {
  $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
showClock();

setInterval(() => {
  players.readings(phoneOn ? readings : 0);
  readings = 0;
  showClock();
}, 1000);

connect();
