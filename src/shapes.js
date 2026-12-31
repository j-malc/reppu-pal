// Geometry building blocks: soft fabric bodies, webbing ribbons, padded straps, buckles.
import * as THREE from 'three';
import { UV_SPAN } from './materials.js';

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
// From 0 to 1, easing in and out.
export const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

// Cheap smooth wobble in [0, 1] for fabric wrinkles.
function wobble(x, y, z, s) {
  const a = Math.sin(x * 0.52 + 1.7 * Math.sin(y * 0.31 + s) + s * 2.1);
  const b = Math.sin(y * 0.44 + 1.4 * Math.sin(z * 0.37 + x * 0.21 - s) + s);
  const c = Math.sin((x + y) * 0.9 + z * 0.8 + 1.3 * a + s * 3.3);
  return 0.5 + (a * b * 0.7 + c * 0.3) * 0.5;
}

// ---------------------------------------------------------------- soft body
// A stuffed fabric box. It starts as a rounded box of the item's real size, then every face sinks
// toward its edges by `crown` (so the listed size is what you'd measure across the belly), gets
// wrinkles, and is finally bent by an optional `warp`. eval() finds the surface under any point,
// which is how webbing, zips and patches follow the shape they are sewn to.
export class SoftBody {
  constructor(w, h, d, { r = 1.5, crown = 0.5, wrinkle = 0.12, seed = 1, warp = null, center = [0, 0, 0], openBottom = false } = {}) {
    this.half = [w / 2, h / 2, d / 2];
    this.r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
    this.crown = Array.isArray(crown) ? crown : [crown, crown, crown];
    Object.assign(this, { wrinkle, seed, warp, openBottom });
    this.center = V3(...center);
  }

  // Local reference point -> { q: displaced local point, n: reference normal }.
  project(p) {
    const { half, r, crown } = this;
    const c = [p.x, p.y, p.z];
    const lo = half.map((k, i) => (i === 1 && this.openBottom ? -k : -(k - r)));
    const inner = c.map((x, i) => clamp(x, lo[i], half[i] - r));
    let n = c.map((x, i) => x - inner[i]);
    const len = Math.hypot(...n);
    let q;
    if (len < 1e-5) {
      const rel = c.map((x, i) => Math.abs(x) / half[i]);
      const k = rel.indexOf(Math.max(...rel));
      n = [0, 0, 0];
      n[k] = Math.sign(c[k]) || 1;
      q = [...c];
      q[k] = n[k] * half[k];
    } else {
      n = n.map((x) => x / len);
      q = inner.map((x, i) => x + n[i] * r);
    }
    const slack = q.map((x, i) => 1 - Math.abs(clamp(x / half[i], -1, 1)) ** 2.6);
    let inset = 0;
    for (let i = 0; i < 3; i++) inset += n[i] * n[i] * crown[i] * (1 - slack[(i + 1) % 3] * slack[(i + 2) % 3]);
    if (this.wrinkle) inset += this.wrinkle * wobble(q[0], q[1], q[2], this.seed);
    const out = V3(...q.map((x, i) => x - n[i] * inset));
    if (this.warp) this.warp(out);
    return { q: out, n };
  }

  // Surface point and outward normal under (or over) a point given in the parent's frame.
  eval(p) {
    const l = p.clone().sub(this.center);
    const { q, n } = this.project(l);
    const N = V3(...n);
    const a = Math.abs(N.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0);
    const t1 = a.cross(N).normalize();
    const t2 = N.clone().cross(t1);
    const e = 0.12;
    const at = (t, k) => this.project(l.clone().addScaledVector(t, k)).q;
    const d1 = at(t1, e).sub(at(t1, -e));
    const d2 = at(t2, e).sub(at(t2, -e));
    const nn = d1.cross(d2);
    if (nn.lengthSq() < 1e-12) nn.copy(N);
    nn.normalize();
    if (nn.dot(N) < 0) nn.negate();
    return { p: q.add(this.center), n: nn };
  }

