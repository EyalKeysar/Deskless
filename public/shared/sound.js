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

// Skipping Stones. Each bounce sounds a little higher than the last.
for (let i = 1; i <= 8; i++) {
  SOUNDS[`lake-skip${i}`] = () => {
    noise({ time: 0.13, gain: 0.5 - i * 0.03, freq: 1300 + i * 190 });
    tone({ from: 300 + i * 55, to: 620 + i * 90, time: 0.09, gain: 0.16 });
  };
}
Object.assign(SOUNDS, {
  'lake-ready': () => { tone({ from: 587, time: 0.12, gain: 0.12 }); tone({ from: 880, time: 0.2, gain: 0.12, delay: 0.08 }); },
  'lake-unready': () => tone({ from: 330, to: 247, time: 0.2, gain: 0.1 }),
  'lake-tense': () => [0, 0.3, 0.6].forEach((delay) => tone({ from: 98, to: 62, time: 0.16, gain: 0.32, delay })),
  'lake-sink': () => { tone({ from: 420, to: 130, time: 0.3, gain: 0.2 }); tone({ from: 260, to: 520, time: 0.1, gain: 0.08, delay: 0.3 }); },
  'lake-plop': () => { noise({ time: 0.4, gain: 0.7, freq: 500 }); tone({ from: 260, to: 55, time: 0.4, gain: 0.45 }); tone({ from: 180, to: 430, time: 0.12, gain: 0.14, delay: 0.36 }); },
  'lake-reeds': () => noise({ time: 0.5, gain: 0.35, freq: 3200 }),
  'lake-lily': () => tone({ from: 240, to: 760, time: 0.2, gain: 0.25, type: 'triangle' }),
  'lake-bell': () => [1, 2.4, 3.9].forEach((part, i) => tone({ from: 784 * part, time: 1.4 / part, gain: 0.2 / (i + 1) })),
  'lake-lantern': () => [659, 988].forEach((from, i) => tone({ from, time: 0.5, gain: 0.12, delay: i * 0.07, type: 'triangle' })),
  'lake-rock': () => { noise({ time: 0.07, gain: 0.9, freq: 2600 }); tone({ from: 900, to: 380, time: 0.07, gain: 0.3, type: 'square' }); },
  'lake-quack': () => [0, 0.17].forEach((delay) => tone({ from: 430, to: 250, time: 0.13, gain: 0.1, type: 'sawtooth', delay })),
  'lake-bird': () => [0, 0.14, 0.42].forEach((delay, i) => tone({ from: 2300 + i * 220, to: 3100 - i * 260, time: 0.1, gain: 0.018, delay })),
  'lake-cricket': () => [0, 0.06, 0.12, 0.42, 0.48, 0.54].forEach((delay) => tone({ from: 4300, time: 0.04, gain: 0.014, delay })),
});

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]?.();
}
