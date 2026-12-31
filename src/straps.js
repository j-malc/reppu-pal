// Lid and compression straps, pulled taut over whatever is mounted under them. Units are cm.
import * as THREE from 'three';
import { PALS, POUCHES } from './gear.js';
import { fabric, plain, webbingFor } from './materials.js';
import { V3, bake, gHook, lerp, ribbon, srBuckle } from './shapes.js';
import { POUCH_STANDOFF, clipsOn, faceFrame, facePoint, lidBottom, outsidePocket, pouchPose, pouchRect, rowTop, strapHeights } from './layout.js';
import { sideHandles } from './clamshell.js';
import { sidePocket, stuffed } from './daypack.js';
import { UP } from './webbing.js';
import { lidFront, onFace, packBody } from './bodies.js';
import { acrossOf } from './packharness.js';
import { pouchBody } from './pouches.js';
import { seatOf } from './mounted.js';

const STRAP_IN = 0.38;
const STRAP_OUT = 0.58;

// Per-segment outward normals plus mitred per-vertex normals for an open polyline.
function withNormals(path, isOutward) {
  const seg = [];
  for (let k = 0; k < path.length - 1; k++) {
    const dx = path[k + 1].x - path[k].x;
    const dz = path[k + 1].z - path[k].z;
    const len = Math.hypot(dx, dz) || 1;
    let n = { x: dz / len, z: -dx / len };
    if (isOutward(n, (path[k].x + path[k + 1].x) / 2, (path[k].z + path[k + 1].z) / 2) === false) n = { x: -n.x, z: -n.z };
    seg.push(n);
  }
  const normals = path.map((_, k) => {
    if (k === 0) return seg[0];
    if (k === path.length - 1) return seg.at(-1);
    const sx = seg[k - 1].x + seg[k].x;
    const sz = seg[k - 1].z + seg[k].z;
    const len = Math.hypot(sx, sz) || 1;
    const v = { x: sx / len, z: sz / len };
    const miter = 1 / Math.max(0.5, v.x * seg[k].x + v.z * seg[k].z);
    return { x: v.x * miter, z: v.z * miter };
  });
  return { path, normals, seg };
}

// Hull of the points with every run between two `skip` points removed, as one open path.
function wrapPath(points) {
  const hull = convexHull(points);
  const n = hull.length;
  if (n < 2) return null;
  const cx = hull.reduce((a, q) => a + q.x, 0) / n;
  const cz = hull.reduce((a, q) => a + q.z, 0) / n;
  const skip = (i) => hull[i].skip === true && hull[(i + 1) % n].skip === true;
  let start = 0;
  for (let i = 0; i < n; i++) if (skip((i - 1 + n) % n) && skip(i) === false) { start = i; break; }
  const path = [hull[start]];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (skip(i)) break;
    path.push(hull[(i + 1) % n]);
  }
  if (path.length < 2) return null;
  return withNormals(path, (nv, mx, mz) => nv.x * (mx - cx) + nv.z * (mz - cz) >= 0);
}

// Andrew's monotone chain over {x, z} points.
function convexHull(points) {
  const p = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    return out;
  };
  const lower = half(p);
  const upper = half(p.reverse());
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

// Surface samples of a mounted pouch where the pack-space plane `axis` = value cuts it.
function pouchSection(pk, lo, p, axis, value) {
  const r = pouchRect(pk, p);
  const fr = faceFrame(pk, p.face);
  const local = axis === 'y' ? value - r.top : value - r.cu;
  // Lids stand a little proud of the bodies they cover, and so does a bound rim or loop on the front.
  const { style, sideZ } = POUCHES[p.type];
  const proud = p.type === 'dump_pouch' ? 0.45 : sideZ && axis === 'x' ? 0.4 : { mag: 0.45, lidded: 0.4 }[style] ?? 0;
  return inPlace(pk, lo, p, pouchBody(p.type).section(axis, local)
    .map((q) => q.add(V3(Math.sign(q.x) * proud, 0, q.z > 0.5 ? proud : 0))));
}

