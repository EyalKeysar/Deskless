// Decides what the phone does to the PC: where the cursor goes, what each
// button presses, zoom and typing. `input` does the actual work (windows-input.js).
//
// Two kinds of positions, the same until you zoom in:
//   glass    where something appears on the physical monitors, in pixels
//   desktop  where it is for Windows, which is what the cursor uses
import { Aim } from './public/shared/motion.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const STEADY = 0.016;      // how far (of the screen width) a pressed pointer must move to start a drag
const STEADY_AFTER = 350;  // ms after a press that the pointer stays put, so double-clicks land
const TAKE_BACK = 0.04;    // how far the phone must move to take over from the real mouse
const GLIDE = 120;         // ms to blend from where the cursor is to where the phone points
const REPEAT_DELAY = 350;
const REPEAT_EVERY = { left: 130, right: 130, backspace: 60 };
const MAX_ZOOM = 6;
const BARELY_ZOOMED = 1.12; // letting go below this means no zoom
const ZOOM_TIME = 70;      // ms, how quickly the picture settles at a new zoom
const SLOW = 0.2;          // pointer speed with the Slow button on, as part of the normal speed
const TYPING_STILL = 1500; // ms after a key press that the phone's shaking is ignored
const MAX_DELETE = 500;
const MAX_SCROLL = 2400;   // per message, 20 wheel notches

// Pointing this many degrees past an outer edge means the phone was put down or
// turned away, not pushed against the edge. Phones mostly get lowered.
const AWAY = { right: 70, up: 35 };
const BACK = 3;            // degrees inside the edge that end a push

const within = (area, p) => ({ x: clamp(p.x, area.left, area.right), y: clamp(p.y, area.top, area.bottom) });

// Only the words and the one switch the phone's pad needs, kept short.
export function padText(game) {
  if (!game || typeof game !== 'object') return null;
  const words = (s) => (typeof s === 'string' ? s.slice(0, 120) : undefined);
  return { title: words(game.title), help: words(game.help), pad: game.pad === true };
}

export class RemoteControl {
  constructor(input, { spread = 18, onState = () => {}, now = () => performance.now() } = {}) {
    Object.assign(this, { input, onState, now });
    this.aim = new Aim(spread);
    this.playing = false;  // a swing game is on: leave the PC's cursor alone
    this.game = null;      // what the phone's pad says and does in that game, if it's not the usual
    this.paused = false;
    this.typedAt = -Infinity;
    this.zoom = { level: 1, goal: 1, x: 0, y: 0, area: null }; // area: the monitor zoomed into
    this.held = new Set(); // mouse buttons we are holding down
    this.repeat = null;
    this.forget();
  }

  get state() {
    return { t: 'state', ref: this.aim.ref, paused: this.paused, playing: this.playing, game: this.game, slow: this.aim.slow < 1, spread: this.aim.spread, zoom: Math.round(this.zoom.goal * 10) / 10 };
  }

  get active() { return this.aim.centered && !this.paused && !this.playing; }

  // Drops everything remembered about the cursor and lets go of all buttons.
  forget() {
    for (const name of this.held) this.input.button(name, false);
    this.held.clear();
    clearTimeout(this.repeat);
    this.recent = [];     // places we put the cursor lately
    this.target = null;   // where the phone points, on the glass
    this.offset = { x: 0, y: 0 };
    this.steady = null;
    this.yielded = null;  // set while someone uses the real mouse
    this.push = null;     // set while the cursor is pushed against an outer edge
    this.aim.slow = 1;
    this.last = this.now();
  }

  // Leaves the PC as if the phone had never been there.
  letGo() {
    this.forget();
    this.resetZoom();
  }

  // A different phone page has its own idea of "forward", so it must be centered again.
  newPhone() {
    this.letGo();
    this.aim.q = null;
    this.aim.ref = null;
    this.paused = false;
    this.onState();
  }

  // Another phone takes over the real cursor, keeping its own idea of "forward".
  useAim(aim) {
    this.aim = aim;
    this.paused = false;
    this.letGo();
    this.onState();
  }

