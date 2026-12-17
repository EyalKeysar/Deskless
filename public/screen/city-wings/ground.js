// The picture that lies on the ground: grass, streets, squares and paths, and a
// second one with the glow of the street lamps at night.
import * as THREE from 'three';
import { AIRFIELD, BLOCK, LAKE, STREET, WATER, clamp, fromRiver, ground, placeAt, riverHalf, riverX, shore } from './city.js';
import { matte } from './world.js';

export const SIZE = 2600;
const ROUGH = 520;
const { PI, abs, max } = Math;

const canvas = (size) => {
  const el = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const pen = el.getContext('2d');
  pen.scale(size / SIZE, size / SIZE);
  pen.translate(SIZE / 2, SIZE / 2); // now it draws in meters, with the middle of the city at 0
  return [el, pen];
};
const mix = (a, b, t) => a.map((n, i) => n + (b[i] - n) * t);
const smooth = (a, b, n) => { const t = clamp((n - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Colors for land, beach and what is under water, and how close the land is.
function base() {
  const el = Object.assign(document.createElement('canvas'), { width: ROUGH, height: ROUGH });
  const pen = el.getContext('2d');
  const image = pen.createImageData(ROUGH, ROUGH);
  const near = new Uint8Array(ROUGH * ROUGH);
  for (let j = 0; j < ROUGH; j++) {
    for (let i = 0; i < ROUGH; i++) {
      const x = (i + 0.5) / ROUGH * SIZE - SIZE / 2, z = (j + 0.5) / ROUGH * SIZE - SIZE / 2;
      const s = shore(x, z), high = ground(x, z);
      const patch = Math.sin(x * 0.013 + Math.sin(z * 0.017) * 2) * Math.sin(z * 0.015 + Math.sin(x * 0.011) * 2) * 0.5 + 0.5;
      let color = mix([138, 192, 104], [118, 176, 94], patch);
      color = mix(color, [98, 150, 88], smooth(25, 70, high));
      color = mix(color, [172, 176, 130], smooth(80, 125, high) * 0.8);
      const sea = max(abs(x), abs(z)) > 800 && fromRiver(x, z) > 40;
      color = mix([238, 219, 168], color, smooth(sea ? 12 : 2, sea ? 42 : 12, s));
      color = mix([64, 160, 170], color, smooth(WATER - 2.5, WATER + 1, high));
      const k = (j * ROUGH + i) * 4;
      image.data.set([...color, 255], k);
      near[k / 4] = clamp(1 + s / 120, 0, 1) * 255;
    }
  }
  pen.putImageData(image, 0, 0);
  const texture = new THREE.DataTexture(near, ROUGH, ROUGH, THREE.RedFormat);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { el, texture };
}

export function paintGround(city, detail) {
  const [el, pen] = canvas(detail);
  const rough = base();
  pen.imageSmoothingEnabled = true;
  pen.drawImage(rough.el, -SIZE / 2, -SIZE / 2, SIZE, SIZE);

  const rect = (color, x0, z0, x1, z1) => { pen.fillStyle = color; pen.fillRect(x0, z0, x1 - x0, z1 - z0); };
  const line = (color, width, points, dash = []) => {
    Object.assign(pen, { strokeStyle: color, lineWidth: width, lineJoin: 'round' });
    pen.setLineDash(dash);
    pen.beginPath();
    for (const [x, z] of points) pen.lineTo(x, z);
    pen.stroke();
    pen.setLineDash([]);
  };
  const oval = (color, x, z, w, d, stroke) => {
    pen.beginPath();
    pen.ellipse(x, z, w, d, 0, 0, PI * 2);
    if (stroke) { Object.assign(pen, { strokeStyle: color, lineWidth: stroke }); pen.stroke(); } else { pen.fillStyle = color; pen.fill(); }
  };

  // Fields between the city and the hills.
  for (const [x, z, w, d, turn, color] of [[-960, 330, 110, 70, 0.2, '#d9c56c'], [-1010, 420, 90, 60, 0.25, '#a9c25f'], [-880, 410, 60, 80, 0.2, '#c9a95c'], [-900, -300, 120, 80, -0.15, '#b7cb66'], [-1000, -250, 70, 90, -0.12, '#dfcf7c'], [-850, 900, 100, 60, 0.5, '#d9c56c'], [880, 620, 70, 90, 0.1, '#cdbb62'], [930, -440, 100, 80, -0.2, '#b7cb66'], [860, -530, 80, 60, -0.2, '#dcc873']]) {
    pen.save();
    pen.translate(x, z);
    pen.rotate(turn);
    rect(color, -w / 2, -d / 2, w / 2, d / 2);
    for (let s = -w / 2 + 3; s < w / 2; s += 6) line('#00000012', 2, [[s, -d / 2], [s, d / 2]]);
    pen.restore();
  }

  // The promenade along the river.
  for (const side of [-1, 1]) {
    const points = [];
    for (let z = -1050; z <= 1050; z += 10) if (shore(riverX(z) + side * (riverHalf(z) + 14), z) > 5) points.push([riverX(z) + side * (riverHalf(z) + 14), z]);
    line('#dccfb2', 9, points);
  }

  // What the blocks stand on.
  const half = (BLOCK - STREET) / 2 + 2;
  for (let i = -5; i <= 4; i++) for (let j = -5; j <= 4; j++) {
    const x = (i + 0.5) * BLOCK, z = (j + 0.5) * BLOCK;
    if (i === -1 || i === 0) continue;
    const place = placeAt(x, z);
    if (place === 'Lake Park' || place === 'The stadium' || place === 'The fairground') continue;
    const color = { Downtown: '#d5d8d5', 'Old Town': '#dfcfb0', 'Garden Row': '#8fc46e' }[place] ?? '#d0d0c8';
    rect(color, x - half, z - half, x + half, z + half);
    if (place === 'Old Town') rect('#92c071', x - 36, z - 36, x + 36, z + 36);
    if (place === 'Garden Row') { rect('#d8cdb4', x - half, z - 4, x + half, z + 4); }
    if (color === '#d0d0c8') { rect('#93bf76', x - 8, z - half, x + 8, z + half); rect('#d8cdb4', x - 2.5, z - half, x + 2.5, z + half); }
  }

  // The gardens downtown, with long pools.
  rect('#8cc46c', 314, -286, 436, 136);
  rect('#e6dbc1', 352, -286, 398, 136);
  for (const z of [-225, 75]) { rect('#f4efe2', 362, z - 42, 388, z + 42); rect('#5fbccb', 365, z - 39, 385, z + 39); oval('#f4efe2', 375, z, 14, 14); oval('#5fbccb', 375, z, 11, 11); }
  rect('#e6dbc1', 314, -105, 436, -45);
  for (let x = 318; x < 436; x += 12) line('#cfc09d', 0.8, [[x, -105], [x, -45]]);

  // The market square.
  rect('#e9d8b6', -436, 14, -314, 136);
  for (let r = 12; r < 60; r += 9) oval('#cdb588', -375, 75, r, r, 1.4);

  // Streets.
  const grey = '#727d84';
  for (const { along, at, from, to } of city.roads) {
    const w = STREET / 2;
    const area = (a, b, inner, outer) => (along === 'x' ? [from + a, at + inner, to - b, at + outer] : [at + inner, from + a, at + outer, to - b]);
    rect('#dfe1dc', ...area(-w, -w, -w, w));
  }
  for (const { along, at, from, to } of city.roads) rect(grey, ...(along === 'x' ? [from - 10, at - 10, to + 10, at + 10] : [at - 10, from - 10, at + 10, to + 10]));
  const isRoad = (along, at, s) => city.roads.some((r) => r.along === along && r.at === at && s > r.from && s < r.to);
  for (const { along, at, from, to } of city.roads) {
    for (let s = from; s < to; s += BLOCK) {
      const flip = (points) => (along === 'x' ? points : points.map(([x, z]) => [z, x]));
      line('#f3f1e4', 0.9, flip([[s + 24, at], [s + BLOCK - 24, at]]), [6, 7]);
      for (const end of [s + 14, s + BLOCK - 14]) { // crosswalks
        if (!isRoad(along === 'x' ? 'z' : 'x', end < s + 20 ? s : s + BLOCK, at + 5)) continue;
        for (let k = -8.5; k <= 8.5; k += 2.8) line('#f3f1e4', 1.5, flip([[end - 2, at + k], [end + 2, at + k]]));
      }
    }
  }

  // The park.
  const path = '#e4d5ae';
  oval(path, LAKE.x, LAKE.z, 150, 103, 7);
  line(path, 7, [[-745, -745], [-640, -640]]);
  line(path, 7, [[-430, -480], [-310, -330], [-310, -310]]);
  line(path, 6, [[-745, -330], [-600, -370], [-470, -460]]);
  line(path, 6, [[-310, -720], [-430, -640]]);
  rect('#d88a5f', -720, -470, -672, -440); rect('#d88a5f', -720, -430, -672, -400);
  for (const z of [-470, -430]) { pen.strokeStyle = '#fff'; pen.lineWidth = 1; pen.strokeRect(-715, z + 4, 38, 22); line('#fff', 1, [[-696, z + 4], [-696, z + 26]]); }
  rect('#e4d5ae', -455, -440, -345, -330);

  // The stadium, its pitch and the parking.
  rect('#c3c8c6', 464, -736, 736, -464);
  for (let x = 470; x < 730; x += 6) for (const z of [-728, -478]) line('#f3f1e4', 0.5, [[x, z], [x, z + 12]]);
  oval('#d8705c', 600, -600, 88, 69);
  oval('#6fb85a', 600, -600, 74, 56);
  for (let i = -5; i < 5; i += 2) rect('#7fc667', 600 + i * 11, -636, 611 + i * 11, -564);
  Object.assign(pen, { strokeStyle: '#fff', lineWidth: 1.2 });
  pen.strokeRect(545, -636, 110, 72);
  line('#fff', 1.2, [[600, -636], [600, -564]]);
  oval('#fff', 600, -600, 13, 13, 1.2);
  pen.strokeRect(545, -616, 16, 32); pen.strokeRect(639, -616, 16, 32);

  // The fairground.
  rect('#ecd3a0', 464, 314, 736, 586);
  oval('#e7b98a', 600, 372, 62, 40);
  for (let i = 0; i < 16; i++) { pen.fillStyle = i % 2 ? '#f2e2bd' : '#e59a6f'; pen.beginPath(); pen.moveTo(600, 372); pen.ellipse(600, 372, 56, 35, 0, (i / 16) * PI * 2, ((i + 1) / 16) * PI * 2); pen.fill(); }
  oval('#8cc46c', 600, 520, 92, 40);

  // The harbor.
  rect('#c4c6c0', 130, 768, 900, 878);
  for (let x = 180; x <= 600; x += 34) line('#e8c24a', 1, [[x, 786], [x, 836]]);
  line('#e8c24a', 1.6, [[140, 850], [890, 850]]);
  rect('#8b9499', 140, 769, 895, 780);

  // The airfield.
  const { x, half: long } = AIRFIELD;
  rect('#9aa29f', x - 90, -90, x - 35, 140);
  rect('#7b858b', x - 14, -long, x + 14, long);
  rect('#9aa29f', x - 40, -8, x - 12, 8);
  line('#fff', 1.5, [[x, -long + 34], [x, long - 34]], [12, 10]);
  for (const z of [-long + 10, long - 24]) for (let k = -10; k <= 10; k += 4) line('#fff', 1.8, [[x + k, z], [x + k, z + 14]]);

  return { el, near: rough.texture };
}

// Where light falls at night.
function paintGlow(city) {
  const [el, pen] = canvas(1024);
  pen.fillStyle = '#000';
  pen.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
  pen.globalCompositeOperation = 'lighter';
  const spot = (x, z, r, color) => {
    const light = pen.createRadialGradient(x, z, 0, x, z, r);
    light.addColorStop(0, color);
    light.addColorStop(1, '#000');
    pen.fillStyle = light;
    pen.fillRect(x - r, z - r, r * 2, r * 2);
  };
  for (const [x, , z] of city.lamps) spot(x, z, 21, '#7a4d20');
  for (let i = 0; i < 24; i++) spot(490 + (i * 53) % 220, 335 + (i * 71) % 235, 46, ['#70402c', '#5a3468', '#2c5a68', '#6e5a22'][i % 4]);
  spot(600, -600, 120, '#b9c8c0');
  spot(375, -75, 90, '#6e5228');
  spot(-375, 75, 80, '#7d5526');
  for (let x = 170; x < 880; x += 60) spot(x, 840, 55, '#5c4a2c');
  for (let z = -AIRFIELD.half; z <= AIRFIELD.half; z += 23) for (const k of [-17, 17]) spot(AIRFIELD.x + k, z, 9, k > 0 ? '#a0a8c0' : '#c0a070');
  return el;
}

export function makeGround(city, picture, anisotropy) {
  const steps = 176;
  const geometry = new THREE.PlaneGeometry(SIZE, SIZE, steps, steps).rotateX(-PI / 2);
  const at = geometry.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, ground(at.getX(i), at.getZ(i)));
  geometry.computeVertexNormals();
  const map = new THREE.CanvasTexture(picture);
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, anisotropy });
  const emissiveMap = new THREE.CanvasTexture(paintGlow(city));
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(geometry, matte({ map, emissiveMap, emissive: 0xffffff }, {
    // Fine grain close by, and the glow only at night.
    top: 'float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }',
    color: 'diffuseColor.rgb *= 1.0 + (grain(vAt.xz * 0.9) * 0.6 + grain(vAt.xz * 0.23) * 0.4 - 0.5) * 0.2 * exp(-length(vRay) / 260.0);',
    glow: 'totalEmissiveRadiance *= smoothstep(0.45, 1.0, uNight) * 1.3;',
  }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}
