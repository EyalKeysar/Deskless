// Skipping Stones on the PC page: the menus, the turns and what is said and played.
// skipping-throw.js reads the throw, skipping-lake.js has the rules and the lakes,
// skipping-view.js draws.
import { ThrowReader, advice } from './skipping-throw.js';
import { LAKES, SkippingGame, better } from './skipping-lake.js';
import { PLAYER_COLORS, createSkippingView } from './skipping-view.js';

const STORE = 'deskless.skipping-stones';
const PASS_TIME = 2;    // seconds to hand the phone over before it listens again
const GIVE_UP = 75;     // seconds without a throw until the menu comes back
const SKIPS = 8;        // how many splash sounds there are, from low to high

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// --- Pictures of the lakes --------------------------------------------------

const SKY = { // top, low, hills and water
  mirror: ['#86b3cf', '#ffd2a6', '#4f8290', '#2c6473'],
  ducks: ['#3f9ad8', '#dff3f4', '#4f9a6a', '#187388'],
  lanterns: ['#141d45', '#c8705f', '#1a2444', '#142a4b'],
};
const EXTRAS = {
  mirror: `<circle cx="52" cy="36" r="9" fill="#fff3d8"/><path d="M52 64v22" stroke="#fff3d8" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 9" opacity=".8"/>
    <path d="M112 72l7-15 7 15z" fill="#e9b23a"/><path d="M104 74h30" stroke="#e2473c" stroke-width="6" stroke-linecap="round"/>`,
  ducks: `<circle cx="128" cy="20" r="9" fill="#fff"/><g transform="translate(60 60)"><ellipse cx="18" cy="14" rx="20" ry="10" fill="#b9b2a6"/>
    <path d="M33 12V0" stroke="#1f7a55" stroke-width="8" stroke-linecap="round"/><circle cx="35" cy="-3" r="8" fill="#1f7a55"/>
    <path d="M42-4h9" stroke="#f2a52c" stroke-width="5" stroke-linecap="round"/><circle cx="37" cy="-5" r="1.8" fill="#fff"/></g>
    <path d="M50 84h62" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity=".7"/>`,
  lanterns: `<circle cx="122" cy="20" r="8" fill="#fdf3d6"/><path d="M36 60h16l-2 16H38zM76 56h13l-2 13h-9zM112 62h17l-2 17h-13z" fill="#ffb45a"/>
    <path d="M44 82v8M82 75v8M120 85v8" stroke="#ffb45a" stroke-width="4" stroke-linecap="round" opacity=".5"/>
    <g fill="#fff"><circle cx="24" cy="14" r="1.2"/><circle cx="58" cy="22" r="1.2"/><circle cx="88" cy="10" r="1.2"/></g>`,
};
const STONE = `<path d="M14 70q16-30 34 4q12-20 26 3q9-13 18 2q6-8 11 1" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 7"/>
  <g fill="none" stroke="#fff" stroke-width="2.5" opacity=".85"><ellipse cx="48" cy="76" rx="13" ry="4"/><ellipse cx="74" cy="78" rx="10" ry="3"/><ellipse cx="92" cy="80" rx="7" ry="2.2"/></g>
  <g transform="rotate(-9 122 68)"><ellipse cx="122" cy="68" rx="20" ry="7" fill="#5d6d78"/><ellipse cx="121" cy="66" rx="13" ry="3" fill="#93a4af"/></g>`;

function picture(id, name = id, extra = EXTRAS[id]) {
  const [top, low, hills, water] = SKY[id];
  return `<svg viewBox="0 0 160 100" aria-hidden="true">
    <defs><linearGradient id="skip-${name}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".55" stop-color="${low}"/></linearGradient></defs>
    <rect width="160" height="100" fill="url(#skip-${name})"/>
    <path d="M0 48q22-18 42-6t40-8 38 6 40-10v30H0z" fill="${hills}"/>
    <rect y="54" width="160" height="46" fill="${water}"/>${extra}</svg>`;
}

