// Draws everything in the city that stands still. city.js says what stands where.
import * as THREE from 'three';
import { BRIDGES, LOOKS, WATER, bridgeY, riverHalf, riverX, shore } from './city.js';
import { air, glue, many, matte } from './world.js';

const { PI, abs, atan2, cos, sin } = Math;
const shadows = (mesh, cast = true, receive = true) => Object.assign(mesh, { castShadow: cast, receiveShadow: receive });
export const uScreen = { value: 800 }; // the height of the picture, for dots with a size in meters

// Walls get their windows from this, so a whole tower is one box. vWall is the
// spot on the wall in meters, and vLook is { look, a random number, how many are lit }.
const WALLS = {
  vertexTop: 'attribute vec3 look; varying vec3 vLook; varying vec3 vWall;',
  vertex: /* glsl */`
    vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    #ifdef ROUND
      vWall = vec3(atan(position.z, position.x) * size.x, position.y * size.y, abs(normal.y));
    #else
      vWall = vec3(abs(normal.x) > 0.5 ? position.z * size.z : position.x * size.x, position.y * size.y, abs(normal.y));
    #endif
    vLook = look;`,
  top: /* glsl */`
    varying vec3 vLook; varying vec3 vWall;
    float pane; float lamp;
    float spot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float strip(float f, float a, float b, float w) { return smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f); }`,
  color: /* glsl */`
    pane = 0.0; lamp = 0.0;
    if (vLook.x > 0.5 && vWall.z < 0.5) {
      bool glass = vLook.x > 1.5;
      vec2 cell = vWall.xy / (glass ? vec2(5.0, 4.6) : vec2(4.4, 4.8)) + vec2(0.5, 0.0);
      vec2 id = floor(cell), f = fract(cell), w = fwidth(cell);
      float far = clamp(max(w.x, w.y) * 1.8 - 0.35, 0.0, 1.0);
      w = clamp(w, 0.001, 0.5);
      pane = glass ? strip(f.x, 0.06, 0.94, w.x) * strip(f.y, 0.2, 0.96, w.y) : strip(f.x, 0.27, 0.73, w.x) * strip(f.y, 0.26, 0.78, w.y);
      pane = mix(pane, glass ? 0.67 : 0.24, far);
      float luck = spot(id + floor(vLook.y * 97.0));
      lamp = pane * mix(step(1.0 - vLook.z, luck), vLook.z, far) * (0.65 + 0.35 * mix(spot(id + 7.0), 0.5, far));
      float tall = clamp(vAt.y / 170.0 + (mix(luck, 0.5, far) - 0.5) * 0.22, 0.0, 1.0);
      vec3 dark = glass ? diffuseColor.rgb * mix(0.5, 0.95, tall) : vec3(0.16, 0.25, 0.31) + 0.05 * mix(luck, 0.5, far);
      if (glass) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.85, 0.86), 0.45);
      diffuseColor.rgb = mix(diffuseColor.rgb, dark, pane);
    }
    // A little darker near the street, so buildings sit on the ground.
    diffuseColor.rgb *= 0.8 + 0.2 * smoothstep(0.0, 14.0, vAt.y);`,
  glow: /* glsl */`
    vec3 warm = mix(vec3(1.0, 0.66, 0.3), vec3(0.95, 0.88, 0.7), step(0.5, vLook.y));
    totalEmissiveRadiance += lamp * smoothstep(0.3, 0.9, uNight) * warm * 0.95;
    if (vWall.z < 0.5) totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.62, 0.3) * exp(-max(vAt.y, 0.0) / 9.0) * smoothstep(0.5, 1.0, uNight) * 0.6;
    if (vLook.x > 1.5) { // glass shows the sky and the sun
      vec3 back = reflect(normalize(vRay), inverseTransformDirection(normal, viewMatrix));
      totalEmissiveRadiance += pane * (skyColor(normalize(vec3(back.x, abs(back.y), back.z))) * 0.2 + uLight * pow(max(dot(back, uSun), 0.0), 90.0) * 0.8 * (1.0 - uNight * 0.6));
    }`,
};

const tinted = (mesh, items, color = (item) => item.color) => { items.forEach((item, i) => mesh.setColorAt(i, new THREE.Color(color(item)))); return mesh; };

