// Keikka duffel bags: a soft box under a domed lid that zips open on three sides, with a zipped pouch on
// one of its own sides. Either can be open. Units are cm.
import * as THREE from 'three';
import { PALS } from './gear.js';
import { UV_SPAN, coated, fabric, plain, shaded } from './materials.js';
import { V3, bake, bridge, clamp, cord, gHook, ladderlock, lerp, mesh, ribbon, sewn, sheet, slab, smooth, zipTab } from './shapes.js';
import { LOOP, UP } from './webbing.js';
import { BULGE, faceFrame, facePoint } from './layout.js';

const ease = (t) => 1 - (1 - clamp(t, 0, 1)) ** 2;
const bump = (x, w) => Math.exp(-((x / w) ** 2));
const QUARTER = Math.PI / 2;

// ---------------------------------------------------------------- cloth

// Slow waves in a loosely filled panel.
const waves = (x, y, seed) => Math.sin(x * 0.22 + 1.4 * Math.sin(y * 0.24 + seed) + seed) * Math.sin(y * 0.29 + x * 0.06 + 2 * seed);
// Small folds square to a seam that draws the cloth together, `off` cm from it. No two are alike.
const puckers = (along, off, seed, reach = 2.4) => smooth(off / 0.8) * Math.exp(-off / reach) * (0.6 + 0.4 * Math.sin(along * 0.83 + 5 * seed)) * Math.sin(along * 2.05 + 1.3 * Math.sin(along * 0.71 + seed) + 3 * seed);
// Single folds, a valley with a ridge beside it: each runs from [x, y] on a seam toward an angle, for so long, so wide and so deep. They
// start from nothing, so that the outline stays smooth.
function folds(list) {
  const all = list.map(([x, y, turn, ...rest]) => [x, y, Math.cos(turn), Math.sin(turn), ...rest]);
  return (u, v) => {
    let sum = 0;
    for (const [x, y, c, s, long, wide, deep] of all) {
      const k = ((u - x) * c + (v - y) * s) / long;
      if (k <= 0 || k >= 1) continue;
      const off = ((v - y) * c - (u - x) * s) / wide + 0.5 * k * k;
      if (Math.abs(off) < 3) sum += deep * smooth(k / 0.3) * (1 - k) * (bump(off - 0.7, 0.8) - bump(off + 0.5, 0.6));
    }
    return sum;
  };
}
const mirrored = (list) => list.map(([x, y, turn, ...rest]) => [-x, y, Math.PI - turn, ...rest]);

// How far in cloth is where it rounds under at the bottom, by height.
const tuck = (y, r) => (y < r ? r - Math.sqrt(Math.max(0, r * r - (r - y) ** 2)) : 0);
// 0 on a field of loop and 1 well clear of it: loop keeps the cloth under it flat.
const clear = ([u, y], x, z) => smooth((Math.hypot(Math.max(0, Math.abs(x - u) - 7), Math.max(0, Math.abs(z - y) - 4.5)) - 0.5) / 4);

// Adds which way a surface faces to its points. x runs right and y up, as seen from outside.
const facing = (at, e = 0.3) => (x, y) => ({ p: at(x, y), n: at(x + e, y).sub(at(x - e, y)).cross(at(x, y + e).sub(at(x, y - e))).normalize() });
// Cloth over at(a, b), for a and b from 0 to 1. Its weave goes by the distance between the points, however they are spaced.
export function cut(at, nx, ny, material) {
  const m = sheet((a, b) => ({ p: at(a, b), n: UP }), nx, ny, 0, material);
  if (!material.userData.cloth) return m;
  const { position, uv } = m.geometry.attributes;
  const point = (i, j) => V3(0, 0, 0).fromBufferAttribute(position, j * (nx + 1) + i);
  const walk = (n, on) => { const far = [0]; for (let k = 1; k <= n; k++) far.push(far[k - 1] + on(k).distanceTo(on(k - 1)) / UV_SPAN); return far; };
  const [u, v] = [walk(nx, (i) => point(i, ny >> 1)), walk(ny, (j) => point(nx >> 1, j))];
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u[k % (nx + 1)], v[Math.floor(k / (nx + 1))]);
  return m;
}

// A flat piece `w` wide and `l` long: square where it is sewn on, at y = 0, and with rounded corners at its free end.
export function piece(w, l, r) {
  const arc = QUARTER * r;
  const over = w - 2 * r;
  const run = 2 * (l - r + arc) + over;
  return {
    w, l, r, run,
    // Covers it, with a across and b along.
    fill(a, b) {
      const s = b * (l - r + arc);
      const q = Math.max(0, s - l + r) / r;
      return [(2 * a - 1) * (w / 2 - r + r * Math.cos(q)), Math.min(s, l - r) + r * Math.sin(q)];
    },
    // Around its edge, `out` cm outside it: up the left side, across the free end and down the right.
    edge(t, out = 0) {
      const s = (t - 0.5) * run;
      const far = Math.max(0, Math.abs(s) - over / 2);
      const q = Math.min(far / r, QUARTER);
      const side = Math.sign(s) || 1;
      const nx = side * Math.sin(q);
      const ny = Math.cos(q);
      return { x: clamp(s, -over / 2, over / 2) + (r + out) * nx, y: l - r + (r + out) * ny - Math.max(0, far - arc), nx, ny };
    },
    // How far inside its free edge a point is.
    inside(x, y) {
      const [cx, cy] = [Math.abs(x) - w / 2 + r, y - l + r];
      return cx > 0 && cy > 0 ? r - Math.hypot(cx, cy) : Math.min(r - cx, r - cy);
    },
  };
}

// The four sides of a box seen from above: along each from left to right as seen from outside, then outward.
const SIDES = { front: [1, 0, 0, 1], right: [0, -1, 1, 0], back: [-1, 0, 0, -1], left: [0, 1, -1, 0] };
// Its outline, with corners rounded by `near` at the hinge and `far` at the other end. `f` runs from the middle of
// one corner (-1) to the middle of the next (1), and past STRAIGHT it is on the corner.
const STRAIGHT = 0.9;
function around({ x0, x1, z0, z1, near, far }, side, f) {
  const [tx, tz, nx, nz] = SIDES[side];
  const [half, deep] = tx ? [(x1 - x0) / 2, (z1 - z0) / 2] : [(z1 - z0) / 2, (x1 - x0) / 2];
  const [left, right] = [side === 'front' || side === 'left' ? near : far, side === 'front' || side === 'right' ? far : near];
  let [t, out, q] = [lerp(left - half, half - right, (f / STRAIGHT + 1) / 2), deep, 0];
  if (Math.abs(f) > STRAIGHT) {
    const r = f < 0 ? left : right;
    q = (Math.sign(f) * (Math.abs(f) - STRAIGHT) * Math.PI) / 4 / (1 - STRAIGHT);
    t = Math.sign(f) * (half - r) + r * Math.sin(q);
    out = deep - r + r * Math.cos(q);
  }
  return { p: V3((x0 + x1) / 2 + tx * t + nx * out, 0, (z0 + z1) / 2 + tz * t + nz * out), n: V3(tx * Math.sin(q) + nx * Math.cos(q), 0, tz * Math.sin(q) + nz * Math.cos(q)) };
}

// Well behind a side's top edge, where webbing is sewn in.
const anchor = (foot, out) => ({ p: foot.clone().addScaledVector(out, -0.5).setY(foot.y - 1), n: out });

const CORNER = 2.6;
const HALF_CORNER = (CORNER * Math.PI) / 4;
// The pouch's front is held in this far at its edges.
const DRAWN = 1.2;

// ---------------------------------------------------------------- shapes