  // Outline of the body where `axis` = value, as surface points in the parent's frame.
  section(axis, value, count = 72) {
    const i = 'xyz'.indexOf(axis);
    const [a, b] = [(i + 1) % 3, (i + 2) % 3];
    const pts = [];
    for (let k = 0; k < count; k++) {
      const t = (k / count) * Math.PI * 2;
      const c = [0, 0, 0];
      // Unit square walked by angle, so corners get their share of points.
      const m = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
      c[a] = Math.cos(t) * m * this.half[a];
      c[b] = Math.sin(t) * m * this.half[b];
      c[i] = value - this.center.getComponent(i);
      pts.push(this.project(V3(...c)).q.add(this.center));
    }
    return pts;
  }

  // Without what lies further forward than `front`, if that is given.
  geometry(step = 1, front = Infinity) {
    const K = 4;
    const { half, r } = this;
    const segs = half.map((k) => 2 * K + Math.max(2, Math.ceil((2 * (k - r)) / step)));
    const geo = new THREE.BoxGeometry(2, 2, 2, ...segs);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const remap = (t, axis) => {
      const n = segs[axis];
      const i = Math.round(((t + 1) / 2) * n);
      const flat = half[axis] - r;
      if (i <= K) return -flat - r * Math.tan((Math.PI / 4) * (1 - i / K));
      if (i >= n - K) return flat + r * Math.tan((Math.PI / 4) * (1 - (n - i) / K));
      return -flat + (2 * flat * (i - K)) / (n - 2 * K);
    };
    const keys = [];
    const most = front - this.center.z;
    const kept = [];
    for (let i = 0; i < pos.count; i++) {
      const c = V3(remap(pos.getX(i), 0), remap(pos.getY(i), 1), remap(pos.getZ(i), 2));
      kept.push(c.z < most);
      c.z = Math.min(c.z, most);
      // An open lower edge is a hem, not a rounded corner: keep the underside out of its shading.
      const under = this.openBottom && nor.getY(i) < -0.5 ? 'under' : '';
      keys.push(`${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)}${under}`);
      const g = c.clone().add(this.center);
      // Unrolled from the front face, so a print runs on around every corner instead of mirroring.
      const [cx, cy] = this.center.toArray();
      const back = half[2] - c.z;
      let [u, v] = [g.x, g.y];
      if (Math.abs(nor.getX(i)) > 0.5) u = cx + Math.sign(c.x) * (half[0] + back);
      else if (Math.abs(nor.getY(i)) > 0.5) v = cy + Math.sign(c.y) * (half[1] + back);
      else if (nor.getZ(i) < 0) u = cx + 3 * half[0] + 2 * half[2] - c.x;
      uv.setXY(i, u / UV_SPAN, v / UV_SPAN);
      const { q } = this.project(c);
      pos.setXYZ(i, q.x + this.center.x, q.y + this.center.y, q.z + this.center.z);
    }
    geo.clearGroups();
    if (kept.includes(false)) {
      const all = Array.from(geo.index.array);
      geo.setIndex(all.filter((_, k) => [0, 1, 2].some((j) => kept[all[k - (k % 3) + j]])));
    }
    // Shared normals across the box's face borders, so rounded edges shade smoothly.
    geo.computeVertexNormals();
    const sum = new Map();
    keys.forEach((k, i) => {
      const s = sum.get(k) ?? V3(0, 0, 0);
      sum.set(k, s.add(V3(nor.getX(i), nor.getY(i), nor.getZ(i))));
    });
    keys.forEach((k, i) => {
      const s = sum.get(k).clone().normalize();
      nor.setXYZ(i, s.x, s.y, s.z);
    });
    return geo;
  }

  mesh(material, step, front) {
    return mesh(this.geometry(step, front), material);
  }
}

export function mesh(geo, material) {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Pieces are mapped 0 to 1 over their own size by default. Cut from cloth, they need the pattern at
// its real size instead: `su` and `sv` are how many cm one UV unit covers. Each piece starts at its
// own place in the pattern, as if cut from a different spot on the roll.
function asCloth(geo, material, su, sv) {
  if (!material.userData.cloth) return geo;
  const { uv, position: p } = geo.attributes;
  const [ou, ov] = [p.getX(0) + p.getZ(0), p.getY(0)];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * su + ou) / UV_SPAN, (uv.getY(i) * sv + ov) / UV_SPAN);
  return geo;
}

