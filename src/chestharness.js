// The Rintamus's X-harness, shaped as if worn. Units are cm, in pack coordinates.
import * as THREE from 'three';
import { fabric, plain } from './materials.js';
import { V3, cord, pad, ribbon, slide, srBuckle } from './shapes.js';
import { CHEST_TOP } from './layout.js';
import { place, web } from './harness.js';
import { acrossOf, facing } from './packharness.js';

const NARROW = 2.54;
// The elastic ring lies between the shoulder blades. Straps loop around it this far from its middle.
const RING_Y = 21;
const RING_R = 2.8;
// Its color, where that isn't the usual one for elastic cord.
const CORD = { green: '#47463b' };
// From the middle of a buckle to the slot its webbing goes through.
const SLOT = 2.1;
// These buckles lean back under the light, and glossy ones would shine white.
const mats = new Map();
const matte = (m) => {
  if (!mats.has(m)) mats.set(m, Object.assign(m.clone(), { roughness: 0.9 }));
  return mats.get(m);
};

// An average torso: the oval the pack rests on, narrower toward the waist and rounded off over the shoulders,
// which sit a little back. `out` is how far out a point is, 1 being the skin, and `slope` which way that grows.
function torso({ a, b }) {
  const from = 13;
  const rise = CHEST_TOP - from;
  const up = (y) => Math.max(0, y - from) / rise;
  const lean = (y) => 2.5 * up(y) ** 2;
  // Seen from the front, flat over the shoulders and falling off to the sides.
  const across = (x, y) => ((Math.abs(x) / a) ** 2.5 + up(y) ** 2.5) ** 0.8;
  const wide = (y) => 1 + 0.009 * (Math.min(y, from) - 7);
  const out = (p) => Math.sqrt(across(p.x, p.y) + ((p.z + lean(p.y)) / b) ** 2) / wide(p.y);
  const slope = (p) => V3(...['x', 'y', 'z'].map((k) => {
    const [q, r] = [p.clone(), p.clone()];
    q[k] += 1e-3;
    r[k] -= 1e-3;
    return (out(q) - out(r)) / 2e-3;
  }));
  return { out, slope, back: (x, y) => V3(x, y, -b * Math.sqrt(Math.max(0, wide(y) ** 2 - across(x, y))) - lean(y)) };
}

