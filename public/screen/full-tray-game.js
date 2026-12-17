// Full Tray on the PC page: its menus, words and sounds. games.js says what it gets and gives.
import { BestScores, FullTray, STRIKES } from './full-tray.js';
import { LEVELS } from './full-tray-levels.js';
import { createTrayView } from './full-tray-view.js';

const ICON = `<svg viewBox="0 0 160 100" aria-hidden="true">
  <rect width="160" height="100" fill="#f6cf8f"/>
  <path d="M0 80h160v20H0z" fill="#d98f6c"/>
  <g transform="rotate(-11 80 62)">
    <path d="M66 70h28l-6 9H72z" fill="#fff"/><path d="M74 78h12v30H74z" fill="#fff"/>
    <ellipse cx="80" cy="66" rx="58" ry="7" fill="#e9eef0"/><ellipse cx="80" cy="64" rx="52" ry="4.6" fill="#31565f"/>
    <path d="M38 63V40c0-4 3-5 3-10v-8h8v8c0 5 3 6 3 10v23z" fill="#1f5b38"/><path d="M38 45h14v11H38z" fill="#faf0d7"/>
    <path d="M62 63c-4-5 3-6 18-6s22 1 18 6z" fill="#fff"/><path d="M66 57c0-13 28-13 28 0z" fill="#e0a050"/><path d="M64 57h32v3H64z" fill="#74b843"/>
    <path d="M106 41h16l-2 22h-12z" fill="#ff9d2e"/><path d="M116 44l7-19" stroke="#e2574c" stroke-width="3"/>
  </g>
  <path d="M137 30l9-5M139 42l11 1M134 19l5-9" stroke="#c22f2f" stroke-width="4" stroke-linecap="round"/>
</svg>`;

const PAGE = `
  <div class="tray-top" hidden>
    <div class="tray-broken"><span>Broken</span>${'<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="10"/><path d="M18 2l5 10-7 7 8 7-5 12"/></svg>'.repeat(STRIKES)}</div>
    <div class="tray-way"><i></i><b></b></div>
    <p class="tray-tip">Tip <b></b></p>
  </div>
  <p class="tray-call" role="status"></p>
  <p class="tray-trouble"></p>
  <div class="tray-check" hidden>
    <div class="tray-level"><i></i></div>
    <div><h2></h2><p>Screen up, top edge toward the PC, like a waiter’s tray.</p></div>
  </div>
  <div class="tray-menu">
    <div class="tray-head"><h2>Full Tray</h2><button type="button" data-go="home">Home</button></div>
    <p>Your phone is the tray. Hold it flat and keep everything on it while the waiter walks to the table. Where the tray’s edge glows, things are about to slide: lift that side a little. Hold your phone tight, there’s no wrist strap.</p>
    <div class="tray-levels"></div>
  </div>
  <div class="panel tray-done" hidden>
    <h2></h2>
    <div class="tray-stars" role="img"></div>
    <p></p>
    <div class="bar">
      <button type="button" class="primary" data-do="next">Next level</button>
      <button type="button" data-do="again">Try again</button>
      <button type="button" data-do="levels">Levels</button>
    </div>
  </div>`;

const STAR = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3l5.2 11 12 1.6-8.8 8.4 2.2 12L20 30.2 9.4 36l2.2-12-8.8-8.4 12-1.6z"/></svg>';
const money = (amount) => `$${amount.toFixed(2)}`;
const starRow = (count) => [1, 2, 3].map((n) => STAR.replace('<svg', `<svg class="${n <= count ? 'on' : ''}"`)).join('');

// What to say about trouble ahead. Things slide toward the side a bump comes from.
const TROUBLE = {
  bump: (side) => `Look out on the ${side}! Lift that side`,
  dog: () => 'Dog! He’ll stop: lift the far edge',
  child: (side) => `Child on the ${side}! Keep it flat`,
  add: () => 'One more thing for you',
};

