// Draws Safe Hands: a safe in a dark wall, the guard's light and what is inside.
// The rules live in safe-hands.js. Distances are in half dials, about 10 cm.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { REACH } from './safe-hands.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const ease = (value, goal, dt, speed) => value + (goal - value) * (1 - Math.exp(-dt * speed));

const BRASS = 0xd9a441;
const DIAL_Y = 0.36;       // the dial is a bit above the middle of the door
const DOOR = 3.5;
const DEPTH = 2.4;         // of the inside
const BEAM = 2.5;          // half the width of the guard's light on the wall

const metal = (color, extra) => new THREE.MeshStandardMaterial({ color, metalness: 0.9, roughness: 0.35, ...extra });
const paint = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

// --- Pictures painted on the fly, so there are no image files -----------------

function picture(width, height, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const WALLS = {
  tiles(c) {
    c.fillStyle = '#a89b86';
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 3; col++) {
        c.fillStyle = ['#e9dcc2', '#e3d4b7', '#eee3cd'][(row + (col + 2) % 2 * 2) % 3];
        c.beginPath();
        c.roundRect(col * 256 + (row % 2) * 128 + 5, row * 128 + 5, 246, 118, 8);
        c.fill();
      }
    }
  },
  stripes(c) {
    c.fillStyle = '#5d2f45';
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#6d3a52';
    for (let x = 0; x < 512; x += 128) c.fillRect(x, 0, 64, 512);
    c.fillStyle = '#b98a4a';
    for (let x = 0; x < 512; x += 128) {
      for (let y = 0; y < 512; y += 128) {
        c.save();
        c.translate(x + 96, y + 64);
        c.rotate(Math.PI / 4);
        c.fillRect(-9, -9, 18, 18);
        c.restore();
      }
    }
  },
  stone(c) {
    c.fillStyle = '#5b6a68';
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 2; row++) {
      for (let col = -1; col < 2; col++) {
        const x = col * 512 + row * 256;
        c.fillStyle = row ? '#8b9c96' : '#92a39c';
        c.fillRect(x + 6, row * 256 + 6, 500, 244);
        c.fillStyle = '#ffffff22';
        c.fillRect(x + 6, row * 256 + 6, 500, 8);
      }
    }
  },
  panels(c) {
    c.fillStyle = '#2f3e50';
    c.fillRect(0, 0, 512, 512);
    for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256]]) {
      c.fillStyle = '#506378';
      c.fillRect(x + 7, y + 7, 242, 242);
      c.fillStyle = '#5c7087';
      c.fillRect(x + 22, y + 22, 212, 212);
      c.fillStyle = '#8fa2b5';
      for (const [dx, dy] of [[32, 32], [224, 32], [32, 224], [224, 224]]) { c.beginPath(); c.arc(x + dx, y + dy, 5, 0, TAU); c.fill(); }
    }
  },
};

