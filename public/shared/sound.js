// Tiny synthesised sound effects, so there are no audio files to load.
let ctx;

// Browsers only allow sound after a tap, click or key press on that page.
export function unlockSound() {
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}

function tone({ from, to = from, time, gain = 0.2, type = 'sine', delay = 0 }) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + time);
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.001, t + time);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + time);
}

function noise({ time, gain, freq }) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * time, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ctx.destination);
  src.start();
}

const SOUNDS = {
  hover: () => tone({ from: 880, time: 0.05, gain: 0.05 }),
  select: () => { tone({ from: 660, time: 0.1, gain: 0.12 }); tone({ from: 990, time: 0.16, gain: 0.12, delay: 0.07 }); },
  hit: () => { tone({ from: 420, to: 150, time: 0.13, gain: 0.5, type: 'triangle' }); noise({ time: 0.06, gain: 0.6, freq: 1800 }); },
  whiff: () => noise({ time: 0.22, gain: 0.35, freq: 700 }),
  bounce: () => tone({ from: 190, to: 90, time: 0.08, gain: 0.2 }),
  win: () => [523, 659, 784].forEach((f, i) => tone({ from: f, time: 0.2, gain: 0.14, delay: i * 0.09 })),
  lose: () => [392, 311].forEach((f, i) => tone({ from: f, time: 0.25, gain: 0.14, delay: i * 0.13 })),
};

// City Wings. Rings sound higher and higher when you fly through them one after another.
let wingsStep = 0, wingsAt = -9;
Object.assign(SOUNDS, {
  'wings-ring': () => {
    wingsStep = ctx.currentTime - wingsAt < 12 ? Math.min(wingsStep + 1, 9) : 0;
    wingsAt = ctx.currentTime;
    const f = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760][wingsStep];
    tone({ from: f, time: 0.3, gain: 0.13 });
    tone({ from: f * 2, time: 0.4, gain: 0.06, delay: 0.05 });
  },
  'wings-find': () => [659, 784, 988, 1319].forEach((f, i) => tone({ from: f, time: 0.35, gain: 0.12, delay: i * 0.08, type: 'triangle' })),
  'wings-boing': () => { tone({ from: 150, to: 430, time: 0.12, gain: 0.3 }); tone({ from: 400, to: 170, time: 0.16, gain: 0.22, delay: 0.1 }); tone({ from: 190, to: 330, time: 0.18, gain: 0.12, delay: 0.24 }); },
  'wings-whoosh': () => { noise({ time: 0.55, gain: 0.4, freq: 520 }); noise({ time: 0.35, gain: 0.2, freq: 1100 }); },
  'wings-ready': () => { tone({ from: 523, time: 0.14, gain: 0.12 }); tone({ from: 784, time: 0.3, gain: 0.12, delay: 0.1 }); },
});

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]?.();
}
