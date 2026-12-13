// Draws everything in the city that moves by itself: cars, boats, balloons, birds,
// the airship, the whale, the big wheel, clouds and fireworks.
import * as THREE from 'three';
import { BOATS, WATER, airshipAt, balloonY, boatAt, carAt, flockAt, whaleAt } from './city.js';
import { glowDots, uScreen } from './scenery.js';
import { air, glue, many, matte } from './world.js';

const { PI, cos, exp, hypot, max, sin } = Math;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const glowing = (night) => matte({ vertexColors: true }, { glow: `totalEmissiveRadiance += diffuseColor.rgb * mix(0.15, ${night.toFixed(1)}, uNight);` });

export function makeMoving(city, track) {
  const all = new THREE.Group();
  const add = (mesh) => { all.add(mesh); return mesh; };
  const mixed = matte({ vertexColors: true });

  const movers = [
    ...makeCars(city, add, mixed), ...makeBoats(add), makeFair(city, track, add, mixed), makeClouds(add),
  ];
  const balloons = makeBalloons(city, add, mixed);
  const airship = makeAirship(add, mixed);
  const flock = makeBirds(city, add);
  const { whale, spout } = makeWhale(add);

  const blades = glue([
    ...[0, 1, 2].map((i) => [new THREE.BoxGeometry(2, 27, 0.5).translate(0, 15, 0), 0xf6f8f8, 0, 0, 0, 0, 0, (i * PI * 2) / 3]),
    [new THREE.SphereGeometry(2.4, 10, 8), 0xe2574c],
  ]);
  const mills = add(many(blades, mixed, city.windmills, (o, m, i) => { o.position.set(m.x, m.y, m.z + 3.4); o.rotation.z = air.uTime.value * 0.9 + i; }));
  movers.push(mills.userData.move);

  const beam = add(new THREE.Mesh(new THREE.ConeGeometry(26, 330, 20, 1, true).rotateX(-PI / 2).translate(0, 0, 165).rotateX(0.02), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uNight: air.uNight },
    vertexShader: 'varying float vFar; void main() { vFar = length(position) / 330.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vFar; uniform float uNight; void main() { gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * pow(max(0.0, 1.0 - vFar), 1.6) * 0.3 * smoothstep(0.4, 1.0, uNight), 1.0); }',
  })));
  beam.position.set(city.lighthouse.x, city.lighthouse.y, city.lighthouse.z);
  const fireworks = add(makeFireworks());

  return {
    all,
    boop(spot) { // the balloon closest to the bump wobbles
      const far = (g) => g.position.distanceTo(spot);
      balloons.reduce((a, b) => (far(b) < far(a) ? b : a)).userData.wobble = 1;
    },
    update(dt, plane) {
      const time = air.uTime.value;
      for (const move of movers) move();
      city.balloons.forEach((b, i) => {
        const g = balloons[i];
        g.position.set(b.x, balloonY(b, time), b.z);
        g.rotation.y = time * 0.05 + i;
        g.userData.wobble *= exp(-dt * 1.8);
        const s = sin(time * 14) * g.userData.wobble * 0.22;
        g.scale.set(1 + s, 1 - s, 1 + s);
      });
      const ship = airshipAt(time);
      airship.position.set(ship.x, ship.y, ship.z);
      airship.rotation.y = -ship.heading;
      for (const f of city.birds) { // birds make room when the plane comes very close
        const at = flockAt(f, time);
        const near = hypot(at.x - plane.x, at.y - plane.y, at.z - plane.z) < 26 ? 1 : 0;
        f.scare = (f.scare ?? 0) + (near - (f.scare ?? 0)) * (1 - exp(-dt * (near ? 4 : 0.7)));
      }
      flock.userData.move();
      const w = whaleAt(city.whale, time);
      whale.visible = w.up > 0.01;
      whale.position.set(w.x, WATER - 9 + w.up * 10, w.z);
      whale.rotation.set(0.25 - w.up * 0.35, -w.heading, 0, 'YXZ');
      spout.visible = w.spout;
      spout.position.set(w.x + sin(w.heading) * 6, WATER + 5, w.z - cos(w.heading) * 6);
      spout.scale.setScalar(0.8 + sin(time * 9) * 0.1);
      beam.rotation.y = time * 0.7;
      beam.visible = air.uNight.value > 0.35;
      fireworks.visible = air.uNight.value > 0.8;
    },
  };
}

