// Everything there is to see on the lakes of Skipping Stones: sky, water, land,
// ducks, the hand. skipping-view.js puts it together and moves it.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MOODS = {
  mirror: {
    top: 0x5d93bd, middle: 0xb9cfd6, horizon: 0xffd2a6, glow: 0xffb877, sun: [-0.34, 0.13, -1], sunColor: 0xffe9c4, sunSize: 0.99965, night: 0, clouds: 0.55,
    hills: [0x9fb0c4, 0x7f9ab0, 0x5d8292, 0x416a70], mist: 0xf6d8bd, deep: 0x1c5163, fog: [0xe9d3c2, 40, 170],
    sky: 0xffeedd, ground: 0x6b8a72, ambient: 2.1, light: 0xffd2a0, power: 2.3, grass: [0x6f9156, 0x4d7a4e], sand: 0xc9b491, trees: [0x2f6250, 0x40755a, 0x56855a],
  },
  ducks: {
    top: 0x2f86cf, middle: 0x84c3e8, horizon: 0xdff3f4, glow: 0xffffff, sun: [0.42, 0.46, -1], sunColor: 0xffffff, sunSize: 0.9997, night: 0, clouds: 0.9,
    hills: [0x9cc5d4, 0x7cb4b4, 0x5c9e8b, 0x438a66], mist: 0xd9eff0, deep: 0x0e5f72, fog: [0xcfe8ea, 50, 200],
    sky: 0xffffff, ground: 0x7fa877, ambient: 2.3, light: 0xfff4dc, power: 2.6, grass: [0x86bb54, 0x5a9c4c], sand: 0xe0cb9b, trees: [0x2f7a4a, 0x4b9650, 0x74ad4e],
  },
  lanterns: {
    top: 0x0b1433, middle: 0x2a2f63, horizon: 0xd9785f, glow: 0xff9a6b, sun: [0.3, 0.3, -1], sunColor: 0xfdf3d6, sunSize: 0.9993, night: 1, clouds: 0.35,
    hills: [0x4a3f68, 0x33355c, 0x232a4c, 0x182140], mist: 0x7c5670, deep: 0x0a1a33, fog: [0x3a3557, 35, 150],
    sky: 0x8f96d8, ground: 0x2b3350, ambient: 1.5, light: 0xbfcaff, power: 0.9, grass: [0x2c4a47, 0x1f3a40], sand: 0x6a6272, trees: [0x14303a, 0x1c3d43, 0x284b49],
  },
};

export const RINGS = 20; // rings on the water at once

export const color = (hex) => new THREE.Color(hex);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mat = (hex, extra) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, ...extra });

