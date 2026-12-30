// Shoulder harnesses for belts, shaped as if worn. Units are cm.
import * as THREE from 'three';
import { fabric } from './materials.js';
import { V3, bake, box, cord, ladderlock, lerp, ribbon, srBuckle } from './shapes.js';
import { BELT_Y, beltFrame, padSpots } from './layout.js';

const NARROW = 2.54;

// Webbing along a smooth path, lying flat on a body around the vertical axis.
function strap(points, lift = 0, step = 0.6) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const n = Math.max(8, Math.round(curve.getLength() / step));
  const pts = [];
  const nrm = [];
  for (let k = 0; k <= n; k++) {
    const p = curve.getPointAt(k / n);
    const t = curve.getTangentAt(k / n);
    // Shoulders slope only gently, so straps lie flatter toward the top.
    const high = Math.min(1, Math.max(0, (p.y - 54) / 12));
    const out = V3(p.x * lerp(1, 0.4, high), Math.max(0, p.y - 58), p.z).normalize();
    out.addScaledVector(t, -out.dot(t)).normalize();
    pts.push(p.addScaledVector(out, lift));
    nrm.push(out);
  }
  const bands = nrm.map((m, k) => m.clone().cross(pts[Math.min(k + 1, n)].clone().sub(pts[Math.max(k - 1, 0)])).normalize());
  return { pts, nrm, bands, n };
}
// Part of a strap, from fraction a to b of its length.
export function web(s, a, b, width, inner, outer, material) {
  const i = Math.round(a * s.n);
  const j = Math.max(i + 1, Math.round(b * s.n));
  return ribbon(s.pts.slice(i, j + 1), s.nrm.slice(i, j + 1), s.bands.slice(i, j + 1), width, inner, outer, material);
}
export function place(o, s, t, lift) {
  const k = Math.round(t * s.n);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s.bands[k], s.nrm[k].clone().cross(s.bands[k]), s.nrm[k]));
  o.position.copy(s.pts[k]).addScaledVector(s.nrm[k], lift);
  return o;
}