function makeCars(city, add, mixed) {
  const wheels = (w, z) => [-z, z].map((at) => [box(w, 0.9, 1.2), 0x22282c, 0, 0.6, at]);
  const car = glue([[box(3.2, 1.3, 6.4), 0xffffff, 0, 1.1, 0], [box(2.8, 1.1, 3.4), 0x35454f, 0, 2.2, 0.3], [box(2.9, 0.3, 3.1), 0xffffff, 0, 2.8, 0.3], ...wheels(3.4, 1.9)]);
  const bus = glue([[box(3.6, 3.2, 12), 0xffffff, 0, 2.2, 0], [box(3.7, 1.2, 11), 0x35454f, 0, 2.9, 0], ...wheels(3.8, 3.6)]);
  const lights = glue([[box(2.6, 0.5, 0.2), 0xfff1c4, 0, 1.2, -3.3], [box(2.6, 0.5, 0.2), 0xff3a2a, 0, 1.2, 3.3]]);
  return [[car, city.cars.filter((k) => !k.bus), 1], [bus, city.cars.filter((k) => k.bus), 1.85]].map(([geometry, list, long]) => {
    const put = (o, k) => {
      const at = carAt(k, air.uTime.value);
      o.position.set(at.x, at.y, at.z);
      o.rotation.y = at.turn;
      o.scale.setScalar(at.size || 0.001);
    };
    const body = add(many(geometry, mixed, list, put));
    list.forEach((k, i) => body.setColorAt(i, new THREE.Color(k.bus ? 0xf2b632 : k.color)));
    add(many(lights.clone().scale(1, 1, long), glowing(1.5), list, put)).instanceMatrix = body.instanceMatrix;
    return body.userData.move;
  });
}

function makeBoats(add) {
  const hull = (w, l, h) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -l / 2).lineTo(w / 2, -l / 2).lineTo(w / 2, l * 0.2);
    s.quadraticCurveTo(w / 2, l * 0.4, 0, l / 2).quadraticCurveTo(-w / 2, l * 0.4, -w / 2, l * 0.2);
    return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 }).rotateX(-PI / 2);
  };
  const sail = (spots) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots), 3));
    g.computeVertexNormals();
    return g;
  };
  const kinds = {
    boat: [[hull(5, 15, 2.4), 0xc9744a, 0, -0.8, 0], [box(3.6, 2.2, 5), 0xfaf6ee, 0, 2.6, 1], [box(4, 0.4, 5.6), 0xe2574c, 0, 3.9, 1]],
    ferry: [[hull(8, 28, 3), 0x3a7ca5, 0, -0.8, 0], [box(6.8, 2.8, 17), 0xfaf6ee, 0, 3.6, 2], [box(6.9, 1, 16), 0x35454f, 0, 3.8, 2], [box(5, 2.4, 7), 0xfaf6ee, 0, 6.2, -1], [new THREE.CylinderGeometry(0.9, 0.9, 3.5, 10), 0xf2b632, 0, 8.4, 4]],
    sail: [[hull(4, 13, 1.8), 0xfdfcf7, 0, -0.6, 0], [new THREE.CylinderGeometry(0.16, 0.16, 16, 5), 0x8a6248, 0, 9, -0.6], [sail([0, 2.4, 0, 0, 16.5, -0.4, 0.5, 2.6, 5.8]), 0xffffff], [sail([0, 2, -5.8, 0, 14.5, -0.9, 0.3, 2.2, -1]), 0xf0875a]],
  };
  return Object.entries(kinds).map(([kind, parts]) => add(many(glue(parts), matte({ vertexColors: true, side: THREE.DoubleSide }), BOATS.filter((b) => b.kind === kind), (o, b) => {
    const time = air.uTime.value, at = boatAt(b, time);
    o.position.set(at.x, WATER + 0.2 + sin(time * 1.1 + b.start) * 0.25, at.z);
    o.rotation.set(sin(time * 0.9 + b.start) * 0.03, -at.heading, kind === 'sail' ? 0.12 : 0);
    o.scale.setScalar((at.size || 0.001) * 1.15);
  })).userData.move);
}

function makeBalloons(city, add, mixed) {
  const outline = [[3.4, -19.5], [5, -17], [9.5, -12], [13.4, -6], [15, 0.5], [13.6, 6], [10, 11], [5, 14.2], [0.01, 15]];
  const envelope = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 24).toNonIndexed();
  const ropes = [-1, 1].flatMap((i) => [-1, 1].map((j) => [new THREE.CylinderGeometry(0.1, 0.1, 6.5, 4), 0x6b4a35, i * 2.3, -22, j * 2.3, j * -0.16, 0, i * 0.16]));
  const basket = glue([[box(4, 3, 4), 0xa9764f, 0, -26, 0], ...ropes]);
  const cloth = matte({ vertexColors: true }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.75, 0.5) * uNight * 0.55;' });
  return city.balloons.map((b) => {
    const [one, two] = b.colors.map((k) => new THREE.Color(k).toArray());
    const g = envelope.clone();
    const p = g.attributes.position;
    const color = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) { // stripes: one color for each whole triangle
      const x = p.getX(i) + p.getX(i + 1) + p.getX(i + 2), z = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2);
      const stripe = Math.floor(((Math.atan2(z, x) + PI) / PI) * 6) % 2 ? one : two;
      for (let k = 0; k < 3; k++) color.set(stripe, (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    const group = add(new THREE.Group());
    group.add(new THREE.Mesh(g, cloth), new THREE.Mesh(basket, mixed));
    group.userData.wobble = 0;
    return group;
  });
}