// The same "random" numbers every time, so a lake always looks the same.
export function dice(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.0) * 0.3 + noise(p * 4.3 + 7.0) * 0.2; }`;

// --- Sky and water ----------------------------------------------------------

export function makeSky() {
  const uniforms = Object.fromEntries(['top', 'middle', 'horizon', 'glow', 'sunColor'].map((name) => [name, { value: color(0) }]));
  Object.assign(uniforms, { sun: { value: new THREE.Vector3() }, sunSize: { value: 1 }, night: { value: 0 }, cloudy: { value: 0 }, time: { value: 0 } });
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 top, middle, horizon, glow, sunColor, sun;
      uniform float sunSize, night, cloudy, time;
      varying vec3 way;
      ${NOISE}
      void main() {
        vec3 w = normalize(way);
        float h = max(w.y, 0.0);
        vec3 c = mix(horizon, middle, smoothstep(0.0, 0.2, h));
        c = mix(c, top, smoothstep(0.12, 0.65, h));
        float near = max(dot(w, sun), 0.0);
        c = mix(c, glow, pow(near, 14.0) * 0.55 * (1.0 - smoothstep(0.0, 0.7, h)) * (1.0 - night * 0.7));
        float cover = clouds(vec2(w.x, w.z) / (h + 0.16) * 1.1 + time * 0.006);
        vec3 lit = mix(mix(horizon, vec3(1.0), 0.45), glow, pow(near, 6.0) * 0.5);
        c = mix(c, mix(lit, middle, night * 0.75), smoothstep(0.5, 0.82, cover) * cloudy * smoothstep(0.02, 0.2, h));
        c += sunColor * (smoothstep(sunSize, sunSize + 0.0002, dot(w, sun)) + pow(near, 900.0) * 0.45 + pow(near, 60.0) * 0.1);
        vec2 cell = vec2(atan(w.x, -w.z), w.y) * 70.0;
        float star = step(0.975, hash(floor(cell))) * smoothstep(0.22, 0.0, length(fract(cell) - 0.5));
        c += star * night * smoothstep(0.1, 0.45, h) * (0.6 + 0.4 * sin(time * 1.5 + hash(floor(cell)) * 60.0));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 24), material);
  sky.renderOrder = -10;
  return sky;
}

// A mirror that small waves and the stone's rings bend.
export function makeWater() {
  const water = new Reflector(new THREE.PlaneGeometry(260, 260), {
    textureWidth: 1024, textureHeight: 512, clipBias: 0.001,
    shader: {
      name: 'Lake',
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        deep: { value: color(0) }, fogColor: { value: color(0) }, fogRange: { value: new THREE.Vector2() },
        sun: { value: new THREE.Vector3() }, sunColor: { value: color(0) }, eye: { value: new THREE.Vector3() },
        time: { value: 0 }, rings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4()) },
      },
      vertexShader: /* glsl */`
        uniform mat4 textureMatrix;
        varying vec4 spot;
        varying vec3 at;
        void main() {
          spot = textureMatrix * vec4(position, 1.0);
          at = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform vec3 deep, fogColor, sun, sunColor, eye;
        uniform vec2 fogRange;
        uniform float time;
        uniform vec4 rings[${RINGS}]; // x, z, age in seconds, strength
        varying vec4 spot;
        varying vec3 at;
        ${NOISE}
        void main() {
          vec3 view = eye - at;
          float away = length(view);
          view /= away;
          // Small waves, flatter in the distance where they would only flicker.
          vec2 p = at.xz;
          float calm = 1.0 / (1.0 + away * 0.06);
          vec2 slope = vec2(noise(p * 0.7 + time * 0.22) - 0.5, noise(p * 0.7 + 40.0 - time * 0.18) - 0.5) * 0.09
                     + vec2(noise(p * 2.6 - time * 0.5) - 0.5, noise(p * 2.6 + 17.0 + time * 0.45) - 0.5) * 0.06 * calm;
          float crest = 0.0;
          for (int i = 0; i < ${RINGS}; i++) {
            vec4 r = rings[i];
            if (r.w <= 0.0) continue;
            vec2 d = p - r.xy;
            float far = length(d);
            float edge = r.z * 1.25 + 0.15;
            float band = (far - edge) / (0.16 + r.z * 0.16);
            float inside = exp(-band * band) + 0.5 * exp(-(band + 2.4) * (band + 2.4)) + 0.25 * exp(-(band + 4.6) * (band + 4.6));
            float fade = r.w * exp(-r.z * 0.95);
            slope += d / max(far, 0.05) * inside * -band * fade * 0.5;
            crest += inside * fade;
          }
          vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
          vec2 uv = spot.xy / spot.w + n.xz * vec2(0.35, 0.5) * (0.25 + 0.75 * calm);
          vec3 mirror = texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb;
          float graze = pow(1.0 - clamp(dot(view, n), 0.0, 1.0), 3.0);
          vec3 c = mix(deep, mirror, 0.22 + 0.74 * graze);
          float shine = max(dot(reflect(-view, n), sun), 0.0);
          c += sunColor * (pow(shine, 900.0) * 1.6 + pow(shine, 90.0) * 0.16);
          c += mix(vec3(1.0), sunColor, 0.4) * crest * 0.2;
          c = mix(c, fogColor, smoothstep(fogRange.x, fogRange.y, away) * 0.55);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.z = -60;
  return water;
}

// --- Land -------------------------------------------------------------------

const wave = (a, seed) => Math.sin(a * 3.1 + seed) * 0.5 + Math.sin(a * 7.3 + seed * 2.3) * 0.28 + Math.sin(a * 17.9 + seed * 5.1) * 0.12 + Math.sin(a * 41 + seed) * 0.05;

// Layers of hills around the lake, paler the further away.
function makeHills(mood) {
  const group = new THREE.Group();
  mood.hills.forEach((hex, i) => {
    const far = 250 - i * 38;
    const tall = [46, 33, 22, 13][i];
    const steps = 160;
    const positions = [];
    const colors = [];
    const index = [];
    const low = color(mood.mist);
    const high = color(hex);
    for (let s = 0; s <= steps; s++) {
      const a = lerp(-2, 2, s / steps);
      const up = tall * (0.62 + 0.5 * wave(a * 1.4, i * 4.7 + 1.3));
      for (const [y, c] of [[-1, low], [up * 0.45, low.clone().lerp(high, 0.75)], [up, high]]) {
        positions.push(Math.sin(a) * far, y, -Math.cos(a) * far - 20);
        colors.push(c.r, c.g, c.b);
      }
      if (s < steps) for (const k of [0, 1]) { const v = s * 3 + k; index.push(v, v + 3, v + 1, v + 1, v + 3, v + 4); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    const hills = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    hills.renderOrder = -9 + i;
    group.add(hills);
  });
  return group;
}

// How far a place is onto the land. Below 0 is in the lake.
function inland(lake, x, z) {
  const rough = Math.sin(x * 0.35 + z * 0.2) * 0.35 + Math.sin(x * 0.9 - z * 0.6) * 0.15;
  const side = Math.abs(x) - lake.half - Math.sin(z * 0.13 + (x > 0 ? 2 : 0)) * 1.3;
  return Math.max(side, z - lake.shore) + rough + Math.max(0, Math.min(side, z - lake.shore) + 5) * 0.4;
}
const heightAt = (far) => (far < 0 ? Math.max(-1.5, far * 0.35) : 0.04 + Math.min(far, 4) * 0.13 + Math.max(0, far - 4) * 0.1);

function makeLand(lake, mood) {
  const geometry = new THREE.PlaneGeometry(190, 150, 150, 120).rotateX(-Math.PI / 2).translate(0, 0, -62);
  const at = geometry.attributes.position;
  const colors = [];
  const [grass, dark] = mood.grass.map(color);
  const sand = color(mood.sand);
  const c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const far = inland(lake, at.getX(i), -at.getZ(i));
    const bumps = far > 2 ? Math.sin(at.getX(i) * 0.5) * Math.cos(at.getZ(i) * 0.4) * 0.35 : 0;
    at.setY(i, heightAt(far) + bumps);
    c.copy(sand).lerp(grass, clamp((far - 0.9) / 1.6, 0, 1)).lerp(dark, clamp((far - 3) / 14, 0, 1));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, mat(0xffffff, { vertexColors: true, roughness: 1 }));
}

// One color for a whole shape, so that shapes can be merged and drawn at once.
function painted(geometry, hex) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const c = color(hex);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  g.deleteAttribute('uv');
  return g;
}

function pine() {
  const parts = [painted(new THREE.CylinderGeometry(0.09, 0.14, 0.7, 6).translate(0, 0.35, 0), 0x6b4a35)];
  for (const [r, h, y, shade] of [[0.95, 1.5, 1.2, 0xc4c4c4], [0.74, 1.35, 2, 0xe0e0e0], [0.48, 1.2, 2.8, 0xffffff]]) parts.push(painted(new THREE.ConeGeometry(r, h, 8).translate(0, y, 0), shade));
  return mergeGeometries(parts);
}

function leafy() {
  const parts = [painted(new THREE.CylinderGeometry(0.1, 0.16, 1.2, 6).translate(0, 0.6, 0), 0x7a5a42)];
  for (const [x, y, z, r, shade] of [[0, 2, 0, 0.95, 0xffffff], [0.6, 1.6, 0.2, 0.65, 0xd8d8d8], [-0.6, 1.65, 0.1, 0.7, 0xe8e8e8]]) parts.push(painted(new THREE.IcosahedronGeometry(r, 2).translate(x, y, z), shade));
  return mergeGeometries(parts);
}

// Draws one shape in many places. `place` poses each one and returns its color.
function many(geometry, material, count, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const pose = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    mesh.setColorAt(i, place(pose, i));
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }
  mesh.frustumCulled = false;
  return mesh;
}

