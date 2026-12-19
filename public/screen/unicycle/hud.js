// The balance dial: a small round dial just under the rider.
//
// Three things, all measured from upright (the faint cross in the middle):
//   - the solid dot is your phone. It moves only when you move the phone.
//   - the ring is where the phone should be for perfect balance.
//   - both share one colour that says how far apart they are: green when the dot
//     is in the ring, amber halfway to a fall, red close to one (the rim turns
//     red and throbs then too).
// Up on the dial is leaning forward, right is leaning right. Big leans are
// squeezed toward the rim (tanh), so nothing ever leaves the dial.
//
// While the dot sits in the ring the whole dial fades back; it turns bold as you
// drift. A one-line hint sits beside it for the first seconds of riding. Each frame only changes a few attributes.

const NS = 'http://www.w3.org/2000/svg';
const R = 92;            // the dial's radius, in SVG units
const SPREAD = 22;       // degrees: the tanh squeeze (22° lands ~3/4 of the way out)
const FAR = 40;          // degrees from upright where the phone dot stops at the rim
const DOT = 11;          // your dot's radius
const RING = 23;         // the target ring's radius: dot inside it = balanced
const SAFE = 0.47;       // of the way to a fall where danger starts (as in ride.js)
const TARGET_RATE = 14;  // per second: light smoothing on the ring only
const FADE_RATE = 8;     // per second: showing and hiding
const CALM = 0.55;       // opacity while well balanced
const HINT_TIME = 10;    // seconds of riding the "dot in the ring" hint stays up
const { abs, exp, hypot, max, min, tanh } = Math;
const clamp = (n, lo, hi) => min(hi, max(lo, n));
const smoothstep = (a, b, n) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Degrees (side +right, lean +forward) to a point on the dial (y down).
function toDial(side, lean, out = [0, 0]) {
  const r = hypot(side, lean);
  const k = r < 1e-6 ? R / SPREAD : (R * tanh(r / SPREAD)) / r;
  out[0] = side * k;
  out[1] = -lean * k;
  return out;
}

// Green in the ring, amber halfway to a fall, red at it.
const GREEN = [72, 214, 120], AMBER = [255, 190, 46], RED = [240, 64, 52];
function shade(t) {
  const [a, b, u] = t < 0.5 ? [GREEN, AMBER, t / 0.5] : [AMBER, RED, (t - 0.5) / 0.5];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',')})`;
}

// The numbers the dial needs, from a Ride. Newer rides say them outright; older
// ones are worked out from the body and the lean the ride needs.
export function readBalance(ride) {
  const fallLean = ride.fallLean ?? (ride.level?.fall ?? 38) + 40 * (ride.grace ?? 0);
  const fallSide = ride.fallSide ?? (ride.level?.sideFall ?? 42) + 40 * (ride.grace ?? 0);
  return {
    phoneLean: ride.phoneLean ?? ride.input?.pitch ?? 0,
    phoneSide: ride.phoneSide ?? ride.input?.roll ?? 0,
    targetLean: ride.targetLean ?? (ride.need ?? 0) - (ride.drift ?? 0),
    targetSide: ride.targetSide ?? (ride.sideNeed ?? 0) - (ride.sideDrift ?? 0),
    fallLean: max(1, fallLean),
    fallSide: max(1, fallSide),
    danger: ride.danger ?? 0,
    fallen: !!ride.fallen,
    speed: ride.speed ?? 0,
  };
}

const node = (name, attrs = {}, parent) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.appendChild(n);
  return n;
};

export function createBalanceHud() {
  const el = document.createElement('div');
  el.className = 'gauge';
  el.setAttribute('aria-hidden', 'true');
  el.style.opacity = '0';

  const svg = node('svg', { viewBox: '-110 -110 220 220' }, el);
  node('circle', { r: R, class: 'face' }, svg);
  node('path', { d: 'M0 -16V16M-16 0H16', class: 'level' }, svg);
  node('circle', { r: R, class: 'rim' }, svg);
  const target = node('circle', { r: RING, class: 'target' }, svg);
  const you = node('circle', { r: DOT, class: 'you' }, svg);

  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.innerHTML = 'keep the <svg viewBox="-12 -12 24 24"><circle r="8" class="you"/></svg>'
    + ' in the <svg viewBox="-12 -12 24 24"><circle r="8.5" class="target"/></svg>';
  const speedText = document.createElement('span');
  speedText.className = 'speed';
  el.append(hint, speedText);

  let tLean = 0, tSide = 0, fresh = true, vis = 0, bad = false, shownSpeed = null, shown = false;
  let ridden = 0, hintOn = true;
  const p = [0, 0], q = [0, 0];

  return {
    el,
    // Whether the game wants it at all (riding or counting down). It still hides itself while fallen.
    show(on) {
      shown = on;
      if (!on) { vis = 0; el.style.opacity = '0'; fresh = true; }
    },
    update(ride, dt = 1 / 60) {
      if (!ride) return;
      const b = readBalance(ride);
      vis += ((shown && !b.fallen ? 1 : 0) - vis) * (1 - exp(-FADE_RATE * dt));
      if (b.fallen) fresh = true;
      if (vis < 0.01) { el.style.opacity = '0'; return; }

      // The hint goes after the first few seconds of riding.
      if (hintOn && !b.fallen && (ridden += dt) > HINT_TIME) { hintOn = false; hint.classList.add('gone'); }

      // Light smoothing on the ring only; your dot follows the phone exactly.
      if (fresh) { tLean = b.targetLean; tSide = b.targetSide; fresh = false; }
      const k = 1 - exp(-TARGET_RATE * dt);
      tLean += (b.targetLean - tLean) * k;
      tSide += (b.targetSide - tSide) * k;
      toDial(tSide, tLean, q);
      target.setAttribute('cx', q[0].toFixed(1));
      target.setAttribute('cy', q[1].toFixed(1));

      const far = hypot(b.phoneSide, b.phoneLean);
      const s = far > FAR ? FAR / far : 1;
      toDial(b.phoneSide * s, b.phoneLean * s, p);
      you.setAttribute('cx', p[0].toFixed(1));
      you.setAttribute('cy', p[1].toFixed(1));

      // How far off you are, as a share of the way to a fall (the real target, not the smoothed one).
      const off = hypot((b.phoneSide - b.targetSide) / b.fallSide, (b.phoneLean - b.targetLean) / b.fallLean);
      const t = clamp(max(smoothstep(0.12, 0.85, off), b.danger), 0, 1);
      el.style.setProperty('--off', shade(t));

      const isBad = b.danger > 0.6;
      if (isBad !== bad) { bad = isBad; el.classList.toggle('bad', bad); }
      el.style.opacity = vis.toFixed(3);
      svg.style.opacity = (CALM + (1 - CALM) * smoothstep(0.1, SAFE, max(off, b.danger))).toFixed(3);

      const kmh = Math.round(abs(b.speed) * 3.6);
      if (kmh !== shownSpeed) { shownSpeed = kmh; speedText.textContent = `${kmh} km/h`; }
    },
  };
}
