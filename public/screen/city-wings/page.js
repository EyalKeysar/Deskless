// City Wings: fly a small toy plane around a city, just for fun. This is the page
// around the game: the menu, the words on the screen, the sounds and the settings.
import { EDGE, buildCity, ramp } from './city.js';
import { Engine } from './engine.js';
import { FINDS, Flight, Hand, Settle } from './flight.js';
import { SIZE as GROUND } from './ground.js';
import { createView } from './view.js';
import { TIMES } from './world.js';

const PHASE = 80;           // seconds from day to sunset, when the time of day changes by itself
const SLOW = 1 / 47;        // seconds for one picture. Slower than this, and the picture gets less sharp
const LEVEL = { bank: 0, climb: 0 };

const ICON = `<svg viewBox="0 0 160 100" aria-hidden="true">
  <rect width="160" height="100" fill="#8fcdea"/>
  <g fill="#fff"><ellipse cx="34" cy="24" rx="20" ry="7"/><ellipse cx="46" cy="19" rx="12" ry="7"/><ellipse cx="132" cy="36" rx="17" ry="6"/></g>
  <g fill="#6f9fc0"><path d="M0 62h18v38H0zM22 48h16v52H22zM42 66h20v34H42zM118 56h18v44h-18zM140 44h20v56h-20z"/></g>
  <path d="M0 84q40-9 80 0t80 0v16H0z" fill="#3f9fb8"/>
  <g transform="rotate(-14 84 50)">
    <rect x="44" y="38" width="80" height="8" rx="4" fill="#fdf4e3"/><rect x="48" y="57" width="72" height="8" rx="4" fill="#e2483c"/>
    <path d="M58 45v13M110 45v13" stroke="#2b3f4a" stroke-width="2.5"/>
    <circle cx="84" cy="53" r="13" fill="#e2483c"/><circle cx="84" cy="53" r="5" fill="#f7bd2f"/><circle cx="84" cy="34" r="6" fill="#f7bd2f"/>
    <path d="M84 33v40" stroke="#2b3f4a" stroke-width="3" opacity=".45"/>
  </g></svg>`;