function makeTrees(lake, mood) {
  const random = dice(lake.id.length * 991 + 7);
  const spots = [[], []];
  for (let tries = 0; tries < 4000 && spots[0].length + spots[1].length < 330; tries++) {
    const x = lerp(-85, 85, random());
    const z = lerp(4, 118, random());
    const far = inland(lake, x, z);
    if (far < 3.4 || far > 34 || (Math.abs(x - 9) < 6 && z < lake.shore + 11)) continue; // leaves room for the cabin
    spots[random() < (lake.id === 'ducks' ? 0.55 : 0.18) ? 1 : 0].push({ x, z, y: heightAt(far) - 0.1, size: lerp(0.8, 1.75, random()), turn: random() * 6 });
  }
  const group = new THREE.Group();
  [pine(), leafy()].forEach((geometry, kind) => {
    group.add(many(geometry, mat(0xffffff, { vertexColors: true, roughness: 1, flatShading: true }), spots[kind].length, (pose, i) => {
      const { x, y, z, size, turn } = spots[kind][i];
      pose.position.set(x, y, -z);
      pose.rotation.y = turn;
      pose.scale.set(size, size * 1.15, size);
      return color(mood.trees[Math.floor(random() * 3)]);
    }));
  });
  return group;
}

// Reeds in the shallow water along both sides.
function makeReeds(lake, mood) {
  const random = dice(77);
  const blade = painted(new THREE.ConeGeometry(0.035, 1.5, 4).translate(0, 0.7, 0), 0xffffff);
  const top = painted(new THREE.CapsuleGeometry(0.055, 0.2, 3, 6).translate(0, 1.4, 0), 0x8a5a3c);
  const places = [];
  for (let clump = 0; clump < 46; clump++) {
    const side = clump % 2 ? -1 : 1;
    const z = clump < 10 ? lerp(3, 12, random()) : lerp(6, lake.shore - 1, random());
    let x = lake.half + 3;
    while (x > 0 && inland(lake, x * side, z) > -0.5) x -= 0.2;
    for (let i = 0; i < 15; i++) places.push([x * side + (random() - 0.5) * 2, z + (random() - 0.5) * 2.2]);
  }
  const group = new THREE.Group();
  for (const [geometry, isTop] of [[blade, false], [mergeGeometries([blade.clone(), top]), true]]) {
    const some = places.filter((_, i) => (i % 3 === 0) === isTop);
    group.add(many(geometry, mat(0xffffff, { vertexColors: true }), some.length, (pose, i) => {
      pose.position.set(some[i][0], -0.15, -some[i][1]);
      pose.rotation.set((random() - 0.5) * 0.35, random() * 3, (random() - 0.5) * 0.35);
      pose.scale.setScalar(lerp(0.6, 1.25, random()));
      return color(mood.grass[0]).lerp(color(0xd8c87a), random() * 0.45);
    }));
  }
  return group;
}

