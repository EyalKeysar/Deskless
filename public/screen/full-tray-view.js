// Draws Full Tray: the tray, what happens on it and what falls off. The rules live in
// full-tray.js, the restaurant in full-tray-room.js and who walks in full-tray-people.js.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HANDS, makeActor, makeWaiter, place } from './full-tray-people.js';
import { createRoom, paint, picture } from './full-tray-room.js';
import { makeThing, SPILLS } from './full-tray-things.js';
import { LANDING, TRAY } from './full-tray.js';

const TRAY_HEIGHT = 1.12;
const BITS = 260;            // pieces of glass, food and confetti in the air at once
const SORRY = ['Oh, sorry!', 'Oops!', 'Didn’t see you!', 'Pardon me!'];
const OUCH = ['Oh no!', 'My order!', 'Good heavens!', 'Was that mine?', 'Waiter!', 'Encore!'];
const PARTY = [0xe2574c, 0xffc53d, 0x3f9c74, 0x0a8fb8, 0xf291ab];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const ease = (t) => t * t * (3 - 2 * t);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function makeTray() {
  const tray = new THREE.Group();
  const top = picture(512, 512, (c, w) => {
    c.fillStyle = '#31565f';
    c.fillRect(0, 0, w, w);
    const circle = (r, color, line) => {
      Object.assign(c, { strokeStyle: color, lineWidth: line });
      c.beginPath();
      c.arc(w / 2, w / 2, w * r, 0, Math.PI * 2);
      c.stroke();
    };
    for (const r of [0.14, 0.27, 0.4]) circle(r, '#ffffff24', 3);
    circle(0.465, '#f2c56bcc', 4);
  });
  const face = new THREE.Mesh(new THREE.CircleGeometry(TRAY, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: top, roughness: 0.55 }));
  face.receiveShadow = true;
  const edge = [[0.001, -0.012], [TRAY * 0.9, -0.012], [TRAY + 0.012, 0.004], [TRAY + 0.03, 0.026], [TRAY + 0.026, 0.03], [TRAY + 0.003, 0.006], [TRAY, 0]];
  const rim = new THREE.Mesh(
    new THREE.LatheGeometry(edge.map(([x, y]) => new THREE.Vector2(x, y)), 72),
    new THREE.MeshStandardMaterial({ color: 0xe9edf0, metalness: 0.85, roughness: 0.22, side: THREE.DoubleSide }),
  );
  rim.castShadow = true;
  tray.add(face, rim);
  return tray;
}

// A glowing part of the rim. Starts pointing to the right.
function makeGlow(color, arc, thick) {
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(TRAY + 0.028, thick, 10, 40, arc).rotateZ(-arc / 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, fog: false }),
  );
  glow.position.y = 0.032;
  glow.visible = false;
  return glow;
}

// Words over somebody's head, or a crash on the floor.
const bubbles = new Map();
function bubblePicture(text, crash) {
  if (!bubbles.has(text)) {
    bubbles.set(text, picture(512, 200, (c, w, h) => {
      Object.assign(c, { font: `700 ${crash ? 84 : 56}px "Segoe UI", system-ui, sans-serif`, textAlign: 'center', textBaseline: 'middle' });
      c.beginPath();
      if (crash) {
        for (let i = 0; i < 28; i++) {
          const a = i / 28 * Math.PI * 2;
          c.lineTo(w / 2 + Math.cos(a) * (i % 2 ? 190 : 248), h / 2 + Math.sin(a) * (i % 2 ? 68 : 94));
        }
        c.closePath();
        Object.assign(c, { fillStyle: '#ffd24a', strokeStyle: '#c22f2f', lineWidth: 7 });
        c.fill();
        c.stroke();
        c.fillStyle = '#c22f2f';
        c.fillText(text, w / 2, h / 2 + 4, 330);
        return;
      }
      const wide = Math.min(w - 12, c.measureText(text).width + 80);
      c.fillStyle = '#fff';
      c.roundRect((w - wide) / 2, 16, wide, 120, 50);
      c.moveTo(w / 2 - 24, 130);
      c.lineTo(w / 2, 184);
      c.lineTo(w / 2 + 24, 130);
      c.fill();
      c.fillStyle = '#24414f';
      c.fillText(text, w / 2, 80, wide - 50);
    }));
  }
  return bubbles.get(text);
}