const shapes = new Map();
function shapeOf(pk) {
  if (shapes.has(pk.key)) return shapes.get(pk.key);
  const { dims: { h }, main, pouch, cover, mid, hinge, grip, open } = pk;
  // Top edge of the side panels. Above it the cloth slopes in to the zip.
  const hem = h - 2.9;
  const box = { x0: mid.x - main.w / 2, x1: mid.x + main.w / 2, z0: mid.z - main.d / 2, z1: mid.z + main.d / 2, near: CORNER, far: CORNER };
  const half = (side) => (SIDES[side][0] ? main.w : main.d) / 2;
  // Flat pockets on the long sides end at a seam just outside each handle.
  const seams = grip / 2 + 2.8;

  // From the middle of a side to the middle of what is on it.
  const place = (side, u) => u - (side === 'front' ? mid.x : -mid.z);
  const fieldAt = (side) => [place(side, pk.loops[side][0]), pk.loops[side][1]];
  const [pocket, fields] = [place(pouch.face, pouch.u), { front: fieldAt('front'), right: fieldAt('right') }];

  // Folds, nearly all where the bag is sewn to its pouch: level ones in the narrow strip beside it on the smallest bag, slanting ones
  // around the corner from it on the others, on the biggest mostly from the top.
  const [W, D] = [main.w / 2 - 0.3, main.d / 2 - 0.3];
  const beside = pouch.face === 'front' ? [3.4, 6, 8.5, 11.2, 13.4, 16.3, 19].map((y, k) => [W, y, Math.PI + 0.16 * Math.sin(4 * k + 1), 6.4, 0.55, 0.34])
    : main.w > 60 ? [[W, hem - 1.5, 3.55, 15, 1.2, 0.5], [W, hem - 4, 3.78, 13.5, 1.1, 0.45], [W, hem - 7.6, 4.05, 11, 1.1, 0.36], [W, hem - 12.5, 3.5, 8, 0.9, 0.26], [W, 6, 2.85, 7, 0.9, 0.26]]
      : [[W, 19.2, 3.68, 9.5, 1, 0.44], [W, 15.4, 3.45, 8, 0.9, 0.36], [W, 11.6, 3.55, 9, 1, 0.42], [W, 7.2, 3.05, 7.5, 0.9, 0.34], [W, 3.9, 2.8, 7, 0.8, 0.3]];
  const hinged = [[-W, hem - 3, -0.6, 9, 1.1, 0.26], [-W, hem * 0.4, 0.15, 6.5, 1, 0.2]];
  const ends = [[D, hem - 4.5, 3.6, 6.5, 0.9, 0.26], [-D, hem * 0.6, -0.35, 6, 0.9, 0.26], [-D, 5.5, 0.25, 5, 0.8, 0.22]];
  const drawn = { front: folds([...beside, ...hinged]), back: folds(pouch.face === 'front' ? [...hinged, ...mirrored(hinged)] : mirrored([...beside, ...hinged])), right: folds(ends), left: folds(mirrored(ends)) };
  // How far in the hinge end leans toward the lid, `v` cm up from where it starts to.
  const lean = (v) => 3.6 - Math.sqrt(3.6 ** 2 - clamp(v, 0, 3) ** 2);

  // Side panels: `f` along one, at height y, and `thin` cm inside the cloth.
  const wall = (side, f, y, thin = 0) => {
    const e = around(box, side, f);
    const u = (Math.min(Math.abs(f) / STRAIGHT, 1) * (half(side) - CORNER)) * Math.sign(f);
    const to = Math.abs(f) > STRAIGHT ? ((1 - Math.abs(f)) / (1 - STRAIGHT)) * HALF_CORNER : half(side) - Math.abs(u) - CORNER + HALF_CORNER;
    const seed = Object.keys(SIDES).indexOf(side) + 1;
    const hidden = side === pouch.face && Math.abs(u - pocket) < pouch.w / 2 + 0.5;
    const loose = hidden ? 0.3 : fields[side] && side !== pouch.face ? clear(fields[side], u, y) : 1;
    // Full, except where the pouch is in front of it, and held in at the corners.
    let off = lerp(side === pouch.face ? -0.1 : BULGE, -0.35, Math.abs(f) ** 2.6) - 0.5 * Math.abs((2 * y) / hem - 0.9) ** 2.4 - tuck(y, 2.1);
    off -= lean(y - hem + 2) * (1 - smooth((e.p.x - box.x0) / 7));
    off += loose * (0.24 * waves(u, y, seed) * smooth(to / 5) + drawn[side](u, y) * smooth((to - 1) / 3) + 0.09 * puckers(u, hem - y, seed + 2, 1.6));
    if (SIDES[side][0] && side !== pouch.face) off -= 0.16 * loose * (bump(u - seams, 0.6) + bump(u + seams, 0.6));
    e.p.addScaledVector(e.n, off - thin).setY(y);
    return e;
  };
  // The same by distance from its middle.
  const along = (side, u) => {
    const flat = half(side) - CORNER;
    return Math.abs(u) <= flat ? (STRAIGHT * u) / flat : Math.sign(u) * Math.min(1, STRAIGHT + ((1 - STRAIGHT) * (Math.abs(u) - flat)) / HALF_CORNER);
  };
  const cloth = (side) => facing((u, y) => wall(side, along(side, u), y).p);

  // The lid, and the smaller opening under it. On both, x is across from the middle and y along from the hinge.
  const lid = piece(cover.w, cover.l, cover.w / 4);
  const mouth = piece(cover.w - 2, cover.l - 1.2, cover.w / 4 - 1);
  // Shut, heights are over the side panels' top edge. `brim` is the underside of the lid's edge, which arches up at the free end.
  const [crown, rise, square] = cover.dome;
  const [low, level, end, run] = cover.edge;
  const arch = (x, y) => smooth((y - lid.l + 14) / 14) * (1 - Math.abs((2 * x) / lid.w) ** 2.6);
  const brim = (x, y) => lerp(low, level, ease(y / run)) + (end - level) * arch(x, y) + 0.12 * Math.sin(y * 0.31 + 2) * smooth(y / 6) * Math.abs((2 * x) / lid.w) ** 3;
  // Its cloth, which rolls over the hinge from behind the end's top edge, `behind` cm before that.
  const behind = cover.from - 0.35;
  const top = (x, y) => {
    const edge = (across) => (y < 0 ? -1 + (low + 1.35) * Math.sqrt(1 - (y / behind) ** 2) : brim(across, y) + 0.35);
    const ridge = -1 + (crown + 1) * Math.sqrt(1 - (1 - clamp((y + behind) / (rise + behind), 0, 1)) ** 2);
    return edge(x) + Math.max(0, ridge - edge(0)) * (1 - Math.abs((2 * x) / lid.w) ** lerp(4.2, square, smooth(y / 9))) * ease((lid.l - y) / 5) + 0.14 * waves(x, y, 3) * smooth(lid.inside(x, y) / 3);
  };
  // It narrows to the rounded corners at its hinge.
  const narrow = (y) => 1 - (open.lid ? 0 : (2 / lid.w) * (1 - clamp(y / 6, 0, 1)) ** 2);
  // Height of the opening's edge, where the zip's tape begins, and how much narrower the opening is with the lid shut.
  const rim = (x, y) => (open.lid ? h - 1.3 - 0.6 * (1 - smooth(y / 9)) : hem + brim(x, y) - lerp(cover.zip[0], cover.zip[1], arch(x, y)) - 0.55);
  const under = (y) => (open.lid ? 1 : narrow(y) * (1 - ((2 * cover.zip[2]) / mouth.w) * (1 - smooth((y - mouth.l + 13) / 9))));
  const mouthBox = { x0: hinge.x, x1: hinge.x + mouth.l, z0: mid.z - mouth.w / 2, z1: mid.z + mouth.w / 2, near: 0.8, far: mouth.r };
  // On the opening's edge, `out` cm outside it and `up` above it.
  const lip = (t, out = 0, up = 0) => {
    const e = mouth.edge(t, out);
    return { p: V3(hinge.x + e.y, rim(e.x, e.y) + up, mid.z + e.x * under(e.y)), n: V3(e.ny, 0, e.nx) };
  };
  // From behind the side panels' top edge up to the opening.
  const slope = (side, f, b, thin = 0) => {
    const a = wall(side, f, hem - 1.1, (b ? 0.35 : 0) + thin).p;
    const c = around(mouthBox, side, f).p;
    c.setZ(mid.z + (c.z - mid.z) * under(c.x - hinge.x)).setY(rim(c.z - mid.z, c.x - hinge.x) - thin);
    const y = lerp(a.y, c.y, lerp(b, Math.sin(b * QUARTER), 0.75));
    a.lerp(c, b).y = y + 0.18 * Math.sin(b * Math.PI) * waves(1.8 * f * half(side), 6 * b, 4);
    return a;
  };

  // The lid seen from outside, `off` cm above its lining. Open, it stands up, though not like a board: it droops back at its free end.
  const sag = (x, y) => smooth(y / 8) * (0.5 * Math.sin((2.2 * Math.PI * y) / lid.l) + 0.35 * Math.sin(y * 0.19 + 1) * ((2 * x) / lid.w)) - 2.2 * Math.max(0, y / lid.l) ** 2.4;
  const fr = pk.frames.lid_in;
  const lidAt = (x, y, off) => (open.lid ? facePoint(fr, fr.mid - x, fr.yMin + y, sag(x, y) - off) : V3(hinge.x + y, hem + brim(x, y) + off, mid.z + x * narrow(y)));
  const padding = (x, y) => {
    if (!open.lid) return top(x, y) - brim(x, y);
    const e = lid.inside(x, y);
    return 0.35 + 0.45 * ease(e / 1.7) + 1.35 * (1 - Math.abs((2 * x) / lid.w) ** 2.2) * (1 - Math.abs((2 * y) / lid.l - 1) ** 3) + 0.1 * waves(x, y, 3) * smooth(e / 3);
  };

  // How webbing that comes out from behind a side's top edge lies, `x` cm right of the middle of that side: tight over the cloth and the shut
  // lid, as far as `end` if there is one, which is [how far out from the middle of the bag, how high over the top edge]. Gives { p, n } `t` cm
  // along it and `lift` cm off what it lies on, and `foot`, where it goes in.
  const over = (side, x, end) => {
    const f = along(side, x);
    const foot = wall(side, f, hem).p;
    const out = V3(SIDES[side][2], 0, SIDES[side][3]);
    const deep = foot.clone().sub(mid).dot(out);
    // The outline of all that, as how far in and how high. The lid can hang over a little.
    const bed = Array.from({ length: 8 }, (_, k) => { const p = slope(side, f, (k + 1) / 8).sub(foot); return [-p.dot(out), p.y]; });
    if (!open.lid) for (let d = -1; d < Math.min(deep, 17.5); d += d < 5 ? 0.1 : 0.5) {
      const p = foot.clone().addScaledVector(out, -d);
      const y = p.x - hinge.x;
      const across = (p.z - mid.z) / narrow(y);
      if (y > -behind && lid.inside(across, y) > -0.12) bed.push([d, top(across, y) + 0.1]);
    }
    const last = end && [deep - end[0], end[1]];
    // Drawn tight over it like a string, from the outside in: what it passes over without touching is left out.
    const line = [[0, 0]];
    for (const q of [...bed.filter(([d, y]) => y > 0.05 && (!last || d < last[0])).sort((a, b) => a[0] - b[0]), ...(last ? [last] : [])]) {
      while (line.length > 1) {
        const [[a, b], [c, e]] = line.slice(-2);
        if ((c - a) * (q[1] - b) < (e - b) * (q[0] - a)) break;
        line.pop();
      }
      line.push(q);
    }
    const far = line.reduce((sum, q, k) => (k ? [...sum, sum[k - 1] + Math.hypot(q[0] - line[k - 1][0], q[1] - line[k - 1][1])] : [0]), []);
    const at = (t) => {
      let k = 1;
      while (k < line.length - 1 && far[k] < t) k++;
      const r = (t - far[k - 1]) / (far[k] - far[k - 1]);
      return [0, 1].map((i) => lerp(line[k - 1][i], line[k][i], r));
    };
    const way = (t, lift = 0) => {
      const [[a, b], [c, e], [d, y]] = [at(t - 0.5), at(t + 0.5), at(t)];
      const n = out.clone().multiplyScalar(e - b).addScaledVector(UP, c - a).normalize();
      return { p: foot.clone().addScaledVector(out, -d).addScaledVector(UP, y).addScaledVector(n, lift), n };
    };
    // `edge` is where it bends most: over the lid's edge.
    const bend = (k) => { const [[a, b], [c, e], [d, y]] = line.slice(k - 1, k + 2); return Math.atan2(e - b, c - a) - Math.atan2(y - e, d - c); };
    const edge = far[line.slice(1, -1).reduce((best, _, k) => (bend(k + 1) > bend(best) ? k + 1 : best), 1)];
    return Object.assign(way, { foot: anchor(foot, out), long: far.at(-1), edge });
  };
  // The same bent outward over the top edge, for a ring that something hangs from.
  const bent = (side) => {
    const foot = wall(side, 0, hem).p;
    const out = V3(SIDES[side][2], 0, SIDES[side][3]);
    const way = (t, lift = 0) => {
      const a = t / 1.1;
      const n = out.clone().multiplyScalar(Math.cos(a)).addScaledVector(UP, -Math.sin(a));
      return { p: foot.clone().addScaledVector(UP, 1.1 * Math.sin(a)).addScaledVector(out, 1.1 * (1 - Math.cos(a))).addScaledVector(n, lift), n };
    };
    return Object.assign(way, { foot: anchor(foot, out) });
  };

  // The zipped pouch: x and y from the middle of its bottom edge, and z from its listed depth back toward the bag.
  const pf = pk.frames[pouch.face];
  const tall = Math.min(pouch.h, hem - 0.7);
  const front = piece(pouch.w, tall, 5.2);
  const pouchAt = (x, y, z) => facePoint(pf, pouch.u + x, y, z - BULGE);
  const [w2, gathered] = [pouch.w / 2 - 0.3, []];
  for (const [y, turn, long, deep] of [[0.8, -0.55, 8, 0.36], [0.6, -0.2, 6, 0.28], [0.37, 0.25, 6.5, 0.3], [0.15, 0.4, 5, 0.22]]) gathered.push([-w2, y * tall, turn, long, 0.9, deep]);
  for (const [y, turn, long, deep] of [[0.74, 3.6, 6.5, 0.28], [0.5, 3.3, 5, 0.22], [0.26, 2.9, 6, 0.26]]) gathered.push([w2, y * tall, turn, long, 0.9, deep]);
  const drawnIn = folds([...gathered, [-w2 + 5.5, tall - 0.3, -1.3, 6, 0.9, 0.26], [w2 - 7, tall - 0.3, -1.9, 6, 0.9, 0.24]]);
  const pouchFront = (x, y) => {
    const e = Math.min(front.inside(x, y), y + 0.4);
    const [u, v] = pk.loops[pouch.face];
    const loose = clear([u - pouch.u, v + 1], x, y);
    const quilted = Math.abs(x) < 15.5 ? pk.door.flatMap(([, a, , b]) => [a, b]).reduce((a, at) => a + bump(y - at, 0.4), 0) : 0;
    return pouchAt(x * (1 - (1.4 * tuck(y, 1.5)) / pouch.w), y, BULGE - (BULGE + DRAWN) * (1 - clamp(e / 9, 0, 1)) ** 2.4 - tuck(y, 1.5) + loose * (drawnIn(x, y) + 0.09 * puckers(x, tall - y, 9) + 0.16 * waves(x, y, 5) * smooth(e / 4) - 0.07 * quilted));
  };
  // Where its sides are sewn to the bag.
  const joint = (x, y) => wall(pouch.face, along(pouch.face, pocket + x), clamp(y, 0.1, hem), 0.2).p;

  const reach = (side) => half(side) - CORNER + HALF_CORNER;
  const s = { hem, box, reach, along, seams, wall, cloth, lid, mouth, lip, slope, lidAt, sag, padding, top, behind, over, bent, tall, front, pouchAt, pouchFront, joint };
  shapes.set(pk.key, s);
  return s;
}

