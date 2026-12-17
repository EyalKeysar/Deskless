// Turns phone orientation into a screen pointer and into swings.
//
// Orientation arrives as a quaternion [x, y, z, w] that rotates phone
// directions (x right, y top edge, z out of the screen) into room directions
// (z up). "Forward" in the room is wherever the phone pointed when centered.

const DEG = Math.PI / 180;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function rotate([x, y, z, w], [vx, vy, vz]) {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [
    vx + w * tx + y * tz - z * ty,
    vy + w * ty + z * tx - x * tz,
    vz + w * tz + x * ty - y * tx,
  ];
}

export function multiply([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

// Heading is clockwise seen from above, so turning right is positive.
function aimAngles(q) {
  const f = rotate(q, [0, 1, 0]);
  const heading = Math.atan2(f[0], f[1]);
  const pitch = Math.asin(clamp(f[2], -1, 1));
  const right = [Math.cos(heading), -Math.sin(heading), 0];
  const up = [right[1] * f[2], -right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
  const side = rotate(q, [1, 0, 0]);
  return { heading, pitch, roll: Math.atan2(dot(side, up), dot(side, right)) };
}

// One Euro filter: smooths hand tremor when slow, stays quick when fast.
export class Smoother {
  constructor(minCutoff = 1.6, beta = 9) { Object.assign(this, { minCutoff, beta }); this.reset(); }
  reset() { this.value = null; this.speed = 0; }
  next(raw, dt) {
    if (this.value === null) { this.value = raw; return raw; }
    const gain = (cutoff) => 1 - Math.exp(-2 * Math.PI * cutoff * dt);
    this.speed += ((raw - this.value) / dt - this.speed) * gain(1);
    this.value += (raw - this.value) * gain(this.minCutoff + this.beta * Math.abs(this.speed));
    return this.value;
  }
}

// After slowing down, the cursor is no longer where the phone points. Quick
// movements make up for that a little at a time, too little to notice.
const CATCH_UP = 0.2;        // degrees made up per degree turned
const CATCH_UP_SPEED = 0.25; // screens per second. Slower than this may be a shaking hand

// Pointer position: x and y run from 0 to 1 across the screen, and go beyond
// that when the phone points past an edge.
export class Aim {
  constructor(spread = 18) {
    this.spread = spread; // degrees from screen center to its left or right edge
    this.slow = 1;        // below 1 the pointer moves by only this part of the phone's turn
    this.aspect = 16 / 9;
    this.q = null;
    this.ref = null;      // the center, and how far slowing down has moved it
    this.seen = null;     // the phone's last heading and pitch
    this.x = this.y = 0.5;
    this.roll = 0;
    this.fx = new Smoother();
    this.fy = new Smoother();
    this.last = 0;
  }

  get centered() { return this.ref !== null; }

  center() {
    if (!this.q) return false;
    const { heading, pitch } = aimAngles(this.q);
    this.ref = { heading, pitch, slipRight: 0, slipUp: 0 };
    this.fx.reset();
    this.fy.reset();
    this.x = this.y = 0.5;
    return true;
  }

  update(q, ms) {
    this.q = q;
    const dt = clamp((ms - this.last) / 1000, 0.001, 0.1);
    this.last = ms;
    const { heading, pitch, roll } = aimAngles(q);
    const before = this.seen ?? { heading, pitch };
    this.seen = { heading, pitch };
    if (!this.ref) return;
    this.slip(wrap(heading - before.heading) / DEG, (pitch - before.pitch) / DEG);
    this.right = wrap(heading - this.ref.heading) / DEG; // degrees from the center
    this.up = (pitch - this.ref.pitch) / DEG;
    const spot = this.spotAt(this.right, this.up);
    this.x = this.fx.next(spot.x, dt);
    this.y = this.fy.next(spot.y, dt);
    this.roll = roll;
  }

  // The screen position that a direction, in degrees from the center, points at.
  spotAt(right, up) {
    const edge = Math.tan(this.spread * DEG);
    const slope = (degrees) => Math.tan(clamp(degrees, -80, 80) * DEG) / (2 * edge);
    return { x: 0.5 + slope(right), y: 0.5 - slope(up) * this.aspect };
  }

  // The reverse of spotAt.
  anglesTo(x, y) {
    const edge = Math.tan(this.spread * DEG);
    return { right: Math.atan((x - 0.5) * 2 * edge) / DEG, up: Math.atan(((0.5 - y) * 2 * edge) / this.aspect) / DEG };
  }

  // Moves the center by some degrees.
  shiftCenter(right, up) {
    this.ref = { ...this.ref, heading: this.ref.heading + right * DEG, pitch: this.ref.pitch + up * DEG };
  }

  // While slowed down, the center follows the phone most of the way. Takes how
  // far the phone just turned, in degrees.
  slip(right, up) {
    const { slipRight, slipUp } = this.ref;
    let by;
    if (this.slow < 1) {
      by = { right: right * (1 - this.slow), up: up * (1 - this.slow) };
    } else {
      const left = Math.hypot(slipRight, slipUp);
      if (!left || Math.hypot(this.fx.speed, this.fy.speed) < CATCH_UP_SPEED) return;
      const part = Math.min(1, CATCH_UP * Math.hypot(right, up) / left);
      by = { right: -slipRight * part, up: -slipUp * part };
    }
    this.shiftCenter(by.right, by.up);
    this.ref.slipRight += by.right;
    this.ref.slipUp += by.up;
  }

  // Phone orientation for the 3D scene (x right, y up, z toward the viewer).
  sceneQuaternion() {
    if (!this.q) return [-Math.SQRT1_2, 0, 0, Math.SQRT1_2];
    const h = (this.ref?.heading ?? aimAngles(this.q).heading) / 2;
    return multiply([-Math.SQRT1_2, 0, 0, Math.SQRT1_2], multiply([0, 0, Math.sin(h), Math.cos(h)], this.q));
  }
}

// Detects swings from how fast the tip of the phone sweeps through the air.
// Twisting the wrist alone doesn't move the tip, so it doesn't count.
export class SwingDetector {
  constructor({ start = 260, full = 1100, cooldown = 350 } = {}) {
    Object.assign(this, { start, full, cooldown });
    this.tip = null;
    this.ms = 0;
    this.speed = 0;    // degrees per second
    this.began = null; // time the current swing passed the start speed
    this.peak = 0;
    this.quietUntil = 0;
  }

  // Returns { strength: 0..1, speed } at the fastest moment of a swing, else null.
  update(q, ms) {
    const tip = rotate(q, [0, 1, 0]);
    const dt = (ms - this.ms) / 1000;
    const previous = this.tip;
    if (previous && dt < 0.004) return null; // readings bunched together give wild speeds
    this.tip = tip;
    this.ms = ms;
    if (!previous || dt > 0.2) { this.speed = 0; this.began = null; return null; }

    const c = [
      previous[1] * tip[2] - previous[2] * tip[1],
      previous[2] * tip[0] - previous[0] * tip[2],
      previous[0] * tip[1] - previous[1] * tip[0],
    ];
    const raw = Math.atan2(Math.hypot(...c), dot(previous, tip)) / DEG / dt;
    this.speed += (raw - this.speed) * 0.6;

    if (this.began === null) {
      if (this.speed < this.start || ms < this.quietUntil) return null;
      this.began = ms;
      this.peak = 0;
    }
    this.peak = Math.max(this.peak, this.speed);
    if (this.speed > this.peak * 0.9 && ms - this.began < 140) return null;

    this.began = null;
    this.quietUntil = ms + this.cooldown;
    return { speed: this.peak, strength: clamp((this.peak - this.start) / (this.full - this.start), 0, 1) };
  }
}