const POSTERS = {
  bread(c) {
    c.fillStyle = '#f3c86a';
    c.fillRect(0, 0, 400, 500);
    c.save();
    c.translate(200, 240);
    c.rotate(-0.5);
    c.fillStyle = '#b86a2c';
    c.beginPath(); c.ellipse(0, 0, 165, 68, 0, 0, TAU); c.fill();
    c.fillStyle = '#d98b3f';
    c.beginPath(); c.ellipse(0, -8, 152, 54, 0, 0, TAU); c.fill();
    c.strokeStyle = '#f7dcae'; c.lineWidth = 14; c.lineCap = 'round';
    for (const x of [-90, -30, 30, 90]) { c.beginPath(); c.moveTo(x - 14, 24); c.lineTo(x + 14, -38); c.stroke(); }
    c.restore();
  },
  ring(c) {
    c.fillStyle = '#17324a';
    c.fillRect(0, 0, 400, 500);
    c.strokeStyle = '#e6b352'; c.lineWidth = 26;
    c.beginPath(); c.arc(200, 310, 98, 0, TAU); c.stroke();
    c.fillStyle = '#bdf1ff';
    c.beginPath(); c.moveTo(200, 220); c.lineTo(125, 145); c.lineTo(155, 105); c.lineTo(245, 105); c.lineTo(275, 145); c.fill();
    c.fillStyle = '#7fd3ec';
    c.beginPath(); c.moveTo(200, 220); c.lineTo(170, 145); c.lineTo(230, 145); c.fill();
  },
  vase(c) {
    c.fillStyle = '#d8c7a3';
    c.fillRect(0, 0, 400, 500);
    c.fillStyle = '#a8492f';
    c.beginPath(); c.moveTo(160, 90); c.lineTo(240, 90); c.bezierCurveTo(230, 170, 330, 190, 300, 290); c.bezierCurveTo(280, 370, 240, 370, 240, 420);
    c.lineTo(160, 420); c.bezierCurveTo(160, 370, 120, 370, 100, 290); c.bezierCurveTo(70, 190, 170, 170, 160, 90); c.fill();
    c.strokeStyle = '#2c211b'; c.lineWidth = 12;
    c.beginPath();
    for (let x = 100; x <= 300; x += 20) c.lineTo(x, (x / 20) % 2 ? 235 : 265);
    c.stroke();
  },
  pig(c) {
    c.fillStyle = '#2d6f74';
    c.fillRect(0, 0, 400, 500);
    c.fillStyle = '#f29ca0';
    c.beginPath(); c.ellipse(195, 265, 122, 92, 0, 0, TAU); c.fill();
    for (const x of [120, 245]) c.fillRect(x, 325, 34, 55);
    c.beginPath(); c.moveTo(225, 195); c.lineTo(262, 135); c.lineTo(285, 215); c.fill();
    c.fillStyle = '#d97d86';
    c.beginPath(); c.roundRect(292, 240, 46, 58, 14); c.fill();
    c.fillStyle = '#3a2430';
    c.beginPath(); c.arc(264, 238, 8, 0, TAU); c.fill();
    c.fillRect(150, 178, 72, 10);
    c.fillStyle = '#f5cf5a';
    c.beginPath(); c.arc(186, 125, 32, 0, TAU); c.fill();
  },
  // The guard, employee of the month in every building.
  guard(c) {
    c.fillStyle = '#c9b48a';
    c.fillRect(0, 0, 400, 500);
    c.fillStyle = '#243a5e';
    c.beginPath(); c.roundRect(70, 350, 260, 200, 70); c.fill();
    c.fillStyle = '#e8b48c';
    c.beginPath(); c.roundRect(125, 150, 150, 210, 70); c.fill();
    c.fillStyle = '#1d2f4d';
    c.beginPath(); c.moveTo(100, 175); c.bezierCurveTo(90, 70, 310, 70, 300, 175); c.fill();
    c.fillRect(95, 170, 210, 22);
    c.fillStyle = '#f0c14b';
    c.beginPath(); c.arc(200, 132, 18, 0, TAU); c.fill();
    c.beginPath(); c.arc(140, 430, 14, 0, TAU); c.fill();
    c.fillStyle = '#2b2b30';
    for (const x of [168, 232]) { c.beginPath(); c.arc(x, 235, 8, 0, TAU); c.fill(); }
    c.beginPath(); c.moveTo(200, 278); c.bezierCurveTo(160, 262, 130, 300, 120, 290); c.bezierCurveTo(140, 330, 190, 320, 200, 300);
    c.bezierCurveTo(210, 320, 260, 330, 280, 290); c.bezierCurveTo(270, 300, 240, 262, 200, 278); c.fill();
  },
};

// A flashlight has a bright middle and rings around it.
const beamPicture = () => picture(256, 256, (c) => {
  const light = c.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, grey] of [[0, 255], [0.34, 235], [0.42, 170], [0.5, 205], [0.74, 190], [0.84, 235], [0.9, 120], [1, 0]]) light.addColorStop(at, `rgb(${grey},${grey},${grey})`);
  c.fillStyle = '#000';
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = light;
  c.fillRect(0, 0, 256, 256);
});

