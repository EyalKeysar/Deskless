// Live Wire on the PC page: its menus, words and sounds. games.js says what it gets and gives.
// The tip follows the cursor, which the phone moves as usual, so a round never stops
// the phone from moving it: playing() is always false.
import { BestTimes, LiveWire } from './live-wire.js';
import { COURSES } from './live-wire-courses.js';
import { courseIcon, createLiveWireView } from './live-wire-view.js';

const ICON = `<svg viewBox="0 0 160 100" aria-hidden="true">
  <rect width="160" height="100" fill="#14404f"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M26 74h44c24 0 14-46 38-46h26" stroke="#ffb52e" stroke-width="31"/>
    <path d="M26 74h44c24 0 14-46 38-46h26" stroke="#071b23" stroke-width="25"/>
    <path d="M85 54l29 38" stroke="#e2eef2" stroke-width="4"/>
    <path d="M85 53l-7-4 1-6-8-3" stroke="#a8ecff" stroke-width="2.5"/>
  </g>
  <circle cx="26" cy="74" r="7" fill="#6fe3ff"/>
  <circle cx="134" cy="28" r="7" fill="#3fe0a1"/>
  <circle cx="85" cy="53" r="6" fill="#fff"/>
</svg>`;

const PAGE = `
  <canvas class="wire-board"></canvas>
  <p class="wire-call" role="status"></p>
  <div class="wire-top">
    <button type="button" data-do="courses">Courses</button>
    <p><b class="wire-name"></b><span class="wire-best"></span></p>
    <strong class="wire-time"></strong>
  </div>
  <div class="wire-menu">
    <h1>Live Wire</h1>
    <p>Put the tip on START to switch the power on, then follow the path to GOAL before the fuse burns down. Don’t touch the glowing walls.</p>
    <div class="wire-courses"></div>
    <div class="bar"><button type="button" data-go="home">Home</button></div>
  </div>
  <div class="panel wire-won" hidden>
    <h2></h2>
    <p></p>
    <div class="bar">
      <button type="button" class="primary" data-do="next">Next course</button>
      <button type="button" data-do="again">Play again</button>
      <button type="button" data-do="courses">Courses</button>
    </div>
  </div>`;

const STOPPED = {
  left: 'The cursor left the page',
  size: 'The window changed size',
  center: 'Re-centered',
};
const FAILED = { wall: 'Zap!', obstacle: 'Zap!', time: 'Out of time!' };
const seconds = (time) => `${time.toFixed(2)} s`;