// ---------------------------------------------------------------- ribbons

// Band swept along points with outward normals. `band` spans its width (one vector or one per
// point); `inner` and `outer` are heights off the surface, numbers or functions of the index.
export function ribbon(points, normals, band, width, inner, outer, material) {
  const hw = width / 2;
  const pos = [];
  const uv = [];
  const idx = [];
  const n = points.length;
  const f = (x) => (typeof x === 'function' ? x : () => x);
  const fi = f(inner);
  const fo = f(outer);
  const bands = Array.isArray(band) ? band : points.map(() => band);
  const at = (k, off, s) => points[k].clone().addScaledVector(normals[k], off).addScaledVector(bands[k], s);
  const travel = points[1].clone().sub(points[0]);
  const flip = bands[0].clone().cross(travel).dot(normals[0]) < 0;
  const len = [0];
  for (let k = 1; k < n; k++) len.push(len[k - 1] + points[k].distanceTo(points[k - 1]));
  const strip = (a, b, va, vb) => {
    const base = pos.length / 3;
    for (let k = 0; k < n; k++) {
      pos.push(...a(k).toArray(), ...b(k).toArray());
      uv.push(len[k] / width, va, len[k] / width, vb);
    }
    for (let k = 0; k < n - 1; k++) {
      const i = base + 2 * k;
      if (flip) idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
      else idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
  };
  strip((k) => at(k, fo(k), -hw), (k) => at(k, fo(k), hw), 0, 1);
  strip((k) => at(k, fi(k), hw), (k) => at(k, fi(k), -hw), 1, 0);
  strip((k) => at(k, fo(k), hw), (k) => at(k, fi(k), hw), 1, 0.97);
  strip((k) => at(k, fi(k), -hw), (k) => at(k, fo(k), -hw), 0.03, 0);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(asCloth(geo, material, width, width), material);
}

// Ribbon sewn flat to a surface. `surf(t)` gives { p, n } for t in [0, 1]; the width runs square
// to the path.
export function sewn(surf, width, inner, outer, material, count = 40) {
  const pts = [];
  const nrm = [];
  for (let k = 0; k <= count; k++) {
    const { p, n } = surf(k / count);
    pts.push(p);
    nrm.push(n);
  }
  const bands = pts.map((_, k) => {
    const t = pts[Math.min(k + 1, count)].clone().sub(pts[Math.max(k - 1, 0)]);
    return nrm[k].clone().cross(t).normalize();
  });
  return ribbon(pts, nrm, bands, width, inner, outer, material);
}

// Thin sheet over a surface: fn(a, b) gives { p, n } for a, b in [0, 1]; lifted by `lift` with
// skirts down to the surface. UVs run 0 to `su` / `sv`.
export function sheet(fn, nx, ny, lift, material, su = 1, sv = 1) {
  const pos = [];
  const uv = [];
  const idx = [];
  const grid = (off) => {
    const base = pos.length / 3;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const { p, n } = fn(i / nx, j / ny);
      p.addScaledVector(n, off(i, j));
      pos.push(p.x, p.y, p.z);
      uv.push((i / nx) * su, (j / ny) * sv);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = base + j * (nx + 1) + i;
      idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
    }
  };
  grid((i, j) => (i === 0 || j === 0 || i === nx || j === ny ? lift * 0.4 : lift));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Callers that already give real sizes pass su and sv.
  if (su === 1 && sv === 1) {
    const far = (a, b) => fn(...a).p.distanceTo(fn(...b).p);
    asCloth(geo, material, far([0, 0.5], [0.5, 0.5]) + far([0.5, 0.5], [1, 0.5]), far([0.5, 0], [0.5, 0.5]) + far([0.5, 0.5], [0.5, 1]));
  }
  return mesh(geo, material);
}

