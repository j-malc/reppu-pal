// Medical pouches: organizers with a clear front, the tourniquet pouch and the S-IFAK mounts. Units are cm, in the frame all
// pouches are drawn in: x across, y down from the top edge, z out from the back.
import * as THREE from 'three';
import { clear, fabric, plain, shaded } from './materials.js';
import { SoftBody, V3, box, cord, lerp, mesh, sewn, sheet, slab } from './shapes.js';
import { BACK, overTop, panel } from './webbing.js';
import { backStraps, stitches, zipPull } from './pouches.js';

const OUT = V3(0, 0, 1);

// ---------------------------------------------------------------- organizers

// What shows through the front: [from the left, from the top, width, height, how high, color], in parts of the space inside.
const PACKED = {
  25: [[0.0, 0.0, 0.33, 0.62, 0.8, '#d6d4cc'], [0.0, 0.64, 0.33, 0.36, 0.7, '#8b9095'], [0.35, 0.0, 0.36, 1, 0.68, '#34373a'], [0.73, 0.0, 0.27, 0.48, 0.78, '#c9cbc6'], [0.73, 0.5, 0.27, 0.5, 0.66, '#7d8566']],
  15: [[0.0, 0.0, 0.58, 0.52, 0.78, '#d6d4cc'], [0.6, 0.0, 0.4, 0.66, 0.68, '#34373a'], [0.0, 0.55, 0.58, 0.45, 0.7, '#8b9095'], [0.6, 0.69, 0.4, 0.31, 0.62, '#7d8566']],
};

