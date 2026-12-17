// Draws the Live Wire game. The rules live in live-wire.js.
import { BOARD, build, gate, GATE_WARNING, GOAL, obstacleGap, obstacleLines, START, wallGap } from './live-wire.js';

// Warm colors are dangerous, cool ones are safe.
const RAILS = {
  off: { core: '#8b6f5c', edge: '#5d4a3f', glow: null },
  on: { core: '#fff3c4', edge: '#ffb52e', glow: '#ff9a1f' },
  hot: { core: '#ffe3d6', edge: '#ff5136', glow: '#ff2f1c' },
  won: { core: '#e4fff4', edge: '#3fe0a1', glow: '#1fc98a' },
};
const SAFE = '#6fe3ff';
const WON = '#3fe0a1';
const EDGE = 6;             // thickness of the walls
const MARGIN = { x: 20, top: 50, bottom: 20 }; // of the panel around the board
const SPACE = { top: 92, bottom: 50, side: 16 }; // pixels for the buttons and text around it
const HOT = 10;             // seconds left when the walls turn red
const ARC_FROM = 38;        // distance to a wall at which sparks reach for the tip
const PULSE_GAP = 420;      // between the pulses that run along the walls

const TAU = Math.PI * 2;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (value, goal, dt, speed) => value + (goal - value) * (1 - Math.exp(-dt * speed));

// Fills all places where the tip is safe, `grow` bigger on every side. Part by
// part, because filling them as one shape leaves hairlines where they overlap.
function fillPath(c, course, color, grow = 0) {
  c.fillStyle = color;
  for (const { a, b, ra, rb } of course.shapes) {
    for (const [p, r] of [[a, ra], [b, rb]]) {
      c.beginPath();
      c.arc(p.x, p.y, r + grow, 0, TAU);
      c.fill();
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length];
    c.beginPath();
    c.moveTo(a.x - nx * (ra + grow), a.y - ny * (ra + grow));
    c.lineTo(b.x - nx * (rb + grow), b.y - ny * (rb + grow));
    c.lineTo(b.x + nx * (rb + grow), b.y + ny * (rb + grow));
    c.lineTo(a.x + nx * (ra + grow), a.y + ny * (ra + grow));
    c.fill();
  }
}

// Points along both walls, for the pulses. Null where a side has no wall.
function wallPoints(course) {
  return [-1, 1].map((side) => {
    const points = [];
    for (const { a, b, ra, rb, from, to } of course.legs) {
      const length = to - from;
      const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length];
      for (let at = 0; at < length; at += 12) {
        const t = at / length;
        const r = ra + (rb - ra) * t;
        const p = { x: a.x + (b.x - a.x) * t + nx * r * side, y: a.y + (b.y - a.y) * t + ny * r * side };
        points.push(wallGap(course, p).size < -5 ? p : null);
      }
    }
    return points;
  });
}

// A little picture of a course for its button.
export function courseIcon(course) {
  const { points, shapes, start, goal } = build(course);
  const line = points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
  const rooms = shapes.slice(points.length - 1, -2).map(({ a, ra }) => `<circle cx="${a.x}" cy="${a.y}" r="${ra}"/>`).join('');
  const wide = points.reduce((sum, p) => sum + p.r, 0) / points.length * 2;
  const path = (color, grow) => `<g fill="${color}" stroke="${color}" stroke-width="${grow}"><polyline points="${line}" fill="none" stroke-width="${wide + grow}" stroke-linecap="round" stroke-linejoin="round"/>${rooms}</g>`;
  return `<svg viewBox="-40 -40 1680 880" aria-hidden="true"><rect x="-40" y="-40" width="1680" height="880" fill="#14404f"/>
    ${path('#ffb52e', 34)}${path('#071b23', 0)}
    <circle cx="${start.x}" cy="${start.y}" r="52" fill="${SAFE}"/><circle cx="${goal.x}" cy="${goal.y}" r="52" fill="${WON}"/></svg>`;
}