const PAGE = `
  <button type="button" class="skip-stop">Stop</button>
  <ol class="skip-players"></ol>
  <div class="skip-flight" hidden>
    <p class="skip-count"><b>0</b> <span>bounces</span></p>
    <p class="skip-meters"></p>
    <p class="skip-advice" role="status"></p>
    <p class="skip-points"></p>
  </div>
  <div class="skip-ready" hidden>
    <div class="skip-top"><p class="skip-turn"></p><p class="skip-say" role="status"></p></div>
    <svg viewBox="-60 -60 120 120" aria-hidden="true">
      <circle r="46" class="glass"/>
      <path d="M-46 0h30M16 0h30M0-46v30M0 16v30" class="cross"/>
      <circle r="17" class="middle"/>
      <circle r="12" class="bubble"/>
      <circle r="53" class="track"/>
      <circle r="53" class="done" pathLength="1" transform="rotate(-90)"/>
    </svg>
  </div>
  <div class="panel skip-menu">
    <h2></h2>
    <div class="skip-how">
      <p>Your phone is the stone. Hold it <b>flat, screen up</b>, and point it at the lake.</p>
      <p>Keep still until it’s ready. Then pull back to one side and <b>flick across</b>, with either hand.</p>
      <p>A <b>gentle flick</b> is perfect. Harder only makes the stone wobble.</p>
    </div>
    <div class="skip-result" hidden></div>
    <p class="skip-safe"><b>Never let go of the phone.</b> Hold it tight, there’s no wrist strap. Keep clear of people and things.</p>
    <div class="bar skip-many" role="group" aria-label="Players">
      ${[1, 2, 3, 4].map((n) => `<button type="button" data-players="${n}" aria-pressed="${n === 1}">${plural(n, 'player')}</button>`).join('')}
    </div>
    <div class="skip-lakes">
      ${LAKES.map(({ id, name, text }) => `<button type="button" data-lake="${id}">${picture(id)}<strong>${name}</strong><span>${text}</span><em></em></button>`).join('')}
    </div>
    <div class="bar">
      <button type="button" class="primary skip-again" hidden></button>
      <button type="button" class="skip-other" hidden>Choose a lake</button>
      <button type="button" data-go="home">Home</button>
    </div>
  </div>`;

// --- What is said and played ------------------------------------------------

const TELL = {
  flat: 'Hold the phone flat, screen up',
  aim: 'Point at the lake',
  still: 'Hold still…',
  ready: 'Pull back, then flick across!',
};
const WHY_NOT = {
  soft: 'Too slow to throw it. Flick a little quicker.',
  sideways: 'Flick sideways, not up or down.',
  flat: 'Keep the phone flat, screen up.',
  still: 'Hold it flat and still to try again.',
};
const ENDED = { shore: 'All the way across!', rock: 'Clack! That was a rock.', reeds: 'It flew into the reeds.', plop: 'Plop.' };

// A buzz and a sound, because iPhones can't buzz.
const FEEL = {
  throw: [40, 'whiff'],
  lily: [35, 'lake-lily'],
  bell: [[20, 40, 60], 'lake-bell'],
  near: [0, 'lake-quack'],
  duck: [[30, 30, 30], 'lake-quack'],
  lantern: [40, 'lake-lantern'],
  allLit: [[40, 60, 40, 60, 90], 'win'],
  rock: [90, 'lake-rock'],
  shore: [[40, 60, 40, 60, 120], 'win'],
  skim: [[12, 110, 12], 'lake-tense'],
  save: [45, 'lake-lily'],
  sink: [20, 'lake-sink'],
  plop: [[70, 40, 30], 'lake-plop'],
  reeds: [30, 'lake-reeds'],
  over: [[40, 60, 40], 'win'],
  ready: [25, 'lake-ready'],
  unready: [[15, 50, 15], 'lake-unready'],
};

