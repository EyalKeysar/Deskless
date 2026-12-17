// Draws the plane, its shadow, the trails behind its wings, and the bits that
// fly around when it bumps into something. The plane itself is a model made
// in a CAD program (models/city-wings-plane.sc in the repository), loaded from
// plane.glb.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { glue, many, matte } from './world.js';

const { PI, abs, cos, exp, sin } = Math;

// The model is in metres with the nose to +x. In the game it points to -z, is
// 11.5 times bigger, and its wheels stand 2.5 below its middle.
const SIZE = 11.5;
const PLACE = new THREE.Matrix4().makeTranslation(0, -0.0615 * SIZE, 0.06 * SIZE)
  .multiply(new THREE.Matrix4().makeScale(SIZE, SIZE, SIZE))
  .multiply(new THREE.Matrix4().makeRotationY(PI / 2));
// Where the propeller turns.
const HUB = new THREE.Vector3(0, -0.0615 * SIZE, -0.338 * SIZE);
const GLASS = 'Canopy', BLADES = ['Blade', 'Blade (2)'];

// Loads the model once: { body, canopy, blades } are shapes with colours, and
// `parked` is all of it in one shape, for the planes that stand still.
let model = null;
export function planeModel() {
  model ??= new GLTFLoader().loadAsync(new URL('./plane.glb', import.meta.url).href).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const parts = { body: [], canopy: [], blades: [] };
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      let name = mesh.name;
      for (let up = mesh; up && !name; up = up.parent) name = up.name;
      for (let up = mesh; up; up = up.parent) if (up.name === GLASS || BLADES.includes(up.name)) name = up.name;
      const shape = mesh.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(PLACE, mesh.matrixWorld));
      const part = name === GLASS ? 'canopy' : BLADES.includes(name) ? 'blades' : 'body';
      if (part === 'blades') shape.translate(-HUB.x, -HUB.y, -HUB.z);
      parts[part].push([shape, mesh.material.color]);
    });
    const blades = glue(parts.blades);
    return {
      body: glue(parts.body),
      canopy: glue(parts.canopy),
      blades,
      parked: glue([...parts.body, [blades, 0x1e1e1e, HUB.x, HUB.y, HUB.z], ...parts.canopy.map(([shape]) => [shape, 0x1d3a4f])]),
    };
  });
  return model;
}

// The same plane with its red parts in another colour.
const RED = new THREE.Color(0xb5121b);
function repaint(shape, color) {
  const out = shape.clone();
  const paint = new THREE.Color(color);
  const c = out.attributes.color;
  for (let i = 0; i < c.count; i++) {
    if (Math.abs(c.getX(i) - RED.r) + Math.abs(c.getY(i) - RED.g) + Math.abs(c.getZ(i) - RED.b) < 0.02) c.setXYZ(i, paint.r, paint.g, paint.b);
  }
  return out;
}