export function createFullTray({ renderer, aim, fx, play, update, ready }) {
  const el = document.createElement('section');
  el.className = 'tray';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const game = new FullTray();
  const best = new BestScores(() => localStorage);
  const view = createTrayView(renderer);

  let level = LEVELS[0];
  let showEnd = null;      // shows how it ended, a moment after it did
  let endIn = 0;
  let nextClink = 0;
  let callTimer = 0;
  let troubleTimer = 0;
  let turnsTold = 0;       // how far the walk's turns were announced, in meters
  const both = (buzz, sound) => { fx(buzz, sound); play(sound); };

  function call(text, ms) {
    $('.tray-call').textContent = text;
    $('.tray-call').classList.add('on');
    clearTimeout(callTimer);
    callTimer = setTimeout(() => $('.tray-call').classList.remove('on'), ms);
  }

  function warn(text, side = 0) {
    const chip = $('.tray-trouble');
    chip.textContent = text;
    chip.className = `tray-trouble on ${side < 0 ? 'left' : side > 0 ? 'right' : ''}`;
    clearTimeout(troubleTimer);
    troubleTimer = setTimeout(() => chip.classList.remove('on'), 2200);
  }

  function showMenu() {
    game.prepare(level);
    view.show(game);
    showEnd = null;
    $('.tray-levels').replaceChildren(...LEVELS.map((each, i) => {
      const btn = document.createElement('button');
      const top = best.get(each.id);
      btn.type = 'button';
      btn.innerHTML = `<b>${i + 1}. ${each.name}</b><span>${each.about}</span><span class="tray-stars">${starRow(top?.stars ?? 0)}<em>${top ? money(top.score) : ''}</em></span>`; // from our own files
      btn.addEventListener('click', () => start(each));
      return btn;
    }));
    $('.tray-menu').hidden = false;
    $('.tray-top').hidden = $('.tray-done').hidden = $('.tray-check').hidden = true;
  }

  function start(next) {
    level = next;
    showEnd = null;
    turnsTold = 0;
    game.play(level);
    view.show(game);
    $('.tray-menu').hidden = $('.tray-done').hidden = true;
    $('.tray-top').hidden = false;
    $('.tray-call').classList.remove('on');
    update();
  }

  // --- The end of a round ---------------------------------------------------------

  function end(title, text, stars) {
    const at = LEVELS.indexOf(level);
    showEnd = () => {
      $('.tray-done h2').textContent = title;
      $('.tray-done p').textContent = text;
      $('.tray-done .tray-stars').innerHTML = starRow(stars);
      $('.tray-done .tray-stars').setAttribute('aria-label', `${stars} of 3 stars`);
      $('[data-do=next]').hidden = !stars || at === LEVELS.length - 1;
      $('[data-do=again]').classList.toggle('primary', $('[data-do=next]').hidden);
      $('.tray-done').hidden = false;
      $('.tray-top').hidden = true;
      $('.tray-trouble').classList.remove('on');
      update();
    };
  }

  function won({ score, stars, perfect }) {
    const before = best.get(level.id);
    const isBest = best.add(level.id, score, stars);
    const title = isBest && before ? 'New best score!' : perfect ? 'Nothing broken!' : 'Dinner is served!';
    const arrived = game.things.filter((t) => t.state === 'served').length;
    const last = before ? ` ${isBest ? 'Your best was' : 'Your best is'} ${money(before.score)}.` : '';
    end(title, `${money(score)}: ${arrived} of ${game.things.length} things arrived for ${money(game.bill)}, plus a ${money(game.tip)} tip.${last}`, stars);
    endIn = 0.9;
    both(perfect ? [40, 60, 40, 60, 160] : [40, 60, 120], 'trayCheer');
    call(perfect ? 'Bravo!' : 'Enjoy your meal!', 1400);
    view.cheer(perfect);
  }

  function lost() {
    end('The cook wants the tray back', `${STRIKES} things broke, ${Math.round(game.progress * 100)}% of the way to the table. Keep the phone flat, and only lift the side where things slide.`, 0);
    endIn = 1.5;
    play('lose');
  }

  function onEvent(event) {
    const { type, thing, trouble } = event;
    if (type === 'tick') { both(15, 'trayTick'); call(event.left, 900); }
    if (type === 'go') { both(40, 'trayGo'); call('Go!', 700); }
    if (type === 'warn') {
      const side = trouble.side < 0 ? 'left' : 'right';
      both(20, trouble.what === 'dog' ? 'trayBark' : trouble.what === 'child' ? 'trayGiggle' : 'trayWarn');
      warn(TROUBLE[trouble.what](side), trouble.what === 'bump' || trouble.what === 'child' ? trouble.side : 0);
    }
    if (type === 'bump') { both([45, 30, 20], 'trayBump'); view.bump(trouble); }
    if (type === 'clink' && event.speed > 0.07 && performance.now() > nextClink) {
      nextClink = performance.now() + 90;
      if (event.speed > 0.2) both(18, 'trayClink'); else play('traySoftClink');
    }
    if (type === 'teeter') both([12, 30, 12], 'trayRattle');
    if (type === 'land') both(15, 'trayPut');
    if (type === 'fall') play('trayFall');
    if (type === 'smash') { both([110, 40, 60], 'trayCrash'); view.smash(thing); }
    if (type === 'arrive') { both(30, 'trayBell'); warn('Table!'); }
    if (type === 'served') play('trayPut');
    if (type === 'won') won(event);
    if (type === 'lost') lost();
  }

  // Beginners are told about every turn, as nothing else shows what to do there.
  function tellTurn() {
    if (level !== LEVELS[0] || game.state !== 'walk' || game.went < turnsTold) return;
    const { bend } = game.walk.at(game.went + game.speed * 1.2);
    if (Math.abs(bend) < 0.3) return;
    turnsTold = game.went + 4;
    const side = bend > 0 ? 'right' : 'left';
    warn(`Turning ${side}: lean ${side}`, Math.sign(bend));
  }

  // --- What the page shows ----------------------------------------------------------

  function showCheck() {
    const on = game.state === 'check';
    $('.tray-check').hidden = !on;
    if (!on) return;
    const { tilt } = game;
    const [x, y, z] = tilt.up;
    const size = Math.hypot(x, y) || 1;
    const far = Math.min(1, Math.acos(Math.max(-1, Math.min(1, z))) / (Math.PI / 3)); // the ring is at half
    $('.tray-level i').style.transform = `translate(${-x / size * far * 60}px, ${y / size * far * 60}px)`;
    $('.tray-level').classList.toggle('good', tilt.flat);
    $('.tray-check h2').textContent = tilt.flat ? 'Hold still…' : 'Hold your phone flat';
  }

  function showScore() {
    $('.tray-way').style.setProperty('--way', game.progress);
    $('.tray-tip b').textContent = money(game.tip);
    el.querySelectorAll('.tray-broken svg').forEach((plate, i) => plate.classList.toggle('on', i < game.broken));
  }

  el.addEventListener('click', (e) => {
    const what = e.target.closest('[data-do]')?.dataset.do;
    if (what === 'next') start(LEVELS[LEVELS.indexOf(level) + 1]);
    if (what === 'again') start(level);
    if (what === 'levels') showMenu();
  });

  return {
    id: 'tray',
    name: 'Full Tray',
    icon: ICON,
    css: '/full-tray.css',
    el,
    phone: { title: 'Full Tray', help: 'Carry your phone flat, like a tray.\nGrip it tight.', pad: false },
    playing: () => game.playing || !!showEnd,
    enter: showMenu,
    leave() {
      game.quit();
      view.hide();
      showEnd = null;
      clearTimeout(callTimer);
      clearTimeout(troubleTimer);
      $('.tray-call').classList.remove('on');
      $('.tray-trouble').classList.remove('on');
    },
    motion(ms) { game.motion(aim.q, ms); },
    frame(dt, now) {
      if (ready()) game.update(dt); else game.pause();
      game.takeEvents().forEach(onEvent);
      tellTurn();
      showCheck();
      showScore();
      view.draw(dt, now);
      if (!showEnd) return;
      endIn -= dt;
      if (endIn > 0) return;
      const finish = showEnd;
      showEnd = null;
      finish();
    },
    resize: view.resize,
  };
}
