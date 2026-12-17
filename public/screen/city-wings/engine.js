// The soft hum of the engine and the wind. It goes on until it is stopped, so
// unlike the short sounds in sound.js it has its own start and stop.
export class Engine {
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

    const muffle = node(ctx.createBiquadFilter(), { frequency: 420, Q: 0.5 });
    const hum = node(ctx.createGain(), { gain: 0.05 });
    muffle.connect(hum).connect(this.out);
    this.tones = [1, 1.006, 0.5].map((part) => {
      const osc = node(ctx.createOscillator(), { frequency: 82 * part });
      osc.type = part === 0.5 ? 'triangle' : 'sawtooth';
      osc.connect(muffle);
      osc.start();
      return { osc, part };
    });
    // The propeller makes it purr.
    this.purr = node(ctx.createOscillator(), { frequency: 17 });
    const depth = node(ctx.createGain(), { gain: 0.016 });
    this.purr.connect(depth).connect(hum.gain);
    this.purr.start();

    const air = ctx.createBufferSource();
    air.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = air.buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    air.loop = true;
    this.windTone = node(ctx.createBiquadFilter(), { frequency: 500, Q: 0.7 });
    this.windTone.type = 'bandpass';
    this.wind = node(ctx.createGain(), { gain: 0.01 });
    air.connect(this.windTone).connect(this.wind).connect(this.out);
    air.start();
  }

  // speed is in meters per second, and turning is how hard it turns, from 0 to 1.
  update(speed, turning) {
    if (this.ctx?.state !== 'running') return;
    const t = this.ctx.currentTime;
    const fast = Math.min(1, Math.max(0, (speed - 35) / 75));
    for (const { osc, part } of this.tones) osc.frequency.setTargetAtTime((70 + fast * 62) * part, t, 0.12);
    this.purr.frequency.setTargetAtTime(14 + fast * 10, t, 0.12);
    this.windTone.frequency.setTargetAtTime(380 + fast * 900, t, 0.15);
    this.wind.gain.setTargetAtTime(0.008 + fast * 0.05 + turning * 0.015, t, 0.15);
  }
}
