// Moves everything in Skipping Stones. The rules live in skipping-lake.js, where z
// grows out over the lake. Here that is -z, the way the camera looks.
import * as THREE from 'three';
import { AIM_LIMIT } from './skipping-throw.js';
import { placeOf } from './skipping-lake.js';
import { MOODS, RINGS, clamp, color, dice, glowTexture, lerp, makeHand, makeLabel, makeScenery, makeSky, makeStone, makeThing, makeWater } from './skipping-scenery.js';

export const PLAYER_COLORS = { Red: '#e2574c', Blue: '#3f8fe0', Yellow: '#f0b429', Green: '#43a866' };

const DEG = Math.PI / 180;
const DROPS = 260; // drops in the air at once
const TRAIL = 40;
const COMPLAINTS = ['Quack!', 'Hey!', 'Watch it!', 'Excuse me?', 'How rude!', 'We live here!'];
const UNMIRRORED = 1; // the layer of texts, which the water doesn't reflect
const soft = (rate, dt) => 1 - Math.exp(-rate * dt);
const sank = (flight) => ['sink', 'plop', 'reeds'].includes(flight.why);

export function createSkippingView({ reduced = false } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 600);
  const sky = makeSky();
  const water = makeWater();
  water.getReflectionCamera(camera);
  camera.layers.enable(UNMIRRORED); // only this camera, not the mirror's
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  scene.add(sky, water, hemi, sun);

  // The stone in the hand, and the one in flight.
  const { hand, sleeve } = makeHand();
  const held = makeStone();
  held.stone.scale.setScalar(0.3);
  held.stone.position.y = 0.06;
  const holder = new THREE.Group();
  holder.add(hand, held.stone);
  const { stone, paint } = makeStone();
  stone.scale.setScalar(0.24);
  const flying = new THREE.Group();
  flying.rotation.order = 'YXZ';
  flying.add(stone);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x06222c, transparent: true, opacity: 0.35, depthWrite: false }));
  scene.add(holder, flying, shade);

  // Dots on the water along the aim.
  const dots = Array.from({ length: 16 }, (_, i) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.13 + i * 0.016, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false }));
    dot.renderOrder = 2;
    dot.layers.set(UNMIRRORED);
    scene.add(dot);
    return dot;
  });

  const trail = [];
  const trailMesh = makeTrail();
  scene.add(trailMesh);

  const drops = Array.from({ length: DROPS }, () => ({ life: 0 }));
  let nextDrop = 0;
  const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, fog: false }), DROPS);
  dropMesh.frustumCulled = false;
  scene.add(dropMesh);
  const pose = new THREE.Object3D();
  const hide = (i) => { pose.scale.setScalar(0); pose.updateMatrix(); dropMesh.setMatrixAt(i, pose.matrix); };
  for (let i = 0; i < DROPS; i++) { hide(i); dropMesh.setColorAt(i, color(0xffffff)); }

  const labels = [];
  const rings = water.material.uniforms.rings.value;
  let nextRing = 0;
  const worlds = new Map(); // what each lake looks like
  let world = null;
  let time = 0;
  let shape = 16 / 9;
  let zoom = 1;
  let sunk = 0;
  const eye = new THREE.Vector3(0, 1.75, 2.6);
  const look = new THREE.Vector3(0, 0.9, -14);
  const eyeGoal = new THREE.Vector3();
  const lookGoal = new THREE.Vector3();

  function build(lake) {
    const mood = MOODS[lake.id];
    const group = makeScenery(lake);
    const things = new Map();
    lake.things.forEach((thing, i) => {
      const made = makeThing(thing, i);
      made.group.position.set(thing.x, 0, -thing.z);
      things.set(thing, Object.assign(made, { jolt: 0, seed: i * 1.7, lit: 0, rise: 0 }));
      group.add(made.group);
    });
    // Signs for how far it is.
    for (const z of [10, 20, 40]) { // more would crowd the far end
      const sign = makeLabel(`${z} m`, { ink: '#ffffff' });
      Object.assign(sign.material, { opacity: 0.75, depthTest: true });
      sign.position.set(-Math.min(lake.half - 4, z * Math.tan((AIM_LIMIT + 2) * DEG) + 0.6), 0.5, -z);
      sign.scale.set(sign.userData.shape * 0.85, 0.85, 1);
      sign.layers.set(UNMIRRORED);
      group.add(sign);
    }
    // Mist in the morning, fireflies at night.
    const bits = new THREE.Group();
    const random = dice(31);
    for (let i = 0; i < { mirror: 12, ducks: 0, lanterns: 46 }[lake.id]; i++) {
      const bit = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, transparent: true, depthWrite: false, fog: false, color: mood.night ? 0xffe08a : mood.mist, opacity: 0.3 }));
      const x = lerp(-26, 26, random());
      if (mood.night) {
        bit.position.set(x, lerp(0.5, 2.6, random()), -lerp(5, 55, random()));
        bit.scale.setScalar(lerp(0.1, 0.24, random()));
      } else {
        bit.position.set(x * 1.4, 0.9, -lerp(42, 60, random()));
        bit.scale.set(lerp(16, 30, random()), lerp(2, 4, random()), 1);
      }
      bit.userData = { x: bit.position.x, y: bit.position.y, seed: random() * 20 };
      bits.add(bit);
    }
    group.add(bits);
    scene.add(group);
    return { lake, mood, group, things, bits };
  }

  function setLake(lake) {
    if (world?.lake === lake) return;
    if (world) world.group.visible = false;
    if (!worlds.has(lake)) worlds.set(lake, build(lake));
    world = worlds.get(lake);
    world.group.visible = true;
    const { mood } = world;
    const s = sky.material.uniforms;
    for (const key of ['top', 'middle', 'horizon', 'glow', 'sunColor']) s[key].value.set(mood[key]);
    s.sun.value.set(...mood.sun).normalize();
    s.sunSize.value = mood.sunSize;
    s.night.value = mood.night;
    s.cloudy.value = mood.clouds;
    const w = water.material.uniforms;
    w.deep.value.set(mood.deep);
    w.fogColor.value.set(mood.fog[0]);
    w.fogRange.value.set(mood.fog[1], mood.fog[2]);
    w.sun.value.copy(s.sun.value);
    w.sunColor.value.set(mood.sunColor).multiplyScalar(mood.night ? 0.6 : 1);
    scene.fog = new THREE.Fog(...mood.fog);
    hemi.color.set(mood.sky);
    hemi.groundColor.set(mood.ground);
    hemi.intensity = mood.ambient;
    sun.color.set(mood.light);
    sun.intensity = mood.power;
    sun.position.set(mood.sun[0] * 30, 22, 18); // from behind the player, or everything would be a dark outline
    clear();
  }

  // --- Effects --------------------------------------------------------------

  function clear() {
    for (const ring of rings) ring.w = 0;
    drops.forEach((drop, i) => { drop.life = 0; hide(i); });
    dropMesh.instanceMatrix.needsUpdate = true;
    while (labels.length) removeLabel(0);
    trail.length = 0;
  }

  function removeLabel(i) {
    const [{ label }] = labels.splice(i, 1);
    scene.remove(label);
    label.material.map.dispose();
    label.material.dispose();
  }

  function ripple(x, z, strength) {
    rings[nextRing].set(x, -z, 0, strength);
    nextRing = (nextRing + 1) % RINGS;
  }

  // Throws drops up and out, and some along the stone's way.
  function splash(x, z, { count, up, out, size, hex = 0xffffff, along = 0, way = 0, feather = false }) {
    for (let i = 0; i < (reduced ? Math.ceil(count / 3) : count); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = out * (0.4 + 0.6 * Math.random());
      Object.assign(drops[nextDrop], {
        life: 1, feather, x, y: 0.05, z: -z,
        vx: Math.sin(a) * r + Math.sin(way) * along * Math.random(),
        vy: up * (0.45 + 0.55 * Math.random()),
        vz: Math.cos(a) * r - Math.cos(way) * along * Math.random(),
        size: size * (0.5 + 0.7 * Math.random()),
      });
      dropMesh.setColorAt(nextDrop, color(hex));
      nextDrop = (nextDrop + 1) % DROPS;
    }
    dropMesh.instanceColor.needsUpdate = true;
  }

  function say(text, x, y, z, { size = 0.8, stay = 1.1, ...look_ } = {}) {
    const label = makeLabel(text, look_);
    label.position.set(x, y, -z);
    label.scale.setScalar(0);
    label.layers.set(UNMIRRORED);
    scene.add(label);
    labels.push({ label, age: 0, size, stay });
  }

  // Shows what happened in the game.
  function show(event, game) {
    const { type, x, z, thing, points, why } = event;
    const made = world.things.get(thing);
    const way = game.flight?.way ?? 0;
    if (type === 'throw') trail.length = 0;
    if (type === 'bounce') {
      const force = clamp(event.speed / 14, 0.25, 1.1);
      ripple(x, z, 0.35 + force * 0.75);
      splash(x, z, { count: Math.round(5 + force * 15), up: 0.9 + force * 2.4, out: 0.35 + force * 0.7, along: force * 3.2, way, size: 0.032 });
    }
    if (type === 'skim') ripple(x, z, 0.5);
    if (type === 'lily') {
      made.jolt = 1;
      say(`+${points}`, x, 1.6, z, { ink: '#ffd3e4', size: 0.75 });
      splash(x, z, { count: 8, up: 2.4, out: 1, size: 0.04, hex: 0xf7a8cb });
    }
    if (type === 'bell') { made.jolt = 1; say(`+${points}`, thing.x + 1.3, 2.1, thing.z, { ink: '#ffe27a', size: 0.9 }); }
    if (type === 'near') {
      made.jolt = Math.max(made.jolt, 0.5);
      const at = placeOf(thing, game.time);
      say(COMPLAINTS[Math.floor(Math.random() * COMPLAINTS.length)], at.x, 2, at.z, { bubble: true, size: 1, stay: 1.7 });
    }
    if (type === 'duck') {
      made.jolt = 1;
      ripple(x, z, 0.9);
      splash(x, z, { count: 14, up: 2.6, out: 1.5, size: 0.06, hex: 0xfff8ea, feather: true });
      say(`${points}`, x, 0.9, z, { ink: '#ffb0a6', size: 0.75 });
    }
    if (type === 'lantern') say(`+${points}`, thing.x + 1.2, 1.5, thing.z, { ink: '#ffd08a', size: 0.9 });
    if (type === 'rock') splash(x, z, { count: 12, up: 2, out: 1.6, size: 0.035, hex: 0xd9dee2 });
    if (type === 'shore') splash(x, z, { count: 18, up: 2.2, out: 1.3, size: 0.04, hex: 0xe6d3ad });
    if (type === 'end') {
      sunk = 0;
      if (why === 'sink') { ripple(x, z, 0.8); splash(x, z, { count: 10, up: 1.4, out: 0.35, size: 0.03 }); }
      if (why === 'plop') { ripple(x, z, 1.5); splash(x, z, { count: 46, up: 4.4, out: 0.9, size: 0.055 }); }
      if (why === 'reeds') splash(x, z, { count: 12, up: 2, out: 1, size: 0.04, hex: 0xb9c77a });
    }
  }

  function moveEffects(dt) {
    for (const ring of rings) if (ring.w > 0) { ring.z += dt; if (ring.z > 6) ring.w = 0; }
    drops.forEach((drop, i) => {
      if (drop.life <= 0) return;
      drop.vy -= (drop.feather ? 2 : 9.8) * dt;
      if (drop.feather) { drop.vx *= 1 - dt * 2; drop.vz *= 1 - dt * 2; drop.vy = Math.max(drop.vy, -0.6); }
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.z += drop.vz * dt;
      if (drop.y < 0) { drop.life = 0; hide(i); return; }
      pose.position.set(drop.x, drop.y, drop.z);
      pose.rotation.set(0, drop.feather ? time * 3 + i : 0, drop.feather ? Math.sin(time * 5 + i) : 0);
      pose.scale.set(drop.size, drop.feather ? drop.size * 0.3 : drop.size, drop.size);
      pose.updateMatrix();
      dropMesh.setMatrixAt(i, pose.matrix);
    });
    dropMesh.instanceMatrix.needsUpdate = true;
    for (let i = labels.length - 1; i >= 0; i--) {
      const item = labels[i];
      item.age += dt;
      if (item.age > item.stay + 0.4) { removeLabel(i); continue; }
      const { label } = item;
      label.position.y += dt * 0.35;
      const size = item.size * clamp(label.position.distanceTo(camera.position) / 9, 0.35, 3) * Math.min(1, 0.5 + item.age * 5);
      label.scale.set(size * label.userData.shape, size, 1);
      label.material.opacity = clamp((item.stay + 0.4 - item.age) / 0.4, 0, 1);
    }
  }

  function moveTrail(flight, dt) {
    if (flight) trail.unshift({ x: flight.x, y: Math.max(0.05, flight.y), z: -flight.z, way: flight.way });
    else trail.splice(Math.max(0, trail.length - Math.ceil(dt * 90)));
    if (trail.length > TRAIL) trail.length = TRAIL;
    trailMesh.visible = trail.length > 1;
    if (!trailMesh.visible) return;
    const { position, color: tint } = trailMesh.geometry.attributes;
    for (let i = 0; i < TRAIL; i++) {
      const p = trail[Math.min(i, trail.length - 1)];
      const left = 1 - i / TRAIL;
      [-1, 1].forEach((side, k) => {
        position.setXYZ(i * 2 + k, p.x + side * Math.cos(p.way) * 0.085 * left, p.y, p.z + side * Math.sin(p.way) * 0.085 * left);
        tint.setXYZW(i * 2 + k, 1, 1, 1, 0.5 * left ** 1.5);
      });
    }
    position.needsUpdate = tint.needsUpdate = true;
  }

  // --- Things, stone and camera ---------------------------------------------

  function moveThings(game, dt) {
    const lit = game.player?.lit;
    const lanterns = world.lake.things.filter((t) => t.type === 'lantern');
    const all = lanterns.length > 0 && lanterns.every((t) => lit?.has(t));
    for (const [thing, made] of world.things) {
      const { group, seed } = made;
      made.jolt = Math.max(0, made.jolt - dt * (thing.type === 'bell' ? 0.45 : 0.8));
      const bob = reduced ? 0 : Math.sin(time * 1.1 + seed);
      group.position.y = bob * 0.03;
      if (thing.type === 'bell') {
        made.bell.rotation.z = Math.sin(time * 14) * made.jolt * 0.7;
        made.flag.rotation.y = -0.35 + Math.sin(time * 1.7 + seed) * 0.25;
        group.rotation.z = bob * 0.04 + Math.sin(time * 6) * made.jolt * 0.16;
      } else if (thing.type === 'lily') {
        group.position.y -= Math.sin(made.jolt * Math.PI) * 0.1;
      } else if (thing.type === 'duck') {
        const at = placeOf(thing, game.time);
        group.position.set(at.x, bob * 0.03 + Math.sin(made.jolt * Math.PI) * 0.5, -at.z); // it jumps aside
        const turn = (at.heading > 0 ? 0 : Math.PI) - group.rotation.y;
        group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * soft(3, dt);
        made.wings.forEach((wing, i) => { wing.rotation.x = (i ? -1 : 1) * Math.abs(Math.sin(time * 22)) * 1.3 * Math.min(1, made.jolt * 2); });
        made.jaw.rotation.z = made.jolt > 0.05 ? -Math.abs(Math.sin(time * 12)) * 0.5 : 0;
        made.head.rotation.z = Math.sin(time * 0.9 + seed) * 0.08;
      } else if (thing.type === 'lantern') {
        made.lit += ((lit?.has(thing) ? 1 : 0) - made.lit) * soft(5, dt);
        made.rise = all ? made.rise + dt * (1.1 + (seed % 1) * 0.7) : 0; // all lit, they float up into the night
        const flicker = reduced ? 1 : 0.92 + 0.08 * Math.sin(time * 9 + seed * 5);
        made.paper.emissiveIntensity = 0.04 + made.lit * 2.6 * flicker;
        const near = clamp((group.position.distanceTo(camera.position) - 2) / 5, 0, 1); // the camera may fly right past it
        made.glow.material.opacity = made.lit * flicker * near;
        made.glow.scale.setScalar(4 + made.lit * 4);
        group.position.y += made.rise;
      }
    }
    if (reduced) return;
    for (const bit of world.bits.children) {
      const { x, y, seed } = bit.userData;
      bit.position.x = x + Math.sin(time * (world.mood.night ? 0.3 : 0.05) + seed) * (world.mood.night ? 1.5 : 6);
      if (!world.mood.night) continue;
      bit.position.y = y + Math.sin(time * 0.5 + seed * 2) * 0.4;
      bit.material.opacity = clamp(Math.sin(time * 1.3 + seed * 3) * 1.2, 0, 0.9);
    }
  }

  function moveStone(game, hold, dt) {
    const { flight } = game;
    const tint = PLAYER_COLORS[game.player?.name] ?? PLAYER_COLORS.Red;
    for (const material of [sleeve, paint, held.paint]) material.color.set(tint);

    holder.visible = game.state === 'aim' && !hold.passing; // hidden while it's handed over
    if (holder.visible) {
      // The whole forearm swings along with the phone.
      const turn = clamp(hold.heading, -100, 100) * DEG;
      const side = hold.hand > 0 ? -1 : 1; // a left hand
      hand.scale.x = side;
      holder.position.set(side * 0.3 + Math.sin(turn) * 0.62, -0.5 + Math.sin(time * 1.2) * 0.006, -1.05 - Math.cos(turn) * 0.62).add(camera.position);
      holder.quaternion.fromArray(hold.quaternion);
    }

    flying.visible = !!flight && !(sank(flight) && sunk > 1);
    shade.visible = flying.visible && flight.state === 'air';
    if (!flight) return;
    if (flight.state === 'done') sunk += dt * 1.6;
    flying.position.set(flight.x, Math.max(0, flight.y) + 0.06 - (sank(flight) ? sunk * 0.7 : 0), -flight.z);
    shade.position.set(flight.x, 0.02, -flight.z);
    shade.scale.setScalar(1 - clamp(flight.y, 0, 1) * 0.4);
    if (flight.state === 'done') return;
    const { nose, bank, way } = flight.thrown;
    stone.rotation.z -= way * flight.v * 1.7 * dt; // it spins the way it was flicked
    const shake = (0.05 + flight.wobble * 0.5 + (flight.state === 'skim' ? 0.16 : 0)) * Math.sin(flight.time * 21);
    flying.rotation.set(-Math.PI / 2 + nose * 0.012 + 0.14 + shake, -flight.way, -bank * 0.014 + shake * 0.7);
    if (flight.state === 'skim' && Math.random() < dt * 22) splash(flight.x, flight.z, { count: 2, up: 0.7, out: 0.5, size: 0.02, along: -0.6, way: flight.way });
    if (flight.state === 'skim' && Math.random() < dt * 7) ripple(flight.x, flight.z, 0.22);
  }

  function moveAim(game, hold) {
    const on = game.state === 'aim' && !hold.passing;
    const slide = reduced || !hold.ready ? 0 : (time * 1.5) % 1;
    dots.forEach((dot, i) => {
      dot.visible = on;
      const z = 4 + (i + slide) * 2.1;
      dot.position.set(Math.sin(hold.aim * DEG) * z, 0.03, -Math.cos(hold.aim * DEG) * z);
      dot.material.opacity = (hold.ready ? 0.95 : 0.5) * Math.max(0, 1 - (i + slide) / 16) ** 0.8 * Math.min(1, (i + slide) * 1.5 + 0.2);
      dot.material.color.set(hold.ready ? 0xffd75a : 0xffffff);
    });
  }

  function moveCamera(game, hold, dt) {
    const { flight } = game;
    let rate = 3.2;
    let close = 1;
    if (flight) {
      const over = flight.state === 'done';
      const dying = !over && !reduced && (flight.state === 'skim' || flight.saves > 0);
      const [back, up, ahead] = over ? [6.5, 2.6, 0] : dying ? [3, 1.15, 3.5] : [5.4, 1.75, 3.5];
      const [s, c] = [Math.sin(flight.way), Math.cos(flight.way)];
      eyeGoal.set(flight.x - s * back, up, Math.min(2.6, -flight.z + c * back));
      // Once it stops, the camera looks down at where it is, even at the far shore.
      lookGoal.set(flight.x + s * ahead, over ? 1.1 : 0.35, -flight.z - c * ahead);
      rate = dying ? 4 : 5.5;
      close = dying ? 0.82 : 1;
    } else {
      const turn = (game.state === 'aim' ? hold.aim * 0.3 : reduced ? 0 : Math.sin(time * 0.1) * 5) * DEG;
      eyeGoal.set(0, 1.75, 2.6);
      lookGoal.set(Math.sin(turn) * 16, 0.95, 2.6 - Math.cos(turn) * 16);
      if (reduced && eye.distanceTo(eyeGoal) > 2) rate = 1000; // cuts instead of flying back
    }
    eye.lerp(eyeGoal, soft(rate, dt));
    look.lerp(lookGoal, soft(rate * 1.2, dt));
    zoom += (close - zoom) * soft(3, dt);
    camera.position.copy(eye);
    camera.lookAt(look);
    camera.fov = (46 + Math.max(0, 1.3 - shape) * 30) * zoom; // taller for a narrow window
    camera.updateProjectionMatrix();
  }

  return {
    scene,
    camera,
    setLake,
    show,
    clear,
    // Frees what only matters while the game is open. The reflection comes back
    // by itself the next time it's drawn.
    sleep() {
      clear();
      water.getRenderTarget().dispose();
    },
    resize(width, height) {
      shape = width / height;
      camera.aspect = shape;
      const part = Math.min(devicePixelRatio, 2) * 0.6;
      water.getRenderTarget().setSize(Math.max(64, Math.round(width * part)), Math.max(64, Math.round(height * part)));
    },
    // `hold` is how the phone is held: its quaternion in the scene, its heading and
    // the aim in degrees, `ready` to throw, `passing` to a friend, and which `hand`.
    update(game, hold, dt) {
      time += dt;
      sky.material.uniforms.time.value = reduced ? 0 : time;
      water.material.uniforms.time.value = reduced ? time * 0.4 : time;
      moveThings(game, dt);
      moveEffects(dt);
      moveCamera(game, hold, dt);
      moveStone(game, hold, dt);
      moveTrail(game.state === 'fly' ? game.flight : null, dt);
      moveAim(game, hold);
      sky.position.set(camera.position.x, 0, camera.position.z);
      water.material.uniforms.eye.value.copy(camera.position);
    },
  };
}

function makeTrail() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4));
  const index = [];
  for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}