export function medOrganizer(def, ck) {
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const r = 1.7;
  const cloth = fabric(ck, 'body');
  const black = fabric('black', 'web');
  const body = new SoftBody(w, h, d, { r, crown: [0.3, 0.3, 0.3], wrinkle: 0.24, seed: w, center: [0, -h / 2, d / 2] });
  // Hollow, with an open front.
  const front = d - 1.1;
  g.add(body.mesh(cloth, 0.7, front));
  const inside = body.geometry(0.9, front);
  const { position, normal } = inside.attributes;
  for (let k = 0; k < position.count; k++) {
    const n = V3(0, 0, 0).fromBufferAttribute(normal, k);
    const p = V3(0, 0, 0).fromBufferAttribute(position, k).addScaledVector(n, -0.3);
    position.setXYZ(k, p.x, p.y, p.z);
    normal.setXYZ(k, -n.x, -n.y, -n.z);
  }
  const { array } = inside.index;
  for (let k = 0; k < array.length; k += 3) [array[k + 1], array[k + 2]] = [array[k + 2], array[k + 1]];
  g.add(mesh(inside, shaded(cloth, 0.55)));

  // Around the front, `inset` cm inside its outline, starting from the middle of the right side.
  const ring = (t, inset, z = d) => {
    const c = Math.max(0.7, r + 0.5 - 0.4 * inset);
    const [a, b] = [w / 2 - inset - c, h / 2 - inset - c];
    const legs = [b, (Math.PI / 2) * c, 2 * a, (Math.PI / 2) * c, 2 * b, (Math.PI / 2) * c, 2 * a, (Math.PI / 2) * c, b];
    let s = (t - Math.floor(t)) * legs.reduce((x, y) => x + y);
    let k = 0;
    while (k < 8 && s > legs[k]) s -= legs[k++];
    const q = s / c;
    const [x, y] = [
      [a + c, s], [a + c * Math.cos(q), b + c * Math.sin(q)], [a - s, b + c], [-a - c * Math.sin(q), b + c * Math.cos(q)], [-a - c, b - s],
      [-a - c * Math.cos(q), -b - c * Math.sin(q)], [-a + s, -b - c], [a + c * Math.sin(q), -b - c * Math.cos(q)], [a + c, -b + s],
    ][k];
    return body.eval(V3(x, y - h / 2, z));
  };
  // A border of cloth, black tape on its seam, and the window.
  const border = [[-0.2, front], [0.02, d - 0.5], [0.35, d], [0.7, d], [1.15, d]];
  g.add(sheet((a, b) => { const k = Math.min(3, Math.floor(b * 4)); const [p, q] = [border[k], border[k + 1]].map(([inset, z]) => ring(a, inset, z)); p.p.lerp(q.p, b * 4 - k); return p; }, 96, 8, 0, cloth));
  g.add(sewn((t) => ring(t, 1.32), 0.62, -0.3, -0.04, black, 96));
  stitches(g, (t) => ring(t, 0.95), 2 * (w + h) - 9, 0.01, fabric('black', 'tack'));
  const middle = V3(0, -h / 2, d);
  g.add(sheet((a, b) => {
    const { p, n } = ring(a, lerp(1.1, 1.1, b));
    const e = body.eval(V3(lerp(p.x, middle.x, b), lerp(p.y, middle.y, b), d));
    // It never lies quite flat, which is what makes it glint.
    e.p.z += 0.12 * b * Math.sin(e.p.x * 0.9 + 1.6 * Math.sin(e.p.y * 0.5)) - 0.05;
    return { p: e.p, n: b === 0 ? n : e.n };
  }, 96, 14, 0, clear()));

  // The hook is sewn on behind in three rows.
  for (const y of [-2.4, 0, 2.4]) stitches(g, (t) => ({ p: V3(lerp(-1, 1, t) * (w / 2 - 1.2), y - h / 2, 0.75), n: OUT }), w - 2.4, 0, fabric('black', 'tack'));
  g.add(slab((x, y) => ({ p: V3(-x, y - h / 2, 0.2), n: BACK }), 0, 0, ...def.hook, 0, 0.2, fabric('black', 'loop')));

  const [iw, ih] = [w - 1.9, h - 1.9];
  for (const [k, [x, y, a, b, up, color]] of PACKED[w].entries()) {
    const [bw, bh, bd] = [iw * a - 0.15, ih * b - 0.15, (d - 1.2) * up];
    const at = V3(-iw / 2 + iw * (x + a / 2), -h / 2 + ih / 2 - ih * (y + b / 2), 0.5 + bd / 2);
    const item = new SoftBody(bw, bh, bd, { r: 0.9, crown: [0.3, 0.3, 0.5], wrinkle: 0.4, seed: 3 * k + w, center: at.toArray() });
    g.add(item.mesh(plain(color, 0.6), 0.8));
    // A plain label on some.
    if (k % 2 === 0) g.add(panel((u, v) => item.eval(V3(u, v, d)), at.x, at.y + bh * 0.12, bw * 0.55, bh * 0.3, 0.05, plain(k ? '#b9bcae' : '#f0efe9', 0.7)));
  }

  // The zip runs over the top and most of the way down both sides, nearer the back.
  const drop = h * 0.64;
  const line = overTop(body, w, r, 2.5, drop);
  g.add(sewn(line, 1.5, -0.05, 0.07, black, 120), sewn(line, 0.55, 0, 0.16, fabric('black', 'coil'), 150));
  for (const sx of [-1, 1]) stitches(g, (t) => body.eval(V3((sx * w) / 2, -drop - 0.3, lerp(1, d - 1.3, t))), d - 2.3, 0.02, fabric('black', 'tack'));
  // Both sliders are parked at the left, their red cords forward.
  const red = plain('#b3202a', 0.8);
  for (const [k, y] of [-drop + 0.9, -drop + 2.6].entries()) {
    const { p, n } = body.eval(V3(-w / 2, y, 2.6));
    zipPull(g, p.addScaledVector(n, 0.12), n, V3(0, -0.42 - 0.1 * k, 0.9).normalize(), 'black', undefined, 0.85, red);
  }
  // Webbing to hold it by on the right.
  const grip = Array.from({ length: 13 }, (_, k) => { const a = (k / 12) * Math.PI; return V3(w / 2 - 0.25 + 1.9 * Math.sin(a) ** 0.8, -h / 2 + h * 0.27 * Math.cos(a), 1.25); });
  g.add(sewn((t) => { const k = Math.min(11, Math.floor(t * 12)); const a = t * Math.PI; return { p: grip[k].clone().lerp(grip[k + 1], t * 12 - k), n: V3(Math.sin(a) + 0.05, Math.cos(a), 0).normalize() }; }, 2.1, 0, 0.16, black, 24));
  return g;
}

// ---------------------------------------------------------------- tourniquet pouch

// Smooth line through [y, z] points in the middle of the pouch, as a surface webbing lies on.
function course(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([y, z]) => V3(0, y, z)), false, 'centripetal');
  return (t) => { const q = curve.getTangentAt(t); return { p: curve.getPointAt(t), n: V3(0, q.z, -q.y).normalize() }; };
}

