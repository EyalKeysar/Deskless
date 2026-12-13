# Phone remote for this PC

Use an Android phone, in one hand, to move the real Windows cursor, in every app.

| Point and click | Slide to zoom | Hold for shortcuts | Type |
| :---: | :---: | :---: | :---: |
| <img src="docs/remote.png" width="200" alt="The remote: a big Click pad, with Re-center and Right-click below it"> | <img src="docs/zoom.png" width="200" alt="Sliding sideways from Re-center, zoomed to 3 times"> | <img src="docs/right.png" width="200" alt="Holding Right-click shows Switch window above it and Back to its left"> | <img src="docs/typing.png" width="200" alt="The remote made smaller, above the phone's keyboard"> |

## Set up

1. Double-click `start.bat` (needs Node.js). It opens http://localhost:7780.
2. Scan the code with the phone, on the same router as the PC.
3. Chrome warns about the certificate this PC made for itself: **Advanced > Proceed**.
4. Tap **Start**, point the phone at the middle of your main screen and tap the big pad.

You can close the page after that. Keep the server window open.

## Controls

| On the phone | What it does |
| --- | --- |
| Tap the pad | Click |
| Hold the pad and move the phone | Drag |
| Slide up or down on the pad | Scroll. Flick to keep going |
| Slide sideways on the pad | Left and right arrow keys |
| Tap Re-center | Make the current direction the middle of the main screen |
| Slide from Re-center | Right to zoom in around the cursor, up to 6×, and left to zoom out. Up to open the phone's keyboard, down to hide it |
| Tap Right-click | Right-click |
| Slide from Right-click | Up to show all open windows, left to go back (in browsers and folders). Slide back to the button before letting go to cancel |
| Pause | The PC ignores the phone until you tap Resume |
| Slower / Faster | Pointer speed |
| Left hand / Right hand | Mirror the layout for your other thumb |

Pointing gets finer as you zoom in, and pushing an edge slides the view. With the keyboard open,
every key goes straight to the PC, and the pad and buttons keep working above it.

The outer screen edges work like they do for a mouse: push past one and the cursor leaves it
as soon as you turn back. That also lines up a pointer that has drifted. Lowering the phone
to your lap doesn't count as a push.

The normal mouse still works, and wins until the phone clearly moves.

Windows blocks this from controlling programs that run as administrator.

Anyone with the pairing link on your network can control the cursor, so don't share it.
`.data` holds the link's code and the certificate. Delete it to make new ones.

If the phone can't open the page, try the other address under the code, or allow Node.js
on private networks in Windows Firewall.

## On the PC page

Besides the code to scan, http://localhost:7780 has a tennis game you play by swinging the phone,
and a motion test that shows how the phone is being held.

<img src="docs/motion-test.png" width="640" alt="The motion test: a 3D phone that turns along with the real one">

## Files

- `server.js` links the phone to the PC
- `remote-control.js` decides where the cursor goes, what buttons do, zoom and typing
- `windows-input.js` moves the cursor, presses buttons, types and zooms in Windows
- `public/phone` is the remote, `public/screen` is the PC page with tennis and the motion test
- `public/phone/slide-button.js` is how the two bottom buttons tell taps and slide directions apart
- `public/shared/motion.js` turns phone angles into a pointer and swings
- `public/shared/pad.js` tells taps, holds and slides apart. Its timings are at the top
- `public/shared/typing.js` turns what the phone's keyboard does into key presses
- `docs` has the pictures on this page
- `npm test` runs the checks
