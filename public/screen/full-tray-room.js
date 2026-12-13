// The restaurant of Full Tray: the room, its tables and the people in it.
// The walk's x and y are the room's x and -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LOOKS = {
  noon: { wall: 0xf3dcb4, panel: 0x4d8f86, floor: ['#e9d9bd', '#c9805f'], cloth: [0xffffff, 0xf7d9d0, 0xd7ebe6], window: ['#8fd0ee', '#e9f7fb'], sky: 0xffffff, ground: 0xc9a98c, sun: 0xfff0d8, light: 0.75, sunlight: 2.3, air: 0xf1dfc0, lamp: 0xfff3d6 },
  evening: { wall: 0xb0584b, panel: 0x50292e, floor: ['#9a6a47', '#84583a'], cloth: [0xfdf3e3, 0xfdf3e3, 0xf0d9c0], window: ['#35305c', '#e88a5a'], sky: 0xffd9b0, ground: 0x6b3f36, sun: 0xffc890, light: 0.7, sunlight: 2, air: 0x7d4238, lamp: 0xffc670 },
  night: { wall: 0x3f5f8f, panel: 0x26355c, floor: ['#5b6b93', '#4a5880'], cloth: [0xffe1ea, 0xd9f0ff, 0xfff2c9], window: ['#0e1740', '#2b3f7d'], sky: 0xd5deff, ground: 0x4c4a78, sun: 0xffe3c0, light: 0.8, sunlight: 2, air: 0x33497a, lamp: 0xffd98a },
};
const SKINS = [0xf2c9a5, 0xe0a984, 0xb97a55, 0x8a5a3c, 0xf6d7bd];
const HAIRS = [0x2b2b30, 0x4a3527, 0x8a5a33, 0xd9b25f, 0x9aa1a6, 0xa4462e];
const SHIRTS = [0xe2574c, 0x0a8fb8, 0x3f9c74, 0xf2b04a, 0x8a6bb8, 0xf2f2ee, 0x35505e, 0xd9789a];

export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
const white = new THREE.Color(0xffffff);

// Puts simple shapes together into one, each with its own color, so they draw at once.
// Takes [shape, color, x, y, z] and turns made on the shape itself.
export function solid(parts) {
  const merged = mergeGeometries(parts.map(([shape, color, x = 0, y = 0, z = 0]) => {
    const part = shape.index ? shape.toNonIndexed() : shape;
    part.deleteAttribute('uv');
    part.translate(x, y, z);
    const { r, g, b } = new THREE.Color(color);
    const colors = new Float32Array(part.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = r; colors[i + 1] = g; colors[i + 2] = b; }
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return part;
  }));
  return merged;
}

const ball = (r, w = 18, h = 12) => new THREE.SphereGeometry(r, w, h);
const rod = (top, bottom, h, sides = 18) => new THREE.CylinderGeometry(top, bottom, h, sides);
const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 4, 12);

// Parts of a person. White ones get their color from the person.
const TORSO = () => solid([[pill(0.17, 0.26), white, 0, 0.75], [pill(0.055, 0.26).rotateZ(-0.22), white, -0.2, 0.78, 0], [pill(0.055, 0.26).rotateZ(0.22), white, 0.2, 0.78, 0]]);
const HEAD = () => solid([
  [ball(0.165, 22, 16), white], [ball(0.032), white, 0, -0.01, -0.165],
  [ball(0.02, 8, 8), 0x1c1c22, -0.06, 0.035, -0.152], [ball(0.02, 8, 8), 0x1c1c22, 0.06, 0.035, -0.152],
  [ball(0.034), white, -0.165, 0, 0], [ball(0.034), white, 0.165, 0, 0],
]);
const HAIR = [
  () => solid([[new THREE.SphereGeometry(0.178, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48).rotateX(0.35), white, 0, 0.012, 0.01]]),
  () => solid([[new THREE.SphereGeometry(0.18, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(0.4), white, 0, 0.012, 0.012], [pill(0.11, 0.12), white, 0, -0.1, 0.1]]),
  () => solid([[new THREE.SphereGeometry(0.178, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.48).rotateX(0.35), white, 0, 0.012, 0.01], [ball(0.08), white, 0, 0.17, 0.08]]),
];

// Somebody on their feet, made of separate meshes so that they can move. Faces -z.
export function makePerson({ shirt = 0xe2574c, skin = SKINS[0], hair = HAIRS[1], style = 0, legs = 0x35505e, size = 1 } = {}) {
  const group = new THREE.Group();
  const tinted = (color) => new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.75 });
  const put = (shape, color, y, parent = group) => {
    const mesh = new THREE.Mesh(shape, tinted(color));
    mesh.position.y = y;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const steps = [-0.085, 0.085].map((x) => {
    const leg = put(solid([[pill(0.07, 0.5), white, 0, -0.3], [pill(0.06, 0.08).rotateX(Math.PI / 2), 0x22262b, 0, -0.62, -0.05]]), legs, 0.68);
    leg.position.x = x;
    return leg;
  });
  put(solid([[pill(0.145, 0.06), white]]), legs, 0.78);
  const body = put(TORSO(), shirt, 0.3);
  const head = put(HEAD(), skin, 1.44);
  put(HAIR[style](), hair, 0, head);
  group.scale.setScalar(size);
  return {
    group, body, head, steps,
    stride(swing) { steps[0].rotation.x = swing; steps[1].rotation.x = -swing; },
  };
}

