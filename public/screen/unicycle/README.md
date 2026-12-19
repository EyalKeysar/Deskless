# One Wheel, for whoever changes it next

How to play is in the main README. This is why it works the way it does, and how the models were made.

## The files

- `ride.js` the riding rules, with no drawing. The formulas are at the top, every number below them
- `course.js` the plaza: things to bump into, stars, slalom gates, where you start
- `page.js` the game's page: menus, the hold screen, phone input, sounds, best times
- `view.js` the 3D drawing: rider, unicycle, plaza, camera, dust
- `hud.js` the balance dial, `sound.js` the wheel's hum, `models.js` loads `models/*.glb`
- `test/unicycle.test.js` rides it with made-up phones: standing still, riding, falling each way, hops, jump turns, getting back on

## The riding, and why

**The lean is the throttle.** The phone sets where the rider's body leans, and the wheel rolls by
itself to stay under it, like a real unicycle. Lean forward and it rolls forward to catch you; lean
more and it goes faster; lean back to brake, stop, and back up. A steady lean settles at a steady
speed, about 15° for top speed.

We tried a throttle first: drag the pad up to go, and lean to keep up with it. Players found it
confusing and it was taken out. Don't bring back a stick for speed without trying it on a phone.

**The game is about the wheel's limits.** The wheel catches almost any lean, so falls come from
asking for more than it can do: leaning past top speed, a big lean from standing still that it
can't speed up for, or yanking back at speed that it can't brake for. The difference between how
you lean and how the ride needs you to lean is the error. Past what the wheel can follow it grows by
itself, and at 38° you fall.

**Standing still has to be easy.** Phones shake in a hand. Near standing still, a couple of degrees
of lean only creeps (the `tanh` in `steady()`), and small errors have weak gravity (`DEAD`). If
standing gets twitchy, look there first.

**More forgiving than real life, on purpose.** A real fall is about 12° and takes about 0.4 s. Here
it's 38° and well over a second, so you can see it coming on the dial and save it. **Help with
balance** in the menu scales this: Easy is 0.6× gravity and falls at 45°; Wild is 1.4× and 32°.

**Sideways, leaning is turning**, and riding faster is steadier. Riding backward turns the way you
lean, not mirrored: intuitive over realistic.

**Getting back on is one swoop of the phone up**, not a shake. A long shake felt like a chore.
The rider jumps onto the loose wheel if it's within 3 m and keeps 60% of the speed they fell at,
then gets a moment of grace to level the phone.

**Moves:** tap the pad to hop (over curbs and to the high stars). Flick the phone sideways for a
quick 90° jump turn; the swing back is ignored.

**The balance dial** shows things relative to upright, never relative to the target. The cross is
upright, the dot is your phone, and the ring is where the ride needs you. An earlier version
moved the dot by itself as the target changed, which players found strange. Its colour goes green →
amber → red as you near a fall.

## The models

The unicycle and the plaza props in `models/` were made on the Mac at `rave@rave-ai.rave`:

1. A picture from a prompt (the image server on port 8765), in a bright, low-poly toy style to match City Wings.
2. The picture into a 3D model with TRELLIS.2 (`/v1/photo3d` on the Blender tool on port 8766). About 5 minutes each.
3. Clean-up in Blender: join, stand it up, scale to meters, simplify, and turn its picture into
   colours on the corners. Simplifying a model that still had its picture made it speckled, so
   every model here has only corner colours and no pictures.

The scripts are in `~/claude-gen/` there: `gen3d.py OUTDIR NAME "prompt" [--image x.png] [--height-m 1.0]`
does steps 1 and 2, and `post.py` step 3. The work files are in `~/claude-gen/onewheel/`.

By hand afterwards:
- The frame was cut out of a whole generated unicycle. `wheel.glb` is a wheel on its own, so it can spin.
- The fountain, planter and kiosk are stretched in `view.js` to fit the size of what you bump into in
  `course.js`. The planter and kiosk look a bit off because of this.
- Each model is 70–220 KB. Far away, `view.js` draws a rougher copy (`coarse()` in `models.js`).

If a model doesn't load, `view.js` draws its own simple shape instead, so the game never depends on them.

## Still rough

- The game hasn't been tuned on a real phone. The numbers in `ride.js` are the place to start.
- The generated trees are rounded while the hand-built pines are angular.
- The rider's legs are long and almost straight at the bottom of the pedal.
