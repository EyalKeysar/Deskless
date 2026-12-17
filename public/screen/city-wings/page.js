// City Wings: fly a small plane around a city, just for fun, or fight: against the
// computer, against a second phone on a split screen, or against target drones.
// This is the page around the game: the menu, the words on the screen, the sounds
// and the settings.
import * as THREE from 'three';
import { EDGE, buildCity, ramp } from './city.js';
import { DOWN_TIME, Fighter, Gunnery, LEVELS, Match, forward, makeTargets, moveTargets } from './combat.js';
import { createFightView } from './fight-view.js';
import { Engine } from './engine.js';
import { FINDS, Flight, Hand, Settle } from './flight.js';
import { SIZE as GROUND } from './ground.js';
import { createView } from './view.js';
import { TIMES } from './world.js';

const PHASE = 80;           // seconds from day to sunset, when the time of day changes by itself
const SLOW = 1 / 47;        // seconds for one picture. Slower than this, and the picture gets less sharp
const LEVEL = { bank: 0, climb: 0 };
const COUNT = 3;            // seconds before a fight begins
const AWAY_MS = 700;        // a phone this quiet has put the plane down
const PAINT = { bot: 0x3b4450, duel: 0x1f5fc4 };
// 83.4 seconds as 1:23.4
const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}.${Math.floor((sec % 1) * 10)}`;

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
      ${choice('mode', 'Play', [['free', 'Free flight'], ['bot', 'Dogfight'], ['duel', 'Duel: two phones'], ['targets', 'Target practice']])}
      <div data-for="bot">${choice('level', 'The other pilot', Object.entries(LEVELS).map(([id, l]) => [id, l.name]))}</div>
      <div data-for="bot duel">${choice('goal', 'Shoot down to win', [['3', '3 times'], ['5', '5 times'], ['10', '10 times']])}</div>
      ${choice('time', 'Time of day', [['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night'], ['changing', 'Slowly changing']])}
      ${choice('climb', 'To climb, tip the top of the phone', [['up', 'Up'], ['down', 'Down']])}
      ${choice('engine', 'Engine sound', [['on', 'On'], ['off', 'Off']])}
      <div class="bar go"><button type="button" class="primary" data-fly>Fly</button><button type="button" data-go="home">Home</button></div>
    </div>
    <div data-for="free"><h3 data-found></h3><ul class="finds">${FINDS.map((f) => `<li data-find="${f.id}">${f.name}</li>`).join('')}</ul></div>
    <div data-for="bot duel targets" class="how">
      <div data-for="duel" class="second"><div class="qr"></div><div><b>Player 2</b><p data-second></p></div></div>
      <h3>How to fight</h3>
      <ul>
        <li><b>Hold the big pad</b> on your phone to fire. The guns help a little: a shot that is nearly right finds its way.</li>
        <li><b>Flick your wrist</b> to the side for a barrel roll. Bullets fly past while you roll.</li>
        <li data-for="bot duel">Get behind the other plane and stay there. A plane that smokes is badly hurt.</li>
        <li data-for="bot duel">A plane that is shot down comes back after a few seconds, somewhere quiet.</li>
        <li data-for="targets">Shoot every drone over the city, one by each golden ring, as fast as you can. The arrow points to the nearest one. <span data-best></span></li>
      </ul>
    </div>
  </div>
  <div class="hold" hidden>${HOLD}<div><h2>Hold it like this</h2><p>Like a small toy plane, with its nose to the screen. Rest your arm, and keep still for a moment.</p><div class="meter"><i></i></div><div class="two" hidden><span>Player 2</span><div class="meter m2"><i></i></div></div></div></div>
  <div class="result" hidden><h2></h2><p></p><div class="bar go"><button type="button" class="primary" data-again>Again</button><button type="button" data-menu>Menu</button></div></div>
  <div class="flying" hidden>
    <div class="count"><span>Rings <b data-rings></b></span><span>Found <b data-finds></b></span></div>
    <p class="where" role="status"></p>
    <p class="news" role="status"><span></span></p>
    <p class="tip" hidden></p>
    <div class="map" aria-hidden="true"><canvas width="420" height="420"></canvas><i class="foe-dot" hidden></i><svg viewBox="0 0 24 24"><path d="M12 1l8 21-8-5-8 5z" fill="#e2483c" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg></div>
    <div class="score" hidden></div>
    ${[0, 1].map((p) => `<div class="hud" data-p="${p}" hidden><div class="life"><span></span><i><b></b></i></div><div class="reticle"><div class="hitmark"></div></div><div class="foe"><span></span></div><div class="arrow"></div><p class="big"></p></div>`).join('')}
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
    mode: one(saved.mode, ['free', 'bot', 'duel', 'targets']),
    level: one(saved.level, ['normal', 'easy', 'ace']),
    goal: one(saved.goal, ['5', '3', '10']),
    best: Number.isFinite(saved.best) ? saved.best : null, // seconds, target practice
    found: Array.isArray(saved.found) ? saved.found : [],
  };
}
function save(settings) { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* fine */ } }

export function createCityWings({ renderer, aim, ready, fx, play, update, second }) {
  const el = document.createElement('section');
  el.className = 'wings';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settings = load();
  const hand = new Hand();
  const hand2 = new Hand(); // the second phone's
  const engine = new Engine();

  // The city takes a moment to build, so that waits until the game is opened.
  let view = null, flight = null, city = null, fightView = null;
  let state = 'menu';   // -> hold -> (count ->) fly -> (over ->) menu
  let settle = null, settle2 = null; // while the phones have to be held still
  let begun = false;    // whether this flight was already in the air before holding still
  let boosting = false, heard = 0, shown = 0;
  let fight = null;     // a fight: { kind, fighters, gunnery, match?, targets?, clock, countdown, end }
  let firing = false, firing2 = false, heard2 = 0;
  let sky = TIMES[settings.time] ?? 0;
  let ratio = 1, sharp = 1, pace = { time: 0, pictures: 0, last: 0 };

  // --- Menu and settings ---

  function showSettings() {
    for (const btn of el.querySelectorAll('[data-set]')) btn.setAttribute('aria-pressed', settings[btn.dataset.set] === btn.dataset.value);
    const found = new Set(settings.found);
    for (const li of el.querySelectorAll('[data-find]')) li.classList.toggle('found', found.has(li.dataset.find));
    $('[data-found]').textContent = found.size === FINDS.length ? 'You found everything!' : `Things to find: ${found.size} of ${FINDS.length}`;
    hand.flipped = hand2.flipped = settings.climb === 'down';
    for (const box of el.querySelectorAll('.panel [data-for]')) box.hidden = !box.dataset.for.split(' ').includes(settings.mode);
    $('[data-best]').textContent = settings.best ? `Your best: ${clock(settings.best)}.` : '';
    showSecond();
  }
  // The code for the second phone, and whether it is there.
  function showSecond() {
    const link = second?.link();
    if (link && $('.second .qr').dataset.url !== link.url) { $('.second .qr').innerHTML = link.qr; $('.second .qr').dataset.url = link.url; } // made by our own server
    const on = !!second?.on();
    $('[data-second]').textContent = on ? 'Connected. Ready when you are.' : 'Scan this code with a second phone, on the same Wi-Fi. That phone only plays: it can’t move this PC’s cursor.';
    $('.second').classList.toggle('ready', on);
    const fly = $('[data-fly]');
    fly.textContent = { free: 'Fly', bot: 'Fight', duel: 'Start the duel', targets: 'Start' }[settings.mode];
    fly.disabled = settings.mode === 'duel' && !on;
  }
  for (const btn of el.querySelectorAll('[data-set]')) {
    btn.addEventListener('click', () => { settings[btn.dataset.set] = btn.dataset.value; save(settings); showSettings(); });
  }
  showSettings();
  $('[data-fly]').addEventListener('click', () => start());
  $('[data-again]').addEventListener('click', () => start());
  $('[data-menu]').addEventListener('click', () => toMenu());

  function start() {
    if (!view) return;
    if (settings.mode === 'duel' && !second?.on()) return;
    endFight();
    view.jump();
    begun = false;
    boosting = firing = firing2 = false;
    if (settings.mode === 'free') {
      flight.begin();
      flight.found = new Set(settings.found); // what the plane behind the menu came across doesn't count
    } else beginFight(settings.mode);
    if (settings.engine === 'on') engine.start();
    holdStill();
    showCounts();
    drawMap();
    update();
  }

  // --- Fights ---

  function beginFight(kind) {
    if (kind === 'targets') {
      const you = new Fighter(city, { name: 'You', side: 0 });
      you.spawn({ x: 0, y: 140, z: 1150, heading: 0 }, 0);
      fight = { kind, fighters: [you], gunnery: new Gunnery(city), targets: makeTargets(city), clock: 0, countdown: COUNT, end: null, left: city.rings.length, shown: [true], buzz: [0] };
      fightView.setTargets(fight.targets);
    } else {
      const names = kind === 'bot' ? ['You', `${LEVELS[settings.level].name} pilot`] : ['Red', 'Blue'];
      const match = new Match(city, { goal: Number(settings.goal), names, level: kind === 'bot' ? settings.level : null });
      fight = { kind, match, fighters: match.fighters, gunnery: match.gunnery, clock: 0, countdown: COUNT, end: null, shown: [true, true], buzz: [0, 0] };
      view.rival.paint(PAINT[kind]);
      view.rival.show(true);
    }
    for (const box of el.querySelectorAll('.hud')) box.hidden = Number(box.dataset.p) >= (kind === 'duel' ? 2 : 1);
    el.classList.toggle('two', kind === 'duel');
    el.classList.add('fight');
    view.setSplit(kind === 'duel');
  }

  function endFight() {
    fight = null;
    fightView?.clear();
    view?.rival.show(false);
    view?.me.show(true);
    view?.setSplit(false);
    el.classList.remove('two', 'fight');
    for (const box of el.querySelectorAll('.hud')) box.hidden = true;
  }

  const human = (f) => f.side === 0 || fight.kind === 'duel';
  const buzz = (f, pattern, sound) => { if (f.side === 0) fx(pattern, sound); else if (fight.kind === 'duel') second?.fx(pattern, sound); };
  const hud = (side) => el.querySelector(`.hud[data-p="${side}"]`);
  function big(side, text, ms = 1800) {
    const box = hud(side).querySelector('.big');
    box.textContent = text;
    box.classList.add('on');
    clearTimeout(timers[`big${side}`]);
    timers[`big${side}`] = setTimeout(() => box.classList.remove('on'), ms);
  }
  function hitMark(side) {
    const mark = hud(side).querySelector('.hitmark');
    mark.classList.remove('on');
    void mark.offsetWidth; // starts the little flash again
    mark.classList.add('on');
  }

  function onFightEvent(e) {
    const f = fight.fighters;
    if (e.type === 'shot') {
      fightView.flash(e.x, e.y, e.z);
      if (human(e.by)) play('wings-gun');
      else if (Math.hypot(e.x - f[0].flight.x, e.y - f[0].flight.y, e.z - f[0].flight.z) < 260) play('wings-gun-far');
    }
    if (e.type === 'spark') fightView.spark(e.x, e.y, e.z);
    if (e.type === 'hit') {
      fightView.hit(e.x, e.y, e.z);
      if (human(e.by)) { hitMark(e.by.side); play('wings-hitmark'); }
      if (human(e.to)) {
        play('wings-hurt');
        if (fight.clock - fight.buzz[e.to.side] > 0.15) { fight.buzz[e.to.side] = fight.clock; buzz(e.to, 35); }
      }
    }
    if (e.type === 'dodge' && human(e.to) && fight.clock - (fight.dodged ?? -9) > 1.2) { fight.dodged = fight.clock; big(e.to.side, 'Dodged!', 900); }
    if (e.type === 'down') {
      const along = forward(e.to.flight).map((c) => c * e.to.flight.speed);
      fightView.boom(e.x, e.y, e.z, { x: along[0], y: along[1], z: along[2] });
      play('wings-boom');
      buzz(e.to, [80, 50, 160]);
      if (human(e.to)) big(e.to.side, `Shot down by ${e.by.name}`, 2600);
      if (human(e.by)) { big(e.by.side, `You shot down ${e.to.name}!`, 2200); buzz(e.by, [30, 40, 30]); }
      showScore();
    }
    if (e.type === 'back' && human(e.to)) big(e.to.side, 'Back in the air', 1400);
    if (e.type === 'won') {
      fight.end = fight.clock + 2.6;
      showScore();
      for (const p of f) if (human(p)) big(p.side, p === e.by ? 'You win!' : `${e.by.name} wins`, 2600);
    }
    if (e.type === 'target') {
      fightView.pop(e.x, e.y, e.z);
      play('wings-pop');
      fx(25);
      hitMark(0);
      fight.left = fight.targets.filter((t) => t.alive).length;
      showScore();
      if (!fight.left) { fight.end = fight.clock + 1.2; fight.time = fight.clock; big(0, `All done in ${clock(fight.clock)}`, 2400); }
    }
  }

  function showScore() {
    const box = $('.score');
    box.hidden = !fight || state === 'menu';
    if (box.hidden) return;
    box.replaceChildren();
    const add = (tag, text, className = '') => box.append(Object.assign(document.createElement(tag), { textContent: text, className }));
    if (fight.kind === 'targets') {
      add('span', 'Drones left');
      add('b', fight.left);
      add('small', clock(fight.time ?? fight.clock));
      return;
    }
    const [a, b] = fight.fighters;
    add('span', a.name, 'side s0');
    add('b', a.kills);
    add('span', '–', 'dash');
    add('b', b.kills);
    add('span', b.name, 'side s1');
    add('small', `First to ${fight.match.goal}`);
  }

  // The end of a fight: who won, and how well everyone shot.
  function showResult() {
    state = 'over';
    engine.stop();
    firing = firing2 = false;
    const box = $('.result');
    const [a, b] = fight.fighters;
    const aimed = (f) => (f.shots ? `${Math.round((100 * f.hits) / f.shots)}% of shots on target` : 'no shots fired');
    let title, text;
    if (fight.kind === 'targets') {
      const time = fight.time ?? fight.clock;
      const record = !settings.best || time < settings.best;
      if (record) { settings.best = time; save(settings); }
      title = record ? 'A new best time!' : 'All the drones are down';
      text = `${clock(time)} for ${fight.targets.length} drones, ${aimed(a)}.${record ? '' : ` Your best is ${clock(settings.best)}.`}`;
      play('wings-win');
    } else {
      const won = fight.match.winner;
      title = fight.kind === 'duel' ? `${won.name} wins!` : won === a ? 'You win!' : `The ${won.name.toLowerCase()} wins`;
      text = `${a.name}: shot down ${a.kills}, ${aimed(a)}. ${b.name}: shot down ${b.kills}, ${aimed(b)}.`;
      play(fight.kind === 'bot' && won !== a ? 'wings-lose' : 'wings-win');
    }
    view.setSplit(false);
    box.querySelector('h2').textContent = title;
    box.querySelector('p').textContent = text;
    quiet();
    show();
    update();
  }

  // Puts `node` where a point in the world is on a player's half of the screen.
  // With `edge`, it is an arrow at the edge instead, toward a point that is off the screen.
  const at = new THREE.Vector3();
  function place(node, cam, area, x, y, z, edge = false) {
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
    const cams = [view.camera, view.camera2];
    for (const me of fight.fighters) {
      if (!human(me)) continue;
      const box = hud(me.side);
      const cam = cams[me.side];
      const area = view.area(cam);
      box.querySelector('.life span').textContent = me.name;
      box.querySelector('.life b').style.transform = `scaleX(${me.health / 100})`;
      box.classList.toggle('low', me.health < 35);
      box.classList.toggle('away', me.side === 1 && performance.now() - heard2 > AWAY_MS);
      const f = me.flight;
      const ahead = forward(f);
      const reticle = box.querySelector('.reticle');
      if (me.alive) place(reticle, cam, area, f.x + ahead[0] * 160, f.y + ahead[1] * 160, f.z + ahead[2] * 160); else reticle.hidden = true;
      const foe = fight.fighters.find((o) => o !== me);
      const mark = box.querySelector('.foe');
      const arrow = box.querySelector('.arrow');
      if (foe?.alive) {
        const e = foe.flight;
        const seen = place(mark, cam, area, e.x, e.y, e.z);
        mark.querySelector('span').textContent = `${Math.round(Math.hypot(e.x - f.x, e.y - f.y, e.z - f.z))} m`;
        mark.style.setProperty('--life', foe.health / 100);
        if (seen) arrow.hidden = true; else place(arrow, cam, area, e.x, e.y, e.z, true);
      } else if (fight.targets) {
        mark.hidden = true;
        const next = fight.targets.filter((t) => t.alive).sort((p, q) => Math.hypot(p.x - f.x, p.z - f.z) - Math.hypot(q.x - f.x, q.z - f.z))[0];
        if (next) place(arrow, cam, area, next.x, next.y, next.z, true); else arrow.hidden = true;
      } else mark.hidden = arrow.hidden = true;
    }
  }

  function moveFight(dt) {
    const f = fight.fighters;
    if (state === 'fly') fight.clock += dt;
    if (state === 'count' && dt > 0) {
      const before = Math.ceil(fight.countdown);
      fight.countdown -= dt;
      const now = Math.ceil(fight.countdown);
      if (now !== before && now > 0) { play('wings-count'); for (const p of f) if (human(p)) big(p.side, String(now), 800); }
      if (fight.countdown <= 0) {
        state = 'fly';
        play('wings-go');
        fx(40);
        if (fight.kind === 'duel') second?.fx(40);
        for (const p of f) if (human(p)) big(p.side, fight.targets ? 'Go!' : 'Fight!', 900);
      }
    }
    const fresh = performance.now() - heard < AWAY_MS;
    const fresh2 = performance.now() - heard2 < AWAY_MS && second?.on();
    const hands = [state === 'fly' && fresh ? hand : LEVEL, state === 'fly' && fresh2 ? hand2 : LEVEL];
    f[0].firing = state === 'fly' && firing;
    if (fight.kind === 'duel') f[1].firing = state === 'fly' && firing2 && fresh2;

    if (fight.targets) {
      f[0].flight.update(dt, hands[0]);
      moveTargets(fight.targets, f[0].flight.time);
      if (state !== 'fly' || !fight.left) f[0].firing = false;
      fight.gunnery.update(dt, f, fight.targets);
    } else fight.match.update(dt, hands, state === 'fly');
    fight.gunnery.takeEvents().forEach(onFightEvent);
    if (fight.match) fight.match.events.splice(0).forEach(onFightEvent);
    // Bumps into buildings, from every plane.
    f.forEach((p, i) => p.flight.takeEvents().forEach((e) => {
      if (e.type !== 'bump') return;
      view.bump(e);
      if (i === 0 && state !== 'over') { play('wings-boing'); fx([25, 45, 20]); }
    }));
    if (state === 'fly' && fight.end !== null && fight.clock >= fight.end) showResult();
    else if (fight.targets && state === 'fly' && Math.floor(fight.clock * 10) !== Math.floor((fight.clock - dt) * 10)) showScore();
  }

  function drawFight(dt) {
    const f = fight.fighters;
    const toys = [view.me, view.rival];
    f.forEach((p, i) => {
      const toy = toys[i];
      if (i > 0) toy.update(p.flight, dt, view.night);
      // A plane that was shot down falls, burning, then blows up out of sight.
      const gone = !p.alive && p.downFor > DOWN_TIME * 0.7;
      if (gone && fight.shown[i]) { fight.shown[i] = false; fightView.boom(p.flight.x, p.flight.y, p.flight.z); }
      if (p.alive) fight.shown[i] = true;
      toy.show(fight.shown[i]);
      if (toy.shown) toy.plane.visible = p.safe <= 0 || Math.floor(p.safe * 8) % 2 === 0; // it blinks while bullets can't hurt it
      if (toy.shown && (!p.alive || p.health < 60)) fightView.smoke(p.flight.x, p.flight.y + 0.5, p.flight.z, p.health, !p.alive);
    });
    fightView.bullets(fight.gunnery.bullets);
    fightView.update(dt);
    if (fight.kind === 'duel') view.follow2(f[1].flight, dt, false);
  }

  const show = () => {
    $('.panel').hidden = state !== 'menu';
    $('.hold').hidden = state !== 'hold';
    $('.hold .two').hidden = fight?.kind !== 'duel';
    $('.result').hidden = state !== 'over';
    $('.flying').hidden = state === 'menu' || state === 'over';
    $('.count').hidden = !!fight;
    $('.map').hidden = fight?.kind === 'duel';
    $('.foe-dot').hidden = !fight || fight.kind === 'targets';
    showScore();
  };
  function toMenu() {
    if (state !== 'menu') engine.stop();
    state = 'menu';
    endFight();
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
    settle2 = fight?.kind === 'duel' ? new Settle() : null;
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
    for (const box of el.querySelectorAll('.where, .news, .big')) box.classList.remove('on');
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
    if (!view) return;
    const canvas = $('.map canvas');
    const pen = canvas.getContext('2d');
    const size = canvas.width;
    pen.fillStyle = '#4bb0b8';
    pen.fillRect(0, 0, size, size);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(view.picture, 0, 0, size, size);
    if (fight) return; // in a fight, the rings don't count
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
    const spot = (f) => {
      let x = f.x / MAP, z = f.z / MAP;
      const out = Math.hypot(x, z) / 0.46; // stay on the round map
      if (out > 1) { x /= out; z /= out; }
      const wide = $('.map').clientWidth;
      return `translate(${(x + 0.5) * wide}px, ${(z + 0.5) * wide}px)`;
    };
    const f = mine();
    $('.map svg').style.transform = `${spot(f)} rotate(${(f.heading * 180) / Math.PI}deg)`;
    const foe = fight?.fighters[1];
    if (foe) { $('.foe-dot').style.transform = spot(foe.flight); $('.foe-dot').style.opacity = foe.alive ? 1 : 0.3; }
  }
  // The plane the camera follows: the first player's.
  const mine = () => (fight ? fight.fighters[0].flight : flight);

  // --- Time of day ---

  function moveSky(dt) {
    if (settings.time === 'changing') {
      const t = (mine().time / PHASE) % 4;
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
    if (!document.hidden || state === 'menu' || state === 'over') return;
    engine.stop();
    if (state === 'fly' || state === 'count') holdStill();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state !== 'menu') toMenu(); });

  let opened = false, waited = 0, awake = false;
  return {
    id: 'wings',
    name: 'City Wings',
    icon: ICON,
    css: '/city-wings/city-wings.css',
    el,
    get phone() {
      if (fight) return { title: 'Fire', help: 'Hold to fire.\nTilt to turn, tip to climb.\nFlick to the side to roll.', pad: true };
      return { title: 'Boost', help: 'Hold to fly faster.\nTilt to turn, tip to climb.', pad: true };
    },
    get phone2() {
      if (state !== 'menu' && fight?.kind === 'duel') return { title: 'Fire', help: 'You are Blue, on the right.\nHold to fire. Tilt to turn, tip to climb.', pad: true };
      return { title: 'Player 2', help: settings.mode === 'duel' ? 'Connected. Start the duel on the PC.' : 'Waiting for a game for two on the PC.', pad: true };
    },
    playing: () => state !== 'menu' && state !== 'over',
    second() { showSecond(); update(); },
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
      if (flick && (!fight || fight.fighters[0].alive)) mine().barrelRoll(flick);
    },
    motion2(ms) {
      heard2 = performance.now();
      if (state !== 'fly' || fight?.kind !== 'duel' || !hand2.start) return;
      hand2.update(second.aim.q, ms);
      const flick = hand2.takeFlick();
      if (flick && fight.fighters[1].alive) fight.fighters[1].flight.barrelRoll(flick);
    },
    pad(down) { if (fight) firing = down; else boosting = down; },
    button2(key, down) { if (key === 'a') firing2 = down; },
    frame(dt, now) {
      if (!view) { // first show the menu, then build the city
        if (waited++ < 2) return;
        city = buildCity();
        flight = new Flight(city, settings.found);
        view = createView(renderer, city, { reduced });
        fightView = createFightView(view.scene, reduced);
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
        const two = fight?.kind === 'duel';
        if (fine && aim.q) {
          const part = Math.min(settle.update(aim.q, dt), 1);
          $('.hold .meter i').style.transform = `scaleX(${part})`;
          let part2 = 1;
          if (two && settle2) {
            part2 = second?.on() && second.aim.q && performance.now() - heard2 < AWAY_MS ? Math.min(settle2.update(second.aim.q, dt), 1) : 0;
            $('.hold .m2 i').style.transform = `scaleX(${part2})`;
          }
          if (part >= 1 && part2 >= 1) {
            hand.level(aim.q);
            if (two) hand2.level(second.aim.q);
            state = fight && !begun ? 'count' : 'fly';
            if (!begun) {
              tip(fight
                ? 'Hold the big pad on your phone to fire. Flick your wrist to the side to roll out of the way of bullets.'
                : 'Hold the big pad on your phone to fly faster. Flick your wrist to the side for a barrel roll.');
            }
            begun = true;
            show();
            fx(40, 'wings-ready');
            if (two) second.fx(40, 'wings-ready');
            play('wings-ready');
            if (settings.engine === 'on') engine.start();
            update();
          }
        }
      }
      // When the phone goes quiet, the plane flies on level by itself.
      if (state === 'fly' && performance.now() - heard < AWAY_MS) steering = hand;

      const menu = state === 'menu';
      if (fight && !menu) {
        if (state === 'over') steps = dt; // the world goes on behind the results
        moveFight(steps);
      } else {
        flight.update(steps, steering, state === 'fly' && boosting);
        if (menu) flight.takeEvents(); else flight.takeEvents().forEach(onEvent);
      }
      moveSky(dt);
      // Behind the results, the camera goes slowly around the winner.
      const over = state === 'over' && fight;
      view.update(mine(), steps, menu || !!over, over ? (fight.match?.winner ?? fight.fighters[0]).flight : mine());
      if (fight && !menu) { drawFight(steps); if (state !== 'over') drawHud(); }
      if (!menu) moveMap();
      engine.update(mine().speed, Math.min(1, Math.abs(mine().turning)));
      view.render();
    },
  };
}
