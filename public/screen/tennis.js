// Tennis rules and ball flight, with no drawing. Distances are in meters:
// x to the right, y up, z toward the player. The net is at z = 0.

export const COURT = { half: 4, playerZ: 9, cpuZ: -9, net: 0.95 };
export const WIN_SCORE = 5;

const CONTACT_HEIGHT = 1;
const BOUNCE_AT = 0.72;      // fraction of the flight when the ball lands
const WINDOW = 0.22;         // seconds early or late that still hits the ball
const WHIFF_WINDOW = 0.5;    // earlier than this is a practice swing
const LAG = 0.05;            // sensor, Wi-Fi and swing detection delay to forgive
const PAUSE = 1.6;           // seconds between points

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export class Tennis {
  constructor(random = Math.random) {
    this.random = random;
    this.events = [];
    this.reset();
  }

  reset() {
    this.state = 'ready'; // ready -> wait -> incoming <-> outgoing -> wait ... -> over
    this.score = { you: 0, cpu: 0 };
    this.rally = 0;
    this.best = 0;
    this.leg = null;
    this.playerX = 0;
    this.cpuX = 0;
  }

  start() {
    this.reset();
    this.wait(1.2);
  }

  wait(seconds) {
    this.state = 'wait';
    this.timer = seconds;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  takeEvents() { return this.events.splice(0); }

  sendToPlayer(fromX) {
    this.state = 'incoming';
    this.leg = {
      from: fromX, to: lerp(-2.6, 2.6, this.random()),
      z0: COURT.cpuZ, z1: COURT.playerZ,
      duration: Math.max(0.95, 1.6 - this.rally * 0.05),
      t: 0, bounced: false, whiffed: false,
    };
  }

  // The player swung. strength is 0..1.
  swing(strength) {
    if (this.state !== 'incoming' || this.leg.whiffed) return;
    const error = this.leg.t - LAG - this.leg.duration; // negative is early
    if (error < -WHIFF_WINDOW) return;
    if (Math.abs(error) > WINDOW) {
      this.leg.whiffed = true;
      this.emit('whiff', { timing: error < 0 ? 'early' : 'late' });
      return;
    }
    this.rally++;
    this.best = Math.max(this.best, this.rally);
    // Early swings pull the ball left, late ones push it right, very bad ones go out.
    const to = (error / WINDOW) * COURT.half * 1.2;
    const at = this.ball();
    this.state = 'outgoing';
    this.leg = {
      from: at.x, to, z0: at.z, z1: COURT.cpuZ,
      duration: lerp(1.35, 0.75, strength),
      t: 0, bounced: false, strength,
      out: Math.abs(to) > COURT.half, timing: error < 0 ? 'early' : 'late',
    };
    this.emit('hit', { strength });
  }

  ball() {
    if (!this.leg) return null;
    const { from, to, z0, z1, t, duration } = this.leg;
    const u = t / duration;
    const s = u / BOUNCE_AT;
    const r = (u - BOUNCE_AT) / (1 - BOUNCE_AT);
    const y = u < BOUNCE_AT ? CONTACT_HEIGHT * (1 - s) + 6.4 * s * (1 - s) : CONTACT_HEIGHT * r * (2 - r);
    return { x: lerp(from, to, u), y: Math.max(0, y), z: lerp(z0, z1, u) };
  }

  // Seconds until the perfect moment to swing, or null.
  timeToHit() {
    return this.state === 'incoming' ? this.leg.duration - this.leg.t : null;
  }

  point(winner, reason) {
    this.score[winner]++;
    this.rally = 0;
    this.leg = null;
    this.emit('point', { winner, reason });
    if (this.score[winner] >= WIN_SCORE) {
      this.state = 'over';
      this.emit('over', { winner });
    } else {
      this.wait(PAUSE);
    }
  }

  update(dt) {
    const follow = (x, target, speed) => x + clamp(target - x, -speed * dt, speed * dt);

    if (this.state === 'wait') {
      this.cpuX = follow(this.cpuX, 0, 4);
      this.timer -= dt;
      if (this.timer <= 0) { this.emit('serve'); this.sendToPlayer(this.cpuX); }
      return;
    }
    if (this.state !== 'incoming' && this.state !== 'outgoing') return;

    const { leg } = this;
    leg.t += dt;
    if (!leg.bounced && leg.t >= leg.duration * BOUNCE_AT) { leg.bounced = true; this.emit('bounce'); }

    if (this.state === 'incoming') {
      this.playerX = follow(this.playerX, leg.to - 0.9, 5); // stand so the racket side meets the ball
      this.cpuX = follow(this.cpuX, 0, 3);
      if (leg.t > leg.duration + WINDOW + LAG) this.point('cpu', leg.whiffed ? 'whiff' : 'miss');
      return;
    }

    this.cpuX = follow(this.cpuX, clamp(leg.to, -COURT.half, COURT.half), 7);
    if (leg.t < leg.duration) return;
    if (leg.out) { this.point('cpu', leg.timing === 'early' ? 'out-early' : 'out-late'); return; }
    // Hard shots near the side lines are the ones the computer misses.
    const wide = Math.abs(leg.to) / COURT.half;
    const returns = clamp(0.98 - 0.25 * leg.strength - 0.45 * leg.strength * wide - 0.015 * this.rally, 0.2, 0.95);
    if (this.random() < returns) { this.emit('return'); this.sendToPlayer(leg.to); } else this.point('you', 'winner');
  }
}
