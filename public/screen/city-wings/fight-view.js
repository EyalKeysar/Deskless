// Draws a fight: bullets, the flash at the guns, sparks, fire and smoke, and the
// drones of target practice. combat.js says where everything is.
import * as THREE from 'three';
import { softDot } from './plane.js';
import { glue, many, matte } from './world.js';

const { random, PI } = Math;
export const TRACERS = [0xffc23a, 0x5fd4ff]; // the bullets of each side

export function createFightView(scene, reduced) {
  const all = new THREE.Group();
  scene.add(all);

  // --- Bullets: short glowing streaks ---
  const MAX = 220;
  const tracers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.28, 9).translate(0, 0, 3.5),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    MAX,
  );
  tracers.frustumCulled = false;
  tracers.count = 0;
  const color = new THREE.Color();
  for (let i = 0; i < MAX; i++) tracers.setColorAt(i, color.set(TRACERS[0]));
  all.add(tracers);
  const dummy = new THREE.Object3D();

  // --- Puffs: fire, smoke, flashes and sparks, used again when they fade ---
  const puffs = Array.from({ length: reduced ? 90 : 180 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), transparent: true, depthWrite: false }));
    sprite.visible = false;
    all.add(sprite);
    return { sprite, left: 0, life: 1, grow: 0, size: 1, rise: 0, fade: 1, vx: 0, vy: 0, vz: 0 };
  });
  let next = 0;
  function puff({ x, y, z, color: c, size = 3, grow = 2, life = 0.8, rise = 0, glow = false, opacity = 1, vx = 0, vy = 0, vz = 0 }) {
    const p = puffs[next];
    next = (next + 1) % puffs.length;
    Object.assign(p, { left: life, life, grow, size, rise, fade: opacity, vx, vy, vz });
    p.sprite.material.color.set(c);
    p.sprite.material.blending = glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    p.sprite.material.opacity = opacity;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.setScalar(size);
    p.sprite.visible = true;
  }

  // --- Drones for target practice ---
  const drone = glue([
    [new THREE.CylinderGeometry(1.6, 2, 1.4, 14), 0xf4f1ea],
    [new THREE.CylinderGeometry(2.05, 2.05, 0.5, 14), 0xd8282f, 0, 0.1],
    [new THREE.SphereGeometry(0.9, 10, 6), 0x2a2f36, 0, 0.9],
    ...[0, 1, 2, 3].flatMap((k) => {
      const a = (k * PI) / 2 + PI / 4;
      return [
        [new THREE.BoxGeometry(4.2, 0.3, 0.45), 0x2a2f36, Math.cos(a) * 2.6, 0.3, Math.sin(a) * 2.6, 0, -a],
        [new THREE.CylinderGeometry(1.3, 1.3, 0.12, 16), 0xd8282f, Math.cos(a) * 4.4, 0.55, Math.sin(a) * 4.4],
      ];
    }),
  ]);
  let targets = [];
  const drones = many(drone, matte({ vertexColors: true }, { glow: 'totalEmissiveRadiance += diffuseColor.rgb * (0.1 + 0.35 * uNight);' }), Array.from({ length: 40 }, (_, i) => i), (o, i) => {
    const t = targets[i];
    if (!t?.alive) { o.scale.setScalar(0.0001); return; }
    o.position.set(t.x, t.y, t.z);
    o.rotation.y = t.phase + t.y * 0.3;
    o.scale.setScalar(1.6);
  });
  all.add(drones);
  // A red light on each drone, the same size however far away, so they can be found.
  const beacons = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(40 * 3), 3)),
    new THREE.PointsMaterial({ color: 0xff2a1f, size: 16, sizeAttenuation: false, map: softDot(), transparent: true, depthWrite: false }),
  );
  beacons.frustumCulled = false;
  all.add(beacons);
  function moveDrones() {
    drones.userData.move();
    const at = beacons.geometry.attributes.position;
    let n = 0;
    for (const t of targets) if (t.alive) at.setXYZ(n++, t.x, t.y + 3.2, t.z);
    at.needsUpdate = true;
    beacons.geometry.setDrawRange(0, n);
  }

  return {
    // Bullets in flight: { x, y, z, vx, vy, vz, owner: { side } }.
    bullets(list) {
      tracers.count = Math.min(MAX, list.length);
      for (let i = 0; i < tracers.count; i++) {
        const b = list[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.lookAt(b.x - b.vx, b.y - b.vy, b.z - b.vz);
        dummy.updateMatrix();
        tracers.setMatrixAt(i, dummy.matrix);
        tracers.setColorAt(i, color.set(TRACERS[b.owner.side] ?? TRACERS[0]));
      }
      tracers.instanceMatrix.needsUpdate = true;
      if (tracers.instanceColor) tracers.instanceColor.needsUpdate = true;
    },
    flash(x, y, z) { puff({ x, y, z, color: 0xffd27a, size: 2.4, grow: -6, life: 0.07, glow: true }); },
    spark(x, y, z) {
      puff({ x, y, z, color: 0xffe08a, size: 2.2, grow: 4, life: 0.18, glow: true });
      puff({ x, y, z, color: 0x9a9183, size: 2.5, grow: 5, life: 0.9, rise: 2, opacity: 0.5 });
    },
    hit(x, y, z) {
      puff({ x, y, z, color: 0xfff1b8, size: 3, grow: 10, life: 0.16, glow: true });
      puff({ x, y, z, color: 0x56504a, size: 2.5, grow: 6, life: 0.7, rise: 3, opacity: 0.6 });
    },
    // A plane blows up: a ball of fire, then dark smoke.
    boom(x, y, z, along = { x: 0, y: 0, z: 0 }) {
      const n = reduced ? 5 : 11;
      for (let i = 0; i < n; i++) {
        const s = () => (random() - 0.5) * 7;
        puff({ x: x + s(), y: y + s(), z: z + s(), color: i % 3 ? 0xff8a2a : 0xffe07a, size: 5 + random() * 4, grow: 14, life: 0.5 + random() * 0.4, glow: true, vx: along.x * 0.4, vy: along.y * 0.4, vz: along.z * 0.4 });
        puff({ x: x + s(), y: y + s(), z: z + s(), color: 0x2f2b28, size: 6, grow: 9, life: 2 + random(), rise: 4, opacity: 0.75, vx: along.x * 0.2, vz: along.z * 0.2 });
      }
    },
    // A plane that is hurt trails smoke; one going down trails fire and black smoke.
    smoke(x, y, z, health, down) {
      if (down) {
        puff({ x, y, z, color: 0xff7b22, size: 3.5, grow: 4, life: 0.35, glow: true });
        puff({ x, y, z, color: 0x1f1c1a, size: 4, grow: 7, life: 1.8, rise: 3, opacity: 0.8 });
      } else if (health < 60 && random() < (60 - health) / 60) {
        puff({ x, y, z, color: health < 30 ? 0x3b3733 : 0x8c8780, size: 2.2, grow: 5, life: 1.4, rise: 2, opacity: 0.55 });
      }
    },
    pop(x, y, z) {
      puff({ x, y, z, color: 0xffe2a0, size: 6, grow: 22, life: 0.3, glow: true });
      for (let i = 0; i < 4; i++) puff({ x: x + (random() - 0.5) * 5, y, z: z + (random() - 0.5) * 5, color: 0x6a645c, size: 4, grow: 6, life: 1.4, rise: 3, opacity: 0.6 });
    },
    setTargets(list) { targets = list; moveDrones(); },
    clear() {
      tracers.count = 0;
      for (const p of puffs) { p.left = 0; p.sprite.visible = false; }
      targets = [];
      moveDrones();
    },
    update(dt) {
      if (targets.length) moveDrones();
      for (const p of puffs) {
        if (p.left <= 0) continue;
        p.left -= dt;
        if (p.left <= 0) { p.sprite.visible = false; continue; }
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y += (p.vy + p.rise) * dt;
        p.sprite.position.z += p.vz * dt;
        p.size = Math.max(0.05, p.size + p.grow * dt);
        p.sprite.scale.setScalar(p.size);
        p.sprite.material.opacity = p.fade * Math.min(1, (p.left / p.life) * 1.6);
      }
    },
  };
}