// What hook-backed gear lies on, as { p, n } at face coordinates.
export function duffelSurface(pk, face) {
  const fr = faceFrame(pk, face);
  if (face === 'door') return (u, y) => ({ p: facePoint(fr, u, y, 0), n: fr.n.clone() });
  const s = shapeOf(pk);
  if (face === 'lid_in') return facing((u, y) => facePoint(fr, u, y, s.sag(fr.mid - u, y - fr.yMin)));
  if (face === pk.pouch.face) { const on = facing(s.pouchFront); return (u, y) => on(u - pk.pouch.u, y); }
  const on = s.cloth(face);
  const mid = face === 'front' ? pk.mid.x : -pk.mid.z;
  return (u, y) => on(u - mid, y);
}

// ---------------------------------------------------------------- parts

// A row of stitches along on(t), about three to a centimetre.
function thread(on, length, material, lift = 0.04, half = 0.045) {
  const n = Math.max(1, Math.round(length / 0.42));
  const pos = [];
  const idx = [];
  for (let k = 0; k < n; k++) {
    const [a, b] = [0.2, 0.8].map((e) => on((k + e) / n));
    const wide = a.n.clone().cross(b.p.clone().sub(a.p)).normalize().multiplyScalar(half);
    for (const [e, s] of [[a, -1], [b, -1], [b, 1], [a, 1]]) pos.push(...e.p.clone().addScaledVector(e.n, lift).addScaledVector(wide, s).toArray());
    idx.push(...[0, 1, 2, 0, 2, 3].map((i) => i + 4 * k));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, material);
}

// Webbing along a smooth curve through `points`, each { p, n, wide }: `n` is which way its outer side faces there, and `wide` how much of
// its width is left where it is folded, which makes it thicker.
export function strap(points, width, material, thick = 0.18) {
  const curve = new THREE.CatmullRomCurve3(points.map((e) => e.p), false, 'centripetal');
  const fine = Math.round(curve.getLength() / 0.12);
  const [pts, nrm, bands, dirs, wides] = [[], [], [], [], []];
  for (let k = 0; k <= fine; k++) {
    const t = curve.getUtoTmapping(k / fine);
    const p = curve.getPoint(t);
    const dir = curve.getTangent(t);
    const i = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
    const [from, to, f] = [points[i], points[i + 1], smooth(t * (points.length - 1) - i)];
    const m = from.n.clone().lerp(to.n, f);
    m.addScaledVector(dir, -m.dot(dir)).normalize();
    // Short pieces where it bends, long ones where it is straight, and where it twists so short that its two faces don't cross.
    if (pts.length && k < fine && p.distanceTo(pts.at(-1)) < 1.4 && m.angleTo(nrm.at(-1)) < 0.2 / width && dir.angleTo(dirs.at(-1)) < 0.12) continue;
    pts.push(p);
    dirs.push(dir);
    nrm.push(m);
    bands.push(m.clone().cross(dir).normalize());
    wides.push(lerp(from.wide ?? 1, to.wide ?? 1, f));
  }
  const n = pts.length - 1;
  // It bunches up where it turns within its own plane, too.
  const turn = pts.map((p, k) => { const [a, b] = [Math.max(0, k - 1), Math.min(n, k + 1)]; return Math.abs(dirs[b].clone().sub(dirs[a]).dot(bands[k])) / pts[a].distanceTo(pts[b]); });
  let room = turn.map((_, k) => Math.max(0.45, 1.5 / Math.max(1.5, width * Math.max(...turn.slice(Math.max(0, k - 3), k + 4)))));
  for (let pass = 0; pass < 6; pass++) room = room.map((r, k) => (room[Math.max(0, k - 1)] + r + room[Math.min(n, k + 1)]) / 3);
  bands.forEach((b, k) => b.multiplyScalar(Math.min(wides[k], room[k])));
  return ribbon(pts, nrm, bands, width, 0, (k) => thick * (2 - wides[k]), material);
}

