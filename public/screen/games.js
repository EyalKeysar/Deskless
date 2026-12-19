import { safeHands } from './safe-hands-page.js';
import { createCityWings } from './city-wings/page.js';
import { createUnicycle } from './unicycle/page.js';
import { createSkipping } from './skipping.js';
import { createFullTray } from './full-tray-game.js';
import { createLiveWire } from './live-wire-page.js';

// The motion games that plug in to the PC page, in the order of their tiles.
// Each entry is a function that gets these tools:
//
//   renderer     the page's WebGL renderer, for games that draw with three.js
//   aim          how the phone is held (motion.js), always up to date
//   ready()      whether a phone is connected and centered. Pause the game if not
//   fx(buzz, sound)  buzzes the phone for some ms, or a pattern like [40, 60, 40],
//                and plays a sound from sound.js on the phone
//   play(sound)  plays a sound on the PC
//   update()     call this when `playing` changed
//   go('home')   leaves the game
//   second       for a game for two, a second phone that only plays:
//                { aim, on(), fx(buzz, sound), link() }. link() is { url, qr }, the
//                code for the second phone to scan, or null before the server sent it
//
// and returns an object with:
//
//   id, name     a short word for the page, and the name people see
//   icon         a 160 by 100 <svg> for the tile, as text
//   css          the address of its style sheet, if it has one
//   el           its <section>. Buttons in it with data-go="home" leave the game
//   phone        { title, help, pad } what the phone's big pad says during the game,
//                and whether it can be pressed. A tight grip presses it easily
//   playing()    whether a round is on. The phone then doesn't move the cursor, so
//                buttons on the PC page can only be used when this is false
//
// and any of these, called only while the game is open:
//
//   enter(), leave()     it was opened or closed
//   motion(ms)           a new reading from the phone, with its own clock
//   swing({ speed, strength })   the phone was swung
//   pad(down)            the pad was pressed or let go, during a round
//   button(key, down)    any button on the phone was pressed or let go, also
//                        between rounds. 'center' means the cursor is about to jump
//   frame(dt, now)       draw a picture. dt is in seconds
//   resize(width, height)        also called once at the start
//   phone2               like `phone`, for the second phone's pad
//   second()             the second phone came or went, or its code changed
//   motion2(ms), button2(key, down)   the same as motion and button, from the second phone
export const GAMES = [
  safeHands,
  createCityWings,
  createUnicycle,
  createSkipping,
  createFullTray,
  createLiveWire,
];
