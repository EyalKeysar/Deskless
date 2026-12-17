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
let guest = false;        // an extra controller: its cursor only lives on the PC's console page

// Stays the same across reloads, so the PC gives this phone back its player slot.
function deviceId() {
  try {
    let id = localStorage.getItem('device-id');
    if (!id) {
      id = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
      localStorage.setItem('device-id', id);
    }
    return id;
  } catch {
    return sid; // private browsing: a new player after every reload, but it still works
  }
}
const device = deviceId();
let padInGame = false;    // this game uses the pad. In others a tight grip must not press it

// --- Connection -------------------------------------------------------------

function setStatus(text, kind = '') {
  $('#status').textContent = text;
  $('#status').className = kind;
}

// The whole remote takes on its player's color, so it matches its cursor on the PC.
function showPlayer(n, color) {
  const root = document.documentElement.style;
  if (color) root.setProperty('--player', color);
  else root.removeProperty('--player');
  $('#player').textContent = n ? `P${n}` : '';
  $('#player').hidden = !n;
}

function showPing(ms) {
  const ping = $('#ping');
  if (ms === null) { ping.hidden = true; return; }
  ping.textContent = `${Math.round(ms)} ms`;
  ping.className = ms < 40 ? 'good' : ms < 100 ? 'ok' : 'bad';
  ping.hidden = false;
}

// Extra players only point and press: everything that drives Windows is put away.
function setGuest(on) {
  if (guest === on) return;
  releaseAll(); // a held button must not carry over into the other role
  guest = on;
  if (on) closeKeyboard();
  document.body.classList.toggle('guest', on);
  $('#center-help').textContent = centerHelp();
}

function centerHelp() {
  if (guest) return 'Tap to point at the middle';
  return typing ? 'Slide ↔ zoom, ↓ hide keyboard' : 'Slide ↔ zoom, ↑ keyboard';
}

function showState(next) {
  // A tick for every whole step of zoom, so it can be felt without looking.
  if (state && Math.floor(state.zoom) !== Math.floor(next.zoom)) navigator.vibrate?.(8);
  $('#slide-zoom').textContent = next.zoom > 1 ? `${next.zoom.toFixed(1)}×` : 'Zoom';
  $('#speed').textContent = `${Math.round(1800 / next.spread)}%`;
  state = next;
  showPlayer(next.n, next.color);
  setGuest(next.main === false); // a PC that doesn't say counts this phone as the main one
  if (next.paused || next.playing) closeKeyboard();
  if (next.playing) showSettings(false);
  if (swingMode !== next.playing) releaseAll();
  swingMode = next.playing;
  padInGame = swingMode && !!next.game?.pad;
  document.body.classList.toggle('swing', swingMode);
  document.body.classList.toggle('paused', next.paused);
  $('[data-key=pause]').textContent = next.paused ? 'Resume' : 'Pause';
  $('#slow-btn').disabled = !next.ref;
  $('#slow-btn').setAttribute('aria-pressed', next.slow);
  $('#slow-state').textContent = next.slow ? 'On' : 'Off';
  showPad(next);

  if (guest) showGuestStatus(next);
  else if (!next.ref) setStatus('Connected. Set the middle of the screen to begin.');
  else if (next.paused) setStatus('Paused. The PC ignores this phone.');
  else if (next.playing) setStatus('Playing', 'good');
  else if (next.slow) setStatus('Slow pointer, until you click', 'good');
  else setStatus(next.zoom > 1 ? `Controlling your PC, zoomed ${next.zoom.toFixed(1)}×` : 'Controlling your PC', 'good');
}

function showPad(next) {
  if (next.playing) {
    $('#pad-title').textContent = next.game?.title ?? 'Swing!';
    $('#pad-help').textContent = next.game?.help ?? 'Grip the phone tight.';
  } else if (guest) {
    $('#pad-title').textContent = 'A';
    $('#pad-help').textContent = next.ref ? 'Press to click on the PC screen'
      : 'Point at the middle of the PC screen and press';
  } else {
    $('#pad-title').textContent = next.ref ? 'Click' : 'Tap here';
    $('#pad-help').textContent = next.ref ? 'Hold to drag\nSlide ↕ to scroll\nSlide ↔ for arrow keys'
      : 'while pointing at the middle of your main screen';
  }
}