function walls(geometry, items, place, round) {
  const g = geometry.clone();
  const look = new Float32Array(items.length * 3);
  items.forEach((b, i) => look.set([b.look, b.seed, b.look === LOOKS.GLASS ? 0.3 : 0.42], i * 3));
  g.setAttribute('look', new THREE.InstancedBufferAttribute(look, 3));
  const material = matte({}, round ? { ...WALLS, vertexTop: `#define ROUND\n${WALLS.vertexTop}` } : WALLS);
  return shadows(tinted(many(g, material, items, place), items));
}

const points = (list, material) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list), 3));
  return Object.assign(new THREE.Points(g, material), { frustumCulled: false });
};

export function makeScenery(city) {
  const all = new THREE.Group();
  const add = (mesh) => { all.add(mesh); return mesh; };
  const plain = (color, extra) => matte({ color, ...extra });
  const mixed = matte({ vertexColors: true });

  // --- Buildings ---
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  add(walls(cube, city.boxes, (o, b) => { o.position.set(b.x, b.y, b.z); o.scale.set(b.w, b.h, b.d); }));
  const drum = new THREE.CylinderGeometry(1, 1, 1, 28).translate(0, 0.5, 0);
  add(walls(drum, city.posts, (o, p) => { o.position.set(p.x, p.y, p.z); o.scale.set(p.r, p.h, p.r); }, true));
  for (const sides of [4, 8, 12, 24]) {
    const list = city.cones.filter((k) => k.sides === sides);
    const g = new THREE.ConeGeometry(1, 1, sides, 1).translate(0, 0.5, 0);
    if (sides === 4) g.rotateY(PI / 4);
    add(shadows(tinted(many(g, plain(0xffffff, { flatShading: sides < 24 }), list, (o, k) => { o.position.set(k.x, k.y, k.z); o.scale.set(k.r, k.h, k.r); }), list)));
  }
  // A roof with two slopes, one meter in every direction.
  const roof = new THREE.BufferGeometry();
  const [a, b, c, d, e, f] = [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, 0], [0.5, 1, 0]];
  roof.setAttribute('position', new THREE.BufferAttribute(new Float32Array([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat()), 3));
  roof.computeVertexNormals();
  add(shadows(tinted(many(roof, plain(0xffffff), city.gables, (o, g) => {
    const across = g.along === 'z';
    o.position.set(g.x, g.y, g.z);
    if (across) o.rotation.y = PI / 2;
    o.scale.set(across ? g.d : g.w, g.h, across ? g.w : g.d);
  }), city.gables)));

  // --- Trees ---
  const trunk = [new THREE.CylinderGeometry(0.5, 0.7, 4, 5, 1, true), 0x8a6248, 0, 2, 0];
  const round = glue([trunk, [new THREE.IcosahedronGeometry(3.6, 1), 0xffffff, 0, 6.4, 0], [new THREE.IcosahedronGeometry(2.4, 0), 0xffffff, 1.7, 4.9, 1]]);
  // Round shading, so a crown looks full and not like a cut stone.
  for (let i = 0, p = round.attributes.position, v = new THREE.Vector3(); i < p.count; i++) {
    if (p.getY(i) < 4.1 && Math.hypot(p.getX(i), p.getZ(i)) < 1) continue;
    v.set(p.getX(i) * 1.1, p.getY(i) - 4.6, p.getZ(i) * 1.1).normalize();
    round.attributes.normal.setXYZ(i, v.x, v.y, v.z);
  }
  const pine = glue([trunk, [new THREE.ConeGeometry(3.4, 6, 7), 0xffffff, 0, 5, 0], [new THREE.ConeGeometry(2.4, 5.5, 7), 0xffffff, 0, 8.6, 0]]);
  for (const [kind, geometry, colors] of [['round', round, [0x5fa24c, 0x78b455, 0x4f9350, 0x8fbf5a, 0xd9a441, 0x6aa84f]], ['pine', pine, [0x3f7f55, 0x4b8a57, 0x376f52]]]) {
    // In square patches, so the ones behind the camera are left out.
    const patches = Map.groupBy(city.trees.filter((t) => t.kind === kind), (t) => `${Math.floor(t.x / 500)},${Math.floor(t.z / 500)}`);
    for (const list of patches.values()) {
      const mesh = many(geometry, mixed, list, (o, t) => { o.position.set(t.x, t.y - 0.2, t.z); o.rotation.y = t.shade * 40; o.scale.setScalar(t.size); });
      add(shadows(tinted(mesh, list, (t) => colors[Math.floor(t.shade * colors.length)]))).frustumCulled = true;
    }
  }

  // --- Street lamps ---
  add(points(city.lamps.flat(), glowDots(0xffc98a, 3.4)));
  add(many(new THREE.BoxGeometry(0.35, 8, 0.35).translate(0, -4, 0), plain(0x52616a), city.lamps, (o, [x, y, z]) => o.position.set(x, y, z)));

  // --- The river walls and the quay ---
  for (const side of [-1, 1]) {
    const spots = [], index = [];
    for (let z = -1060, row = 0; z <= 1060; z += 12) {
      const x = riverX(z) + side * riverHalf(z);
      if (shore(x + side * 20, z) < 8) continue;
      spots.push(x, -8, z, x, 0.9, z, x, 0.9, z, x + side * 12, 0.9, z, x + side * 12, 0.9, z, x + side * 12.5, -2, z);
      if (row) for (const k of [0, 2, 4]) {
        const i = (row - 1) * 6 + k, j = row * 6 + k;
        index.push(...(side > 0 ? [i, j, i + 1, i + 1, j, j + 1] : [i, i + 1, j, i + 1, j + 1, j]));
      }
      row++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    add(shadows(new THREE.Mesh(g, plain(0xe2d8c2, { side: THREE.DoubleSide })), false));
  }
  add(shadows(new THREE.Mesh(glue([
    [new THREE.BoxGeometry(762, 9, 14), 0xc9c8c0, 520, -3.6, 875],
    [new THREE.BoxGeometry(762, 1.2, 1.6), 0xe8c24a, 520, 1.2, 881],
  ]), mixed), false));

  makeBridges(add);
  makeStadium(city.bowl, add);

  // --- The clock tower's faces, with the real time ---
  const { clock } = city;
  const hands = [0, 1, 2, 3].map((i) => {
    const face = add(new THREE.Group());
    const angle = (i * PI) / 2;
    face.position.set(clock.x + sin(angle) * 10.7, clock.y, clock.z + cos(angle) * 10.7);
    face.rotation.y = angle;
    const ticks = Array.from({ length: 12 }, (_, k) => [new THREE.BoxGeometry(0.5, 1.5, 0.1), 0x3a4a55, sin((k * PI) / 6) * 5.6, cos((k * PI) / 6) * 5.6, 0.15, 0, 0, (-k * PI) / 6]);
    const dial = [[new THREE.CircleGeometry(7.2, 32), 0xfffaf0, 0, 0, 0.05], [new THREE.RingGeometry(6.9, 7.7, 32), 0x3f8f87, 0, 0, 0.1], ...ticks];
    const hour = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.8, 0.15).translate(0, 1.6, 0.35), plain(0x24414f));
    const minute = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.6, 0.15).translate(0, 2.4, 0.45), plain(0xe2574c));
    face.add(new THREE.Mesh(glue(dial), matte({ vertexColors: true }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * 0.8;' })), hour, minute);
    return [hour, minute];
  });

  // --- The dome on the hill, with its telescope ---
  const { dome } = city;
  add(shadows(new THREE.Mesh(glue([
    [new THREE.SphereGeometry(dome.r, 32, 14, 0.35, PI * 2 - 0.7, 0, PI / 2), 0xe6ecee],
    [new THREE.SphereGeometry(dome.r - 1, 24, 12, 0, PI * 2, 0, PI / 2), 0x35536a],
    [new THREE.CylinderGeometry(2.2, 2.6, 22, 12), 0xfaf3e6, -14, 13, 0, 0, 0, 0.9],
  ]), matte({ vertexColors: true, side: THREE.DoubleSide })))).position.set(dome.x, dome.y, dome.z);

  // --- Hulls of the two big ships ---
  for (const h of city.hulls) {
    const s = new THREE.Shape();
    const w = h.w / 2, l = h.l / 2;
    s.moveTo(-w, -l * 0.96).lineTo(w, -l * 0.96).lineTo(w, l * 0.6);
    s.quadraticCurveTo(w, l * 0.86, 0, l).quadraticCurveTo(-w, l * 0.86, -w, l * 0.6);
    const g = new THREE.ExtrudeGeometry(s, { depth: h.h, bevelEnabled: false, curveSegments: 8 }).rotateX(-PI / 2);
    const hull = matte({ color: h.color }, { color: 'if (vAt.y < -1.2) diffuseColor.rgb = vec3(0.72, 0.16, 0.12);' });
    add(shadows(new THREE.Mesh(g, hull))).position.set(h.x, WATER - 2.5, h.z);
  }

  // --- The roller coaster ---
  const track = new THREE.CatmullRomCurve3(city.coaster.map((p) => new THREE.Vector3(...p)), true);
  const spots = track.getSpacedPoints(160).slice(0, -1);
  for (const side of [-1.1, 1.1]) {
    const rail = new THREE.CatmullRomCurve3(spots.map((p, i) => {
      const t = track.getTangentAt(i / 160);
      return p.clone().add(new THREE.Vector3(-t.z, 0, t.x).normalize().multiplyScalar(side));
    }), true);
    add(shadows(new THREE.Mesh(new THREE.TubeGeometry(rail, 240, 0.4, 5, true), plain(0xe2574c)), true, false));
  }
  const legs = track.getSpacedPoints(56).slice(0, -1);
  add(shadows(many(new THREE.BoxGeometry(0.8, 1, 0.8).translate(0, 0.5, 0), plain(0xfaf3e6), legs, (o, p) => { o.position.set(p.x, 0, p.z); o.scale.y = p.y; })));

  return { all, track, hands };
}

