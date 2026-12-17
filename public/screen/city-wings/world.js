// The light and the air: day, sunset and night, the sky, and the haze that hides
// the end of the world. Every material in the city goes through `paint`.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER } from './city.js';

const { Color, Vector3 } = THREE;
const c = (hex) => new Color(hex);
const way = (x, y, z) => new Vector3(x, y, z).normalize();

const DAY = { sun: way(0.5, 0.72, 0.42), zenith: c(0x2f86d4), horizon: c(0xc9e6f2), glow: c(0x4a4434), above: c(0xe2f1ff), below: c(0x9fae92), soft: 1.75, light: c(0xfff0d4), hard: 2.5, deep: c(0x14698f), shallow: c(0x3fb0b4), night: 0 };
const SUNSET = { sun: way(-0.86, 0.23, -0.44), zenith: c(0x4c5fa6), horizon: c(0xf7b88c), glow: c(0xd8602a), above: c(0xcdb2d2), below: c(0x9a7468), soft: 1.4, light: c(0xffa05c), hard: 2.7, deep: c(0x35507f), shallow: c(0x8b8199), night: 0.5 };
const NIGHT = { sun: way(0.34, 0.6, -0.72), zenith: c(0x0a1433), horizon: c(0x31487c), glow: c(0x141d33), above: c(0x5f7cc4), below: c(0x2c3355), soft: 0.95, light: c(0xa9c0ff), hard: 0.75, deep: c(0x0c1d3d), shallow: c(0x1b3f66), night: 1 };
const SUNRISE = { ...SUNSET, sun: way(0.86, 0.23, -0.44), horizon: c(0xf9c9a6), glow: c(0xc97a4c) };
const PARTS = [DAY, SUNSET, NIGHT, SUNRISE];
export const TIMES = { day: 0, sunset: 1, night: 2 }; // in between is fine too, up to 4, which is day again

// Shared by everything that is drawn.
export const air = {
  uTime: { value: 0 }, uNight: { value: 0 }, uFar: { value: 3300 },
  uSun: { value: DAY.sun.clone() }, uZenith: { value: c(0) }, uHorizon: { value: c(0) }, uGlow: { value: c(0) },
  uDeep: { value: c(0) }, uShallow: { value: c(0) }, uLight: { value: c(0) },
};

const SKY = /* glsl */`
  uniform vec3 uSun, uZenith, uHorizon, uGlow, uLight;
  uniform float uNight, uFar, uTime;
  vec3 skyColor(vec3 dir) {
    float up = max(dir.y, 0.0);
    vec3 col = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.4));
    float near = max(dot(normalize(vec3(dir.x, up * 0.8, dir.z)), uSun), 0.0);
    return col + uGlow * (pow(near, 5.0) * 0.55 + pow(near, 40.0) * 0.5);
  }
  vec3 haze(vec3 col, vec3 ray) {
    float d = length(ray);
    vec3 dir = ray / d;
    return mix(skyColor(vec3(dir.x, max(dir.y, 0.0), dir.z)), col, exp(-pow(d / uFar, 1.7)));
  }`;

// Adds the haze to one of three's own materials, and extra shader code if wanted.
export function paint(material, { vertexTop = '', vertex = '', top = '', color = '', glow = '', end = '', uniforms = {} } = {}) {
  material.fog = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRay;\nvarying vec3 vAt;\nuniform float uTime, uNight;\n${vertexTop}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 at = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vAt = (modelMatrix * at).xyz;
        vRay = vAt - cameraPosition;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRay;\nvarying vec3 vAt;\n${SKY}\n${top}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('#include <tonemapping_fragment>', `${end}\ngl_FragColor.rgb = haze(gl_FragColor.rgb, vRay);\n#include <tonemapping_fragment>`);
  };
  // Two materials may only share a program if their extra code is the same.
  const key = vertexTop + vertex + top + color + glow + end;
  material.customProgramCacheKey = () => key;
  return material;
}
export const matte = (options, extra) => paint(new THREE.MeshLambertMaterial(options), extra);

// Colored shapes glued together into one, so they are drawn in one go.
// parts: [geometry, color, x, y, z, turn around x, y, z].
export function glue(parts) {
  return mergeGeometries(parts.map(([geometry, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new Vector3(1, 1, 1)));
    const { r, g: green, b } = c(color);
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => [r, green, b][i % 3])), 3));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    return g;
  }));
}