export function createTrayView(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 60);
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(new RoomEnvironment(), 0.04).texture; // what glass and metal reflect
  scene.environmentIntensity = 0.42;
  maker.dispose();
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // Everything that walks along. The tray is above this group's middle.
  const walker = new THREE.Group();
  const waiter = makeWaiter();
  waiter.group.position.set(-0.5, 0, -0.3);
  const tray = makeTray();
  const soon = makeGlow(0xffc53d, 1.5, 0.012);
  const edges = Array.from({ length: 6 }, () => makeGlow(0xff4a36, 0.5, 0.016));
  tray.add(soon, ...edges);
  walker.add(waiter.group, tray);
  scene.add(walker);

  const bits = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.03), new THREE.MeshStandardMaterial({ roughness: 0.35 }), BITS);
  bits.frustumCulled = false;
  const flying = Array.from({ length: BITS }, () => ({ left: 0, size: 1, at: new THREE.Vector3(0, -5, 0), v: new THREE.Vector3(), turn: new THREE.Euler() }));
  flying.forEach((_, i) => bits.setColorAt(i, new THREE.Color(0xffffff))); // makes room for the colors
  scene.add(bits);
  let nextBit = 0;

  let room = null;
  let level = null;
  let game = null;
  let actors = [];
  let shown = new Map();   // thing -> how it is drawn
  let puddles = [];
  let words = [];
  let shake = 0;
  let atTable = 0;         // how far the camera has moved on to the table, 0 to 1
  let aspect = 1;
  const spot = new THREE.Object3D();
  const look = new THREE.Vector3();
  const temp = new THREE.Vector3();

  function say(text, at, { crash = false, size = 0.75, time = 1.5 } = {}) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubblePicture(text, crash), transparent: true, depthTest: false, fog: false, sizeAttenuation: false }));
    sprite.renderOrder = 5;
    sprite.position.copy(at);
    scene.add(sprite);
    words.push({ sprite, size, time, age: 0 });
  }

  function scatter(at, color, count, { speed = 1.6, up = 2.2, size = 1 } = {}) {
    for (let i = 0; i < count; i++) {
      const bit = flying[nextBit];
      const turn = Math.random() * Math.PI * 2;
      const push = Math.random() * speed;
      bit.at.copy(at);
      bit.v.set(Math.cos(turn) * push, up * (0.35 + Math.random() * 0.65), Math.sin(turn) * push);
      bit.turn.set(Math.random() * 6, Math.random() * 6, 0);
      bit.size = size * (0.4 + Math.random() * 0.9);
      bit.left = 4;
      bits.setColorAt(nextBit, new THREE.Color(color));
      nextBit = (nextBit + 1) % BITS;
    }
    bits.instanceColor.needsUpdate = true;
  }

  // Frees what only this round used. Things and the shared paint are kept for the next.
  function free(group) {
    group.removeFromParent();
    group.traverse((o) => {
      if (!o.isMesh || o.userData.kept) return;
      o.geometry.dispose();
      if (o.material !== paint) o.material.dispose();
    });
  }

  function clear() {
    for (const { group } of shown.values()) group.removeFromParent();
    for (const { group } of actors) free(group);
    for (const puddle of puddles) { puddle.removeFromParent(); puddle.geometry.dispose(); puddle.material.dispose(); }
    for (const { sprite } of words) { sprite.removeFromParent(); sprite.material.dispose(); }
    shown = new Map();
    actors = [];
    puddles = [];
    words = [];
    for (const bit of flying) bit.left = 0;
  }

  // --- Things -------------------------------------------------------------------

  function firstLook(thing) {
    const group = makeThing(thing.kind);
    const drawn = { group, x: thing.x, y: thing.y, roll: new THREE.Quaternion(), from: new THREE.Vector3(), v: new THREE.Vector3(), age: 0 };
    shown.set(thing, drawn);
    tray.add(group);
    if (thing.state === 'landing') { // out of the cook's hands
      const cook = actors.findLast((a) => a.trouble.what === 'add' && a.trouble.state === 'met');
      tray.updateWorldMatrix(true, false);
      tray.worldToLocal(cook.group.localToWorld(drawn.from.copy(HANDS)));
    }
    return drawn;
  }

  function standing(thing, drawn, now) {
    const { group } = drawn;
    // It tips over the edge of its foot, and trembles after a knock.
    const jitter = calm.matches ? 0 : Math.sin(now / 17 + thing.r * 999) * thing.shake * 0.07 + (thing.over > 0.05 ? Math.sin(now / 45) * 0.04 : 0);
    const angle = clamp(thing.over * 0.55, 0, 0.6) + jitter;
    const { dx, dy } = thing.over > 0 ? thing : { dx: 1, dy: 0 };
    if (thing.rolls) {
      const x = thing.x - drawn.x;
      const y = thing.y - drawn.y;
      const turn = Math.hypot(x, y) / thing.r;
      if (turn > 1e-5) drawn.roll.premultiply(spot.quaternion.setFromAxisAngle(temp.set(-y, 0, -x).normalize(), turn));
      group.quaternion.copy(drawn.roll);
      // Turns around its own middle, and climbs the rim before it goes over.
      group.position.set(thing.x, thing.r + thing.over * 0.03, -thing.y).sub(temp.set(0, thing.r, 0).applyQuaternion(drawn.roll));
    } else {
      const pivot = thing.r * (1 - Math.cos(angle));
      group.position.set(thing.x + dx * pivot, thing.r * Math.abs(Math.sin(angle)), -(thing.y + dy * pivot));
      group.quaternion.setFromAxisAngle(temp.set(-dy, 0, -dx).normalize(), angle);
    }
    drawn.x = thing.x;
    drawn.y = thing.y;
    if (thing.state !== 'landing') return;
    const part = clamp(thing.time / LANDING, 0, 1);
    group.position.lerpVectors(drawn.from, temp.copy(group.position), ease(part));
    group.position.y += Math.sin(part * Math.PI) * 0.3;
  }

  function falling(thing, drawn, dt) {
    const { group, v } = drawn;
    if (group.parent === tray) {
      scene.attach(group);
      const { facing } = game.walk.at(game.went);
      const right = thing.dx * 0.75;
      const ahead = thing.dy * 0.75 + game.speed; // it keeps the waiter's speed
      v.set(Math.cos(facing) * right + Math.sin(facing) * ahead, 0.15, Math.sin(facing) * right - Math.cos(facing) * ahead);
      drawn.spin = new THREE.Vector3(v.z, 0, -v.x).normalize();
    }
    v.y -= 9.8 * dt;
    group.position.addScaledVector(v, dt);
    group.position.y = Math.max(0.03, group.position.y);
    group.rotateOnWorldAxis(drawn.spin, dt * 6);
  }

  function served(thing, drawn, dt) {
    const { group } = drawn;
    if (!drawn.to) {
      scene.attach(group);
      drawn.from.copy(group.position);
      drawn.lean = group.quaternion.clone();
      const count = game.things.filter((t) => t.state === 'on' || t.state === 'served').length;
      const angle = thing.spot / count * Math.PI * 2 + 0.4;
      const far = thing.kind === 'cake' ? 0.05 : 0.48;
      drawn.to = room.seat.localToWorld(new THREE.Vector3(Math.sin(angle) * far, 0.77, Math.cos(angle) * far));
    }
    drawn.age += dt;
    const part = ease(clamp(drawn.age / 0.45, 0, 1));
    group.position.lerpVectors(drawn.from, drawn.to, part);
    group.position.y += Math.sin(part * Math.PI) * 0.3;
    group.quaternion.copy(drawn.lean).slerp(spot.quaternion.identity(), part);
  }

  function drawThing(thing, dt, now) {
    const drawn = shown.get(thing) ?? firstLook(thing);
    if (thing.state === 'on' || thing.state === 'landing') standing(thing, drawn, now);
    else if (thing.state === 'falling') falling(thing, drawn, dt);
    else if (thing.state === 'served') served(thing, drawn, dt);
    else drawn.group.visible = false;
  }

  // --- The rest -------------------------------------------------------------------

  function drawGlow(now) {
    const walking = game.state === 'walk';
    const [right, away] = game.pullAhead();
    const pull = Math.hypot(right, away);
    soon.visible = walking && pull > 0.7;
    soon.material.opacity = clamp((pull - 0.4) / 1, 0, 1) * (calm.matches ? 0.9 : 0.75 + Math.sin(now / 80) * 0.25);
    soon.rotation.y = Math.atan2(away, right);
    const risky = walking ? game.onTray.filter((t) => t.over > 0.08) : [];
    edges.forEach((edge, i) => {
      const thing = risky[i];
      edge.visible = !!thing;
      if (!thing) return;
      edge.material.opacity = clamp(thing.over * 2, 0.35, 1);
      edge.rotation.y = Math.atan2(thing.dy, thing.dx);
    });
  }

  function drawBits(dt) {
    flying.forEach((bit, i) => {
      if (bit.left > 0) {
        bit.left -= dt;
        bit.v.y -= 7 * dt;
        bit.at.addScaledVector(bit.v, dt);
        if (bit.at.y > 0.015) bit.turn.x += dt * 9;
        else { bit.at.y = 0.015; bit.v.multiplyScalar(0.3).setY(Math.abs(bit.v.y) * 0.3); }
      }
      spot.position.copy(bit.at);
      spot.rotation.copy(bit.turn);
      spot.scale.setScalar(bit.left > 0 ? bit.size * Math.min(1, bit.left * 2) : 0);
      spot.updateMatrix();
      bits.setMatrixAt(i, spot.matrix);
    });
    bits.instanceMatrix.needsUpdate = true;
  }

  function drawWords(dt) {
    words = words.filter((word) => {
      word.age += dt;
      if (word.age > word.time) { word.sprite.removeFromParent(); word.sprite.material.dispose(); return false; }
      const pop = calm.matches ? 1 : Math.min(1, word.age * 9) * (1 + 0.25 * Math.max(0, 1 - word.age * 5));
      word.sprite.scale.set(0.3 * word.size * pop, 0.117 * word.size * pop, 1); // the same size near or far
      word.sprite.material.opacity = Math.min(1, (word.time - word.age) * 4);
      return true;
    });
  }

  // Behind his right shoulder, then a step closer to the table at the end.
  function aimCamera(dt, now) {
    atTable += ((game.state === 'serve' || game.state === 'won' ? 1 : 0) - atTable) * (1 - Math.exp(-dt * 2.4));
    shake = Math.max(0, shake - dt * 2.6);
    const back = clamp(1.5 / aspect, 1, 1.25); // a little further away in a tall window
    const menu = game.state === 'idle' ? 0.72 : 0; // looks down, to show the tray above the menu
    camera.position.set(0.02 + 0.22 * atTable, TRAY_HEIGHT + 0.72 * back + 0.3 * atTable, 1.08 * back + 0.1 * atTable);
    look.set(0.02, 1.27 - menu - 0.2 * atTable, -0.5 - 0.75 * atTable);
    if (shake > 0) {
      camera.position.x += Math.sin(now / 21) * 0.022 * shake;
      camera.position.y += Math.sin(now / 17) * 0.018 * shake;
    }
    camera.position.x -= game.aside * 0.5; // goes along with only half of a side step, to show it
    look.x -= game.aside * 0.5;
    walker.updateWorldMatrix(true, false);
    walker.localToWorld(camera.position);
    camera.lookAt(walker.localToWorld(look));
  }

  return {
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      // A tall window sees higher instead of narrower.
      camera.fov = Math.min(80, 2 * Math.atan(Math.tan(24 * Math.PI / 180) * Math.max(1, 1.5 / aspect)) * 180 / Math.PI);
      camera.updateProjectionMatrix();
    },

    // Gets the restaurant ready for a round that is about to begin.
    show(next) {
      clear();
      game = next;
      atTable = shake = 0;
      if (level !== game.level) {
        if (room) { room.group.removeFromParent(); room.dispose(); }
        level = game.level;
        room = createRoom(level, game.walk);
        scene.add(room.group);
        scene.background = new THREE.Color(room.look.air);
        scene.fog = new THREE.Fog(room.look.air, 7, 24);
      }
      actors = game.troubles.map(makeActor);
      for (const { group } of actors) scene.add(group);
    },

    // Frees the restaurant while the game is closed.
    hide() {
      clear();
      if (room) { room.group.removeFromParent(); room.dispose(); }
      room = level = game = null;
    },

    smash(thing) {
      const at = shown.get(thing).group.position.clone().setY(0.03);
      const [piece, spill] = SPILLS[thing.kind];
      scatter(at, piece, calm.matches ? 12 : 34);
      scatter(at, spill, calm.matches ? 4 : 14, { speed: 1, up: 1.4, size: 0.7 });
      const shape = new THREE.Shape(Array.from({ length: 14 }, (_, i) => {
        const far = 0.16 + Math.sin(i * 5.1 + thing.x * 40) * 0.05;
        const turn = i / 14 * Math.PI * 2;
        return new THREE.Vector2(Math.cos(turn) * far, Math.sin(turn) * far);
      }));
      const puddle = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: spill, roughness: 0.1 }));
      puddle.position.copy(at).setY(0.008 + puddles.length * 0.001);
      scene.add(puddle);
      puddles.push(puddle);
      say('CRASH!', temp.copy(at).setY(1.05), { crash: true, size: 1.7, time: 1 });
      if (!calm.matches) shake = 1;
      for (const guest of room.startle(at.x, -at.z).slice(0, 2)) say(pick(OUCH), temp.set(guest.x, 1.65, -guest.y), { time: 1.7 });
    },

    bump(trouble) {
      if (!calm.matches) shake = Math.max(shake, 0.45);
      const { group } = actors.find((a) => a.trouble === trouble);
      say(pick(SORRY), temp.copy(group.position).lerp(walker.position, 0.45).setY(1.7));
    },

    cheer(perfect) {
      const at = room.seat.position;
      room.startle(at.x, -at.z, true);
      const count = !perfect ? 6 : calm.matches ? 4 : 30;
      for (const color of PARTY) scatter(temp.copy(at).setY(1.3), color, count, { speed: 1.7, up: 3.6, size: 0.9 });
    },

    draw(dt, now) {
      if (!game?.level) return;
      const at = game.walk.at(game.went);
      place(walker, at, game.aside);
      walker.rotation.y = -at.facing;
      const going = game.state === 'walk' ? game.speed / game.level.pace : 0;
      const step = game.rolled * 6.6;
      waiter.stride(Math.sin(step) * 0.55 * going);
      waiter.group.position.y = calm.matches ? 0 : Math.abs(Math.cos(step)) * 0.02 * going;

      tray.position.y = TRAY_HEIGHT + waiter.group.position.y * 0.5;
      tray.quaternion.fromArray(game.tilt.quaternion());
      waiter.reach(temp.set(0, -0.05, 0).applyQuaternion(tray.quaternion).add(tray.position).sub(waiter.group.position).divideScalar(waiter.group.scale.x).clone(), tray.quaternion);

      for (const actor of actors) actor.update(game, dt, now);
      for (const thing of game.things) drawThing(thing, dt, now);
      drawGlow(now);
      drawBits(dt);
      drawWords(dt);
      room.update({ x: walker.position.x, y: -walker.position.z }, now, dt, calm.matches);
      aimCamera(dt, now);
      const { toneMapping } = renderer; // the other games don't use any
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.render(scene, camera);
      renderer.toneMapping = toneMapping;
    },
  };
}
