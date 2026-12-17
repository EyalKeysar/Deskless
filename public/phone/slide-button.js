// A button you can tap, or slide from in a direction. Holding it shows which
// directions there are. A direction is chosen while the thumb is out there and
// happens on letting go, so sliding back to the start cancels it.

const HOLD_MS = 300;
const SLIDE = 20; // pixels. Less than this is a tap

// hints      element shown while sliding, with a [data-way] child per direction
// ways()     the directions that work right now: 'up', 'down', 'left', 'right'
// onWay(way) runs on letting go, or at once for directions listed in `atOnce`
// onSideways(pixels)  if given, sliding sideways runs this all along instead
// tapAfterHold        whether letting go after just holding still counts as a tap
// onHold(down)        if given, a thumb resting still holds the button down instead
//                     of showing the directions: down true, then false on letting go
export function createSlideButton({ button, hints, ways, onWay, onSideways, onTap, onTouch, onHold, canStart, canSlide, atOnce = [], tapAfterHold = false }) {
  let touch = null; // { id, x, y, timer, held, holding, moved, sideways, way }

  // Shows only the named hints, or all that work now.
  function showHints(only) {
    const shown = only ?? [...ways(), ...(onSideways ? ['sideways'] : [])];
    for (const hint of hints.children) hint.hidden = !shown.includes(hint.dataset.way);
    hints.hidden = false;
    document.body.classList.add('sliding');
  }

  function choose(way) {
    if (way === touch.way) return;
    touch.way = way;
    for (const hint of hints.children) hint.classList.toggle('chosen', hint.dataset.way === way);
    if (way) navigator.vibrate?.(15);
  }

  function end(letGo) {
    if (!touch) return;
    const { timer, held, holding, moved, way } = touch;
    clearTimeout(timer);
    choose(null);
    touch = null;
    hints.hidden = true;
    document.body.classList.remove('sliding');
    button.classList.remove('down');
    if (holding) onHold(false);
    onTouch(false);
    if (!letGo || holding) return;
    if (way && way !== 'sideways') onWay(way);
    else if (!moved && (!held || tapAfterHold)) onTap();
  }

  button.addEventListener('pointerdown', (e) => {
    if (touch || !canStart()) return;
    const timer = setTimeout(() => {
      if (!canSlide()) return;
      touch.held = true;
      navigator.vibrate?.(25);
      if (onHold) {
        touch.holding = true;
        onHold(true);
        return;
      }
      showHints();
    }, HOLD_MS);
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, timer, held: false, holding: false, moved: false, sideways: false, way: null };
    button.setPointerCapture(e.pointerId);
    button.classList.add('down');
    onTouch(true);
  });

  button.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touch?.id || touch.holding) return; // the thumb may drift while holding
    const [dx, dy] = [e.clientX - touch.x, e.clientY - touch.y];
    if (touch.sideways) {
      touch.x = e.clientX;
      onSideways(dx);
      return;
    }
    const far = Math.hypot(dx, dy) >= SLIDE;
    if (!far && !touch.moved) return;
    const first = !touch.moved;
    touch.moved = true;
    clearTimeout(touch.timer);
    if (!canSlide()) return;
    const level = Math.abs(dx) > Math.abs(dy);
    if (first && level && onSideways) {
      touch.sideways = true;
      touch.x = e.clientX; // start from here, so it doesn't jump
      showHints(['sideways']);
      choose('sideways');
      return;
    }
    if (first) showHints(onSideways && ways());
    const way = level ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    choose(far && ways().includes(way) ? way : null);
    if (atOnce.includes(touch.way)) {
      const now = touch.way;
      end(false);
      onWay(now);
    }
  });

  button.addEventListener('pointerup', (e) => { if (e.pointerId === touch?.id) end(true); });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (e) => { if (e.pointerId === touch?.id) end(false); });
  }
  button.addEventListener('click', (e) => { if (e.detail === 0) onTap(); }); // screen readers

  return { cancel: () => end(false), get active() { return !!touch; } };
}
