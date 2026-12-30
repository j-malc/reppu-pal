// Shoulder straps and back harnesses of the Jääkäri and Kantamus packs. Units are cm.
import * as THREE from 'three';
import { PALS } from './gear.js';
import { fabric, plain, webbingFor } from './materials.js';
import { SoftBody, V3, box, cord, ladderlock, lerp, mesh, pad, ribbon, sewn, srBuckle } from './shapes.js';
import { LID_TOP_RISE, harnessShift } from './layout.js';
import { buildHipBelt } from './hipbelt.js';
import { BACK, UP } from './webbing.js';
import { packBody } from './bodies.js';

export function cubicAt(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return p0.clone().multiplyScalar(u * u * u)
    .addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t)
    .addScaledVector(p3, t * t * t);
}

// Unpadded webbing harness on the back: a wide stitched anchor band near the top, two webbing
// shoulder straps hanging a little slack to ladderlocks, which are sewn into the bottom corners by a
// short tab each, and a grab handle.
export function buildWebbingHarness(pk, colorKey) {
  const g = new THREE.Group();
  const { d } = pk.dims;
  const H = pk.harness;
  const web = fabric(colorKey, 'web');
  const hardware = fabric(colorKey, 'hardware', pk.hardware);
  const tack = fabric(colorKey, 'tack');
  const back = -d / 2;
  const away = V3(0, 0, -1);

  const body = packBody(pk);
  g.add(sewn((t) => {
    const e = body.eval(V3(lerp(-0.5, 0.5, t) * H.bandW, H.bandY, back));
    e.p.z = Math.max(e.p.z, back - 0.05);
    return e;
  }, H.bandH, 0, 0.25, web, 40));
  // Just outside the cloth at a spot on the back.
  const skin = (x, y, off) => { const { p } = body.eval(V3(x, y, back)); return V3(x, y, p.z - off); };
  const bandTop = H.bandY + H.bandH / 2 - 0.4;
  const bandBottom = H.bandY - H.bandH / 2;
  for (const sx of [-1, 1]) {
    // Each strap is sewn on at the top edge of the band, lies flat down over it, then leaves the
    // back below the band and hangs in a slack loop to its ladderlock.
    const x = sx * H.topX;
    const pts = [];
    const nrm = [];
    for (let k = 0; k <= 6; k++) {
      pts.push(skin(x, bandTop + ((bandBottom - bandTop) * k) / 6, 0.26));
      nrm.push(away.clone());
    }
    const p0 = pts.at(-1);
    const xl = sx * H.bottomX;
    const p3 = skin(xl, H.bottomY + 0.7, 0.5);
    // First control point straight below p0 keeps the strap tangent to the back as it leaves the band.
    const p1 = V3(x, bandBottom - 8, p0.z - H.slack * 0.35);
    const p2 = V3(sx * (H.bottomX - 1), p3.y + 11, p3.z - H.slack);
    const band = V3(1, 0, 0);
    for (let k = 1; k <= 40; k++) pts.push(cubicAt(p0, p1, p2, p3, k / 40));
    for (let k = 7; k < pts.length; k++) {
      const tangent = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[k - 1]);
      const n = band.clone().cross(tangent).normalize();
      nrm.push(n.dot(away) < 0 ? n.negate() : n);
    }
    g.add(ribbon(pts, nrm, band, H.strapW, 0, 0.25, web));
    // 25 mm webbing sewn down the upper part of the strap, for a sternum strap.
    const n25 = Math.round(pts.length * 0.6);
    g.add(ribbon(pts.slice(0, n25), nrm.slice(0, n25), band, PALS.webbing, 0.25, 0.45, web));
    // Box-stitch at the attachment point on the band's top edge.
    g.add(box(H.strapW * 0.8, 0.25, 0.1, tack, x, bandTop - 0.6, p0.z - 0.45), box(H.strapW * 0.8, 0.25, 0.1, tack, x, bandTop - 2, p0.z - 0.45));

    // Ladderlock lying on the back, on a tab that runs from the bottom seam up around its lower bar.
    const lock = ladderlock(hardware, H.strapW);
    lock.rotation.y = Math.PI;
    lock.position.copy(skin(xl, H.bottomY, 0.12));
    g.add(lock);
    const tab = [1.7, 2.4, 3.2, 4.1, H.bottomY - 1.1, H.bottomY - 0.85].map((y, k) => skin(xl, y, k === 5 ? 0.5 : 0.04 + 0.03 * k));
    g.add(ribbon(tab, tab.map(() => BACK), band, H.strapW - 0.1, 0, 0.2, web));
    g.add(ribbon(tab.slice(2, 5), tab.slice(2, 5).map(() => BACK), band, H.strapW - 0.1, 0.18, 0.36, web));
    g.add(box(H.strapW * 0.8, 0.22, 0.08, tack, xl, 2.5, tab[1].z - 0.24), box(H.strapW * 0.8, 0.22, 0.08, tack, xl, 3.5, tab[2].z - 0.4));
    // Spare webbing hanging out of it.
    const tail = Array.from({ length: 9 }, (_, k) => { const t = k / 8; const q = skin(xl + sx * 0.7 * t * t, H.bottomY + 0.3 - 6.3 * t, 0); q.z = Math.min(q.z, p3.z) - 0.35 - 0.9 * Math.sin(t * 2.4); return q; });
    g.add(ribbon(tail, facing(tail, band, BACK), band, H.strapW - 0.1, 0, 0.2, web));
  }

  if (H.handle) g.add(buildGrabHandle(pk, colorKey));
  return g;
}

