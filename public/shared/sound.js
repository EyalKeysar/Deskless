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

// Live Wire
Object.assign(SOUNDS, {
  'wire-charge': () => { tone({ from: 110, to: 440, time: 0.3, gain: 0.12, type: 'triangle' }); tone({ from: 880, time: 0.12, gain: 0.08, delay: 0.24 }); },
  'wire-crackle': () => { noise({ time: 0.07, gain: 0.5, freq: 3200 }); tone({ from: 130, to: 70, time: 0.07, gain: 0.06, type: 'sawtooth' }); },
  'wire-zap': () => {
    noise({ time: 0.4, gain: 1, freq: 2400 });
    tone({ from: 900, to: 45, time: 0.4, gain: 0.22, type: 'sawtooth' });
    tone({ from: 100, to: 50, time: 0.5, gain: 0.2, type: 'square' });
  },
  'wire-tick': () => tone({ from: 1200, to: 900, time: 0.06, gain: 0.16, type: 'triangle' }),
  'wire-finish': () => {
    [392, 523, 659, 784, 1047].forEach((f, i) => tone({ from: f, time: 0.28, gain: 0.15, type: 'triangle', delay: i * 0.08 }));
    [523, 659, 1047].forEach((f) => tone({ from: f, time: 0.9, gain: 0.08, delay: 0.42 }));
  },
});

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]?.();
}
