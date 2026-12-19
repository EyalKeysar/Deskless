// One Wheel's running sounds: the tire humming on the paving, faster with speed,
// and a wobbly creak that grows when the rider is about to fall. Like City Wings'
// engine, it plays until it is stopped. The short sounds are in shared/sound.js.
export class Hum {
  constructor() { this.ctx = null; }

  // Call this from a click, because browsers only allow sound after one.
  start() {
    if (!this.ctx) this.build();
    this.ctx.resume();
    this.loud(1);
  }

  stop() {
    if (!this.ctx) return;
    this.loud(0);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.ctx.suspend(), 400);
  }

  loud(to) {
    clearTimeout(this.timer);
    this.out.gain.setTargetAtTime(to, this.ctx.currentTime, 0.12);
  }

  build() {
    const ctx = this.ctx = new AudioContext();
    const node = (made, settings) => { for (const [k, v] of Object.entries(settings)) made[k].value = v; return made; };
    this.out = node(ctx.createGain(), { gain: 0 });
    this.out.connect(ctx.destination);

    // The tire on the stones: noise through a band that rises with speed.
    const grit = ctx.createBufferSource();
    grit.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = grit.buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    grit.loop = true;
    this.gritTone = node(ctx.createBiquadFilter(), { frequency: 300, Q: 0.9 });
    this.gritTone.type = 'bandpass';
    this.grit = node(ctx.createGain(), { gain: 0 });
    grit.connect(this.gritTone).connect(this.grit).connect(this.out);
    grit.start();

    // A low whirr that throbs once a turn of the wheel.
    this.whirr = node(ctx.createOscillator(), { frequency: 50 });
    this.whirr.type = 'triangle';
    const muffle = node(ctx.createBiquadFilter(), { frequency: 320, Q: 0.4 });
    this.whirrGain = node(ctx.createGain(), { gain: 0 });
    this.whirr.connect(muffle).connect(this.whirrGain).connect(this.out);
    this.whirr.start();
    this.turn = node(ctx.createOscillator(), { frequency: 1 });
    this.turnDepth = node(ctx.createGain(), { gain: 0 });
    this.turn.connect(this.turnDepth).connect(this.whirrGain.gain);
    this.turn.start();

    // The creak: a squeaky saddle that wobbles faster as it gets worse.
    this.creak = node(ctx.createOscillator(), { frequency: 190 });
    this.creak.type = 'sawtooth';
    const squeak = node(ctx.createBiquadFilter(), { frequency: 1100, Q: 7 });
    squeak.type = 'bandpass';
    this.creakGain = node(ctx.createGain(), { gain: 0 });
    this.creak.connect(squeak).connect(this.creakGain).connect(this.out);
    this.creak.start();
    this.wobble = node(ctx.createOscillator(), { frequency: 6 });
    this.wobbleDepth = node(ctx.createGain(), { gain: 0 });
    this.wobble.connect(this.wobbleDepth).connect(this.creakGain.gain);
    this.wobble.start();
    this.bend = node(ctx.createGain(), { gain: 40 });
    this.wobble.connect(this.bend).connect(this.creak.frequency);
  }

  // speed in meters per second, danger from 0 to 1, air: the wheel is off the ground.
  update(speed, danger, air = false, fallen = false) {
    if (this.ctx?.state !== 'running') return;
    const t = this.ctx.currentTime;
    const fast = Math.min(1, Math.abs(speed) / 9);
    const rolling = air ? 0 : 1;
    this.gritTone.frequency.setTargetAtTime(260 + fast * 900, t, 0.1);
    this.grit.gain.setTargetAtTime(rolling * (fast * 0.09 + (fast > 0.02 ? 0.006 : 0)), t, 0.08);
    this.whirr.frequency.setTargetAtTime(42 + fast * 90, t, 0.1);
    this.whirrGain.gain.setTargetAtTime(rolling * fast * 0.07, t, 0.1);
    this.turn.frequency.setTargetAtTime(Math.max(0.3, Math.abs(speed) / (2 * Math.PI * 0.3)), t, 0.1);
    this.turnDepth.gain.setTargetAtTime(rolling * fast * 0.03, t, 0.1);
    const d = fallen ? 0 : Math.max(0, (danger - 0.1) / 0.9);
    this.creakGain.gain.setTargetAtTime(d * d * 0.05, t, 0.06);
    this.wobbleDepth.gain.setTargetAtTime(d * d * 0.045, t, 0.06);
    this.wobble.frequency.setTargetAtTime(4 + d * 9, t, 0.1);
    this.creak.frequency.setTargetAtTime(170 + d * 90, t, 0.1);
  }
}