// The road over each bridge, and what holds it up.
function makeBridges(add) {
  const parts = [], cables = [];
  const rainbow = [0xe2574c, 0xef8a4a, 0xf2c640, 0x62b36a, 0x4a93d0, 0x8a6bbd];
  for (const bridge of BRIDGES) {
    const { z, top, kind } = bridge;
    const spots = [], index = [];
    for (let i = 0; i <= 50; i++) {
      const x = -150 + i * 6, y = bridgeY(bridge, x) + 1.15;
      spots.push(x, y, z - 10, x, y, z + 10);
      if (i) { const k = i * 2 - 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const road = new THREE.BufferGeometry();
    road.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots), 3));
    road.setIndex(index);
    road.computeVertexNormals();
    parts.push([road, 0x727d84]);
    for (const side of [-1, 1]) { // the ramp on each side, down to the ground
      const wall = new THREE.Shape();
      wall.moveTo(62, -3);
      for (let x = 62; x <= 150; x += 4) wall.lineTo(x, bridgeY(bridge, x) + 1.05);
      wall.lineTo(150, -3);
      const ramp = new THREE.ExtrudeGeometry(wall, { depth: 25, bevelEnabled: false }).translate(0, 0, -12.5);
      parts.push([ramp, kind === 'stone' ? 0xd9c4a0 : 0xcfd3d0, 0, 0, z, 0, side > 0 ? 0 : PI]);
    }
    for (let x = -144; x < 144; x += 13) parts.push([new THREE.BoxGeometry(6, 0.1, 0.9), 0xf3f1e4, x, bridgeY(bridge, x) + 1.3, z, 0, 0, atan2(bridgeY(bridge, x + 3) - bridgeY(bridge, x - 3), 6)]);

    for (const side of [-1, 1]) {
      if (kind === 'arch') {
        rainbow.forEach((color, i) => parts.push([new THREE.TorusGeometry(1, 0.022, 5, 40, PI).scale(68 - i * 2.7, 40 - i * 2.7, 60), color, 0, top - 6, z + side * 13.5]));
        for (let x = -48; x <= 48; x += 12) cables.push(x, top, z + side * 13.5, x, top - 8 + 24 * Math.sqrt(1 - (x / 52) ** 2), z + side * 13.5);
      }
      if (kind === 'cables' || kind === 'towers') {
        const high = kind === 'cables' ? 86 : 56, low = top * 0.2, at = z + side * 12.5;
        const hang = (x) => (abs(x) < 58 ? top + 5 + (high - top - 5) * (x / 58) ** 2 : low + (high - low) * (1 - (abs(x) - 58) / 80) ** 1.4);
        for (let x = -138; x < 138; x += 6) {
          cables.push(x, hang(x), at, x + 6, hang(x + 6), at);
          if (abs(x) < 134) cables.push(x, hang(x), at, x, bridgeY(bridge, x) + 1, at);
        }
      }
      if (kind === 'stone') for (const x of [-30, 30]) { // round arches under the deck
        const shape = new THREE.Shape();
        shape.moveTo(-26, 0).lineTo(-26, -24).lineTo(-25.5, -24);
        shape.absellipse(0, -24, 25.5, 21, PI, 0, true);
        shape.lineTo(26, -24).lineTo(26, 0);
        parts.push([new THREE.ShapeGeometry(shape, 16), 0xd0b98f, x, top - 2, z + side * 12.3]);
      }
    }
  }
  add(shadows(new THREE.Mesh(glue(parts), matte({ vertexColors: true, side: THREE.DoubleSide }))));
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cables), 3));
  add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0xeef0ee, transparent: true, opacity: 0.75 })));
  add(points(cables.filter((_, i) => i % 12 < 3), glowDots(0xffe2b0, 2.6)));
}

