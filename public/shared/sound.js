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

  // Full Tray
  traySoftClink: () => { const f = 2300 + Math.random() * 900; tone({ from: f, time: 0.09, gain: 0.035 }); tone({ from: f * 1.51, time: 0.05, gain: 0.02 }); },
  trayClink: () => { const f = 1900 + Math.random() * 700; tone({ from: f, time: 0.28, gain: 0.11 }); tone({ from: f * 1.48, time: 0.2, gain: 0.07 }); tone({ from: f * 2.31, time: 0.1, gain: 0.04 }); },
  trayRattle: () => [0, 0.07, 0.13, 0.18, 0.22].forEach((delay, i) => tone({ from: 1500 + (i % 2) * 260, time: 0.06, gain: 0.09, type: 'triangle', delay })),
  trayFall: () => tone({ from: 1300, to: 260, time: 0.45, gain: 0.1 }),
  trayCrash: () => { noise({ time: 0.5, gain: 1, freq: 3800 }); noise({ time: 0.16, gain: 0.8, freq: 900 }); [2600, 3300, 2100, 3900, 1700].forEach((f, i) => tone({ from: f, time: 0.2, gain: 0.08, delay: 0.04 + i * 0.065 })); },
  trayBump: () => { tone({ from: 170, to: 60, time: 0.16, gain: 0.45 }); noise({ time: 0.07, gain: 0.4, freq: 400 }); },
  trayBark: () => [0, 0.17].forEach((delay) => tone({ from: 520, to: 210, time: 0.11, gain: 0.16, type: 'sawtooth', delay })),
  trayGiggle: () => [880, 1040, 930, 1100].forEach((f, i) => tone({ from: f, to: f * 0.82, time: 0.09, gain: 0.09, type: 'triangle', delay: i * 0.1 })),
  trayWarn: () => [740, 740].forEach((f, i) => tone({ from: f, time: 0.09, gain: 0.1, type: 'triangle', delay: i * 0.12 })),
  trayPut: () => { tone({ from: 330, to: 170, time: 0.08, gain: 0.22, type: 'triangle' }); tone({ from: 1760, time: 0.16, gain: 0.05, delay: 0.02 }); },
  trayTick: () => tone({ from: 600, time: 0.09, gain: 0.14 }),
  trayGo: () => tone({ from: 1200, time: 0.28, gain: 0.14 }),
  trayBell: () => [0, 0.22].forEach((delay) => { tone({ from: 2093, time: 0.5, gain: 0.1, delay }); tone({ from: 4186, time: 0.3, gain: 0.04, delay }); }),
  trayCheer: () => { noise({ time: 0.9, gain: 0.25, freq: 1500 }); [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, time: 0.28, gain: 0.13, delay: i * 0.1 })); },

  win: () => [523, 659, 784].forEach((f, i) => tone({ from: f, time: 0.2, gain: 0.14, delay: i * 0.09 })),
  lose: () => [392, 311].forEach((f, i) => tone({ from: f, time: 0.25, gain: 0.14, delay: i * 0.13 })),
};

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]?.();
}