// Smooth face for something too stiff to follow wrinkles: the best quadratic fit to a patch of
// surface, raised until it just clears the highest wrinkle. fn(x, y) gives { p, n }; so does the
// result.
export function bridge(fn, cx, cy, w, h) {
  const basis = (x, y) => { const a = (x - cx) / (w / 2); const b = (y - cy) / (h / 2); return [1, a, b, a * a, a * b, b * b]; };
  const M = Array.from({ length: 6 }, () => new Array(9).fill(0));
  const samples = [];
  for (let i = 0; i <= 24; i++) for (let j = 0; j <= 14; j++) {
    const x = cx + (i / 24 - 0.5) * w;
    const y = cy + (j / 14 - 0.5) * h;
    const { p } = fn(x, y);
    samples.push([x, y, p]);
    const f = basis(x, y);
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) M[r][c] += f[r] * f[c];
      p.toArray().forEach((v, k) => { M[r][6 + k] += f[r] * v; });
    }
  }
  // Least squares, by elimination on the normal equations.
  for (let c = 0; c < 6; c++) {
    let best = c;
    for (let r = c + 1; r < 6; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
    [M[c], M[best]] = [M[best], M[c]];
    for (let r = 0; r < 6; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let q = c; q < 9; q++) M[r][q] -= k * M[c][q];
    }
  }
  const at = (x, y) => {
    const f = basis(x, y);
    return V3(...[0, 1, 2].map((k) => f.reduce((sum, v, r) => sum + (v * M[r][6 + k]) / M[r][r], 0)));
  };
  const face = (x, y) => {
    const e = 0.05;
    const n = at(x + e, y).sub(at(x - e, y)).cross(at(x, y + e).sub(at(x, y - e))).normalize();
    return { p: at(x, y), n };
  };
  let raise = -Infinity;
  for (const [x, y, p] of samples) {
    const s = face(x, y);
    raise = Math.max(raise, p.sub(s.p).dot(s.n));
  }
  return (x, y) => { const s = face(x, y); s.p.addScaledVector(s.n, raise); return s; };
}

// The same for a piece supple enough to bend with the shape under it, though not with its wrinkles:
// follows a smoothed copy of the surface, lifted where a wrinkle would come through.
export function drape(fn, cx, cy, w, h) {
  const step = 0.6;
  const [nx, ny] = [w, h].map((k) => Math.max(4, Math.ceil(k / step)));
  const plate = bridge(fn, cx, cy, w, h);
  const at = (i, j) => [cx + (i / nx - 0.5) * w, cy + (j / ny - 0.5) * h];
  const blur = (v, passes) => {
    for (let k = 0; k < passes; k++) for (const [di, dj] of [[1, 0], [0, 1]]) {
      const was = [...v];
      const get = (i, j) => was[j * (nx + 1) + i];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        // Carried on in a straight line past the edges.
        const past = (s) => {
          const [a, b] = [i + s * di, j + s * dj];
          return a < 0 || b < 0 || a > nx || b > ny ? 2 * get(i, j) - get(i - s * di, j - s * dj) : get(a, b);
        };
        v[j * (nx + 1) + i] = (past(-1) + 2 * get(i, j) + past(1)) / 4;
      }
    }
    return v;
  };
  const real = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const [x, y] = at(i, j);
    const s = plate(x, y);
    real.push(fn(x, y).p.sub(s.p).dot(s.n));
  }
  const off = blur([...real], 14);
  // Widest wrinkle nearby, spread out so that the lift is smooth too.
  const proud = real.map((v, k) => {
    let most = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const [i, j] = [(k % (nx + 1)) + di, Math.floor(k / (nx + 1)) + dj];
      if (i >= 0 && j >= 0 && i <= nx && j <= ny) { const q = j * (nx + 1) + i; most = Math.max(most, real[q] - off[q]); }
    }
    return most;
  });
  blur(proud, 6);
  const cubic = (p, t) => p[1] + 0.5 * t * (p[2] - p[0] + t * (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3] + t * (3 * (p[1] - p[2]) + p[3] - p[0])));
  const lift = (x, y) => {
    const [a, b] = [clamp(((x - cx) / w + 0.5) * nx, 0, nx - 1e-6), clamp(((y - cy) / h + 0.5) * ny, 0, ny - 1e-6)];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const get = (u, v) => { const k = clamp(v, 0, ny) * (nx + 1) + clamp(u, 0, nx); return off[k] + proud[k]; };
    return cubic([-1, 0, 1, 2].map((dv) => cubic([-1, 0, 1, 2].map((du) => get(i + du, j + dv)), a - i)), b - j);
  };
  const point = (x, y) => { const s = plate(x, y); return s.p.addScaledVector(s.n, lift(x, y)); };
  return (x, y) => {
    const e = 0.3;
    return { p: point(x, y), n: point(x + e, y).sub(point(x - e, y)).cross(point(x, y + e).sub(point(x, y - e))).normalize() };
  };
}