// Points on a pouch, moved to where they are once it is mounted.
function inPlace(pk, lo, p, points) {
  const r = pouchRect(pk, p);
  const fr = faceFrame(pk, p.face);
  const origin = facePoint(fr, r.cu, r.top, pouchPose(pk, p).gap);
  const { bend } = seatOf(pk, p, lo);
  return points
    .map((q) => { bend(q); return q; })
    .map((q) => origin.clone().addScaledVector(fr.u, q.x).addScaledVector(fr.v, q.y).addScaledVector(fr.n, q.z));
}

function strapRibbon(path, normals, P3, N3, band, material) {
  return ribbon(path.map((p) => P3(p.x, p.z)), normals.map((n) => N3(n.x, n.z)), band, PALS.webbing, STRAP_IN, STRAP_OUT, material);
}

// Where a tight lid strap runs past the pouches in front. It is held at the lid and under the pack's
// bottom edge, and in between it slides a little sideways: either onto a pouch's flat face or off
// its edge, whichever is nearer. Pouches at the same height are taken together, so a strap can also
// lie across two of them. Gives the pouches it lies on and its place across the pack at any height.
const SIDEWAYS = 2.75;
const SQUARE = 0.45;

function strapCourse(pk, lo, s, held) {
  const hw = PALS.webbing / 2;
  const groups = [];
  const near = lo.lidRouting === 'over' ? lo.pouches.filter((p) => p.face === s.face).map((p) => ({ p, r: pouchRect(pk, p), edge: POUCHES[p.type].style === 'mag' ? 0.8 : 1.1 })) : [];
  for (const q of near.sort((m, n) => n.r.y1 - m.r.y1)) {
    if (q.r.u1 < s.u - SIDEWAYS - hw - 2 || q.r.u0 > s.u + SIDEWAYS + hw + 2 || q.r.y0 >= held) continue;
    const g = groups.at(-1);
    if (g && q.r.y1 > g.y0) { g.list.push(q); g.y0 = Math.min(g.y0, q.r.y0); } else groups.push({ list: [q], y1: q.r.y1, y0: q.r.y0 });
  }
  // Buckles of the side straps, which it would rather not be pushed onto.
  const clear = Math.min(...pk.straps.filter((k) => k.type !== 'lid').map((k) => Math.abs(k.buckleU) - (pk.gHooks ? 1.8 : 2.9))) - hw;
  const on = [];
  const way = [[held, s.u]];
  for (const { list, y0, y1 } of groups) {
    let best = null;
    for (let k = -40; k <= 40; k++) {
      const u = s.u + k / 10;
      // How far out each part of its width would be held: on a flat face, over an edge, or on the pack.
      const out = Array.from({ length: 9 }, (_, i) => u + ((i - 4) / 4) * hw).map((x) => Math.max(0, ...list.map(({ r, edge }) => (x > r.u0 + edge && x < r.u1 - edge ? r.d : x > r.u0 - 0.1 && x < r.u1 + 0.1 ? 0.01 : 0))));
      const far = Math.max(...out);
      const flat = far === 0 || (far > 1 && out[0] > far - 0.7 && out[8] > far - 0.7 && out.filter((d) => d > far - 0.7).length > 5);
      if (!flat) continue;
      // It lies squarely over a lidded pouch's own buckle, or beside it.
      const onBuckle = far > 1 && list.some(({ p, r }) => POUCHES[p.type].style === 'lidded' && Math.abs(u - r.cu) < hw + 1.68 && Math.abs(u - r.cu) > SQUARE);
      const cost = Math.abs(u - s.u) + (far ? 0 : Math.max(0, Math.abs(u) - Math.max(clear, Math.abs(s.u)))) + (onBuckle ? 6 : 0) + (Math.abs(u - s.u) > SIDEWAYS ? 1.5 : 0);
      if (!best || cost < best.cost - 1e-6) best = { cost, u };
    }
    const u = best?.u ?? s.u;
    on.push(...list.filter(({ r }) => u + hw > r.u0 && u - hw < r.u1).map(({ p }) => p));
    if (y1 < held - 0.5) way.push([y1, u]);
    else way.push([held - 0.6, u]);
    way.push([Math.max(0.6, y0), u]);
  }
  way.push([0, s.u]);
  const raw = (y) => {
    const k = way.findIndex(([z]) => z <= y);
    if (k < 1) return k === 0 ? way[0][1] : s.u;
    const [[ya, ua], [yb, ub]] = [way[k - 1], way[k]];
    return ya === yb ? ub : lerp(ua, ub, (ya - y) / (ya - yb));
  };
  const at = (y) => (y >= held ? s.u : [-0.8, -0.4, 0, 0.4, 0.8].reduce((sum, e) => sum + raw(y + e), 0) / 5);
  return { on, at, straight: groups.length === 0 || way.every(([, u]) => u === s.u) };
}

