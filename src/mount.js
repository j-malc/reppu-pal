// How a pouch sits on its host: pressed onto the real surface, its straps woven through the webbing.
// Works in the pouch's own frame (layout.js pouchPose): x across, y up from its top edge, z out from
// its back. Units are cm.
import * as THREE from 'three';
import { PALS, POUCHES } from './gear.js';
import { fabric } from './materials.js';
import { V3, clamp, lerp, ribbon, smooth } from './shapes.js';
import { beltFrame, clipsOn, faceFrame, hasCell, hipFrame, isBelt, pouchPose, pouchRect, rowTop, usedRows } from './layout.js';

const STRAP = 0.14;

// On a flat-ish panel: how far the cloth dips below the face's plane under each part of the pouch.
// `surface(u, y)` gives a point on the pack. Past the panel's rounded edges the pouch carries on
// straight instead of following it around the corner.
function onPanel(pk, p, surface, round, bumps, rigid) {
  const r = pouchRect(pk, p);
  const fr = faceFrame(pk, p.face);
  const { w, h, d } = POUCHES[p.type].dims;
  const nx = Math.ceil(w / 1.2);
  const ny = Math.ceil(h / 1.2);
  const flat = pk.faces[p.face].corner ? 4.6 : fr.width / 2 - round;
  const mid = fr.mid ?? 0;
  const dip = [];
  // The cloth alone, and the full height of a strap or buckle on it, which nothing hard can give way to.
  const cloth = [];
  const clear = [];
  // What the cloth of its back lies on: the pack, rising around a buckle.
  const under = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = clamp(r.cu + lerp(-w / 2, w / 2, i / nx), mid - flat, mid + flat);
    const y = clamp(r.top - (h * j) / ny, fr.yMin + round, fr.yMax - round);
    // Straps and buckles between pack and pouch push it out.
    const x = r.cu + lerp(-w / 2, w / 2, i / nx);
    const Y = r.top - (h * j) / ny;
    const push = Math.max(0, ...bumps.map((b) => b.push * (1 - smooth(Math.hypot(Math.max(0, Math.abs(x - b.u) - b.hw), Math.max(0, Y - b.y1, b.y0 - Y)) / 5))));
    const base = clamp(surface(u, y).p.dot(fr.n) - fr.off, -2.5, 0.6);
    dip.push(base + push);
    cloth.push(base);
    clear.push(Math.max(0, ...bumps.map((b) => (Math.abs(x - b.u) < b.hw + 0.3 && Y < b.y1 + 0.3 && Y > b.y0 - 0.3 ? b.push + (b.push > 0.9 ? 0.5 : 0.25) : 0))));
    under.push(base + Math.max(0, ...bumps.map((b) => (b.push + (b.push > 0.9 ? 0.5 : 0.25)) * (1 - smooth((Math.hypot(Math.max(0, Math.abs(x - b.u) - b.hw), Math.max(0, Y - b.y1, b.y0 - Y)) - 0.3) / 6)))));
  }
  const grid = (dip) => (x, y) => {
    const a = clamp((x / w + 0.5) * nx, 0, nx - 1e-6);
    const b = clamp((-y / h) * ny, 0, ny - 1e-6);
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const k = j * (nx + 1) + i;
    return lerp(lerp(dip[k], dip[k + 1], a - i), lerp(dip[k + nx + 1], dip[k + nx + 2], a - i), b - j);
  };
  if (rigid) return onPlane(cloth, clear, grid(cloth), grid(under), { nx, ny, w, h, soft: POUCHES[p.type].style === 'mag' ? 0.6 * d : 0 });
  const at = grid(dip);
  // On a lid the lower edge rests on the cloth, with the load sagging down around the webbing.
  // The webbing itself is tucked in behind that edge.
  const rim = (q) => (p.face === 'lid' ? smooth(1 - Math.min(w / 2 - Math.abs(q.x), -q.y, h + q.y) / 2.2) : 0);
  // Where that edge crosses the pack's webbing it rides over it.
  const g = pk.faces[p.face];
  const ride = (y) => { let on = 0; for (let k = 0; k < g.rows; k++) on = Math.max(on, 1 - smooth((Math.abs(r.top + y - rowTop(g, k) + PALS.webbing / 2) - PALS.webbing / 2) / 0.5)); return on; };
  const sag = (q) => rim(q) * (q.z > -0.05 ? (0.4 - 0.36 * ride(q.y)) * (1 - smooth(q.z / 4)) : q.z + 0.2);
  return (q, n) => {
    if (p.face === 'lid' && q.z < -0.05) q.y = Math.max(q.y, 0.5 - h);
    // The load inside evens it out toward the front.
    const keep = 1 - 0.5 * clamp(q.z / d, 0, 1);
    if (n) {
      const e = 0.6;
      n.x -= ((at(q.x + e, q.y) - at(q.x - e, q.y)) / (2 * e)) * keep * n.z;
      n.y -= ((at(q.x, q.y + e) - at(q.x, q.y - e)) / (2 * e)) * keep * n.z;
      n.normalize();
    }
    q.z += at(q.x, q.y) * keep - sag(q);
  };
}