function makeCabin(lake, night) {
  const group = new THREE.Group();
  const shade = night ? 0.45 : 1;
  const tint = (hex) => color(hex).multiplyScalar(shade);
  const box = (w, h, d, hex, x, y, z, extra) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(tint(hex), extra));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  box(5, 2.6, 4, 0xa8483a, 0, 1.5, 0);
  for (const side of [-1, 1]) box(3.5, 0.2, 4.8, 0x3c4a50, side * 1.35, 3.45, 0).rotation.z = -side * 0.62;
  const gable = new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(0, 1.75)]);
  const front = new THREE.Mesh(new THREE.ShapeGeometry(gable), mat(tint(0xa8483a)));
  front.position.set(0, 2.75, 2);
  group.add(front);
  const light = { emissive: 0xffc766, emissiveIntensity: night ? 1.6 : 0.25 };
  for (const x of [-1.55, 1.55]) { box(1.1, 1, 0.1, 0xf3ead8, x, 1.75, 2.01); box(0.86, 0.76, 0.12, 0xffdf9e, x, 1.75, 2.03, light); }
  box(0.95, 1.8, 0.1, 0xf3ead8, 0, 1.1, 2.02);
  box(0.5, 1.3, 0.5, 0x7b7672, 1.4, 4.1, -0.6);
  // A landing stage with a rowing boat.
  for (let i = 0; i < 9; i++) box(1.5, 0.1, 0.55, 0xa88a68, -1, 0.1, 3.2 + i * 0.62);
  for (const x of [-1.65, -0.35]) for (const z of [5, 8]) box(0.14, 1.1, 0.14, 0x7d664c, x, 0.1, z);
  const boat = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(tint(0xf1efe6), { side: THREE.DoubleSide }));
  boat.scale.set(0.62, 0.5, 1.55);
  boat.position.set(1.1, 0.32, 7);
  group.add(boat);
  group.position.set(9, heightAt(3) - 0.2, -(lake.shore + 6));
  return group;
}