function makeAirship(add, mixed) {
  const ship = add(new THREE.Group());
  const body = new THREE.SphereGeometry(1, 32, 18).rotateX(PI / 2).scale(12, 12, 32);
  ship.add(new THREE.Mesh(body, matte({ color: 0xf6efe2 }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * 0.3;' })));
  const red = 0xe2574c;
  ship.add(new THREE.Mesh(glue([
    [box(5, 4, 14), 0x35536a, 0, -13, -2],
    [box(1, 11, 9), red, 0, 9, 26], [box(1, 11, 9), red, 0, -9, 26], [box(11, 1, 9), red, 9, 0, 26], [box(11, 1, 9), red, -9, 0, 26],
    [new THREE.TorusGeometry(10.1, 0.35, 6, 40), red, 0, 0, -17.5], [new THREE.TorusGeometry(10.1, 0.35, 6, 40), red, 0, 0, 17.5],
  ]), mixed));

  const sign = Object.assign(document.createElement('canvas'), { width: 1024, height: 160 });
  const pen = sign.getContext('2d');
  Object.assign(pen, { fillStyle: '#24414f', font: '700 100px "Segoe UI", system-ui, sans-serif', textAlign: 'center', textBaseline: 'middle' });
  pen.fillText('HAVE A NICE FLIGHT', 512, 84);
  const map = new THREE.CanvasTexture(sign);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const side of [-1, 1]) { // the words lie on its sides
    const patch = new THREE.PlaneGeometry(32, 5, 24, 4);
    const p = patch.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getX(i), y = p.getY(i) + 1;
      const r = 12.15 * Math.sqrt(1 - (z / 32.4) ** 2);
      p.setXYZ(i, side * Math.sqrt(max(0, r * r - y * y)), y, side * -z);
    }
    patch.computeVertexNormals();
    ship.add(new THREE.Mesh(patch, matte({ map, transparent: true })));
  }
  return ship;
}

// Their wings beat in the shader.
function makeBirds(city, add) {
  const wings = new THREE.BufferGeometry();
  wings.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, -1.1, -3.4, 0, 0.5, 0, 0, 0.7, 0, 0, -1.1, 0, 0, 0.7, 3.4, 0, 0.5,
    -0.28, 0.05, -1.5, -0.28, 0.05, 1.5, 0.28, 0.05, 1.5, 0.28, 0.05, 1.5, 0.28, 0.05, -1.5, -0.28, 0.05, -1.5,
  ]), 3));
  wings.computeVertexNormals();
  const birds = city.birds.flatMap((f) => Array.from({ length: 13 }, (_, i) => ({ f, i, row: Math.ceil(i / 2), side: i % 2 ? 1 : -1 })));
  return add(many(wings, matte({ color: 0xfafcfc, side: THREE.DoubleSide }, {
    vertex: 'transformed.y += abs(position.x) * 0.55 * sin(uTime * 8.0 + float(gl_InstanceID) * 1.3);',
    glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.25;',
  }), birds, (o, { f, i, row, side }) => {
    const time = air.uTime.value, at = flockAt(f, time), scare = f.scare ?? 0;
    const back = row * 6.5, out = side * row * 6 * (1 + scare);
    o.position.set(
      at.x - sin(at.heading) * back + cos(at.heading) * out,
      at.y + sin(time * 1.3 + i) * 1.2 + scare * (4 + (i % 3) * 5),
      at.z + cos(at.heading) * back + sin(at.heading) * out,
    );
    o.rotation.y = -at.heading;
    o.scale.setScalar(0.8);
  }));
}

