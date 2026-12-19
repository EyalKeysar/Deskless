# Phone remote for this PC

Use an Android phone or iPhone, in one hand, to move the real Windows cursor, in every app.

| Click | Zoom | Shortcuts | Type |
| :---: | :---: | :---: | :---: |
| <img src="docs/remote.png" width="170" alt="The remote: a big Click pad, with Re-center and Right-click below it"> | <img src="docs/zoom.png" width="170" alt="Sliding sideways from Re-center, zoomed to 3 times"> | <img src="docs/right.png" width="170" alt="Holding Right-click shows Switch window above it and Back to its left"> | <img src="docs/typing.png" width="170" alt="The remote made smaller, above the phone's keyboard"> |

## Set up

1. Double-click `start.bat` (needs Node.js). It opens http://localhost:7780.
2. Scan the code with the phone, on the same router as the PC.
3. The phone warns about the certificate this PC made for itself. In Chrome: **Advanced > Proceed**.
   In Safari: **Show Details > visit this website**.
4. Tap **Start**, point the phone at the middle of your main screen and tap the big pad.

You can close the page after that. Keep the server window open.

### On an iPhone

Use Safari, and turn on Portrait Orientation Lock so the buttons don't turn while you point.
Tap **Allow** when it asks for motion access.

The first time, the remote shows how to trust the PC's certificate, because iPhones refuse the
connection without it. The key that signed it is deleted as soon as it's made, so trusting it lets
in this remote and nothing else. You need to do it again if the PC moves to another network, or
after about two years.

iPhones can't vibrate from a web page or hide Safari's bars, so you get neither. iPhone support
has only been tested with a simulated one so far.

## Controls

| On the phone | What it does |
| --- | --- |
| Tap the pad | Click |
| Hold the pad and move the phone | Drag |
| Slide up or down on the pad | Scroll. Flick to keep going |
| Slide sideways on the pad | Left and right arrow keys |
| Slide on the volume strip, at the edge | Up for louder, down for quieter. Tap it to mute |
| Tap Slow, below it | Slow the cursor down to 20% for small targets. It turns off again after your next click, or when you tap it again |
| Music and video buttons, below those | Previous, play or pause, and next, in whatever is playing on the PC |
| Tap Re-center | Make the current direction the middle of the main screen |
| Slide from Re-center | Right to zoom in around the cursor, up to 6×, and left to zoom out. Up to open the phone's keyboard, down to hide it |
| Tap Right-click | Right-click |
| Hold Right-click still and move the phone | Hold the right button down while the cursor moves: a right-drag, or open the menu somewhere else |
| Slide from Right-click | Up to show all open windows, left to go back (in browsers and folders). Slide back to the button before letting go to cancel |
| Pause | The PC ignores the phone until you tap Resume |
| Settings | Change the pointer speed, or mirror the buttons for your other thumb. You can keep pointing while it's open, to try the speed |

Pointing gets finer as you zoom in, and pushing an edge slides the view. With the keyboard open,
every key goes straight to the PC, and the pad and buttons keep working above it.

The outer screen edges work like they do for a mouse: push past one and the cursor leaves it
as soon as you turn back. That also lines up a pointer that has drifted. Lowering the phone
to your lap doesn't count as a push.

The normal mouse still works, and wins until the phone clearly moves.

Windows blocks this from controlling programs that run as administrator.

Anyone with the pairing link on your network can control the cursor, so don't share it.
`.data` holds the link's code and the certificate. Delete it to make new ones. An iPhone then
needs its setup again.

If the phone can't open the page, try the other address under the code, or allow Node.js
on private networks in Windows Firewall.

## More than one phone

Up to four phones can connect at once, like controllers on a console. Each gets a player number
and a color, and its remote takes on that color. Player 1 moves the real cursor. The others show
as cursors in their colors on the PC page, where their pad clicks its buttons. If player 1 leaves,
the next one takes over the real cursor. The PC page shows every controller with its ping.

## On the PC page

Besides the code to scan, http://localhost:7780 has seven games and a motion test.

**Tennis** is played by swinging the phone.

**Live Wire** needs a steady hand: guide the tip of a rod along a path between electric walls, and
reach the goal before the fuse burns down. There are five courses, with moving balls, turning bars
and gates that open and close. Put the tip on START to begin, and again after every zap. If it's
too hard, change the pointer speed in Settings on the phone. Once the phone is connected, a normal
mouse works too.

<img src="docs/live-wire.png" width="640" alt="Live Wire: a blue tip on its way through a winding path with glowing walls, gates and a turning bar">

| Pick a course | Touch a wall or a bar and start again |
| :---: | :---: |
| <img src="docs/live-wire-courses.jpg" width="310" alt="The five courses, with the best time of each"> | <img src="docs/live-wire-zap.jpg" width="310" alt="A zap halfway through the course with turning bars"> |

In **Safe Hands** you twist the phone like the dial of a safe. The right numbers can't be seen: the
phone clicks and buzzes when you reach one. Hold still there, then twist the other way, and freeze when
the guard's light comes by. iPhones can't buzz, so there you go by the sound. If you can't hear or feel
the clicks, turn on **Show clicks on the screen**.

<img src="docs/safe-hands.jpg" width="640" alt="Safe Hands: the guard's light slides over the dial of a safe">

In **City Wings** you hold the phone like a small toy plane and fly around a city, just for fun. Tilt it to turn,
tip it to climb or dive, and hold the big pad to go faster. There is nothing to lose: buildings are bouncy. There are
bridges to fly under, golden rings, 14 things to find, and day, sunset and night to fly in.