  setPlaying(playing, game = null) {
    const next = playing ? padText(game) : null;
    if (playing === this.playing && JSON.stringify(next) === JSON.stringify(this.game)) return;
    this.playing = playing;
    this.game = next;
    this.letGo();
    this.onState();
  }

  // --- Zoom -----------------------------------------------------------------

  toGlass(p) { return { x: (p.x - this.zoom.x) * this.zoom.level, y: (p.y - this.zoom.y) * this.zoom.level }; }
  toDesktop(p) { return { x: this.zoom.x + p.x / this.zoom.level, y: this.zoom.y + p.y / this.zoom.level }; }

  // Shows the picture at this zoom, sliding it back if it would leave the monitor.
  show(level, x, y) {
    const { area } = this.zoom;
    const slack = 1 - 1 / level;
    const next = { x: clamp(x, area.left * slack, (area.right + 1) * slack), y: clamp(y, area.top * slack, (area.bottom + 1) * slack) };
    if (level === this.zoom.level && next.x === this.zoom.x && next.y === this.zoom.y) return;
    if (!this.input.zoom(level, next.x, next.y)) { this.resetZoom(); return; }
    Object.assign(this.zoom, next, { level });
  }

  setZoom(goal) {
    const before = this.state.zoom;
    if (goal > 1) {
      const pos = this.input.position();
      this.zoom.area ??= this.input.monitorAt(pos.x, pos.y);
    }
    this.zoom.goal = goal;
    if (this.state.zoom !== before) this.onState();
  }

  // A thumb sliding sideways from Re-center. `by` is the natural log of the change, so
  // equal slides feel equal at any zoom.
  onZoom(by) {
    if (!this.active) return;
    this.holdStill(true);
    this.setZoom(clamp(this.zoom.goal * Math.exp(clamp(by, -2, 2)), 1, MAX_ZOOM));
  }

  resetZoom() {
    const changed = this.zoom.goal !== 1;
    if (this.zoom.level !== 1) this.input.zoom(1, 0, 0);
    this.zoom = { level: 1, goal: 1, x: 0, y: 0, area: null };
    if (changed) this.onState();
  }

  // Eases toward the chosen zoom, keeping the spot under the cursor in place.
  stepZoom(elapsed, pos) {
    const { level, goal, area } = this.zoom;
    if (level === goal) return;
    const spot = within(area, this.toGlass(pos));
    let next = level + (goal - level) * (1 - Math.exp(-elapsed / ZOOM_TIME));
    if (Math.abs(goal - next) < 0.01) next = goal;
    this.show(next, pos.x - spot.x / next, pos.y - spot.y / next);
    if (this.zoom.level === 1 && goal === 1) this.zoom.area = null;
  }

  // When the real mouse leaves the zoomed picture, slide the picture along.
  followMouse(pos) {
    if (this.zoom.level === 1) return;
    this.zoom.area = this.input.monitorAt(pos.x, pos.y);
    const seen = this.toGlass(pos);
    const spot = within(this.zoom.area, seen);
    if (distance(spot, seen) < 1) return;
    this.show(this.zoom.level, pos.x - spot.x / this.zoom.level, pos.y - spot.y / this.zoom.level);
  }

  // --- Screen edges ---------------------------------------------------------

