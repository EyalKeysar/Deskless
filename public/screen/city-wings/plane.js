// Draws the toy plane, its pilot, its shadow, the trails behind its wings, and
// the bits that fly around when it bumps into something.
import * as THREE from 'three';
import { glue, many, matte } from './world.js';

const { PI, abs, cos, exp, sin } = Math;
const RED = 0xe2483c, CREAM = 0xfdf4e3, YELLOW = 0xf7bd2f, DARK = 0x2b3f4a;

// Wings with round ends, flat in x and z.
function wing(span, deep, thick) {
  const s = new THREE.Shape();
  const r = deep / 2, w = span / 2 - r;
  s.moveTo(-w, -r).lineTo(w, -r).absarc(w, 0, r, -PI / 2, PI / 2, false).lineTo(-w, r).absarc(-w, 0, r, PI / 2, PI * 1.5, false);
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 8 }).rotateX(PI / 2);
}

// It points to -z, like a camera.
export function planeShape() {
  const around = (points, n = 20) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), n).rotateX(-PI / 2);
  const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
  const struts = [-1, 1].flatMap((side) => [-0.5, 0.7].map((z) => [new THREE.CylinderGeometry(0.09, 0.09, 2.5, 6), DARK, side * 3.9, 0.55, z - 0.9]));
  const wheels = [-1, 1].flatMap((side) => [
    [new THREE.CylinderGeometry(0.55, 0.55, 0.34, 14).rotateZ(PI / 2), DARK, side * 1.2, -1.95, -1.6],
    [new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10).rotateZ(PI / 2), CREAM, side * 1.2, -1.95, -1.6],
    [new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), DARK, side * 0.85, -1.35, -1.5, 0, 0, side * 0.5],
  ]);
  return glue([
    [around([[0.05, -5.6], [0.35, -5.4], [0.62, -3.6], [0.98, -1.2], [1.16, 0.8], [1.2, 2.2], [1.2, 2.4]]), RED],
    [around([[1.2, 2.4], [1.26, 2.6], [1.24, 3.4], [1, 3.9], [0.5, 4.05], [0.01, 4.05]]), CREAM],
    [around([[0.42, 4], [0.36, 4.4], [0.14, 4.75], [0.01, 4.8]]), YELLOW],
    [wing(11, 2, 0.2), CREAM, 0, 1.9, -1], [wing(10.2, 1.9, 0.2), RED, 0, -0.55, -0.8],
    ...[-1, 1].map((side) => [wing(2.3, 2.02, 0.23), RED, side * 4.36, 1.915, -1]), // red ends on the top wing
    [wing(4.4, 1.3, 0.14), RED, 0, 0.35, 4.7],
    [wing(2.3, 1.5, 0.14).rotateZ(PI / 2), CREAM, 0.07, 0.75, 4.8],
    ...struts, ...wheels,
    [new THREE.TorusGeometry(0.72, 0.12, 6, 18).rotateX(PI / 2), DARK, 0, 1.02, 0.7],
    // The pilot is a rubber duck.
    [ball(0.72), YELLOW, 0, 1.75, 0.7], [ball(0.6), YELLOW, 0, 1.1, 0.8],
    [ball(0.28, 10, 6).scale(1.3, 0.5, 1.2), 0xf08a2c, 0, 1.62, 0],
    [new THREE.TorusGeometry(0.2, 0.07, 6, 14), DARK, -0.25, 1.95, 0.08], [new THREE.TorusGeometry(0.2, 0.07, 6, 14), DARK, 0.25, 1.95, 0.08],
    [new THREE.TorusGeometry(0.7, 0.07, 6, 18).rotateX(PI / 2), DARK, 0, 1.95, 0.7],
  ]);
}