export function makeScenery(lake) {
  const mood = MOODS[lake.id];
  const group = new THREE.Group();
  group.add(makeHills(mood), makeLand(lake, mood), makeTrees(lake, mood), makeReeds(lake, mood), makeCabin(lake, !!mood.night));
  return group;
}

// --- Things on the water ----------------------------------------------------

export const glowTexture = (() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const paint = canvas.getContext('2d');
  const glow = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, strength] of [[0, 1], [0.25, 0.55], [0.6, 0.14], [1, 0]]) glow.addColorStop(at, `rgba(255,255,255,${strength})`);
  paint.fillStyle = glow;
  paint.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
})();

// A bell on a striped float.
function makeBell() {
  const group = new THREE.Group();
  const add = (geometry, material, y, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  };
  for (let i = 0; i < 8; i++) add(new THREE.TorusGeometry(0.72, 0.19, 10, 8, Math.PI / 4).rotateX(Math.PI / 2).rotateY(i * Math.PI / 4), mat(i % 2 ? 0xffffff : 0xe2473c, { roughness: 0.5 }), 0.1);
  const frame = mat(0xf4f4ef);
  for (const side of [-1, 1]) {
    const leg = add(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), frame, 0.78);
    leg.position.x = side * 0.36;
    leg.rotation.z = side * 0.28;
  }
  const bell = new THREE.Group();
  bell.position.y = 1.42;
  group.add(bell);
  const shape = [[0.0, 0], [0.12, -0.02], [0.19, -0.14], [0.22, -0.32], [0.33, -0.5], [0.3, -0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  add(new THREE.LatheGeometry(shape, 20), mat(0xe9b23a, { metalness: 0.35, roughness: 0.35, emissive: 0x6b4300, emissiveIntensity: 0.5, side: THREE.DoubleSide }), 0, bell);
  add(new THREE.SphereGeometry(0.07, 10, 8), mat(0x5b4a2a), -0.54, bell);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), frame, 1.75);
  const flag = add(new THREE.BufferGeometry().setFromPoints([[0, 0.2, 0], [0, -0.2, 0], [0.62, 0, 0]].map((p) => new THREE.Vector3(...p))), new THREE.MeshBasicMaterial({ color: 0xe2473c, side: THREE.DoubleSide }), 1.92);
  return { group, bell, flag };
}

function makeLily({ x: atX, z: atZ, r: size }) {
  const random = dice(Math.round(Math.abs(atX * 37 + atZ * 101)) + 3);
  const group = new THREE.Group();
  const pads = [[0, 0, 0.8]];
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + random() * 0.4; pads.push([Math.sin(a) * size * 0.66, Math.cos(a) * size * 0.66, lerp(0.42, 0.68, random())]); }
  pads.forEach(([x, z, r], i) => {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, 0.05, 26, 1, false, 0.25, Math.PI * 2 - 0.5), mat([0x5fae4f, 0x4f9d52, 0x74b95a][i % 3], { side: THREE.DoubleSide }));
    pad.position.set(x, 0.035 + (i % 3) * 0.012, z);
    pad.rotation.y = random() * 6;
    group.add(pad);
    if (i === 0 || i === 2 || i === 5) group.add(makeFlower(x, z));
  });
  return { group };
}

function makeFlower(x, z) {
  const petals = [];
  for (const [count, lean, size, hex] of [[8, 1.05, 0.3, 0xf49ac1], [6, 0.55, 0.26, 0xffd3e4]]) {
    for (let k = 0; k < count; k++) {
      petals.push(painted(new THREE.SphereGeometry(1, 8, 6).scale(0.075, size, 0.035).translate(0, size * 0.75, 0).rotateX(lean).rotateY(k * Math.PI * 2 / count), hex));
    }
  }
  petals.push(painted(new THREE.SphereGeometry(0.08, 8, 6).translate(0, 0.13, 0), 0xffd24a));
  const flower = new THREE.Mesh(mergeGeometries(petals), mat(0xffffff, { vertexColors: true, emissive: 0xf49ac1, emissiveIntensity: 0.2 }));
  flower.position.set(x, 0.07, z);
  flower.scale.setScalar(1.25);
  return flower;
}