// Grab handle: an arch across the top of the back. Its legs run down the back, flat face against
// the pack, into the reinforced band where they are box-stitched. Above the top edge the webbing
// twists a quarter turn so the arch's flat face points out and up, toward the hand.
function buildGrabHandle(pk, colorKey) {
  const g = new THREE.Group();
  const { h, d } = pk.dims;
  const H = pk.harness;
  const web = fabric(colorKey, 'web');
  const tack = fabric(colorKey, 'tack');
  // Legs are sewn in on top of the shoulder-strap ends (strap 0.25 + 25 mm overlay 0.2 thick).
  const half = H.topX;
  const rise = 6;
  const lean = 1.2;
  const zBand = packBody(pk).eval(V3(H.topX, H.bandY, -d / 2)).p.z - 0.26 - 0.47;
  // Up over the edge of the lid, which stands out a little.
  const zLeg = Math.min(zBand, -d / 2 - 0.7);
  const top = h + LID_TOP_RISE;
  const y0 = H.bandY;

  const pts = [];
  const nrm = [];
  const flat = V3(0, 0, -1);
  const leg = (x, from, to) => {
    for (let k = 0; k <= 8; k++) {
      const y = from + ((to - from) * k) / 8;
      pts.push(V3(x, y, lerp(zBand, zLeg, Math.min(1, Math.max(0, (y - y0) / 2)))));
      nrm.push(flat.clone());
    }
  };
  leg(-half, y0, top);
  for (let k = 1; k < 32; k++) {
    const phi = (k / 32) * Math.PI;
    const s = Math.sin(phi);
    pts.push(V3(-half * Math.cos(phi), top + rise * s, zLeg - lean * s));
    // Radial direction of the elliptical arch, blended in from the flat-to-the-pack normal.
    const radial = V3(-Math.cos(phi) / half, s / rise, 0).normalize();
    nrm.push(flat.clone().multiplyScalar(1 - s).addScaledVector(radial, s).normalize());
  }
  leg(half, top, y0);

  // Webbing width is perpendicular to both the travel direction and the face normal.
  const bands = pts.map((p, k) => {
    const tangent = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]);
    return nrm[k].clone().cross(tangent).normalize();
  });
  g.add(ribbon(pts, nrm, bands, PALS.webbing, 0, 0.3, web));
  for (const x of [-half, half])
    g.add(box(PALS.webbing * 0.85, 0.22, 0.1, tack, x, y0 + 0.6, zBand - 0.36), box(PALS.webbing * 0.85, 0.22, 0.1, tack, x, y0 + 2, zLeg - 0.33));
  return g;
}