const steel = () => plain('#232427', 0.4);
// Under the edge of the lid, and inside the handles' wrap.
const shade = () => plain('#0f0f0e', 1, 0.15);
const coil = () => fabric('black', 'coil');
const LINING = { black: '#2b2c2f', green: '#2e3334', brown: '#362f27' };
const COATED = { black: '#1c1c1e', green: '#2b2c25', brown: '#382f25' };
const TAPE = { black: '#232325', green: '#43392a', brown: '#54432f' };
// Flat tape that edges are bound with.
const BOUND = { black: '#2a2b2e', green: '#373b2d', brown: '#46362b' };
// Loop inside is darker than outside, about like the lining, and browner.
const STRIP = { black: '#19191a', green: '#312f22', brown: '#44372a' };
const OUTSIDE = { black: '#1c1c1e', green: '#737458', brown: '#a8957c' };

// A field of loop outside on its darker backing, sewn round the edge and corner to corner.
function field(g, on, [u, y], ck) {
  // Bridged as a patch on it is, so that the two stay parallel.
  const flat = bridge(on, u, y, 15, 8);
  const loop = fabric(ck, 'knit', OUTSIDE);
  g.add(slab(flat, u, y, 15.2, 10.2, -0.4, LOOP - 0.08, fabric(ck, 'tack')), slab(flat, u, y, 15, 10, 0.1, LOOP, ck === 'black' ? shaded(loop, 0.5) : loop));
  const line = (x0, y0, x1, y1) => g.add(thread((t) => flat(u + lerp(x0, x1, t), y + lerp(y0, y1, t)), Math.hypot(x1 - x0, y1 - y0), plain('#141412', 0.95), LOOP + 0.02, 0.07));
  const [a, b] = [7.1, 4.6];
  for (const s of [-1, 1]) { line(-a, -b * s, a, b * s); line(-a, b * s, a, b * s); line(s * a, -b, s * a, b); }
}

// Woven label without the name: white thread as plain bars.
function label(g, on, u, y, ck) {
  const [w, h] = [6.2, 3.4];
  const flat = bridge(on, u, y, w, h);
  g.add(slab(flat, u, y, w, h, -0.4, 0.06, fabric(ck, 'tack')), slab(flat, u, y, w - 0.5, h - 0.5, 0, 0.12, plain('#1b1b1c', 0.9)));
  for (const [at, wide, tall] of [[0.14, 0.66, 0.13], [-0.1, 0.4, 0.05], [-0.22, 0.32, 0.05]]) g.add(slab(flat, u, y + at * h, wide * w, tall * h, 0.08, 0.14, plain('#c9c7c1', 0.9)));
}

// Flat tape folded over an edge: `at(t, out, off, below)` is a point `out` cm outside that edge and `off` cm over the cloth, or over its
// underside.
function bound(at, count, material) {
  const over = [[-0.72, 0], [-0.66, 0.09], [-0.03, 0.09], [0.09, 0.16, true], [0, -0.07, true], [-0.6, -0.08, true]];
  return cut((a, b) => at(a, ...over[Math.round(b * 5)]), count, 5, material);
}

// Loop of wire with rounded corners, `w` cm either side of its middle and from y0 to y1 along.
const link = (at, y0, y1, w, radius, material) => {
  const [a, b] = [lerp(y0, y1, 0.16), lerp(y0, y1, 0.84)];
  return cord([[y0, -0.7], [y0, 0.7], [a, 1], [b, 1], [y1, 0.7], [y1, -0.7], [b, -1], [a, -1]].map(([y, x]) => at(y, x * w)), radius, material, true, 40);
};

// Turns a flat part so that its own y runs along `y` and its front faces `z`, and puts it at p.
export function lay(part, p, y, z) {
  const x = y.clone().cross(z).normalize();
  part.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y.clone().normalize(), x.clone().cross(y).normalize()));
  part.position.copy(p);
  return part;
}

// Zip slider at p, on a zip that runs along `way`, and its flat pull, which points to `to`.
function slider(g, { p, n }, way, to, ck) {
  const paint = fabric(ck, 'zipper');
  const at = (y, z) => p.clone().addScaledVector(way, y).addScaledVector(n, z);
  g.add(ribbon([at(-0.55, 0), at(0.55, 0)], [n, n], n.clone().cross(way).normalize(), 0.85, -0.1, 0.36, paint));
  g.add(cord([at(-0.34, 0.3), at(-0.2, 0.6), at(0.2, 0.6), at(0.34, 0.3)], 0.1, paint, false, 8));
  g.add(lay(zipTab(paint), at(0, 0.42), at(0, 0.42).sub(to), n));
}

// ---------------------------------------------------------------- bag

function shell(g, pk, ck, s) {
  const cloth = fabric(ck, 'pack');
  const pipe = fabric(ck, 'piping');
  const { hem } = s;
  // Closer together where it rounds under.
  const low = [0.02, 0.25, 0.8, 1.7];
  for (const side in SIDES) {
    const reach = s.reach(side);
    const on = s.cloth(side);
    // Closer together toward the corners.
    const f = (a) => s.along(side, reach * lerp(2 * a - 1, -Math.cos(a * Math.PI), 0.3));
    const nx = Math.round((2 * reach) / (reach > 30 ? 1.1 : 0.95));
    const rows = Math.round((hem - 2) / 0.66);
    g.add(cut((a, b) => { const k = Math.round(b * (rows + 4)); return s.wall(side, f(a), low[k] ?? lerp(2.5, hem, (k - 4) / rows)).p; }, nx, rows + 4, cloth));
    // Up to the opening. At the hinge, a shut lid is what covers that.
    if (pk.open.lid || side !== 'left') g.add(cut((a, b) => s.slope(side, f(a), b), nx, 8, cloth));
    // Folded edge along the top, and the seam at the corner.
    const fold = [[-1.86, 0], [-1.82, 0.14], [-1, 0.17], [-0.05, 0.14], [0.03, 0], [-1.6, -0.2]];
    g.add(cut((a, b) => { const [y, out] = fold[Math.round(b * 5)]; return s.wall(side, f(a), hem + Math.min(0, y), -out).p.setY(hem + y); }, Math.round(reach * 1.4), 5, cloth));
    for (const y of [hem - 1.68, hem - 0.2]) g.add(thread((t) => on(lerp(-reach, reach, t), y), 2 * reach, pipe, 0.17));
    g.add(sewn((t) => s.wall(side, 1, lerp(0.9, hem, t)), 0.34, -0.1, 0.06, pipe, 30));
    if (pk.open.lid || side === 'front' || side === 'right') g.add(sewn((t) => ({ p: s.slope(side, 1, lerp(0, 0.95, t)), n: s.wall(side, 1, hem).n.add(UP).normalize() }), 0.3, -0.1, 0.09, pipe, 10));
    g.add(sewn((t) => on(lerp(-reach, reach, t), 1), 0.26, -0.06, 0.05, pipe, Math.round(reach)));
    if (SIDES[side][0] && side !== pk.pouch.face) for (const u of [-s.seams, s.seams]) g.add(thread((t) => on(u, lerp(1, hem, t)), hem, pipe));
    // Underneath.
    g.add(cut((a, b) => s.wall(side, f(1 - a), 0.02).p.lerp(V3(pk.mid.x, 0.02, pk.mid.z), b), nx, 1, cloth));
  }
}

// The lid's own cloth and the tape around its edge, open or shut.
function lidTop(g, pk, ck, s) {
  const { lid, lidAt, padding, top, behind, hem } = s;
  const shut = !pk.open.lid;
  const full = lid.l - lid.r + QUARTER * lid.r;
  // How far from the hinge it is measured across: closer together where it rolls over that, with the first few behind it.
  const rows = [...(shut ? [-1, -0.94, -0.76, -0.42].map((k) => k * behind) : []), 0, 0.5, 1.1, 1.8, 2.6, 3.5];
  while (rows.at(-1) < full - 1.3) rows.push(rows.at(-1) + (full - rows.at(-1)) / Math.round((full - rows.at(-1)) / 1.15));
  rows.push(full);
  const skin = (a, y) => {
    const [x, v] = lid.fill(lerp(a, (1 - Math.cos(a * Math.PI)) / 2, 0.4), Math.max(0, y) / full);
    if (y >= 0) return lidAt(x, v, padding(x, v));
    return s.wall('left', s.along('left', (s.reach('left') * x * 2) / lid.w), hem - 1, 0.3).p.lerp(lidAt(x, 0, 0), 1 + y / behind).setY(hem + top(x, y));
  };
  g.add(cut((a, b) => skin(a, rows[Math.round(b * (rows.length - 1))]), Math.round(lid.w * 1.1), rows.length - 1, fabric(ck, 'pack')));
  // Its dark inside at the hinge, which shows under the edge from in front.
  if (shut) g.add(cut((a, b) => skin(1 - a, rows[Math.round(b * 8)]).add(V3(0.1, -0.1, 0)), 12, 8, shade()));
  g.add(bound((t, out, off, below) => {
    const [e, on] = [lid.edge(t, out), lid.edge(t, Math.min(0, out))];
    return lidAt(e.x, e.y, off + (below ? 0 : padding(on.x, on.y)));
  }, 130, plain(BOUND[ck], 0.9)));
}

