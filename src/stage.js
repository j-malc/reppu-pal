// The 3D view: renderer, lighting, camera, picking and dragging, and shelf thumbnails.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PALS, POUCHES } from './gear.js';
import { buildMounted, buildPack, buildPatch, buildPouch, buildStraps } from './models.js';
import { BELT_Y, POUCH_STANDOFF, beltFrame, bestSpot, cellKey, cells, clampAnchor, clipsOn, faceFrame, facePoint, freePlaces, gridU0, hasCell, hipFrame, isBelt, isCarrier, isClam, isDuffel, isSmall, lies, loadoutBox, nearestPlace, nearestRow, patchShows, pouchPose, pouchRect, rowTop, takes } from './layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HIGHLIGHT = '#e8b04a';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const VIEWS = {
  front: [0, 0.06, 1],
  three: [0.68, 0.3, 0.9],
  left: [-1, 0.08, 0.05],
  right: [1, 0.08, 0.05],
  top: [0, 1, 0.12],
  back: [0.3, 0.14, -1],
  under: [0.3, -0.9, 0.62],
};
// A belt's wearer faces the camera's front view, so left and right swap, and every angle looks
// down a little to show the ring.
const BELT_VIEWS = {
  front: [0, 0.34, 1],
  three: [0.62, 0.62, 0.9],
  left: [1, 0.34, 0.12],
  right: [-1, 0.34, 0.12],
  top: [0, 1, 0.12],
  back: [0, 0.34, -1],
  under: [0, 0.34, 1],
};

// A plate carrier's wearer faces the same way.
const CARRIER_VIEWS = { ...VIEWS, left: VIEWS.right, right: VIEWS.left, under: VIEWS.front };
// So does the wearer of a hip or chest pack. On a chest pack, the harness shows its X from nearer the front.
const HIP_VIEWS = { ...BELT_VIEWS, front: [0, 0.2, 1], three: [0.62, 0.46, 0.9], under: [0, -0.9, 0.62] };
const CHEST_VIEWS = { ...HIP_VIEWS, three: [0.36, 0.3, 0.95] };
// Into an open duffel: past its zipped pouch, at the inside of the lid.
const OPEN_VIEWS = { ...VIEWS, three: [1, 0.74, 0.6], right: [1, 0.3, 0.05], front: [0.12, 0.26, 1] };
// The same where the pouch is on the long side.
const OPEN_FRONT_VIEWS = { ...OPEN_VIEWS, three: [0.7, 0.72, 0.95], front: [0.12, 0.5, 1] };
// Down onto the front of a pack that is folded open, and into the pack behind it.
const UNZIPPED_VIEWS = { ...VIEWS, three: [0.62, 0.62, 0.95], front: [0, 0.55, 1] };
function viewsOf(pk) {
  if (isBelt(pk)) return BELT_VIEWS;
  if (isCarrier(pk)) return CARRIER_VIEWS;
  if (isSmall(pk)) return pk.kind === 'hip' ? HIP_VIEWS : CHEST_VIEWS;
  if (pk.open?.main) return UNZIPPED_VIEWS;
  if (!pk.open?.lid && !pk.open?.door) return VIEWS;
  return pk.pouch.face === 'front' ? OPEN_FRONT_VIEWS : OPEN_VIEWS;
}

