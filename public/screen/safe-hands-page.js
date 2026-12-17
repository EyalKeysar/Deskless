// Safe Hands on the PC page: menus, text, sounds and buzzes. The rules are in
// safe-hands.js and the drawing is in safe-hands-view.js.
import * as THREE from 'three';
import { SafeHands, SAFES } from './safe-hands.js';
import { createSafeView } from './safe-hands-view.js';

const ICON = `<svg viewBox="0 0 160 100" aria-hidden="true">
  <rect width="160" height="100" fill="#16222f"/>
  <path d="M-10 112 30-12h58L64 112z" fill="#ffe9a8" opacity=".2"/>
  <rect x="38" y="8" width="84" height="84" rx="9" fill="#24564f"/>
  <rect x="45" y="15" width="70" height="70" rx="5" fill="#2f8f83"/>
  <circle cx="80" cy="50" r="27" fill="#14181d" stroke="#e6d3a3" stroke-width="3.5"/>
  <path d="M80 27v7M80 66v7M57 50h7M96 50h7M63.700 33.700l5 5M91.300 61.300l5 5M63.700 66.300l5-5M91.300 38.700l5-5" stroke="#f4efe2" stroke-width="2.500"/>
  <g transform="rotate(32 80 50)"><circle cx="80" cy="50" r="13" fill="#d9a441"/><path d="M80 39v9" stroke="#14181d" stroke-width="4" stroke-linecap="round"/></g>
  <path d="m80 18-5-9h10z" fill="#ff4a36"/>
</svg>`;

const HTML = `
  <div class="sh-menu">
    <div class="sh-top">
      <div>
        <h1>Safe Hands</h1>
        <p>Twist the phone like the dial of a safe. Stop when it clicks, hold still, then twist the other way. Freeze when the guard’s light comes by.</p>
      </div>
      <div class="sh-side">
        <button type="button" data-go="home">Home</button>
        <p>The clicks come from the phone. Try them:</p>
        <div class="bar">
          <button type="button" data-try="click">Right number</button>
          <button type="button" data-try="fake">False click</button>
        </div>
        <button type="button" class="sh-show" aria-pressed="false"></button>
      </div>
    </div>
    <div class="sh-safes"></div>
  </div>

  <div class="sh-round" hidden>
    <div class="sh-hud">
      <div class="sh-time"><b></b><span>seconds</span></div>
      <div class="sh-numbers"></div>
      <div class="sh-alarm" role="img" aria-label="Alarm">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20.500h4"/></svg>
        <i></i>
      </div>
    </div>
    <p class="sh-call" role="status"></p>
    <div class="sh-hold">
      <div>
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle class="sh-ring" cx="100" cy="100" r="92"/>
          <circle class="sh-ring fill" cx="100" cy="100" r="92" pathLength="100" transform="rotate(-90 100 100)"/>
          <rect x="89" y="46" width="22" height="108" rx="7" fill="none" stroke="#ffcf70" stroke-width="3" stroke-dasharray="7 6"/>
          <g class="sh-phone"><rect x="91" y="48" width="18" height="104" rx="6" fill="#dfe8ee"/><rect x="104" y="55" width="5" height="90" rx="2" fill="#2f8fb3"/></g>
          <g fill="none" stroke="#fbf3e2" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M126 33a72 72 0 0 1 36 30M162 47v16h-16"/><path d="M74 33a72 72 0 0 0-36 30M38 47v16h16"/></g>
        </svg>
        <div>
          <h2>Hold the phone like a key</h2>
          <p>Point it at the safe and stand it on its long edge. Then your wrist can twist both ways.</p>
          <p><b>Keep still to begin.</b></p>
        </div>
      </div>
    </div>
  </div>

  <div class="sh-end" hidden>
    <h2></h2>
    <p></p>
    <div class="bar">
      <button type="button" class="primary"></button>
      <button type="button" data-do="again">Open it again</button>
      <button type="button" data-do="menu">All safes</button>
    </div>
  </div>`;

// How long the phone buzzes for a right number, from clear to faint. Shorter ones
// are hard to feel on many phones.
const CLICKS = [55, 44, 36, 30];
const FAKE = [16, 75, 16];
const REASONS = {
  moved: ['Caught!', 'You moved in the light. Stop as soon as you hear footsteps.'],
  loud: ['Too loud!', 'Fast twists make noise. Slow hands are safe hands.'],
  wrong: ['Alarm!', 'Too many false clicks. The right number is one solid knock.'],
  time: ['Too late', 'The sun is up. Keep turning until you feel a click, then stop at once.'],
};
const SAVED = 'safe-hands';
const seconds = (time) => `${time.toFixed(1)} seconds`;

