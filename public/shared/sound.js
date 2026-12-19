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

// Safe Hands' knock, for its sounds below.
const safeLatch = (gain) => { tone({ from: 1050, to: 380, time: 0.055, gain, type: 'triangle' }); noise({ time: 0.025, gain: gain * 0.9, freq: 2200 }); };

const SOUNDS = {
  hover: () => tone({ from: 880, time: 0.05, gain: 0.05 }),
  select: () => { tone({ from: 660, time: 0.1, gain: 0.12 }); tone({ from: 990, time: 0.16, gain: 0.12, delay: 0.07 }); },
  hit: () => { tone({ from: 420, to: 150, time: 0.13, gain: 0.5, type: 'triangle' }); noise({ time: 0.06, gain: 0.6, freq: 1800 }); },
  whiff: () => noise({ time: 0.22, gain: 0.35, freq: 700 }),
  bounce: () => tone({ from: 190, to: 90, time: 0.08, gain: 0.2 }),

  // Safe Hands. The phone is the burglar's ear, so clicks only come from there. The
  // latch is one solid knock, and a false click is a thin double tap.
  safeDial: () => noise({ time: 0.012, gain: 0.07, freq: 3200 }),
  safeLatch0: () => safeLatch(0.6),
  safeLatch1: () => safeLatch(0.42),
  safeLatch2: () => safeLatch(0.3),
  safeLatch3: () => safeLatch(0.22),
  safeRattle: () => [0, 0.09].forEach((delay) => tone({ from: 2900, to: 2300, time: 0.035, gain: 0.16, delay })),
  safeBolt: () => { safeLatch(0.6); tone({ from: 130, to: 60, time: 0.22, gain: 0.5, type: 'triangle', delay: 0.07 }); tone({ from: 880, time: 0.25, gain: 0.08, delay: 0.12 }); },
  safeCreak: () => { tone({ from: 210, to: 320, time: 0.18, gain: 0.09, type: 'sawtooth' }); noise({ time: 0.15, gain: 0.3, freq: 900 }); },
  safeStepFar: () => tone({ from: 95, to: 55, time: 0.09, gain: 0.22, type: 'triangle' }),
  safeStepNear: () => { tone({ from: 120, to: 55, time: 0.11, gain: 0.5, type: 'triangle' }); noise({ time: 0.04, gain: 0.2, freq: 1400 }); },
  safeTock: () => tone({ from: 1500, to: 1100, time: 0.03, gain: 0.1 }),
  safeAlarm: () => [0, 0.36, 0.72].forEach((delay) => { tone({ from: 620, to: 930, time: 0.17, gain: 0.16, type: 'square', delay }); tone({ from: 930, to: 620, time: 0.17, gain: 0.16, type: 'square', delay: delay + 0.18 }); }),
  safeTreasure: () => { tone({ from: 90, to: 150, time: 0.7, gain: 0.16, type: 'sawtooth' }); [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ from: f, time: 0.5, gain: 0.12, delay: 0.75 + i * 0.1 })); },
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
  // Fights: a short rattle for each shot, a tick when a shot lands, a thump when you are hit.
  'wings-gun': () => { noise({ time: 0.05, gain: 0.32, freq: 1300 }); tone({ from: 160, to: 70, time: 0.05, gain: 0.16, type: 'square' }); },
  'wings-gun-far': () => noise({ time: 0.04, gain: 0.1, freq: 900 }),
  'wings-hitmark': () => tone({ from: 1900, to: 1500, time: 0.05, gain: 0.08, type: 'triangle' }),
  'wings-hurt': () => { tone({ from: 140, to: 60, time: 0.12, gain: 0.35, type: 'triangle' }); noise({ time: 0.08, gain: 0.3, freq: 600 }); },
  'wings-boom': () => { noise({ time: 1.1, gain: 0.9, freq: 160 }); noise({ time: 0.5, gain: 0.5, freq: 700 }); tone({ from: 90, to: 30, time: 0.8, gain: 0.5 }); },
  'wings-pop': () => { noise({ time: 0.3, gain: 0.5, freq: 500 }); tone({ from: 700, to: 1400, time: 0.12, gain: 0.08, delay: 0.05 }); },
  'wings-count': () => tone({ from: 660, time: 0.16, gain: 0.14, type: 'triangle' }),
  'wings-go': () => { tone({ from: 990, time: 0.4, gain: 0.16, type: 'triangle' }); tone({ from: 1320, time: 0.4, gain: 0.08, delay: 0.04 }); },
  'wings-win': () => [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, time: 0.45, gain: 0.13, delay: i * 0.12, type: 'triangle' })),
  'wings-lose': () => [392, 330, 262].forEach((f, i) => tone({ from: f, time: 0.4, gain: 0.12, delay: i * 0.16, type: 'triangle' })),
});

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

// One Wheel. Stars sound higher and higher when you pick them up one after another.
let uniStep = 0, uniAt = -9;
Object.assign(SOUNDS, {
  'uni-boing': () => { tone({ from: 180, to: 520, time: 0.13, gain: 0.26 }); tone({ from: 520, to: 260, time: 0.14, gain: 0.12, delay: 0.11 }); },
  'uni-whoosh': () => { noise({ time: 0.45, gain: 0.45, freq: 700 }); noise({ time: 0.3, gain: 0.25, freq: 1500 }); tone({ from: 300, to: 700, time: 0.25, gain: 0.08 }); },
  'uni-land': () => { tone({ from: 140, to: 70, time: 0.1, gain: 0.3, type: 'triangle' }); noise({ time: 0.06, gain: 0.25, freq: 700 }); },
  'uni-thud': () => { tone({ from: 120, to: 40, time: 0.35, gain: 0.55, type: 'triangle' }); noise({ time: 0.25, gain: 0.6, freq: 380 }); tone({ from: 420, to: 260, time: 0.18, gain: 0.08, type: 'sawtooth', delay: 0.05 }); },
  'uni-up': () => [392, 523, 659].forEach((f, i) => tone({ from: f, time: 0.16, gain: 0.12, type: 'triangle', delay: i * 0.07 })),
  'uni-star': () => {
    uniStep = ctx.currentTime - uniAt < 6 ? Math.min(uniStep + 1, 9) : 0;
    uniAt = ctx.currentTime;
    const f = [784, 880, 988, 1047, 1175, 1319, 1397, 1568, 1760, 1976][uniStep];
    tone({ from: f, time: 0.22, gain: 0.13 });
    tone({ from: f * 1.5, time: 0.3, gain: 0.07, delay: 0.06 });
  },
  'uni-gate': () => { [659, 988].forEach((f, i) => tone({ from: f, time: 0.35, gain: 0.12, delay: i * 0.06, type: 'triangle' })); tone({ from: 1976, time: 0.4, gain: 0.04, delay: 0.1 }); },
  'uni-miss': () => tone({ from: 330, to: 220, time: 0.25, gain: 0.12, type: 'square' }),
  'uni-bump': () => { tone({ from: 160, to: 380, time: 0.1, gain: 0.25 }); tone({ from: 360, to: 160, time: 0.14, gain: 0.18, delay: 0.09 }); },
  'uni-buzz': () => tone({ from: 90, time: 0.05, gain: 0.06, type: 'square' }),
  'uni-all': () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ from: f, time: 0.4, gain: 0.12, delay: i * 0.09, type: 'triangle' })); noise({ time: 0.8, gain: 0.2, freq: 2500 }); },
});

export function play(name) {
  if (ctx?.state === 'running') SOUNDS[name]?.();
}