function showGuestStatus(next) {
  const who = `Player ${next.n ?? ''}`.trim();
  if (next.paused) setStatus('Paused. The PC ignores this phone.');
  else if (next.playing) setStatus(`${who} · Playing`, 'good');
  else if (!next.ref) setStatus(`${who} · Point at the middle of the screen to begin.`);
  else setStatus(`${who} · your cursor is on the PC screen`, 'good');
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
    sock.send(JSON.stringify({ t: 'hello', token, sid, device }));
  };
  sock.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t === 'state') showState(msg);
    if (msg.t === 'latency') showPing(msg.ms);
    if (msg.t === 'fx') {
      if (msg.buzz) navigator.vibrate?.(msg.buzz);
      if (msg.sound) play(msg.sound);
    }
  };
  sock.onclose = (e) => {
    clearTimeout(giveUp);
    ws = null;
    closeKeyboard();
    showPing(null);
    if (e.code === 4002) {
      stopped = true;
      showPlayer(null);
      setStatus('This remote was opened in another tab. Reload this page to use it here instead.', 'bad');
    } else if (e.code === 4003) {
      stopped = true;
      showPlayer(null);
      setStatus('The PC already has 4 remotes. Reload this page once one of them leaves.', 'bad');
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
const GUEST_KEYS = ['plus', 'minus']; // the PC ignores every other button from an extra player

function press(btn) {
  if (held.has(btn)) return;
  const key = btn.dataset.key;
  if (guest && !GUEST_KEYS.includes(key)) return;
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

// In a game the pad is a plain button, and the page gets every press and release.
function pressInGame() {
  navigator.vibrate?.(12);
  padEl.classList.add('touched');
  send({ t: 'b', k: 'a', d: 1 });
  held.set(padEl, () => { padEl.classList.remove('touched'); send({ t: 'b', k: 'a', d: 0 }); });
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
  endVolume();
  for (const btn of [...held.keys()]) release(btn);
}

// The zones you slide on take one finger at a time; a second one is ignored.
const busy = () => padTouch !== null || volumeTouch !== null || centerSlide.active || rightSlide.active;

// The big pad: tap to click, hold to drag, slide up or down to scroll, sideways
// for arrow keys. Extra controllers only click with it, on the console page.
const padEl = $('#pad');
let padTouch = null;
const pad = new Pad({
  touch(on) {
    padEl.classList.toggle('down', on);
    if (!on) padEl.classList.remove('dragging');
    send({ t: 'touch', on });
  },
  press() {
    navigator.vibrate?.(padTouch === null ? 12 : 25); // a longer buzz says "now dragging"
    if (padTouch !== null) padEl.classList.add('dragging');
    send({ t: 'b', k: 'a', d: 1 });
  },
  release() { send({ t: 'b', k: 'a', d: 0 }); },
  scroll(by, on) { if (!guest) send({ t: 'scroll', by: Math.round(by * 10) / 10, on }); },
  arrow(k) {
    if (guest) return;
    navigator.vibrate?.(10);
    tapKey(k);
  },
});
padEl.addEventListener('pointerdown', (e) => {
  if (busy() || (swingMode && !padInGame)) return;
  padTouch = e.pointerId;
  padEl.setPointerCapture(e.pointerId);
  if (padInGame) { pressInGame(); return; }
  pad.down(e.clientX, e.clientY, e.timeStamp);
});
padEl.addEventListener('pointermove', (e) => { if (e.pointerId === padTouch) pad.move(e.clientX, e.clientY, e.timeStamp); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  padEl.addEventListener(type, (e) => {
    if (e.pointerId !== padTouch) return;
    padTouch = null;
    release(padEl); // only held in a game
    pad.up(e.timeStamp, type !== 'pointerup');
    if (type === 'pointerup' && !typing) goFullscreen();
  });
}

// The strip for the volume: slide up for louder, down for quieter, tap to mute.
const VOLUME_STEP = 9;   // pixels per step. Windows goes from silent to full in 50 steps
const VOLUME_SLACK = 10; // pixels a thumb may wobble and still count as a tap
const volumeEl = $('#volume');
let volumeTouch = null;  // { id, y, slid }

function endVolume() {
  if (!volumeTouch) return;
  volumeTouch = null;
  volumeEl.classList.remove('down');
  send({ t: 'touch', on: false });
}

volumeEl.addEventListener('pointerdown', (e) => {
  if (busy() || state?.paused || guest) return;
  volumeTouch = { id: e.pointerId, y: e.clientY, slid: false };
  volumeEl.setPointerCapture(e.pointerId);
  volumeEl.classList.add('down');
  send({ t: 'touch', on: true, firm: true }); // the cursor waits while the thumb slides
});
volumeEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== volumeTouch?.id) return;
  if (!volumeTouch.slid) {
    if (Math.abs(e.clientY - volumeTouch.y) < VOLUME_SLACK) return;
    Object.assign(volumeTouch, { slid: true, y: e.clientY });
    navigator.vibrate?.(8);
  }
  const steps = Math.trunc((volumeTouch.y - e.clientY) / VOLUME_STEP);
  if (!steps) return;
  volumeTouch.y -= steps * VOLUME_STEP;
  navigator.vibrate?.(5);
  for (let i = Math.abs(steps); i > 0; i--) tapKey(steps > 0 ? 'volumeup' : 'volumedown');
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  volumeEl.addEventListener(type, (e) => {
    if (e.pointerId !== volumeTouch?.id) return;
    const { slid } = volumeTouch;
    endVolume();
    if (type !== 'pointerup') return;
    if (!slid) { navigator.vibrate?.(12); tapKey('mute'); }
    if (!typing) goFullscreen();
  });
}
volumeEl.addEventListener('click', (e) => { if (e.detail === 0 && !guest) tapKey('mute'); }); // screen readers

function tapKey(k) {
  send({ t: 'b', k, d: 1 });
  send({ t: 'b', k, d: 0 });
}

// The two bottom buttons. Sliding down from either one puts the keyboard away,
// at once, because the keyboard is right below and the thumb runs into it.
const slideBasics = {
  canStart: () => !busy(),
  canSlide: () => !!state?.ref && !state.paused && !state.playing && !guest, // zoom, keyboard and windows drive the PC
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
let rightHeld = false;
const rightSlide = createSlideButton({
  ...slideBasics,
  button: $('#right-btn'),
  hints: $('#right-hints'),
  ways: () => (typing ? ['up', 'left', 'down'] : ['up', 'left']),
  onWay(way) {
    if (way === 'down') closeKeyboard();
    else tapKey(way === 'up' ? 'windows' : 'back');
  },
  // Holding it still keeps the right button down and lets go of the cursor, so
  // the phone can move it: a right-drag, or a menu opened somewhere else.
  onHold(down) {
    if (down === rightHeld || (down && guest)) return;
    rightHeld = down;
    $('#right-btn').classList.toggle('dragging', down);
    if (down) send({ t: 'touch', on: false }); // the thumb pinned the cursor; free it
    send({ t: 'b', k: 'b', d: down ? 1 : 0 });
  },
  onTap() {
    if (guest) return;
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
  if (typing || guest || !state || state.paused || state.playing) return;
  typing = true;
  keyboardSeen = false;
  fullHeight = innerHeight;
  clearCatcher();
  catcher.focus({ preventScroll: true });
  virtualKeyboard?.show();
  document.body.classList.add('typing');
  $('#center-help').textContent = centerHelp();
  setTimeout(() => { if (!keyboardSeen) fitKeyboard(true); }, 700);
}

function closeKeyboard() {
  if (!typing) return;
  typing = false;
  releaseAll();
  catcher.blur();
  document.body.classList.remove('typing');
  document.body.style.removeProperty('--keyboard');
  $('#center-help').textContent = centerHelp();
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
