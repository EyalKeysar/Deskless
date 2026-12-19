// One Wheel: ride a unicycle around a sunny town plaza. Hold the phone flat like
// City Wings: tip it forward to lean and go (more lean, more speed), back to slow
// down, to the side to turn, and tap the pad to hop. This is the page around the
// ride: the menu, the words and meters on the screen, the sounds and the settings.
import * as THREE from 'three';
import { Hand, Settle } from '../city-wings/flight.js';
import { COURSE } from './course.js';
import { DIFFICULTY, Ride, SWOOP_AFTER } from './ride.js';
import { Hum } from './sound.js';
import { createView } from './view.js';
import { createBalanceHud } from './hud.js';

const TAP_MS = 220;      // a press shorter than this is a hop
const COUNT = 3;         // seconds before the slalom begins
const BEST = 'unicycle.best';
// 83.4 seconds as 1:23.4
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}.${Math.floor((sec % 1) * 10)}`;

const ICON = `<svg viewBox="0 0 160 100" aria-hidden="true">
  <rect width="160" height="100" fill="#8fcdea"/>
  <g fill="#fff"><ellipse cx="30" cy="22" rx="18" ry="6"/><ellipse cx="42" cy="17" rx="11" ry="6"/><ellipse cx="134" cy="30" rx="16" ry="5.5"/></g>
  <path d="M0 64q10-7 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0v10H0z" fill="#4f9350"/>
  <path d="M0 72h160v28H0z" fill="#7cbf5a"/>
  <path d="M30 100l20-28h60l20 28z" fill="#e9dcc3"/>
  <path d="M128 30l3 7 7.5.6-5.7 4.9 1.8 7.3-6.6-4-6.6 4 1.8-7.3-5.7-4.9 7.5-.6z" fill="#ffc21f" stroke="#c77800" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M34 60h18M28 68h20M38 76h16" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>
  <ellipse cx="82" cy="95" rx="16" ry="3" fill="#10202a" opacity=".2"/>
  <g transform="rotate(10 82 80)">
    <circle cx="82" cy="80" r="13" fill="none" stroke="#2b2f36" stroke-width="4.5"/>
    <path d="M82 68v24M70 80h24M73.5 71.5l17 17M90.5 71.5l-17 17" stroke="#c9d0d6" stroke-width="1.2"/>
    <path d="M82 80V57" stroke="#e2483c" stroke-width="4" stroke-linecap="round"/>
    <rect x="75" y="53" width="15" height="5" rx="2.5" fill="#24414f"/>
    <path d="M82 54l6 12-5 13M82 54l-4 13 9 7" fill="none" stroke="#24414f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M82 54l3-24" stroke="#2f8fb3" stroke-width="11" stroke-linecap="round"/>
    <path d="M84 35l-14 6-6-6M84 35l14 4 6-7" fill="none" stroke="#2f8fb3" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="64" cy="35" r="3" fill="#fff"/><circle cx="104" cy="32" r="3" fill="#fff"/>
    <circle cx="86" cy="20" r="7" fill="#f1c09a"/>
    <path d="M78.5 19a7.5 7.5 0 0 1 15 0z" fill="#f7bd2f"/>
  </g></svg>`;

// The phone, flat in front of you: tip it forward to lean forward, tilt it to lean aside.
const HOLD = `<svg viewBox="0 0 220 150" aria-hidden="true">
  <ellipse cx="110" cy="130" rx="70" ry="9" fill="#24414f" opacity=".12"/>
  <path d="M88 34h44l14 88H74z" fill="#24414f"/><path d="M92 40h36l10 70H82z" fill="#2f8fb3"/>
  <path d="M100 84h20" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/>
  <path d="M110 56v24" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".6"/><path d="m103 62 7-9 7 9" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>
  <path d="M110 6l-13 19h26z" fill="#e2483c"/>
  <path d="M32 62q-14 14-8 32M188 62q14 14 8 32" fill="none" stroke="#0a8fb8" stroke-width="5" stroke-linecap="round"/>
  <path d="m16 84 9 13 10-12M204 84l-9 13-10-12" fill="none" stroke="#0a8fb8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const choice = (name, title, options) => `<fieldset><legend>${title}</legend><div class="choice">${options.map(([value, text]) => `<button type="button" data-set="${name}" data-value="${value}">${text}</button>`).join('')}</div></fieldset>`;