// Ribbon along pack-space points, its width square to the way it runs.
export function along(g, pts, nrm, inner, outer, material) {
  g.add(ribbon(pts, nrm, acrossOf(pts, nrm), PALS.webbing, inner, outer, material));
}

// Lower end of the stretch of a lid strap that is sewn to the lid.
const heldAt = (pk, s) => Math.max(lidBottom(pk) + 0.5, s.buckleY + SLOT + 0.8);

// Lid strap: from under the pack's bottom edge up the front to its buckle; the short upper half is
// sewn to the lid. Section plane: x = distance out from the face, z = height.
function buildLidStrap(pk, lo, s) {
  const lb = lidBottom(pk);
  const sewnTo = pk.lid.strapTop ?? (pk.lid.type === 'flap' ? 38.4 : lb + 1.6);
  const held = heldAt(pk, s);
  const course = strapCourse(pk, lo, s, held);
  if (course.on.length) return strapOver(pk, lo, s, course, sewnTo, held);
  const g = new THREE.Group();
  const fr = faceFrame(pk, s.face);
  const web = webbingFor(pk, lo.packColor, 'lid');
  const buckleY = s.buckleY;
  const top = buckleY - SLOT;
  const half = pk.dims.d / 2;
  const P3 = (hh, yy) => facePoint(fr, course.at(yy), yy, hh);
  const N3 = (nh, ny) => fr.n.clone().multiplyScalar(nh).addScaledVector(fr.v, ny);
  // The buckle clears the webbing rows it lies over, so the strap rises a little to reach it.
  const pts = [{ x: 0.3, z: top, skip: true }, { x: -4, z: top, skip: true }];
  const body = packBody(pk).section('x', s.u, 96).filter((q) => q.y < top && q.z > half - 5).map((q) => ({ x: q.z - half, z: q.y, skip: q.z < half - 4 }));
  pts.push(...body);
  const front = lidFront(pk);
  // A buckle that sits up on the lid: the strap runs over the lid's edge to reach it.
  if (top > lb) for (let y = lb; y < top; y += 0.5) pts.push({ x: front(s.u, y).p.z - half - 0.25, z: y });
  const lower = wrapPath(pts) ?? withNormals([{ x: 0, z: 2.5 }, { x: 0, z: top }], (nv) => nv.x >= 0);
  // Sewn in under the bottom panel, so its last stretch goes up into the pack.
  const sewnEnd = lower.path.reduce((a, q) => (q.x < a.x ? q : a));
  if (sewnEnd.z < top - 5) sewnEnd.z += 0.7;
  const { tail = FOLD } = s;
  if (s.underRows) {
    // Over the lid's edge, then straight in behind the first webbing row and down along the cloth.
    const row = rowTop(pk.faces[s.face], 0);
    const on = (y) => (y > row ? null : onFace(pk, s.face, s.u, y));
    const run = [];
    const nrm = [];
    const lip = front(s.u, lb).p.z - half + 0.16;
    for (let y = top; y > 1.2; y -= 0.35) {
      const e = on(y);
      const x = e ? e.p.z - half : y > lb ? front(s.u, y).p.z - half + 0.05 + 0.11 * Math.max(0, 1 - (y - lb) / 1) : lerp(on(row).p.z - half, lip, (y - row) / (lb - row));
      run.push(P3(x, y));
      nrm.push(e ? e.n : N3(1, 0));
    }
    along(g, run, nrm, 0.02, 0.15, web);
    // Its loose end hangs back down over it, behind the same row, with the tip folded and sewn.
    const n = Math.round(tail / 0.35);
    along(g, run.slice(0, n), nrm.slice(0, n), 0.16, 0.29, web);
    along(g, run.slice(n - 5, n), nrm.slice(n - 5, n), 0.29, 0.42, web);
  } else if (course.straight) g.add(strapRibbon(lower.path, lower.normals, P3, N3, fr.u, web));
  else {
    const line = resample(lower.path, lower.normals);
    const run = line.run(0, line.total);
    along(g, run.map((q) => P3(q.x, q.z)), run.map((q) => N3(q.nx, q.nz)), STRAP_IN, STRAP_OUT, web);
  }
  const end = lower.path.reduce((a, q) => (q.z > a.z ? q : a));

  // Upper half, sewn to the lid well above its edge.
  const upper = [];
  const upperN = [];
  const push = (p, n) => { upper.push(p); upperN.push(n); };
  for (let k = 0; k <= 8; k++) {
    const { p, n } = front(s.u, lerp(sewnTo, held, k / 8));
    push(p.addScaledVector(n, 0.05), n);
  }
  const last = upper.at(-1);
  const bz = half + end.x + 0.1;
  for (let k = 1; k <= 6; k++) {
    const y = lerp(last.y, buckleY + SLOT, k / 6);
    push(V3(course.at(y), y, lerp(last.z, bz + 0.26, k / 6)), V3(0, 0, 1));
  }
  g.add(ribbon(upper, upperN, V3(1, 0, 0), PALS.webbing, 0, 0.22, web));
  const b = srBuckle(fabric(lo.packColor, 'hardware', pk.hardware), web);
  b.position.set(course.at(buckleY), buckleY, bz);
  b.rotation.z = -Math.atan((course.at(buckleY + SLOT) - course.at(top)) / (2 * SLOT));
  g.add(b);
  if (s.lowerBuckleY) {
    const at = lower.path.reduce((a, q) => (Math.abs(q.z - s.lowerBuckleY) < Math.abs(a.z - s.lowerBuckleY) ? q : a));
    const low = srBuckle(fabric(lo.packColor, 'hardware', pk.hardware), web);
    low.position.set(course.at(s.lowerBuckleY), s.lowerBuckleY, half + Math.max(0, at.x) + 0.4);
    low.rotation.z = -Math.atan((course.at(s.lowerBuckleY + SLOT) - course.at(s.lowerBuckleY - SLOT)) / (2 * SLOT));
    g.add(low);
  }
  // Adjusted end, folded back over the lower slot.
  if (!s.underRows) {
    const p = lower.path.filter((q) => q.z > top - tail - 1 && q.x > -1).sort((q, t) => t.z - q.z);
    const x = (y) => { const n = p.findIndex((q) => q.z <= y); return n < 1 ? end.x : lerp(p[n - 1].x, p[n].x, (p[n - 1].z - y) / (p[n - 1].z - p[n].z || 1)); };
    const lie = Array.from({ length: 6 }, (_, n) => { const y = top - (n / 5) * tail; return V3(course.at(y), y, half + x(y) + STRAP_OUT); });
    g.add(ribbon(lie, lie.map(() => V3(0, 0, 1)), V3(1, 0, 0), PALS.webbing, 0, 0.18, web));
  }
  return g;
}