function makeDuck(i) {
  const group = new THREE.Group();
  const part = (hex, [sx, sy, sz], [x, y, z], parent = group) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat(hex));
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  // Looks along +x.
  const drake = i % 2 === 0;
  part(drake ? 0xb9b2a6 : 0xa97c50, [0.62, 0.33, 0.4], [0, 0.22, 0]);
  part(drake ? 0x6b4632 : 0x946a42, [0.34, 0.3, 0.34], [0.34, 0.28, 0]);
  part(drake ? 0xf4f1ea : 0xc59a6a, [0.3, 0.1, 0.17], [-0.6, 0.36, 0]).rotation.z = -0.5;
  const head = new THREE.Group();
  head.position.set(0.48, 0.62, 0);
  group.add(head);
  part(drake ? 0x1f7a55 : 0xa97c50, [0.13, 0.26, 0.13], [0, -0.14, 0], head);
  if (drake) part(0xffffff, [0.145, 0.045, 0.145], [0, -0.24, 0], head);
  part(drake ? 0x1f7a55 : 0xb98a5c, [0.23, 0.21, 0.2], [0.04, 0.12, 0], head);
  part(0xf2a52c, [0.19, 0.045, 0.1], [0.3, 0.1, 0], head);
  const jaw = part(0xd98d1f, [0.16, 0.03, 0.085], [0.28, 0.06, 0], head);
  for (const z of [-0.14, 0.14]) {
    part(0xffffff, [0.052, 0.06, 0.035], [0.14, 0.19, z], head);
    part(0x1b1b1f, [0.03, 0.036, 0.03], [0.165, 0.19, z * 1.15], head);
  }
  const wings = [-1, 1].map((side) => {
    const wing = new THREE.Group();
    wing.position.set(0.05, 0.36, side * 0.3);
    part(drake ? 0x9a9185 : 0x8e6440, [0.42, 0.18, 0.07], [-0.08, -0.04, side * 0.06], wing);
    group.add(wing);
    return wing;
  });
  group.scale.setScalar(1.15);
  return { group, head, jaw, wings };
}

function makeLantern() {
  const group = new THREE.Group();
  const paper = mat(0xc9bba6, { emissive: 0xffb04f, emissiveIntensity: 0, side: THREE.DoubleSide, roughness: 1 });
  const wood = mat(0x5a4032);
  const add = (geometry, material, y) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    group.add(mesh);
  };
  add(new THREE.CylinderGeometry(0.52, 0.4, 0.95, 6), paper, 0.66);
  add(new THREE.CylinderGeometry(0.7, 0.62, 0.14, 6), wood, 0.1);
  add(new THREE.ConeGeometry(0.66, 0.3, 6), wood, 1.28);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xffa24a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.position.y = 0.7;
  glow.scale.setScalar(5.5);
  group.add(glow);
  return { group, paper, glow };
}

function bumpy(radius, seed, amount) {
  const geometry = new THREE.IcosahedronGeometry(radius, 1);
  const at = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    const n = v.clone().normalize();
    v.multiplyScalar(1 + amount * (Math.sin(n.x * 3.1 + seed) * Math.cos(n.y * 2.7 - seed) + 0.5 * Math.sin(n.z * 5.3 + seed * 2)));
    at.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function makeRock(i) {
  const group = new THREE.Group();
  for (const [x, z, size] of [[0, 0, 0.95], [0.75, 0.25, 0.5], [-0.6, 0.4, 0.38]]) {
    for (const [part, hex, y] of [[1, 0x8b9298, 0.2], [0.8, 0x7a9a55, 0.42]]) { // moss on top
      const rock = new THREE.Mesh(bumpy(size * part, i * 3 + x, 0.22), mat(hex, { flatShading: true }));
      rock.position.set(x, size * y, z);
      rock.scale.y = 0.85;
      group.add(rock);
    }
  }
  return { group };
}

export function makeThing(thing, i) {
  const make = { bell: makeBell, lily: makeLily, duck: () => makeDuck(i), lantern: makeLantern, rock: () => makeRock(i) };
  return make[thing.type](thing);
}

// --- The hand and the stone -------------------------------------------------

// A flat stone, facing z, with a ring painted in the player's color.
export function makeStone() {
  const geometry = new THREE.SphereGeometry(1, 48, 28);
  const at = geometry.attributes.position;
  const colors = [];
  const random = dice(4242);
  const c = new THREE.Color();
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const r = 1 + 0.05 * Math.sin(x * 3 + 1) + 0.04 * Math.cos(y * 4 + 2) + 0.03 * Math.sin((x + y) * 6);
    at.setXYZ(i, x * r, y * r * 0.9, z * (1 + 0.1 * Math.sin(x * 4 + y * 3)));
    c.set(0x8494a0).multiplyScalar(0.92 + random() * 0.16 + 0.1 * Math.sin(x * 5 + y * 9 + z * 12));
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const stone = new THREE.Group();
  const body = new THREE.Mesh(geometry, mat(0xffffff, { vertexColors: true, roughness: 0.5 }));
  body.scale.z = 0.27;
  stone.add(body);
  const paint = mat(0xffffff, { roughness: 0.6 });
  for (const side of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.055, 8, 40), paint);
    ring.position.z = side * 0.235;
    ring.scale.set(1, 0.9, 0.35);
    stone.add(ring);
  }
  return { stone, paint };
}

