// Puts the picture together: the city, the planes, the rings and a calm camera
// behind each plane that keeps the horizon steady. With two players, the screen
// is split in two, one camera on each side.
import * as THREE from 'three';
import { AIRFIELD, WATER, ground } from './city.js';
import { makeGround, paintGround, SIZE as GROUND } from './ground.js';
import { makeMoving } from './moving.js';
import { createPlane, planeModel } from './plane.js';
import { makeScenery, uScreen } from './scenery.js';
import { air, createWorld, makeWater, many, matte } from './world.js';

const { PI, atan2, cos, exp, hypot, min, sin } = Math;
const wrap = (a) => atan2(sin(a), cos(a));
const CONFETTI = [0xe2574c, 0xf2b632, 0x4fa3c7, 0x5ba88a, 0x8a6bbd, 0xffffff];

export function createView(renderer, city, { reduced = false } = {}) {
  const { scene, dome, setTime } = createWorld();
  const camera = new THREE.PerspectiveCamera(60, 1, 1.2, 9500);
  const camera2 = new THREE.PerspectiveCamera(60, 1, 1.2, 9500);

  const detail = min(4096, renderer.capabilities.maxTextureSize);
  const picture = paintGround(city, detail);
  scene.add(makeGround(city, picture.el, min(8, renderer.capabilities.getMaxAnisotropy())));
  scene.add(makeWater(picture.near, GROUND));
  const scenery = makeScenery(city);
  const moving = makeMoving(city, scenery.track);
  scene.add(scenery.all, moving.all);

  const toy = createPlane(scene, reduced);
  const rival = createPlane(scene, reduced, { paint: 0x1f5fc4 }); // the other plane in a fight
  rival.show(false);
  // Two more of them are parked on the little airfield.
  const parked = many(new THREE.BufferGeometry(), matte({ vertexColors: true }), [-30, 25, 95], (o, z) => { o.position.set(AIRFIELD.x - 34, 2.7, z); o.rotation.y = -PI / 2 + z * 0.004; });
  planeModel().then((shapes) => { parked.geometry = shapes.parked; }, () => {});
  scene.add(parked);

  // Rings: golden, and they pop when you fly through.
  const pops = city.rings.map(() => 0);
  let done = new Set();
  const rings = many(new THREE.TorusGeometry(13, 0.85, 8, 40), matte({ color: 0xffc21f }, { glow: 'totalEmissiveRadiance += vec3(1.0, 0.62, 0.08) * (0.42 + 0.1 * sin(uTime * 3.0) + uNight * 0.5);' }), city.rings, (o, ring, i) => {
    o.position.set(ring.x, ring.y, ring.z);
    o.rotation.y = (-ring.way * PI) / 180;
    const t = pops[i];
    o.scale.setScalar(t <= 0 ? 1 : Math.max(0.0001, t < 0.3 ? 1 + t * 1.4 : 1.42 * (1 - (t - 0.3) / 0.7)));
  });
  scene.add(rings);

  // --- The cameras ---
  function makeChase(camera) {
    const at = new THREE.Vector3(), aim = new THREE.Vector3(), eye = new THREE.Vector3();
    let heading = 0, climb = 0, lean = 0, near = 1, fresh = true, orbit = 0.6;

    function follow(flight, dt) {
      if (fresh) at.set(flight.x, flight.y, flight.z);
      const toward = (rate) => (fresh ? 1 : 1 - exp(-rate * dt));
      at.x += (flight.x - at.x) * toward(9);
      at.y += (flight.y - at.y) * toward(7);
      at.z += (flight.z - at.z) * toward(9);
      heading = wrap(heading + wrap(flight.heading - heading) * toward(reduced ? 2.6 : 3.4));
      climb += (flight.climb - climb) * toward(2.6);
      lean += ((reduced ? 0 : flight.bank * 0.1 * (PI / 180)) - lean) * toward(2.5);

      const back = 23, up = 7.5 - sin(climb) * back * 0.55;
      eye.set(at.x - sin(heading) * back, at.y + up, at.z + cos(heading) * back);
      eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 3, WATER + 2);
      // Come closer rather than look through a building.
      const free = city.solids.free(flight, eye, 1.6);
      near += (free - near) * (free < near ? 1 : toward(1.8));
      camera.position.set(flight.x, flight.y + 3 * (1 - near), flight.z).lerp(eye, Math.max(0.2, near));
      aim.set(at.x + sin(heading) * 26, at.y + 2.6 + sin(climb) * 13, at.z - cos(heading) * 26);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim);
      camera.rotateZ(-lean);
      const wide = 60 + (reduced ? 0 : flight.boost * 9);
      if (Math.abs(camera.fov - wide) > 0.01) { camera.fov = wide; camera.updateProjectionMatrix(); }
      fresh = false;
    }

    // Behind the menu, the camera goes slowly around the plane.
    function circle(flight, dt) {
      orbit += reduced ? 0 : dt * 0.05;
      const a = orbit - flight.heading;
      camera.position.set(flight.x + sin(a) * 44, flight.y + 15, flight.z + cos(a) * 44);
      camera.up.set(0, 1, 0);
      camera.lookAt(flight.x, flight.y - 9, flight.z);
      fresh = true;
    }
    return { camera, follow, circle, jump() { fresh = true; } };
  }
  const chase = makeChase(camera);
  const chase2 = makeChase(camera2);
  let split = false, width = 1, height = 1, spray = 0;

  return {
    scene,
    camera,
    camera2,
    setTime,
    rival,
    me: toy,
    bits: toy.bits,
    get night() { return air.uNight.value; },
    get split() { return split; },
    picture: picture.el, // the ground, for the small map
    resize(w, h) {
      width = w;
      height = h;
      for (const cam of [camera, camera2]) {
        cam.aspect = (split ? w / 2 : w) / h;
        cam.updateProjectionMatrix();
      }
      uScreen.value = h * renderer.getPixelRatio();
    },
    // Two players: each gets half of the screen.
    setSplit(on) {
      if (split === on) return;
      split = on;
      this.resize(width, height);
    },
    // The part of the screen, in CSS pixels, that `cam` is drawn in.
    area(cam) {
      if (!split) return { x: 0, y: 0, w: width, h: height };
      return { x: cam === camera2 ? width / 2 : 0, y: 0, w: width / 2, h: height };
    },
    render() {
      if (!split) {
        dome.position.copy(camera.position);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
        renderer.render(scene, camera);
        return;
      }
      renderer.setScissorTest(true);
      for (const cam of [camera, camera2]) {
        const { x, w, h } = this.area(cam);
        dome.position.copy(cam.position);
        renderer.setViewport(x, 0, w, h);
        renderer.setScissor(x, 0, w, h);
        renderer.render(scene, cam);
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
    },
    // The second player's camera.
    follow2(flight, dt, menu) { if (menu) chase2.circle(flight, dt); else chase2.follow(flight, dt); },
    // Gives back the memory on the graphics card while other games play. Everything
    // stays here, so three.js sends it again the next time the city is drawn.
    free() {
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.isInstancedMesh) o.dispose();
        for (const m of [o.material ?? []].flat()) {
          for (const value of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map((u) => u.value)]) if (value?.isTexture) value.dispose();
          m.dispose();
        }
        if (o.shadow?.map) {
          o.shadow.map.depthTexture?.dispose();
          o.shadow.dispose();
          o.shadow.map = o.shadow.mapPass = null;
          o.shadow.needsUpdate = true;
        }
      });
    },
    // The plane was put somewhere else, so don't slide over there.
    jump() { chase.jump(); chase2.jump(); for (const t of [...toy.trails, ...rival.trails]) t.clear(); },
    bump({ x, y, z, what }) {
      toy.wobble();
      toy.bits.burst(x, y, z, CONFETTI, reduced ? 12 : 26, 15);
      if (what === 'balloon') moving.boop(new THREE.Vector3(x, y, z));
    },
    sparkle(flight) {
      const along = { x: sin(flight.heading) * flight.speed * 1.5, z: -cos(flight.heading) * flight.speed * 1.5 };
      toy.bits.burst(flight.x, flight.y, flight.z, [0xffd75e, 0xfff3c4], 16, 14, along);
    },
    // `look` is what the camera follows, when not the plane.
    update(flight, dt, menu, look = flight) {
      air.uTime.value = flight.time;
      if (done !== flight.rings) { done = flight.rings; pops.fill(0); rings.userData.move(); }
      let popping = false;
      for (const i of done) if (pops[i] < 1) { pops[i] = min(1, pops[i] + dt * 2.4); popping = true; }
      if (popping) rings.userData.move();

      // Drops of water behind the plane when it skims the river.
      const high = flight.y - WATER;
      if (!menu && high < 10 && ground(flight.x, flight.z) < WATER) {
        spray += dt * (reduced ? 15 : 70);
        for (; spray > 1; spray--) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const out = side * (1.5 + Math.random() * 2);
          toy.bits.add({ x: flight.x + cos(flight.heading) * out, y: WATER + 0.3, z: flight.z + sin(flight.heading) * out, vx: cos(flight.heading) * side * 6 + sin(flight.heading) * 18, vy: 5 + Math.random() * 6, vz: sin(flight.heading) * side * 6 - cos(flight.heading) * 18, size: 0.12 + Math.random() * 0.2, fall: 17, spin: 5, left: 0.6 + Math.random() * 0.3 }, 0xe9f8fb);
        }
      }
      const now = new Date();
      for (const [hour, minute] of scenery.hands) {
        minute.rotation.z = (-now.getMinutes() / 60) * PI * 2;
        hour.rotation.z = (-(now.getHours() % 12) / 12 - now.getMinutes() / 720) * PI * 2;
      }
      moving.update(dt, flight);
      toy.update(flight, dt, air.uNight.value);
      if (menu) chase.circle(look, dt);
      else chase.follow(look, dt);
      dome.position.copy(camera.position);
    },
  };
}