const sparkPicture = () => picture(32, 32, (c) => {
  const light = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.25, '#ffffffb0');
  light.addColorStop(1, '#ffffff00');
  c.fillStyle = light;
  c.fillRect(0, 0, 32, 32);
});

const dialPicture = () => picture(1024, 1024, (c) => {
  c.fillStyle = '#14181d';
  c.fillRect(0, 0, 1024, 1024);
  c.translate(512, 512);
  c.strokeStyle = c.fillStyle = '#f4efe2';
  c.textAlign = 'center';
  c.font = '700 74px "Segoe UI", system-ui, sans-serif';
  for (let n = 0; n < 100; n++) {
    const [length, width] = n % 10 === 0 ? [58, 11] : n % 5 === 0 ? [44, 7] : [28, 4];
    c.lineWidth = width;
    c.beginPath(); c.moveTo(0, -498); c.lineTo(0, -498 + length); c.stroke();
    if (n % 10 === 0) c.fillText(n, 0, -368);
    c.rotate(3.6 * DEG);
  }
});

// --- What each safe looks like ------------------------------------------------

const LOOKS = {
  bakery: { wall: 'tiles', tint: 0xa89c8c, poster: 'bread', door: 0x2f8f83, frame: 0x24564f, trim: 0xe6d3a3, velvet: 0x8c2f39 },
  jeweler: { wall: 'stripes', tint: 0xffffff, poster: 'ring', door: 0x8e1f3b, frame: 0x3a1526, trim: BRASS, velvet: 0x1c2f6b },
  museum: { wall: 'stone', tint: 0xb4bcb8, poster: 'vase', door: 0x3d5344, frame: 0x27332c, trim: 0xb98b45, velvet: 0x5b1a35 },
  bank: { wall: 'panels', tint: 0xffffff, poster: 'pig', door: 0x9aa7b4, frame: 0x39444f, trim: 0xdfe6ec, velvet: 0x123c3a },
};