export function safeHands({ renderer, aim, fx, play, update, ready }) {
  const el = document.createElement('section');
  el.className = 'safe-hands';
  el.innerHTML = HTML;
  const $ = (sel) => el.querySelector(sel);

  const game = new SafeHands();
  let view = null;        // made when the game is opened, so the home page stays quick
  let size = [1, 1];
  let menu = true;
  let told = false;       // what the PC last heard about `playing`
  let message = null;     // { text, kind, until }, shown for a moment
  let sinceEnd = 0;
  let stepIn = 0;         // seconds until the guard's next step is heard
  let creakIn = 0;
  let lastSecond = 0;
  let clock = 0;
  let lastFrame = null;   // page time of the last picture

  // Best times and the setting are kept in the browser, or only until the page
  // closes where that isn't allowed.
  let saved = { best: {}, show: false };
  try {
    const stored = JSON.parse(localStorage.getItem(SAVED));
    saved = { best: { ...stored?.best }, show: !!stored?.show };
  } catch { /* private browsing, or something else wrote there */ }
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify(saved)); } catch { /* private browsing */ } };

  const playing = () => game.on && aim.centered;

  // --- Menus ----------------------------------------------------------------

  function showMenu() {
    game.stop();
    menu = true;
    $('.sh-safes').replaceChildren(...SAFES.map((safe) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const line = (tag, text, name = '') => btn.append(Object.assign(document.createElement(tag), { textContent: text, className: name }));
      const best = saved.best[safe.id];
      line('b', safe.name);
      line('span', `${safe.numbers} numbers${safe.fakes ? ', false clicks' : ''}`);
      line('span', best ? `Best: ${seconds(best)}` : 'Not opened yet', 'sh-best');
      btn.addEventListener('click', () => begin(safe));
      for (const type of ['pointerenter', 'focus']) btn.addEventListener(type, () => { game.safe = safe; });
      return btn;
    }));
    showButtons();
  }

  function showButtons() {
    $('.sh-menu').hidden = !menu;
    $('.sh-round').hidden = menu;
    $('.sh-end').hidden = true;
    $('.sh-show').textContent = `Show clicks on the screen: ${saved.show ? 'On' : 'Off'}`;
    $('.sh-show').setAttribute('aria-pressed', saved.show);
  }

  function begin(safe) {
    menu = false;
    message = null;
    sinceEnd = 0;
    game.start(safe);
    $('.sh-numbers').replaceChildren(...Array.from({ length: safe.numbers }, () => document.createElement('b')));
    showButtons();
    tell();
  }

  function showEnd() {
    const opened = game.state === 'open';
    const [title, text] = opened ? ['It’s open!', `You got ${game.safe.loot} in ${seconds(game.time)}.${game.record ? ' That’s your best time.' : ` Your best is ${seconds(saved.best[game.safe.id])}.`}`] : REASONS[game.reason];
    $('.sh-end h2').textContent = title;
    $('.sh-end p').textContent = text;
    const following = SAFES[SAFES.indexOf(game.safe) + 1];
    $('.sh-end .primary').textContent = !opened ? 'Try again' : following ? `Next: ${following.name}` : 'Open it again';
    $('.sh-end .primary').onclick = () => begin(opened && following ? following : game.safe);
    $('[data-do=again]').hidden = !opened || !following;
    $('.sh-end').hidden = false;
  }

  $('[data-do=again]').addEventListener('click', () => begin(game.safe));
  $('[data-do=menu]').addEventListener('click', showMenu);
  $('[data-try=click]').addEventListener('click', () => click(false, 0));
  $('[data-try=fake]').addEventListener('click', () => click(true, 0));
  $('.sh-show').addEventListener('click', () => { saved.show = !saved.show; save(); showButtons(); });

  // --- What happens in the game ---------------------------------------------

  function tell() {
    if (playing() === told) return;
    told = playing();
    update();
  }

  // Only the phone gives the clicks away, never this page.
  function click(fake, faint) {
    if (fake) fx(FAKE, 'safeRattle'); else fx(CLICKS[faint], `safeLatch${faint}`);
  }

  const say = (text, kind, time = 1.1) => { message = { text, kind, until: clock + time }; };

  function onEvent({ type, ...event }) {
    if (type === 'step') fx(0, 'safeDial');
    if (type === 'click') click(event.fake, game.safe.faint);
    if (type === 'set') {
      fx([70, 50, 130], 'safeBolt');
      play('safeBolt');
      view.set();
      say('Got it!', 'good', 0.9);
    }
    if (type === 'wrong') { fx([30, 40, 30, 40, 30], 'safeCreak'); play('safeCreak'); say('That was a false click', 'bad', 1.6); }
    if (type === 'heard') say('He heard that. He’s coming!', 'bad', 1.4);
    if (type === 'guard' && event.phase === 'coming') stepIn = 0;
    if (type === 'caught') { fx(600, 'safeAlarm'); play('safeAlarm'); }
    if (type === 'open') {
      fx([80, 60, 80, 60, 350], 'safeTreasure');
      play('safeTreasure');
      const best = saved.best[game.safe.id];
      game.record = !best || event.time < best;
      if (game.record) { saved.best[game.safe.id] = event.time; save(); }
    }
  }

  function makeNoises(dt) {
    const { phase } = game.guard;
    stepIn -= dt;
    if (phase !== 'away' && stepIn <= 0) { stepIn = 0.46; play(Math.abs(game.guard.x) < 1.5 ? 'safeStepNear' : 'safeStepFar'); }
    creakIn -= dt;
    if (game.noisy && creakIn <= 0) { creakIn = 0.4; play('safeCreak'); fx(0, 'safeCreak'); }
    const second = Math.ceil(game.left);
    if (second !== lastSecond && second <= 10) play('safeTock');
    lastSecond = second;
  }

  // What to do now. The clicks are only in here for those who asked to see them.
  function advice() {
    const { guard, twist, direction, found, tooFar } = game;
    if (game.moving) return ['Don’t move!', 'bad'];
    if (guard.phase === 'light') return ['Freeze!', 'freeze'];
    if (game.noisy) return ['Too loud! Twist slower', 'bad'];
    if (message) return [message.text, message.kind];
    if (guard.phase === 'coming') return ['Footsteps… get ready to freeze', 'warn'];
    const hint = saved.show && game.hint;
    if (hint) return hint.fake ? ['False click. Keep turning', 'bad'] : ['Click! Hold still', 'good'];
    if (tooFar) return ['Too far. Go back slowly', 'warn'];
    const way = direction > 0 ? 'right' : 'left';
    if (found.length) return [`Now twist ${way}`, ''];
    return [Math.abs(twist.angle) < 12 ? `Twist ${way}, slowly` : 'Stop when you feel the click', ''];
  }

  let before = '';
  function showRound() {
    $('.sh-hold').hidden = game.state !== 'hold';
    $('.sh-hold').style.setProperty('--held', game.held);
    // The picture shows the phone from behind. Standing on either edge is fine.
    if (game.state === 'hold') $('.sh-phone').setAttribute('transform', `rotate(${(game.twist.roll + 90).toFixed(1)} 100 100)`);
    $('.sh-alarm').style.setProperty('--alarm', game.alarm.toFixed(3));

    const [text, kind] = game.state === 'crack' ? advice() : ['', ''];
    const left = Math.ceil(game.left);
    const now = [text, kind, left, game.found, game.state].join();
    if (now === before) return; // the page only changes when there is something new
    before = now;
    $('.sh-call').textContent = text;
    $('.sh-call').className = `sh-call ${kind}`;
    $('.sh-call').hidden = !text;
    $('.sh-time b').textContent = left;
    $('.sh-time').classList.toggle('low', left <= 10);
    [...$('.sh-numbers').children].forEach((b, i) => {
      b.textContent = game.found[i] ?? '?';
      b.className = i < game.found.length ? 'set' : i === game.found.length && game.on ? 'now' : '';
    });
  }

  return {
    id: 'safe-hands',
    name: 'Safe Hands',
    icon: ICON,
    css: '/safe-hands.css',
    el,
    phone: { title: 'Twist', help: 'Slowly, like the dial of a safe.\nStop at the click and hold still.', pad: false },
    playing,

    enter() {
      // Set before the view is made, because it gets its shaders ready for these.
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      view ??= createSafeView(renderer);
      view.resize(...size);
      lastFrame = null;
      showMenu();
    },
    leave() {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1;
      game.stop();
    },
    resize(...next) {
      size = next;
      view?.resize(...size);
    },
    // Readings while the round can't go on only keep the twist up to date.
    motion() {
      if (ready()) game.turn(aim.q); else game.twist.read(aim.q);
    },

    frame(dt, now) {
      // A long gap means the page was hidden. The phone may be held differently
      // now, so begin again with "hold it like this", and drop what piled up.
      if (lastFrame !== null && now - lastFrame > 500) { game.pause(); game.takeEvents(); }
      lastFrame = now;
      clock += dt;
      if (message && clock > message.until) message = null;
      if (ready()) {
        game.update(dt);
        if (game.state === 'crack') makeNoises(dt);
      } else {
        game.pause(); // the round goes on with a new "hold it like this"
      }
      game.takeEvents().forEach(onEvent);
      tell();
      if (!menu) {
        showRound();
        const ended = sinceEnd;
        if (!game.on) sinceEnd += dt;
        const wait = game.state === 'open' ? 1.9 : 0.8;
        if (ended < wait && sinceEnd >= wait) showEnd();
      }
      view.update(game, dt, { menu, hint: saved.show ? game.hint : null });
      renderer.render(view.scene, view.camera);
    },
  };
}