function makeWhale(add) {
  const skin = new THREE.SphereGeometry(1, 24, 14).scale(6.5, 5, 17);
  for (let i = 0, p = skin.attributes.position; i < p.count; i++) { // thinner toward the tail
    const k = max(0, p.getZ(i) / 17);
    p.setX(i, p.getX(i) * (1 - k * 0.55));
    p.setY(i, p.getY(i) * (1 - k * 0.6));
  }
  skin.computeVertexNormals();
  const fluke = new THREE.Shape([[0, 0], [3, 1.5], [8, 5.5], [4, 5], [0, 3.6], [-4, 5], [-8, 5.5], [-3, 1.5]].map((p) => new THREE.Vector2(...p)));
  const eye = new THREE.SphereGeometry(0.5, 8, 6);
  const whale = add(new THREE.Mesh(glue([
    [skin, 0x4f7896], [new THREE.SphereGeometry(1, 20, 10).scale(5.6, 3.4, 13), 0xdfe9ec, 0, -2.1, -1.5],
    [new THREE.ShapeGeometry(fluke), 0x4f7896, 0, 1, 14, PI / 2 - 0.5], [eye, 0x18262e, 5.6, 0.2, -8], [eye, 0x18262e, -5.6, 0.2, -8],
    [box(9, 0.6, 3.4), 0x4f7896, 7.4, -2, -3, 0, 0.4, -0.3], [box(9, 0.6, 3.4), 0x4f7896, -7.4, -2, -3, 0, -0.4, 0.3],
  ]), matte({ vertexColors: true, side: THREE.DoubleSide })));
  const spout = add(new THREE.Mesh(new THREE.ConeGeometry(3.4, 13, 10, 1, true).rotateX(PI).translate(0, 6.5, 0), matte({ color: 0xffffff, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })));
  return { whale, spout };
}

function makeFair(city, track, add, mixed) {
  const { wheel } = city;
  const rim = [[new THREE.CylinderGeometry(3.4, 3.4, 12, 16).rotateX(PI / 2), 0xe2574c]];
  for (const z of [-4, 4]) {
    rim.push([new THREE.TorusGeometry(wheel.r, 0.8, 6, 48), 0xfaf6ee, 0, 0, z], [new THREE.TorusGeometry(wheel.r * 0.62, 0.4, 5, 40), 0xf2b632, 0, 0, z]);
    for (let i = 0; i < 8; i++) rim.push([box(wheel.r * 2, 0.6, 0.6), i % 2 ? 0xe2574c : 0xfaf6ee, 0, 0, z, 0, 0, (i * PI) / 8]);
  }
  const turning = add(new THREE.Mesh(glue(rim), mixed));
  turning.position.set(wheel.x, wheel.y, wheel.z);
  const legs = [-7.5, 7.5].flatMap((z) => [-1, 1].map((side) => [box(2, wheel.y + 4, 2), 0x4fa3c7, side * 14, -wheel.y / 2, z, 0, 0, side * 0.46]));
  const stand = add(new THREE.Mesh(glue(legs), mixed));
  stand.position.copy(turning.position);
  stand.castShadow = turning.castShadow = true;

  const cabins = Array.from({ length: 16 }, (_, i) => i);
  const cabin = add(many(glue([[new THREE.SphereGeometry(3, 10, 8), 0xffffff, 0, -3, 0], [new THREE.CylinderGeometry(3.05, 3.05, 1.6, 10), 0x35536a, 0, -2.8, 0]]), glowing(0.7), cabins, (o, i) => {
    const a = (i / 16) * PI * 2 + turning.rotation.z;
    o.position.set(wheel.x + cos(a) * wheel.r, wheel.y + sin(a) * wheel.r, wheel.z);
  }));
  cabins.forEach((i) => cabin.setColorAt(i, new THREE.Color([0xe2574c, 0xf2b632, 0x4fa3c7, 0x8a6bbd, 0x5ba88a][i % 5])));

  const bulbs = new THREE.BufferGeometry();
  const spots = [], tints = [];
  for (let i = 0; i < 96; i++) for (const z of [-5, 5]) {
    const a = (i / 96) * PI * 2;
    spots.push(cos(a) * wheel.r, sin(a) * wheel.r, z);
    tints.push(...new THREE.Color().setHSL((i % 24) / 24, 0.9, 0.6).toArray());
  }
  bulbs.setAttribute('position', new THREE.BufferAttribute(new Float32Array(spots), 3));
  bulbs.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tints), 3));
  turning.add(new THREE.Points(bulbs, glowDots(0xffffff, 4, true)));

  const train = add(many(glue([[box(3.2, 1.8, 4.2), 0x4fa3c7, 0, 1.3, 0], [box(3.3, 0.6, 0.8), 0xf2b632, 0, 1.6, -2]]), mixed, [0, 1, 2, 3, 4], (o, i) => {
    const t = (((air.uTime.value * 0.042 - i * 0.0125) % 1) + 1) % 1;
    const to = track.getTangentAt(t);
    o.position.copy(track.getPointAt(t));
    o.rotation.set(Math.asin(to.y), Math.atan2(-to.x, -to.z), 0, 'YXZ');
  }));
  return () => {
    turning.rotation.z = air.uTime.value * 0.09;
    cabin.userData.move();
    train.userData.move();
  };
}