export function createLiveWire({ fx, play, ready }) {
  const el = document.createElement('section');
  el.className = 'wire';
  el.innerHTML = PAGE;
  const $ = (sel) => el.querySelector(sel);
  const board = $('.wire-board');
  const wire = new LiveWire();
  const bestTimes = new BestTimes(() => localStorage);
  const view = createLiveWireView(board);

  let open = null;     // while the game is open: stops its page listeners when it closes
  let size = [0, 0];   // of the window
  let last = 0;        // the time of the last frame
  let callTimer = 0;
  let wonTimer = 0;

  function call(text, ms) {
    $('.wire-call').textContent = text;
    $('.wire-call').classList.add('on');
    clearTimeout(callTimer);
    callTimer = setTimeout(() => $('.wire-call').classList.remove('on'), ms);
  }

  function hush() {
    clearTimeout(callTimer);
    clearTimeout(wonTimer);
    $('.wire-call').classList.remove('on');
  }

  function showCourses() {
    leaveCourse();
    $('.wire-courses').replaceChildren(...COURSES.map((course) => {
      const btn = document.createElement('button');
      const best = bestTimes.get(course.id);
      btn.type = 'button';
      btn.innerHTML = `${courseIcon(course)}<b>${course.name}</b><span>${best ? `Best: ${seconds(best)}` : 'Not finished yet'}</span>`; // all from our own files
      btn.addEventListener('click', () => playCourse(course));
      return btn;
    }));
    $('.wire-menu').hidden = false;
  }

  function leaveCourse() {
    wire.quit();
    view.show(null);
    $('.wire-won').hidden = true;
    board.classList.remove('playing');
    hush();
  }

  function playCourse(course) {
    hush();
    wire.play(course);
    view.show(wire.course);
    const best = bestTimes.get(course.id);
    $('.wire-name').textContent = course.name;
    $('.wire-best').textContent = best ? `Best: ${seconds(best)}` : `${course.limit} seconds`;
    $('.wire-menu').hidden = $('.wire-won').hidden = true;
    board.classList.add('playing');
    if (view.scale < 0.5) call('A bigger window makes this easier', 2500);
  }

  function showWon(time) {
    const { id } = wire.course;
    const before = bestTimes.get(id);
    const isBest = bestTimes.add(id, time);
    const final = id === COURSES.at(-1).id;
    $('.wire-won h2').textContent = isBest && before ? 'New best time!' : final ? 'You beat the last course!' : 'You made it!';
    $('.wire-won p').textContent = `${seconds(time)}, with ${seconds(wire.left)} left on the fuse.${before ? ` ${isBest ? 'Your best was' : 'Your best is'} ${seconds(before)}.` : ''}`;
    $('.wire-best').textContent = `Best: ${seconds(bestTimes.get(id))}`;
    $('[data-do=next]').hidden = final;
    board.classList.remove('playing');
    // Let the win show before the panel covers it.
    wonTimer = setTimeout(() => { $('.wire-won').hidden = false; }, 1100);
  }

  // The board takes the whole window, so it only has pixels while the game is open.
  function fit() {
    if (open) view.resize(...size, Math.min(devicePixelRatio, 2));
    else board.width = board.height = 0;
  }

  const course = (step) => COURSES[COURSES.findIndex((c) => c.id === wire.course.id) + step];
  const actions = { courses: showCourses, again: () => playCourse(course(0)), next: () => playCourse(course(1)) };
  for (const btn of el.querySelectorAll('[data-do]')) btn.addEventListener('click', () => actions[btn.dataset.do]());
  board.addEventListener('contextmenu', (e) => e.preventDefault());

  function followCursor(e) {
    if (!ready()) return; // the pairing or centering card covers the page
    const all = e.getCoalescedEvents?.() ?? [];
    for (const { clientX, clientY } of all.length ? all : [e]) wire.move(...view.toBoard(clientX, clientY));
  }

  function onEvent(event) {
    const both = (buzz, sound) => { fx(buzz, sound); play(sound); };
    if (event.type === 'armed') both(15, 'wire-charge');
    if (event.type === 'close') both(8, 'wire-crackle');
    if (event.type === 'tick') both(12, 'wire-tick');
    if (event.type === 'start') hush();
    if (event.type === 'lost' && STOPPED[event.why]) call(`${STOPPED[event.why]}. Go back to START`, 1800);
    if (event.type === 'failed') {
      both([120, 40, 60], 'wire-zap');
      view.fail(event);
      call(`${FAILED[event.why]} You got ${Math.round(event.progress * 100)}% of the way`, 1500);
    }
    if (event.type === 'won') {
      both([40, 60, 40, 60, 160], 'wire-finish');
      view.win(wire.tip);
      showWon(event.time);
    }
  }

  function showTime() {
    const time = $('.wire-time');
    const text = wire.left.toFixed(1);
    if (time.textContent === text) return;
    time.textContent = text;
    time.classList.toggle('hurry', wire.state === 'running' && wire.left <= 10);
  }

  return {
    id: 'wire',
    name: 'Live Wire',
    icon: ICON,
    css: '/live-wire.css',
    el,
    phone: null, // the pad clicks as usual
    playing: () => false,

    enter() {
      open = new AbortController();
      const { signal } = open;
      addEventListener('pointermove', followCursor, { signal });
      document.documentElement.addEventListener('pointerleave', (e) => { followCursor(e); wire.lift('left'); }, { signal });
      document.addEventListener('visibilitychange', () => { if (document.hidden) wire.lift('left'); }, { signal });
      last = performance.now();
      fit();
      showCourses();
    },

    leave() {
      open?.abort();
      open = null;
      leaveCourse();
      fit();
    },

    button(key, down) {
      if (down && key === 'center') wire.lift('center'); // the cursor is about to jump
    },

    frame(dt, now) {
      if (!ready()) wire.lift('phone'); // what covers the page says why
      wire.update(Math.min(0.25, Math.max(0, (now - last) / 1000))); // the real time, so a slow PC doesn't slow the clock
      last = now;
      wire.takeEvents().forEach(onEvent);
      showTime();
      view.draw(wire, now, dt);
    },

    resize(width, height) {
      size = [width, height];
      fit();
      wire.lift('size');
    },
  };
}