// A lid strap that lies over pouches: one taut line from the lid's edge over them to the bottom of
// the pack, with the buckle wherever the lid's half of the strap ends.
function strapOver(pk, lo, s, course, sewnTo, held) {
  const g = new THREE.Group();
  const web = webbingFor(pk, lo.packColor, 'lid');
  const fr = faceFrame(pk, s.face);
  const half = pk.dims.d / 2;
  const hw = PALS.webbing / 2;
  const front = lidFront(pk);
  const from = front(s.u, held).p;
  const pts = [{ x: from.z - half + 0.05, z: from.y, skip: true }, { x: -6, z: from.y, skip: true }];
  for (let y = lidBottom(pk) - 0.3; y < held; y += 0.4) { const { p } = front(s.u, y); pts.push({ x: p.z - half + 0.15, z: p.y }); }
  for (const q of packBody(pk).section('x', s.u, 96))
    if (q.y < held && q.z > half - 5) pts.push({ x: q.z - half + 0.38, z: q.y, skip: q.z < half - 4 });
  for (const p of course.on) {
    const r = pouchRect(pk, p);
    const u = course.at((r.y0 + Math.min(r.y1, held)) / 2);
    const mid = (r.y0 + r.y1) / 2;
    const { style, lidH, dims } = POUCHES[p.type];
    const lidded = style === 'lidded';
    // Its buckle, when the strap lies over that.
    if (lidded && Math.abs(u - r.cu) <= SQUARE + 0.1)
      for (const q of inPlace(pk, lo, p, [[2.8, 1.2], [1.6, 1.45], [-1.6, 1.45], [-2.8, 1.2]].map(([y, z]) => V3(0, y - 0.74 * lidH, dims.d + z)))) pts.push({ x: q.z - half, z: Math.min(from.y - 0.1, q.y) });
    for (const e of [-0.8, 0, 0.8]) {
      const x = Math.min(Math.max(u + e * hw, r.u0 + 0.6), r.u1 - 0.6);
      const cut = pouchSection(pk, lo, p, 'x', x);
      for (const q of cut) pts.push({ x: q.z - half + 0.1, z: Math.min(from.y - 0.1, q.y + 0.1 * Math.sign(q.y - mid)) });
      // A lid is squarer along its front edge than the body under it, and a dump pouch's rim stands out.
      const edge = lidded ? [[0.1, 1.1], [-0.15, 0.35], [-0.7, 0]] : p.type === 'dump_pouch' ? [[0.4, 1.4], [0.4, -0.2]] : [];
      for (const [dx, dy] of edge) {
        const near = cut.filter((q) => q.y > r.y1 - 3).reduce((a, q) => Math.max(a, q.z), 0);
        pts.push({ x: near - half + 0.1 + dx, z: Math.min(from.y - 0.1, r.y1 - dy) });
      }
    }
  }
  const solve = (points) => {
    const w = wrapPath(points);
    if (w.path[0].z < w.path.at(-1).z) { w.path.reverse(); w.normals.reverse(); }
    // Sewn in under the bottom panel.
    const tip = w.path.at(-1);
    w.path[w.path.length - 1] = { ...tip, z: tip.z + 0.9 };
    return resample(w.path, w.normals);
  };
  let line = solve(pts);
  // The buckle is stiff: where the strap bends under it, it stands off until its back clears.
  const straddle = (c) => {
    const [a, b] = [line.at(c - SLOT), line.at(c + SLOT)];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const n = { x: (a.z - b.z) / l, z: (b.x - a.x) / l };
    let gap = 0;
    for (let k = 1; k < 10; k++) { const q = line.at(c - SLOT + 0.42 * k); gap = Math.max(gap, (q.x - a.x) * n.x + (q.z - a.z) * n.z); }
    return [a, b].map((q) => ({ x: q.x + n.x * (gap + 0.15), z: q.z + n.z * (gap + 0.15) }));
  };
  const spots = [Math.max(SLOT + 0.4, held - s.buckleY)];
  if (s.lowerBuckleY) {
    let c = 0;
    while (c < line.total && line.at(c).z > s.lowerBuckleY) c += 0.2;
    // Let out until it lies on a pouch rather than across the mouth of one.
    for (const p of course.on) {
      const { y1 } = pouchRect(pk, p);
      if (Math.abs(line.at(c).z - y1) < 5) while (c < line.total - 6 && line.at(c).z > y1 - 3.6) c += 0.2;
    }
    spots.push(c);
  }
  const seats = spots.map(straddle);
  line = solve([...pts, ...seats.flat()]);
  const P3 = (q) => facePoint(fr, course.at(q.z), q.z, q.x);
  const N3 = (q) => fr.n.clone().multiplyScalar(q.nx).addScaledVector(fr.v, q.nz);
  const lay = (a, b, inner, outer) => { const run = line.run(a, b); along(g, run.map(P3), run.map(N3), inner, outer, web); };
  const cuts = seats.map((e) => e.map(line.nearest));

  const sewnPart = Array.from({ length: 9 }, (_, k) => front(s.u, lerp(sewnTo, held, k / 8)));
  g.add(ribbon(sewnPart.map(({ p, n }) => p.addScaledVector(n, 0.05)), sewnPart.map(({ n }) => n), V3(1, 0, 0), PALS.webbing, 0, 0.2, web));
  lay(0, cuts[0][0], 0, 0.2);
  lay(cuts[0][1], cuts[1]?.[0] ?? line.total, 0, 0.2);
  if (cuts[1]) lay(cuts[1][1], line.total, 0, 0.2);
  // Adjusted end, folded back over the lower slot and lying on the strap.
  lay(cuts[0][1], cuts[0][1] + 5.6, 0.2, 0.36);
  for (const ends of seats) {
    const [pa, pb] = ends.map(P3);
    const up = pa.clone().sub(pb).normalize();
    const out = fr.u.clone().cross(up).normalize();
    const b = srBuckle(fabric(lo.packColor, 'hardware', pk.hardware), web);
    b.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(out), up, out));
    b.position.copy(pa).add(pb).multiplyScalar(0.5).addScaledVector(out, -0.15);
    g.add(b);
  }
  return g;
}