// The phone, flat in front of you, with the wings it stands for.
const HOLD = `<svg viewBox="0 0 220 150" aria-hidden="true">
  <path d="M18 92 92 74v22l-72 14zM202 92l-74-18v22l72 14z" fill="#e2483c" opacity=".35"/>
  <path d="M88 34h44l14 88H74z" fill="#24414f"/><path d="M92 40h36l10 70H82z" fill="#2f8fb3"/>
  <path d="M110 6l-13 19h26z" fill="#e2483c"/>
  <path d="M32 62q-14 14-8 32M188 62q14 14 8 32" fill="none" stroke="#0a8fb8" stroke-width="5" stroke-linecap="round"/>
  <path d="m16 84 9 13 10-12M204 84l-9 13-10-12" fill="none" stroke="#0a8fb8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const choice = (name, title, options) => `<fieldset><legend>${title}</legend><div class="choice">${options.map(([value, text]) => `<button type="button" data-set="${name}" data-value="${value}">${text}</button>`).join('')}</div></fieldset>`;

const PAGE = `
  <div class="panel">
    <h2>City Wings</h2>
    <p>Hold your phone like a small toy plane and fly wherever you like. Tilt it to the side to turn, and tip it to climb or dive.
      You can’t crash: the buildings are bouncy. Rest your arm on the desk or your lap.</p>
    <div>
      ${choice('time', 'Time of day', [['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night'], ['changing', 'Slowly changing']])}
      ${choice('climb', 'To climb, tip the top of the phone', [['up', 'Up'], ['down', 'Down']])}
      ${choice('engine', 'Engine sound', [['on', 'On'], ['off', 'Off']])}
      <div class="bar go"><button type="button" class="primary" data-fly>Fly</button><button type="button" data-go="home">Home</button></div>
    </div>
    <div><h3 data-found></h3><ul class="finds">${FINDS.map((f) => `<li data-find="${f.id}">${f.name}</li>`).join('')}</ul></div>
  </div>
  <div class="hold" hidden>${HOLD}<div><h2>Hold it like this</h2><p>Like a small toy plane, with its nose to the screen. Rest your arm, and keep still for a moment.</p><div class="meter"><i></i></div></div></div>
  <div class="flying" hidden>
    <div class="count"><span>Rings <b data-rings></b></span><span>Found <b data-finds></b></span></div>
    <p class="where" role="status"></p>
    <p class="news" role="status"><span></span></p>
    <p class="tip" hidden></p>
    <div class="map" aria-hidden="true"><canvas width="420" height="420"></canvas><svg viewBox="0 0 24 24"><path d="M12 1l8 21-8-5-8 5z" fill="#e2483c" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg></div>
  </div>`;

// What is remembered for next time. Without storage it still works until the page closes.
const KEY = 'city-wings';
function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* no storage, or nonsense in it */ }
  const one = (value, options) => (options.includes(value) ? value : options[0]);
  return {
    time: one(saved.time, ['day', 'sunset', 'night', 'changing']),
    climb: one(saved.climb, ['up', 'down']),
    engine: one(saved.engine, ['on', 'off']),
    found: Array.isArray(saved.found) ? saved.found : [],
  };
}
function save(settings) { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* fine */ } }

export function createCityWings({ renderer, aim, ready, fx, play, update }) {
  const el = document.createElement('section');
  el.className = 'wings';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settings = load();
  const hand = new Hand();
  const engine = new Engine();

  // The city takes a moment to build, so that waits until the game is opened.
  let view = null, flight = null, city = null;
  let state = 'menu';   // -> hold -> fly -> menu
  let settle = null;    // while the phone has to be held still
  let begun = false;    // whether this flight was already in the air before holding still
  let boosting = false, heard = 0, shown = 0;
  let sky = TIMES[settings.time] ?? 0;
  let ratio = 1, sharp = 1, pace = { time: 0, pictures: 0, last: 0 };

  // --- Menu and settings ---

  function showSettings() {
    for (const btn of el.querySelectorAll('[data-set]')) btn.setAttribute('aria-pressed', settings[btn.dataset.set] === btn.dataset.value);
    const found = new Set(settings.found);
    for (const li of el.querySelectorAll('[data-find]')) li.classList.toggle('found', found.has(li.dataset.find));
    $('[data-found]').textContent = found.size === FINDS.length ? 'You found everything!' : `Things to find: ${found.size} of ${FINDS.length}`;
    hand.flipped = settings.climb === 'down';
  }
  for (const btn of el.querySelectorAll('[data-set]')) {
    btn.addEventListener('click', () => { settings[btn.dataset.set] = btn.dataset.value; save(settings); showSettings(); });
  }
  showSettings();
  $('[data-fly]').addEventListener('click', () => {
    if (!view) return;
    flight.begin();
    flight.found = new Set(settings.found); // what the plane behind the menu came across doesn't count
    view.jump();
    begun = false;
    boosting = false;
    if (settings.engine === 'on') engine.start();
    holdStill();
    showCounts();
    drawMap();
    update();
  });

  const show = () => {
    $('.panel').hidden = state !== 'menu';
    $('.hold').hidden = state !== 'hold';
    $('.flying').hidden = state === 'menu';
  };
  function toMenu() {
    if (state === 'fly' || state === 'hold') engine.stop();
    state = 'menu';
    quiet();
    flight?.begin({ x: 100, y: 235, z: 420, heading: -0.6 });
    view?.jump();
    showSettings();
    show();
    update();
  }
  // Before flying, and after every break: wait until the phone is in a steady hand.
  function holdStill() {
    state = 'hold';
    settle = new Settle();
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
  // Nothing from the last flight is left on the screen.
  function quiet() {
    for (const timer of Object.values(timers)) clearTimeout(timer);
    $('.tip').hidden = true;
    for (const box of el.querySelectorAll('.where, .news')) box.classList.remove('on');
  }
  function showCounts() {
    $('[data-rings]').textContent = `${flight.rings.size} of ${city.rings.length}`;
    $('[data-finds]').textContent = `${flight.found.size} of ${FINDS.length}`;
  }

  function onEvent(event) {
    if (event.type === 'bump') {
      view.bump(event);
      fx([25, 45, 20], 'wings-boing');
      play('wings-boing');
      say('.news', 'Boing!', 700);
    }
    if (event.type === 'ring') {
      view.sparkle(flight);
      fx(22, 'wings-ring');
      play('wings-ring');
      showCounts();
      drawMap();
      if (event.count === city.rings.length) say('.news', 'You flew through every ring!', 4000);
    }
    if (event.type === 'find') {
      settings.found = [...flight.found];
      save(settings);
      showCounts();
      fx([30, 60, 30], 'wings-find');
      play('wings-find');
      say('.news', `✓ ${event.name}`, 3200);
    }
    if (event.type === 'under') { play('wings-whoosh'); say('.where', event.name, 1800); }
    if (event.type === 'roll') { play('wings-whoosh'); fx(30, 'wings-whoosh'); }
    if (event.type === 'place') say('.where', event.name, 2400);
    if (event.type === 'wind') tip('The wind turns you back to the city.', 3500);
  }

  // --- The small map ---

  const MAP = GROUND;
  function drawMap() {
    const canvas = $('.map canvas');
    const pen = canvas.getContext('2d');
    const size = canvas.width;
    pen.fillStyle = '#4bb0b8';
    pen.fillRect(0, 0, size, size);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(view.picture, 0, 0, size, size);
    city.rings.forEach((ring, i) => {
      if (flight.rings.has(i)) return;
      pen.beginPath();
      pen.arc((ring.x / MAP + 0.5) * size, (ring.z / MAP + 0.5) * size, 6.5, 0, Math.PI * 2);
      Object.assign(pen, { strokeStyle: '#7a4d00', lineWidth: 6 });
      pen.stroke();
      Object.assign(pen, { strokeStyle: '#ffc21f', lineWidth: 4 });
      pen.stroke();
    });
  }
  function moveMap() {
    let x = flight.x / MAP, z = flight.z / MAP;
    const out = Math.hypot(x, z) / 0.46; // stay on the round map
    if (out > 1) { x /= out; z /= out; }
    const wide = $('.map').clientWidth;
    $('.map svg').style.transform = `translate(${(x + 0.5) * wide}px, ${(z + 0.5) * wide}px) rotate(${(flight.heading * 180) / Math.PI}deg)`;
  }

  // --- Time of day ---

  function moveSky(dt) {
    if (settings.time === 'changing') {
      const t = (flight.time / PHASE) % 4;
      const goal = Math.floor(t) + ramp(0.3, 1, t % 1);
      const ahead = (goal - sky + 4) % 4;
      sky += ahead > 2 ? 0 : Math.min(ahead, dt * 1.4);
    } else {
      const ahead = (TIMES[settings.time] - sky + 4) % 4;
      if (ahead < 0.0001) return;
      sky += reduced ? ahead : Math.min(ahead, dt * 1.4);
    }
    sky %= 4;
    if (Math.abs(sky - shown) > 0.002 || shown === null) { view.setTime(sky); shown = sky; }
  }

  // --- Sharpness: fewer dots on a slow computer, so flying stays smooth ---

  function keepPace(now) {
    const took = (now - pace.last) / 1000;
    pace.last = now;
    if (took > 0.25) { pace.time = pace.pictures = 0; return; } // a hidden page, or a hiccup
    pace.time += took;
    if (++pace.pictures < 60) return;
    if (pace.time / pace.pictures > SLOW && sharp > 0.55) { sharp *= 0.82; setSharp(); }
    pace.time = pace.pictures = 0;
  }
  function setSharp() {
    renderer.setPixelRatio(ratio * sharp);
    renderer.setSize(innerWidth, innerHeight, false);
    view?.resize(innerWidth, innerHeight);
  }

  // --- Breaks ---

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || state === 'menu') return;
    engine.stop();
    if (state === 'fly') holdStill();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'menu') toMenu(); });

  let opened = false, waited = 0, awake = false;
  return {
    id: 'wings',
    name: 'City Wings',
    icon: ICON,
    css: '/city-wings/city-wings.css',
    el,
    phone: { title: 'Boost', help: 'Hold to fly faster.\nTilt to turn, tip to climb.', pad: true },
    playing: () => state !== 'menu',
    enter() {
      opened = true;
      waited = 0;
      ratio = renderer.getPixelRatio();
      setSharp();
      toMenu();
    },
    leave() {
      opened = false;
      toMenu();
      view?.free();
      renderer.setPixelRatio(ratio);
      renderer.setSize(innerWidth, innerHeight, false);
    },
    resize() {
      if (!opened) return;
      ratio = renderer.getPixelRatio(); // the page just set it again
      setSharp();
    },
    motion(ms) {
      heard = performance.now();
      if (state !== 'fly') return;
      hand.update(aim.q, ms);
      const flick = hand.takeFlick();
      if (flick) flight.barrelRoll(flick);
    },
    pad(down) { boosting = down; },
    frame(dt, now) {
      if (!view) { // first show the menu, then build the city
        if (waited++ < 2) return;
        city = buildCity();
        flight = new Flight(city, settings.found);
        view = createView(renderer, city, { reduced });
        view.resize(innerWidth, innerHeight);
        shown = null;
        view.setTime(sky);
        toMenu();
        pace.last = now;
      }
      keepPace(now);

      const fine = ready();
      if (!fine && state === 'fly') holdStill();
      if (fine !== awake) { awake = fine; if (state !== 'menu') { if (!fine) engine.stop(); else if (settings.engine === 'on') engine.start(); } }

      let steps = dt;
      let steering = LEVEL;
      if (state === 'menu') steering = { bank: 13, climb: 0 };
      if (state === 'hold') {
        if (begun || !fine) steps = 0; // in the air already: the world waits too
        if (fine && aim.q) {
          const part = settle.update(aim.q, dt);
          $('.hold .meter i').style.transform = `scaleX(${part})`;
          if (part >= 1) {
            hand.level(aim.q);
            state = 'fly';
            if (!begun) tip('Hold the big pad on your phone to fly faster. Flick your wrist to the side for a barrel roll.');
            begun = true;
            show();
            fx(40, 'wings-ready');
            play('wings-ready');
            if (settings.engine === 'on') engine.start();
          }
        }
      }
      // When the phone goes quiet, the plane flies on level by itself.
      if (state === 'fly' && performance.now() - heard < 700) steering = hand;

      flight.update(steps, steering, state === 'fly' && boosting);
      if (state === 'menu') flight.takeEvents(); else flight.takeEvents().forEach(onEvent);
      moveSky(dt);
      view.update(flight, steps, state === 'menu');
      if (state !== 'menu') moveMap();
      engine.update(flight.speed, Math.min(1, Math.abs(flight.turning)));
      renderer.render(view.scene, view.camera);
    },
  };
}
