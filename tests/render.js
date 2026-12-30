// Draws one pack or pouch on its own, for looking at a part closely. Used by render.py.
import * as THREE from 'three';
import { DEFAULT_LOADOUTS, PACKS, POUCHES } from '../src/gear.js';
import { loadoutBox, patchShows, pouchPose, setUp } from '../src/layout.js';
import { buildMounted, buildPack, buildPatch, buildPouch, buildStraps } from '../src/models.js';

const [WIDTH, HEIGHT] = [1000, 800];

function model(name, color, set) {
  const root = new THREE.Group();
  if (name in POUCHES) {
    const { h, d } = POUCHES[name].dims;
    root.add(buildPouch(name, color ?? 'green'));
    return { root, middle: [0, -h / 2, d / 2], size: Math.max(...Object.values(POUCHES[name].dims)) };
  }
  const lo = { ...structuredClone(DEFAULT_LOADOUTS[name]), ...set };
  if (color) lo.packColor = color;
  lo.pouches.forEach((p, i) => { p.id = i; });
  const pk = setUp(PACKS[name], lo);
  const { body, harness } = buildPack(pk, lo);
  root.add(body, harness, buildStraps(pk, lo));
  if (patchShows(pk, lo)) root.add(buildPatch(pk, lo.patch));
  for (const p of lo.pouches) {
    if (pk.faces[p.face].shut) continue;
    const g = buildMounted(pk, p, lo);
    const { position, q } = pouchPose(pk, p);
    g.position.copy(position);
    g.quaternion.copy(q);
    root.add(g);
  }
  const box = loadoutBox(pk, lo, true);
  return { root, middle: box.getCenter(new THREE.Vector3()).toArray(), size: Math.max(...box.getSize(new THREE.Vector3()).toArray()) };
}

// Angles are in degrees: `turn` goes around it (0 is the front, 90 its right side, 180 the back), `tilt`
// is how far above it the camera is. `at` is the point looked at and `distance` how far off, in cm.
// `set` changes the loadout first, as { lid: true }.
export function render({ name, color, turn, tilt, distance, at, set }) {
  if (!(name in POUCHES) && !(name in PACKS)) throw new Error(`There is no ${name}. Names are the keys in src/gear.js.`);
  const { root, middle, size } = model(name, color, set);
  const target = new THREE.Vector3(...(at ?? middle));
  const [a, b] = [turn, tilt].map(THREE.MathUtils.degToRad);
  const towards = (angle, up) => new THREE.Vector3(Math.sin(angle) * Math.cos(up), Math.sin(up), Math.cos(angle) * Math.cos(up));

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(WIDTH, HEIGHT);
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#b3b1a9');
  const sun = new THREE.DirectionalLight('#fff', 3);
  sun.position.copy(target).addScaledVector(towards(a - 0.6, 0.8), 180);
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.12;
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 20, far: 400 });
  scene.add(root, sun, sun.target, new THREE.AmbientLight('#fff', 1.5));

  const camera = new THREE.PerspectiveCamera(26, WIDTH / HEIGHT, 1, 2000);
  camera.position.copy(target).addScaledVector(towards(a, b), distance ?? size * 3.1);
  camera.lookAt(target);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  renderer.dispose();
  return url;
}