// Cloth between the bag and the open lid at the hinge, outside and in.
function hingeCloth(g, pk, ck, s) {
  const { lid, lidAt, padding, lip } = s;
  const foot = lip(0).p;
  const strip = (off, out) => (a, b) => {
    const x = lerp(-1, 1, a) * (lid.w / 2 - 0.2);
    // The two meet at the sides.
    const apart = out * Math.sqrt(1 - (2 * a - 1) ** 8);
    const to = lidAt(x, out > 0 ? 0.7 : 0, off(x));
    return V3(foot.x + apart, foot.y - 0.9, pk.mid.z + x * 0.97).lerp(to, b).add(V3(apart * Math.sin(Math.PI * b), 0, 0));
  };
  g.add(cut(strip((x) => padding(x, 0), -0.25), 30, 6, fabric(ck, 'pack')));
  g.add(cut((a, b) => strip(() => -0.05, 0.12)(1 - a, b), 30, 4, fabric(ck, 'body')));
}

function closedLid(g, pk, ck, s) {
  const { hem, box: { x0, x1, z0, z1 }, lid, mouth, lidAt, lip } = s;
  // The zip lies on its tape at the top of the sloping cloth. Above it, under the lid's edge, it is dark, and so is all that shows
  // through the gaps at the hinge.
  const zip = (t, out, up) => { const e = lip(t, out, up); e.n.addScaledVector(UP, 0.8).normalize(); return e; };
  g.add(cut((a, b) => {
    const k = Math.round(b * 3);
    if (k > 1) return lip(a, -0.6, k === 2 ? 1 : 0).p;
    const e = lid.edge(a, k ? -1.3 : -0.3);
    return lidAt(e.x, e.y, 0.02);
  }, 120, 3, shade()), cut((a, b) => V3(lerp(x0 + 1.7, x1 - 1.7, a), hem - 1.5, lerp(z1 - 1.7, z0 + 1.7, b)), 1, 1, shade()));
  g.add(sewn((t) => zip(t, 0.05, 0.16), 0.95, -0.05, 0.05, plain(TAPE[ck], 0.95, 0.6), 120));
  g.add(sewn((t) => zip(t, -0.2, 0.55), 0.55, 0, 0.1, shaded(coil(), 0.35), 150));
  // Both its pulls hang down the cloth at the free end.
  for (const x of pk.cover.pulls) {
    const on = zip(0.5 + x / mouth.run, -0.12, 0.58);
    slider(g, on, V3(0, 0, 1), s.slope('right', s.along('right', -x), 0.25).add(V3(1.1, 0.7, 0)), ck);
  }
}

function openLid(g, pk, ck, s) {
  const { lid, lip, hem } = s;
  const fr = pk.frames.lid_in;
  const on = duffelSurface(pk, 'lid_in');
  // The lining: x to the right as seen from inside.
  const at = (x, y, off) => facePoint(fr, fr.mid + x, fr.yMin + y, off + s.sag(-x, y));
  const inner = piece(pk.cover.lining + 0.6, lid.l - 2.7, lid.r - 2.7);
  // Creased where it is slack, differently between each two strips that cross it.
  const across = pk.cover.strips.length > 2;
  const crease = (x, y) => { const k = across ? Math.floor((y - 4.1) / 10.2) : 0; return 0.15 * Math.sin(x * 1.35 + 2 * Math.sin(x * 0.42 + 2.3 * k) + (across ? 0.6 : 1.6) * Math.sin(y * 0.55 + k)) * (0.6 + 0.4 * Math.sin(x * 0.7 + y * 0.4 + k)) * smooth(y / 2); };
  g.add(cut((a, b) => { const [x, y] = inner.fill(a, b); return at(x, y, -0.15 + crease(x, y) * smooth(inner.inside(x, y) / 1.5)); }, 40, Math.round(lid.l * 0.95), plain(LINING[ck], 0.5, 0.8)));
  // Cloth border and the zip around it.
  const ring = (out) => (t) => { const e = lid.edge(t, out); return { p: at(e.x, e.y, 0), n: fr.n.clone() }; };
  g.add(sewn(ring(-1.85), 2.8, -0.3, 0.08, fabric(ck, 'piping'), 110));
  g.add(sewn(ring(-1.1), 0.6, -0.1, 0.2, coil(), 130));
  for (const [l, b, r, t] of pk.faces.lid_in.fields) g.add(slab(on, (l + r) / 2, (b + t) / 2, r - l, t - b, -0.4, 0.22, fabric(ck, 'loop', STRIP)));
  // The other half of the zip, around the opening, with a slider at each end.
  g.add(sewn((t) => lip(t, 0, 0.25), 0.9, -0.05, 0.06, fabric(ck, 'body'), 120));
  g.add(sewn((t) => lip(t, 0, 0.62), 0.45, -0.1, 0.1, coil(), 150));
  for (const t of [0.012, 0.988]) { const e = lip(t, 0.05, 0.55); slider(g, e, V3(1, 0, 0), e.p.clone().add(V3(0.5, -1.6, Math.sign(t - 0.5) * 1.8)), ck); }

  // Inside: walls, floor and a mesh pocket at each end.
  const lining = coated(COATED[ck], 0.3);
  // Height above the floor and how far in, where the walls round into it.
  const low = [[1.35, 2.2], [1.65, 1.2], [2.4, 0.7]];
  for (const side in SIDES) {
    const reach = s.reach(side);
    const f = (a) => s.along(side, reach * (1 - 2 * a));
    const nx = Math.round(reach * 1.1);
    const deep = side === 'left' ? 1 : 0.6;
    g.add(cut((a, b) => {
      const k = Math.round(b * 22);
      if (k > 17) return s.slope(side, f(a), (k - 17) / 5, deep);
      // Further in near the top, clear of the ends of the webbing that is sewn in there.
      const up = lerp(3.6, hem - 0.6, (k - 3) / 14);
      const [y, thin] = low[k] ?? [up, 0.55 + deep * 0.75 * smooth((up - hem + 3.5) / 2)];
      return s.wall(side, f(a), y, thin).p;
    }, nx, 22, lining));
    // The two layers meet under the zip.
    g.add(cut((a, b) => s.slope(side, f(1 - a), 1, deep * b), nx, 1, fabric(ck, 'piping')));
    if (SIDES[side][0]) continue;
    const wide = reach - 3;
    const net = (a, b) => s.wall(side, s.along(side, lerp(wide, -wide, a)), lerp(1.8, hem * 0.62, b), 0.9 + 1.1 * Math.sin(Math.PI * a) ** 0.6 * Math.sin(Math.PI * Math.min(1, b * 0.9 + 0.05)) ** 0.7).p;
    g.add(cut(net, 24, 12, fabric(ck, 'net')));
    g.add(sewn((t) => ({ p: net(t, 0.97), n: V3(SIDES[side][2], 0, SIDES[side][3]).negate() }), 1, -0.1, 0.12, fabric(ck, 'web'), 24));
  }
  const { x0, x1, z0, z1 } = s.box;
  g.add(cut((a, b) => { const [x, z] = [lerp(x0 + 1.7, x1 - 1.7, a), lerp(z1 - 1.7, z0 + 1.7, b)]; return V3(x, 1.5 + 0.3 * waves(x, z, 6), z); }, 30, 16, lining));
}

// ---------------------------------------------------------------- zipped pouch

// Height on either side where its zip ends.
const ZIP_END = 3.4;