// Evenly spaced copy of a solved strap path, measured from its first point.
function resample(path, normals, step = 0.35) {
  const len = [0];
  for (let k = 1; k < path.length; k++) len.push(len[k - 1] + Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z));
  const total = len.at(-1);
  const at = (d) => {
    let k = 1;
    while (k < len.length - 1 && len[k] < d) k++;
    const t = Math.min(1, Math.max(0, (d - len[k - 1]) / (len[k] - len[k - 1] || 1)));
    const nx = lerp(normals[k - 1].x, normals[k].x, t);
    const nz = lerp(normals[k - 1].z, normals[k].z, t);
    const l = Math.hypot(nx, nz) || 1;
    return { x: lerp(path[k - 1].x, path[k].x, t), z: lerp(path[k - 1].z, path[k].z, t), nx: nx / l, nz: nz / l, d };
  };
  const run = (a, b) => {
    const n = Math.max(2, Math.ceil(Math.abs(b - a) / step));
    return Array.from({ length: n + 1 }, (_, k) => at(lerp(a, b, k / n)));
  };
  const nearest = (p) => {
    let best = 0;
    let gap = Infinity;
    for (let d = 0; d <= total; d += 0.1) {
      const q = at(d);
      const g = Math.hypot(q.x - p.x, q.z - p.z);
      if (g < gap) { gap = g; best = d; }
    }
    return best;
  };
  return { total, at, run, nearest };
}