function tourniquet(def, ck) {
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const wide = fabric(ck, 'printwide');
  const web = fabric(ck, 'printweb');
  const elastic = fabric(ck, 'elastic');
  const thread = fabric(ck, 'tack');
  // A stiff back, and elastic around the middle.
  g.add(box(w - 0.1, 12.8, 0.34, elastic, 0, -7.8, 0.42));
  g.add(new SoftBody(w + 0.3, 7.9, d - 1.1, { r: 0.8, crown: [0.2, 0.1, 0.2], wrinkle: 0.06, seed: 2, center: [0, -7.75, d / 2 - 0.1] }).mesh(elastic, 0.6));
  // Two loops for pens on each side.
  for (const sx of [-1, 1]) for (const [x, z] of [[w / 2 + 0.28, 2.55], [w / 2 + 0.5, 1.2]]) {
    g.add(new SoftBody(1.35, 7.7, 1.35, { r: 0.6, crown: [0, 0.1, 0], wrinkle: 0.03, seed: 5, center: [sx * x, -7.75, z] }).mesh(elastic, 0.5));
  }
  // From the back under the bottom and up behind the flap.
  const under = course([[-10.5, 0.62], [-13, 0.6], [-14.6, 1.05], [-h + 0.02, 2], [-14.4, 3], [-12.6, d - 0.72], [-9, d - 0.75]]);
  g.add(sewn(under, w * 0.98, -0.18, 0, wide, 60));
  // The flap goes from the back over the top and down the front.
  const over = course([[-3.4, 0.62], [-1.7, 0.66], [-0.55, 1.15], [-0.14, 2], [-0.6, 3], [-2, d - 0.4], [-4.5, d - 0.22], [-8, d - 0.25], [-11.5, d - 0.32]]);
  g.add(sewn((t) => { const e = over(t); return { p: e.p, n: e.n.negate() }; }, w, -0.18, 0, wide, 80));
  const face = (x, y) => ({ p: V3(x, y, d - 0.03), n: OUT });
  for (const y of [-6.9, -11.15]) stitches(g, (t) => face(lerp(-2.1, 2.1, t), y), 4.2, -0.18, thread);
  // Its tab, with a fold to pull at.
  const N = 40;
  g.add(sewn((t) => {
    const y = lerp(-11.2, -14.6, t);
    return { p: V3(0, y, d - 0.62 + 0.5 * t + 0.62 * Math.exp(-(((y + 13) / 0.2) ** 2))), n: OUT };
  }, 2.4, 0, 0.16, web, N));
  backStraps(g, def, ck);
  return g;
}

// ---------------------------------------------------------------- S-IFAK

// A tube of cloth for the insert, gathered by elastic at both ends, with a strip of loop and a cross along the front. It is drawn
// lying on its side, 21 cm wide, in the frame of the pouch when that is the way it goes.
function tube(ck) {
  const [w, h, d] = [21, 10, 7];
  const g = new THREE.Group();
  const body = new SoftBody(w, h, d, { r: 1.8, crown: [0.75, 0.7, 0.85], wrinkle: 0.2, seed: w + h, center: [0, -h / 2, d / 2] });
  g.add(body.mesh(fabric(ck, 'body'), 0.7));
  const front = (x, y) => body.eval(V3(x, y, d));
  g.add(panel(front, 0, -h / 2, w - 4.6, 4.2, 0.2, fabric(ck, 'loop')));
  g.add(panel(front, 0, -h / 2, 4.6, 4.2, 0.32, plain('#17181a', 0.95)));
  const c = fabric(ck, 'body');
  g.add(panel(front, 0, -h / 2, 3.2, 1.1, 0.42, c), panel(front, 0, -h / 2, 1.1, 3.2, 0.43, c));
  // Dark elastic hems at the open ends, with a cord lock on each.
  const hem = plain('#2b2b29', 0.7);
  for (const sx of [-1, 1]) {
    const ring = (t) => {
      const a = t * Math.PI * 2;
      const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      return body.eval(V3(sx * (w / 2 - 1.7), -h / 2 + Math.sin(a) * k * (h / 2), d / 2 + Math.cos(a) * k * (d / 2)));
    };
    g.add(sewn(ring, 1.5, -0.1, 0.16, hem, 60));
    // The lock sits on the hem, its cord looping out of the end and back down over the edge.
    const { p } = body.eval(V3(sx * (w / 2 - 1.7), 0, d * 0.55));
    g.add(box(1.2, 0.75, 0.85, plain('#4b4a42', 0.5), p.x, p.y + 0.45, p.z));
    g.add(cord([p.clone().add(V3(sx * 0.4, 0.45, 0)), p.clone().add(V3(sx * 1.3, 0.6, 0.15)), p.clone().add(V3(sx * 2, 0.1, 0.4)), p.clone().add(V3(sx * 2.1, -0.9, 0.5))], 0.12, plain('#1b1b1a'), false, 18));
    g.add(cord([p.clone().add(V3(-sx * 0.4, 0.45, 0)), p.clone().add(V3(-sx * 1.1, 0.35, 0)), p.clone().add(V3(-sx * 1.5, 0.05, 0))], 0.12, plain('#1b1b1a'), false, 10));
  }
  return g;
}

export const MEDICAL = {
  tourniquet_pouch: tourniquet,
  sifak_horizontal(def, ck) {
    const g = tube(ck);
    backStraps(g, def, ck);
    return g;
  },
  // The same turned a quarter, about its own middle.
  sifak_vertical(def, ck) {
    const t = tube(ck);
    t.rotation.z = -Math.PI / 2;
    t.position.set(5, -10.5, 0);
    const g = new THREE.Group().add(t);
    backStraps(g, def, ck);
    return g;
  },
};