// Flat piece with real thickness lying on fn, from height z0 to z1. The front's UVs run 0 to 1.
export function slab(fn, cx, cy, w, h, z0, z1, material) {
  const nx = 16;
  const ny = 8;
  const pos = [];
  const uv = [];
  const idx = [];
  const soft = Math.min(0.12, (z1 - z0) / 2);
  const vert = (a, b, z, inset = 0) => {
    const { p, n } = fn(cx + (a - 0.5) * (w - 2 * inset), cy + (b - 0.5) * (h - 2 * inset));
    p.addScaledVector(n, z);
    pos.push(p.x, p.y, p.z);
    uv.push(a, b);
  };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) vert(i / nx, j / ny, z1, soft);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i;
    idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
  }
  // Around the edge: a small bevel, then straight down.
  const rim = [];
  for (let i = 0; i < nx; i++) rim.push([i / nx, 0]);
  for (let j = 0; j < ny; j++) rim.push([1, j / ny]);
  for (let i = nx; i > 0; i--) rim.push([i / nx, 1]);
  for (let j = ny; j >= 0; j--) rim.push([0, j / ny]);
  for (const [za, ia, zb, ib] of [[z1, soft, z1 - soft, 0], [z1 - soft, 0, z0, 0]]) {
    const base = pos.length / 3;
    for (const [a, b] of rim) { vert(a, b, za, ia); vert(a, b, zb, ib); }
    for (let k = 0; k < rim.length - 1; k++) {
      const q = base + 2 * k;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(asCloth(geo, material, w, h), material);
}

// Padded strap: a rounded, flattened section swept along a path.
export function pad(points, normals, bands, widthAt, thick, material) {
  const S = 16;
  const pos = [];
  const uv = [];
  const idx = [];
  const n = points.length;
  let len = 0;
  points.forEach((p, k) => {
    if (k) len += p.distanceTo(points[k - 1]);
    const hw = widthAt(k / (n - 1)) / 2;
    for (let s = 0; s <= S; s++) {
      const a = (s / S) * Math.PI * 2;
      const sq = (x, e) => Math.sign(x) * Math.abs(x) ** e;
      const x = hw * sq(Math.cos(a), 0.45);
      const y = (thick / 2) * sq(Math.sin(a), 0.7);
      const q = p.clone().addScaledVector(bands[k], x).addScaledVector(normals[k], y);
      pos.push(q.x, q.y, q.z);
      uv.push(x / UV_SPAN, len / UV_SPAN);
    }
  });
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < S; s++) {
    const a = k * (S + 1) + s;
    idx.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1);
  }
  for (const k of [0, n - 1]) {
    const c = pos.length / 3;
    pos.push(points[k].x, points[k].y, points[k].z);
    uv.push(0, 0);
    for (let s = 0; s < S; s++) {
      const a = k * (S + 1) + s;
      idx.push(...(k === 0 ? [c, a + 1, a] : [c, a, a + 1]));
    }
  }
  // Make the winding face outward whatever the handedness of the frame.
  const t = points[1].clone().sub(points[0]);
  if (bands[0].clone().cross(normals[0]).dot(t) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, material);
}

