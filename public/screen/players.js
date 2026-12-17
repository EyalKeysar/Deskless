// The controllers connected to this console: the bar of player chips along the bottom,
// and a pointer for every player whose phone doesn't move the real cursor.
import { play } from '/shared/sound.js';

const SLOTS = 4;
const STALE_MS = 1500; // a pointer that stops moving fades, e.g. while its phone is lowered

const CROWN = '<svg viewBox="0 0 16 12" aria-hidden="true"><path d="M1 3l3.5 3L8 1l3.5 5L15 3l-1.6 8H2.6z" fill="currentColor"/></svg>';
const ARROW = '<svg viewBox="0 0 24 30" aria-hidden="true"><path d="M2 2v23l6.2-5.8 4.3 9.3 4-1.9-4.3-9.1H21z" fill="var(--c)" stroke="#0b0f1a" stroke-width="2" stroke-linejoin="round"/></svg>';

// The server sends where a phone points as fractions of the main monitor. The page only knows
// where its own window sits on that monitor, so this assumes the page is on the main monitor and
// guesses the browser's frame (side borders split evenly, toolbars all on top). It's exact in
// fullscreen and a few pixels off otherwise.
export function screenToPage(x, y) {
  return {
    x: x * screen.width - screenX - (outerWidth - innerWidth) / 2,
    y: y * screen.height - screenY - (outerHeight - innerHeight),
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function pingClass(ms) {
  if (ms == null) return '';
  return ms < 40 ? 'good' : ms < 100 ? 'ok' : 'bad';
}

function el(tag, className, html = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = html;
  return node;
}

export function createPlayers({ bar, layer, onAdd }) {
  let players = [];
  let readings = 0;
  const ghosts = new Map(); // player number -> pointer on the page

  // --- Controller bar -------------------------------------------------------

  // The slots stay in place and only change their text, so a focused or hovered
  // "Add controller" button isn't swapped out under the pointer every second.
  const slots = Array.from({ length: SLOTS }, (_, i) => {
    const btn = el('button', 'slot empty', '<i class="dot"></i><b class="tag"></b><span class="name"></span><span class="ping"></span>');
    btn.type = 'button';
    btn.querySelector('.tag').textContent = `P${i + 1}`;
    btn.addEventListener('click', () => { if (btn.classList.contains('empty')) onAdd(); });
    bar.append(btn);
    return btn;
  });

  function showSlot(btn, player, firstEmpty) {
    const name = btn.querySelector('.name');
    const ping = btn.querySelector('.ping');
    btn.classList.toggle('empty', !player);
    btn.classList.toggle('main', !!player?.main);
    btn.classList.toggle('idle', !!player && !player.centered);
    btn.classList.toggle('add', !player && firstEmpty);
    btn.tabIndex = player ? -1 : 0;
    if (player) btn.style.setProperty('--c', player.color); else btn.style.removeProperty('--c');

    if (!player) {
      name.textContent = firstEmpty ? '+ Add controller' : 'Scan to join';
      ping.textContent = '';
      ping.className = 'ping';
      btn.title = 'Show the code to connect another phone';
      return;
    }
    if (!player.centered) name.textContent = 'Point & tap to start';
    else if (player.main) name.innerHTML = `${CROWN} Cursor${readings ? ` <small>${readings}/s</small>` : ''}`;
    else name.textContent = 'Player';
    ping.textContent = player.ping == null ? '– ms' : `${Math.round(player.ping)} ms`;
    ping.className = `ping ${pingClass(player.ping)}`;
    btn.title = `Player ${player.n}${player.main ? ', moves the cursor' : ''}`;
  }

  function render() {
    const byNumber = new Map(players.map((p) => [p.n, p]));
    let firstEmpty = true;
    slots.forEach((btn, i) => {
      const player = byNumber.get(i + 1);
      showSlot(btn, player, !player && firstEmpty);
      if (!player) firstEmpty = false;
    });
    const main = players.find((p) => p.main);
    if (main) document.body.style.setProperty('--main', main.color);
  }

  // --- Pointers of the other players ----------------------------------------

  function ghostFor(n) {
    let g = ghosts.get(n);
    if (!g) {
      const node = el('div', 'ghost', `${ARROW}<b>P${n}</b>`);
      layer.append(node);
      g = { node, x: NaN, y: NaN, tx: 0, ty: 0, down: false, over: null, last: 0 };
      ghosts.set(n, g);
    }
    const player = players.find((p) => p.n === n);
    if (player) g.node.style.setProperty('--c', player.color);
    return g;
  }

  function dropGhost(n) {
    const g = ghosts.get(n);
    if (!g) return;
    hover(g, null);
    g.node.remove();
    ghosts.delete(n);
  }

  // The button under a pointer lights up in that player's color.
  function hover(g, btn) {
    if (btn === g.over) return;
    if (g.over) {
      g.over.classList.remove('ghost-hover');
      g.over.style.removeProperty('--ghost');
    }
    g.over = btn;
    if (btn) {
      btn.style.setProperty('--ghost', g.node.style.getPropertyValue('--c'));
      btn.classList.add('ghost-hover');
      play('hover');
    }
  }

  function ripple(x, y, color) {
    const ring = el('span', 'ripple');
    ring.style.cssText = `left:${x}px; top:${y}px; --c:${color}`;
    ring.addEventListener('animationend', () => ring.remove());
    layer.append(ring);
  }

  // Only a pointer that's really on the page can press things; past an edge it just waits there.
  function buttonAt(x, y, onPage) {
    if (!onPage) return null;
    return document.elementFromPoint(x, y)?.closest('button') ?? null;
  }

  function cursor({ n, x, y, down }) {
    const player = players.find((p) => p.n === n);
    if (!player || player.main) return;
    const g = ghostFor(n);
    const at = screenToPage(x, y);
    const onPage = at.x >= 0 && at.y >= 0 && at.x < innerWidth && at.y < innerHeight;
    g.tx = clamp(at.x, 0, innerWidth - 2);
    g.ty = clamp(at.y, 0, innerHeight - 2);
    if (Number.isNaN(g.x)) { g.x = g.tx; g.y = g.ty; } // appear where it points, don't fly in
    g.last = performance.now();

    const btn = buttonAt(g.tx, g.ty, onPage);
    hover(g, btn);
    if (down && !g.down) {
      ripple(g.tx, g.ty, player.color);
      btn?.click();
    }
    g.down = !!down;
    g.node.classList.toggle('down', g.down);
  }

  // Eases each pointer toward where its phone points; the messages come at about 60 a second,
  // so this only smooths the steps without adding noticeable lag.
  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    const k = 1 - Math.exp(-dt * 30);
    for (const g of ghosts.values()) {
      g.x += (g.tx - g.x) * k;
      g.y += (g.ty - g.y) * k;
      g.node.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
      g.node.classList.toggle('stale', now - g.last > STALE_MS);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // --- The main player's ring -----------------------------------------------

  // The main phone moves the real mouse, so a ring in its color follows the mouse on this page.
  const ring = el('div', 'main-ring');
  ring.hidden = true;
  layer.append(ring);
  document.addEventListener('mousemove', (e) => {
    ring.hidden = !players.some((p) => p.main);
    ring.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
  });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) ring.hidden = true; });

  return {
    get count() { return players.length; },
    set(list) {
      players = [...list].sort((a, b) => a.n - b.n);
      for (const n of [...ghosts.keys()]) {
        if (!players.some((p) => p.n === n && !p.main)) dropGhost(n);
      }
      for (const n of ghosts.keys()) ghostFor(n); // a player's color can change with its slot
      if (!players.some((p) => p.main)) ring.hidden = true;
      render();
    },
    cursor,
    // How many motion readings the main phone sent in the last second.
    readings(perSecond) {
      readings = perSecond;
      render();
    },
  };
}