function closedPouch(g, pk, ck, s) {
  const { front, pouchAt, pouchFront, joint, tall } = s;
  const cloth = fabric(ck, 'pack');
  const pipe = fabric(ck, 'piping');
  const fr = pk.frames[pk.pouch.face];
  g.add(cut((a, b) => pouchFront(...front.fill(a, b)), Math.round(front.w / 0.75), Math.round(tall / 0.65), cloth));
  // Around the side from its front edge back to the seam on the bag: depth, how far out, and the same where the zip is.
  const rib = [[-DRAWN, 0, 0], [-1.35, 0.2, 0.2], [-1.8, 0.42, 0.42], [-2.4, 0.56, 0.5], [-2.62, 0.6, 0.2], [-3.1, 0.62, 0.2], [-3.32, 0.64, 0.64], [-4, 0.72, 0.8], [-4.9, 0.74, 0.76], [-6.3, 0.7, 0.7]];
  const side = (t, k) => {
    const [z, plain, zipped] = rib[k];
    const e = front.edge(t);
    const out = lerp(plain, zipped, smooth((e.y - ZIP_END + 0.2) / 0.5)) + 0.1 * waves(t * front.run, z * 3, 8) * Math.min(1, k / 3) - tuck(e.y, 1.5) * 0.7;
    const [x, y] = [e.x + e.nx * out, e.y + e.ny * out];
    return { p: k === 9 ? joint(x, y) : pouchAt(x, y, Math.min(z, -DRAWN - tuck(e.y, 1.5))), n: fr.u.clone().multiplyScalar(e.nx).addScaledVector(fr.v, e.ny) };
  };
  g.add(cut((a, b) => side(a, Math.round(b * 9)).p, 90, 9, cloth));
  const rim = [...Array.from({ length: 80 }, (_, k) => front.edge(lerp(0.012, 0.988, k / 79))).map((e) => [e.x, e.y]), ...Array.from({ length: 12 }, (_, k) => [(front.w / 2 - 1.2) * (1 - k / 5.5), 0.3])];
  g.add(cord(rim.map(([x, y]) => pouchFront(x, y)), 0.15, pipe, true, 170));
  g.add(sewn((t) => side(t, 8), 0.3, -0.05, 0.06, pipe, 90));
  g.add(thread((t) => side(lerp(1.6 / front.run, 1 - 1.6 / front.run, t), 2), front.run - 3.2, pipe));
  const from = ZIP_END / front.run;
  const zip = (t) => { const e = side(t, 4); e.p.lerp(side(t, 5).p, 0.5); return e; };
  g.add(sewn((t) => zip(lerp(from, 1 - from, t)), 0.46, -0.05, 0.14, coil(), 120));
  for (const t of [from, 1 - from]) g.add(sewn((v) => { const k = Math.min(7.99, v * 8); const e = side(t, Math.floor(k)); e.p.lerp(side(t, Math.floor(k) + 1).p, k % 1); return e; }, 0.25, -0.05, 0.08, pipe, 8));
  // Underneath, from the front's lower edge out to its sides.
  g.add(cut((a, b) => { const k = Math.round(b * 10); return k ? side(1, k - 1).p.lerp(side(0, k - 1).p, a) : pouchFront((0.5 - a) * front.w, 0); }, 6, 10, cloth));
  // Both sliders are on top, their pulls along the zip.
  for (const dir of [-1, 1]) {
    const on = (x) => zip(0.5 + (x + (pk.pouch.face === 'front' ? -4 : -6)) / front.run);
    const [e, to] = [on(0.75 * dir), on(3.9 * dir)];
    e.p.addScaledVector(e.n, 0.1);
    slider(g, e, fr.u, to.p.addScaledVector(to.n, 0.3), ck);
  }
  // Stitching of the loop inside shows on the front.
  const on = facing(pouchFront);
  for (const [l, b, r, t] of pk.door) {
    for (const y of [b, t]) g.add(thread((k) => on(lerp(l, r, k), y), r - l, pipe));
    for (const x of [l, r]) g.add(thread((k) => on(x, lerp(b, t, k)), t - b, pipe));
  }
  const [u, y] = pk.loops[pk.pouch.face];
  label(g, duffelSurface(pk, pk.pouch.face), u, y + 8, ck);
}

function openPouch(g, pk, ck, s) {
  const { front, pouchAt, joint } = s;
  const { w, h, d } = pk.pouch;
  const cloth = fabric(ck, 'pack');
  const web = fabric(ck, 'web');
  const lining = coated(COATED[ck], 0.16);
  const door = pk.frames.door;
  const on = duffelSurface(pk, 'door');
  // Its front and bottom lie on the floor as a shallow tray, y counted from just inside the bag. Seen from above.
  const start = d + 1.3;
  const tray = piece(w, h + start, front.r);
  const at = (x, y, off) => facePoint(door, door.mid - x, door.yMax + start - y, off);
  g.add(cut((a, b) => { const [x, y] = tray.fill(a, b); const e = tray.inside(x, y); return at(x, y, -0.06 + 0.07 * waves(2.6 * x, 2.6 * y, 2) * smooth(e / 2) - 0.1 * puckers(x + y, e, 3)); }, 44, 40, lining));
  const lip = (y) => 1.6 + 1.5 * (1 - smooth((y - start + 1.5) / 6));
  // Its edge stands up, highest and straightest by the bag.
  const brim = (t, out, up) => { const e = tray.edge(t, 0); const k = lip(e.y) / 1.6; const o = out > 0 ? out / k ** 0.7 : out; return at(e.x + e.nx * o, e.y + e.ny * o, up > 0 ? up * k : up); };
  const outer = [[1.25, 1.6], [1.15, 1.1], [0.8, 0.2], [0.3, -0.5], [-0.6, -0.84]];
  g.add(cut((a, b) => brim(a, ...outer[Math.round(b * 4)]), 90, 4, cloth));
  const inner = [[-0.5, -0.1], [0.35, 0.2], [0.8, 0.8], [1.12, 1.6]];
  g.add(cut((a, b) => brim(a, ...inner[Math.round(b * 3)]), 90, 3, lining));
  const meet = (start - 3.1) / tray.run;
  g.add(sewn((t) => ({ p: brim(lerp(meet, 1 - meet, t), 1.16, 1.62), n: UP }), 0.5, -0.12, 0.12, coil(), 120));
  const tape = plain(BOUND[ck], 0.9, 0.5);
  g.add(sewn((t) => ({ p: brim(t, -0.25, 0.02), n: UP }), 0.9, -0.1, 0.26, tape, 90));
  g.add(sewn((t) => ({ p: at(lerp(-w / 2 + 0.4, w / 2 - 0.4, t), start, 0.02), n: UP }), 1, -0.1, 0.12, tape, 20));
  // It runs on under the bag, and is cloth underneath.
  g.add(cut((a, b) => at(lerp(-w / 2, w / 2, a) * 0.98, lerp(-2, 0.4, b), -0.12), 4, 1, lining));
  g.add(cut((a, b) => { const [x, y] = tray.fill(1 - a, b); return at(x * 0.97, y - 0.5, -0.84); }, 12, 24, cloth));
  // The strips run on under the tape at both sides.
  for (const [, b, , t] of pk.faces.door.fields) g.add(slab(on, door.mid, (b + t) / 2, w - 0.5, t - b, -0.4, 0.22, shaded(fabric(ck, 'loop', STRIP), 0.5)));

  // The other half of the side is still on the bag.
  const fr = pk.frames[pk.pouch.face];
  const from = 2 / front.run;
  const band = (t, z, out) => { const e = front.edge(lerp(from, 1 - from, t), out); return { p: z < -6 ? joint(e.x, e.y) : pouchAt(e.x, e.y, z), n: fr.u.clone().multiplyScalar(e.nx).addScaledVector(fr.v, e.ny) }; };
  const deep = [[-3.1, 0.66], [-4, 0.76], [-5, 0.74], [-6.3, 0.7]];
  g.add(cut((a, b) => band(a, ...deep[Math.round(b * 3)]).p, 90, 3, cloth));
  g.add(cut((a, b) => { const [z, out] = deep[3 - Math.round(b * 3)]; return band(a, z, out - 0.14).p; }, 90, 3, lining));
  g.add(sewn((t) => ({ p: band(lerp(0.014, 0.986, t), -3.05, 0.6).p, n: fr.n.clone() }), 0.45, -0.1, 0.1, coil(), 120));
  for (const t of [0.02, 0.98]) { const { p, n } = band(t, -2.95, 0.7); slider(g, { p, n }, UP, p.clone().addScaledVector(n, 0.7).add(V3(0, -3, 0)), ck); }
  // Two mesh pockets side by side against the bag, two loops, and a D-ring between them.
  for (const side of [-1, 1]) {
    // Flat against the bag from top to bottom, a little slack in the middle and sewn down along the bottom and both sides.
    const net = (a, b) => {
      const slack = Math.sin(Math.PI * a) ** 0.6 * Math.sin(Math.PI * clamp(b, 0, 1) ** 0.8) ** 0.8;
      return pouchAt(side * 8.38 + lerp(-8.4, 8.4, a), lerp(0.35, 16.2 - 0.6 * Math.sin(Math.PI * a), b), -4.95 + 0.8 * slack);
    };
    // On the end of a bag, lining behind its lower corner, where the bag itself curves away.
    if (pk.pouch.face === 'right') g.add(cut((a, b) => pouchAt(side * lerp(16, w / 2 + 0.25, side > 0 ? a : 1 - a), lerp(0.9, 3.4, b), -5.1), 1, 1, lining));
    g.add(cut(net, 20, 14, fabric(ck, 'net')));
    g.add(sewn((t) => ({ p: net(t, 0.98), n: fr.n.clone() }), 0.9, -0.1, 0.12, web, 20));
    g.add(ribbon([20.4, 19, 18, 17.6].map((y, k) => pouchAt(side * 9.5, y, -5.2 + 0.25 * k)), Array(4).fill(fr.n), fr.u, PALS.webbing, 0, 0.16, web));
  }
  // Hanging, so upside down.
  const hung = (t, lift) => ({ p: pouchAt(0, s.tall - 1.6 - t, -5.1 + lift), n: fr.n });
  ring(g, Object.assign(hung, { foot: hung(-0.6, 0) }), fr.u, 1.7, ck, 0.35, V3(0, -1, 0).addScaledVector(fr.n, 0.12).normalize());
}

// ---------------------------------------------------------------- webbing