const PAGE = `
  <div class="panel">
    <h2>One Wheel</h2>
    <p>Ride a unicycle around a sunny town plaza. Hold your phone flat, like City Wings, and keep your balance:
      the faster you go, the more you lean into it. Fall off? One quick swoop of the phone, upward, and you hop right back on.</p>
    <div>
      ${choice('mode', 'Play', [['free', 'Free ride'], ['slalom', 'Slalom']])}
      ${choice('help', 'Help with balance', [['easy', 'Easy'], ['normal', 'Normal'], ['wild', 'Wild']])}
      ${choice('lean', 'To lean forward, tip the top of the phone', [['down', 'Down'], ['up', 'Up']])}
      ${choice('sound', 'Wheel sound', [['on', 'On'], ['off', 'Off']])}
      <div class="bar go"><button type="button" class="primary" data-ride>Ride</button><button type="button" data-go="home">Home</button></div>
    </div>
    <div class="how">
      <h3>How to ride</h3>
      <ul>
        <li><b>Lean forward to go</b>: tip the phone forward, and the wheel rolls to keep up. More lean, more speed.</li>
        <li><b>Lean back to slow down</b>, hold it level to stop, and lean back more to ride backward.</li>
        <li><b>Don’t overdo it</b>: lean too far, too suddenly, or past top speed, and you go over the front.</li>
        <li><b>Tilt to the side</b> to turn. Lean into the turn, like on a bike.</li>
        <li><b>Flick your wrist</b> to the side for a jump turn.</li>
        <li><b>Tap the pad</b> to hop over curbs and cones, and up to the high stars.</li>
        <li><b>Swoop the phone up</b> after a fall, in one quick scoop, to hop back on and ride on.</li>
      </ul>
      <p class="aim" data-for="free">Collect all ${COURSE.stars.length} stars around the plaza.</p>
      <p class="aim" data-for="slalom">Ride through all ${COURSE.slalom.length} gates in order, as fast as you can. <span data-best></span></p>
    </div>
  </div>
  <div class="hold" hidden>${HOLD}<div><h2>Hold it like this</h2><p>Flat, screen up, with the top edge toward the screen. Rest your arm, and keep still for a moment. Held level, you stand still; tip it forward to go.</p><div class="meter"><i></i></div></div></div>
  <div class="result" hidden><h2></h2><p></p><div class="bar go"><button type="button" class="primary" data-again>Again</button><button type="button" data-menu>Menu</button></div></div>
  <div class="riding" hidden>
    <div class="count"><span data-what></span><b data-score></b><small data-best-now></small></div>
    <p class="news" role="status"><span></span></p>
    <p class="big" role="status"></p>
    <p class="tip" hidden></p>
    <div class="mark" hidden><span></span></div>
    <div class="arrow" hidden></div>
    <div class="down" hidden><h2>Swoop up to hop back on!</h2><svg viewBox="0 0 120 80" aria-hidden="true"><g class="lift"><path d="M60 6l-15 17h9v13h12V23h9z" fill="#f7bd2f" stroke="#c77800" stroke-width="2" stroke-linejoin="round"/><g class="phone"><path d="M42 44h36l7 30H35z" fill="#24414f"/><path d="M45 47h30l5 24H40z" fill="#2f8fb3"/></g></g></svg></div>
  </div>`;

