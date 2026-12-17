// Who moves in Full Tray: the waiter, and everybody who gets in his way.
import * as THREE from 'three';
import { makePerson, paint, solid } from './full-tray-room.js';
import { makeThing } from './full-tray-things.js';
import { WARN } from './full-tray.js';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const ease = (t) => t * t * (3 - 2 * t);
const rod = (top, bottom, h, sides = 18) => new THREE.CylinderGeometry(top, bottom, h, sides);
const ball = (r) => new THREE.SphereGeometry(r, 18, 12);
const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 4, 12);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Where the cook holds what he is about to put on the tray.
export const HANDS = new THREE.Vector3(0, 1.12, -0.36);

// Puts something on the walk, or this far to the right of it.
export function place(object, at, side = 0, y = 0) {
  object.position.set(at.x + Math.cos(at.facing) * side, y, -(at.y - Math.sin(at.facing) * side));
}

// The player's waiter, seen from behind. His right hand follows the tray.
export function makeWaiter() {
  const person = makePerson({ shirt: 0x2b3a45, legs: 0x22262b, hair: 0x3a2a20, skin: 0xe0a984, size: 0.88 });
  const { group } = person;
  const white = 0xf7f7f4;
  const sleeve = new THREE.MeshStandardMaterial({ color: white, roughness: 0.8 });
  const add = (shape, material) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  // His left arm is behind his back with a towel. Then a collar and the bow of his apron.
  add(solid([
    [pill(0.068, 0.26).rotateZ(-0.22), white, -0.205, 1.08, 0], [pill(0.06, 0.16).rotateX(-0.9).rotateZ(0.9), white, -0.2, 0.89, 0.12],
    [ball(0.055), 0xffffff, -0.1, 0.9, 0.2], [box(0.16, 0.3, 0.015), 0xffffff, -0.1, 0.74, 0.235], [box(0.16, 0.025, 0.017), 0xe2574c, -0.1, 0.62, 0.235],
    [ball(0.075), white, 0.2, 1.19, 0], [rod(0.085, 0.1, 0.05), white, 0, 1.27, 0], [rod(0.178, 0.186, 0.05), white, 0, 0.88],
    [ball(0.05).scale(1.3, 0.8, 0.4), white, 0.09, 0.885, 0.185], [ball(0.05).scale(1.3, 0.8, 0.4), white, 0.01, 0.885, 0.185],
    [pill(0.012, 0.14).rotateZ(0.2), white, 0.09, 0.79, 0.19], [pill(0.012, 0.14).rotateZ(-0.2), white, 0.03, 0.79, 0.19],
  ]), paint);
  const arms = [add(rod(0.055, 0.062, 1), sleeve), add(rod(0.045, 0.055, 1), sleeve)];
  const elbow = add(ball(0.056), sleeve);
  const hand = add(solid([
    [ball(0.058).scale(1.3, 0.5, 1.3), 0xffffff],
    ...[-0.04, 0, 0.04].map((x) => [pill(0.014, 0.07).rotateX(Math.PI / 2), 0xffffff, x, 0.012, -0.07]),
  ]), paint);
  const shoulder = new THREE.Vector3(0.2, 1.19, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const bone = (mesh, from, to) => {
    const way = to.clone().sub(from);
    mesh.position.copy(from).addScaledVector(way, 0.5);
    mesh.scale.y = way.length();
    mesh.quaternion.setFromUnitVectors(up, way.normalize());
  };
  return {
    ...person,
    // Takes where the hand goes and how the tray is turned.
    reach(to, turned) {
      hand.position.copy(to);
      hand.quaternion.copy(turned);
      elbow.position.copy(shoulder).lerp(to, 0.45).add(new THREE.Vector3(0.02, -0.14, 0.02));
      bone(arms[0], shoulder, elbow.position);
      bone(arms[1], elbow.position, to);
    },
  };
}

// --- Trouble ------------------------------------------------------------------

// A guest who stands with his back to the walk, and steps back at the wrong moment.
function makeBump(trouble, count) {
  const looks = [{ shirt: 0x8a6bb8, hair: 0x9aa1a6, style: 2 }, { shirt: 0xf2b04a, hair: 0x2b2b30, skin: 0x8a5a3c }, { shirt: 0x3f9c74, hair: 0xa4462e, style: 1 }];
  const person = makePerson({ ...looks[count % looks.length], size: 1.04 });
  return {
    group: person.group,
    move({ walk, until, met, now }) {
      const at = walk.at(trouble.at + 0.25);
      const back = trouble.state === 'met' ? 1 - ease(clamp((met - 0.2) / 0.9, 0, 1)) : ease(clamp(1 - until / 0.45, 0, 1));
      place(person.group, at, trouble.side * (0.98 - back * 0.36));
      const turned = ease(clamp((met - 0.15) / 0.4, 0, 1)); // then he sees what he did
      person.group.rotation.y = -at.facing - trouble.side * Math.PI / 2 * (1 - turned * 1.8);
      person.stride(back > 0.02 && back < 0.98 ? Math.sin(now / 70) * 0.4 : 0);
      person.head.rotation.y = Math.sin(now / 500) * 0.2 * (1 - turned);
    },
  };
}

// A dog that got away with some sausages.
function makeDog(trouble) {
  const group = new THREE.Group();
  const fur = 0xc98a4b;
  const dark = 0x6b4226;
  const body = new THREE.Mesh(solid([
    [pill(0.11, 0.3).rotateX(Math.PI / 2), fur, 0, 0.3], [ball(0.12), fur, 0, 0.46, -0.28],
    [pill(0.05, 0.07).rotateX(Math.PI / 2), 0xe8c79a, 0, 0.43, -0.4], [ball(0.024), 0x1c1c22, 0, 0.45, -0.47],
    [pill(0.035, 0.09).rotateZ(-0.4), dark, -0.12, 0.44, -0.25], [pill(0.035, 0.09).rotateZ(0.4), dark, 0.12, 0.44, -0.25],
    [ball(0.016), 0x1c1c22, -0.05, 0.5, -0.385], [ball(0.016), 0x1c1c22, 0.05, 0.5, -0.385],
    [pill(0.022, 0.18).rotateX(0.7), dark, 0, 0.46, 0.3], [rod(0.09, 0.09, 0.03).rotateX(1.1), 0xe2574c, 0, 0.385, -0.21],
    ...[0, 1, 2, 3].map((i) => [pill(0.026, 0.08).rotateZ(Math.PI / 2 - 0.3 * (i - 1.5)), 0xb5452f, (i - 1.5) * 0.12, 0.37 - Math.abs(i - 1.5) * 0.05, -0.44]),
  ]), paint);
  body.castShadow = true;
  group.add(body);
  const legs = [[-0.07, -0.16], [0.07, -0.16], [-0.07, 0.16], [0.07, 0.16]].map(([x, z]) => {
    const leg = new THREE.Mesh(solid([[pill(0.03, 0.2), fur, 0, -0.12]]), paint);
    leg.position.set(x, 0.27, z);
    leg.castShadow = true;
    group.add(leg);
    return leg;
  });
  group.scale.setScalar(1.25);
  return {
    group,
    move({ walk, time, now }) {
      const at = walk.at(trouble.at + 2.5);
      const along = (WARN - 0.1 - time) * 2.7;
      group.visible = time > 0 && along > -9;
      place(group, at, trouble.side * along, Math.abs(Math.sin(now / 45)) * 0.09);
      group.rotation.y = -at.facing + trouble.side * Math.PI / 2;
      legs.forEach((leg, i) => { leg.rotation.x = Math.sin(now / 45 + (i < 2 ? 0 : 2.2) + (i % 2) * 0.5) * 0.9; });
    },
  };
}

// A child with a balloon, running the other way.
function makeChild(trouble) {
  const person = makePerson({ shirt: 0xffc53d, hair: 0x8a5a33, legs: 0x3d6fb0, size: 0.68, style: 1 });
  const balloon = new THREE.Mesh(
    solid([[ball(0.22).scale(1, 1.2, 1), 0xe2574c, 0.2, 2.35], [rod(0.005, 0.005, 1.1, 4).rotateZ(0.06), 0xffffff, 0.22, 1.6]]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 }),
  );
  person.group.add(balloon);
  return {
    group: person.group,
    move({ walk, time, now }) {
      const forward = trouble.at + 1.1 + (WARN - time) * 2.3;
      const at = walk.at(forward);
      person.group.visible = time > 0 && time < 4;
      place(person.group, at, trouble.side * 0.5, Math.abs(Math.sin(now / 90)) * 0.05);
      person.group.rotation.y = -at.facing + Math.PI;
      person.stride(Math.sin(now / 90) * 0.8);
      balloon.rotation.set(-0.25, 0, Math.sin(now / 300) * 0.1);
    },
  };
}

