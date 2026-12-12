// Draws the tennis game. The rules live in tennis.js.
import * as THREE from 'three';
import { COURT } from './tennis.js';

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function makeRacket() {
  // Same axes as the phone: handle along y, strings facing z.
  const racket = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.5, 12), mat(0x24414f));
  handle.position.y = 0.15;
  const head = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.035, 10, 36), mat(0xe2574c));
  head.scale.y = 1.25;
  head.position.y = 0.75;
  const strings = new THREE.Mesh(new THREE.CircleGeometry(0.28, 30), mat(0xffffff, { transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  strings.scale.y = 1.25;
  strings.position.y = 0.75;
  racket.add(handle, head, strings);
  return racket;
}

function makePlayer(shirt, hair) {
  const group = new THREE.Group();
  const add = (geometry, material, x, y, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  const skin = mat(0xe8b48c);
  add(new THREE.CapsuleGeometry(0.1, 0.4, 4, 10), mat(0x2d4b5a), -0.15, 0.32);
  add(new THREE.CapsuleGeometry(0.1, 0.4, 4, 10), mat(0x2d4b5a), 0.15, 0.32);
  add(new THREE.CapsuleGeometry(0.27, 0.42, 6, 16), mat(shirt), 0, 0.95);
  add(new THREE.SphereGeometry(0.27, 24, 18), skin, 0, 1.65);
  add(new THREE.SphereGeometry(0.285, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(hair), 0, 1.68);
  add(new THREE.SphereGeometry(0.09, 12, 10), skin, -0.42, 0.9);
  const hand = add(new THREE.SphereGeometry(0.1, 12, 10), skin, 0.5, 1.0, -0.1);
  const racket = makeRacket();
  racket.traverse((o) => { o.castShadow = true; });
  hand.add(racket);
  return { group, racket };
}

export function createTennisView() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd6ea);
  scene.fog = new THREE.Fog(0x9fd6ea, 35, 80);
  const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 120);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6f9c7c, 2));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
  sun.position.set(-7, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 15, bottom: -15, far: 40 });
  scene.add(sun);

  const flat = (w, d, color, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(color));
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const { half } = COURT;
  const end = 10;
  flat(160, 160, 0x7dbb6c, 0, -0.02, 0);
  flat(half * 2 + 5, end * 2 + 6, 0x2f7f62, 0, 0, 0);
  flat(half * 2, end * 2, 0x3f9c74, 0, 0.01, 0);
  for (const x of [-half, half]) flat(0.09, end * 2, 0xffffff, x, 0.02, 0);
  for (const z of [-end, -5, 5, end]) flat(half * 2, 0.09, 0xffffff, 0, 0.02, z);
  flat(0.09, 10, 0xffffff, 0, 0.02, 0);

  const net = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 1, COURT.net), mat(0x24414f, { transparent: true, opacity: 0.45, side: THREE.DoubleSide }));
  net.position.y = COURT.net / 2;
  const tape = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 1, 0.09, 0.05), mat(0xffffff));
  tape.position.y = COURT.net;
  scene.add(net, tape);

  for (let i = 0; i < 16; i++) {
    const height = 3 + ((i * 7) % 5) * 0.6;
    const tree = new THREE.Mesh(new THREE.ConeGeometry(1.5, height, 9), mat(i % 2 ? 0x4c9460 : 0x5aa56a));
    tree.position.set(-22 + i * 3, height / 2, -19 - ((i * 5) % 4));
    scene.add(tree);
  }

  const you = makePlayer(0x0a8fb8, 0x4a3527);
  const cpu = makePlayer(0xe2874c, 0x2b2b30);
  cpu.group.rotation.y = Math.PI;
  scene.add(you.group, cpu.group);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), mat(0xe3ee4e, { emissive: 0x6d7410 }));
  ball.castShadow = true;
  scene.add(ball);

  // Shrinks onto the ball's arrival point: swing when it closes.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.02, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
  scene.add(ring);

  let cameraX = 0;
  let cpuSwing = 0;

  return {
    scene,
    camera,
    cpuHit() { cpuSwing = 1; },
    update(game, quaternion, dt) {
      you.group.position.set(game.playerX, 0, COURT.playerZ + 0.3);
      you.racket.quaternion.fromArray(quaternion);

      cpu.group.position.set(game.cpuX, 0, COURT.cpuZ - 0.3);
      cpuSwing = Math.max(0, cpuSwing - dt * 3);
      cpu.racket.rotation.set(-0.5 - Math.sin(cpuSwing * Math.PI) * 1.3, 0, -0.5);

      const at = game.ball();
      ball.visible = !!at;
      if (at) ball.position.set(at.x, at.y + 0.13, at.z);

      const left = game.timeToHit();
      ring.visible = left !== null && left > -0.05 && left < 0.9 && !game.leg.whiffed;
      if (ring.visible) {
        ring.position.set(game.leg.to, 1.13, COURT.playerZ);
        ring.scale.setScalar(1 + Math.max(0, left) * 4.5);
        ring.material.opacity = 1 - Math.max(0, left) * 0.8;
        ring.material.color.setHex(left < 0.12 ? 0xffe14a : 0xffffff);
      }

      cameraX += (game.playerX * 0.45 - cameraX) * (1 - Math.exp(-dt * 4));
      camera.position.set(cameraX, 4.1, 16.2);
      camera.lookAt(cameraX * 0.6, 1.1, 0);
    },
  };
}