// Unit direction across a strap, square to its travel and its face.
export function acrossOf(pts, nrm) {
  return pts.map((_, k) => {
    const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]);
    return nrm[k].clone().cross(t).normalize();
  });
}

// Normals for a path that should face roughly `away`, given the direction across it.
export function facing(pts, across, away) {
  return pts.map((_, k) => {
    const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]);
    const n = across.clone().cross(t).normalize();
    return n.dot(away) < 0 ? n.negate() : n;
  });
}

// Webbing across a padded shoulder strap, edge to edge and turning down with its rounded sides.
export function strapLoops(g, pts, nrm, across, spots, web) {
  for (const k of spots) {
    const a = across[k];
    const wide = 6.5 - 2.2 * (k / (pts.length - 1)) ** 2;
    g.add(sewn((t) => {
      const s = 2 * t - 1;
      const p = pts[k].clone().addScaledVector(a, (s * wide) / 2).addScaledVector(nrm[k], 0.6 - 0.62 * Math.abs(s) ** 7);
      return { p, n: nrm[k].clone().addScaledVector(a, 0.9 * s ** 7).normalize() };
    }, 1.9, -0.05, 0.17, web, 24));
  }
}

// Framed harness: foam back panel, curved padded shoulder straps with load lifters and sternum
// strap. The hip belt is in hipbelt.js.
export function buildPaddedHarness(pk, ck) {
  const g = new THREE.Group();
  // Drawn for a 30 x 60 cm pack, then scaled to this one.
  const w = 30;
  const { d } = pk.dims;
  const back = -d / 2;
  const cloth = fabric(ck, 'body');
  const web = fabric(ck, 'web');
  const strapWeb = webbingFor(pk, ck, 'shoulder');
  const tack = fabric(ck, 'tack');
  const hw = fabric(ck, 'hardware', pk.hardware);
  const foam = fabric(ck, 'pad');
  const bez = (a, b, c, e, n) => Array.from({ length: n + 1 }, (_, k) => cubicAt(a, b, c, e, k / n));

  g.add(new SoftBody(w - 6, 33, 2, { r: 0.8, crown: [0.2, 0.2, 0.5], center: [0, 31, back - 0.7], seed: 4 }).mesh(pk.collar ? fabric(ck, 'solid') : cloth, 1.2));

  for (const sx of [-1, 1]) {
    // Shoulder strap: over the top, out around the shoulder, and down to its ladderlock.
    const pts = bez(V3(sx * 5.2, 47, back - 1), V3(sx * 5.6, 60, back - 9), V3(sx * 9.4, 45, back - 16), V3(sx * 11.6, 25, back - 6.2), 34);
    const nrm = facing(pts, V3(1, 0, sx * 0.25).normalize(), V3(0, 0.35, -1));
    const across = acrossOf(pts, nrm);
    g.add(pad(pts, nrm, across, (t) => 6.6 - 2.2 * t * t, 1.1, cloth));
    // Dark mesh on the side that meets your shoulder; the pack side of the curve.
    g.add(pad(pts.map((p, k) => p.clone().addScaledVector(nrm[k], -0.28)), nrm, across, (t) => 6.3 - 2.2 * t * t, 0.9, foam));
    g.add(ribbon(pts, nrm, across, PALS.webbing, 0.5, 0.72, strapWeb));
    strapLoops(g, pts, nrm, across, [9, 14, 19, 24], strapWeb);
    // Lower webbing from the ladderlock down to the hip belt.
    const end = pts.at(-1);
    const lock = ladderlock(hw);
    lock.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across.at(-1).clone().negate(), nrm.at(-1).clone().cross(across.at(-1).clone().negate()), nrm.at(-1)));
    lock.position.copy(end);
    g.add(lock);
    const low = bez(end, V3(sx * 12.2, 20, back - 4.4), V3(sx * 12.2, 14, back - 1.8), V3(sx * 11.4, 8.5, back - 0.35), 14);
    const ln = facing(low, V3(1, 0, 0), BACK);
    g.add(ribbon(low, ln, V3(1, 0, 0), PALS.webbing, -0.1, 0.12, web));
    // Load lifter from the shoulder up to the pack's top edge.
    // Sewn to the back just under the lid, down to a slide on top of the shoulder strap.
    const from = pts[8].clone().addScaledVector(nrm[8], 0.95);
    const lift = bez(V3(sx * 7.4, 50.4, back - 0.25), V3(sx * 7.4, 54.6, back - 0.5), V3(sx * 7.2, 53.6, back - 2.8), from, 14);
    g.add(ribbon(lift, facing(lift, V3(1, 0, 0), V3(0, 1, -1)), V3(1, 0, 0), 2, 0, 0.18, web));
    g.add(box(2.6, 1.6, 0.3, tack, sx * 7.4, 50.4, back - 0.35));
    const slide = ladderlock(hw, 2);
    slide.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across[8], nrm[8].clone().cross(across[8]), nrm[8]));
    slide.position.copy(pts[8]).addScaledVector(nrm[8], 0.75);
    g.add(slide);
  }

  // Sternum strap, clipped shut between the shoulder straps.
  const sy = 39;
  const line = bez(V3(-8.8, sy, back - 11.6), V3(-4, sy - 0.4, back - 13.2), V3(4, sy - 0.4, back - 13.2), V3(8.8, sy, back - 11.6), 20);
  g.add(ribbon(line, facing(line, UP, BACK), UP, 2, -0.1, 0.12, web));
  const clip = srBuckle(hw, web);
  clip.scale.setScalar(0.8);
  clip.rotation.set(0, Math.PI, Math.PI / 2);
  clip.position.set(0, sy - 0.3, back - 12.4);
  g.add(clip);

  // Carry handle.
  const hp = bez(V3(-4.4, 49.4, back - 0.3), V3(-4.2, 59, back - 4), V3(4.2, 59, back - 4), V3(4.4, 49.4, back - 0.3), 26);
  const hn = hp.map((p) => V3(p.x * 0.12, 0.4, -1).normalize());
  g.add(ribbon(hp, hn, acrossOf(hp, hn), PALS.webbing, 0, 0.28, web));
  for (const x of [-4.4, 4.4]) g.add(box(2.6, 1.8, 0.3, tack, x, 49.7, back - 0.4));
  g.scale.set((pk.dims.w / 30 + 1) / 2, Math.min(1.1, pk.dims.h / 60), 1);
  const all = new THREE.Group();
  all.add(g, buildHipBelt(pk, ck));
  if (pk.harness.tubeFrame) {
    // External tube frame between bag and harness, with its two fabric back bands.
    all.position.z = harnessShift(pk);
    const out = new THREE.Group();
    const steel = plain('#1a1a1b', 0.45);
    const z = back - 1.1;
    for (const x of [-13, 13]) {
      out.add(cord([V3(x, 8, z), V3(x, 40, z), V3(x, 73, z)], 1.05, steel, false, 12));
      for (const y of [8, 73]) {
        const cap = mesh(new THREE.SphereGeometry(1.05, 14, 10), steel);
        cap.position.set(x, y, z);
        cap.scale.y = 0.45;
        out.add(cap);
      }
    }
    for (const y of [10, 63]) out.add(cord([V3(-13, y, z), V3(0, y, z), V3(13, y, z)], 0.7, steel, false, 12));
    for (const y of [14, 34, 56, 68]) for (const x of [-13, 13]) {
      const loop = new THREE.CylinderGeometry(1.25, 1.25, PALS.webbing, 22, 1);
      for (let i = 0; i < loop.attributes.uv.count; i++) loop.attributes.uv.setX(i, loop.attributes.uv.getX(i) * 3);
      const m = mesh(loop, web);
      m.position.set(x, y, z);
      out.add(m);
    }
    out.add(all);
    return out;
  }
  return all;
}
