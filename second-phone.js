// A second phone can join a game for two. It scans its own code, which is the
// pairing link with SECOND after the token. It can only play: its tilt and its
// pad go to the PC page, and never to the cursor, the keyboard or Windows.
import { padText } from './remote-control.js';

export const SECOND = '-2';

// 1 for the remote, 2 for a second player, 0 for a wrong token.
export function seatOf(token, isToken) {
  if (typeof token !== 'string') return 0;
  if (token.endsWith(SECOND) && isToken(token.slice(0, -SECOND.length))) return 2;
  return isToken(token) ? 1 : 0;
}

const WAITING = { title: 'Player 2', help: 'Waiting for a game for two on the PC.', pad: true };

// What the second phone shows: always its game pad, never the remote's buttons.
export function guestState(game) {
  return { t: 'state', ref: { heading: 0, pitch: 0, slipRight: 0, slipUp: 0 }, paused: false, playing: true, game: padText(game) ?? WAITING, slow: false, spread: 18, zoom: 1 };
}

const validQuaternion = (q) => Array.isArray(q) && q.length === 4 && q.every(Number.isFinite) && Math.abs(Math.hypot(...q) - 1) < 0.01;

// What of a message from the second phone may go on to the PC page, marked as player 2. Nothing else does.
export function fromGuest(msg) {
  if (msg?.t === 'm' && validQuaternion(msg.q) && Number.isFinite(msg.s)) return { t: 'm', q: msg.q, s: msg.s, p: 2 };
  if (msg?.t === 'b' && typeof msg.k === 'string' && /^[a-z]{1,12}$/.test(msg.k)) return { t: 'b', k: msg.k, d: msg.d ? 1 : 0, p: 2 };
  return null;
}