export function buildHarness(pk, lo) {
  const g = new THREE.Group();
  const { belt } = pk;
  const ck = lo.harnessColor;
  const h = lo.harness === 'h';
  const wide = h ? 5 : 4;
  const cloth = fabric(ck, 'printweb');
  const broad = fabric(ck, 'printbelt');
  const tack = fabric(ck, 'tack');
  const hw = fabric(ck, 'hardware', { green: '#4f3e2d', m05: '#4f3e2d' });
  const rings = belt.pad === 'three';
  const b = belt.b;
  // Chest and shoulders grow with the waist, but less.
  const k = lerp(1, belt.a / 18, 0.45);
  const depth = lerp(12.5, b, 0.55);
  const yJoin = 55;

  // Where a strap meets the belt, `u` around it: a D-ring on the wide pads, otherwise the belt itself.
  const foot = (u) => {
    const at = (y, off) => beltFrame(pk, u, off).p.setY(y);
    if (rings) return { end: at(BELT_Y + 5, 0.4), next: at(BELT_Y + 9, 0.5) };
    // Down over the outside of the belt and back up behind it.
    const f = beltFrame(pk, u);
    const line = [[3.4, 0.55], [2.75, 0.6], [0, 0.62], [-2.7, 0.6], [-2.95, 0.25], [-2.7, -0.1], [0, -0.1], [2.75, -0.1], [3.4, 0.2]];
    const pts = line.map(([y, off]) => at(BELT_Y + y, off));
    const nrm = line.map(([y, off]) => (off > 0.5 ? f.n.clone() : off < 0 ? f.n.clone().negate() : V3(0, Math.sign(y), 0)));
    g.add(ribbon(pts, nrm, f.u, NARROW, -0.05, 0.08, cloth));
    return { end: at(BELT_Y + 3.4, 0.35), next: at(BELT_Y + 9, 0.35) };
  };
  // Free end: doubled back through a slide, with a short tail hanging outside it.
  const finish = (s, len) => {
    const up = Math.min(0.45, 5.2 / len);
    g.add(web(s, 0, up, NARROW, 0.2, 0.34, cloth));
    g.add(place(ladderlock(hw, NARROW), s, up, 0.02));
    g.add(web(s, up * 0.25, up * 0.9, NARROW, 0.42, 0.55, cloth));
  };

  const spots = harnessSpots(pk);
  const backs = [];
  for (const side of [-1, 1]) {
    // Around the waist, u grows toward the wearer's right, which is -x.
    const sx = -side;
    const front = foot(side * spots.front);
    const back = foot(side * spots.back);
    const join = h ? V3(sx * 6.2, yJoin, -depth * 0.98) : V3(sx * 1.5, yJoin + 1.6, -depth * 0.98);
    const over = strap([
      front.end, front.next,
      V3(sx * 11.6 * k, 47, depth * 0.98), V3(sx * 10.8 * k, 58, depth * 0.88), V3(sx * 9.8 * k, 66.5, depth * 0.5),
      V3(sx * 9.2 * k, 69.6, -depth * 0.05), V3(sx * 8.4 * k, 66.8, -depth * 0.58),
      V3(lerp(sx * 8.4 * k, join.x, 0.55), 61.5, -depth * 0.88), join,
    ]);
    const len = over.pts.reduce((a, p, i) => (i ? a + p.distanceTo(over.pts[i - 1]) : 0), 0);
    // Wide webbing over the shoulder, sewn over the narrow strap below it.
    const seam = over.pts.findIndex((p) => p.y > 49.5) / over.n;
    g.add(web(over, 0, seam + 4 / len, NARROW, 0, 0.14, cloth));
    g.add(web(over, seam, 1, wide, 0.12, 0.27, broad));
    for (const d of [0.5, 3.6]) g.add(web(over, seam + d / len, seam + (d + 0.6) / len, wide * 0.94, 0.27, 0.31, tack));
    finish(over, len);

    const top = h ? V3(sx * 6.2, yJoin - 1, -depth * 0.98) : V3(sx * 1.1, yJoin - 1.7, -depth * 0.98);
    const down = strap([back.end, back.next, V3(lerp(back.next.x, top.x, 0.6), lerp(back.next.y, top.y, 0.6), -Math.max(depth, b) * 0.99), top]);
    const dl = down.pts.reduce((a, p, i) => (i ? a + p.distanceTo(down.pts[i - 1]) : 0), 0);
    g.add(web(down, 0, 1, NARROW, 0, 0.14, cloth));
    finish(down, dl);
    if (h) backs.push(join);
    else {
      // Both ends wrap the cord ring.
      for (const [s, t] of [[over, 1], [down, 1]]) g.add(place(box(s === over ? 3.6 : 2.4, 0.9, 0.7, s === over ? broad : cloth), s, t, 0.15));
    }

    if (h) {
      // Half of the sternum strap, on a loop at the end of the wide webbing.
      const at = Math.round((seam + 2.2 / len) * over.n);
      const p = over.pts[at].clone().addScaledVector(over.nrm[at], 0.4);
      const mid = V3(0, p.y - 0.6, p.z + 1.1);
      const half = strap([p.clone().add(V3(sx * 1.6, 0, -0.5)), p, V3(p.x * 0.5, p.y - 0.4, p.z + 0.85), mid.clone().setX(sx * 1.6)], 0, 0.5);
      g.add(web(half, 0, 1, 2, 0, 0.13, fabric(ck, 'web')));
      g.add(place(ladderlock(hw, 2), half, 0.42, 0));
      if (side > 0) {
        const clip = srBuckle(hw, fabric(ck, 'web'));
        clip.scale.setScalar(0.72);
        clip.rotation.z = Math.PI / 2;
        clip.position.copy(mid).add(V3(0, 0, -0.1));
        g.add(clip);
      }
    }
  }

  if (h) {
    // Crosspiece between the shoulder blades, with a loop strip for name tapes.
    const line = strap([V3(-8.2, yJoin, -depth * 0.93), V3(-4, yJoin, -depth * 1.0), V3(4, yJoin, -depth * 1.0), V3(8.2, yJoin, -depth * 0.93)], 0.26, 0.5);
    g.add(web(line, 0, 1, 5, 0, 0.15, broad));
    g.add(web(line, 0.2, 0.8, 4.4, 0.15, 0.28, fabric(ck, 'loop')));
  } else {
    // Doubled elastic cord ring where the straps cross.
    const ring = (r, z) => Array.from({ length: 12 }, (_, i) => V3(Math.cos((i / 12) * Math.PI * 2) * r, yJoin + Math.sin((i / 12) * Math.PI * 2) * r, -depth * 0.98 + z));
    g.add(cord(ring(1.75, -0.1), 0.2, fabric(ck, 'bungee'), true, 48), cord(ring(1.95, -0.42), 0.2, fabric(ck, 'bungee'), true, 48));
  }
  return bake(g);
}

// Distances around the waist, either side of the back, where the four straps attach.
function harnessSpots(pk) {
  const { belt } = pk;
  if (belt.pad === 'three') return { back: 8.5, front: padSpots(pk)[2] + 8.5 };
  return { back: 8.5, front: belt.length / 2 - Math.min(14, belt.length * 0.14) };
}