// Many copies of one shape. `place(object, item, i)` puts one in its spot.
const dummy = new THREE.Object3D();
export function many(geometry, material, items, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.frustumCulled = false;
  mesh.userData.move = (list = items) => {
    list.forEach((item, i) => {
      dummy.position.set(0, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      place(dummy, item, i);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.userData.move();
  return mesh;
}

export function createWorld() {
  const scene = new THREE.Scene();
  const soft = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  // The city stands still, so its shadows are drawn once and then kept.
  sun.shadow.autoUpdate = false;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.normalBias = 0.9;
  sun.shadow.bias = -0.0006;
  Object.assign(sun.shadow.camera, { left: -1150, right: 1150, top: 1150, bottom: -1150, near: 100, far: 5200 });
  scene.add(soft, sun, sun.target);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: air,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`varying vec3 vDir; ${SKY}
      float spot(vec3 p) { return fract(sin(dot(p, vec3(12.9, 78.2, 37.7))) * 43758.5); }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 col = skyColor(dir);
        float near = dot(dir, uSun);
        float moon = step(0.75, uNight);
        col += mix(uLight, vec3(0.95, 0.97, 1.0), moon) * smoothstep(mix(0.9991, 0.9994, moon), 0.9996, near) * step(0.02, dir.y);
        vec3 cell = floor(dir * 130.0);
        float star = step(0.991, spot(cell)) * smoothstep(0.5, 0.05, length(fract(dir * 130.0) - 0.5));
        col += star * smoothstep(0.6, 1.0, uNight) * smoothstep(0.03, 0.3, dir.y) * (0.5 + 0.4 * sin(uTime * 1.5 + spot(cell + 3.0) * 40.0));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  let drawnFor = new Vector3(9, 9, 9);
  // t: 0 day, 1 sunset, 2 night, 3 sunrise, 4 day again.
  function setTime(t) {
    const i = Math.floor(t) % 4;
    const f = t - Math.floor(t);
    const [a, b] = [PARTS[i], PARTS[(i + 1) % 4]];
    for (const [name, key] of [['uZenith', 'zenith'], ['uHorizon', 'horizon'], ['uGlow', 'glow'], ['uDeep', 'deep'], ['uShallow', 'shallow'], ['uLight', 'light']]) air[name].value.lerpColors(a[key], b[key], f);
    const mix = (key) => a[key] + (b[key] - a[key]) * f;
    air.uNight.value = mix('night');
    soft.color.lerpColors(a.above, b.above, f);
    soft.groundColor.lerpColors(a.below, b.below, f);
    soft.intensity = mix('soft');
    sun.color.copy(air.uLight.value);
    sun.intensity = mix('hard');
    if (a === NIGHT || b === NIGHT) { // the sun goes down before the moon comes up
      air.uSun.value.copy(f < 0.5 ? a.sun : b.sun);
      sun.intensity *= Math.abs(f * 2 - 1);
    } else air.uSun.value.lerpVectors(a.sun, b.sun, f).normalize();
    sun.position.copy(air.uSun.value).multiplyScalar(2400);
    if (drawnFor.angleTo(air.uSun.value) > 0.004) { drawnFor.copy(air.uSun.value); sun.shadow.needsUpdate = true; }
  }
  setTime(0);

  return { scene, dome, setTime };
}

// The sea and the river. `near` is a picture of how close the land is.
export function makeWater(near, size) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(9000, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...air, uNear: { value: near }, uSize: { value: size } },
    vertexShader: 'varying vec3 vAt; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vAt = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: /* glsl */`varying vec3 vAt; uniform sampler2D uNear; uniform float uSize; uniform vec3 uDeep, uShallow; ${SKY}
      void main() {
        vec3 ray = vAt - cameraPosition;
        float d = length(ray);
        vec3 v = ray / d;
        vec2 p = vAt.xz;
        vec2 slope = vec2(0.0);
        float calm = 1.0 / (1.0 + d * 0.004); // waves too small to see from afar would only flicker
        slope += vec2(cos(p.x * 0.11 + p.y * 0.05 + sin(p.y * 0.021) * 3.0 + uTime * 0.9), cos(p.y * 0.13 - p.x * 0.04 + sin(p.x * 0.017) * 3.0 + uTime * 0.8)) * 0.04 * exp(-d / 420.0);
        slope += vec2(cos(p.x * 0.37 - p.y * 0.21 - uTime * 1.5), cos(p.y * 0.41 + p.x * 0.17 + uTime * 1.3)) * 0.05 * calm;
        slope += vec2(cos(p.x * 1.1 + p.y * 0.7 + uTime * 2.1), cos(p.y * 1.3 - p.x * 0.6 - uTime * 2.4)) * 0.06 * calm * calm;
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
        vec2 uv = p / uSize + 0.5;
        float land = uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 ? texture2D(uNear, vec2(uv.x, uv.y)).r : 0.0;
        vec3 body = mix(uDeep, uShallow, land * 0.8);
        float edge = pow(1.0 - max(dot(-v, n), 0.0), 4.0);
        vec3 back = reflect(v, n);
        back.y = abs(back.y);
        vec3 col = mix(body, skyColor(normalize(back)), 0.06 + 0.62 * edge);
        col += uLight * pow(max(dot(back, uSun), 0.0), 220.0) * 0.9;
        // At night the lights of the city lie on the water,
        // in long streaks that point at the one who looks.
        float side = atan(ray.x, -ray.z) * 46.0 + slope.x * 3.0;
        float streak = 0.5 + 0.28 * sin(side) + 0.22 * sin(side * 2.37 + 1.0 + slope.y * 6.0);
        streak *= streak * (0.8 + 2.5 * slope.y);
        float city = smoothstep(1050.0, 700.0, max(abs(p.x), abs(p.y)));
        col += vec3(1.0, 0.62, 0.28) * smoothstep(0.3, 1.0, land) * city * streak * smoothstep(0.35, 1.0, uNight) * 0.34;
        float foam = smoothstep(0.955, 0.995, land + 0.02 * sin(uTime * 0.8 + p.x * 0.15 + p.y * 0.11)) * 0.3;
        col = mix(col, uHorizon * 0.5 + 0.5 * (1.0 - uNight * 0.7), foam);
        gl_FragColor = vec4(haze(col, ray), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.position.y = WATER;
  mesh.frustumCulled = false;
  return mesh;
}