// A strap pulled tight over the torso, from the first point to the last. The points between say which way
// round it goes, and `face` which way it faces at the start.
function tight(body, way, face) {
  let pts = way;
  const settle = (p) => {
    const k = body.out(p);
    if (k < 1) { const s = body.slope(p); p.addScaledVector(s, (1 - k) / s.lengthSq()); }
    // Held out by the neck.
    const off = Math.hypot(p.x, p.z + 3) / 8.6;
    if (off < 1) { p.x /= off; p.z = (p.z + 3) / off - 3; }
  };
  const smooth = () => new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  for (let n = 8; n <= 64; n *= 2) {
    pts = smooth().getSpacedPoints(n);
    for (let i = 0; i < 60; i++) for (let k = 1; k < n; k++) settle(pts[k].addVectors(pts[k - 1], pts[k + 1]).multiplyScalar(0.5));
  }
  const length = smooth().getLength();
  const n = Math.round(length / 0.3);
  pts = smooth().getSpacedPoints(n);
  // Flat on the body, and turning that way over the stretch before it gets there.
  const lands = pts.findIndex((p) => body.out(p) < 1.004);
  const nrm = pts.map((p, k) => {
    const s = body.slope(p).normalize();
    if (k < lands) s.lerp(face, 1 - (k / lands) ** 2);
    const t = pts[Math.min(k + 1, n)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
    return s.addScaledVector(t, -s.dot(t)).normalize();
  });
  return { pts, nrm, bands: acrossOf(pts, nrm), n, length };
}

// `top` and `foot` are the points on the pack's seams where the left half's two straps come out.
export function buildChestHarness(pk, ck, [top, foot]) {
  const body = torso(pk.body);
  const cloth = fabric(ck, 'web');
  const hw = matte(fabric(ck, 'hardware', pk.hardware));
  const ring = body.back(0, RING_Y);
  // The wearer's left half. The other is its mirror image.
  const g = new THREE.Group();
  const loops = [];

  // Distances along a strap are from the pack, or from the ring where they are negative.
  const add = (at, seam, face, via, { buckle, slider, keeper, tail }) => {
    const s = tight(body, [at, ...via, ring], face);
    const far = (d) => (d < 0 ? s.length + d : d);
    const index = (d) => Math.round((far(d) / s.length) * s.n);
    const spot = (d, up = 0) => { const k = index(d); return s.pts[k].clone().addScaledVector(s.nrm[k], up); };
    const lay = (from, to, inner, outer, material = cloth) => g.add(web(s, index(from) / s.n, index(to) / s.n, NARROW, inner, outer, material));

    // Sewn into the pack's seam, and through the near end of the buckle.
    const start = [...seam.map((d) => at.clone().add(d)), ...[0.3, 0.9, buckle - SLOT].map((d) => spot(d))];
    g.add(ribbon(start, facing(start, s.bands[0], face), s.bands[0], NARROW, -0.05, 0.22, cloth));
    // Its webbing runs behind the bars at both ends.
    g.add(place(srBuckle(hw, cloth), s, buckle / s.length, 0.24));
    // From there it is one strap to the ring, doubled back as far as its slide and up over the bar of that.
    const m = index(slider);
    lay(buckle + SLOT, -RING_R, 0, 0.14);
    g.add(web(s, index(buckle + SLOT) / s.n, (m - 2) / s.n, NARROW, 0.15, 0.29, cloth));
    g.add(place(slide(hw), s, m / s.n, 0.05));
    const over = (up) => (k) => up + 0.42 * Math.sin((Math.PI * k) / 6) ** 0.5;
    g.add(web(s, (m - 3) / s.n, (m + 3) / s.n, NARROW, over(0.05), over(0.19), cloth));
    if (tail) {
      // Its loose end, lying along the strap with the tip folded and sewn.
      const end = far(slider) + tail;
      lay(far(slider) + 0.6, end, 0.15, 0.29);
      lay(end - 1.2, end, 0.29, 0.41);
    }
    if (keeper) {
      // Hook-and-loop wrapped around both layers, its end lapped over on the outside.
      const [i, j] = [index(keeper - 1.3), index(keeper + 1.3) + 1];
      const [nrm, bands] = [s.nrm.slice(i, j), s.bands.slice(i, j)];
      const wrap = (across, up, wide, thick) => g.add(pad(s.pts.slice(i, j).map((p, k) => p.clone().addScaledVector(nrm[k], up).addScaledVector(bands[k], across)), nrm, bands, () => wide, thick, plain('#1c1e20', 1)));
      wrap(0, 0.15, 3.05, 0.6);
      wrap(0.35, 0.24, 2.4, 0.56);
    }
    // Under the ring, back over it, and sewn down on itself.
    const k = index(-RING_R);
    const eye = spot(-RING_R, 0.34);
    const fold = [[2.3, 0.22], [1.7, 0.22], [1, 0.26], [0.6, 0.46], [0.25, 0.62], [-0.15, 0.62], [-0.45, 0.52], [-0.58, 0.35], [-0.48, 0.16], [-0.2, 0.07], [0.2, 0.07]].map(([d, up]) => spot(-RING_R - d, up));
    const outward = facing(fold, s.bands[k], s.nrm[k]).map((n, i) => (i > 4 && n.dot(fold[i].clone().sub(eye)) < 0 ? n.negate() : n));
    g.add(ribbon(fold, outward, s.bands[k], NARROW, -0.07, 0.07, cloth));
    lay(-RING_R - 2.1, -RING_R - 1.8, 0.28, 0.32, fabric(ck, 'tack'));
    for (const e of [-1.2, 1.2]) loops.push(eye.clone().addScaledVector(s.bands[k], e));
  };
  // From the pack's top corner over the shoulder.
  add(top, [V3(0, -1.7, 0.9), V3(0, -0.7, 0.3)], V3(0, 0, 1),
    [V3(8.6, 26, 8), V3(8.8, CHEST_TOP, -3), V3(5, 26, -10)], { buckle: 4.2, slider: 16.8, keeper: 10.8 });
  // From its bottom corner around the ribs.
  add(foot, [V3(-1.6, 0, 0.7), V3(-0.6, 0, 0.3)], V3(1, 0, 0.4),
    [V3(17.6, 6, 0), V3(12, 12, -9.4), V3(6, 17, -12.4)], { buckle: 4.2, slider: -12.6, tail: 5 });
  const other = g.clone();
  other.scale.x = -1;

  // Elastic cord, twice around through all four and tied at the bottom, its ends hanging down.
  const all = new THREE.Group().add(g, other);
  const elastic = CORD[ck] ? plain(CORD[ck], 0.8) : fabric(ck, 'bungee');
  const knot = body.back(0, RING_Y - RING_R);
  knot.z -= 0.34;
  const turn = (p) => Math.atan2(p.x, p.y - RING_Y);
  const line = [...loops, ...loops.map((p) => V3(-p.x, p.y, p.z)), knot].sort((p, q) => turn(p) - turn(q));
  const wider = (off) => line.map((p) => p.clone().addScaledVector(p.clone().sub(ring).setZ(0).normalize(), off));
  for (const off of [-0.17, 0.17]) all.add(cord(wider(off), 0.16, elastic, true, 96));
  const tie = (x, y, z) => knot.clone().add(V3(x, y, -z));
  all.add(cord([tie(-0.2, 0.3, 0.1), tie(0.2, 0.12, 0.3), tie(-0.2, -0.06, 0.3), tie(0.2, -0.24, 0.24), tie(0.12, -0.3, -0.05), tie(-0.2, 0, -0.1)], 0.16, elastic, true, 40));
  for (const e of [-1, 1]) all.add(cord([tie(e * 0.08, -0.2, 0.12), tie(e * 0.18, -0.9, 0.12), tie(e * 0.4, -2, 0.04)], 0.15, elastic, false, 12));
  return all;
}