// Distance from a buckle's middle to the bar the webbing folds around, and how far the sewn or
// adjusted end lies back over the strap.
const SLOT = 2.1;

const FOLD = 2.8;

// Side compression strap. It is anchored at the back edge of the side panel, wraps the side and any
// pouch on it, and threads the outer slot of a buckle near the front corner. A short tab sewn to
// the front row holds the buckle's inner slot. Clip-on gear takes the tab's place: the strap runs
// on to a buckle on the front of that pack, or on its side where it is narrow. A front pouch over the
// buckle sits on top of it.
function buildCompressionStrap(pk, lo, s) {
  const g = new THREE.Group();
  const hw = PALS.webbing / 2;
  const { w, d } = pk.dims;
  const sgn = s.side === 'right' ? 1 : -1;
  const zBack = -d / 2 + 1.4;
  let web = fabric(lo.packColor, 'web');

  // What the buckle's tab is sewn to: its outline at strap height, and how far out the buckle sits.
  const clip = lo.pouches.find((p) => clipsOn(POUCHES[p.type]));
  const { dims, strapRow, strapMid = 0, buckleU = s.buckleU, sideZ } = clip ? POUCHES[clip.type] : {};
  // Held at its sides, each in its own way.
  const beside = sideZ !== undefined;
  const mine = (v) => (beside ? v[sgn > 0 ? 1 : 0] : v);
  let endY = s.y;
  const u = Math.abs(buckleU);
  const pocket = pk.style === 'kahakka' ? sidePocket(pk, sgn).section('y', s.y, 120) : [];
  let host = [...packBody(pk).section('y', s.y, 160), ...pocket];
  if (clip) {
    const ys = strapHeights(pk);
    if (ys.length > 1 || beside) endY = pouchRect(pk, clip).top - dims.h / 2 + strapMid + (s.y === ys[0] ? 1 : -1) * mine(strapRow);
    host = pouchSection(pk, lo, clip, 'y', endY);
  }
  const front = host.filter((q) => sgn * q.x > 0 && q.z > (beside ? 0 : clip ? d / 2 + 2 : zBack));
  // On an Askare the tab starts beside the loop panel, on a Hatka it comes out from under it. A loop in a seam
  // stands out further than webbing that lies flat.
  const slot = pk.gHooks ? 0.9 : SLOT;
  const grip = beside ? (sgn < 0 ? 1.4 : pk.gHooks ? 0.7 : 0.9) : clip ? (clip.type === 'hatka_12l' ? 1 : 0.35) : pk.gHooks ? 0.5 : 1.6;
  const tabU = u - slot - grip;
  // On the side of something the tab is this far forward.
  const sideAt = beside ? Math.min(...front.map((q) => q.z)) + mine(sideZ) : clip ? undefined : s.sideZ;
  const onSide = sideAt !== undefined;
  const off = onSide ? (q) => (sgn * q.x > (beside ? dims.w : w) / 2 - 2 ? Math.abs(q.z - sideAt) : 99) : (q) => Math.abs(sgn * q.x - tabU);
  const tab = front.filter((q) => q.z > 0).reduce((a, q) => (off(q) < off(a) ? q : a));

  const anchor = packBody(pk).section('y', s.y, 160).filter((q) => sgn * q.x > 0 && q.z > zBack).reduce((a, q) => (q.z < a.z ? q : a));
  const pts = [
    { x: anchor.x, z: anchor.z },
    { x: tab.x, z: tab.z },
    ...(beside ? [] : front.filter((q) => (onSide ? q.z < tab.z && sgn * q.x > w / 2 - 3 : sgn * q.x > sgn * tab.x)).map((q) => ({ x: q.x, z: q.z }))),
  ];
  if (clip) for (const q of [...packBody(pk).section('y', s.y, 96), ...pocket]) if (sgn * q.x > (beside ? sgn * tab.x : w / 2 - 5) && q.z > zBack) pts.push({ x: q.x, z: q.z });
  // Between the side of something and the pack's own side it may cross a lid strap, or a buckle on that.
  if (beside) for (const k of pk.straps.filter((q) => q.type === 'lid' && sgn * q.u > 0)) {
    const high = [k.buckleY, k.lowerBuckleY].some((y) => Math.abs(y - endY) < 4) ? 1.2 : 0.4;
    for (const e of [-hw, hw]) {
      const x = strapCourse(pk, lo, k, heldAt(pk, k)).at(endY) + e;
      if (sgn * x > sgn * tab.x) pts.push({ x, z: onFace(pk, 'front', x, endY).p.z + high });
    }
  }
  for (const p of lo.pouches) {
    if (p.face !== s.side) continue;
    const r = pouchRect(pk, p);
    if (pk.faces[p.face].pocket && !outsidePocket(pk, p)) {
      const fr = faceFrame(pk, p.face);
      for (const q of stuffed(pk, p).around(s.y)) { const { x, z } = facePoint(fr, q.x, 0, POUCH_STANDOFF + q.z); pts.push({ x, z }); }
      continue;
    }
    if (s.y + hw <= r.y0 || s.y - hw >= r.y1) continue;
    const y = Math.min(Math.max(s.y, r.y0 + 0.3), r.y1 - 0.3);
    for (const q of pouchSection(pk, lo, p, 'y', y)) pts.push({ x: q.x, z: q.z });
  }
  // Pulled tight, the strap is the stretch of the hull that runs from tab to anchor round the outside.
  const solve = (points) => {
    const hull = convexHull(points);
    const n = hull.length;
    if (n < 3) return null;
    const near = (t) => hull.reduce((best, q, i) => (Math.hypot(q.x - t.x, q.z - t.z) < Math.hypot(hull[best].x - t.x, hull[best].z - t.z) ? i : best), 0);
    const from = near(tab);
    const to = near(anchor);
    const walk = (dir) => {
      const path = [hull[from]];
      for (let k = from; k !== to;) path.push(hull[k = (k + dir + n) % n]);
      return path;
    };
    const reach = (path) => Math.max(...path.map((q) => sgn * q.x));
    const [one, two] = [walk(1), walk(-1)];
    const path = reach(one) > reach(two) || (reach(one) === reach(two) && one.length > two.length) ? one : two;
    if (Math.hypot(path.at(-1).x - anchor.x, path.at(-1).z - anchor.z) > 0.3) path.push(anchor);
    if (path.length < 2) return null;
    const cx = hull.reduce((a, q) => a + q.x, 0) / n;
    const cz = hull.reduce((a, q) => a + q.z, 0) / n;
    const { normals } = withNormals(path, (nv, mx, mz) => nv.x * (mx - cx) + nv.z * (mz - cz) >= 0);
    return resample(path, normals);
  };

  let line = solve(pts);
  if (!line) return g;
  // The buckle is rigid, so on a curve its ends stand off. Lift both slots until its middle clears
  // the surface, then pull the webbing tight over them.
  const c = slot + grip;
  const [a0, mid, b0] = [c - slot, c, c + slot].map(line.at);
  const bulge = Math.max(0, (mid.x - (a0.x + b0.x) / 2) * mid.nx + (mid.z - (a0.z + b0.z) / 2) * mid.nz);
  const ends = [a0, b0].map((q) => ({ x: q.x + mid.nx * (bulge + 0.12), z: q.z + mid.nz * (bulge + 0.12) }));
  line = solve([...pts, ...ends]);
  const [a, b] = ends.map(line.nearest);

  // On its way to the side of something it slants all along, or from the webbing that holds it to a Kahakka's side.
  let level = line.total;
  if (pk.style === 'kahakka') while (level > 0 && line.at(level).z < 1.6) level -= 0.2;
  const P3 = (q) => {
    // Otherwise the strap slants past the pack's side to meet the buckle's height.
    const y = beside ? lerp(endY, s.y, Math.min(1, q.d / level)) : clip ? lerp(s.y, endY, Math.min(1, Math.max(0, (q.z - d / 2 + 4) / (tab.z - d / 2 + 2)))) : s.y;
    return V3(q.x, y, q.z);
  };
  const lay = (from, to, inner, outer) => {
    const run = line.run(from, to);
    const [at, nrm] = [run.map(P3), run.map((q) => V3(q.nx, 0, q.nz))];
    g.add(ribbon(at, nrm, beside ? acrossOf(at, nrm) : V3(0, 1, 0), PALS.webbing, inner, outer, web));
  };
  lay(b, line.total, STRAP_IN, STRAP_OUT);
  lay(b, b + FOLD, STRAP_OUT, STRAP_OUT + 0.18);
  // Clip-on gear brings its own webbing for the buckle's inner half.
  if (clip) web = fabric(clip.color, 'web');
  lay(0, a, STRAP_IN - 0.1, STRAP_OUT);

  const [pa, pb] = [line.at(a), line.at(b)].map(P3);
  const along = pb.clone().sub(pa).normalize();
  const out = along.clone().cross(UP).normalize();
  if (out.dot(V3(mid.nx, 0, mid.nz)) < 0) out.negate();
  const buckle = pk.gHooks ? gHook(plain('#34363a', 0.42), web) : srBuckle(fabric(lo.packColor, 'hardware', pk.hardware), web);
  buckle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().cross(out), along, out));
  buckle.position.copy(pa).add(pb).multiplyScalar(0.5).addScaledVector(out, 0.1);
  g.add(buckle);
  return g;
}

export function buildStraps(pk, lo) {
  const g = new THREE.Group();
  sideHandles(pk, lo, g);
  // With the front folded down they are undone, and tucked away behind the back pad.
  if (!pk.open?.main) for (const s of pk.straps) g.add(s.type === 'lid' ? buildLidStrap(pk, lo, s) : buildCompressionStrap(pk, lo, s));
  return bake(g);
}
