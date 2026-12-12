// Turns one thumb on the touch pad into actions: tap, hold, slide up or down
// to scroll, slide sideways for arrow keys. No page or network code in here.

const SLOP = 12;         // pixels a thumb may wobble and still count as a tap
const HOLD_MS = 230;     // resting this long presses the button down, to drag
const SCROLL_GAIN = 3;   // wheel units per pixel; 120 is one notch
const ARROW_STEP = 60;   // pixels of sideways slide per arrow key press
const GLIDE_MS = 325;    // how quickly the scroll after a flick dies down
const LIFT_MS = 100;     // lifting later than this after the last movement is not a flick
const FLICK = 0.35;      // pixels per ms needed to keep scrolling after lifting

export class Pad {
  // actions: touch(on), press(), release(), scroll(amount, sliding), arrow(name)
  constructor(actions, { later = setTimeout, cancel = clearTimeout } = {}) {
    Object.assign(this, { actions, later: later.bind(globalThis), cancel: cancel.bind(globalThis) });
    this.mode = null;    // null, 'touch', 'hold', 'scroll' or 'arrows'
    this.glide = null;
  }

  down(x, y, ms) {
    this.stopGlide();
    Object.assign(this, { mode: 'touch', x, y, ms, speed: 0 });
    this.actions.touch(true);
    this.timer = this.later(() => { this.mode = 'hold'; this.actions.press(); }, HOLD_MS);
  }

  move(x, y, ms) {
    if (this.mode === 'touch') {
      const [dx, dy] = [Math.abs(x - this.x), Math.abs(y - this.y)];
      if (Math.max(dx, dy) < SLOP) return;
      this.cancel(this.timer);
      this.mode = dy >= dx ? 'scroll' : 'arrows';
      Object.assign(this, { x, y, ms });
      if (this.mode === 'scroll') this.actions.scroll(0, true);
      return;
    }
    if (this.mode === 'scroll') {
      const dt = Math.max(1, ms - this.ms);
      const dy = y - this.y;
      this.speed += (dy / dt - this.speed) * Math.min(1, dt / 40);
      this.actions.scroll(dy * SCROLL_GAIN, true);
      Object.assign(this, { y, ms });
    }
    if (this.mode === 'arrows') {
      while (Math.abs(x - this.x) >= ARROW_STEP) {
        const way = Math.sign(x - this.x);
        this.actions.arrow(way > 0 ? 'right' : 'left');
        this.x += way * ARROW_STEP;
      }
    }
  }

  // `cancelled`: the system took the touch away, so it was not a tap or a flick.
  up(ms, cancelled = false) {
    const { mode } = this;
    if (!mode) return;
    this.cancel(this.timer);
    this.mode = null;
    if (mode === 'hold') this.actions.release();
    if (mode === 'touch' && !cancelled) { this.actions.press(); this.actions.release(); }
    this.actions.touch(false);
    // A thumb that stopped before lifting meant to stop.
    if (mode === 'scroll' && !cancelled && ms - this.ms < LIFT_MS && Math.abs(this.speed) > FLICK) this.startGlide(this.speed);
  }

  startGlide(speed) {
    const step = 16;
    const tick = () => {
      speed *= Math.exp(-step / GLIDE_MS);
      this.actions.scroll(speed * step * SCROLL_GAIN, false);
      this.glide = Math.abs(speed) > 0.03 ? this.later(tick, step) : null;
    };
    this.glide = this.later(tick, step);
  }

  stopGlide() {
    if (this.glide !== null) this.cancel(this.glide);
    this.glide = null;
  }
}