export function cord(points, radius, material, closed = false, count = 48) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return mesh(asCloth(new THREE.TubeGeometry(curve, count, radius, 7, closed), material, curve.getLength(), 2 * Math.PI * radius), material);
}

export function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = mesh(asCloth(new THREE.BoxGeometry(w, h, d), material, Math.max(w, d), h), material);
  m.position.set(x, y, z);
  return m;
}

// ---------------------------------------------------------------- hardware
// Local frame for all buckles: webbing runs along y, back at z = 0, front toward +z.

const geoCache = new Map();
function cached(key, make) {
  if (geoCache.has(key) === false) geoCache.set(key, make());
  return geoCache.get(key);
}

function plate(points, depth, bevel = 0.12, hole = null) {
  const path = (pts) => pts.map(([x, y]) => new THREE.Vector2(x, y));
  const s = new THREE.Shape();
  s.moveTo(...points[0]);
  path(points.slice(1)).forEach((p) => s.lineTo(p.x, p.y));
  s.closePath();
  if (hole) s.holes.push(new THREE.Path(path(hole)));
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, bevel);
  return g;
}
const rect = (hw, y0, y1) => [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]];

// Side-release buckle for 25 mm webbing, 5.6 cm long: waisted body, two release arms, slotted ends.
export function srBuckle(material, web) {
  const g = new THREE.Group();
  const curve = (y0, y1, f, n = 8) => Array.from({ length: n + 1 }, (_, k) => {
    const t = k / n;
    return [f(t), y0 + (y1 - y0) * t];
  });
  const side = curve(-1.55, 1.55, (t) => 1.62 - 0.62 * Math.sin(Math.PI * Math.min(1, t * 1.25)) ** 1.5 - 0.1 * t);
  const body = cached('sr-body', () => plate([...side, ...side.map(([x, y]) => [-x, y]).reverse()], 0.85, 0.16));
  const arm = cached('sr-arm', () => {
    const outer = curve(-0.95, 1.0, (t) => 1.62 + 0.14 * Math.sin(Math.PI * t));
    const inner = curve(1.0, -0.95, (t) => 1.3 - 0.1 * Math.sin(Math.PI * t));
    return plate([...outer, ...inner], 0.6, 0.1);
  });
  const slot = cached('sr-slot', () => plate(rect(1.62, -0.62, 0.62), 0.6, 0.13, [[-1.25, -0.22], [-1.25, 0.26], [1.25, 0.26], [1.25, -0.22]]));
  g.add(mesh(body, material));
  const a = mesh(arm, material);
  a.position.z = 0.1;
  const b = a.clone();
  b.rotation.z = Math.PI;
  b.position.y = 0.05;
  g.add(a, b);
  for (const y of [2.1, -2.1]) {
    const s = mesh(slot, material);
    s.position.set(0, y, 0.08);
    // Webbing passing through the slot.
    g.add(s, box(2.5, 0.6, 0.12, web, 0, y, 0.3));
  }
  return g;
}

// Ladderlock or slider: a framed plate with a cross bar.
export function ladderlock(material, width = 2.54) {
  const g = new THREE.Group();
  const hw = width / 2 + 0.45;
  const frame = cached(`ladder-${width}`, () => plate(rect(hw, -1.1, 1.1), 0.55, 0.12, [[-hw + 0.42, -0.62], [-hw + 0.42, 0.62], [hw - 0.42, 0.62], [hw - 0.42, -0.62]]));
  g.add(mesh(frame, material));
  g.add(box(hw * 2 - 0.6, 0.4, 0.4, material, 0, 0, 0.35));
  return g;
}