// A pouch with something hard in it stays flat. It lies on the cloth as evenly as it can, and tips or
// lifts just enough to clear a buckle. Its straps still reach down to the webbing behind it, and `soft`
// cm of cloth at its back stretches down to the pack where it stands off.
function onPlane(cloth, clear, at, under, { nx, ny, w, h, soft }) {
  const pts = cloth.map((z, k) => ({ x: ((k % (nx + 1)) / nx - 0.5) * w, y: (-h * Math.floor(k / (nx + 1))) / ny, z, clear: clear[k] }));
  // Lowest plane at a given tilt, and how far it then stands off on average. Cloth gives a little.
  const height = (b, c) => Math.max(...pts.map((q) => q.z + (q.clear || -0.3) - b * q.x - c * q.y));
  const cost = (b, c) => { const a = height(b, c); return pts.reduce((sum, q) => sum + (a + b * q.x + c * q.y - q.z) ** 2, 0); };
  let [b, c] = [0, 0];
  let least = cost(b, c);
  for (let step = 0.08; step > 0.002; step /= 2) for (let moved = true; moved;) {
    moved = false;
    for (const [db, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const [nb, nc] = [clamp(b + db * step, -0.3, 0.3), clamp(c + dc * step, -0.3, 0.3)];
      const v = cost(nb, nc);
      if (v < least - 1e-6) { [b, c, least, moved] = [nb, nc, v, true]; }
    }
  }
  const a = height(b, c);
  const up = new THREE.Vector3(-b, -c, 1).normalize();
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
  const level = new THREE.Quaternion();
  return (q, n) => {
    const { x, y, z } = q;
    // Straps behind the pouch: on the cloth at the back, on the pouch at the front.
    const on = smooth((z + 0.34) / 0.1);
    const plane = a + b * x + c * y;
    const firm = soft ? smooth(z / soft) : 1;
    const flat = V3(x, y, plane).addScaledVector(up, z).lerp(V3(x, y, Math.min(plane, under(x, y)) + z), 1 - firm);
    q.set(x, y, z + at(x, y)).lerp(flat, on);
    if (n && on > 0.5) n.applyQuaternion(level.clone().slerp(turn, firm));
  };
}

// Stuck to loop, its back takes the shape of what it is on.
export function stick(pk, p, surface) {
  const pose = pouchPose(pk, p);
  const r = pouchRect(pk, p);
  const fr = faceFrame(pk, p.face);
  const { w, h, d } = POUCHES[p.type].dims;
  // From the pouch's own frame to the face's.
  const at = (x, y) => (p.turn ? [r.u0 - y, (r.y0 + r.y1) / 2 + x] : [r.cu + x, r.top + y]);
  const [nx, ny] = [Math.ceil(w / 1.2), Math.ceil(h / 1.2)];
  const dip = Array.from({ length: (nx + 1) * (ny + 1) }, (_, k) => clamp(surface(...at(((k % (nx + 1)) / nx - 0.5) * w, (-h * Math.floor(k / (nx + 1))) / ny)).p.dot(fr.n) - fr.off, -2.5, 1));
  const off = (x, y) => {
    const [a, b] = [clamp((x / w + 0.5) * nx, 0, nx - 1e-6), clamp((-y / h) * ny, 0, ny - 1e-6)];
    const k = Math.floor(b) * (nx + 1) + Math.floor(a);
    return lerp(lerp(dip[k], dip[k + 1], a % 1), lerp(dip[k + nx + 1], dip[k + nx + 2], a % 1), b % 1);
  };
  const bend = (q, n) => {
    const keep = 1 - 0.5 * clamp(q.z / d, 0, 1);
    if (n) {
      n.x -= ((off(q.x + 0.6, q.y) - off(q.x - 0.6, q.y)) / 1.2) * keep * n.z;
      n.y -= ((off(q.x, q.y + 0.6) - off(q.x, q.y - 0.6)) / 1.2) * keep * n.z;
      n.normalize();
    }
    q.z += off(q.x, q.y) * keep;
  };
  return { bend, gap: pose.gap, rows: [], at };
}

// Around a waist the pouch bends with the belt, keeping its own width at every depth. `least` is the tightest
// radius it takes: past that its ends stand away from the belt.
function aroundWaist(pk, p, frame, gap, least = 0) {
  const pose = pouchPose(pk, p);
  const inv = pose.q.clone().invert();
  const { cu } = pouchRect(pk, p);
  const half = POUCHES[p.type].dims.w / 2 + 3;
  const step = 0.25;
  const N = 2 * Math.ceil(half / step);
  const table = Array.from({ length: N + 1 }, (_, k) => {
    const f = frame(cu - half + (2 * half * k) / N);
    const at = f.p.clone().sub(pose.position).applyQuaternion(inv);
    const n = f.n.clone().applyQuaternion(inv);
    return [at.x, at.z, n.x, n.z];
  });
  const lean = table.map(([, , x, z]) => Math.atan2(x, z));
  const ease = Math.min(1, (2 * half) / Math.max(1e-6, lean[N] - lean[0]) / (least || 1e-6));
  if (ease < 1) {
    const mid = N / 2;
    for (const way of [1, -1]) for (let k = mid + way; k >= 0 && k <= N; k += way) {
      const [from, to] = [lean[k - way] * ease, lean[k] * ease];
      const run = (way * 2 * half) / N;
      table[k] = [table[k - way][0] + run * Math.cos((from + to) / 2), table[k - way][1] - run * Math.sin((from + to) / 2), Math.sin(to), Math.cos(to)];
    }
  }
  const at = (u) => {
    const a = clamp(((u + half) / (2 * half)) * N, 0, N - 1e-6);
    const i = Math.floor(a);
    return table[i].map((v, k) => lerp(v, table[i + 1][k], a - i));
  };
  const turn = Math.atan2(at(3)[2], at(3)[3]) - Math.atan2(at(-3)[2], at(-3)[3]);
  const R = 6 / Math.max(0.06, turn);
  return (q, n) => {
    const [x, z, nx, nz] = at((q.x * R) / (R + Math.max(0, q.z)));
    const l = Math.hypot(nx, nz);
    const [s, c] = [nx / l, nz / l];
    q.x = x + s * (gap + q.z);
    q.z = z + c * (gap + q.z);
    if (n) n.set(n.x * c + n.z * s, n.y, n.z * c - n.x * s);
  };
}

// Magazines and tools do not bend, and filled hip packs only so far.
const HARD = new Set(['etool_pouch', 'multitool_pouch']);

export function seat(pk, p, surface, round, bumps = []) {
  const g = pk.faces[p.face];
  const def = POUCHES[p.type];
  const hip = g?.hip ? g.hipBelt : null;
  const pose = pouchPose(pk, p);
  // Stands in its pocket as it is.
  if (g?.pocket) return { bend: () => {}, gap: pose.gap, rows: [] };
  const belt = (least) => aroundWaist(pk, p, (u) => beltFrame(pk, u), pose.gap, least);
  const bend = isBelt(pk) ? belt(def.of ? 20 : 0)
    : hip ? aroundWaist(pk, p, (u) => hipFrame(pk, p.face, u), pose.gap)
      : onPanel(pk, p, surface, round, bumps, HARD.has(p.type) || def.style === 'mag');
  if (clipsOn(def)) return { bend, gap: pose.gap, rows: [] };
  const r = pouchRect(pk, p);
  const rowH = isBelt(pk) ? pk.width : hip ? hip.webbing : PALS.webbing;
  const [r0, r1] = usedRows(g, def, p.row);
  const rows = [];
  for (let k = r0; k < r1; k++) if (hasCell(g, p.col, k) || hasCell(g, Math.min(g.columns, p.col + def.footprint[0]) - 1, k)) rows.push(rowTop(g, k) - rowH / 2 - r.top);
  // A hip belt dips toward the front, and its webbing with it.
  const slope = hip ? (x) => hipFrame(pk, p.face, r.cu + x).p.y : () => 0;
  return { bend, ...(def.of && { shade: belt() }), gap: pose.gap, rows, rowH, rowAt: (y, x) => y + slope(x), low: -pose.gap + pose.floor + 0.02 + STRAP / 2 };
}

// Where a pouch's straps run: one per column on narrow pouches, one under each outer column on wide ones.
export function strapColumns({ footprint: [fw] }) {
  const cols = fw > 2 ? [0, fw - 1] : Array.from({ length: fw }, (_, c) => c);
  return cols.map((c) => (c - (fw - 1) / 2) * PALS.colPitch);
}
// Width of the webbing rows on a pouch's back, from seam to seam where there is room.
const FLAT_BACKED = new Set(['special', 'medical']);
export const ownSpan = (def) => (def.dims.w < 6 && FLAT_BACKED.has(def.style) ? def.dims.w - 0.7 : FLAT_BACKED.has(def.style) ? Math.min(def.dims.w - 4.4, Math.max(8, def.footprint[0] * PALS.colPitch)) : def.dims.w - (def.style === 'mag' ? 1.7 : 2.2));

// The pouch's straps: down behind each host row, out over each of its own.
export function weave(def, ck, s) {
  const g = new THREE.Group();
  if (!s.rows.length || def.style === 'hip') return g;
  const web = fabric(ck, 'web');
  const [fw] = def.footprint;
  const { h } = def.dims;
  const back = V3(0, 0, -1);
  for (const x of strapColumns(def)) {
    const rows = s.rows.map((y) => s.rowAt(y, x));
    const top = Math.min(-0.05, rows[0] + s.rowH / 2 + 1.2);
    const end = Math.max(-h + 0.4, rows.at(-1) - s.rowH / 2 - 1.2);
    const n = Math.max(12, Math.ceil((top - end) / 0.25));
    const pts = Array.from({ length: n + 1 }, (_, k) => {
      const y = lerp(top, end, k / n);
      const under = Math.max(...rows.map((yc) => 1 - smooth((Math.abs(y - yc) - s.rowH / 2) / 0.8)));
      // It comes out of the seam it is sewn into.
      return V3(x, y, lerp(lerp(-0.1, s.low, under), def.style === 'mag' ? 0.12 : 0.7, 1 - smooth((top - y) / 0.5)));
    });
    const nrm = pts.map((_, k) => {
      const t = pts[Math.min(n, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize();
      return V3(0, t.z, -t.y).multiplyScalar(Math.sign(t.y) || 1).normalize();
    });
    g.add(ribbon(pts, nrm.map((v) => (v.z > 0 ? v.negate() : v)), V3(1, 0, 0), PALS.webbing * 0.94, -STRAP / 2, STRAP / 2, web));
  }
  // Its own rows lie in the gaps between the host's. Not every gap has one.
  const span = ownSpan(def);
  for (const yc of s.rows) {
    const y = yc - (s.rowH + PALS.webbing) / 2;
    if (!def.backRows?.includes(Math.round((-y - def.palsTop) / PALS.webbing - 0.5))) continue;
    const pts = Array.from({ length: 25 }, (_, k) => V3(lerp(-span / 2, span / 2, k / 24), y, -s.gap + 0.05));
    // Sewn down at both ends and between the straps.
    const lift = (k) => 0.02 + 0.3 * (1 - Math.min(1, Math.abs(Math.sin((k / 24) * Math.PI * fw)) * 1.6));
    g.add(ribbon(pts.map((q, k) => q.clone().setZ(q.z + lift(k))), pts.map(() => back), V3(0, 1, 0), PALS.webbing * 0.94, 0, 0.09, web));
  }
  return g;
}

// Soft shade on the cloth around the pouch, where little light gets in.
const shadeMat = new THREE.MeshBasicMaterial({ color: '#0b0b09', vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  // Leaves the canvas's own transparency alone, so nothing shows where it has only air behind it.
  blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
export function contactShade(pk, p, s, surface) {
  const { w, h } = POUCHES[p.type].dims;
  const pose = pouchPose(pk, p);
  const inv = pose.q.clone().invert();
  const r = pouchRect(pk, p);
  const curved = isBelt(pk) || !!pk.faces[p.face]?.hip;
  const reach = 2;
  const [x0, x1] = [-w / 2 - reach, w / 2 + reach];
  let [y0, y1] = [-h - reach, reach];
  if (curved) [y0, y1] = [s.rows.at(-1) - s.rowH / 2, s.rows[0] + s.rowH / 2];
  else if (p.face !== 'lid' && !s.at) {
    const { yMin, yMax } = faceFrame(pk, p.face);
    [y0, y1] = [Math.max(y0, yMin + 1 - r.top), Math.min(y1, yMax - 1 - r.top)];
  }
  const nx = Math.ceil((x1 - x0) / 0.5);
  const ny = Math.max(2, Math.ceil((y1 - y0) / 0.5));
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const [x, y] = [lerp(x0, x1, i / nx), lerp(y0, y1, j / ny)];
    let q;
    let facing = 1;
    if (curved) {
      q = V3(x, s.rowAt(y, x), -0.03);
      (s.shade ?? s.bend)(q);
    } else {
      const [u, v] = s.at ? s.at(x, y) : [r.cu + x, r.top + y];
      const e = surface(u, v);
      facing = clamp((e.n.dot(pose.n) - 0.6) / 0.3, 0, 1);
      if (s.at) { const fr = faceFrame(pk, p.face); facing *= clamp(Math.min(fr.width / 2 - Math.abs(u - (fr.mid ?? 0)), v - fr.yMin, fr.yMax - v), 0, 1); }
      q = e.p.addScaledVector(e.n, 0.08).sub(pose.position).applyQuaternion(inv);
    }
    pos.push(q.x, q.y, q.z);
    const [dx, dy] = [Math.max(0, Math.abs(x) - w / 2 + 0.7), Math.max(0, y + 0.7, -h + 0.7 - y)];
    col.push(1, 1, 1, facing * 0.55 * Math.max(0, 1 - Math.hypot(dx, dy) / (reach + 0.6)) ** 2);
    if (i < nx && j < ny) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, shadeMat);
  m.userData.shade = true;
  m.raycast = () => {};
  return m;
}

// A pouch's soft body is domed on every side, but the back it is sewn to is a flat panel. Finds how
// far the back stands off its plane, in 1 cm cells, and presses that out.
export function flattenBack(group, { w, h }) {
  const [nx, ny] = [Math.ceil(w) + 3, Math.ceil(h) + 3];
  const low = new Float32Array(nx * ny).fill(9);
  const cell = (x, y) => [clamp(x + w / 2 + 1, 0, nx - 1.001), clamp(-y + 1, 0, ny - 1.001)];
  const each = (fn) => { for (const m of group.children) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) fn(a, i); } };
  each((a, i) => {
    const [x, y] = cell(a.getX(i), a.getY(i)).map(Math.round);
    low[y * nx + x] = Math.min(low[y * nx + x], a.getZ(i));
  });
  const floor = low.map((_, k) => {
    let least = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const [x, y] = [(k % nx) + i, Math.floor(k / nx) + j];
      if (x >= 0 && y >= 0 && x < nx && y < ny) least = Math.min(least, low[y * nx + x]);
    }
    return least > 8 ? 0 : clamp(least, 0, 1.6);
  });
  each((a, i) => {
    const [x, y] = cell(a.getX(i), a.getY(i));
    const [cx, cy] = [Math.floor(x), Math.floor(y)];
    const k = cy * nx + cx;
    const b = lerp(lerp(floor[k], floor[k + 1], x - cx), lerp(floor[k + nx], floor[k + nx + 1], x - cx), y - cy);
    const z = a.getZ(i);
    // The seam around the back lies low, close to what it is mounted on, rather than halfway up the side.
    const low = z - b * (1 - smooth((z - b) / 3));
    a.setZ(i, low > 0 ? low * (1 - 0.6 * (1 - smooth(low / 3))) : low);
  });
  return group;
}

// Moves every vertex of a baked pouch to where it lies once mounted.
export function press(group, bend) {
  const q = V3(0, 0, 0);
  const n = V3(0, 0, 0);
  for (const m of group.children) {
    m.geometry = m.geometry.clone();
    const { position, normal } = m.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      q.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i);
      bend(q, n);
      position.setXYZ(i, q.x, q.y, q.z);
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }
  return group;
}