// `hooks`: pack(), loadout(), store, selected(), select(id), changed(), dropOutside(p), onDrag(state)
export function createStage(viewport, hooks) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  const pixelRatio = Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.toneMappingExposure = 0.74;
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  viewport.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 5, 1200);
  const controls = new OrbitControls(camera, canvas);
  // Zooming goes to the fingers or the pointer, and closer up two fingers also move the view around. How far
  // it can go from the middle shrinks to nothing on the way back out, so the pack can't be lost off screen.
  controls.zoomToCursor = true;
  let home = { distance: 1, reach: 0 };
  const stayNear = () => { controls.maxTargetRadius = home.reach * Math.max(0, 1 - camera.position.distanceTo(controls.target) / home.distance); };
  controls.enableDamping = !reducedMotion.matches;
  controls.dampingFactor = 0.09;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.minDistance = 45;

  // Soft studio: a big overhead panel, a window to one side, dark floor.
  scene.environment = studioLight(renderer);
  const sun = new THREE.DirectionalLight('#fffaf2', 2.3);
  sun.position.set(60, 120, 95);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.12;
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 90, bottom: -50, near: 40, far: 300 });
  // An open duffel or pack throws a longer shadow than anything else.
  function reachShadow(far) {
    const c = sun.shadow.camera;
    if (c.top === (far ? 130 : 90)) return;
    Object.assign(c, far ? { left: -95, right: 95, top: 130, bottom: -70 } : { left: -65, right: 65, top: 90, bottom: -50 });
    c.updateProjectionMatrix();
  }
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#f0f3f6', 0.9);
  rim.position.set(-90, 60, -80);
  scene.add(rim);
  // Seen from below, a pack gets some light from there too.
  const under = new THREE.DirectionalLight('#fffaf2', 0);
  scene.add(under);
  // The lights turn most of the way with the camera, as if the pack were on a turntable, so the
  // back is as well lit as the front.
  const SUN = Math.atan2(60, 95);
  function turnLights() {
    const view = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    const a = view - 0.7 * Math.sin(view - SUN);
    sun.position.set(112 * Math.sin(a), 120, 112 * Math.cos(a));
    rim.position.set(120 * Math.sin(a + 3.4), 60, 120 * Math.cos(a + 3.4));
    const dir = camera.position.clone().sub(controls.target).normalize();
    under.intensity = 1.5 * Math.min(1, Math.max(0, -dir.y - 0.1) / 0.5);
    under.position.set(dir.x * 60 + 40, dir.y * 100, dir.z * 100);
  }

  const ground = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.ShadowMaterial({ opacity: 0.13 }));
  shadow.receiveShadow = true;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  contact.position.z = 0.02;
  ground.add(shadow, contact);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const root = new THREE.Group();
  scene.add(root);

  // ------------------------------------------------------------ drawing on demand
  let dirty = true;
  const invalidate = () => { dirty = true; };
  controls.addEventListener('change', invalidate);

  let pouchRoots = new Map();
  let dragging = null;
  // Pack, pouch and buckle geometry is cached where it is built; only per-rebuild parts are disposed.
  let disposable = [];

  function rebuild() {
    for (const o of disposable) o.traverse((m) => m.geometry?.dispose());
    disposable = [];
    root.clear();
    const pk = hooks.pack();
    const lo = hooks.loadout();
    // Packs with webbing underneath can be looked at from below.
    controls.maxPolarAngle = Math.PI * (pk.faces.bottom ? 0.95 : 0.56);
    reachShadow(isDuffel(pk) || !!pk.open?.main);
    const { body, harness } = buildPack(pk, lo);
    root.add(body, harness);
    canvas.setAttribute('aria-label', `3D view of the ${pk.name}`);

    pouchRoots = new Map();
    for (const p of lo.pouches) {
      if (pk.faces[p.face].shut) continue;
      const pose = pouchPose(pk, p);
      const g = buildMounted(pk, p, lo, dragging?.p === p ? dragging.from : p);
      g.position.copy(pose.position);
      g.quaternion.copy(pose.q);
      g.userData.pouchId = p.id;
      if (p.id === hooks.selected()) g.add(outline(g));
      root.add(g);
      pouchRoots.set(p.id, g);
    }
    if (patchShows(pk, lo)) add(buildPatch(pk, lo.patch));
    add(buildStraps(pk, lo));
    if (dragging) add(buildCellOverlay(pk, lo));
    const box = loadoutBox(pk, lo, true);
    if (hooks.store.showLimit && (!pk.kind || isDuffel(pk))) add(limitBox(loadoutBox(pk, lo), hooks.store.limit));

    // A pouch hanging below the pack bottom stands on the floor instead of sinking through it.
    ground.position.y = (isBelt(pk) ? box.min.y : Math.min(0, box.min.y)) - 0.05;
    // Only what is near the floor darkens it.
    const low = loadoutBox(pk, { pouches: lo.pouches.filter((p) => (p.face === 'bottom' || pouchRect(pk, p).y0 - box.min.y < 8) && p.face !== 'lid' && !pk.faces[p.face].hip && !pk.faces[p.face].loop) });
    if (pk.open?.door) { const { door } = pk.frames; low.expandByPoint(facePoint(door, door.mid, door.yMin, 0).setY(0)); }
    if (pk.front) low.expandByPoint(V(0, 0, pk.front.at(pk.front.long).z));
    const size = low.getSize(V(0, 0, 0));
    // A pouch on the hip belt can hold the pack up off the floor, and its shadow softens with the gap.
    if (!isBelt(pk)) contact.material.opacity = Math.max(0.3, 1 - (low.min.y - box.min.y) / 16);
    else contact.material.opacity = 1;
    contact.scale.set(size.x + 16, size.z + 18, 1);
    contact.position.set((low.min.x + low.max.x) / 2, -(low.min.z + low.max.z) / 2, 0.02);
    invalidate();
  }
  function add(o) {
    root.add(o);
    disposable.push(o);
  }

  // ------------------------------------------------------------ selection outline
  // Marks every pixel the pouch covers, even under straps, then draws a slightly swollen copy everywhere else.
  const maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
  const outlineMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    uniforms: { color: { value: new THREE.Color(HIGHLIGHT) } },
    vertexShader: 'void main(){ vec4 p = modelViewMatrix * vec4(position + normal * 0.12, 1.0); vec3 n = normalize(normalMatrix * normal); p.xy += n.xy * 0.0032 * -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0);\n#include <colorspace_fragment>\n}',
  });
  function outline(g) {
    const o = new THREE.Group();
    for (const { geometry } of g.children.filter((m) => !m.userData.shade)) {
      const mask = new THREE.Mesh(geometry, maskMat);
      const edge = new THREE.Mesh(geometry, outlineMat);
      mask.renderOrder = 5;
      edge.renderOrder = 6;
      o.add(mask, edge);
    }
    o.userData.helper = true;
    return o;
  }

  // ------------------------------------------------------------ overlays
  function buildCellOverlay(pk, lo) {
    const g = new THREE.Group();
    const use = new Map();
    for (const p of lo.pouches) for (const k of cells(pk, p)) use.set(k, (use.get(k) ?? 0) + 1);
    const active = new Set(dragging ? cells(pk, dragging.p) : []);
    const tile = (color, strong, n, h = PALS.webbing) => new THREE.Mesh(new THREE.PlaneGeometry(PALS.colPitch - 0.35, h),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: strong ? 0.85 : n ? 0.45 : 0.32, depthTest: !strong && !!dragging, toneMapped: false }));
    if (isBelt(pk)) {
      const grid = pk.faces.belt;
      for (let c = 0; c < grid.columns; c++) {
        const f = beltFrame(pk, gridU0(grid) + (c + 0.5) * PALS.colPitch, 0.65);
        if (f.n.dot(camera.position.clone().sub(f.p)) < 0) continue;
        const key = `belt:${c},0`;
        const n = use.get(key) ?? 0;
        const strong = n > 1 || active.has(key);
        const m = tile(n > 1 ? '#e8573f' : active.has(key) ? HIGHLIGHT : n ? '#8fa862' : '#ffffff', strong, n, pk.width);
        m.position.copy(f.p).setY(BELT_Y);
        m.quaternion.copy(f.q);
        m.renderOrder = 10;
        g.add(m);
      }
      return g;
    }
    for (const [face, grid] of Object.entries(pk.faces)) {
      if (grid.shut || (dragging && !takes(grid, POUCHES[dragging.p.type]))) continue;
      if (grid.loop) {
        const fr = faceFrame(pk, face);
        if (fr.n.dot(camera.position.clone().sub(facePoint(fr, fr.mid ?? 0, (fr.yMin + fr.yMax) / 2, 0))) < 0) continue;
        for (const [l, b, r, t] of grid.fields) {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(r - l, t - b), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }));
          m.position.copy(facePoint(fr, (l + r) / 2, (b + t) / 2, 0.5));
          m.quaternion.copy(fr.q);
          m.renderOrder = 10;
          g.add(m);
        }
        continue;
      }
      if (grid.pocket) {
        const fr = faceFrame(pk, face);
        const key = `${face}:0,0`;
        // What is dragged into a pocket covers it.
        if (active.has(key) || fr.n.dot(camera.position.clone().sub(controls.target)) < 0) continue;
        const n = use.get(key) ?? 0;
        const m = tile(n ? '#8fa862' : '#ffffff', false, n);
        m.scale.set((fr.width - 4) / (PALS.colPitch - 0.35), pk.sidePockets.h / PALS.webbing, 1);
        m.position.copy(facePoint(fr, 0, pk.sidePockets.h / 2 + 0.6, 1.6));
        m.quaternion.copy(fr.q);
        m.renderOrder = 10;
        g.add(m);
        continue;
      }
      if (grid.hip) {
        for (let c = 0; c < grid.columns; c++) {
          const f = hipFrame(pk, face, gridU0(grid) + (c + 0.5) * PALS.colPitch, grid.hipBelt.standoff);
          if (f.n.dot(camera.position.clone().sub(f.p)) < 0) continue;
          for (let r = 0; r < grid.rows; r++) {
            if (!hasCell(grid, c, r)) continue;
            const key = `${face}:${c},${r}`;
            const n = use.get(key) ?? 0;
            const strong = n > 1 || active.has(key);
            const m = tile(n > 1 ? '#e8573f' : active.has(key) ? HIGHLIGHT : n ? '#8fa862' : '#ffffff', strong, n, grid.hipBelt.webbing);
            m.position.copy(f.p);
            m.position.y += rowTop(grid, r) - grid.hipBelt.webbing / 2;
            m.quaternion.copy(f.q);
            m.renderOrder = 10;
            g.add(m);
          }
        }
        continue;
      }
      const fr = faceFrame(pk, face);
      if (dragging && fr.n.dot(camera.position.clone().sub(controls.target)) < 0) continue;
      for (let c = 0; c < grid.columns; c++) for (let r = 0; r < grid.rows; r++) {
        if (grid.gap?.includes(r)) continue;
        const key = cellKey(grid, face, c, r);
        // Webbing that belongs to another face is marked there.
        if (!key.startsWith(`${face}:`)) continue;
        const n = use.get(key) ?? 0;
        const blocked = grid.blocked.includes(c);
        const color = n > 1 ? '#e8573f' : active.has(key) ? HIGHLIGHT : n === 1 ? '#8fa862' : blocked ? '#c08a4a' : '#ffffff';
        const strong = n > 1 || active.has(key);
        const m = tile(color, strong, n);
        m.position.copy(facePoint(fr, gridU0(grid) + (c + 0.5) * PALS.colPitch, rowTop(grid, r) - PALS.webbing / 2, 0.65));
        m.quaternion.copy(fr.q);
        m.renderOrder = 10;
        g.add(m);
      }
    }
    return g;
  }

  // The carry-on limit as a see-through box around the loadout, turned to match it best.
  function limitBox(box, limit) {
    const size = box.getSize(V(0, 0, 0));
    const axes = ['x', 'y', 'z'].sort((a, b) => size[b] - size[a]);
    const lim = [...limit].sort((a, b) => b - a);
    const dims = {};
    axes.forEach((a, i) => { dims[a] = lim[i]; });
    const fits = axes.every((a, i) => size[a] <= lim[i] + 0.05);
    const color = fits ? '#8fa862' : '#e8573f';
    const geo = new THREE.BoxGeometry(dims.x, dims.y, dims.z);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color, toneMapped: false })));
    const mid = box.getCenter(V(0, 0, 0));
    g.position.set(mid.x, box.min.y + dims.y / 2, mid.z);
    return g;
  }

  // ------------------------------------------------------------ camera
  let tween = null;
  let viewName = 'three';
  function frameFor(name) {
    const pk = hooks.pack();
    const box = loadoutBox(pk, hooks.loadout(), true);
    // Leave room for the harness and carry handle, and from the side for a duffel's shoulder strap.
    if (!pk.kind) box.expandByPoint(V(0, Math.max(box.max.y + 4, pk.harness.top ?? 0), -pk.dims.d / 2 - (name === 'three' || name === 'front' ? 3 : 14)));
    if (isDuffel(pk) && (name === 'left' || name === 'right')) box.expandByPoint(V(0, 0, -pk.dims.d / 2 - 17));
    const target = box.getCenter(V(0, 0, 0));
    // A small pack is what to look at, more than the middle of whoever wears it.
    if (isSmall(pk)) target.z += 0.45 * (pk.back + pk.dims.d / 2 - target.z);
    const dir = V(...viewsOf(pk)[name]).normalize();
    const right = Math.abs(dir.y) > 0.95 ? V(1, 0, 0) : V(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(right).normalize();
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const tanH = tanV * camera.aspect;
    const seen = (x, y, z) => { const c = V(x, y, z).sub(target); return { over: c.dot(right), up: c.dot(up), depth: c.dot(dir) }; };
    const points = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(seen(x, y, z));
    let distance = 1.16 * Math.max(...points.map((c) => c.depth + Math.max(Math.abs(c.over) / tanH, Math.abs(c.up) / tanV)));
    // The shoulder straps and hip belt can come closer to the edge of the screen than the pack. On a phone that still
    // takes looking a little past the pack's middle, and sometimes stepping back.
    if (!pk.kind) {
      const { w, h, d } = pk.dims;
      const deep = pk.harness.type === 'webbing' ? 3 : pk.harness.type === 'padded' || pk.harness.webBelt ? 25 : 16;
      for (const s of [-1, 1]) for (const [x, back] of [[w / 2 + 2.4, Math.min(deep, 10)], [w / 2, 0.85 * deep], [4, deep]]) points.push(seen(s * x, h / 2, -d / 2 - back));
      const past = (side) => Math.max(...points.map((c) => side * c.over - 0.9 * tanH * (distance - c.depth)));
      while (past(1) + past(-1) > 0) distance *= 1.01;
      target.addScaledVector(right, THREE.MathUtils.clamp(0, past(1), -past(-1)));
    }
    return { target, position: target.clone().addScaledVector(dir, distance), distance, reach: box.getSize(V(0, 0, 0)).length() / 2 };
  }
  function setView(name, animate = true) {
    viewName = name;
    const to = frameFor(name);
    home = to;
    controls.cursor.copy(to.target);
    controls.maxDistance = Math.max(420, to.distance * 1.3);
    if (!animate || reducedMotion.matches) {
      camera.position.copy(to.position);
      controls.target.copy(to.target);
      controls.update();
      tween = null;
    } else {
      const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      const s1 = new THREE.Spherical().setFromVector3(to.position.clone().sub(to.target));
      s1.theta = s0.theta + Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta));
      tween = { t0: performance.now(), s0, s1, a: controls.target.clone(), b: to.target };
    }
    invalidate();
  }
  function stepTween(now) {
    const t = Math.min(1, (now - tween.t0) / 420);
    const k = 1 - (1 - t) ** 3;
    const { s0, s1 } = tween;
    const s = new THREE.Spherical(s0.radius + (s1.radius - s0.radius) * k, s0.phi + (s1.phi - s0.phi) * k, s0.theta + (s1.theta - s0.theta) * k);
    controls.target.lerpVectors(tween.a, tween.b, k);
    camera.position.setFromSpherical(s).add(controls.target);
    camera.lookAt(controls.target);
    if (t >= 1) tween = null;
    invalidate();
  }
  controls.addEventListener('start', () => { tween = null; });

  // Zooming with a wheel or a trackpad. OrbitControls takes every such event for the notch of a wheel, which leaves a
  // pinch on a trackpad hardly moving, and one in a browser zoomed out below 100% jumping. Here a pinch follows the
  // fingers. `zooming` is what is left to do of it, as the logarithm of how much further off to go.
  let zooming = 0;
  const pointer = new THREE.Vector2();
  function zoomBy(e, log) {
    if (!controls.enabled) return;
    tween = null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    // Turning back starts right away.
    if (zooming * log < 0) zooming = 0;
    zooming += log;
    invalidate();
  }
  viewport.addEventListener('wheel', (e) => {
    if (e.target !== canvas) return;
    e.preventDefault();
    e.stopPropagation();
    const px = e.deltaY * [1, 33, 400][e.deltaMode];
    // Browsers report a pinch as a wheel with Ctrl held, 100 px for every e-fold. A real wheel with Ctrl takes bigger steps.
    zoomBy(e, e.ctrlKey ? THREE.MathUtils.clamp(px, -25, 25) / 100 : THREE.MathUtils.clamp(px, -240, 240) * 0.0018);
  }, { passive: false, capture: true });
  // Safari on a Mac has events of its own for a pinch. On a touch screen they come on top of the touches, which zoom already.
  let spread = 1;
  for (const type of ['gesturestart', 'gesturechange']) viewport.addEventListener(type, (e) => {
    if (e.target !== canvas || navigator.maxTouchPoints > 0) return;
    e.preventDefault();
    if (type === 'gesturechange') zoomBy(e, Math.log(spread / e.scale));
    spread = e.scale;
  }, { passive: false });
  // Moves toward what is under the pointer, or back from it, quickly but not all at once.
  function stepZoom(ms) {
    const step = reducedMotion.matches || Math.abs(zooming) < 0.002 ? zooming : zooming * (1 - Math.exp(-ms / 45));
    zooming -= step;
    const far = camera.position.distanceTo(controls.target);
    const to = THREE.MathUtils.clamp(far * Math.exp(step), controls.minDistance, controls.maxDistance);
    if (Math.abs(to - far) < 1e-6) { zooming = 0; return; }
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    camera.position.addScaledVector(raycaster.ray.direction, far - to);
    controls.target.copy(camera.getWorldDirection(V(0, 0, 0))).multiplyScalar(to).add(camera.position);
    invalidate();
  }

  // Turns to the side a pouch is on, if it can't be seen from here, or if something was just opened to show it.
  function reveal(p, opened) {
    const pk = hooks.pack();
    if (opened) { setView('three'); return; }
    const { face } = p;
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (isBelt(pk)) {
      const { n } = pouchPose(pk, p);
      if (n.dot(dir.setY(0).normalize()) > 0.1) return;
      const facing = (v) => n.dot(V(...BELT_VIEWS[v]).setY(0).normalize());
      setView(['front', 'left', 'right', 'back'].sort((a, b) => facing(b) - facing(a))[0]);
      return;
    }
    const { n } = pouchPose(pk, p);
    if (isDuffel(pk) || isSmall(pk)) {
      const facing = (v) => n.dot(V(...viewsOf(pk)[v]).normalize());
      if (n.dot(dir) < 0.18) setView(facing('three') > 0.35 ? 'three' : ['front', 'left', 'right', 'back', 'under'].sort((a, b) => facing(b) - facing(a))[0]);
      return;
    }
    if (pk.faces[face].corner) { if (n.dot(dir) < 0.18) setView(pk.faces[face].corner.side > 0 ? 'three' : 'left'); return; }
    if (n.dot(dir) < 0.18) setView(isCarrier(pk) && pk.faces[face].hip ? (face === 'hip_left' ? 'right' : 'left') : pk.faces[face].hip ? face.replace('hip_', '') : face === 'bottom' ? 'under' : face === 'lid' ? 'three' : ['front', 'placard', 'flap', 'main'].includes(face) ? 'three' : face);
  }

  // ------------------------------------------------------------ picking and dragging
  const raycaster = new THREE.Raycaster();
  function rayFrom(e) {
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    return e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
  }
  // The pouch at a point on screen, or what opens there.
  function touched(e) {
    rayFrom(e);
    const hit = raycaster.intersectObjects([...pouchRoots.values(), root.children[0]], true)[0];
    let o = hit?.object;
    while (o && o.userData.pouchId === undefined) o = o.parent;
    if (o) return { p: hooks.loadout().pouches.find((p) => p.id === o.userData.pouchId) };
    return { part: partAt(hooks.pack(), hit) };
  }
  const pick = (e) => touched(e).p;
  // The lid or the zipped pouch of a duffel, or the front of a pack, whichever is where the ray first meets the bag.
  function partAt(pk, hit) {
    if (isClam(pk)) return hit && unzipsAt(pk, hit.point) ? 'main' : null;
    if (!isDuffel(pk)) return null;
    const part = hit && opensAt(pk, hit.point);
    if (part || pk.open.lid) return part;
    // The handles over a shut lid count as part of it.
    const grip = raycaster.intersectObject(root.children[1], true)[0];
    return grip && grip.point.y > pk.dims.h ? 'lid' : null;
  }
  // Closed, that is the pack's front above the hinge. Open, it is the front on the floor and all that shows inside.
  function unzipsAt({ dims: { w, h, d }, clam: { foot, zip }, open }, q) {
    if (!open.main) return q.z > zip && q.y > foot;
    return q.z > zip + 0.4 ? q.y < foot + 4 : Math.abs(q.x) < w / 2 - 0.9 && q.y > foot + 0.8 && q.y < h - 0.8 && q.z > -d / 2 + 0.5;
  }
  function opensAt(pk, q) {
    const { dims: { w, h, d }, pouch, cover, open, mid, hinge } = pk;
    // Whatever stands above the bag is its open lid.
    if (open.lid ? q.y > h + 2 : q.y > h - 2.4 && q.x > hinge.x && q.x < hinge.x + cover.l && Math.abs(q.z - mid.z) < cover.w / 2) return 'lid';
    const out = pouch.face === 'right' ? q.x - (w / 2 - pouch.d) : q.z - (d / 2 - pouch.d);
    const along = pouch.face === 'right' ? q.z : q.x - pouch.u;
    return out > (open.door ? 1.5 : 0.8) && Math.abs(along) < pouch.w / 2 + 1 && q.y < (open.door ? 4 : pouch.h + 1.5) ? 'door' : null;
  }
  // Fingers are blunt: a touch just beside the selected pouch still takes hold of it.
  function nearSelected(e) {
    const id = hooks.selected();
    if (id === null) return null;
    for (const [x, y] of [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]]) {
      const p = pick({ clientX: e.clientX + x, clientY: e.clientY + y });
      if (p?.id === id) return p;
    }
    return null;
  }
  // Where the ray meets the plane pouches sit on, as (u, y) on that face.
  function onPlane(pk, face, lift = 0) {
    if (isBelt(pk)) return onRing(pk, lift);
    if (pk.faces[face]?.hip) return onHip(pk, face, lift);
    const fr = faceFrame(pk, face);
    if (raycaster.ray.direction.dot(fr.n) > -0.05) return null;
    const pt = raycaster.ray.intersectPlane(new THREE.Plane(fr.n, -(fr.off + POUCH_STANDOFF + lift)), V(0, 0, 0));
    if (!pt) return null;
    const [u, y] = [pt.dot(fr.u), pt.dot(fr.v)];
    const du = Math.max(0, Math.abs(u - (fr.mid ?? 0)) - fr.width / 2);
    const dy = Math.max(0, fr.yMin - y, y - fr.yMax);
    return { face, u, y, off: Math.hypot(du, dy), t: pt.distanceTo(raycaster.ray.origin) };
  }

  // The same for a belt: where the ray meets the near side of the ring pouches sit on. A ray that
  // misses the ring counts as its silhouette, `off` cm away.
  function onRing(pk, lift) {
    const a = pk.belt.a + POUCH_STANDOFF + lift;
    const b = pk.belt.b + POUCH_STANDOFF + lift;
    const { origin: o, direction: r } = raycaster.ray;
    const A = (r.x / a) ** 2 + (r.z / b) ** 2;
    const B = (o.x * r.x) / a ** 2 + (o.z * r.z) / b ** 2;
    const C = (o.x / a) ** 2 + (o.z / b) ** 2 - 1;
    const D = B * B - A * C;
    if (A < 1e-9) return null;
    const t = (-B - Math.sqrt(Math.max(0, D))) / A;
    if (t < 0) return null;
    const p = raycaster.ray.at(t, V(0, 0, 0));
    const miss = D < 0 ? (Math.hypot(p.x / a, p.z / b) - 1) * a : 0;
    return { face: 'belt', u: pk.belt.distance(Math.atan2(-p.x / a, -p.z / b)), y: p.y, miss, off: Math.hypot(miss, Math.max(0, Math.abs(p.y - BELT_Y) - 12)), t };
  }

  // And for a pack's hip belt, taken as a run of short flat pieces.
  function onHip(pk, face, lift) {
    const g = pk.faces[face];
    const { origin, direction } = raycaster.ray;
    const half = (g.columns * PALS.colPitch) / 2 + 1;
    const N = 14;
    const step = (2 * half) / N;
    let best = null;
    for (let k = 0; k <= N; k++) {
      const uk = -half + k * step;
      const f = hipFrame(pk, face, uk, g.hipBelt.standoff + lift);
      const slope = direction.dot(f.n);
      if (slope > -0.05) continue;
      const t = f.p.clone().sub(origin).dot(f.n) / slope;
      if (t < 0) continue;
      const pt = raycaster.ray.at(t, V(0, 0, 0));
      const side = pt.clone().sub(f.p).dot(f.u);
      const du = Math.max(0, Math.abs(side) - step * 0.8);
      const dy = Math.max(0, Math.abs(pt.y - f.p.y) - 6);
      const off = Math.hypot(du, dy);
      if (!best || off < best.off - 0.01) best = { face, u: uk + Math.max(-step, Math.min(step, side)), y: pt.y, base: f.p.y, du, off, t };
    }
    return best;
  }

  // What is shut under the pointer, when what is being dragged could go in there and not on the outside of it.
  function shutUnder(pk, def) {
    const part = partAt(pk, raycaster.intersectObject(root.children[0], true)[0]);
    if (!part || pk.open[part]) return null;
    const face = Object.values(pk.faces).find((g) => g.when?.[0] === part && g.when[1]);
    return face && takes(face, def) && !(part === 'door' && takes(pk.faces[pk.pouch.face], def)) ? part : null;
  }

  function moveDrag(e) {
    let pk = hooks.pack();
    const d = dragging;
    // A finger would hide something small, so that rides above it.
    const inside = rayFrom({ clientX: e.clientX, clientY: e.clientY - d.above });
    const def = POUCHES[d.p.type];
    const lift = def.dims.d * 0.5;
    const others = hooks.loadout().pouches.filter((p) => p !== d.p);
    const part = shutUnder(pk, def);
    if (part) {
      hooks.open(part, true);
      pk = hooks.pack();
      d.opened.push(part);
      const spot = bestSpot(pk, d.p.type, others, Object.keys(pk.faces).find((f) => pk.faces[f].when?.[0] === part && pk.faces[f].when[1]));
      if (spot) {
        delete d.p.turn;
        Object.assign(d.p, spot);
        Object.assign(d, { face: spot.face, fresh: false, outside: false, offered: true });
      }
      hooks.onDrag({ active: true, outside: false });
      setView('three');
      rebuild();
      return;
    }
    let hit = pk.faces[d.p.face].shut ? null : onPlane(pk, d.p.face, lift);
    // A belt pouch comes off once pulled well above or below where it rides.
    if (hit && isBelt(pk) && !d.fresh) hit.off = Math.hypot(hit.miss, Math.max(0, Math.abs(hit.y - d.dy - pouchRect(pk, d.p).top) - 1));
    if (hit && pk.faces[d.p.face].hip && !d.fresh) hit.off = Math.hypot(hit.du, Math.max(0, Math.abs(hit.y - d.dy - pouchRect(pk, d.p).top) - 4));
    // Stay on this face until the pointer clearly leaves it, then take whichever face it is over.
    // Past the last whole column on the front of a Hatka comes its corner.
    const turning = hit && d.p.face === 'front' && !!pk.faces.corner_left && takes(pk.faces.corner_left, def) && Math.abs(hit.u - d.du) > 10.5;
    if (!hit || hit.off > 3 || turning || d.fresh || d.offered) {
      // The bag of a hip pack hides its wings.
      const bag = pk.kind === 'hip' && onPlane(pk, 'front')?.off === 0;
      const allowed = clipsOn(def) ? ['front'] : Object.keys(pk.faces).filter((f) => !pk.faces[f].shut && !(bag && pk.faces[f].hip) && !(turning && f === 'front') && takes(pk.faces[f], def));
      const other = allowed.map((f) => onPlane(pk, f, lift)).filter((h) => h && h.off < 4).sort((a, b) => a.off - b.off || a.t - b.t)[0];
      if (other && (other.face !== d.p.face || d.fresh || d.offered)) {
        const g = pk.faces[other.face];
        // The way it lay when it was picked up, wherever there is room for that.
        const turn = g.loop && [d.turn, !d.turn].find((t) => freePlaces(pk, { ...d.p, face: other.face }, t, others).length);
        if (!g.loop || turn !== undefined) {
          d.p.face = other.face;
          if (g.loop) d.p.turn = turn;
          d.du = 0;
          d.dy = -(g.loop ? lies(def, turn)[1] : def.dims.h) / 2;
          d.fresh = d.offered = false;
          hit = other;
        }
      }
    }
    // Something that just opened swung away from the pointer. What is dragged waits in there for it.
    const outside = !inside || (!d.offered && (!hit || hit.off > 16));
    if (outside !== d.outside) {
      d.outside = outside;
      hooks.onDrag({ active: true, outside });
    }
    if (!hit || outside || d.offered) return;
    const g = pk.faces[d.p.face];
    if (g.loop) {
      const a = nearestPlace(pk, d.p, others, hit.u - d.du - lies(def, d.p.turn)[0] / 2 - g.area[0], g.area[3] - hit.y + d.dy);
      if (!a || (a.col === d.p.col && a.row === d.p.row && d.p.face === d.face)) return;
      Object.assign(d.p, { col: a.col, row: a.row });
      d.face = d.p.face;
      if (!d.p.turn) delete d.p.turn;
      rebuild();
      return;
    }
    const col = Math.round((hit.u - d.du - gridU0(g)) / PALS.colPitch - def.footprint[0] / 2);
    const row = nearestRow(g, hit.y - d.dy - def.palsTop - (hit.base ?? 0));
    // In or outside a pocket, as it was picked up.
    const a = clampAnchor(g, def, g.pocket ? (pk.faces[d.from.face]?.pocket ? d.from.col : 0) : col, row);
    if (a.col !== d.p.col || a.row !== d.p.row || d.p.face !== d.face) {
      Object.assign(d.p, a);
      d.face = d.p.face;
      rebuild();
    }
  }

  function beginDrag(p, e, fresh) {
    const pk = hooks.pack();
    rayFrom(e);
    const hit = fresh ? null : onPlane(pk, p.face, POUCHES[p.type].dims.d * 0.5);
    if (!fresh && !hit) return;
    const r = pouchRect(pk, p);
    // Grabbed through the ring from the far side: there is no sensible offset to keep.
    if (hit && isBelt(pk) && Math.abs(hit.u - r.cu) > POUCHES[p.type].dims.w) hit.u = r.cu;
    dragging = { p, from: { ...p }, fresh, turn: !!p.turn, face: p.face, du: hit ? hit.u - r.cu : 0, dy: hit ? hit.y - r.top : 0, outside: false, opened: [], above: fresh && e.pointerType === 'touch' ? 40 : 0, pointer: e.pointerId };
    tween = null;
    controls.enabled = false;
    hooks.onDrag({ active: true, outside: false });
    rebuild();
  }

  function finishDrag(cancelled) {
    if (!dragging) return;
    const { p, outside, opened } = dragging;
    dragging = null;
    controls.enabled = controls.enableRotate = true;
    hooks.onDrag({ active: false, outside: false });
    // What was only opened on the way shuts again.
    const stray = opened.filter((part) => hooks.pack().faces[p.face].when?.[0] !== part || outside);
    for (const part of stray) hooks.open(part, false);
    if (cancelled) hooks.cancelDrag();
    else if (outside) hooks.dropOutside(p);
    else hooks.changed(p);
    if (stray.length) setView('three');
  }

  // A press only becomes a drag once it moves. With a finger, only the selected pouch drags, so
  // swiping across the pack always turns it.
  let press = null;
  viewport.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    // A second finger makes it a pinch.
    if (press || dragging) { press = null; controls.enableRotate = true; return; }
    if (e.button !== 0) return;
    const near = e.pointerType === 'touch' && nearSelected(e);
    const { p, part } = near ? { p: near } : touched(e);
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, p, part, drag: !!p && (e.pointerType !== 'touch' || p.id === hooks.selected()), e };
    // The controls still hear of this finger, in case another joins it.
    controls.enableRotate = !press.drag;
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (dragging) {
      if (e.pointerId === dragging.pointer) moveDrag(e);
      return;
    }
    if (press && e.pointerId === press.id) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      const { p, drag, e: down } = press;
      press = null;
      if (drag) {
        if (p.id !== hooks.selected()) hooks.select(p.id);
        beginDrag(p, down, false);
        if (dragging) moveDrag(e);
        else controls.enableRotate = true;
      }
      return;
    }
    if (e.target === canvas && e.pointerType === 'mouse' && e.buttons === 0) {
      const { p, part } = touched(e);
      canvas.style.cursor = p ? 'grab' : part ? 'pointer' : '';
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (dragging) {
      if (e.pointerId === dragging.pointer) finishDrag(false);
      return;
    }
    controls.enableRotate = true;
    if (press && e.pointerId === press.id) {
      const { p, part } = press;
      press = null;
      // A tap lets go of what is picked before it opens or shuts anything.
      if (p || hooks.selected() !== null || !part) hooks.select(p ? p.id : null);
      else hooks.open(part);
    }
  });
  window.addEventListener('pointercancel', () => {
    press = null;
    controls.enableRotate = true;
    finishDrag(true);
  });

  // ------------------------------------------------------------ pictures
  // Shelf thumbnails use the main renderer, so fabrics are only uploaded once. They are drawn aside,
  // which leaves the view as it is. three.js gives a target marked this way the screen's own colors.
  const S = 176;
  const thumbTarget = new THREE.WebGLRenderTarget(S, S, { samples: 4, internalFormat: 'RGBA8', colorSpace: THREE.SRGBColorSpace });
  thumbTarget.isXRRenderTarget = true;
  const thumbs = new Map();
  // Gives null while the graphics card is away.
  function thumbnail(type, color) {
    const key = `${type}|${color}`;
    if (thumbs.has(key)) return thumbs.get(key);
    if (gone()) return null;
    const s2 = new THREE.Scene();
    s2.environment = scene.environment;
    const l = new THREE.DirectionalLight('#fff6e8', 2.6);
    l.position.set(3, 5, 5);
    s2.add(l, buildPouch(type, color));
    const { dims: { w, h, d }, style } = POUCHES[type];
    const cam = new THREE.PerspectiveCamera(22, 1, 5, 600);
    // One scale for the whole shelf, softened so the small pouches stay readable. Organizers have one of
    // their own, and show from higher up how many loops they have.
    const [reach, from] = style === 'organizer' ? [11.5, V(0.3, 0.7, 1)] : [0.42 * Math.max(h, w * 1.1) + 6.5, V(0.55, 0.28, 1)];
    cam.position.copy(from.normalize().multiplyScalar(reach / Math.tan(THREE.MathUtils.degToRad(11)) * 0.98)).add(V(0, -h / 2, d / 2));
    cam.lookAt(0, -h / 2, d / 2);
    renderer.setRenderTarget(thumbTarget);
    renderer.render(s2, cam);
    renderer.setRenderTarget(null);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const px = new Uint8Array(S * S * 4);
    renderer.readRenderTargetPixels(thumbTarget, 0, 0, S, S, px);
    const img = new ImageData(S, S);
    // Bottom row first, and with colors already multiplied by their alpha.
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const from = 4 * ((S - 1 - y) * S + x);
      const a = px[from + 3];
      if (a) img.data.set([(px[from] * 255) / a, (px[from + 1] * 255) / a, (px[from + 2] * 255) / a, a], 4 * (y * S + x));
    }
    c.getContext('2d').putImageData(img, 0, 0);
    const url = c.toDataURL();
    thumbs.set(key, url);
    return url;
  }

  // Clean picture of the loadout from the current angle, without selection or grid.
  function photo() {
    const helpers = [];
    root.traverse((o) => { if (o.userData.helper) { helpers.push(o); o.visible = false; } });
    turnLights();
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = canvas.width;
    c.height = canvas.height;
    const ctx = c.getContext('2d');
    const bg = ctx.createRadialGradient(c.width / 2, c.height * 0.42, 0, c.width / 2, c.height * 0.42, Math.max(c.width, c.height) * 0.75);
    bg.addColorStop(0, '#d3d1ca');
    bg.addColorStop(1, '#8f8d85');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, 0);
    helpers.forEach((o) => { o.visible = true; });
    invalidate();
    return new Promise((done) => c.toBlob(done, 'image/png'));
  }

  // ------------------------------------------------------------ losing the graphics card
  // Phones take it from pages in the background, and mostly give it back. three.js then uploads
  // everything again except what it had rendered itself.
  const gone = () => renderer.getContext().isContextLost();
  let waiting;
  function awaitReturn() {
    clearTimeout(waiting);
    waiting = setTimeout(() => { if (gone() && !document.hidden) hooks.lost(true); }, 4000);
  }
  canvas.addEventListener('webglcontextlost', awaitReturn);
  document.addEventListener('visibilitychange', () => { if (gone() && !document.hidden) awaitReturn(); });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(waiting);
    scene.environment = studioLight(renderer);
    hooks.lost(false);
    invalidate();
  });

  // ------------------------------------------------------------ loop
  let firstView = new URLSearchParams(window.location.search).get('view');
  if (!(firstView in VIEWS)) firstView = 'three';
  let framed = false;
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = viewport;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h);
    const before = camera.aspect;
    fitCamera();
    // The first frame waits for the real viewport shape so narrow screens are framed correctly.
    if (!framed) {
      framed = true;
      setView(firstView, false);
    } else if (Math.abs(before - camera.aspect) > 0.05) setView(viewName);
    turnLights();
    renderer.render(scene, camera);
  }).observe(viewport);

  // Keeps the pack clear of a toolbar covering the bottom `px` of the view.
  let inset = 0;
  function fitCamera() {
    const { clientWidth: w, clientHeight: h } = viewport;
    const clear = Math.max(h * 0.45, h - inset);
    camera.aspect = w / clear;
    // Also updates the projection matrix.
    camera.setViewOffset(w, clear, 0, 0, w, h);
  }
  function setInset(px) {
    if (px === inset) return;
    inset = px;
    if (!framed) return;
    fitCamera();
    invalidate();
  }

  let last = 0;
  renderer.setAnimationLoop((now) => {
    const ms = Math.min(50, now - last);
    last = now;
    if (tween) { zooming = 0; stepTween(now); } else {
      if (zooming) stepZoom(ms);
      stayNear();
      controls.update();
    }
    if (dirty === false) return;
    dirty = false;
    turnLights();
    renderer.render(scene, camera);
  });

  return { rebuild, setInset, setView, reveal, thumbnail, photo, beginDrag };
}

function studioLight(renderer) {
  const env = new THREE.Scene();
  env.background = new THREE.Color('#77766f');
  const panel = (color, k, w, h, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel('#ffffff', 5, 14, 14, [0, 9, 1]);
  panel('#fff8ee', 3.2, 7, 9, [9, 3, 5]);
  panel('#eceff2', 2, 6, 9, [-9, 2, 2]);
  panel('#3f3e39', 1, 30, 30, [0, -6, 0]);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(env, 0.035).texture;
  pm.dispose();
  return tex;
}

function contactTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    // Rounded-square falloff, closer to a pack's footprint than a circle.
    const a = Math.abs(x - 63.5) / 63.5;
    const b = Math.abs(y - 63.5) / 63.5;
    const r = (a ** 3 + b ** 3) ** (1 / 3);
    const k = Math.max(0, Math.min(1, (1 - r) / 0.5));
    img.data.set([20, 19, 16, 165 * k * k * (3 - 2 * k)], 4 * (y * 128 + x));
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}