// A cook who has one more thing for this table.
function makeCook(trouble) {
  const person = makePerson({ shirt: 0xffffff, legs: 0x56707d, hair: 0x4a3527, size: 1.02 });
  const carried = makeThing(trouble.kind);
  carried.position.copy(HANDS);
  person.group.add(carried, new THREE.Mesh(solid([
    [rod(0.15, 0.135, 0.15), 0xffffff, 0, 1.64], [ball(0.17).scale(1, 0.5, 1), 0xffffff, 0, 1.73], [rod(0.1, 0.06, 0.07), 0xe2574c, 0, 1.26],
    ...[-0.13, 0.13].map((x) => [pill(0.045, 0.28).rotateX(Math.PI / 2 - 0.15), 0xffffff, x, 1.08, -0.2]),
  ]), paint));
  return {
    group: person.group,
    move({ walk }) {
      const at = walk.at(trouble.at + 0.3);
      place(person.group, at, trouble.side * 0.95);
      person.group.rotation.y = -at.facing + trouble.side * Math.PI / 2;
      carried.visible = trouble.state !== 'met';
    },
  };
}

const MAKERS = { bump: makeBump, dog: makeDog, child: makeChild, add: makeCook };

export function makeActor(trouble, count) {
  const actor = MAKERS[trouble.what](trouble, count);
  let time = 0; // since the warning
  let met = 0;
  return {
    trouble,
    group: actor.group,
    update(game, dt, now) {
      const going = game.state !== 'check' && game.state !== 'count' && game.state !== 'idle';
      if (going && trouble.state !== 'ahead') time += dt;
      if (going && trouble.state === 'met') met += dt;
      actor.move({ walk: game.walk, time, met, now, until: (trouble.at - game.went) / Math.max(0.3, game.speed) });
    },
  };
}
