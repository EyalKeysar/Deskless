// The evenings of Full Tray: what is carried, the walk to the table and what goes
// wrong on the way. Distances are in meters, seconds and degrees for the rest.

// What can stand on the tray. `r` is the foot and `h` the height. `grip` is how
// hard it is to start sliding: 0.14 holds up to 8 degrees. Tall things also tip over.
export const THINGS = {
  juice: { name: 'juice', r: 0.034, h: 0.11, mass: 0.4, grip: 0.15, price: 4 },
  coffee: { name: 'coffee', r: 0.052, h: 0.06, mass: 0.4, grip: 0.17, price: 3 },
  burger: { name: 'burger', r: 0.085, h: 0.09, mass: 0.7, grip: 0.18, price: 12 },
  pasta: { name: 'pasta', r: 0.085, h: 0.06, mass: 0.7, grip: 0.17, price: 14 },
  soup: { name: 'soup', r: 0.07, h: 0.06, mass: 0.7, grip: 0.15, price: 8 },
  sundae: { name: 'sundae', r: 0.036, h: 0.16, mass: 0.4, grip: 0.15, price: 7, tall: true },
  wine: { name: 'glass of wine', r: 0.034, h: 0.17, mass: 0.3, grip: 0.14, price: 9, tall: true },
  bottle: { name: 'bottle', r: 0.037, h: 0.25, mass: 1, grip: 0.14, price: 24, tall: true },
  cake: { name: 'cake', r: 0.1, h: 0.16, mass: 1.5, grip: 0.16, price: 30 },
  orange: { name: 'orange', r: 0.038, h: 0.076, mass: 0.2, grip: 0, price: 5, rolls: true },
};

// things   [what, x, y] on the tray, from its middle: x to the right, y away from you
// walk     meters to go straight, or 'right' and 'left' for a turn, with its degrees
// events   [meters from the start, what happens]. bump: a guest backs into the waiter.
//          dog: it runs across, so he stops short. child: he steps aside.
//          Or something more to carry, like 'wine'
// pace     walking speed in meters per second
// grip     makes everything on the tray less (above 1) or more (below 1) slippery
// lip      how hard something must push to go over the edge: 9.8 is its whole weight
export const LEVELS = [
  {
    id: 'lunch', name: 'First shift', about: 'A quiet lunch and one short walk',
    pace: 1.25, grip: 1.1, lip: 2.8, tip: 8, light: 'noon',
    things: [['burger', -0.1, 0.06], ['juice', 0.07, 0.1], ['juice', 0.12, -0.02], ['coffee', -0.02, -0.12]],
    walk: [9, ['right', 90], 8, ['left', 90], 7],
    events: [[7, 'bump'], [17, 'bump']],
  },
  {
    id: 'rush', name: 'Lunch rush', about: 'Everybody is hungry, and somebody let the dog in',
    pace: 1.4, grip: 0.95, lip: 2.4, tip: 12, light: 'noon',
    things: [['pasta', -0.11, 0.03], ['sundae', 0.06, 0.14], ['juice', 0.13, 0.03], ['coffee', 0.04, -0.11], ['juice', 0.02, 0.03]],
    walk: [9, ['right', 90], 8, ['right', 90], 8, ['left', 90], 6, ['left', 90], 7],
    events: [[6, 'bump'], [15, 'dog'], [21, 'juice'], [27, 'bump'], [34, 'dog'], [42, 'bump']],
  },
  {
    id: 'dinner', name: 'Dinner for six', about: 'Wine, candles, and children playing tag',
    pace: 1.4, grip: 0.95, lip: 2.3, tip: 20, light: 'evening',
    things: [['bottle', 0, 0.02], ['wine', 0.11, 0.1], ['wine', 0.14, -0.03], ['soup', -0.12, 0.08], ['pasta', -0.05, -0.14]],
    walk: [7, ['left', 90], 5, ['right', 90], 7, ['right', 90], 15, ['right', 90], 7, ['right', 60], 4],
    events: [[5, 'child'], [11, 'wine'], [17, 'bump'], [23, 'child'], [29, 'dog'], [35, 'wine'], [41, 'bump'], [47, 'child']],
  },
  {
    id: 'party', name: 'Birthday party', about: 'The cake must arrive. So must the oranges',
    pace: 1.45, grip: 0.9, lip: 2.2, tip: 30, light: 'night',
    things: [['cake', 0, 0.06], ['orange', 0.14, 0], ['wine', -0.15, 0.02], ['wine', -0.11, -0.1], ['coffee', 0.07, -0.13]],
    walk: [8, ['right', 90], 6, ['left', 60], 5, ['left', 120], 16, ['left', 90], 12, ['left', 90], 3],
    events: [[5, 'bump'], [11, 'orange'], [17, 'child'], [23, 'dog'], [28, 'wine'], [33, 'bump'], [38, 'child'], [43, 'orange'], [48, 'dog'], [54, 'bump']],
  },
];

const STEP = 0.05;
const TURN_RADIUS = 1.25;

// Lays the walk out on the floor. Returns at(meters) with the spot there, which way
// the waiter faces (clockwise, in radians) and how sharply the walk bends.
export function layWalk(walk) {
  let bends = [];
  for (const part of walk) {
    const [way, degrees] = Array.isArray(part) ? part : [null, 0];
    const length = way ? TURN_RADIUS * degrees * Math.PI / 180 : part;
    const bend = way ? (way === 'right' ? 1 : -1) / TURN_RADIUS : 0;
    for (let i = Math.round(length / STEP); i > 0; i--) bends.push(bend);
  }
  // People ease into a turn, so spread every bend out a little. Twice makes it round.
  const reach = 8;
  for (let times = 0; times < 2; times++) {
    bends = bends.map((_, i) => {
      let sum = 0;
      for (let k = i - reach; k <= i + reach; k++) sum += bends[k] ?? 0;
      return sum / (reach * 2 + 1);
    });
  }
  let x = 0;
  let y = 0;
  let facing = 0;
  const spots = bends.map((bend) => {
    const spot = { x, y, facing, bend };
    facing += bend * STEP;
    x += Math.sin(facing) * STEP;
    y += Math.cos(facing) * STEP;
    return spot;
  });
  const length = (spots.length - 1) * STEP;
  return {
    spots,
    length,
    at(meters) {
      const place = Math.min(length, Math.max(0, meters)) / STEP;
      const i = Math.min(spots.length - 2, Math.floor(place));
      const part = place - i;
      const mix = (key) => spots[i][key] + (spots[i + 1][key] - spots[i][key]) * part;
      return { x: mix('x'), y: mix('y'), facing: mix('facing'), bend: mix('bend') };
    },
  };
}