  // Like a mouse: whatever the phone moves past an outer edge is taken up at
  // once, so the cursor leaves the edge as soon as the phone turns back.
  // Returns how far past it went, in pixels.
  pushEdge(main) {
    const { aim } = this;
    const spot = aim.spotAt(aim.right, aim.up);
    const raw = { x: spot.x * main.w, y: spot.y * main.h };
    const area = this.zoom.area ?? this.input.monitorAt(Math.round(raw.x), Math.round(raw.y));
    const edge = within(area, raw);
    const at = aim.anglesTo(edge.x / main.w, edge.y / main.h);
    const past = { right: raw.x === edge.x ? 0 : aim.right - at.right, up: raw.y === edge.y ? 0 : aim.up - at.up };
    const none = { x: 0, y: 0 };

    if (!past.right && !past.up) {
      if (!this.push) return none;
      const inner = (low, high, value) => Math.min(value - low, high - value);
      const [from, to] = [aim.anglesTo(area.left / main.w, area.bottom / main.h), aim.anglesTo(area.right / main.w, area.top / main.h)];
      const inside = Math.min(this.push.right ? inner(from.right, to.right, aim.right) : Infinity, this.push.up ? inner(from.up, to.up, aim.up) : Infinity);
      if (this.push.away || inside > BACK) {
        this.push = null;
        this.onState(); // the center may have moved
      }
      return none;
    }

    const push = this.push ??= { center: aim.ref, right: 0, up: 0, away: false };
    if (push.away) return none;
    push.right += past.right;
    push.up += past.up;
    if (Math.abs(push.right) > AWAY.right || Math.abs(push.up) > AWAY.up) {
      push.away = true;
      aim.ref = push.center; // put it back, so picking the phone up again feels the same
      return none;
    }
    aim.shiftCenter(past.right, past.up);
    return { x: raw.x - edge.x, y: raw.y - edge.y };
  }

  // --- Cursor ---------------------------------------------------------------

  glideFrom(pos) {
    const from = this.toGlass(pos);
    this.offset = { x: this.target.x - from.x, y: this.target.y - from.y };
  }

  onMotion(q, ms) {
    const main = this.input.mainScreen();
    this.aim.aspect = main.w / main.h;
    this.aim.update(q, ms);
    if (!this.active) return;

    const now = this.now();
    const elapsed = now - this.last;
    const drift = 1 - Math.exp(-elapsed / 2000);
    this.last = now;

    const pos = this.input.position();
    this.stepZoom(elapsed, pos);

    // The main monitor is the one to aim at, and pointing past its edge reaches
    // the others. While zoomed, pointing stays on the monitor being zoomed.
    const raw = { x: this.aim.x * main.w, y: this.aim.y * main.h };
    const area = this.zoom.area ?? this.input.monitorAt(Math.round(raw.x), Math.round(raw.y));
    const first = !this.target;
    const target = this.target = within(area, raw);
    if (first) this.glideFrom(pos);

    // If the cursor isn't where we left it, someone moved the real mouse. Let
    // them, until the phone clearly moves. A phone lying still never takes over.
    // Nor does putting the phone back in position after typing.
    const moved = this.recent.length && !this.recent.some((r) => distance(r, pos) <= 3);
    if (moved || now - this.typedAt < TYPING_STILL) {
      this.yielded = { ...target };
      this.steady = null;
      this.recent = [];
    }
    if (this.yielded) {
      this.followMouse(pos);
      if (distance(target, this.yielded) < TAKE_BACK * main.w) {
        this.yielded.x += (target.x - this.yielded.x) * drift;
        this.yielded.y += (target.y - this.yielded.y) * drift;
        return;
      }
      this.yielded = null;
      this.glideFrom(pos);
    }

    // Tapping the phone shakes it, so hold the cursor still around a press.
    if (this.steady) {
      const shaken = distance(target, this.steady.target) > STEADY * main.w * this.aim.slow;
      if ((!shaken || this.steady.firm) && now < this.steady.until) return;
      this.steady = null;
      this.glideFrom(pos);
    }

    const past = this.pushEdge(main);
    if (this.zoom.level > 1) this.show(this.zoom.level, this.zoom.x + past.x, this.zoom.y + past.y); // slides the view

    const fade = Math.exp(-elapsed / GLIDE);
    this.offset.x *= fade;
    this.offset.y *= fade;
    const spot = this.toDesktop({ x: target.x - this.offset.x, y: target.y - this.offset.y });
    const near = within(this.zoom.area ?? this.input.monitorAt(Math.round(spot.x), Math.round(spot.y)), spot);
    const to = { x: Math.round(near.x), y: Math.round(near.y) };
    this.recent = [...this.recent, pos, to].slice(-6); // Windows may apply a move slightly later
    if (to.x !== pos.x || to.y !== pos.y) this.input.move(to.x, to.y);
  }

