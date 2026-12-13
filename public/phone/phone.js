import { createSlideButton } from './slide-button.js';
import { play, unlockSound } from '/shared/sound.js';
import { Pad } from '/shared/pad.js';
import { textChange } from '/shared/typing.js';

const $ = (sel) => document.querySelector(sel);
const token = location.hash.slice(1);
const sid = Math.random().toString(36).slice(2); // new after every page load, so the PC knows to center again
const HOLD_MS = 600;
const CONNECT_MS = 6000;
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPads say they are Macs
document.body.classList.toggle('iphone', iphone);

let ws = null;
let started = false;
let connectedOnce = false;
let stopped = false;      // another phone took over, or the link is wrong
let state = null;         // what the PC says the remote is doing
let swingMode = false;

// --- Connection -------------------------------------------------------------

function setStatus(text, kind = '') {
  $('#status').textContent = text;
  $('#status').className = kind;
}

function showState(next) {
  // A tick for every whole step of zoom, so it can be felt without looking.
  if (state && Math.floor(state.zoom) !== Math.floor(next.zoom)) navigator.vibrate?.(8);
  $('#slide-zoom').textContent = next.zoom > 1 ? `${next.zoom.toFixed(1)}×` : 'Zoom';
  $('#speed').textContent = `${Math.round(1800 / next.spread)}%`;
  state = next;
  if (next.paused || next.playing) closeKeyboard();
  if (next.playing) showSettings(false);
  if (next.paused) endSlow();
  if (swingMode !== next.playing) releaseAll();
  swingMode = next.playing;
  document.body.classList.toggle('swing', swingMode);
  document.body.classList.toggle('paused', next.paused);
  $('[data-key=pause]').textContent = next.paused ? 'Resume' : 'Pause';
  $('#pad-title').textContent = next.playing ? 'Swing!' : next.ref ? 'Click' : 'Tap here';
  $('#pad-help').textContent = next.playing ? 'Grip the phone tight.'
    : next.ref ? 'Hold to drag\nSlide ↕ to scroll\nSlide ↔ for arrow keys'
      : 'while pointing at the middle of your main screen';

  if (slowTouch) return; // it shows the speed instead
  if (!next.ref) setStatus('Connected. Set the middle of the screen to begin.');
  else if (next.paused) setStatus('Paused. The PC ignores this phone.');
  else if (next.playing) setStatus('Playing', 'good');
  else setStatus(next.zoom > 1 ? `Controlling your PC, zoomed ${next.zoom.toFixed(1)}×` : 'Controlling your PC', 'good');
}

function connect() {
  if (stopped || ws) return;
  setStatus('Connecting…');
  const sock = new WebSocket(`wss://${location.host}/`);
  ws = sock;
  const giveUp = setTimeout(() => sock.close(), CONNECT_MS);
  sock.onopen = () => {
    clearTimeout(giveUp);
    connectedOnce = true;
    sock.send(JSON.stringify({ t: 'hello', token, sid }));
  };
  sock.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t === 'state') showState(msg);
    if (msg.t === 'fx') {
      if (msg.buzz) navigator.vibrate?.(msg.buzz);
      if (msg.sound) play(msg.sound);
    }
  };
  sock.onclose = (e) => {
    clearTimeout(giveUp);
    ws = null;
    closeKeyboard();
    if (e.code === 4002) {
      stopped = true;
      setStatus('Another phone took over. Reload this page to take it back.', 'bad');
    } else if (e.code === 4001) {
      stopped = true;
      setStatus('This link is out of date. Scan the code on your PC again.', 'bad');
    } else {
      setStatus('Lost the PC. Trying again…', 'bad');
      setTimeout(connect, 1000);
      if (iphone && !connectedOnce) explainTrust();
    }
  };
}

// An iPhone that still loads files from the PC, but can't open the live
// connection, doesn't trust the certificate yet.
async function explainTrust() {
  const reachable = await fetch('/phone.css', { cache: 'no-store' }).then((res) => res.ok, () => false);
  if (!reachable || connectedOnce || stopped) return;
  stopped = true;
  $('#remote').hidden = true;
  $('#trust').hidden = false;
}
$('#retry-btn').addEventListener('click', () => location.reload());

