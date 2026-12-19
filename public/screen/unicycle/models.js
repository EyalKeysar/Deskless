// One Wheel's models: the unicycle and the things in the plaza, made with a model
// generator and saved as .glb files in ./models. Each is one shape with its colours
// in its corners (no pictures), +y up, in meters, standing on its middle.
//
// They load once, the first time the plaza is built, and stay for the next time.
// Until they are here (or if they never come) view.js draws its own simple shapes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const MODELS = ['wheel', 'frame', 'tree', 'bench', 'lamp', 'fountain', 'planter', 'kiosk', 'cone'];

// One model's shape: every mesh in it, put where it stands and glued into one,
// with only what the plaza's materials use (where, which way, what colour).
function shapeOf(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.color) { // a mesh without corner colours: its material's colour everywhere
      const c = mesh.material?.color ?? new THREE.Color(0xffffff);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  });
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  const indexed = parts.some((g) => g.index);
  return mergeGeometries(indexed ? parts.map((g) => (g.index ? g : g.setIndex([...Array(g.attributes.position.count).keys()]))) : parts);
}

// A rougher copy of a shape for far away: corners closer than `cell` meters are
// merged into one (their colours mixed), and the triangles that shrink away are
// dropped. The plaza's materials shade each triangle flat, so the normals hardly matter.
export function coarse(shape, cell) {
  const p = shape.attributes.position, c = shape.attributes.color;
  const index = shape.index ? shape.index.array : Array.from({ length: p.count }, (_, i) => i);
  const cells = new Map(), into = new Int32Array(p.count), sums = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}`;
    let at = cells.get(key);
    if (at === undefined) { at = sums.length; cells.set(key, at); sums.push([0, 0, 0, 0, 0, 0, 0]); }
    const s = sums[at];
    s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i);
    if (c) { s[3] += c.getX(i); s[4] += c.getY(i); s[5] += c.getZ(i); }
    s[6]++;
    into[i] = at;
  }
  const triangles = [], seen = new Set();
  for (let t = 0; t < index.length; t += 3) {
    const a = into[index[t]], b = into[index[t + 1]], d = into[index[t + 2]];
    if (a === b || b === d || a === d) continue;
    // The same triangle facing the same way, whichever corner it starts from.
    const key = a < b && a < d ? `${a},${b},${d}` : b < d ? `${b},${d},${a}` : `${d},${a},${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    triangles.push(a, b, d);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sums.flatMap((s) => [s[0] / s[6], s[1] / s[6], s[2] / s[6]])), 3));
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(sums.flatMap((s) => (c ? [s[3] / s[6], s[4] / s[6], s[5] / s[6]] : [1, 1, 1]))), 3));
  out.setIndex(triangles);
  out.computeVertexNormals();
  return out;
}

let loading = null, loaded = null;

// Resolves to { wheel, frame, tree, … } (a BufferGeometry each, or null for one that
// didn't load). Never rejects.
export function loadModels() {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    const shapes = await Promise.all(MODELS.map(async (name) => {
      try {
        const { scene } = await loader.loadAsync(new URL(`./models/${name}.glb`, import.meta.url).href);
        return [name, shapeOf(scene)];
      } catch (err) {
        console.warn(`One Wheel: no ${name} model`, err);
        return [name, null];
      }
    }));
    return (loaded = Object.fromEntries(shapes));
  })();
  return loading;
}

// The models if they are already here, so a plaza built again can use them at once.
export const modelsNow = () => loaded;