const LOOT = {
  bakery() {
    const group = new THREE.Group();
    const cookie = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.15, 48), paint(0xa8652a));
    cookie.add(...[[0, 0], [0.34, 0.2], [-0.3, 0.28], [-0.36, -0.18], [0.12, -0.4], [0.42, -0.2], [0.02, 0.45], [-0.1, -0.08]].map(([x, z], i) => {
      const chip = new THREE.Mesh(new THREE.SphereGeometry(0.075 + (i % 3) * 0.015, 14, 10), paint(0x3b1f14, { roughness: 0.4 }));
      chip.position.set(x, 0.07, z);
      chip.scale.y = 0.6;
      return chip;
    }));
    cookie.rotation.x = Math.PI / 2 - 0.12;
    cookie.position.y = 0.66;
    group.add(cookie);
    return group;
  },
  jeweler() {
    const gem = (size, color) => {
      const points = [[0, -0.75], [0.62, 0.05], [0.66, 0.12], [0.4, 0.4], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x * size, y * size));
      const geometry = new THREE.LatheGeometry(points, 8).toNonIndexed();
      geometry.computeVertexNormals();
      // Each side is a bit lighter or darker, which makes it sparkle as it turns.
      const shades = [];
      for (let i = 0; i < geometry.attributes.position.count; i++) shades.push(...Array(3).fill([0.5, 1.1, 0.75, 1.5, 0.6, 1.25, 0.9][Math.floor(i / 3) % 7]));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
      return new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color, vertexColors: true, roughness: 0.03, metalness: 0.4, flatShading: true, emissive: color, emissiveIntensity: 0.1 }));
    };
    const group = new THREE.Group();
    const big = gem(0.95, 0xb5ecff);
    big.position.y = 0.76;
    group.add(big);
    for (const [x, z, size, color] of [[-0.72, 0.2, 0.28, 0xff5d7a], [0.74, 0.18, 0.28, 0x58e08c], [0.5, 0.5, 0.2, 0xffd75e], [-0.46, 0.5, 0.2, 0xb48cff]]) {
      const small = gem(size, color);
      small.position.set(x, size * 0.62, z);
      small.rotation.z = 0.35 * Math.sign(x);
      group.add(small);
    }
    return group;
  },
  museum() {
    const group = new THREE.Group();
    const gold = metal(0xffc94d, { roughness: 0.22, side: THREE.DoubleSide });
    const points = metal(0xffc94d, { roughness: 0.22, flatShading: true });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.56, 0.3, 48, 1, true), gold);
    band.position.y = 0.2;
    group.add(band);
    for (const y of [0.05, 0.35]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(y < 0.2 ? 0.57 : 0.62, 0.035, 10, 48).rotateX(Math.PI / 2), gold);
      rim.position.y = y;
      group.add(rim);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 4), points);
      spike.position.set(Math.sin(a) * 0.62, 0.6, Math.cos(a) * 0.62);
      spike.rotation.y = a;
      spike.scale.z = 0.4;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), gold);
      ball.position.set(Math.sin(a) * 0.62, 0.88, Math.cos(a) * 0.62);
      const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), paint([0xe0314f, 0x2f7fe0][i % 2], { roughness: 0.08, emissive: [0x70101f, 0x103a70][i % 2] }));
      jewel.position.set(Math.sin(a) * 0.62, 0.2, Math.cos(a) * 0.62);
      group.add(spike, ball, jewel);
    }
    return group;
  },
  bank() {
    const group = new THREE.Group();
    const gold = metal(0xffc532, { roughness: 0.2 });
    const ball = (x, y, z, r, material = gold, scale = [1, 1, 1]) => {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), material);
      mesh.position.set(x, y, z);
      mesh.scale.set(...scale);
      duck.add(mesh);
      return mesh;
    };
    const duck = new THREE.Group();
    ball(0, 0.36, 0, 0.5, gold, [1.15, 0.78, 0.92]);
    ball(0.28, 0.92, 0, 0.32);
    const beak = paint(0xff7a2e, { roughness: 0.35 });
    ball(0.6, 0.86, 0, 0.14, beak, [1.2, 0.5, 1.1]);
    for (const z of [-0.15, 0.15]) ball(0.5, 1.0, z, 0.05, paint(0x16181c, { roughness: 0.1 }));
    for (const z of [-0.42, 0.42]) ball(-0.08, 0.42, z, 0.26, gold, [1.2, 0.8, 0.4]);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 20), gold);
    tail.position.set(-0.58, 0.62, 0);
    tail.rotation.z = 0.8;
    duck.add(tail);
    duck.rotation.y = -0.7;
    duck.position.y = 0.3;
    group.add(duck);
    for (const [x, z, y, turn] of [[-0.55, 0, 0, 0.1], [0, 0.04, 0, -0.04], [0.55, 0, 0, 0.06]]) {
      const bar = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.26, 1.05, 2, 0.04), gold);
      bar.position.set(x, 0.13 + y, z);
      bar.rotation.y = turn;
      group.add(bar);
    }
    return group;
  },
};

// --- Parts of the safe --------------------------------------------------------

function squareShape(size, radius) {
  const shape = new THREE.Shape();
  const h = size / 2;
  shape.moveTo(-h + radius, -h);
  shape.lineTo(h - radius, -h); shape.absarc(h - radius, -h + radius, radius, -Math.PI / 2, 0);
  shape.lineTo(h, h - radius); shape.absarc(h - radius, h - radius, radius, 0, Math.PI / 2);
  shape.lineTo(-h + radius, h); shape.absarc(-h + radius, h - radius, radius, Math.PI / 2, Math.PI);
  shape.lineTo(-h, -h + radius); shape.absarc(-h + radius, -h + radius, radius, Math.PI, Math.PI * 1.5);
  return shape;
}

