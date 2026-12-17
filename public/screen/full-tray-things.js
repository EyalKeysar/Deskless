// What Full Tray's things look like. Each stands on its foot at y = 0 and has the
// size that full-tray-levels.js says.
import * as THREE from 'three';
import { paint, solid } from './full-tray-room.js';

const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const rod = (top, bottom, h, sides = 28) => new THREE.CylinderGeometry(top, bottom, h, sides);
const ring = (r, thick) => new THREE.TorusGeometry(r, thick, 8, 32).rotateX(-Math.PI / 2);
const turned = (points) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 28);
const plate = (r) => turned([[0, 0.003], [r * 0.6, 0.003], [r, 0.014], [r, 0.018], [r * 0.62, 0.009], [0, 0.008]]);
const around = (count, make) => Array.from({ length: count }, (_, i) => make(i, i / count * Math.PI * 2));

const CHINA = 0xfafaf5;
const clear = new THREE.MeshStandardMaterial({ color: 0xe4f4fa, transparent: true, opacity: 0.34, roughness: 0.06, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
const green = new THREE.MeshStandardMaterial({ color: 0x1f5b38, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide });
const shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, side: THREE.DoubleSide });
const flame = new THREE.MeshBasicMaterial({ vertexColors: true });

// Each gives the solid part and, for some, a second part of another material.
const SHAPES = {
  juice: () => [solid([
    [rod(0.03, 0.026, 0.078), 0xff9d2e, 0, 0.043], [rod(0.03, 0.03, 0.002), 0xffc46b, 0, 0.083],
    [rod(0.003, 0.003, 0.14, 8).rotateZ(-0.22), 0xe2574c, 0.008, 0.088],
    [rod(0.02, 0.02, 0.005).rotateX(Math.PI / 2), 0xffb02e, -0.032, 0.106],
    [rod(0.016, 0.016, 0.006).rotateX(Math.PI / 2), 0xffe0a0, -0.032, 0.106],
  ]), rod(0.034, 0.029, 0.11).translate(0, 0.055, 0), clear],

  coffee: () => [solid([
    [plate(0.052), CHINA], [turned([[0.018, 0.01], [0.026, 0.02], [0.033, 0.06], [0.03, 0.06], [0.024, 0.024]]), CHINA],
    [rod(0.0295, 0.0295, 0.002), 0x5a3420, 0, 0.051], [rod(0.014, 0.014, 0.002), 0xe8cfa6, 0.004, 0.0525],
    [new THREE.TorusGeometry(0.015, 0.004, 8, 18), CHINA, 0.041, 0.037],
  ])],

  burger: () => [solid([
    [plate(0.085), CHINA], [rod(0.047, 0.044, 0.016), 0xd9974a, 0, 0.018], [rod(0.051, 0.051, 0.014), 0x5f3522, 0, 0.033],
    ...around(9, (i, a) => [ball(0.014, 8, 6).scale(1, 0.45, 1), 0x74b843, Math.cos(a) * 0.045, 0.044, Math.sin(a) * 0.045]),
    [new THREE.BoxGeometry(0.082, 0.005, 0.082).rotateY(0.6), 0xffc53d, 0, 0.049],
    [new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.78, 1), 0xe0a050, 0, 0.051],
    ...around(8, (i, a) => [ball(0.003, 6, 4), 0xfff1cf, Math.cos(a) * 0.024, 0.085 - (i % 2) * 0.004, Math.sin(a) * 0.024]),
    ...around(6, (i) => [new THREE.BoxGeometry(0.008, 0.008, 0.045).rotateY(i * 0.8), 0xffd257, 0.058 + (i % 2) * 0.006, 0.018 + i * 0.004, -0.024 + i * 0.01]),
  ])],

  pasta: () => [solid([
    [plate(0.085), CHINA],
    ...around(7, (i, a) => [ring(0.03 + (i % 3) * 0.005, 0.0065).rotateX(0.3).rotateY(a), 0xf3cf6d, Math.cos(a) * 0.016, 0.018 + (i % 4) * 0.004, Math.sin(a) * 0.016]),
    [ball(0.036).scale(1, 0.42, 1), 0xc93a2b, 0, 0.034],
    ...around(3, (i, a) => [ball(0.0155), 0x6b3a26, Math.cos(a) * 0.019, 0.05, Math.sin(a) * 0.019]),
    [ball(0.011, 8, 6).scale(1.5, 0.3, 1), 0x4f9c46, 0, 0.064],
  ])],

  soup: () => [solid([
    [turned([[0, 0.002], [0.034, 0.002], [0.05, 0.014], [0.07, 0.055], [0.066, 0.056], [0.05, 0.024], [0, 0.02]]), 0x2f8fa8],
    [rod(0.062, 0.062, 0.002), 0xf08a3c, 0, 0.046], [ring(0.03, 0.002), 0xfff2d8, 0, 0.048],
    [ball(0.008, 8, 6).scale(1.5, 0.4, 1), 0x4f9c46, 0.008, 0.049, 0.006],
    [rod(0.003, 0.003, 0.1, 8).rotateZ(-1), 0xd7dde0, 0.056, 0.066],
  ])],

  sundae: () => [solid([
    [rod(0.036, 0.036, 0.004), 0xd7eaf0, 0, 0.002], [rod(0.006, 0.01, 0.025), 0xd7eaf0, 0, 0.015], [rod(0.024, 0.01, 0.045), 0xf7c6d0, 0, 0.056],
    [ball(0.026), 0xf7a8b8, -0.01, 0.094, 0.006], [ball(0.026), 0x7a4a30, 0.014, 0.096, -0.002], [ball(0.025), 0xfff3d6, 0, 0.12, 0],
    [ball(0.009), 0xd6263b, 0, 0.148, 0], [rod(0.004, 0.004, 0.07, 8).rotateZ(-0.35), 0xd9974a, 0.026, 0.135, 0.004],
  ]), turned([[0.008, 0.026], [0.022, 0.04], [0.036, 0.095]]), clear],

  wine: () => [
    solid([[new THREE.SphereGeometry(0.0285, 24, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), 0x8f1430, 0, 0.112], [rod(0.0283, 0.0283, 0.0015), 0xb3284a, 0, 0.1165]]),
    turned([[0.034, 0.001], [0.032, 0.004], [0.005, 0.009], [0.0035, 0.03], [0.004, 0.075], [0.018, 0.085], [0.031, 0.106], [0.0325, 0.128], [0.025, 0.17]]), clear,
  ],

  bottle: () => [
    solid([[rod(0.0378, 0.0378, 0.062), 0xfaf0d7, 0, 0.083], [rod(0.0381, 0.0381, 0.012), 0xd8a94a, 0, 0.104], [rod(0.0381, 0.0381, 0.008), 0xe2574c, 0, 0.064], [rod(0.0145, 0.0155, 0.05), 0xd8a94a, 0, 0.226]]),
    turned([[0, 0.001], [0.036, 0.001], [0.037, 0.006], [0.037, 0.14], [0.032, 0.162], [0.0145, 0.185], [0.0135, 0.245], [0, 0.246]]), green,
  ],

  cake: () => [solid([
    [plate(0.1), 0xd8a94a], [rod(0.084, 0.084, 0.058), 0xfff4e4, 0, 0.04], [rod(0.0845, 0.0845, 0.012), 0xf291ab, 0, 0.034],
    [rod(0.055, 0.055, 0.046), 0xf7a8b8, 0, 0.09], [rod(0.0555, 0.0555, 0.008), 0xffffff, 0, 0.084],
    ...around(14, (i, a) => [ball(0.0095, 10, 8), i % 2 ? 0xf291ab : 0xffffff, Math.cos(a) * 0.074, 0.073, Math.sin(a) * 0.074]),
    ...around(9, (i, a) => [ball(0.008, 10, 8), 0xd6263b, Math.cos(a) * 0.046, 0.117, Math.sin(a) * 0.046]),
    ...around(5, (i, a) => [rod(0.0035, 0.0035, 0.034, 8), [0x2f8fb3, 0xffc53d, 0x3f9c74][i % 3], Math.cos(a) * 0.024, 0.13, Math.sin(a) * 0.024]),
  ]), solid(around(5, (i, a) => [ball(0.005, 8, 6).scale(1, 1.9, 1), 0xffd24a, Math.cos(a) * 0.024, 0.156, Math.sin(a) * 0.024])), flame],

  orange: () => [solid([
    [ball(0.038, 24, 18), 0xff8a1e, 0, 0.038], [rod(0.004, 0.006, 0.005, 8), 0x5f7a34, 0, 0.076],
    [ball(0.013, 8, 6).scale(1.6, 0.25, 0.8), 0x4f9c46, 0.014, 0.077], [ball(0.007, 8, 6).scale(1, 0.4, 1), 0xffc583, -0.018, 0.0685, 0.012],
  ])],
};

// What flies around when it breaks: the color of the pieces and of the puddle.
export const SPILLS = {
  juice: [0xcfeaf5, 0xff9d2e], coffee: [CHINA, 0x5a3420], burger: [CHINA, 0x74b843], pasta: [CHINA, 0xc93a2b], soup: [0x2f8fa8, 0xf08a3c],
  sundae: [0xcfeaf5, 0xf7a8b8], wine: [0xcfeaf5, 0x8f1430], bottle: [0x2c7a4b, 0x8f1430], cake: [0xfff4e4, 0xf291ab], orange: [0xff8a1e, 0xffb02e],
};

const made = new Map(); // kept, as every round uses them again

export function makeThing(kind) {
  if (!made.has(kind)) made.set(kind, SHAPES[kind]());
  const [main, extra, look] = made.get(kind);
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(main, kind === 'burger' || kind === 'pasta' ? paint : shiny);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.kept = true;
  group.add(mesh);
  if (extra) {
    const part = new THREE.Mesh(extra, look);
    part.castShadow = look !== flame;
    part.userData.kept = true;
    group.add(part);
  }
  return group;
}
