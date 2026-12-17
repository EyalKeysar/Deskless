// The Live Wire courses, from easy to hard. A board is 1600 by 800 units, with y
// going down. When the board fills the main screen and the phone has its normal
// pointer speed, turning the phone by one degree moves the tip about 55 units.
//
//   path       [x, y, half the width of the path there], from start to goal
//   round      how far from a corner its bend begins. 0 keeps corners sharp
//   rooms      [x, y, radius] of round open spaces
//   limit      seconds
//   obstacles  ball: slides between two points and back
//              bar: turns around a point, with one or two arms
//              gate: two halves that meet in the middle of the path. `open` is
//              the part of each period it stays open, `across` the angle it closes at
// Every period is in seconds, and a phase of 0.5 starts half a period later.

export const COURSES = [
  {
    id: 'warm-up', name: 'Warm-up', limit: 30, round: 220,
    path: [[150, 620, 86], [720, 620, 82], [880, 180, 80], [1450, 180, 76]],
  },
  {
    id: 'sawtooth', name: 'Sawtooth', limit: 40, round: 0,
    path: [[150, 620, 70], [420, 180, 68], [680, 620, 64], [940, 180, 60], [1190, 620, 56], [1460, 190, 54]],
  },
  {
    id: 'crossfire', name: 'Crossfire', limit: 60, round: 110,
    path: [[140, 140, 72], [1450, 140, 70], [1450, 400, 68], [150, 400, 66], [150, 660, 64], [1460, 660, 60]],
    obstacles: [
      { type: 'ball', from: [760, 35], to: [760, 245], r: 24, period: 4.4 },
      { type: 'ball', from: [1060, 505], to: [1060, 295], r: 24, period: 4 },
      { type: 'ball', from: [560, 295], to: [560, 505], r: 24, period: 3.6 },
      { type: 'ball', from: [860, 760], to: [860, 560], r: 24, period: 3.6 },
    ],
  },
  {
    id: 'turnstiles', name: 'Turnstiles', limit: 60, round: 0,
    path: [[130, 630, 60], [430, 280, 58], [800, 520, 54], [1170, 280, 50], [1470, 630, 48]],
    rooms: [[430, 280, 165], [800, 520, 165], [1170, 280, 165]],
    obstacles: [
      { type: 'bar', at: [430, 280], length: 128, arms: 1, period: 5 },
      { type: 'bar', at: [800, 520], length: 128, arms: 2, period: -8 },
      { type: 'bar', at: [1170, 280], length: 128, arms: 2, period: 7 },
    ],
  },
  {
    id: 'last-fuse', name: 'Last Fuse', limit: 75, round: 90,
    path: [[130, 130, 56], [1470, 130, 54], [1470, 660, 52], [150, 660, 50], [150, 395, 47], [1180, 395, 40]],
    rooms: [[860, 660, 128]],
    obstacles: [
      { type: 'gate', at: [620, 130], across: 90, half: 56, period: 4, open: 0.55 },
      { type: 'gate', at: [1060, 130], across: 90, half: 56, period: 4, open: 0.55, phase: 0.5 },
      { type: 'ball', from: [1385, 400], to: [1555, 400], r: 20, period: 3.4 },
      { type: 'bar', at: [860, 660], length: 94, arms: 1, period: 4.5 },
      { type: 'gate', at: [820, 395], across: 90, half: 44, period: 3.6, open: 0.6 },
    ],
  },
];
