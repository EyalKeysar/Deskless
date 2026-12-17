import * as THREE from 'three';
import { Aim, SwingDetector } from '/shared/motion.js';
import { GAMES } from './games.js';
import { Tennis } from './tennis.js';
import { createLabView } from './lab-view.js';
import { createTennisView } from './tennis-view.js';
import { BestTimes, LiveWire } from './live-wire.js';
import { COURSES } from './live-wire-courses.js';
import { courseIcon, createLiveWireView } from './live-wire-view.js';
import { play, unlockSound } from '/shared/sound.js';

const $ = (sel) => document.querySelector(sel);

const aim = new Aim(); // the server moves the cursor; here it only poses the 3D remote and racket
const swings = new SwingDetector();
const game = new Tennis();
const wire = new LiveWire();
const bestTimes = new BestTimes(() => localStorage);
const held = new Set();
const games = new Map(); // the ones that plug in, by id

let view = 'home';
let phoneOn = false;
let wasOn = false;    // a phone has been connected since this page opened
let mouseOnly = false; // playing Live Wire without a phone
let ws = null;
let bestSwing = 0;
let readings = 0;

// --- Phone link -------------------------------------------------------------

function connect() {
  ws = new WebSocket(`ws://${location.host}/`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onopen = sendPlaying;
  ws.onclose = () => {
    setPhone(false);
    $('#pair-title').textContent = 'The remote program stopped. Start it again.';
    setTimeout(connect, 1000);
  };
}

const send = (msg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg)); };
const fx = (buzz, sound) => send({ t: 'fx', buzz, sound });
const playing = () => games.get(view)?.playing() ?? (view === 'tennis' && ['wait', 'incoming', 'outgoing'].includes(game.state));
const sendPlaying = () => send({ t: 'playing', on: playing(), game: games.get(view)?.phone });

function setPhone(on) {
  phoneOn = on;
  wasOn ||= on;
  if (on) mouseOnly = false;
  held.clear();
  $('#pair-title').textContent = wasOn ? 'Phone disconnected. Scan to reconnect.' : 'Scan this with your phone';
  refreshOverlays();
}

function refreshOverlays() {
  $('#pair').hidden = phoneOn || mouseOnly;
  $('#calibrate').hidden = !phoneOn || aim.centered;
  if (covered()) wire.lift('phone'); // what covers the page says why
}
const covered = () => !$('#pair').hidden || !$('#calibrate').hidden;