// Ladderlock at the end of a shoulder strap. The webbing goes over its bar, and a thumb tab at its lower edge lets it out.
export function strapLock(material) {
  const g = new THREE.Group();
  g.add(mesh(cached('strap-lock', () => plate([
    ...arc(1.35, 0.72, 0.4, 0, 90, 4), ...arc(-1.35, 0.72, 0.4, 90, 180, 4), [-1.72, -0.55], [-1.62, -0.95], [-1.3, -1.35], [-0.85, -1.7], [-0.4, -1.9], [0.4, -1.9], [0.85, -1.7], [1.3, -1.35], [1.62, -0.95], [1.72, -0.55],
  ], 0.55, 0.12, [[-1.32, -0.62], [-1.32, 0.62], [1.32, 0.62], [1.32, -0.62]])), material));
  g.add(box(2.8, 0.4, 0.4, material, 0, 0, 0.35));
  return g;
}

// The same slide in thin steel.
export function flatSlide(material) {
  const m = slide(material);
  m.scale.z = 0.4;
  return m;
}

// Slide for 25 mm webbing with rounded corners. The webbing comes up through it over a bar in the middle,
// which it hides.
export function slide(material) {
  return mesh(cached('slide', () => plate([[1.1, 0.62, 0], [-1.1, 0.62, 90], [-1.1, -0.62, 180], [1.1, -0.62, 270]].flatMap(([x, y, a]) => arc(x, y, 0.5, a, a + 90, 5)), 0.46, 0.12, [[-1.44, -0.98], [-1.44, 0.98], [1.44, 0.98], [1.44, -0.98]])), material);
}

const arc = (cx, cy, r, a0, a1, n = 10) => Array.from({ length: n + 1 }, (_, k) => {
  const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
});

// Slide with a big rounded thumb tab on its forward edge, for wide belts pulled forward.
export function pullBuckle(material, width) {
  const g = new THREE.Group();
  const hw = width / 2 + 0.6;
  const shape = cached(`pull-${width}`, () => plate([
    [-hw, -1.7], [hw, -1.7], ...arc(hw - 0.7, 0.9, 0.7, 0, 50, 4),
    ...arc(0, 0.2, hw * 0.98, 48, 132, 12), ...arc(-hw + 0.7, 0.9, 0.7, 130, 180, 4),
  ], 0.62, 0.16, [[-hw + 0.6, -1.15], [-hw + 0.6, 0.95], [hw - 0.6, 0.95], [hw - 0.6, -1.15]]));
  g.add(mesh(shape, material), box(hw * 2 - 0.8, 0.5, 0.5, material, 0, -0.1, 0.42));
  return g;
}

// Hook-over belt buckle for 50 mm webbing: a curved plate with a slot, hooked over a framed half.
export function bergBuckle(material, web) {
  const g = new THREE.Group();
  const plateGeo = cached('berg-plate', () => plate([[-3.3, -0.6], [-3.3, 2.3], ...arc(-2.3, 2.6, 1, 180, 110, 5), ...arc(0, 0.2, 3.5, 118, 62, 8), ...arc(2.3, 2.6, 1, 70, 0, 5), [3.3, 2.3], [3.3, -0.6]], 0.75, 0.2, [[-2.55, 0.1], [-2.55, 0.75], [2.55, 0.75], [2.55, 0.1]]));
  const frame = cached('berg-frame', () => plate([[-3.2, -3.7], [3.2, -3.7], [3.2, 0.9], [-3.2, 0.9]], 0.65, 0.18, [[-2.55, -3.05], [-2.55, 0.2], [2.55, 0.2], [2.55, -3.05]]));
  const top = mesh(plateGeo, material);
  top.position.z = 0.42;
  g.add(mesh(frame, material), top);
  for (const y of [-2.2, -1.1]) g.add(box(5.5, 0.42, 0.45, material, 0, y, 0.4));
  // Webbing seen through both halves.
  g.add(box(4.9, 2.8, 0.12, web, 0, -1.5, 0.12), box(4.9, 1.6, 0.12, web, 0, 1.2, 0.36));
  return g;
}

