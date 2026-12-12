// The 3D remote that copies the phone's movement.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createLabView() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 4.6, 8.4);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb6c0, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-3, 7, 4);
  scene.add(sun);

  // Built in the phone's own axes: x right, y top edge, z out of the screen.
  // Shows the keys of the remote page; they light up when pressed.
  const remote = new THREE.Group();
  const block = (w, h, d, color, x, y, z, radius) => {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, radius), new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    mesh.position.set(x, y, z);
    remote.add(mesh);
    return mesh;
  };
  block(2.3, 4.7, 0.3, 0x34444d, 0, 0, 0, 0.13);
  block(2.14, 4.54, 0.06, 0x11181c, 0, 0, 0.14, 0.02);

  const key = (w, h, x, y, color = 0x45565f) => Object.assign(block(w, h, 0.07, color, x, y, 0.19, 0.03), { idle: color });
  const keys = {
    pause: key(0.36, 0.28, -0.8, 1.95),
    home: key(0.36, 0.28, -0.4, 1.95),
    minus: key(0.36, 0.28, 0, 1.95),
    plus: key(0.36, 0.28, 0.4, 1.95),
    a: key(1.96, 2.65, 0, 0.3, 0x24698a),
    center: key(1.18, 0.62, -0.39, -1.5, 0x0a8fb8),
    b: key(0.7, 0.62, 0.63, -1.5),
  };
  key(0.36, 0.28, 0.8, 1.95); // left or right hand
  scene.add(remote);

  return {
    scene,
    camera,
    update(quaternion, held) {
      remote.quaternion.fromArray(quaternion);
      for (const [name, mesh] of Object.entries(keys)) {
        const down = held.has(name);
        mesh.position.z = down ? 0.16 : 0.19;
        mesh.material.color.setHex(down ? 0xffb02e : mesh.idle);
      }
    },
  };
}