// A drawing made once on a small canvas.
export function picture(width, height, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function floorPicture([light, dark], wood) {
  const texture = picture(256, 256, (c, w) => {
    c.fillStyle = light;
    c.fillRect(0, 0, w, w);
    c.fillStyle = dark;
    if (wood) {
      for (let row = 0; row < 8; row++) {
        c.globalAlpha = 0.25 + 0.6 * ((row * 5) % 8) / 8;
        c.fillRect(0, row * 32, w, 32);
        c.globalAlpha = 0.5;
        c.fillStyle = '#00000080';
        c.fillRect(0, row * 32, w, 1.5);
        c.fillRect((row * 97) % 256, row * 32, 1.5, 32);
        c.fillStyle = dark;
      }
    } else {
      c.fillRect(0, 0, w / 2, w / 2);
      c.fillRect(w / 2, w / 2, w / 2, w / 2);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createRoom(level, walk, random = Math.random) {
  const look = LOOKS[level.light];
  const group = new THREE.Group();
  const pick = (list) => list[Math.floor(random() * list.length)];
  const spots = walk.spots.filter((_, i) => i % 4 === 0);
  const xs = spots.map((s) => s.x);
  const ys = spots.map((s) => s.y);
  const margin = 3.6;
  const room = { left: Math.min(...xs) - margin, right: Math.max(...xs) + margin, near: Math.min(...ys) - margin, far: Math.max(...ys) + margin };
  const width = room.right - room.left;
  const depth = room.far - room.near;
  const middle = [(room.left + room.right) / 2, -(room.near + room.far) / 2];
  const end = walk.at(walk.length);

  group.add(new THREE.HemisphereLight(look.sky, look.ground, look.light));
  const sun = new THREE.DirectionalLight(look.sun, look.sunlight);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.012;
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 5.5, bottom: -4, near: 1, far: 14 });
  group.add(sun, sun.target);

  // Floor and walls
  const tiles = floorPicture(look.floor, level.light !== 'noon');
  tiles.repeat.set(width / 1.3, depth / 1.3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.6 }));
  floor.position.set(middle[0], 0, middle[1]);
  floor.receiveShadow = true;
  group.add(floor);

  const walls = [];
  const glass = [];
  const wallAt = (x, z, long, turn) => {
    const place = (shape, dx, dy, dz) => shape.translate(dx, dy, dz).rotateY(turn).translate(x, 0, z);
    walls.push([place(new THREE.BoxGeometry(long, 4, 0.1), 0, 2, -0.05), look.wall]);
    walls.push([place(new THREE.BoxGeometry(long, 1.05, 0.06), 0, 0.525, 0.02), look.panel]);
    walls.push([place(new THREE.BoxGeometry(long, 0.07, 0.12), 0, 1.07, 0.04), 0xf6ead2]);
    const count = Math.floor(long / 3.2);
    for (let i = 0; i < count; i++) {
      const dx = (i + 0.5 - count / 2) * 3.2;
      if (i % 2) { // a painting
        const tall = 0.6 + random() * 0.4;
        walls.push([place(new THREE.BoxGeometry(1, tall + 0.12, 0.05), dx, 2, 0.02), 0xd8a94a]);
        walls.push([place(new THREE.BoxGeometry(0.86, tall, 0.06), dx, 2, 0.03), pick(SHIRTS)]);
        walls.push([place(new THREE.BoxGeometry(0.86, tall * 0.4, 0.07), dx, 2 - tall * 0.3, 0.03), pick(SHIRTS)]);
        walls.push([place(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 20).rotateX(Math.PI / 2), dx + 0.15, 2 + tall * 0.15, 0.03), pick(SHIRTS)]);
      } else {
        glass.push(place(new THREE.PlaneGeometry(1.5, 1.5), dx, 2.1, 0.035));
        for (const [w, h, ox, oy] of [[1.66, 0.09, 0, 0.78], [1.66, 0.09, 0, -0.78], [0.09, 1.6, -0.78, 0], [0.09, 1.6, 0.78, 0], [0.05, 1.5, 0, 0], [1.5, 0.05, 0, 0]]) {
          walls.push([place(new THREE.BoxGeometry(w, h, 0.08), dx + ox, 2.1 + oy, 0.04), 0xf6ead2]);
        }
      }
    }
  };
  wallAt(middle[0], -room.far, width, 0);
  wallAt(middle[0], -room.near, width, Math.PI);
  wallAt(room.left, middle[1], depth, Math.PI / 2);
  wallAt(room.right, middle[1], depth, -Math.PI / 2);
  group.add(new THREE.Mesh(solid(walls), paint));
  const outside = picture(64, 128, (c, w, h) => {
    const fade = c.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, look.window[0]);
    fade.addColorStop(1, look.window[1]);
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
    c.fillStyle = level.light === 'noon' ? '#7dbb6c' : '#1b1c30';
    for (let i = 0; i < 5; i++) c.fillRect(i * 14 - 3, h - 22 - ((i * 37) % 26), 13, 60);
    if (level.light === 'night') { c.fillStyle = '#fff'; for (let i = 0; i < 14; i++) c.fillRect((i * 23) % 64, (i * 31) % 70, 1.5, 1.5); }
  });
  if (glass.length) group.add(new THREE.Mesh(mergeGeometries(glass), new THREE.MeshBasicMaterial({ map: outside })));

  // Tables fill the room wherever the walk leaves space.
  const seat = { x: end.x + Math.sin(end.facing) * 1.5, y: end.y + Math.cos(end.facing) * 1.5 };
  const tables = [];
  for (let x = room.left + 1.45; x < room.right - 1.3; x += 2.55) {
    for (let y = room.near + 1.45; y < room.far - 1.3; y += 2.55) {
      const table = { x: x + (random() - 0.5) * 0.3, y: y + (random() - 0.5) * 0.3 };
      if (Math.hypot(table.x - seat.x, table.y - seat.y) < 2.9) continue;
      if (spots.some((s) => Math.hypot(s.x - table.x, s.y - table.y) < 1.85)) continue;
      tables.push(table);
    }
  }

  const many = (shape, material, places, { shadow = true, tint } = {}) => {
    const mesh = new THREE.InstancedMesh(shape, material, Math.max(1, places.length));
    mesh.count = places.length;
    const spot = new THREE.Object3D();
    places.forEach((p, i) => {
      spot.position.set(p.x, p.h ?? 0, -p.y);
      spot.rotation.set(0, p.turn ?? 0, 0);
      spot.scale.setScalar(p.size ?? 1);
      spot.updateMatrix();
      mesh.setMatrixAt(i, spot.matrix);
      if (tint) mesh.setColorAt(i, new THREE.Color(tint(p, i)));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };

  const guests = [];
  const chairs = [];
  const sit = (table, angle, far, happy) => {
    const x = table.x + Math.sin(angle) * far;
    const y = table.y + Math.cos(angle) * far;
    const turn = -angle - Math.PI; // faces the table
    chairs.push({ x, y, turn });
    if (!happy && random() < 0.18) return;
    guests.push({ x, y, turn, look: turn, hop: 0, happy, style: Math.floor(random() * 3), skin: pick(SKINS), hair: pick(HAIRS), shirt: pick(SHIRTS) });
  };
  for (const table of tables) {
    const seats = 2 + Math.floor(random() * 3);
    const first = random() * Math.PI * 2;
    for (let i = 0; i < seats; i++) sit(table, first + i / seats * Math.PI * 2, 0.86);
  }
  for (const angle of [-1.75, -0.65, 0.65, 1.75]) sit(seat, end.facing + angle, 1.05, true);

  const cloth = solid([[rod(0.56, 0.56, 0.03, 32), white, 0, 0.74], [new THREE.CylinderGeometry(0.56, 0.62, 0.34, 32, 1, true), white, 0, 0.57]]);
  const clothLook = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  many(cloth, clothLook, tables, { tint: (_, i) => look.cloth[i % look.cloth.length] });
  many(solid([
    [rod(0.05, 0.05, 0.72), 0x5b4436, 0, 0.36], [rod(0.28, 0.32, 0.04), 0x5b4436, 0, 0.02],
    [rod(0.14, 0.1, 0.02), 0xf7f7f2, -0.28, 0.765, 0.12], [rod(0.14, 0.1, 0.02), 0xf7f7f2, 0.25, 0.765, -0.17],
    [ball(0.07, 12, 8).scale(1, 0.5, 1), 0xd98f3f, -0.28, 0.785, 0.12], [ball(0.06, 12, 8).scale(1, 0.6, 1), 0x6fae55, 0.25, 0.785, -0.17],
    [rod(0.03, 0.025, 0.1), 0xbfe3ee, 0.05, 0.81, 0.3], [rod(0.03, 0.025, 0.1), 0xbfe3ee, -0.1, 0.81, -0.3],
    [rod(0.022, 0.022, 0.15), 0xf4ead2, 0, 0.83, 0],
  ]), paint, tables);
  const flames = solid([[ball(0.018, 8, 8).scale(1, 1.9, 1), 0xffd27a, 0, 0.94]]);
  many(flames, new THREE.MeshBasicMaterial({ vertexColors: true }), tables, { shadow: false });
  many(solid([
    [new THREE.BoxGeometry(0.4, 0.045, 0.4), 0x8a5a3c, 0, 0.44], [new THREE.BoxGeometry(0.4, 0.42, 0.045), 0x8a5a3c, 0, 0.72, 0.2],
    ...[-0.17, 0.17].flatMap((x) => [-0.17, 0.17].map((z) => [rod(0.018, 0.015, 0.44, 8), 0x6b4430, x, 0.22, z])),
  ]), paint, chairs);

  // The walk, dotted on the floor, shows the turns before they come.
  const dots = walk.spots.filter((_, i) => i % 11 === 0 && i > 20).map((s) => ({ ...s, h: 0.006 }));
  many(new THREE.CircleGeometry(0.055, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: level.light === 'noon' ? 0x2f7f78 : 0xffd27a, transparent: true, opacity: 0.8 }), dots, { shadow: false });

  // Lamps hang over the tables.
  const lamps = tables.filter((_, i) => i % 2 === 0).map((t) => ({ ...t, h: 2.35 }));
  many(solid([[rod(0.008, 0.008, 1.6, 6), 0x2b2b30, 0, 0.95], [new THREE.CylinderGeometry(0.05, 0.22, 0.18, 24, 1, true), look.panel, 0, 0.08]]), clothLook, lamps, { shadow: false });
  many(ball(0.075), new THREE.MeshBasicMaterial({ color: look.lamp }), lamps, { shadow: false });

  if (level.light === 'night') { // the party has balloons
    const balloons = [...tables, seat].flatMap((t) => [0, 1, 2].map((i) => ({ x: t.x + (i - 1) * 0.16, y: t.y + (i % 2) * 0.14, h: 1.65 + (i % 2) * 0.2 })));
    many(solid([[ball(0.13).scale(1, 1.2, 1), white], [rod(0.003, 0.003, 0.85, 4), 0xffffff, 0, -0.55]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 }), balloons, { shadow: false, tint: (_, i) => SHIRTS[i % 5] });
  }

  // Plants in the corners
  const corners = [[room.left, room.far], [room.right, room.far], [room.left, room.near], [room.right, room.near]].map(([x, y]) => ({ x: x - Math.sign(x - middle[0]) * 0.45, y: y - Math.sign(y + middle[1]) * 0.45, turn: random() * 6 }));
  many(solid([[rod(0.2, 0.14, 0.4), 0xc7694a, 0, 0.2], ...Array.from({ length: 9 }, (_, i) => [ball(0.3, 8, 6).scale(0.28, 1.5, 0.1).translate(0, 0.42, 0).rotateX(0.5 + (i % 3) * 0.2).rotateY(i * 0.7), i % 2 ? 0x3f8a58 : 0x56a56c, 0, 0.4])]), paint, corners);

  // The table that is waiting for its order
  const goal = new THREE.Group();
  goal.position.set(seat.x, 0, -seat.y);
  goal.rotation.y = -end.facing;
  const goalTable = new THREE.Mesh(solid([[rod(0.72, 0.72, 0.04, 40), 0xffffff, 0, 0.74], [new THREE.CylinderGeometry(0.72, 0.77, 0.4, 40, 1, true), 0xe2574c, 0, 0.54], [rod(0.06, 0.06, 0.72), 0x5b4436, 0, 0.36]]), clothLook);
  goalTable.castShadow = goalTable.receiveShadow = true;
  const arrow = new THREE.Mesh(solid([[new THREE.ConeGeometry(0.2, 0.3, 24).rotateX(Math.PI), 0xffc53d, 0, 0], [rod(0.08, 0.08, 0.3), 0xffc53d, 0, 0.28]]), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  arrow.position.y = 2.2;
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc53d, transparent: true, opacity: 0.7 }));
  halo.position.y = 0.008;
  goal.add(goalTable, arrow, halo);
  group.add(goal);

  // Guests. Everybody's torsos are one mesh, and so are the heads and each hair style.
  const bodies = many(TORSO(), paint.clone(), guests, { tint: (g) => g.shirt });
  const laps = many(solid([[pill(0.075, 0.22).rotateX(Math.PI / 2), white, -0.09, 0.5, -0.14], [pill(0.075, 0.22).rotateX(Math.PI / 2), white, 0.09, 0.5, -0.14], [pill(0.06, 0.3), white, -0.09, 0.25, -0.3], [pill(0.06, 0.3), white, 0.09, 0.25, -0.3]]), paint, guests, { tint: (_, i) => [0x35505e, 0x4a3b52, 0x6b5844][i % 3] });
  const heads = many(HEAD(), paint, guests, { tint: (g) => g.skin });
  const hairs = HAIR.map((make, style) => many(make(), paint, guests.filter((g) => g.style === style), { tint: (g) => g.hair }));
  laps.castShadow = false;
  const spot = new THREE.Object3D();
  const counts = [0, 0, 0];
  for (const guest of guests) guest.row = counts[guest.style]++;

  let shock = 0;
  return {
    group,
    look,
    seat: goal,
    guests,
    sun,
    arrow,
    // Guests near a crash jump and turn around. Returns the closest ones.
    startle(x, y, cheer = false) {
      shock = 1.6;
      const near = guests.filter((g) => Math.hypot(g.x - x, g.y - y) < (cheer ? 2 : 5));
      for (const guest of near) guest.hop = cheer ? 3 : 1;
      return near.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    },
    update(at, now, dt, calm) {
      shock = Math.max(0, shock - dt);
      sun.position.set(at.x - 1.6, 7, -at.y + 2.4);
      sun.target.position.set(at.x, 0, -at.y);
      arrow.position.y = 2.2 + (calm ? 0 : Math.sin(now / 260) * 0.09);
      arrow.rotation.y = now / 700;
      guests.forEach((guest, i) => {
        const dx = at.x - guest.x;
        const dy = at.y - guest.y;
        const far = Math.hypot(dx, dy);
        const want = far < (shock > 0 ? 7 : 2.8) || guest.happy ? Math.atan2(-dx, dy) : guest.turn + Math.sin(now / 900 + i * 1.7) * 0.3;
        // Necks only turn so far.
        const away = Math.atan2(Math.sin(want - guest.turn), Math.cos(want - guest.turn));
        guest.look += (guest.turn + Math.max(-1.5, Math.min(1.5, away)) - guest.look) * Math.min(1, dt * 7);
        guest.hop = Math.max(0, guest.hop - dt * 1.6);
        const hop = calm ? 0 : Math.abs(Math.sin(guest.hop * Math.PI)) * 0.12;
        spot.scale.setScalar(1);
        spot.position.set(guest.x, hop - 0.02, -guest.y);
        spot.rotation.set(0, guest.turn, 0);
        spot.updateMatrix();
        bodies.setMatrixAt(i, spot.matrix);
        spot.position.y = 1.13 + hop * 1.4;
        spot.rotation.set(calm ? 0 : Math.sin(now / 400 + i * 2) * 0.05, guest.look, 0, 'YXZ');
        spot.updateMatrix();
        heads.setMatrixAt(i, spot.matrix);
        hairs[guest.style].setMatrixAt(guest.row, spot.matrix);
      });
      for (const mesh of [bodies, heads, ...hairs]) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.traverse((o) => {
        o.geometry?.dispose();
        if (o.material && o.material !== paint) { o.material.map?.dispose(); o.material.dispose(); }
        o.dispose?.();
      });
    },
  };
}