// A right hand in the phone's axes: x right, y to its top edge, z out of the screen.
export function makeHand() {
  const hand = new THREE.Group();
  const skin = mat(0xe9b48f, { roughness: 0.7 });
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    hand.add(mesh);
    return mesh;
  };
  const finger = (points, r) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(curve, 18, r, 12), skin, 0, 0, 0);
    add(new THREE.SphereGeometry(r, 14, 10), skin, ...curve.getPoint(1).toArray());
  };
  finger([[-0.1, -0.5, 0.02], [-0.17, -0.3, 0.11], [-0.1, -0.1, 0.135], [-0.03, 0.02, 0.115]], 0.062); // thumb, on top
  finger([[0.12, -0.45, -0.02], [0.3, -0.24, -0.02], [0.36, -0.02, 0], [0.29, 0.17, 0.01]], 0.056);     // along the edge
  finger([[0.1, -0.45, -0.1], [0.25, -0.25, -0.14], [0.2, -0.05, -0.15], [0.07, 0.06, -0.135]], 0.056); // underneath
  finger([[0.02, -0.45, -0.13], [0.1, -0.3, -0.19], [0.05, -0.15, -0.18], [-0.04, -0.08, -0.15]], 0.052);
  add(new THREE.SphereGeometry(1, 24, 18), skin, 0.02, -0.4, -0.06).scale.set(0.2, 0.27, 0.125);
  add(new THREE.SphereGeometry(1, 12, 8), mat(0xf7d3bd, { roughness: 0.4 }), -0.03, 0.035, 0.168).scale.set(0.036, 0.048, 0.02);
  add(new THREE.CylinderGeometry(0.125, 0.125, 0.4, 18), skin, 0.02, -0.6, -0.07);
  const sleeve = mat(0xffffff, { roughness: 0.95 });
  add(new THREE.TorusGeometry(0.17, 0.055, 12, 28).rotateX(Math.PI / 2), sleeve, 0.02, -0.68, -0.07);
  add(new THREE.CylinderGeometry(0.19, 0.27, 1.5, 24), sleeve, 0.02, -1.42, -0.07);
  return { hand, sleeve };
}

// A short text that faces the camera, like a duck's complaint or "+40".
export function makeLabel(text, { bubble = false, ink = '#24414f' } = {}) {
  const canvas = document.createElement('canvas');
  const paint = canvas.getContext('2d');
  const font = '700 54px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  paint.font = font;
  canvas.width = Math.ceil(paint.measureText(text).width) + 72;
  canvas.height = bubble ? 130 : 90;
  Object.assign(paint, { font, textBaseline: 'middle', textAlign: 'center' });
  const middle = canvas.width / 2;
  if (bubble) {
    paint.fillStyle = '#fff';
    paint.beginPath();
    paint.roundRect(4, 4, canvas.width - 8, 88, 40);
    paint.moveTo(middle - 18, 88);
    paint.lineTo(middle - 6, 124);
    paint.lineTo(middle + 18, 88);
    paint.fill();
  } else {
    Object.assign(paint, { strokeStyle: '#0d2b38c0', lineWidth: 11, lineJoin: 'round' });
    paint.strokeText(text, middle, 48);
  }
  paint.fillStyle = ink;
  paint.fillText(text, middle, 48);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  label.userData.shape = canvas.width / canvas.height;
  label.renderOrder = 20;
  return label;
}