  center() {
    if (!this.aim.center()) return;
    this.paused = false;
    this.forget();
    this.onState();
  }

  setSpread(spread) {
    this.aim.spread = clamp(spread, 8, 34);
    this.onState();
  }

  // Slows the pointer down for small targets, until it's turned off or the next click.
  setSlow(on) {
    if (on === this.aim.slow < 1) return;
    this.aim.slow = on ? SLOW : 1;
    this.onState();
  }

  // --- Typing ---------------------------------------------------------------

  // Deletes some characters before the text caret, then types the new ones.
  onText(remove, text) {
    if (this.paused || this.playing) return;
    this.typedAt = this.now();
    for (let i = Math.min(remove, MAX_DELETE); i > 0; i--) this.input.tap('backspace');
    text.split('\n').forEach((line, i) => {
      if (i) this.input.tap('enter');
      this.input.type(line);
    });
  }

  // --- Touch pad ------------------------------------------------------------

  // A thumb on a touch zone tilts the phone, so the cursor waits where it is. It
  // waits firmly while sliding, or scrolling would wander to another window.
  holdStill(firm) {
    if (this.target) this.steady = { target: { ...(this.steady?.target ?? this.target) }, until: Infinity, firm };
  }

  onTouch(down, firm = false) {
    if (!this.active) return;
    if (down) this.holdStill(firm);
    else {
      if (this.steady) Object.assign(this.steady, { until: this.now() + STEADY_AFTER, firm: false });
      if (this.zoom.goal < BARELY_ZOOMED) this.setZoom(1);
    }
  }

  // `sliding` is false for the glide after the thumb has lifted off.
  onScroll(amount, sliding) {
    if (!this.active) return;
    if (sliding) this.holdStill(true);
    const rounded = Math.round(clamp(amount, -MAX_SCROLL, MAX_SCROLL));
    if (rounded) this.input.scroll(rounded);
  }

  // --- Buttons --------------------------------------------------------------

  onButton(key, down) {
    if (!down) { this.release(key); return; }
    if (key === 'center' || (key === 'a' && !this.aim.centered)) { this.center(); return; }
    if (key === 'pause' && this.aim.centered) {
      this.paused = !this.paused;
      this.letGo();
      this.onState();
      return;
    }
    // The speed is a setting, so it can also be changed while paused or before centering.
    if (key === 'plus') this.setSpread(this.aim.spread - 2);
    if (key === 'minus') this.setSpread(this.aim.spread + 2);
    if (this.paused || this.playing) return;
    if (['enter', 'tab', 'escape'].includes(key)) { this.typedAt = this.now(); this.input.tap(key); }
    if (['volumeup', 'volumedown', 'mute', 'play', 'next', 'previous'].includes(key)) this.input.tap(key);
    if (key in REPEAT_EVERY) this.startRepeat(key);
    if (key === 'back') this.input.back();
    if (key === 'windows') {
      this.setZoom(1); // to see all of them
      this.input.showWindows();
    }
    if (!this.active) return;
    if (key === 'a') this.hold('left');
    if (key === 'b') this.hold('right');
    if (key === 'home') this.input.tap('windows');
    if (key === 'slow') this.setSlow(this.aim.slow === 1);
  }

  hold(name) {
    if (this.held.has(name)) return;
    this.holdStill(false);
    this.held.add(name);
    this.input.button(name, true);
  }

  release(key) {
    const name = { a: 'left', b: 'right' }[key];
    if (this.held.delete(name)) {
      this.input.button(name, false);
      if (this.steady) this.steady.until = this.now() + STEADY_AFTER;
      if (key === 'a') this.setSlow(false); // after a drag too, so it ends as precisely as it began
    }
    if (key === this.repeatKey) { clearTimeout(this.repeat); this.repeatKey = null; }
  }

  startRepeat(key) {
    const act = () => this.input.tap(key);
    clearTimeout(this.repeat);
    this.repeatKey = key;
    act();
    const again = () => { act(); this.repeat = setTimeout(again, REPEAT_EVERY[key]); };
    this.repeat = setTimeout(again, REPEAT_DELAY);
  }
}