// Points and directions from a side panel's top edge: x cm to the right of its middle, y above the edge and z out from
// it. Webbing comes out from behind there.
function topOf(s, side) {
  const [tx, tz, nx, nz] = SIDES[side];
  const turn = (x, y, z) => V3(tx * x + nx * z, y, tz * x + nz * z);
  const at = (x, y, z) => { const { p } = s.wall(side, s.along(side, x), s.hem); return p.add(V3(nx * z, y, nz * z)); };
  return { turn, at };
}
// The same curve run on from its middle, mirrored. Each point is [x, y, z, which way its outer side faces].
const whole = (half) => [...half, ...half.slice(0, -1).reverse().map(([x, y, z, [a, b, c]]) => [-x, y, z, [-a, b, c]])];
const webbing = (g, { at, turn }, points, width, material) => g.add(strap(points.map(([x, y, z, n]) => ({ p: at(x, y, z), n: turn(...n).normalize() })), width, material));

// Steel D-ring in a fold of webbing. That comes out where `way` begins and lies along it for `long` cm, as far as the ring's straight bar,
// which it hides. The ring points on along it, or to `up`. Gives its far end.
function ring(g, way, across, long, ck, lift = 0.35, up = null) {
  const { p: bar, n } = way(long, lift);
  const to = up ?? way(long + 2.8, lift + 0.05).p.sub(bar).normalize();
  const on = way(long + 0.2, lift).p.sub(way(long - 0.2, lift).p).normalize();
  const by = (a, b, m) => ({ p: bar.clone().addScaledVector(on, a).addScaledVector(n, b), n: m });
  const back = n.clone().negate();
  g.add(strap([way.foot, way(0.1, -0.1), way(0.55 * long, lift + 0.18), by(-0.1, 0.28, n), by(0.3, 0, on), by(-0.1, -0.28, back), { p: way(0.5 * long, lift - 0.3).p, n: back }], PALS.webbing, fabric(ck, 'web'), 0.15));
  const D = [[-1.1, 0], [0, 0], [1.1, 0], [1.43, 0.14], [1.54, 0.6], ...Array.from({ length: 7 }, (_, k) => { const a = ((k + 0.5) / 7) * Math.PI; return [1.54 * Math.cos(a), 1.25 + 1.55 * Math.sin(a)]; }), [-1.54, 0.6], [-1.43, 0.14]];
  g.add(cord(D.map(([a, b]) => bar.clone().addScaledVector(across, a).addScaledVector(to, b)), 0.18, steel(), true, 48));
  return bar.addScaledVector(to, 2.75);
}

// Small standing loop of webbing.
function tab(g, { at, turn }, x, ck, tall = 2.3) {
  webbing(g, { at, turn }, [[x, -1, -0.5, [0, 0, 1]], [x, 0.4, -0.1, [0, 0, 1]], [x, tall - 0.4, 0.05, [0, 0, 1]], [x, tall, -0.2, [0, 1, 0]], [x, tall - 0.4, -0.45, [0, 0, -1]], [x, 0.4, -0.3, [0, 0, -1]], [x, -0.7, -0.5, [0, 0, -1]]], PALS.webbing, fabric(ck, 'web'));
}

const WRAP = 10.6;
// Cloth wrapped around handles, an open tube with its free edge lying on the outside: `up` and `out` are half its height and depth.
function wrap(g, mid, side, up, out, ck) {
  const [tx, tz, nx, nz] = SIDES[side];
  const flap = piece(WRAP, 3.4 * (up + out), 1.6);
  const flat = (v) => Math.sign(v) * Math.abs(v) ** 0.85;
  const at = (x, y, off = 0) => {
    // From inside its own edge down, up behind, over the top and down the outside.
    const k = y / flap.l;
    const a = lerp(-4.3, 2.35, k);
    const [v, w] = [(up + 0.28 * k + off) * flat(Math.cos(a)), (out + 0.28 * k + off) * flat(Math.sin(a))];
    const slim = 1 - 0.14 * Math.abs((2 * x) / WRAP) ** 3;
    return mid.clone().add(V3(-tx * x + nx * w * slim, v * slim - 0.024 * x * x, -tz * x + nz * w * slim));
  };
  g.add(cut((a, b) => at(...flap.fill(a, b)), 14, 36, fabric(ck, 'pack')));
  g.add(cut((a, b) => at(...flap.fill(1 - a, b), -0.18), 6, 30, shade()));
  g.add(bound((t, edge, off, below) => { const e = flap.edge(lerp(0.1, 0.9, t), edge); return at(e.x, e.y, below ? off - 0.2 : off); }, 60, plain(BOUND[ck], 0.9)));
  g.add(thread((t) => facing(at, 0.2)(lerp(-WRAP / 2 + 1.2, WRAP / 2 - 1.2, t), flap.l - 1.5), WRAP - 2.4, fabric(ck, 'piping')));
}

function handles(g, pk, ck, s) {
  const { dims: { h }, mid, grip, open } = pk;
  const web = fabric(ck, 'wideweb');
  const G = grip / 2;
  if (open.lid) {
    // Lying back to their own sides, the one with the wrap on it lower.
    for (const side of ['front', 'back']) webbing(g, topOf(s, side), whole([
      [-G, -1, -0.5, [0, 0, 1]], [-G, 0.6, -0.1, [0, 0, 1]], ...(side === 'back'
        ? [[-G + 0.1, 3, 1.5, [0, -0.7, 0.7]], [-G + 1, 4.6, 4.4, [0, -0.85, 0.5]], [-G + 3.8, 4.6, 7, [-0.3, -0.4, 0.85]], [0, 3.6, 7.8, [0, 0.05, 1]]]
        : [[-G + 0.1, 3.4, 1, [0, -0.35, 0.95]], [-G + 0.8, 6, 3, [0, -0.6, 0.8]], [-G + 3.8, 7, 4.8, [-0.3, -0.4, 0.9]], [0, 6.4, 5.4, [0, -0.2, 1]]]),
    ]), 5, web);
    wrap(g, topOf(s, 'back').at(0, 3.6, 7.9), 'back', 2.75, 0.55, ck);
    return;
  }
  // Side by side through the wrap, each folded lengthwise. Out of its ends every leg turns to its own side, and opens out on its way down
  // over the edge of the lid.
  const top = h - s.hem + 5 + grip * 0.21;
  const L = WRAP / 2;
  for (const [side, sz] of [['front', 1], ['back', -1]]) {
    const at = (x, y, z, n, wide) => ({ p: V3(mid.x + x, s.hem + y, mid.z + sz * z), n: V3(n[0], n[1], sz * n[2]).normalize(), wide });
    const leg = (sx) => {
      const way = s.over(side, sx * sz * G, [1.4, top - 1]);
      const { long, edge } = way;
      const down = [0.88 * long, 0.77 * long, 0.63 * long, 0.48 * long, edge + 1.8, edge + 0.3, edge - 0.9, 0.35 * edge].filter((t, k) => k < 6 || t > 0.6).map((t) => {
        const e = way(t, Math.abs(t - edge) < 1.2 ? 0.3 : 0.14);
        e.p.x -= (sx * (G - L - 0.7) * t) / long;
        e.n.x += 0.35 * sx * smooth((t - edge - 1) / 6);
        return { ...e, wide: lerp(1, 0.52, smooth((t - long + 7) / 5)) };
      });
      return [at(sx * (L - 2.4), top - 0.2, 0.5, [0, 0.35, 0.9], 0.5), at(sx * (L + 0.05), top - 0.8, 0.75, [0.3 * sx, 0.6, 0.7], 0.5), ...down, way.foot];
    };
    g.add(strap([...leg(-1).reverse(), at(0, top, 0.5, [0, 0.3, 0.95], 0.5), ...leg(1)], 5, web));
  }
  wrap(g, V3(mid.x, s.hem + top, mid.z), 'front', 1.5, 1.2, ck);
}

// The short handle and D-rings of each end.
function ends(g, pk, ck, s) {
  const { main, rings: [near, far], haul: [gap, wide], open } = pk;
  const H = gap / 2;
  for (const side of ['left', 'right']) webbing(g, topOf(s, side), whole(side === 'left' && open.lid ? [
    // Out of the way of the open lid.
    [-H, -1, -0.5, [0, 0, 1]], [-H, 0.4, -0.1, [0, 0, 1]], [-H + 0.2, 1.6, 1.4, [0, -0.8, 0.6]], [-H * 0.75, 1.2, 4.2, [0, -1, 0.1]], [0, 0.2, 5.6, [0, -0.9, 0.5]],
  ] : [
    [-H, -1, -0.5, [0, 0, 1]], [-H, 0.5, -0.1, [0, 0, 1]], [-H + 0.5, 3.2, 0.5, [-0.3, 0, 0.95]], [-H * 0.62, 5.6, 1.3, [-0.65, 0.6, 0.5]], [0, 6.7, 1.7, [0, 0.9, 0.45]],
  ]), wide, fabric(ck, wide > 3 ? 'wideweb' : 'web'));
  // One on either long side near the hinge, which leans on the shut lid, and one on either side of the short handle at the other end.
  const lying = (side, x, long) => {
    const { turn } = topOf(s, side);
    if (open.lid && side !== 'right') return ring(g, s.over(side, x), turn(1, 0, 0), long, ck, 0.35, turn(0, 0.94, -0.35));
    // Level across with what is under it.
    const [a, b] = [-1.5, 1.5].map((dx) => s.over(side, x + dx)(long + 1.2).p);
    return ring(g, s.over(side, x), b.sub(a).normalize(), long, ck);
  };
  lying('front', near - main.w / 2, open.lid ? 1.6 : 2.5);
  lying('back', main.w / 2 - near, open.lid ? 1.6 : 2.5);
  for (const x of [-far, far]) lying('right', x, 1.5);
  shoulder(g, pk, ck, s);
}