// Always the same "random" numbers, so the sky looks the same each time.
let seed = 5;
const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

// Soft white balls in groups, that drift to the east.
function makeClouds(add) {
  const puffs = [];
  for (let i = 0; i < 44; i++) {
    const far = i > 25;
    const a = random() * PI * 2, r = far ? 1500 + random() * 1900 : Math.sqrt(random()) * 1300;
    const cloud = { x: cos(a) * r, y: 296 + random() * 36 + (far ? 40 : 0), z: sin(a) * r, speed: 2 + random() * 2 };
    const size = (far ? 1.7 : 1) * (0.8 + random() * 0.7);
    const n = 5 + Math.floor(random() * 4);
    for (let k = 0; k < n; k++) {
      const t = (k / (n - 1)) * 2 - 1;
      puffs.push({ cloud, x: (t + random() * 0.3) * 54 * size, y: (random() * 16 - Math.abs(t) * 6) * size, z: (random() - 0.5) * 66 * size, r: (21 - Math.abs(t) * 8 + random() * 14) * size });
    }
  }
  const clouds = add(many(new THREE.IcosahedronGeometry(1, 2), matte({ color: 0xffffff, transparent: true, depthWrite: false }, {
    glow: 'totalEmissiveRadiance += mix(uHorizon, vec3(1.0), 0.45) * mix(0.34, 0.07, uNight);',
    // Soft at the rim, and clear right in front of the camera.
    end: 'gl_FragColor.a = smoothstep(0.02, 0.75, abs(dot(normal, normalize(vViewPosition)))) * 0.92 * smoothstep(8.0, 45.0, length(vRay));',
  }), puffs, (o, { cloud, x, y, z, r }) => {
    const at = ((((cloud.x + air.uTime.value * cloud.speed + 3400) % 6800) + 6800) % 6800) - 3400;
    o.position.set(at + x, cloud.y + y, cloud.z + z);
    o.scale.set(r * 1.1, r * 0.74, r);
  }));
  clouds.renderOrder = 5;
  return clouds.userData.move;
}

// Over the bay, only at night. The shader works out where each spark is from the time.
function makeFireworks() {
  const shells = 6, each = 90;
  const to = new Float32Array(shells * each * 3), which = new Float32Array(shells * each);
  for (let i = 0; i < which.length; i++) {
    const up = random() * 2 - 1, a = random() * PI * 2, s = Math.sqrt(1 - up * up);
    to.set([cos(a) * s, up, sin(a) * s], i * 3);
    which[i] = Math.floor(i / each);
  }
  const sparks = new THREE.BufferGeometry();
  sparks.setAttribute('position', new THREE.BufferAttribute(to, 3));
  sparks.setAttribute('which', new THREE.BufferAttribute(which, 1));
  const mesh = new THREE.Points(sparks, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: air.uTime, uNight: air.uNight, uScreen },
    vertexShader: /* glsl */`
      attribute float which; uniform float uTime, uScreen; varying vec3 vColor; varying float vLeft;
      float spot(float n) { return fract(sin(n * 91.7) * 4375.5); }
      void main() {
        float turn = uTime / 4.2 + which / ${shells}.0, shot = floor(turn) + which * 17.0, t = fract(turn) * 4.2;
        vec3 home = vec3(-420.0 + 700.0 * spot(shot), 150.0 + 90.0 * spot(shot + 3.0), 1380.0 + 160.0 * spot(shot + 5.0));
        float burst = max(0.0, t - 1.0);
        vec3 p = t < 1.0 ? vec3(home.x, home.y * t * (2.0 - t), home.z) + position * 0.8 : home + position * 62.0 * (1.0 - exp(-burst * 2.2)) - vec3(0.0, burst * burst * 7.0, 0.0);
        vLeft = t < 1.0 ? 0.35 : max(0.0, 1.0 - burst / 2.4);
        vColor = 0.55 + 0.45 * cos(6.283 * (spot(shot + 9.0) + vec3(0.0, 0.33, 0.67)));
        vec4 eye = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(7.0 * uScreen / -eye.z, 1.5, 40.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uNight; varying vec3 vColor; varying float vLeft;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4((vColor + 0.25) * exp(-d * d * 4.5) * vLeft * smoothstep(0.8, 1.0, uNight), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
