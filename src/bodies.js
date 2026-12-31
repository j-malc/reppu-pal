// The cloth shapes of packs and lids, and finding points on them. Everything else is laid on these. Units are cm.
import { SoftBody, V3, lerp } from './shapes.js';
import { LID_TOP_RISE, faceFrame, facePoint, lidBottom } from './layout.js';
import { niukkaBody } from './daypack.js';
import { hatkaBody } from './pouches.js';

const bodies = new Map();

export function packBody(pk) {
  if (bodies.has(pk) === false) {
    const { w, d } = pk.dims;
    const h = pk.bodyH ?? pk.dims.h;
    if (pk.style === 'niukka') return bodies.set(pk, niukkaBody(pk)).get(pk);
    if (pk.style === 'hatka') return bodies.set(pk, hatkaBody(pk.dims.h, -d / 2)).get(pk);
    const flap = pk.lid.type === 'flap';
    bodies.set(pk, new SoftBody(w, h, d, {
      r: flap ? 2.2 : 4.2, crown: flap ? [0.25, 0.4, 0.5] : [0.9, 1.5, 0.9], wrinkle: 0.22, seed: flap ? 2 : 5, center: [0, h / 2, 0],
      // Under a sloping lid the bag slopes too.
      warp: pk.lid.wall ? (q) => { q.y = Math.min(q.y, h / 2 + 0.6 - 0.83 * Math.max(0, q.z - 3)); } : null,
    }));
  }
  return bodies.get(pk);
}

// Point on an upright pack face at face coordinates (u, y).
export const onFace = (pk, face, u, y) => packBody(pk).eval(wrapPoint(pk, face, u, y));

// Face coordinates past the flat part of a panel run on around the corner.
function wrapPoint(pk, face, u, y) {
  const fr = faceFrame(pk, face);
  if (pk.faces[face]?.corner) return facePoint(fr, u, y, 0);
  const r = packBody(pk).r;
  const flat = fr.width / 2 - r;
  const over = Math.abs(u) - flat;
  if (over <= 0) return facePoint(fr, u, y, 0);
  const a = Math.min(over / r, Math.PI / 2);
  const rest = Math.max(0, over - (Math.PI / 2) * r);
  return facePoint(fr, Math.sign(u) * (flat + r * Math.sin(a)), y, -r * (1 - Math.cos(a)) - rest);
}

// The Jääkäri's fold-over lid as one sheet of fabric. b runs from the hinge at the back, over the
// top and down the front; x runs across, with the edges draping over the pack's sides. The lower
// corners are cut at an angle.
export function flapSurface(pk) {
  const { w, d } = pk.dims;
  const { drape = 2, proud = 0.75, cut = 4.6, cutIn = 3.4, fold, profile, wall } = pk.lid;
  const wf = w / 2 - 1.1;
  const rc = 1.4;
  const line = profile ? profiled(profile, lidBottom(pk)) : folded((pk.bodyH ?? pk.dims.h) + LID_TOP_RISE, -d / 2 - 0.12, d / 2 + proud, lidBottom(pk));
  const { length } = line;
  const at = (b, x) => {
    const { p, n } = line.at(b);
    // Drawn in toward the back, where it is sewn to the pack's rounded corners. A lid that runs down
    // over the back edge closes around those corners like a box lid.
    const wb = wf - (fold || line.seam ? 0 : 0.8 * Math.max(0, 1 - b / 4) ** 2);
    const over = Math.abs(x) - wb;
    // Dead straight where it starts to roll up.
    const sag = (fold ? Math.min(1, b / 4) : line.seam ? Math.min(1, Math.max(0, b / line.seam) ** 2) : 1) * (0.12 * Math.sin(x * 0.5 + b * 0.35) + 0.1 * Math.sin(b * 0.8 - x * 0.23));
    if (over <= 0) return { p: p.add(V3(x, 0, 0)).addScaledVector(n, sag - 0.1), n };
    const s = Math.sign(x);
    const a = Math.min(over / rc, 1.5);
    const rest = Math.max(0, over - 1.5 * rc);
    const out = wb + rc * Math.sin(a) + rest * Math.cos(a);
    const drop = rc * (1 - Math.cos(a)) + rest * Math.sin(a);
    return {
      p: p.add(V3(s * out, 0, 0)).addScaledVector(n, sag - 0.1 - drop),
      n: n.clone().multiplyScalar(Math.cos(a)).add(V3(s * Math.sin(a), 0, 0)).normalize(),
    };
  };
  const halfWidth = (b) => {
    // `wall` is the height a boxy lid's sides come down to.
    let side = 0;
    if (wall) for (let k = -4; k <= 4; k++) { const { p, n } = line.at(b + k); side += (Math.max(0, p.y - wall) * Math.min(1, 1.25 * n.y)) / 9; }
    const full = w / 2 + drape + side;
    if (fold) return full;
    // Where it is one piece with the back panel it is only as wide as that.
    if (line.seam && b < 7) { const k = b / 7; return w / 2 - 0.1 + (full - w / 2 + 0.1) * k * k * (3 - 2 * k); }
    const t = Math.max(0, (b - (length - cut)) / cut);
    return full - t * (full - (w / 2 - cutIn));
  };
  return { at, halfWidth, length, seam: line.seam, yToB: line.yToB, zToB: line.zToB };
}