function makeDial() {
  const dial = new THREE.Group();
  const face = new THREE.MeshStandardMaterial({ map: dialPicture(), roughness: 0.45, metalness: 0.1 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.05, 0.1, 96).rotateX(Math.PI / 2), metal(0x23282e));
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.985, 96), face);
  front.position.z = 0.051;
  // The grip has ridges, so even a small turn shows.
  const ridges = new THREE.Shape();
  for (let i = 0; i <= 144; i++) {
    const r = 0.5 + 0.022 * (i % 4 < 2 ? 1 : -1);
    ridges[i ? 'lineTo' : 'moveTo'](Math.cos((i / 144) * TAU) * r, Math.sin((i / 144) * TAU) * r);
  }
  const grip = new THREE.Mesh(new THREE.ExtrudeGeometry(ridges, { depth: 0.24, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), metal(0xc9d1d8, { roughness: 0.28 }));
  grip.position.z = 0.06;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.06, 48).rotateX(Math.PI / 2), metal(BRASS, { roughness: 0.25 }));
  cap.position.z = 0.35;
  const mark = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.24, 0.03, 2, 0.012), paint(0x1a1d21));
  mark.position.set(0, 0.17, 0.38);
  dial.add(plate, front, grip, cap, mark);
  return dial;
}

// Shows which way to twist, all the way to the end, so it says nothing about where.
function makeArrow() {
  const shape = new THREE.Shape();
  const [from, to, tip] = [7, REACH - 9, REACH];
  const point = (angle, r) => [Math.sin(angle * DEG) * r, Math.cos(angle * DEG) * r];
  const half = (angle) => lerp(0.02, 0.06, (angle - from) / (to - from));
  shape.moveTo(...point(from, 1.21 + half(from)));
  for (let a = from; a <= to; a += 2) shape.lineTo(...point(a, 1.21 + half(a)));
  shape.lineTo(...point(to, 1.33));
  shape.lineTo(...point(tip, 1.21));
  shape.lineTo(...point(to, 1.09));
  for (let a = to; a >= from; a -= 2) shape.lineTo(...point(a, 1.21 - half(a)));
  return new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffc22e, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
}