export function createPlane(scene, reduced) {
  const plane = new THREE.Group();
  const body = new THREE.Mesh(planeShape(), matte({ vertexColors: true, side: THREE.DoubleSide }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * (0.08 + 0.2 * uNight);' }));
  const blades = new THREE.Mesh(glue([[new THREE.BoxGeometry(4.4, 0.34, 0.1), DARK], [new THREE.BoxGeometry(0.34, 4.4, 0.1), DARK]]), matte({ vertexColors: true, transparent: true, opacity: 0.3 }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.25, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
  blades.position.z = disc.position.z = -4.35;
  // The duck's scarf flaps behind it.
  const scarf = [0, 1, 2].map((i) => {
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.42 - i * 0.05, 0.08, 0.75).translate(0, 0, 0.36), matte({ color: i % 2 ? CREAM : 0x3f8fd0 }));
    bit.position.z = 0.7;
    return bit;
  });
  scarf[0].position.set(0, 1.2, 1.3);
  scarf[0].add(scarf[1]);
  scarf[1].add(scarf[2]);
  const lamps = [[-5.5, 1.9, -1, 0xff3b30], [5.5, 1.9, -1, 0x3bff6a], [0, 1.95, 5.5, 0xffffff]].map(([x, y, z, color]) => {
    const lamp = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: softDot(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    lamp.position.set(x, y, z);
    lamp.scale.setScalar(x ? 2.2 : 1.1);
    return lamp;
  });
  plane.add(body, blades, disc, scarf[0], ...lamps);
  scene.add(plane);

  // Its shadow, straight below.
  const flatShape = new THREE.Shape();
  flatShape.moveTo(-0.9, -4).lineTo(0.9, -4).lineTo(1.1, -2).lineTo(5.4, -2).lineTo(5.6, -0.2).lineTo(1, 0.1).lineTo(0.5, 4).lineTo(2.1, 4.2).lineTo(2.1, 5.2).lineTo(-2.1, 5.2).lineTo(-2.1, 4.2).lineTo(-0.5, 4).lineTo(-1, 0.1).lineTo(-5.6, -0.2).lineTo(-5.4, -2).lineTo(-1.1, -2);
  const shadow = new THREE.Mesh(new THREE.ShapeGeometry(flatShape).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0x10202a, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  scene.add(shadow);

  const trails = [-5.5, 5.5].map((x) => makeTrail(scene, new THREE.Vector3(x, 1.9, -0.4)));
  const bits = makeBits(scene);
  let wobble = 0, scarfTime = 0;

  return {
    plane,
    trails,
    bits,
    wobble() { wobble = 1; },
    update(flight, dt, night) {
      const roll = flight.roll ? flight.roll.way * ease(flight.roll.t) * PI * 2 : 0;
      wobble *= exp(-dt * 3.2);
      const shake = reduced ? 0 : sin(flight.time * 26) * wobble;
      plane.position.set(flight.x, flight.y, flight.z);
      plane.rotation.set(flight.climb, -flight.heading, (-flight.bank * PI) / 180 - roll + shake * 0.3, 'YXZ');
      plane.scale.set(1 + shake * 0.18, 1 - shake * 0.18, 1 + shake * 0.12);
      blades.rotation.z += dt * (30 + flight.boost * 25);
      disc.material.opacity = 0.14 + flight.boost * 0.08;
      scarfTime += dt * (9 + flight.boost * 9);
      scarf.forEach((bit, i) => bit.rotation.set(sin(scarfTime - i * 1.1) * 0.35, sin(scarfTime * 0.7 - i) * 0.3, 0));
      lamps.forEach((lamp, i) => { lamp.material.opacity = night * (i < 2 || sin(flight.time * 5) > 0.4 ? 1 : 0.1); });

      const low = flight.below();
      const high = flight.y - low;
      shadow.visible = high < 120;
      shadow.position.set(flight.x, low + 0.35, flight.z);
      shadow.rotation.y = -flight.heading;
      shadow.scale.set(cos((flight.bank * PI) / 180) * 0.6 + 0.5, 1, 1.1);
      shadow.material.opacity = 0.42 * (1 - high / 120) * (1 - night * 0.5);

      plane.updateMatrixWorld();
      const strong = Math.min(1, Math.max(0, abs(flight.turning) - 0.45) * 1.6 + flight.boost * 0.7 + (flight.roll ? 1 : 0));
      for (const trail of trails) trail.update(plane, strong, dt);
      bits.update(dt);
    },
  };
}
const ease = (t) => t * t * (3 - 2 * t);

let dot = null;
function softDot() {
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
