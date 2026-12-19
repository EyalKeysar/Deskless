// The phones connected at once, like controllers on a console. Each gets a
// player number and a color. The lowest number connected is the main one: it
// moves the real cursor. The others only point at the PC's console page.
import { Aim } from './public/shared/motion.js';

export const COLORS = ['#4f9dff', '#ff5a5f', '#3ddc84', '#ffc531']; // blue, red, green, yellow
export const MAX_PLAYERS = COLORS.length;

export class Players {
  constructor({ spread = 18 } = {}) {
    this.spread = spread;     // pointer speed for new players
    this.slots = new Map();   // number -> player
    this.lastNumber = new Map(); // device -> the number it had, to give it back after a reload or a drop
  }

  get main() {
    let main = null;
    for (const player of this.slots.values()) if (!main || player.n < main.n) main = player;
    return main;
  }

  get all() { return [...this.slots.values()].sort((a, b) => a.n - b.n); }

  byDevice(device) { return this.all.find((p) => p.device === device) ?? null; }

  // A phone says hello. Returns its player, the same one again for the same
  // device, or null when every slot is taken.
  join(device) {
    const same = this.byDevice(device);
    if (same) return same;
    const free = (n) => n >= 1 && n <= MAX_PLAYERS && !this.slots.has(n);
    const before = this.lastNumber.get(device);
    const n = free(before) ? before : [...Array(MAX_PLAYERS).keys()].map((i) => i + 1).find(free);
    if (!n) return null;
    const player = { n, color: COLORS[n - 1], device, ws: null, sid: null, aim: new Aim(this.spread), ping: null, down: false };
    this.slots.set(n, player);
    this.lastNumber.set(device, n);
    return player;
  }

  leave(player) {
    if (this.slots.get(player.n) === player) this.slots.delete(player.n);
  }

  // What the console page shows about each controller.
  summary() {
    const main = this.main;
    return this.all.map((p) => ({ n: p.n, color: p.color, main: p === main, ping: p.ping, centered: p.aim.centered }));
  }
}