// Flat steel G-hook for 25 mm webbing: a slotted frame, and an open hook for a webbing loop. Some are `round` at the top.
export function gHook(material, web, round = false) {
  const g = new THREE.Group();
  const frame = cached(`ghook-frame-${round}`, () => plate(round ? [[-1.75, -0.2], [1.75, -0.2], ...arc(0.85, 0.6, 0.9, 0, 90, 6), ...arc(-0.85, 0.6, 0.9, 90, 180, 6)] : rect(1.75, -0.2, 1.5), 0.32, 0.09, [[-1.35, 0.3], [-1.35, 1.1], [1.35, 1.1], [1.35, 0.3]]));
  const hook = cached('ghook-hook', () => plate([[-1.75, 0.1], [-1.75, -1.2], [-1.45, -1.5], [1.45, -1.5], [1.75, -1.2], [1.75, -0.45], [1.35, -0.45], [1.35, -1.05], [-1.3, -1.05], [-1.3, 0.1]], 0.32, 0.09));
  g.add(mesh(frame, material), mesh(hook, material));
  g.add(box(2.5, 0.5, 0.12, web, 0, 0.7, 0.3), box(2.5, 0.5, 0.12, web, 0, -0.65, 0.26));
  return g;
}

// Flat pull of a big zip, 3 cm long with a slot near its tip. It hangs down y from the slider.
export function zipTab(material) {
  return mesh(cached('zip-tab', () => plate([...arc(0, 0, 0.29, 0, 180, 6), ...arc(0, -2.36, 0.29, 180, 360, 6)], 0.15, 0.04, [...arc(0, -1.8, 0.09, 180, 0, 4), ...arc(0, -2.3, 0.09, 360, 180, 4)])), material);
}

// Molded plastic D-ring standing on its straight bar.
export function dRing(material) {
  return mesh(cached('d-ring', () => plate([
    [-1.7, -0.3], [1.7, -0.3], ...arc(0.8, 1.15, 0.9, 0, 80, 5), ...arc(-0.8, 1.15, 0.9, 100, 180, 5),
  ], 0.52, 0.15, [[-1.42, 0.02], [-1.42, 1.1], [-0.85, 1.74], [0.85, 1.74], [1.42, 1.1], [1.42, 0.02]])), material);
}

// D-ring of bent steel wire, standing on its straight bar.
export function wireRing(material) {
  return mesh(cached('wire-ring', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-1.1, 0], [0, 0], [1.1, 0], [1.42, 0.24], ...arc(0, 0.32, 1.42, 12, 168, 8), [-1.42, 0.24]].map(([x, y]) => V3(x, y, 0)), true, 'centripetal'), 60, 0.16, 7, true)), material);
}

// ---------------------------------------------------------------- merging

// Bakes a group into one mesh per material, which keeps draw calls low.
export function bake(group) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    if (byMat.has(o.material) === false) byMat.set(o.material, []);
    byMat.get(o.material).push(o);
  });
  const out = new THREE.Group();
  for (const [material, list] of byMat) {
    const P = [];
    const N = [];
    const U = [];
    const C = [];
    const I = [];
    let base = 0;
    for (const o of list) {
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const count = g.attributes.position.count;
      P.push(g.attributes.position.array);
      N.push(g.attributes.normal.array);
      U.push(g.attributes.uv?.array ?? new Float32Array(count * 2));
      if (material.vertexColors) C.push(g.attributes.color?.array ?? new Float32Array(count * 3).fill(1));
      const flip = o.matrixWorld.determinant() < 0;
      const ix = g.index ? Array.from(g.index.array) : Array.from({ length: count }, (_, k) => k);
      if (flip) for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
      I.push(ix.map((k) => k + base));
      base += count;
    }
    const join = (arrs) => {
      const a = new Float32Array(arrs.reduce((s, x) => s + x.length, 0));
      let k = 0;
      for (const x of arrs) { a.set(x, k); k += x.length; }
      return a;
    };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(join(P), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(join(N), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(join(U), 2));
    if (material.vertexColors) geo.setAttribute('color', new THREE.BufferAttribute(join(C), 3));
    geo.setIndex(I.flat());
    const m = mesh(geo, material);
    // Clear plastic lets the light through.
    if (material.transparent) m.castShadow = false;
    out.add(m);
  }
  return out;
}