// `paint` is the colour of the parts that are red on the first plane.
export function createPlane(scene, reduced, { paint = null } = {}) {
  const plane = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BufferGeometry(), matte({ vertexColors: true }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * (0.08 + 0.2 * uNight);' }));
  const canopy = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhongMaterial({ color: 0x1d4a66, specular: 0xbfd8e8, shininess: 90, transparent: true, opacity: 0.55, depthWrite: false }));
  const blades = new THREE.Mesh(new THREE.BufferGeometry(), matte({ vertexColors: true }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.2, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  blades.position.copy(HUB);
  disc.position.copy(HUB);
  disc.position.z -= 0.05;
  let shapes = null, painted = null;
  const dress = () => {
    if (!shapes) return;
    body.geometry.dispose();
    body.geometry = painted === null ? shapes.body : repaint(shapes.body, painted);
  };
  planeModel().then((loaded) => {
    shapes = loaded;
    painted = paint;
    dress();
    canopy.geometry = loaded.canopy;
    blades.geometry = loaded.blades;
  }, (err) => console.error('City Wings: the plane model did not load', err));
  // Red on the left wing tip, green on the right, white on the tail.
  const lamps = [[-5.8, -0.65, -0.6, 0xff3b30], [5.8, -0.65, -0.6, 0x3bff6a], [0, -0.33, 4.9, 0xffffff]].map(([x, y, z, color]) => {
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: softDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    lamp.position.set(x, y, z);
    lamp.scale.setScalar(x ? 2.2 : 1.1);
    return lamp;
  });
  plane.add(body, canopy, blades, disc, ...lamps);
  scene.add(plane);

  // Its shadow, straight below.
  const flatShape = new THREE.Shape();
  flatShape.moveTo(0, -4.4).lineTo(0.55, -4.2).lineTo(0.69, -1.4).lineTo(5.65, -1).lineTo(5.8, -0.6).lineTo(5.65, 0.9).lineTo(0.66, 0.9).lineTo(0.4, 3.7).lineTo(2.07, 3.8).lineTo(2, 4.9).lineTo(-2, 4.9).lineTo(-2.07, 3.8).lineTo(-0.4, 3.7).lineTo(-0.66, 0.9).lineTo(-5.65, 0.9).lineTo(-5.8, -0.6).lineTo(-5.65, -1).lineTo(-0.69, -1.4).lineTo(-0.55, -4.2);
  const shadow = new THREE.Mesh(new THREE.ShapeGeometry(flatShape).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0x10202a, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  scene.add(shadow);

  const trails = [-5.8, 5.8].map((x) => makeTrail(scene, new THREE.Vector3(x, -0.65, -0.2)));
  const bits = makeBits(scene);
  let wobble = 0;

  let shown = true;
  return {
    plane,
    trails,
    bits,
    wobble() { wobble = 1; },
    paint(color) {
      if (color === paint && shapes) return;
      paint = color;
      painted = color;
      dress();
    },
    // Hides the plane, its shadow and its trails.
    show(on) {
      if (shown === on) return;
      shown = on;
      plane.visible = shadow.visible = on;
      for (const t of trails) { t.clear(); t.mesh.visible = on; }
    },
    get shown() { return shown; },
    update(flight, dt, night) {
      const roll = flight.roll ? flight.roll.way * ease(flight.roll.t) * PI * 2 : 0;
      wobble *= exp(-dt * 3.2);
      const shake = reduced ? 0 : sin(flight.time * 26) * wobble;
      plane.position.set(flight.x, flight.y, flight.z);
      plane.rotation.set(flight.climb, -flight.heading, (-flight.bank * PI) / 180 - roll + shake * 0.3, 'YXZ');
      plane.scale.set(1 + shake * 0.18, 1 - shake * 0.18, 1 + shake * 0.12);
      blades.rotation.z += dt * (30 + flight.boost * 25);
      disc.material.opacity = 0.14 + flight.boost * 0.08;
      lamps.forEach((lamp, i) => { lamp.material.opacity = night * (i < 2 || sin(flight.time * 5) > 0.4 ? 1 : 0.1); });

      const low = flight.below();
      const high = flight.y - low;
      shadow.visible = shown && high < 120;
      shadow.position.set(flight.x, low + 0.35, flight.z);
      shadow.rotation.y = -flight.heading;
      shadow.scale.set(cos((flight.bank * PI) / 180) * 0.6 + 0.5, 1, 1.1);
      shadow.material.opacity = 0.42 * (1 - high / 120) * (1 - night * 0.5);

      plane.updateMatrixWorld();
      const strong = Math.min(1, Math.max(0, abs(flight.turning) - 0.45) * 1.6 + flight.boost * 0.7 + (flight.roll ? 1 : 0));
      if (shown) for (const trail of trails) trail.update(plane, strong, dt);
      bits.update(dt);
    },
  };
}
const ease = (t) => t * t * (3 - 2 * t);

let dot = null;
export function softDot() {
  if (dot) return dot;
  const el = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const pen = el.getContext('2d');
  const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.25, '#ffffff90');
  light.addColorStop(1, '#ffffff00');
  pen.fillStyle = light;
  pen.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(el));
}

// A thin white ribbon that stays in the air where a wing tip was.
function makeTrail(scene, tip) {
  const N = 46;
  const spots = []; // the newest first: { x, y, z, strong }
  const position = new THREE.BufferAttribute(new Float32Array(N * 6), 3);
  const alpha = new THREE.BufferAttribute(new Float32Array(N * 2), 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', position);
  g.setAttribute('alpha', alpha);
  g.setIndex(Array.from({ length: N - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute float alpha; varying float vAlpha; void main() { vAlpha = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vAlpha; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * 0.42); }',
  }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  const at = new THREE.Vector3();
  let wait = 0;
  return {
    mesh,
    clear() { spots.length = 0; },
    update(plane, strong, dt) {
      at.copy(tip).applyMatrix4(plane.matrixWorld);
      const now = { x: at.x, y: at.y, z: at.z, strong };
      wait -= dt;
      if (wait <= 0 || !spots.length) { spots.unshift(now); wait = 1 / 45; if (spots.length > N) spots.pop(); } else spots[0] = now;
      for (let i = 0; i < N; i++) {
        const p = spots[Math.min(i, spots.length - 1)];
        const left = i < spots.length ? 1 - i / N : 0;
        const wide = 0.06 + (1 - left) * 0.2;
        position.setXYZ(i * 2, p.x, p.y + wide, p.z);
        position.setXYZ(i * 2 + 1, p.x, p.y - wide, p.z);
        alpha.setX(i * 2, p.strong * left * left);
        alpha.setX(i * 2 + 1, p.strong * left * left);
      }
      position.needsUpdate = alpha.needsUpdate = true;
    },
  };
}

// Confetti and drops of water. Old ones are used again.
function makeBits(scene) {
  const list = Array.from({ length: 140 }, () => ({ left: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, size: 0, fall: 0, spin: 0, long: 1 }));
  const mesh = many(new THREE.OctahedronGeometry(1, 0).scale(1, 0.35, 1), matte({}, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.35;' }), list, (o, b) => {
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(b.spin * b.left, b.spin * 1.7 * b.left, 0);
    o.scale.setScalar(Math.max(0.0001, b.left > 0 ? b.size * Math.min(1, (b.left / b.long) * 2) : 0));
  });
  const white = new THREE.Color();
  list.forEach((_, i) => mesh.setColorAt(i, white));
  scene.add(mesh);
  let next = 0, busy = false;
  return {
    add(bit, color) {
      Object.assign(list[next], bit, { long: bit.left });
      mesh.setColorAt(next, white.set(color));
      mesh.instanceColor.needsUpdate = true;
      next = (next + 1) % list.length;
      busy = true;
    },
    // `along` is how fast it all moves on, so that it stays with the plane.
    burst(x, y, z, colors, count, speed, along = { x: 0, z: 0 }) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * PI * 2, up = Math.random() * 1.6 - 0.5;
        this.add({ x, y, z, vx: along.x + cos(a) * speed * (0.4 + Math.random()), vy: up * speed, vz: along.z + sin(a) * speed * (0.4 + Math.random()), size: 0.5 + Math.random() * 0.5, fall: 16, spin: 4 + Math.random() * 6, left: 0.9 + Math.random() * 0.7 }, colors[i % colors.length]);
      }
    },
    update(dt) {
      if (!busy) return;
      busy = false;
      for (const b of list) {
        if (b.left <= 0) continue;
        busy = true;
        b.left -= dt;
        b.vy -= b.fall * dt;
        const slow = exp(-dt * 1.4);
        b.vx *= slow; b.vz *= slow;
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      }
      mesh.userData.move();
    },
  };
}