// The best throw on each lake. If the browser doesn't let it be kept, it lasts
// until the page closes.
function records() {
  let best = {};
  try { best = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* not allowed, or damaged */ }
  if (typeof best !== 'object' || Array.isArray(best)) best = {}; // damaged
  return {
    get: (lake) => (Number.isFinite(best[lake]?.bounces) && Number.isFinite(best[lake]?.meters) ? best[lake] : null),
    // Returns whether it's a new record.
    offer(lake, { bounces, meters }) {
      if (!bounces || !better({ bounces, meters }, this.get(lake))) return false;
      best[lake] = { bounces, meters };
      try { localStorage.setItem(STORE, JSON.stringify(best)); } catch { /* not allowed */ }
      return true;
    },
  };
}

// --- The game ---------------------------------------------------------------

export function createSkipping({ renderer, aim, fx, play, update, ready }) {
  const el = document.createElement('section');
  el.className = 'skipping';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const make = (tag, props) => Object.assign(document.createElement(tag), props);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = createSkippingView({ reduced });
  const game = new SkippingGame();
  const reader = new ThrowReader();
  const best = records();
  let players = 1;
  let open = false;
  let paused = false;  // nobody threw for a long time
  let passing = 0;     // seconds left to hand the phone over
  let waited = 0;      // seconds without a throw
  let wasReady = false;
  let note = null;     // why the stone isn't ready any more, for a moment
  let told = '';       // what the phone was last told
  let nextBird = 0;

  const playing = () => open && !paused && ['aim', 'fly', 'result'].includes(game.state);
  const feel = (name) => { const [buzz, sound] = FEEL[name]; fx(buzz, sound); play(sound); };

  // Tells the phone what its pad should say, and whether the cursor may move.
  function sync() {
    const now = JSON.stringify([playing(), api.phone]);
    if (now === told) return;
    told = now;
    update();
  }

  // --- Menus ----------------------------------------------------------------

  // `again` is the text of the big button after a game. Without it, there are lakes to choose.
  function showMenu(title, { result = [], again = '' } = {}) {
    $('.skip-menu h2').textContent = title;
    $('.skip-result').replaceChildren(...result);
    $('.skip-again').textContent = again;
    $('.skip-menu').classList.toggle('small', !!again);
    for (const sel of ['.skip-result', '.skip-again', '.skip-other']) $(sel).hidden = !again;
    for (const sel of ['.skip-how', '.skip-many', '.skip-lakes']) $(sel).hidden = !!again;
    for (const sel of ['.skip-ready', '.skip-flight', '.skip-players', '.skip-stop']) $(sel).hidden = true;
    $('.skip-menu').hidden = false;
    for (const btn of el.querySelectorAll('[data-lake]')) {
      const record = best.get(btn.dataset.lake);
      btn.querySelector('em').textContent = record ? `Best: ${plural(record.bounces, 'bounce')}, ${record.meters} m` : 'No throws yet';
    }
    sync();
  }

  function chooseLake() {
    game.state = 'menu';
    game.flight = null;
    paused = false;
    showMenu('Skipping Stones');
  }

  function showGame() {
    paused = false;
    waited = 0;
    $('.skip-menu').hidden = true;
    $('.skip-players').hidden = $('.skip-stop').hidden = false;
    sync();
  }

  function start(lake) {
    view.setLake(lake);
    view.clear();
    game.start(lake, players);
    showGame();
  }

  function showOver() {
    const top = game.best;
    const result = [];
    let title = plural(game.player.points, 'point');
    if (game.players.length > 1) {
      const [first, second] = game.ranking;
      title = first.points === second.points ? 'It’s a tie!' : `${first.name} wins!`;
      const list = make('ol');
      for (const player of game.ranking) {
        const row = make('li');
        row.style.setProperty('--player', PLAYER_COLORS[player.name]);
        row.append(make('span', { textContent: player.name }), make('span', { textContent: plural(player.points, 'point') }));
        list.append(row);
      }
      result.push(list);
    }
    result.push(make('p', { textContent: top.bounces ? `Best throw: ${plural(top.bounces, 'bounce')}, ${top.meters} m` : 'No stone bounced this time.' }));
    if (top.record) result.push(make('p', { className: 'skip-record', textContent: `That’s your best ever on ${game.lake.name}!` }));
    showMenu(title, { result, again: 'Play again' });
  }

  for (const btn of el.querySelectorAll('[data-players]')) {
    btn.addEventListener('click', () => {
      players = Number(btn.dataset.players);
      for (const other of el.querySelectorAll('[data-players]')) other.setAttribute('aria-pressed', other === btn);
    });
  }
  for (const btn of el.querySelectorAll('[data-lake]')) {
    const lake = LAKES.find(({ id }) => id === btn.dataset.lake);
    btn.addEventListener('click', () => start(lake));
    for (const type of ['pointerenter', 'focus']) btn.addEventListener(type, () => view.setLake(lake)); // a first look at it
  }
  $('.skip-again').addEventListener('click', () => {
    if (!paused) { start(game.lake); return; }
    reader.reset({ hold: reader.holdTime, hand: reader.hand });
    showGame();
  });
  $('.skip-other').addEventListener('click', chooseLake);
  $('.skip-stop').addEventListener('click', chooseLake);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && playing()) chooseLake(); });

  // --- During a game --------------------------------------------------------

  function showPlayers() {
    $('.skip-players').replaceChildren(...game.players.map((player) => {
      const chip = make('li', { className: player === game.player ? 'now' : '' });
      chip.style.setProperty('--player', PLAYER_COLORS[player.name]);
      const stones = make('i', { title: `${game.each - player.throws.length} stones left` });
      for (let i = 0; i < game.each; i++) stones.append(make('u', { className: i < player.throws.length ? 'used' : '' }));
      chip.append(make('span', { textContent: game.players.length > 1 ? player.name : 'Points' }), make('b', { textContent: player.points }), stones);
      return chip;
    }));
  }

  function newTurn({ pass }) {
    const { name, hand } = game.player;
    const friends = game.players.length > 1;
    passing = pass ? PASS_TIME : 0;
    waited = 0;
    note = null;
    reader.reset({ hold: friends ? 1 : 0.7, hand });
    $('.skip-flight').hidden = true;
    $('.skip-turn').textContent = !friends ? '' : pass ? `Pass the phone to ${name}` : `${name}’s turn`;
    $('.skip-ready').style.setProperty('--player', PLAYER_COLORS[name]);
    showPlayers();
  }

  function showFlight({ bounces, meters }) {
    $('.skip-count b').textContent = bounces;
    $('.skip-count span').textContent = bounces === 1 ? 'bounce' : 'bounces';
    $('.skip-meters').textContent = `${Math.floor(meters)} m`;
  }

  function showResult(result) {
    const { name, text } = advice(result.thrown);
    result.record = best.offer(game.lake.id, result);
    const lead = ENDED[result.why] ?? '';
    const fine = ['perfect', 'good'].includes(name);
    // A bad throw is always explained, even when it went far.
    $('.skip-advice').textContent = `${lead} ${fine && lead ? '' : text}`.trim();
    const record = result.record && result.bounces > 2 ? ' · Best throw yet!' : '';
    $('.skip-points').textContent = `+${plural(result.points, 'point')}${record}`;
    showPlayers();
  }

  function onEvent(event) {
    const { type, why } = event;
    view.show(event, game);
    if (type in FEEL) feel(type);
    if (type === 'end' && why in FEEL && !['rock', 'shore'].includes(why)) feel(why); // those two were heard already
    if (type === 'turn') newTurn(event);
    if (type === 'throw') {
      $('.skip-ready').hidden = true;
      $('.skip-flight').hidden = false;
      $('.skip-advice').textContent = $('.skip-points').textContent = '';
    }
    if (type === 'bounce') {
      const sound = `lake-skip${Math.min(SKIPS, Math.ceil(event.n / 2))}`;
      fx(Math.round(10 + Math.min(1, event.speed / 16) * 25), sound);
      play(sound);
    }
    if (type === 'skim') $('.skip-advice').textContent = 'Come on…';
    if (type === 'save') $('.skip-advice').textContent = 'Once more!';
    if (type === 'allLit') $('.skip-advice').textContent = 'Every lantern is lit!';
    if (type === 'result') showResult(event.result);
    if (type === 'over') showOver();
  }

  // Shows how flat and how still the phone is.
  function showReady(dt) {
    const on = game.state === 'aim';
    $('.skip-ready').hidden = !on;
    if (!on) return;
    const set = reader.state !== 'settle' && !passing;
    const { nose, bank } = reader.level;
    const far = Math.min(1, Math.hypot(nose, bank) / 45) * 34;
    const way = Math.atan2(bank, nose);
    // Like the bubble in a level, it goes to the side that is up.
    $('.bubble').setAttribute('transform', `translate(${(-Math.sin(way) * far).toFixed(1)} ${(-Math.cos(way) * far).toFixed(1)})`);
    $('.done').style.strokeDashoffset = 1 - (passing ? 0 : reader.hold);
    $('.skip-ready').classList.toggle('lefty', game.player.hand > 0);
    $('.skip-ready').classList.toggle('set', set);
    $('.skip-ready').classList.toggle('flat', reader.problem !== 'flat');
    if (note && (note.left -= dt) <= 0) note = null;
    const say = passing ? 'Hold it flat and still when you’re ready' : set ? TELL.ready : note?.text ?? TELL[reader.problem ?? 'still'];
    if ($('.skip-say').textContent !== say) $('.skip-say').textContent = say;
  }

  // A bird or a cricket now and then, while nothing flies.
  function birds(now) {
    if (now < nextBird) return;
    if (nextBird && game.state !== 'fly') play(game.lake.id === 'lanterns' ? 'lake-cricket' : 'lake-bird');
    nextBird = now + 5000 + Math.random() * 7000;
  }

  const api = {
    id: 'skipping',
    name: 'Skipping Stones',
    icon: picture('mirror', 'tile', STONE),
    css: '/skipping.css',
    el,
    get phone() {
      const turn = game.state === 'aim' && game.players.length > 1 ? `${game.player.name}’s turn` : 'Hold flat';
      const set = game.state === 'aim' && !passing && reader.state !== 'settle';
      return { title: set ? 'Flick!' : turn, help: 'Grip the phone tight and never let go.', pad: false };
    },
    playing,

    enter() {
      open = true;
      view.setLake(game.lake);
      chooseLake();
    },
    leave() {
      open = false;
      told = '';
      view.sleep();
    },

    motion(ms) {
      // Hidden pages draw no frames, so nobody would see the throw.
      if (!playing() || !ready() || document.hidden || game.state !== 'aim' || passing) return;
      const event = reader.update(aim.q, ms, aim.ref.heading);
      if (!event) return;
      if (event.type === 'throw') { game.throw(event); return; }
      feel(event.type);
      note = event.type === 'unready' ? { text: WHY_NOT[event.why], left: 2.6 } : null;
    },

    frame(dt, now) {
      const here = ready();
      if (here !== wasReady) {
        wasReady = here;
        reader.reset({ hold: reader.holdTime, hand: reader.hand });
      }
      if (!playing() || here) game.update(dt); // pauses while the phone is away
      game.takeEvents().forEach(onEvent);
      if (playing() && here && game.state === 'aim') {
        passing = Math.max(0, passing - dt);
        waited += dt;
        if (waited > GIVE_UP) { paused = true; showMenu('Still there?', { again: 'Keep playing' }); }
      }
      if (game.state === 'fly') showFlight(game.flight);
      if (playing()) showReady(dt);
      sync();
      birds(now);
      view.update(game, {
        quaternion: aim.sceneQuaternion(),
        heading: reader.past.at(-1)?.heading ?? 0,
        aim: reader.aim,
        ready: reader.state !== 'settle',
        passing: passing > 0,
        hand: game.player?.hand ?? 0,
      }, dt);
      renderer.render(view.scene, view.camera);
    },

    resize: view.resize,
  };
  return api;
}