// What is remembered for next time. Without storage it still works until the page closes.
const KEY = 'unicycle';
function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* no storage, or nonsense in it */ }
  const one = (value, options) => (options.includes(value) ? value : options[0]);
  let best = null;
  try { best = Number(localStorage.getItem(BEST)) || null; } catch { /* fine */ }
  return {
    mode: one(saved.mode, ['free', 'slalom']),
    help: one(saved.help, ['normal', 'easy', 'wild']),
    lean: one(saved.lean, ['down', 'up']),
    sound: one(saved.sound, ['on', 'off']),
    best, // seconds, the slalom
  };
}
function save({ mode, help, lean, sound, best }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ mode, help, lean, sound }));
    if (best) localStorage.setItem(BEST, String(best));
  } catch { /* fine */ }
}

export function createUnicycle({ renderer, aim, ready, fx, play, update }) {
  const el = document.createElement('section');
  el.className = 'uni';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settings = load();
  const hand = new Hand();
  const hum = new Hum();
  const gauge = createBalanceHud();
  $('.riding').insertBefore(gauge.el, $('.down'));

  // The plaza takes a moment to build, so that waits until the game is opened.
  let view = null, ride = null;
  let state = 'menu';    // -> hold -> (count ->) ride -> (over ->) menu
  let settle = null;
  let begun = false;     // whether this ride already began before holding still
  let countdown = 0, falls = 0, starsAt = null;
  let padAt = null;
  let buzzIn = 0, heard = 0, idle = 0, downShown = false, ups = 0;

  // --- Menu and settings ---

  function showSettings() {
    for (const btn of el.querySelectorAll('[data-set]')) btn.setAttribute('aria-pressed', settings[btn.dataset.set] === btn.dataset.value);
    for (const box of el.querySelectorAll('.panel [data-for]')) box.hidden = !box.dataset.for.split(' ').includes(settings.mode);
    $('[data-best]').textContent = settings.best ? `Your best: ${clock(settings.best)}.` : '';
    $('[data-ride]').textContent = settings.mode === 'slalom' ? 'Start' : 'Ride';
  }
  for (const btn of el.querySelectorAll('[data-set]')) {
    btn.addEventListener('click', () => {
      settings[btn.dataset.set] = btn.dataset.value;
      save(settings);
      showSettings();
      if (btn.dataset.set === 'mode') resetRide();
    });
  }
  showSettings();
  $('[data-ride]').addEventListener('click', () => start());
  $('[data-again]').addEventListener('click', () => start());
  $('[data-menu]').addEventListener('click', () => toMenu());

  // A fresh rider at the start of the chosen mode, standing still.
  function resetRide() {
    if (!view) return;
    ride = new Ride(COURSE, settings.help);
    ride.reset(COURSE.start[settings.mode] ?? COURSE.start.free);
    view.setMode(settings.mode);
    view.stars.reset();
    view.gates.setNext(0);
    view.jump();
  }

  function start() {
    if (!view) return;
    resetRide();
    begun = false;
    falls = 0;
    ups = 0;
    starsAt = null;
    padAt = null;
    downShown = false;
    if (settings.sound === 'on') hum.start();
    quiet();
    holdStill();
    showScore();
    update();
  }

  const show = () => {
    $('.panel').hidden = state !== 'menu';
    $('.hold').hidden = state !== 'hold';
    $('.result').hidden = state !== 'over';
    $('.riding').hidden = state === 'menu' || state === 'over';
    gauge.show(state === 'ride' || state === 'count');
  };
  function toMenu() {
    if (state !== 'menu') hum.stop();
    state = 'menu';
    quiet();
    resetRide();
    showSettings();
    show();
    update();
  }
  // Before riding, and after every break: wait until the phone is in a steady hand.
  function holdStill() {
    state = 'hold';
    settle = new Settle();
    $('.down').hidden = true;
    show();
  }

  // --- Words and sounds ---

  const timers = {};
  function say(where, text, ms) {
    const box = $(where);
    (box.querySelector('span') ?? box).textContent = text;
    box.classList.add('on');
    clearTimeout(timers[where]);
    timers[where] = setTimeout(() => box.classList.remove('on'), ms);
  }
  function tip(text, ms = 9000) {
    $('.tip').textContent = text;
    $('.tip').hidden = false;
    clearTimeout(timers.tip);
    timers.tip = setTimeout(() => { $('.tip').hidden = true; }, ms);
  }
  // Nothing from the last ride is left on the screen.
  function quiet() {
    for (const timer of Object.values(timers)) clearTimeout(timer);
    $('.tip').hidden = true;
    $('.down').hidden = true;
    for (const box of el.querySelectorAll('.news, .big')) box.classList.remove('on');
  }

  function showScore() {
    if (!ride) return;
    if (settings.mode === 'slalom') {
      $('[data-what]').textContent = `Gate ${Math.min(ride.nextGate + 1, COURSE.slalom.length)} of ${COURSE.slalom.length}`;
      $('[data-score]').textContent = clock(ride.time);
      $('[data-best-now]').textContent = settings.best ? `Best ${clock(settings.best)}` : '';
    } else {
      $('[data-what]').textContent = 'Stars';
      $('[data-score]').textContent = `${ride.stars.size} of ${COURSE.stars.length}`;
      $('[data-best-now]').textContent = falls ? `${falls} ${falls === 1 ? 'fall' : 'falls'}` : '';
    }
  }

  // The end of a slalom, or every star found.
  function showResult(title, text) {
    state = 'over';
    hum.stop();
    $('.result h2').textContent = title;
    $('.result p').textContent = text;
    quiet();
    show();
    update();
  }

  function finish(time) {
    const record = !settings.best || time < settings.best;
    if (record) { settings.best = time; save(settings); }
    play('uni-all');
    fx([30, 60, 30, 60, 120]);
    view.confetti(ride.x, 1.6, ride.z);
    const fell = falls ? ` You fell ${falls === 1 ? 'once' : `${falls} times`}.` : ' Without a single fall!';
    setTimeout(() => {
      if (state !== 'ride') return;
      showResult(record ? 'A new best time!' : 'Through every gate', `${clock(time)} for ${COURSE.slalom.length} gates.${fell}${record ? '' : ` Your best is ${clock(settings.best)}.`}`);
    }, 1400);
    big(`${clock(time)}`, 1400);
  }

  function big(text, ms = 1200) { say('.big', text, ms); }

  function onEvent(e) {
    const slalom = settings.mode === 'slalom';
    if (e.type === 'hop') { play('uni-boing'); fx(15); }
    if (e.type === 'jumpTurn') { play('uni-whoosh'); fx([20, 30, 20], 'uni-whoosh'); say('.news', 'Jump turn!', 900); }
    if (e.type === 'land') { play('uni-land'); if (e.hard) { fx(35); view.land(1.2); } }
    if (e.type === 'bump') {
      view.bump(e);
      play('uni-bump');
      fx(e.hard ? [40, 40, 60] : 20);
      if (e.hard) say('.news', 'Whoa!', 900);
    }
    if (e.type === 'star' && !slalom) {
      const s = COURSE.stars[e.index];
      view.stars.take(e.index);
      if (s) view.sparkle(s.x, s.y, s.z);
      play('uni-star');
      fx(22, 'uni-star');
      showScore();
      if (e.count === e.total) {
        starsAt = ride.time;
        play('uni-all');
        fx([30, 60, 30, 60, 120]);
        view.confetti(ride.x, 1.6, ride.z);
        big('Every star!', 2400);
        setTimeout(() => {
          if (state !== 'ride') return;
          const fell = falls ? ` and ${falls} ${falls === 1 ? 'fall' : 'falls'}` : ', without a single fall';
          showResult('You found every star!', `All ${COURSE.stars.length} stars in ${clock(starsAt)}${fell}.`);
        }, 2600);
      } else if (e.total - e.count <= 3) say('.news', `${e.total - e.count} to go!`, 1300);
    }
    if (e.type === 'gate' && slalom) {
      view.gates.setNext(e.index + 1);
      play('uni-gate');
      fx(20, 'uni-gate');
      showScore();
    }
    if (e.type === 'finish' && slalom) finish(e.time ?? ride.time);
    if (e.type === 'fall') {
      falls++;
      play('uni-thud');
      fx([90, 50, 220], 'uni-thud');
      say('.news', { forward: 'Over the front!', back: 'Whoops, backwards!', left: 'Tipped left!', right: 'Tipped right!' }[e.dir] ?? 'Oof!', 1400);
      showScore();
    }
    if (e.type === 'up') {
      ups++;
      play('uni-up');
      fx(40, 'uni-up');
      $('.down').hidden = true;
      downShown = false;
      if (ups === 1) tip('Back on! You keep rolling for a moment: lean forward to ride on, or hold level to stop.', 4500);
    }
  }

  // --- The meters on the screen ---

  // Puts `node` where a point in the world is on the screen. With `edge`, it is an
  // arrow at the edge instead, toward a point that is off the screen.
  const at = new THREE.Vector3();
  function place(node, x, y, z, edge = false) {
    const cam = view.camera, area = view.area();
    at.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    const behind = at.z > 0;
    at.set(x, y, z).project(cam);
    const px = (at.x + 1) / 2, py = (1 - at.y) / 2;
    const inside = !behind && px > 0.03 && px < 0.97 && py > 0.05 && py < 0.95;
    if (!edge) {
      node.hidden = !inside;
      if (inside) node.style.transform = `translate(${area.x + px * area.w}px, ${py * area.h}px)`;
      return inside;
    }
    node.hidden = inside;
    if (inside) return true;
    let dx = (px - 0.5) * (behind ? -1 : 1), dy = (py - 0.5) * (behind ? -1 : 1);
    if (behind && Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) dy = 0.5; // right behind: point down
    const ax = dx * area.w, ay = dy * area.h;
    const k = Math.min((area.w * 0.44) / Math.max(Math.abs(ax), 1e-6), (area.h * 0.42) / Math.max(Math.abs(ay), 1e-6));
    node.style.transform = `translate(${area.x + area.w / 2 + ax * k}px, ${area.h / 2 + ay * k}px) rotate(${Math.atan2(ay, ax)}rad)`;
    return false;
  }

  function drawHud() {
    // Down: one swoop up hops back on. The arrow glows as the phone's motion gets close to one.
    const down = ride.fallen && ride.fallTime >= SWOOP_AFTER;
    if (down !== downShown) { downShown = down; $('.down').hidden = !down; }
    if (down) $('.down').style.setProperty('--go', (ride.getUp ?? 0).toFixed(2));

    // The next gate.
    const gate = settings.mode === 'slalom' ? COURSE.slalom[ride.nextGate] : null;
    if (gate) {
      const seen = place($('.mark'), gate.x, 3, gate.z);
      $('.mark span').textContent = `${Math.round(Math.hypot(gate.x - ride.x, gate.z - ride.z))} m`;
      if (seen) $('.arrow').hidden = true; else place($('.arrow'), gate.x, 1, gate.z, true);
    } else $('.mark').hidden = $('.arrow').hidden = true;
    if (settings.mode === 'slalom' && state === 'ride') $('[data-score]').textContent = clock(ride.time);
  }

  // The phone buzzes in quickening pulses as a fall comes closer.
  function buzzDanger(dt) {
    const d = ride.fallen ? 0 : ride.danger;
    buzzIn -= dt;
    if (d < 0.2 || buzzIn > 0) { if (d < 0.2) buzzIn = 0; return; }
    fx(Math.round(12 + d * 22));
    buzzIn = 0.7 - d * 0.52;
  }

  // --- Breaks ---

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || state === 'menu' || state === 'over') return;
    hum.stop();
    if (state === 'ride' || state === 'count') holdStill();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'menu') toMenu(); });

  // Standing on the menu: the rider sways a little, waiting.
  const pose = { x: 0, y: 0, z: 0, heading: 0, speed: 0, wheelAngle: 0, lean: 0, side: 0, error: 0, sideError: 0, danger: 0, fallen: false, loose: null };
  function idlePose(dt) {
    idle += dt;
    Object.assign(pose, { x: ride.x, z: ride.z, heading: ride.heading, lean: Math.sin(idle * 0.9) * 3, side: Math.sin(idle * 0.6) * 4, sideError: Math.sin(idle * 0.6) * 4, wheelAngle: Math.sin(idle * 0.9) * 0.15 });
    return pose;
  }

  const lean = () => (settings.lean === 'down' ? -hand.climb : hand.climb);
  let opened = false, waited = 0, awake = false;
  return {
    id: 'unicycle',
    name: 'One Wheel',
    icon: ICON,
    css: '/unicycle/unicycle.css',
    el,
    phone: { title: 'Ride', help: 'Lean forward to go\nTap to hop', pad: true },
    playing: () => state !== 'menu' && state !== 'over',
    enter() { opened = true; waited = 0; toMenu(); },
    leave() {
      opened = false;
      toMenu();
      view?.free();
    },
    resize(w, h) { if (opened) view?.resize(w, h); },
    motion(ms) {
      heard = performance.now();
      if (!hand.start) return;
      hand.update(aim.q, ms);
      if (state !== 'ride' || !ride) return;
      ride.hand(lean(), hand.bank, ms);
      ride.swoop(aim.q, ms);
    },
    pad(down) {
      const now = performance.now();
      if (down) padAt = now;
      else {
        if (state === 'ride' && padAt !== null && now - padAt < TAP_MS) ride?.tap();
        padAt = null;
      }
    },
    frame(dt, now) {
      if (!view) { // first show the menu, then build the plaza
        if (waited++ < 2) return;
        view = createView(renderer, COURSE, { reduced });
        view.resize(innerWidth, innerHeight);
        toMenu();
      }

      const fine = ready();
      if (!fine && (state === 'ride' || state === 'count')) holdStill();
      if (fine !== awake) { awake = fine; if (state !== 'menu' && state !== 'over') { if (!fine) hum.stop(); else if (settings.sound === 'on') hum.start(); } }

      let steps = 0;
      if (state === 'hold' && fine && aim.q) {
        const part = Math.min(settle.update(aim.q, dt), 1);
        $('.hold .meter i').style.transform = `scaleX(${part})`;
        if (part >= 1) {
          hand.level(aim.q);
          ride.hand(0, 0, 0);
          if (!begun && settings.mode === 'slalom') { state = 'count'; countdown = COUNT; big(String(COUNT), 800); play('wings-count'); }
          else state = 'ride';
          if (!begun) {
            tip(settings.mode === 'slalom'
              ? 'Through the orange gate next. Tip the phone forward to go, and back to slow down.'
              : 'Tip the phone forward to go: the more you lean, the faster you ride. Lean back to slow down. Ease into it!');
          }
          begun = true;
          show();
          fx(40, 'wings-ready');
          play('wings-ready');
          if (settings.sound === 'on') hum.start();
          update();
        }
      }
      if (state === 'count') {
        const before = Math.ceil(countdown);
        countdown -= dt;
        const left = Math.ceil(countdown);
        if (left !== before && left > 0) { play('wings-count'); big(String(left), 800); }
        if (countdown <= 0) { state = 'ride'; play('wings-go'); fx(40); big('Go!', 900); }
      }
      if (state === 'ride') {
        steps = dt;
        ride.step(dt);
        ride.takeEvents().forEach(onEvent);
        buzzDanger(dt);
      }
      if (state === 'ride' || state === 'count' || state === 'hold') { drawHud(); gauge.update(ride, dt); }

      const menu = state === 'menu';
      view.update(menu ? idlePose(dt) : ride, menu || state === 'over' ? dt : steps, { menu: menu || state === 'over' });
      hum.update(ride.speed, ride.danger, ride.air, ride.fallen || state !== 'ride');
      view.render();
    },
  };
}