<img src="docs/city-wings.jpg" width="640" alt="City Wings: a white and red plane flies down the river toward a red bridge">

The plane has two guns, and there are three ways to use them. In a **Dogfight** you fight a computer pilot
(easy, normal or ace) until one of you has shot the other down 3, 5 or 10 times. Hold the pad to fire; the
guns help a little, so a shot that is nearly right finds its way. Flick your wrist to the side for a barrel
roll, and the bullets fly past. In a **Duel** a second phone scans its own code on the menu and the screen
splits in two, Red on the left and Blue on the right. The second phone can only play: it can't move the
PC's cursor or type. In **Target practice** you shoot the 24 drones over the city as fast as you can.

<img src="docs/city-wings-dogfight.jpg" width="640" alt="City Wings dogfight: the gun sight and a red box on the other plane, 69 m ahead, with bullets flying toward it">

<img src="docs/city-wings-duel.jpg" width="640" alt="City Wings duel: the screen split in two, each half following one player's plane">

In **One Wheel** you ride a unicycle around a sunny town plaza, holding the phone flat like in City Wings.
Tip the phone forward to ride, and the more you lean the faster you go. Lean back to slow down or roll
backward, and tilt it to turn. It's a balancing game: lean too far for the wheel to keep up and you fall,
and the dial under the rider shows how close you are. Flick your wrist for a jump turn, tap the pad to hop
over curbs and up to the high stars, and after a fall swoop the phone up to jump back on. Collect the 24 stars in **Free
ride**, or race through 14 gates in the **Slalom**, which keeps your best time.

In **Skipping Stones** the phone is a flat stone. Hold it flat and still to get ready, then pull
back and flick it across, like skipping a stone over a lake, with either hand. A gentle flick is
perfect, and swinging harder only makes the stone wobble. Bad throws are explained, like "Too steep.
Swing level with the water." There are three lakes, with bells, lily pads, rocks, grumpy ducks and
lanterns to light, and 2 to 4 friends can take turns. Each lake keeps its best throw.

<img src="docs/skipping-stones.jpg" width="640" alt="Skipping Stones: the stone in a hand, ready to throw over a calm lake at sunrise">

**Full Tray**: hold the phone flat like a waiter's tray. The tray on the screen tilts with it while
the waiter walks through a busy restaurant, and glasses, plates and bottles slide with their weight.
Guests back into the waiter, a dog runs past and the cook adds more. Where the tray's edge glows, things are
about to slide: lift that side a little. Three broken things end the round. There are four levels
of under a minute, and the best score of each is kept in the browser.

<img src="docs/full-tray.jpg" width="640" alt="Full Tray: the waiter carries a bottle, wine, soup and pasta on a tray while a child with a balloon runs toward him">

The **motion test** shows how the phone is being held.

<img src="docs/motion-test.png" width="640" alt="The motion test: a 3D phone that turns along with the real one">

## Files

- `server.js` links the phone to the PC
- `players.js` gives each connected phone a player number and color, and picks the one that moves the cursor
- `remote-control.js` decides where the cursor goes, what buttons do, zoom and typing
- `certificate.js` makes the certificate for the phone page
- `windows-input.js` moves the cursor, presses buttons, types and zooms in Windows
- `public/phone` is the remote, `public/screen` is the PC page with the games and the motion test
- `public/screen/games.js` is where more games plug in
- `public/screen/safe-hands.js` has the rules of Safe Hands, `safe-hands-view.js` the drawing and
  `safe-hands-page.js` the menus, text and sounds
- `public/screen/city-wings` is City Wings: `flight.js` has the flying rules, `city.js` the map and `page.js` the menu and sounds,
  `combat.js` the guns, the computer pilot and the score, and `fight-view.js` the bullets, fire and smoke
- `public/screen/unicycle` is One Wheel: `ride.js` has the balancing rules, `course.js` the plaza, `view.js`
  the drawing and `page.js` the menu, meters and sounds
- `second-phone.js` lets a second phone join with the pairing link plus `-2`; it can only send tilt and
  buttons to the PC page
- `models` has the City Wings plane as a CAD model: `city-wings-plane.sc` for SolidCraft, `city-wings-plane.step`
  for other CAD programs, and `city-wings-plane.json`, the steps that build it. The game draws
  `public/screen/city-wings/plane.glb`, a mesh exported from it
- `public/screen/skipping-throw.js` reads a stone throw from the phone's angles, `skipping-lake.js`
  has the lakes, the stone's flight and the turns, and `skipping-view.js` and `skipping-scenery.js`
  draw it. `skipping.js` puts it on the page
- `public/screen/live-wire.js` has the rules of Live Wire, `live-wire-courses.js` the courses,
  `live-wire-view.js` the drawing and `live-wire-page.js` its page, which plugs in through `games.js`
- `public/phone/slide-button.js` is how the two bottom buttons tell taps and slide directions apart
- `public/screen/full-tray.js` has the rules and physics of Full Tray, `full-tray-levels.js` its levels,
  `full-tray-game.js` its menus, `full-tray-view.js`, `-room.js`, `-people.js` and `-things.js` the drawing
- `public/shared/motion.js` turns phone angles into a pointer and swings
- `public/shared/pad.js` tells taps, holds and slides apart. Its timings are at the top
- `public/shared/typing.js` turns what the phone's keyboard does into key presses
- `docs` has the pictures on this page
- `npm test` runs the checks

## Authors

- **[Eyal Keysar](https://github.com/EyalKeysar)**: main author
- **Amir Rave**: iOS developer