// The bowl, with rows of people in bright shirts and a wave that goes around.
function makeStadium(bowl, add) {
  const inner = 1 - bowl.wall / bowl.w + 0.06;
  const profile = [[1, 0], [1, bowl.high], [0.95, bowl.high + 1], [0.93, bowl.high - 2], [inner, 3], [inner, 0]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(profile, 72).toNonIndexed();
  g.scale(bowl.w, 1, bowl.d);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, matte({ color: 0xf1f1ec, side: THREE.DoubleSide }, {
    top: 'float spot(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
    color: /* glsl */`
      vec2 q = vec2((vAt.x - ${bowl.x.toFixed(1)}) / ${bowl.w.toFixed(1)}, (vAt.z - ${bowl.z.toFixed(1)}) / ${bowl.d.toFixed(1)});
      float around = atan(q.y, q.x);
      if (length(q) < 0.935 && vAt.y > 3.2) {
        vec2 seat = vec2(around * 60.0, vAt.y * 0.8);
        float who = spot(floor(seat));
        vec3 shirt = who < 0.3 ? vec3(0.9, 0.3, 0.25) : who < 0.5 ? vec3(0.95, 0.75, 0.25) : who < 0.75 ? vec3(0.3, 0.55, 0.85) : vec3(0.93);
        float wave = smoothstep(0.75, 1.0, sin(around - uTime * 1.2));
        diffuseColor.rgb = mix(vec3(0.45, 0.55, 0.62), shirt, step(0.18, fract(seat.y)) * step(fract(seat.x), 0.75)) * (0.85 + wave * 0.5);
        if (abs(fract(around * 2.5465) - 0.5) > 0.47) diffuseColor.rgb = vec3(0.85);
      } else if (length(q) > 0.99) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.32, 0.55), step(0.5, fract(around * 5.73)) * step(vAt.y, 26.0));`,
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * smoothstep(0.4, 1.0, uNight) * 0.4;',
  }));
  add(shadows(mesh)).position.set(bowl.x, 0, bowl.z);
}

// Round lights that only show at night. `size` is in meters.
export function glowDots(color, size, ownColors = false) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uNight: air.uNight, uScreen, uColor: { value: new THREE.Color(color) } },
    vertexShader: `uniform float uScreen; uniform vec3 uColor; varying vec3 vColor; ${ownColors ? 'attribute vec3 color;' : ''}
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(${size.toFixed(1)} * uScreen / -p.z, 1.6, 60.0);
        vColor = ${ownColors ? 'color' : 'uColor'};
      }`,
    fragmentShader: `uniform float uNight; varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vColor * max(0.0, exp(-d * d * 5.0) - 0.007) * smoothstep(0.35, 1.0, uNight), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