export function createLiveWireView(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;        // screen pixels per board unit
  let ratio = 1;        // canvas pixels per screen pixel
  let origin = { x: 0, y: 0 };
  let course = null;
  let layers = {};      // pictures of the parts that don't move
  let walls = [];
  let sparks = [];
  let scars = [];       // where earlier tries ended
  let trail = [];
  let rings = [];
  let shake = 0;
  let flash = 0;
  const level = { on: 0, hot: 0, won: 0 }; // how much of each wall color shows

  const toScreen = (c) => c.setTransform(scale * ratio, 0, 0, scale * ratio, origin.x * ratio, origin.y * ratio);

  function layer(draw) {
    const picture = document.createElement('canvas');
    picture.width = canvas.width;
    picture.height = canvas.height;
    const c = picture.getContext('2d');
    toScreen(c);
    draw(c);
    return picture;
  }

  function drawPanel(c) {
    const [x, y, w, h] = [-MARGIN.x, -MARGIN.top, BOARD.w + MARGIN.x * 2, BOARD.h + MARGIN.top + MARGIN.bottom];
    const metal = c.createLinearGradient(0, y, 0, y + h);
    metal.addColorStop(0, '#1b5163');
    metal.addColorStop(1, '#113845');
    c.fillStyle = metal;
    c.beginPath();
    c.roundRect(x, y, w, h, 26);
    c.fill();
    c.fillStyle = '#0c2c3799';
    for (let px = 20; px < BOARD.w; px += 40) {
      for (let py = 20; py < BOARD.h; py += 40) {
        c.beginPath();
        c.arc(px, py, 2.6, 0, TAU);
        c.fill();
      }
    }
    // The slots that balls come out of.
    for (const { type, from, to, r } of course.obstacles) {
      if (type !== 'ball') continue;
      for (const [width, color] of [[r * 2 + 14, '#0c2c37'], [r * 2 + 4, '#06161d']]) {
        Object.assign(c, { lineWidth: width, lineCap: 'round', strokeStyle: color });
        c.beginPath();
        c.moveTo(...from);
        c.lineTo(...to);
        c.stroke();
      }
    }
    fillPath(c, course, '#071b23');
  }

  function drawRails(c, { core, edge, glow }) {
    const line = layer((l) => {
      fillPath(l, course, edge, EDGE);
      fillPath(l, course, core, EDGE - 1.5);
      fillPath(l, course, edge, 1);
      l.globalCompositeOperation = 'destination-out';
      fillPath(l, course, '#000');
    });
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (glow) {
      c.shadowColor = glow;
      for (const blur of [34, 12]) {
        c.shadowBlur = blur * scale * ratio;
        c.drawImage(line, 0, 0);
      }
      c.shadowBlur = 0;
    }
    c.drawImage(line, 0, 0);
  }

  function redraw() {
    if (!course || !canvas.width) return;
    layers = { panel: layer(drawPanel) };
    for (const [name, colors] of Object.entries(RAILS)) layers[name] = layer((c) => drawRails(c, colors));
  }

  function burst(x, y, count, colors, power) {
    for (let i = 0; i < (still.matches ? count / 4 : count); i++) {
      const angle = Math.random() * TAU;
      const speed = power * (0.25 + Math.random() ** 2);
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - power * 0.2, life: 0.35 + Math.random() * 0.6, age: 0, color: colors[i % colors.length] });
    }
  }

  // A jagged line that looks like electricity.
  function bolt(from, to, color, width) {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(3, Math.round(length / 7));
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    for (let i = 1; i < count; i++) {
      const wild = still.matches ? 0 : (Math.random() - 0.5) * 11;
      const t = i / count;
      ctx.lineTo(from.x + (to.x - from.x) * t - (to.y - from.y) / length * wild, from.y + (to.y - from.y) * t + (to.x - from.x) / length * wild);
    }
    ctx.lineTo(to.x, to.y);
    Object.assign(ctx, { strokeStyle: color, lineWidth: width, lineJoin: 'round', lineCap: 'round' });
    ctx.stroke();
  }

  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); };

  function drawSpot({ x, y }, radius, color, label, strong, now) {
    const wave = still.matches ? 0.5 : (now / 1400) % 1;
    ctx.fillStyle = color;
    ctx.globalAlpha = strong ? 0.3 : 0.13;
    circle(x, y, radius - 8);
    ctx.fill();
    Object.assign(ctx, { strokeStyle: color, lineWidth: 4 });
    ctx.globalAlpha = strong ? 1 : 0.65;
    circle(x, y, radius - 16);
    ctx.stroke();
    ctx.globalAlpha = strong ? 1 - wave : 0.3;
    circle(x, y, (radius - 16) * (strong ? wave : 0.6));
    ctx.stroke();
    ctx.globalAlpha = strong ? 1 : 0.7;
    Object.assign(ctx, { font: '700 26px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle', fillStyle: '#fff' });
    ctx.fillText(label, x, y + 1);
    ctx.globalAlpha = 1;
  }

  function drawObstacles(game, colors) {
    for (const o of course.obstacles) {
      const lines = obstacleLines(o, game.clock);
      Object.assign(ctx, { lineCap: 'round', shadowColor: colors.glow ?? 'transparent', shadowBlur: 22 * scale * ratio });
      for (const [color, thinner] of [[colors.edge, 0], [colors.core, o.type === 'ball' ? 11 : 5]]) {
        for (const { x1, y1, x2, y2, r } of lines) {
          Object.assign(ctx, { strokeStyle: color, lineWidth: (r - thinner) * 2 });
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2 + 0.01, y2);
          ctx.stroke();
        }
        ctx.shadowBlur = 0;
      }
      if (o.type === 'bar') {
        ctx.fillStyle = '#24414f';
        circle(...o.at, 17);
        ctx.fill();
        Object.assign(ctx, { strokeStyle: colors.edge, lineWidth: 4 });
        ctx.stroke();
      }
      if (o.type === 'gate') {
        // Lamps next to the gate: blue when open, blinking before it closes.
        const { closed, closesIn } = gate(o, game.clock);
        const soon = !closed && closesIn < GATE_WARNING;
        const bright = !soon || still.matches || Math.floor(closesIn * 8) % 2;
        for (const { x1, y1 } of lines) {
          ctx.fillStyle = '#0c2c37';
          circle(x1, y1, 19);
          ctx.fill();
          ctx.fillStyle = closed ? RAILS.hot.edge : soon ? (bright ? '#ffd24a' : '#5d4a3f') : SAFE;
          circle(x1, y1, 11);
          ctx.fill();
        }
      }
    }
  }

  function drawPulses(now) {
    if (still.matches) return;
    Object.assign(ctx, { strokeStyle: '#fff', lineWidth: 5, lineCap: 'round' });
    ctx.beginPath();
    for (const points of walls) {
      const gap = Math.round(PULSE_GAP / 12);
      for (let i = Math.floor(now / 20) % gap; i < points.length; i += gap) {
        for (let k = 0; k < 4; k++) {
          const [a, b] = [points[i + k], points[i + k + 1]];
          if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) > 40) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
      }
    }
    ctx.stroke();
  }

  // The time left, as a fuse along the top of the panel.
  function drawFuse(game, now) {
    const [from, to, y] = [10, BOARD.w - 10, -25];
    const end = from + (to - from) * (game.left / course.limit);
    Object.assign(ctx, { lineCap: 'round', lineWidth: 12, strokeStyle: '#0c2c37' });
    ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(to, y); ctx.stroke();
    Object.assign(ctx, { lineWidth: 6, strokeStyle: game.left <= HOT ? RAILS.hot.edge : '#f2f6f7' });
    ctx.beginPath(); ctx.moveTo(from, y); ctx.lineTo(end, y); ctx.stroke();
    if (game.state !== 'running') return;
    const size = still.matches ? 9 : 8 + Math.sin(now / 40) * 2;
    Object.assign(ctx, { fillStyle: '#fff3c4', shadowColor: '#ff9a1f', shadowBlur: 24 * scale * ratio });
    circle(end, y, size);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (!still.matches && Math.random() < 0.5) sparks.push({ x: end, y, vx: Math.random() * 160, vy: (Math.random() - 0.6) * 200, life: 0.3, age: 0, color: '#ffd24a' });
  }

  function drawArcs(game) {
    const gaps = [wallGap(course, game.tip), obstacleGap(course, game.tip, game.clock)];
    for (const gap of gaps) {
      if (gap.size > ARC_FROM || gap.size <= 0) continue;
      // Where two parts of the path meet there is no wall to spark from.
      const length = Math.hypot(gap.x - game.tip.x, gap.y - game.tip.y);
      const beyond = { x: gap.x + (gap.x - game.tip.x) / length * 4, y: gap.y + (gap.y - game.tip.y) / length * 4 };
      if (gap === gaps[0] && wallGap(course, beyond).size > -7) continue;
      ctx.globalAlpha = 1 - gap.size / ARC_FROM * 0.7;
      bolt(gap, game.tip, '#a8ecff', 3.5);
      bolt(gap, game.tip, '#fff', 1.5);
      ctx.globalAlpha = 1;
    }
  }

  function drawRod(tip, color) {
    Object.assign(ctx, { lineCap: 'round', lineJoin: 'round' });
    trail.forEach((p, i) => {
      if (!i) return;
      Object.assign(ctx, { strokeStyle: color, lineWidth: 10 * i / trail.length });
      ctx.globalAlpha = 0.4 * i / trail.length;
      ctx.beginPath();
      ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    // Only a short part of the rod, fading out, so it never hides the path.
    const end = { x: tip.x + 62, y: tip.y + 92 };
    for (const [width, rgb] of [[12, '36, 65, 79'], [7, '226, 238, 242']]) {
      const shade = ctx.createLinearGradient(tip.x, tip.y, end.x, end.y);
      shade.addColorStop(0, `rgba(${rgb}, 1)`);
      shade.addColorStop(1, `rgba(${rgb}, 0)`);
      Object.assign(ctx, { strokeStyle: shade, lineWidth: width });
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
    }
    Object.assign(ctx, { fillStyle: color, shadowColor: color, shadowBlur: 20 * scale * ratio });
    circle(tip.x, tip.y, 11);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    circle(tip.x, tip.y, 6);
    ctx.fill();
  }

  function drawSparks(dt) {
    sparks = sparks.filter((s) => (s.age += dt) < s.life);
    for (const s of sparks) {
      s.vy += 900 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      Object.assign(ctx, { strokeStyle: s.color, lineWidth: 4 * (1 - s.age / s.life) + 1, lineCap: 'round' });
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
      ctx.stroke();
    }
    rings = rings.filter((r) => (r.age += dt) < 0.8);
    for (const r of rings) {
      Object.assign(ctx, { strokeStyle: r.color, lineWidth: 14 * (1 - r.age / 0.8) });
      ctx.globalAlpha = 1 - r.age / 0.8;
      circle(r.x, r.y, 30 + r.age * 420);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  return {
    // Pixels per board unit: small means a small window, where the path is narrow.
    get scale() { return scale; },

    resize(width, height, pixels) {
      ratio = pixels;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      const size = { w: BOARD.w + MARGIN.x * 2, h: BOARD.h + MARGIN.top + MARGIN.bottom };
      scale = Math.max(0.1, Math.min((width - SPACE.side * 2) / size.w, (height - SPACE.top - SPACE.bottom) / size.h));
      origin = {
        x: (width - BOARD.w * scale) / 2,
        y: SPACE.top + MARGIN.top * scale + (height - SPACE.top - SPACE.bottom - size.h * scale) / 2,
      };
      redraw();
    },

    toBoard: (x, y) => [(x - origin.x) / scale, (y - origin.y) / scale],

    show(next) {
      course = next;
      walls = course ? wallPoints(course) : [];
      if (!course) layers = {}; // let the big pictures go
      [sparks, scars, trail, rings] = [[], [], [], []];
      Object.assign(level, { on: 0, hot: 0, won: 0 });
      redraw();
    },

    fail({ x, y, why }) {
      burst(x, y, 70, why === 'time' ? ['#ff5136', '#ffb52e'] : ['#fff', '#a8ecff', '#ffd24a'], 620);
      scars = [...scars, { x, y }].slice(-12);
      if (still.matches) return;
      shake = 1;
      flash = 1;
    },

    win({ x, y }) {
      burst(x, y, 160, ['#fff', WON, SAFE, '#e3ee4e'], 900);
      rings.push({ x, y, age: 0, color: WON }, { x, y, age: -0.15, color: SAFE });
    },

    draw(game, now, dt) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!course || !layers.panel) return;

      const { state, tip } = game;
      const hurry = state === 'running' && game.left <= HOT;
      level.on = ease(level.on, game.powered || state === 'over' ? 1 : 0, dt, game.powered ? 14 : 7);
      level.hot = ease(level.hot, hurry || state === 'over' ? 1 : 0, dt, 10);
      level.won = ease(level.won, state === 'won' ? 1 : 0, dt, 8);
      shake = Math.max(0, shake - dt * 2.8);
      flash = Math.max(0, flash - dt * 5);
      if (shake) ctx.translate(Math.sin(now / 13) * 12 * shake * ratio, Math.cos(now / 17) * 9 * shake * ratio);

      const put = (name, alpha) => {
        if (alpha < 0.01) return;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(layers[name], 0, 0);
        ctx.globalAlpha = 1;
      };
      const wave = still.matches ? 0 : 0.06 * Math.sin(now / 90) + 0.04 * Math.sin(now / 37);
      const beat = hurry && !still.matches ? 0.25 * Math.cos(game.left * TAU) : 0; // once per second
      put('panel', 1);
      put('off', 1);
      put('on', (0.9 + wave) * level.on);
      put('hot', (0.75 + beat) * level.hot);
      put('won', level.won);

      ctx.save();
      ctx.transform(scale * ratio, 0, 0, scale * ratio, origin.x * ratio, origin.y * ratio);
      for (const { x, y } of scars) {
        const burn = ctx.createRadialGradient(x, y, 0, x, y, 22);
        burn.addColorStop(0, '#000c');
        burn.addColorStop(1, '#0000');
        ctx.fillStyle = burn;
        circle(x, y, 22);
        ctx.fill();
      }
      drawSpot(course.start, START, SAFE, game.powered ? 'GO' : 'START', state === 'ready' || state === 'armed', now);
      drawSpot(course.goal, GOAL, WON, 'GOAL', game.powered || state === 'won', now);
      if (level.on > 0.5 && !level.won) drawPulses(now);
      drawObstacles(game, level.won > 0.5 ? RAILS.won : level.hot > 0.5 ? RAILS.hot : level.on > 0.5 ? RAILS.on : RAILS.off);
      drawFuse(game, now);
      if (tip) {
        trail = [...trail, tip].slice(still.matches ? -1 : -16);
        if (state === 'running') drawArcs(game);
        drawRod(tip, game.powered || state === 'won' ? SAFE : '#9fb6c0');
      } else {
        trail = [];
      }
      drawSparks(dt);
      ctx.restore();

      if (flash) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.3})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    },
  };
}