function send(msg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

// --- Motion -----------------------------------------------------------------

// Converts the browser's alpha/beta/gamma angles to a quaternion that turns
// phone directions (x right, y top edge, z out of the screen) into room
// directions (z up). Order Z-X'-Y'', as the DeviceOrientation spec defines.
function toQuaternion(alpha, beta, gamma) {
  const h = Math.PI / 360;
  const [cx, sx] = [Math.cos(beta * h), Math.sin(beta * h)];
  const [cy, sy] = [Math.cos(gamma * h), Math.sin(gamma * h)];
  const [cz, sz] = [Math.cos(alpha * h), Math.sin(alpha * h)];
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

function onOrientation(e) {
  if (e.alpha === null || e.beta === null || e.gamma === null) return;
  gotMotion = true;
  // If Wi-Fi stalls, drop readings instead of queueing up old ones.
  if (!ws || ws.bufferedAmount > 2000) return;
  send({ t: 'm', q: toQuaternion(e.alpha, e.beta, e.gamma).map((n) => +n.toFixed(5)), s: Math.round(e.timeStamp * 10) / 10 });
}

let gotMotion = false;
function startMotion() {
  window.addEventListener('deviceorientation', onOrientation);
  setTimeout(() => {
    if (gotMotion || stopped) return;
    setStatus(iphone ? 'No motion data. Open this page in Safari.'
      : 'No motion data. Open this in Chrome, and check Settings > Site settings > Motion sensors is allowed.', 'bad');
  }, 2500);
}

// --- Buttons ----------------------------------------------------------------

const held = new Map(); // button element -> release function

function press(btn) {
  if (held.has(btn)) return;
  const key = btn.dataset.key;
  if (swingMode && key === 'home') {
    btn.classList.add('holding');
    const timer = setTimeout(() => { navigator.vibrate?.(30); send({ t: 'b', k: key, d: 1 }); send({ t: 'b', k: key, d: 0 }); }, HOLD_MS);
    held.set(btn, () => { clearTimeout(timer); btn.classList.remove('holding'); });
    return;
  }
  btn.classList.add('down');
  navigator.vibrate?.(12);
  send({ t: 'b', k: key, d: 1 });
  held.set(btn, () => { btn.classList.remove('down'); send({ t: 'b', k: key, d: 0 }); });
}

function release(btn) {
  held.get(btn)?.();
  held.delete(btn);
}

function releaseAll() {
  pad.up(0, true);
  pad.stopGlide();
  centerSlide.cancel();
  rightSlide.cancel();
  endSlow();
  for (const btn of [...held.keys()]) release(btn);
}

// The zones you slide on take one finger at a time; a second one is ignored.
const busy = () => padTouch !== null || centerSlide.active || rightSlide.active;

// The big pad.
const padEl = $('#pad');
let padTouch = null;
const pad = new Pad({
  touch(on) {
    padEl.classList.toggle('touched', on);
    if (!on) padEl.classList.remove('dragging');
    send({ t: 'touch', on });
  },
  press() {
    navigator.vibrate?.(padTouch === null ? 12 : 25); // a longer buzz says "now dragging"
    if (padTouch !== null) padEl.classList.add('dragging');
    send({ t: 'b', k: 'a', d: 1 });
  },
  release() { send({ t: 'b', k: 'a', d: 0 }); },
  scroll(by, on) { send({ t: 'scroll', by: Math.round(by * 10) / 10, on }); },
  arrow(k) {
    navigator.vibrate?.(10);
    tapKey(k);
  },
});
padEl.addEventListener('pointerdown', (e) => {
  if (busy() || swingMode) return;
  padTouch = e.pointerId;
  padEl.setPointerCapture(e.pointerId);
  pad.down(e.clientX, e.clientY, e.timeStamp);
});
padEl.addEventListener('pointermove', (e) => { if (e.pointerId === padTouch) pad.move(e.clientX, e.clientY, e.timeStamp); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  padEl.addEventListener(type, (e) => {
    if (e.pointerId !== padTouch) return;
    padTouch = null;
    pad.up(e.timeStamp, type !== 'pointerup');
    if (type === 'pointerup' && !typing) goFullscreen();
  });
}

// The small slider next to the pad. The further it's pulled, up or down, the slower
// the pointer, for small targets. It works along with the pad, under another finger.
const SLOW_PULL = 90;    // pixels from normal to the slowest
const SLOW_SLACK = 6;    // pixels that do nothing yet
const SLOWEST = 0.1;
const slowEl = $('#slow');
let slowTouch = null; // { id, y, speed }

function pullSlow(y) {
  const far = Math.max(-SLOW_PULL, Math.min(SLOW_PULL, y - slowTouch.y));
  const pull = Math.max(0, Math.abs(far) - SLOW_SLACK) / (SLOW_PULL - SLOW_SLACK);
  const speed = +(SLOWEST ** pull).toFixed(2); // equal pulls feel like equal changes
  // The knob has less room than the thumb while the keyboard is open.
  const room = (slowEl.clientHeight - $('#slow-knob').offsetHeight) / 2 - 4;
  $('#slow-knob').style.transform = `translateY(${Math.round(far / SLOW_PULL * Math.min(SLOW_PULL, room))}px)`;
  if (speed === slowTouch.speed) return;
  slowTouch.speed = speed;
  send({ t: 'slow', to: speed });
  setStatus(`Pointer slowed to ${Math.round(speed * 100)}%`, 'good');
}

function endSlow() {
  if (!slowTouch) return;
  slowTouch = null;
  slowEl.classList.remove('down');
  $('#slow-knob').style.transform = '';
  send({ t: 'slow', to: 1 });
  if (ws && state) showState(state);
}

slowEl.addEventListener('pointerdown', (e) => {
  if (slowTouch || swingMode || !state?.ref || state.paused) return;
  slowTouch = { id: e.pointerId, y: e.clientY, speed: 1 };
  slowEl.setPointerCapture(e.pointerId);
  slowEl.classList.add('down');
  navigator.vibrate?.(8);
});
slowEl.addEventListener('pointermove', (e) => { if (e.pointerId === slowTouch?.id) pullSlow(e.clientY); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  slowEl.addEventListener(type, (e) => { if (e.pointerId === slowTouch?.id) endSlow(); });
}

function tapKey(k) {
  send({ t: 'b', k, d: 1 });
  send({ t: 'b', k, d: 0 });
}

// The two bottom buttons. Sliding down from either one puts the keyboard away,
// at once, because the keyboard is right below and the thumb runs into it.
const slideBasics = {
  canStart: () => !busy(),
  canSlide: () => !!state?.ref && !state.paused && !state.playing,
  onTouch: (on) => send({ t: 'touch', on, firm: true }),
  atOnce: ['down'],
};

// Re-center: tap to re-center, slide sideways to zoom, up for the keyboard.
const ZOOM_PER_PIXEL = 0.01; // about 180 pixels from normal to the most zoom
const centerSlide = createSlideButton({
  ...slideBasics,
  button: $('#center-btn'),
  hints: $('#center-hints'),
  tapAfterHold: true,
  ways: () => [typing ? 'down' : 'up'],
  onWay: (way) => (way === 'up' ? openKeyboard() : closeKeyboard()),
  onSideways: (pixels) => send({ t: 'zoom', by: +(pixels * ZOOM_PER_PIXEL).toFixed(4) }),
  onTap() {
    navigator.vibrate?.(12);
    tapKey('center');
    if (!typing) goFullscreen();
  },
});

// Right-click: tap for a right-click, slide up to switch window, left to go back.
const rightSlide = createSlideButton({
  ...slideBasics,
  button: $('#right-btn'),
  hints: $('#right-hints'),
  ways: () => (typing ? ['up', 'left', 'down'] : ['up', 'left']),
  onWay(way) {
    if (way === 'down') closeKeyboard();
    else tapKey(way === 'up' ? 'windows' : 'back');
  },
  onTap() {
    navigator.vibrate?.(12);
    tapKey('b');
  },
});

// Runs when a button is tapped. Chrome leaves out the click event of the first
// tap after a long press, such as holding Right-click, so this goes by the touch
// itself. Clicks with no touch (detail 0) come from screen readers and keyboards.
function onTap(btn, run) {
  btn.addEventListener('pointerup', (e) => {
    const r = btn.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) run();
  });
  btn.addEventListener('click', (e) => { if (e.detail === 0) run(); });
}

// --- Settings ---------------------------------------------------------------

function showSettings(on) {
  if (on === !$('#settings').hidden) return;
  releaseAll();
  $('#settings').hidden = !on;
  $('#settings-btn').setAttribute('aria-expanded', on);
  document.body.classList.toggle('in-settings', on);
}
onTap($('#settings-btn'), () => showSettings($('#settings').hidden));
onTap($('#done-btn'), () => showSettings(false));

// Mirrors the layout for the other thumb, and remembers it.
function setHand(left) {
  document.body.classList.toggle('left-hand', left);
  $('#left-thumb-btn').setAttribute('aria-pressed', left);
  $('#right-thumb-btn').setAttribute('aria-pressed', !left);
  try { localStorage.setItem('left-hand', left ? '1' : ''); } catch { /* private browsing */ }
}
onTap($('#left-thumb-btn'), () => setHand(true));
onTap($('#right-thumb-btn'), () => setHand(false));
let leftHand = '';
try { leftHand = localStorage.getItem('left-hand'); } catch { /* private browsing */ }
setHand(!!leftHand);

for (const btn of document.querySelectorAll('[data-key]')) {
  btn.addEventListener('pointerdown', (e) => { btn.setPointerCapture(e.pointerId); press(btn); });
  btn.addEventListener('pointerup', () => { release(btn); if (!typing) goFullscreen(); });
  btn.addEventListener('pointercancel', () => release(btn));
  btn.addEventListener('lostpointercapture', () => release(btn));
}

// --- Keyboard ---------------------------------------------------------------

// Android only shows its keyboard for a text field, so there is an invisible
// one. Every change in it goes straight to the PC. It always holds some
// invisible characters, so Backspace has something to delete and is noticed.
const MARK = '\u200b';
const MARKS = 30;
const catcher = $('#key-catcher');
const viewport = window.visualViewport;
const virtualKeyboard = navigator.virtualKeyboard;
if (virtualKeyboard) virtualKeyboard.overlaysContent = true; // makes it report its size
let typed = '';
let typing = false;
let keyboardSeen = false;
let fullHeight = 0;

function clearCatcher() {
  typed = '';
  catcher.value = MARK.repeat(MARKS);
  catcher.setSelectionRange(MARKS, MARKS);
}

catcher.addEventListener('input', () => {
  const text = catcher.value.replaceAll(MARK, '');
  const { del, add } = typed || text ? textChange(typed, text) : { del: 1, add: '' };
  if (del || add) send({ t: 'text', del, add });
  typed = text;
  // After Enter the PC may have moved on (a sent message, a new page), so never
  // go back to correct what came before it. Otherwise leave the field alone:
  // changing it would interrupt a held Backspace.
  if (text.includes('\n') || (!text && catcher.value.length < 5)) clearCatcher();
});

// Finds how much of the page the keyboard covers. Phones report it in different ways.
function fitKeyboard(guess) {
  if (!typing) return;
  const covered = Math.max(virtualKeyboard?.boundingRect.height ?? 0, viewport ? innerHeight - viewport.height - viewport.offsetTop : 0);
  const open = covered > 100 || fullHeight - innerHeight > 100;
  if (keyboardSeen && !open) { closeKeyboard(); return; } // closed with Android's back button
  keyboardSeen ||= open;
  const height = open ? covered : guess ? innerHeight * 0.42 : 0;
  if (open || guess) document.body.style.setProperty('--keyboard', `${Math.round(height)}px`);
}
virtualKeyboard?.addEventListener('geometrychange', () => fitKeyboard());
viewport?.addEventListener('resize', () => fitKeyboard());

function openKeyboard() {
  if (typing || !state || state.paused || state.playing) return;
  typing = true;
  keyboardSeen = false;
  fullHeight = innerHeight;
  clearCatcher();
  catcher.focus({ preventScroll: true });
  virtualKeyboard?.show();
  document.body.classList.add('typing');
  $('#center-help').textContent = 'Slide ↔ zoom, ↓ hide keyboard';
  setTimeout(() => { if (!keyboardSeen) fitKeyboard(true); }, 700);
}

function closeKeyboard() {
  if (!typing) return;
  typing = false;
  releaseAll();
  catcher.blur();
  document.body.classList.remove('typing');
  document.body.style.removeProperty('--keyboard');
  $('#center-help').textContent = 'Slide ↔ zoom, ↑ keyboard';
}

catcher.addEventListener('blur', closeKeyboard);

// Other buttons must not take the focus, or Android would hide the keyboard.
// They can also move the PC's caret, so what was typed before is settled.
document.addEventListener('mousedown', (e) => { if (typing) e.preventDefault(); });
document.addEventListener('pointerdown', (e) => {
  if (!typing) return;
  e.preventDefault();
  clearCatcher();
});

document.addEventListener('contextmenu', (e) => e.preventDefault());

// --- Start ------------------------------------------------------------------

async function goFullscreen() {
  if (document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('portrait'); // only allowed in full screen
  } catch { /* works without it, just less comfortably */ }
}

async function keepAwake() {
  try { await navigator.wakeLock.request('screen'); } catch { /* battery saver may refuse */ }
}

function fail(text) {
  $('#start-error').textContent = text;
  $('#start-error').hidden = false;
}

$('#start-btn').addEventListener('click', async () => {
  if (!token) return fail('This link is missing its pairing code. Scan the code on your PC again.');
  if (!window.isSecureContext || !('DeviceOrientationEvent' in window)) return fail(`This browser won’t share motion data. Open the link in ${iphone ? 'Safari' : 'Chrome'}.`);
  unlockSound();
  // iPhones ask the person, and only straight after a tap. Android has nothing to ask.
  if (DeviceOrientationEvent.requestPermission) {
    const answer = await DeviceOrientationEvent.requestPermission().catch(() => 'failed');
    if (started) return; // tapped twice
    if (answer !== 'granted') return fail('The remote needs motion access to point. Close Safari completely, open this page again, tap Start and then Allow.');
  }
  started = true;
  $('#start').hidden = true;
  $('#remote').hidden = false;
  goFullscreen();
  keepAwake();
  connect();
  startMotion();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { releaseAll(); return; }
  if (started) { keepAwake(); connect(); }
});