export function createSafeView(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05080d);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.1;
  pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);

  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // The wall, with a hole for the safe.
  const wallShape = new THREE.Shape().moveTo(-16, -8).lineTo(16, -8).lineTo(16, 8).lineTo(-16, 8);
  wallShape.holes.push(squareShape(DOOR, 0.1));
  const walls = {};
  for (const [name, draw] of Object.entries(WALLS)) {
    walls[name] = picture(512, 512, draw);
    walls[name].wrapS = walls[name].wrapT = THREE.RepeatWrapping;
    walls[name].repeat.set(0.42, 0.42);
  }
  const wallMaterial = paint(0xffffff, { map: walls.tiles, roughness: 0.75 });
  add(scene, new THREE.ShapeGeometry(wallShape), wallMaterial).castShadow = false;

  const posters = Object.fromEntries(Object.entries(POSTERS).map(([name, draw]) => [name, picture(400, 500, draw)]));
  const wood = paint(0x4b2f1f);
  const hang = (x, map) => {
    add(scene, new RoundedBoxGeometry(1.95, 2.35, 0.16, 2, 0.05), wood, x, 0.55, 0.08);
    return add(scene, new THREE.PlaneGeometry(1.6, 2), paint(0xffffff, { map }), x, 0.55, 0.165);
  };
  const poster = hang(-4.15, posters.bread);
  hang(4.15, posters.guard);

  const frameMaterial = metal(0x24564f, { metalness: 0.55, roughness: 0.5 });
  const doorMaterial = metal(0x2f8f83, { metalness: 0.45, roughness: 0.42 });
  const trimMaterial = metal(0xe6d3a3, { roughness: 0.3 });
  const steel = metal(0xb9c4cd, { roughness: 0.3 });

  const frameShape = squareShape(DOOR + 0.85, 0.28);
  frameShape.holes.push(squareShape(DOOR, 0.1));
  add(scene, new THREE.ExtrudeGeometry(frameShape, { depth: 0.28, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }), frameMaterial);

  // Inside
  const velvet = paint(0x8c2f39, { side: THREE.BackSide, roughness: 0.95 });
  add(scene, new THREE.BoxGeometry(DOOR - 0.05, DOOR - 0.05, DEPTH), velvet, 0, 0, -DEPTH / 2).castShadow = false;
  const cushion = paint(0x8c2f39, { roughness: 0.9 });
  add(scene, new RoundedBoxGeometry(2.3, 0.62, 1.5, 5, 0.26), cushion, 0, -1.32, -1.1);
  const loot = new THREE.Group();
  loot.position.set(0, -1.03, -1.05);
  scene.add(loot);
  const treasures = Object.fromEntries(Object.entries(LOOT).map(([id, make]) => [id, make()]));
  loot.add(...Object.values(treasures));
  const glow = new THREE.PointLight(0xffd690, 0, 6, 1.4);
  glow.position.set(0.5, 0.9, -0.35);
  scene.add(glow);

  // The door turns around its hinges on the left.
  const hinge = new THREE.Group();
  hinge.position.set(-DOOR / 2, 0, 0.3);
  scene.add(hinge);
  const door = new THREE.Group();
  door.position.set(DOOR / 2, 0, -0.3);
  hinge.add(door);
  add(door, new THREE.ExtrudeGeometry(squareShape(DOOR - 0.16, 0.1), { depth: 0.3, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }), doorMaterial, 0, 0, 0);
  const trimShape = squareShape(DOOR - 0.34, 0.1);
  trimShape.holes.push(squareShape(DOOR - 0.44, 0.08));
  add(door, new THREE.ExtrudeGeometry(trimShape, { depth: 0.02, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }), trimMaterial, 0, 0, 0.35);
  for (const y of [1.05, -1.05]) add(hinge, new THREE.CylinderGeometry(0.11, 0.11, 0.6, 20), steel, 0, y, 0.12);
  const bolts = [1.1, 0, -1.1].map((y) => add(door, new THREE.CylinderGeometry(0.1, 0.1, 0.5, 20).rotateZ(Math.PI / 2), steel, DOOR / 2 - 0.02, y, 0.1));

  const front = new THREE.Group();
  front.position.set(0, DIAL_Y, 0.36);
  door.add(front);
  add(front, new THREE.TorusGeometry(1.06, 0.055, 16, 96), trimMaterial, 0, 0, 0.03);
  const dial = makeDial();
  dial.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  front.add(dial);
  const pointerMaterial = new THREE.MeshStandardMaterial({ color: 0xff4a36, emissive: 0xff3a24, emissiveIntensity: 0.55 });
  const pointer = add(front, new THREE.ConeGeometry(0.1, 0.2, 3).rotateX(Math.PI).rotateY(Math.PI), pointerMaterial, 0, 1.1, 0.12);
  pointer.scale.z = 0.4;
  const arrow = makeArrow();
  arrow.position.z = 0.02;
  front.add(arrow);

  // The handle swings down when the safe opens.
  const handle = new THREE.Group();
  handle.position.set(0, -1.2, 0.4);
  door.add(handle);
  add(handle, new THREE.CylinderGeometry(0.17, 0.2, 0.16, 32).rotateX(Math.PI / 2), trimMaterial);
  add(handle, new THREE.CapsuleGeometry(0.07, 0.95, 6, 16).rotateZ(Math.PI / 2), steel, 0, 0, 0.12);

  // One lamp for each number.
  const lamps = Array.from({ length: 5 }, () => {
    const lamp = add(door, new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshStandardMaterial({ roughness: 0.3 }), 1.4, 0, 0.37);
    const ring = add(lamp, new THREE.TorusGeometry(0.09, 0.022, 10, 28), trimMaterial);
    ring.position.z = -0.01;
    return lamp;
  });

  // Gold dust that floats out of an open safe.
  const DUST = 90;
  const dust = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: sparkPicture(), color: 0xffd98a, size: 0.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  dust.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
  dust.frustumCulled = false;
  scene.add(dust);

  // Lights: a little of the night, a small lamp for the dial, and the guard.
  const night = new THREE.HemisphereLight(0x86a8d8, 0x1a1410, 0.5);
  const lamp = new THREE.SpotLight(0xffe2b0, 85, 14, 0.36, 0.9, 2);
  lamp.position.set(0.4, 3.4, 5);
  lamp.target.position.set(0, 0.1, 0);
  const beam = new THREE.SpotLight(0xfff3d6, 0, 30, 0.3, 0.25, 1.2);
  beam.map = beamPicture();
  beam.castShadow = true;
  beam.shadow.mapSize.set(1024, 1024);
  beam.shadow.camera.near = 2;
  beam.shadow.radius = 3;
  beam.shadow.bias = -0.0006;
  const siren = new THREE.PointLight(0xff2a1a, 0, 20, 1.4);
  siren.position.set(0, 2.6, 3.2);
  scene.add(night, lamp, lamp.target, beam, beam.target, siren);

  let shown = null;
  let opened = 0;  // seconds since the safe opened
  let caught = 0;
  let kick = 0;    // the handle jumps a little when a number is set
  let arrowSide = 1;
  let clock = 0;
  let aspect = 1.6;
  const eye = new THREE.Vector3(0.6, 0.2, 10);
  const look = new THREE.Vector3(0, -0.6, 0);

  function dress(safe) {
    if (shown === safe) return;
    shown = safe;
    const style = LOOKS[safe.id];
    wallMaterial.map = walls[style.wall];
    wallMaterial.color.setHex(style.tint);
    poster.material.map = posters[style.poster];
    doorMaterial.color.setHex(style.door);
    frameMaterial.color.setHex(style.frame);
    trimMaterial.color.setHex(style.trim);
    velvet.color.setHex(style.velvet);
    cushion.color.setHex(style.velvet).multiplyScalar(1.5);
    for (const [id, treasure] of Object.entries(treasures)) treasure.visible = id === safe.id;
    lamps.forEach((l, i) => {
      l.visible = i < safe.numbers;
      l.position.y = DIAL_Y - 0.3 * (i - (safe.numbers - 1) / 2);
    });
  }

  // Gets everything ready now, so nothing stutters when it first comes into view.
  renderer.compile(scene, camera);
  for (const texture of [...Object.values(walls), ...Object.values(posters)]) renderer.initTexture(texture);

  return {
    scene,
    camera,
    set() { kick = 1; },
    resize(width, height) {
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    // `game` has the rules, `menu` is true while choosing a safe, and `hint` is
    // only there if the player asked to see the clicks.
    update(game, dt, { menu, hint }) {
      clock += dt;
      dress(game.safe);
      const calm = still.matches;
      const open = game.state === 'open' && !menu;
      const alarm = game.state === 'caught' && !menu;
      opened = open ? opened + dt : 0;
      caught = alarm ? caught + dt : 0;
      kick = Math.max(0, kick - dt * 3);

      dial.rotation.z = menu ? 0 : -game.twist.angle * DEG * (game.state === 'hold' ? 0 : 1);
      lamps.forEach((l, i) => {
        const lit = !menu && i < game.found.length;
        l.material.color.setHex(lit ? 0x62e08f : 0x2a2f36);
        l.material.emissive.setHex(lit ? 0x2fdc74 : 0x000000);
        l.material.emissiveIntensity = lit ? 1.6 : 0;
      });

      arrow.visible = game.state === 'crack' && !menu && game.guard.phase !== 'light';
      arrowSide = game.direction;
      arrow.scale.x = arrowSide;
      arrow.material.opacity = calm ? 1 : 0.88 + 0.12 * Math.sin(clock * 3.2);

      const color = hint ? (hint.fake ? 0xff3a24 : 0x35e07f) : 0xff3a24;
      pointerMaterial.color.setHex(hint && !hint.fake ? 0x7dffad : 0xff4a36);
      pointerMaterial.emissive.setHex(color);
      pointerMaterial.emissiveIntensity = hint ? 2.2 : 0.55;
      pointer.scale.setScalar(hint ? 1.5 : 1);
      pointer.scale.z *= 0.4;

      // Opening: the handle turns, the bolts slip in and the door swings.
      const unlock = smooth(opened / 0.45);
      const swing = calm ? (opened > 0.45 ? 1 : 0) : smooth((opened - 0.5) / 1.5);
      handle.rotation.z = -unlock * Math.PI / 2 - Math.sin(kick * Math.PI) * 0.22;
      for (const bolt of bolts) bolt.position.x = DOOR / 2 - 0.02 - unlock * 0.28;
      hinge.rotation.y = -swing * 1.95;
      glow.intensity = 13 * smooth((opened - 0.5) / 0.8);
      loot.visible = opened > 0.4;
      if (loot.visible && !calm) loot.rotation.y = Math.sin(clock * 0.9) * 0.5;
      dust.visible = opened > 0.8 && !calm;
      if (dust.visible) {
        const at = dust.geometry.attributes.position;
        for (let i = 0; i < DUST; i++) {
          const t = ((opened - 0.8) * (0.16 + (i % 7) * 0.02) + i / DUST) % 1;
          at.setXYZ(i, Math.sin(i * 12.9) * 1.5 + Math.sin(clock + i) * 0.1, -1.2 + t * 2.7, Math.sin(i * 78.2) * 1 - 0.8 + t * 1.4);
        }
        at.needsUpdate = true;
        dust.material.opacity = 0.75 * smooth((opened - 0.8) / 0.6);
      }

      // The guard's light comes from behind the player and slides along the wall.
      const x = game.guard.x;
      const seen = game.state === 'crack' && !menu && game.guard.phase !== 'away';
      const far = 4.6 * Math.max(1, Math.min(aspect, 2.4) / 1.5); // out of sight on this screen
      const at = Math.abs(x) < 1 ? x * (BEAM + 0.75) : Math.sign(x) * lerp(BEAM + 0.75, far + BEAM + 1, Math.abs(x) - 1);
      const bob = calm ? 0 : Math.sin(clock * 6) * 0.1;
      beam.position.set(at * 0.45, 1.1 + bob * 0.5, 9.5);
      beam.target.position.set(at, 0.25 + bob, 0);
      beam.angle = Math.atan(BEAM / 9.6);
      beam.intensity = seen ? 150 : 0;

      const blink = calm ? 0.8 : 0.55 + 0.45 * Math.sin(caught * 9);
      siren.intensity = alarm ? 46 * blink : 0;
      const warning = game.state === 'crack' && !menu ? game.alarm : 0;
      night.intensity = ease(night.intensity, menu ? 0.55 : open ? 0.5 : alarm ? 0.25 : 0.17, dt, 4);
      night.color.setHex(alarm ? 0xff7a6a : 0x86a8d8).lerp(new THREE.Color(0xff5a48), warning * 0.8);
      scene.environmentIntensity = ease(scene.environmentIntensity, open ? 0.4 : 0.1, dt, 3);
      lamp.intensity = ease(lamp.intensity, alarm ? 25 : menu ? 120 : 85, dt, 4);

      // Closer while turning the dial, and up to the loot when it's open.
      const back = Math.max(1, 1.12 / aspect);
      const [to, towards] = menu ? [[0.6, 0, 14], [0, -0.95, 0]]
        : open && opened > 0.5 ? [[0.75, 0.1, 8.2], [-0.15, -0.62, 0]]
          : [[0, 0.35, 8.7], [0, 0.06, 0]];
      const shake = alarm && !calm ? Math.max(0, 0.35 - caught) * 0.25 : 0;
      const speed = calm ? 60 : 3.2;
      eye.set(ease(eye.x, to[0], dt, speed), ease(eye.y, to[1], dt, speed), ease(eye.z, to[2] * back, dt, speed));
      look.set(ease(look.x, towards[0], dt, speed), ease(look.y, towards[1], dt, speed), 0);
      camera.position.copy(eye);
      camera.position.x += Math.sin(caught * 70) * shake;
      camera.lookAt(look);
    },
  };
}