function showLink(links, chosen) {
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

function onMessage(msg) {
  if (msg.t === 'info') {
    showLink(msg.links, msg.links[0]);
  } else if (msg.t === 'state') {
    aim.ref = msg.ref;
    refreshOverlays();
  } else if (msg.t === 'phone') {
    setPhone(msg.on);
  } else if (msg.t === 'm') {
    readings++;
    aim.update(msg.q, msg.s);
    const swing = swings.update(msg.q, msg.s);
    if (swing && aim.centered) onSwing(swing);
    games.get(view)?.motion?.(msg.s);
  } else if (msg.t === 'b') {
    if (msg.k === 'a' && playing()) games.get(view)?.pad?.(!!msg.d);
    if (msg.d) held.add(msg.k); else held.delete(msg.k);
    if (msg.d && msg.k === 'home' && playing()) go('home');
    if (msg.d && msg.k === 'center') wire.lift('center'); // the cursor is about to jump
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
  if (next === 'wire') showCourses(); else leaveCourse();
  if (next === 'home') { mouseOnly = false; refreshOverlays(); }
  sendPlaying();
}

for (const btn of document.querySelectorAll('[data-go]')) btn.addEventListener('click', () => go(btn.dataset.go));
$('#clear-paint').addEventListener('click', () => paint.clearRect(0, 0, innerWidth, innerHeight));
document.addEventListener('click', () => { unlockSound(); play('select'); });
document.addEventListener('keydown', unlockSound);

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

// Live Wire. The tip follows the cursor, so it works with the phone and with a mouse.
const seconds = (time) => `${time.toFixed(2)} s`;

function showCourses() {
  leaveCourse();
  $('#wire-courses').replaceChildren(...COURSES.map((course) => {
    const btn = document.createElement('button');
    const best = bestTimes.get(course.id);
    btn.type = 'button';
    btn.innerHTML = `${courseIcon(course)}<b>${course.name}</b><span>${best ? `Best: ${seconds(best)}` : 'Not finished yet'}</span>`; // all from our own files
    btn.addEventListener('click', () => playCourse(course));
    return btn;
  }));
  $('#wire-menu').hidden = false;
}

function leaveCourse() {
  wire.quit();
  wireView.show(null);
  $('#wire-won').hidden = true;
  $('#call').classList.remove('on');
}

function playCourse(course) {
  wire.play(course);
  wireView.show(wire.course);
  const best = bestTimes.get(course.id);
  $('#wire-name').textContent = course.name;
  $('#wire-best').textContent = best ? `Best: ${seconds(best)}` : `${course.limit} seconds`;
  $('#wire-menu').hidden = $('#wire-won').hidden = true;
  $('#board').classList.add('playing');
  if (wireView.scale < 0.5) call('A bigger window makes this easier', 2500);
}

function showWon(time) {
  const { id } = wire.course;
  const before = bestTimes.get(id);
  const isBest = bestTimes.add(id, time);
  const last = id === COURSES.at(-1).id;
  $('#wire-won-title').textContent = isBest && before ? 'New best time!' : last ? 'You beat the last course!' : 'You made it!';
  $('#wire-won-text').textContent = `${seconds(time)}, with ${seconds(wire.left)} left on the fuse.${before ? ` ${isBest ? 'Your best was' : 'Your best is'} ${seconds(before)}.` : ''}`;
  $('#wire-best').textContent = `Best: ${seconds(bestTimes.get(id))}`;
  $('#wire-next').hidden = last;
  $('#board').classList.remove('playing');
  // Let the win show before the panel covers it.
  setTimeout(() => { if (wire.state === 'won' && wire.course.id === id) $('#wire-won').hidden = false; }, 1100);
}

$('#wire-back').addEventListener('click', showCourses);
$('#wire-list').addEventListener('click', showCourses);
$('#wire-again').addEventListener('click', () => playCourse(COURSES.find((c) => c.id === wire.course.id)));
$('#wire-next').addEventListener('click', () => playCourse(COURSES[COURSES.findIndex((c) => c.id === wire.course.id) + 1]));
$('#mouse-play').addEventListener('click', () => { mouseOnly = true; refreshOverlays(); go('wire'); });

function followCursor(e) {
  if (view !== 'wire' || covered()) return;
  const all = e.getCoalescedEvents?.() ?? [];
  for (const { clientX, clientY } of all.length ? all : [e]) wire.move(...wireView.toBoard(clientX, clientY));
}
addEventListener('pointermove', followCursor);
document.documentElement.addEventListener('pointerleave', (e) => { followCursor(e); wire.lift('left'); });
document.addEventListener('visibilitychange', () => { if (document.hidden) wire.lift('left'); });
$('#board').addEventListener('contextmenu', (e) => e.preventDefault());

const STOPPED = {
  left: 'The cursor left the page',
  size: 'The window changed size',
  center: 'Re-centered',
};
const FAILED = { wall: 'Zap!', obstacle: 'Zap!', time: 'Out of time!' };

function onWireEvent(event) {
  if (event.type === 'armed') { fx(15, 'charge'); play('charge'); }
  if (event.type === 'close') { fx(8, 'crackle'); play('crackle'); }
  if (event.type === 'tick') { fx(12, 'tick'); play('tick'); }
  if (event.type === 'start') $('#call').classList.remove('on');
  if (event.type === 'lost' && STOPPED[event.why]) call(`${STOPPED[event.why]}. Go back to START`, 1800);
  if (event.type === 'failed') {
    fx([120, 40, 60], 'zap');
    play('zap');
    wireView.fail(event);
    call(`${FAILED[event.why]} You got ${Math.round(event.progress * 100)}% of the way`, 1500);
  }
  if (event.type === 'won') {
    fx([40, 60, 40, 60, 160], 'finish');
    play('finish');
    wireView.win(wire.tip);
    showWon(event.time);
  }
}

function showTime() {
  const text = wire.left.toFixed(1);
  if ($('#wire-time').textContent === text) return;
  $('#wire-time').textContent = text;
  $('#wire-time').classList.toggle('hurry', wire.state === 'running' && wire.left <= 10);
}

// --- Drawing ----------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('#scene'), antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
const labView = createLabView();
const tennisView = createTennisView();
const wireView = createLiveWireView($('#board'));
const paint = $('#paint').getContext('2d');

function resize() {
  const ratio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  for (const { camera } of [labView, tennisView]) {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  wireView.resize(innerWidth, innerHeight, ratio);
  wire.lift('size');
  $('#paint').width = innerWidth * ratio;
  $('#paint').height = innerHeight * ratio;
  paint.scale(ratio, ratio);
  Object.assign(paint, { lineWidth: 9, lineCap: 'round', lineJoin: 'round', strokeStyle: '#e2574c' });
}
addEventListener('resize', resize);
resize();

// The games that plug in. games.js says what they get and give.
for (const create of GAMES) {
  const added = create({ renderer, aim, fx, play, go, update: sendPlaying, ready: () => phoneOn && aim.centered });
  games.set(added.id, added);
  added.el.classList.add('view');
  $('footer').before(added.el);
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
$('.tiles').classList.toggle('many', $('.tiles').children.length > 3);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const passed = Math.max(0, (now - last) / 1000);
  const dt = Math.min(0.05, passed);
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
  } else if (view === 'wire') {
    wire.update(Math.min(0.25, passed)); // closer to the real time, so a slow PC doesn't slow its clock
    wire.takeEvents().forEach(onWireEvent);
    showTime();
    wireView.draw(wire, now, dt);
  }
});

setInterval(() => {
  $('#phone-state').textContent = !phoneOn ? 'Phone not connected' : readings ? `Phone connected, ${readings} readings per second` : 'Phone connected, but no motion data';
  readings = 0;
}, 1000);

connect();