// Straps over the lid of the biggest bag, sewn on at the back and hooked into a loop at the front.
function hookStraps(g, pk, ck, s) {
  const web = fabric(ck, 'web');
  for (const x of pk.hookStraps) {
    if (pk.open.lid) { for (const side of ['front', 'back']) tab(g, topOf(s, side), side === 'front' ? x : -x, ck, 1.9); continue; }
    const [front, back] = [s.over('front', x), s.over('back', -x)];
    const e = front(1.75, 0.3);
    const on = front(2, 0.3).p.sub(front(1.5, 0.3).p).normalize();
    const away = e.n.clone().negate();
    g.add(strap([front.foot, front(0.1, -0.1), front(1, 0.3), front(1.6, 0.42), { p: e.p.clone().addScaledVector(on, 0.25), n: on }, { p: front(1.5, 0.12).p, n: away }, { p: front(0.7, 0.05).p, n: away }], PALS.webbing, web, 0.15));
    // The hook lies on the edge of the lid.
    const [a, b] = [front(1.7, 0.2).p, front(4, 0.2).p];
    const hook = gHook(fabric('black', 'hardware'), web, true);
    g.add(lay(hook, front(2.35, 0.2).p, b.clone().sub(a), front(2.8).n));
    // From there up over the lid and down behind. Its end is turned back through the hook and sewn down.
    const steps = (way, from) => Array.from({ length: 11 }, (_, k) => way(lerp(from, way.long, k / 10), 0.06));
    g.add(strap([front(2.9, 0.42), ...steps(front, 4.3), ...steps(back, 0.6).reverse().slice(1), back.foot], PALS.webbing, web, 0.16));
    g.add(strap([front(2.9, 0.52), front(4.3, 0.27), front(6, 0.27), front(7.6, 0.25)], PALS.webbing * 0.97, web, 0.16));
    for (const t of [5.2, 7.2]) g.add(thread((k) => { const q = front(t, 0.45); q.p.x += lerp(-1.1, 1.1, k); return q; }, 2.2, fabric(ck, 'tack')));
  }
}

// Swivel snap hook in a ring at p, pointing away from it along `dir`: a pear-shaped hook with its gate, the swivel, and a wide loop
// for the strap, which is folded round that and sewn down. Gives the first points of the strap.
function snap(g, p, dir, n, ck) {
  const across = dir.clone().cross(n).normalize();
  const at = (y, x, z = 0) => p.clone().addScaledVector(dir, y).addScaledVector(across, x).addScaledVector(n, z);
  g.add(cord([[-0.3, 0], [-0.05, 0.6], [0.7, 0.84], [1.7, 0.62], [2.4, 0.25], [2.4, -0.25], [1.7, -0.62], [0.7, -0.84], [-0.05, -0.6]].map(([y, x]) => at(y, x)), 0.19, steel(), true, 40));
  g.add(cord([at(0.3, 0.76), at(1.3, 0.74), at(2.1, 0.42)], 0.25, steel(), false, 8), cord([at(1.5, 0.66), at(1.4, 1.05)], 0.2, steel(), false, 2));
  g.add(cord([at(2.3, 0), at(2.8, 0), at(3.3, 0)], 0.34, steel(), false, 4), link(at, 3.2, 4.2, 2.3, 0.19, steel()));
  const away = n.clone().negate();
  for (const line of [[[4.9, -1.5], [4.9, 1.5]], [[6.8, -1.5], [6.8, 1.5]], [[4.9, -1.5], [6.8, 1.5]], [[4.9, 1.5], [6.8, -1.5]]]) g.add(thread((t) => ({ p: at(lerp(line[0][0], line[1][0], t), lerp(line[0][1], line[1][1], t), 0.42), n }), Math.hypot(line[1][0] - line[0][0], 3), fabric(ck, 'tack')));
  return [[6.8, 0.04, away], [5, -0.16, away], [4.5, -0.26, away], [3.9, 0, dir.clone().negate()], [4.5, 0.26, n], [5, 0.22, n], [8.6, 0.2, n]].map(([y, z, m]) => ({ p: at(y, 0, z), n: m, wide: 0.8 }));
}

// Shoulder strap. It hangs from the middle ring at either end, down behind the bag, and lies on the floor there.
function shoulder(g, pk, ck, s) {
  const { mid, main, rings: [, far], cover } = pk;
  const { hem, box: { x0, x1, z0 }, over, bent } = s;
  const at = (x, y, z, ...n) => ({ p: V3(x, y, z), n: V3(...n).normalize() });

  // At the hinge it goes slantwise around the corner.
  const hook = ring(g, bent('left'), V3(0, 0, 1), 1.5, ck, 0, V3(-0.25, -0.97, 0));
  const start = snap(g, hook, V3(-0.05, -0.62, -0.78).normalize(), V3(-1, 0, 0), ck);
  const [a, b] = [start.at(-1).p, V3(x0 - 0.9, 8, z0 - 0.2)];
  const left = [...start, at(x0 - 1, lerp(a.y, b.y, 0.5), lerp(a.z, b.z, 0.5), -1, 0, 0), at(b.x, b.y, b.z, -0.9, 0, -0.45), at(x0 + 1.4, 6.4, z0 - 1.5, -0.2, 0, -1), at(x0 + 5, 3, z0 - 2.4, 0, 0.3, -0.95), at(x0 + 9.5, 0.35, z0 - 5.5, 0, 0.95, -0.3), at(mid.x - 6, 0.1, z0 - 11, 0, 1, 0)];

  // At the other end it goes along the sloping cloth beside the lid, under the lid's zip pulls if they hang there, folded lengthwise where
  // it passes a D-ring. Then over the back edge and straight down.
  const from = ring(g, over('right', 0), V3(0, 0, -1), 1.5, ck);
  const up = cover.pulls[0] < 0 ? 2.2 : 3;
  const lie = (u, t, lift, wide) => ({ ...over('right', u)(t, lift), wide });
  const eye = lie(4.6, up + 0.7, 0.45);
  const back = over('back', 3.4 - main.w / 2);
  const right = [...snap(g, from, eye.p.clone().sub(from).normalize(), eye.n, ck).slice(0, -1), lie(far - 1.8, up, 0.6, 0.52), lie(far + 0.5, up, 0.95, 0.5), lie(main.d / 2 - 1.9, up - 0.3, 0.6, 0.5), { ...back(1.5, 0.35), wide: 0.6 }, { ...back(0, 0.42), wide: 0.75 },
    at(x1 - 3.4, hem - 3.5, z0 - 1.1, 0, 0, -1), at(x1 - 3.4, 11, z0 - 1.3, 0, 0, -1), at(x1 - 3.5, 4.6, z0 - 1.5, 0, 0.05, -1), at(x1 - 4.2, 1.5, z0 - 2.7, 0, 0.5, -0.85), at(x1 - 7.5, 0.25, z0 - 6.5, 0, 0.98, -0.2)];
  const web = fabric(ck, 'wideweb');
  const points = [...left, at(mid.x + 6, 0.1, z0 - 11.2, 0, 1, 0), ...right.reverse()];
  const { geometry } = strap(points, 5, web);
  // Little light gets to the floor behind the bag.
  const y = geometry.attributes.position;
  const low = (k) => y.getY(geometry.index.array[k]) < 1.2;
  for (const floor of [false, true]) {
    const part = geometry.clone();
    part.setIndex(Array.from(geometry.index.array).filter((_, k) => low(k - (k % 3)) === floor));
    g.add(mesh(part, floor ? shaded(web, 0.12) : web));
  }
  g.add(lay(ladderlock(fabric('black', 'hardware'), 5), V3(mid.x - 4, 0.15, z0 - 11), V3(-1, 0, 0), UP));
}

export function buildDuffel(pk, ck) {
  const g = new THREE.Group();
  const s = shapeOf(pk);
  shell(g, pk, ck, s);
  lidTop(g, pk, ck, s);
  if (pk.open.lid) { hingeCloth(g, pk, ck, s); openLid(g, pk, ck, s); } else closedLid(g, pk, ck, s);
  (pk.open.door ? openPouch : closedPouch)(g, pk, ck, s);
  for (const face of ['front', 'right']) if (!pk.faces[face].shut) field(g, duffelSurface(pk, face), pk.loops[face], ck);
  // Loose webbing, which shouldn't get in the way of picking a pouch.
  const loose = new THREE.Group();
  handles(loose, pk, ck, s);
  ends(loose, pk, ck, s);
  if (pk.hookStraps) hookStraps(loose, pk, ck, s);
  for (const side of ['front', 'back']) for (const x of pk.tabs) tab(loose, topOf(s, side), side === 'front' ? x : -x, ck);
  return { body: bake(g), harness: bake(loose) };
}