// Side view of a plain lid: up from behind the webbing band on the back, flat top, one rounded fold, straight down
// the front.
function folded(top, z0, zf, bottom) {
  const rf = 2.2;
  const rb = 2;
  const seam = 1.7;
  const zt = z0 + rb;
  const L0 = seam + (Math.PI / 2) * rb;
  const L1 = L0 + zf - rf - zt;
  const L2 = L1 + (Math.PI / 2) * rf;
  const at = (b) => {
    if (b <= seam) return { p: V3(0, top - rb - seam + b, z0), n: V3(0, 0, -1) };
    if (b <= L0) {
      const a = (b - seam) / rb;
      return { p: V3(0, top - rb + rb * Math.sin(a), zt - rb * Math.cos(a)), n: V3(0, Math.sin(a), -Math.cos(a)) };
    }
    if (b <= L1) return { p: V3(0, top, zt + b - L0), n: V3(0, 1, 0) };
    if (b <= L2) {
      const a = (b - L1) / rf;
      return { p: V3(0, top - rf + rf * Math.cos(a), zf - rf + rf * Math.sin(a)), n: V3(0, Math.cos(a), Math.sin(a)) };
    }
    return { p: V3(0, top - rf - (b - L2), zf), n: V3(0, 0, 1) };
  };
  return { at, length: L2 + (top - rf - bottom), yToB: (y) => L2 + (top - rf - y), zToB: (z) => L0 + z - zt, seam: L0 };
}

// Side view given as [z, y, corner radius] points from the back, ending with the straight front.
function profiled(points, bottom) {
  const last = points.at(-1);
  const pts = [...points.map(([z, y]) => [z, y]), [last[0], bottom]];
  const path = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]];
    const toward = (q) => { const l = Math.hypot(q[0] - b[0], q[1] - b[1]); const k = Math.min(points[i][2], l * 0.48) / l; return [b[0] + (q[0] - b[0]) * k, b[1] + (q[1] - b[1]) * k]; };
    const [p, q] = [toward(a), toward(c)];
    for (let k = 0; k <= 10; k++) { const t = k / 10; const u = 1 - t; path.push([0, 1].map((m) => u * u * p[m] + 2 * u * t * b[m] + t * t * q[m])); }
  }
  path.push(pts.at(-1));
  const len = [0];
  for (let k = 1; k < path.length; k++) len.push(len[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  const length = len.at(-1);
  const spot = (b) => {
    const s = Math.min(length, Math.max(0, b));
    let k = 1;
    while (k < len.length - 1 && len[k] < s) k++;
    const t = (s - len[k - 1]) / (len[k] - len[k - 1] || 1);
    return [0, 1].map((m) => lerp(path[k - 1][m], path[k][m], t));
  };
  const at = (b) => {
    const [z, y] = spot(b);
    const [p, q] = [spot(b - 0.4), spot(b + 0.4)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return { p: V3(0, y, z), n: V3(0, (q[0] - p[0]) / l, -(q[1] - p[1]) / l) };
  };
  // Heights above the straight part count on along the cloth.
  return { at, length, yToB: (y) => length - (y - bottom) };
}

// Rounded loaf of the Kantamus's floating lid: leans back at the front, and its lower edge rises
// toward the back.
const lids = new Map();

export function floatingLid(pk) {
  if (lids.has(pk)) return lids.get(pk);
  const { w, d } = pk.dims;
  const { top, front, back } = pk.lid;
  const lw = w + 1.4;
  const h = top - front;
  const ld = d + 2;
  const lean = h * 0.36;
  const lid = new SoftBody(lw, h, ld, {
    r: 3.4, crown: [1.4, 2.2, 0.9], wrinkle: 0.4, seed: 8, center: [0, (top + front) / 2, 0.6], openBottom: true,
    warp: (q) => {
      const down = Math.max(0, 0.5 - q.y / h);
      const rear = 0.5 - q.z / ld;
      const up = Math.max(0, q.y / h + 0.5);
      q.y += down * rear * (back - front) + down * (1 - rear) * 1.3 * Math.cos((q.x / lw) * Math.PI);
      if (q.z > 0) q.z -= lean * up ** 1.7 * (q.z / (ld / 2));
      else q.z += 2.5 * up ** 2 * (-q.z / (ld / 2));
      q.x *= 1 - 0.07 * up * up;
    },
  });
  lids.set(pk, lid);
  return lid;
}

// Surface under the loop field, patch and label: (x, y) in front view -> { p, n }.
export function lidFront(pk) {
  if (pk.lid.type === 'none') return (x, y) => onFace(pk, 'front', x, y);
  if (pk.lid.type === 'flap') {
    const s = flapSurface(pk);
    return (x, y) => s.at(s.yToB(y), x);
  }
  const lid = floatingLid(pk);
  const z = pk.dims.d / 2 + 1.6;
  return (x, y) => lid.eval(V3(x, y, z));
}
