// Packs that unzip around three sides: the Niukka and the Medic pack. Their cloth, what is sewn on outside, and what there is
// to see when the front is folded down. Units are cm, in pack coordinates.
import * as THREE from 'three';
import { PALS } from './gear.js';
import { coated, fabric, plain, shaded, webbingFor } from './materials.js';
import { SoftBody, V3, clamp, dRing, lerp, mesh, ribbon, sewn, slab, smooth, srBuckle } from './shapes.js';
import { faceFrame, facePoint, pouchRect } from './layout.js';
import { onFace, packBody } from './bodies.js';
import { stitches, zipPull } from './pouches.js';
import { cut, lay, piece, strap } from './duffel.js';
import { LOOP, UP } from './webbing.js';

const DOWN = V3(0, -1, 0);
const OUT = V3(0, 0, 1);

// One soft shape: the main bag, and in front of it a slimmer pocket whose top slopes back.
export function clamBody({ dims: { w, h, d }, clam: { foot, zip } }) {
  // One that stands on another sinks into it a little.
  const low = foot ? foot - 0.6 : 0;
  const tall = h - low;
  return new SoftBody(w, tall, d, {
    r: foot ? 2.7 : 3.4, crown: [0.5, 0.7, 0.8], wrinkle: 0.28, seed: 9, center: [0, low + tall / 2, 0],
    warp: (q) => {
      const up = Math.max(0, (q.y - tall / 2 + 9) / 9);
      const front = smooth((q.z - zip - 0.25) / 1.3);
      q.x *= 1 - 0.1 * up * up - 0.06 * front;
      if (q.y > 0) q.y -= 2.1 * front * (q.y / (tall / 2)) ** 3;
      if (q.z > 0) q.z -= 2.4 * Math.max(0, (q.y - tall / 2 + 15.5) / 15.5) ** 2 * (q.z / (d / 2));
    },
  });
}

// How round its upper corners are.
const R = 5;
// Around the bag from one lower corner over the top to the other, `z` from its middle toward the front.
function hoops(pk) {
  const { dims: { w, h }, clam: { foot } } = pk;
  const body = packBody(pk);
  const side = h - foot - R - 1;
  const arc = (Math.PI / 2) * R;
  const flat = w - 2 * R;
  const run = 2 * side + 2 * arc + flat;
  const hoop = (z) => (t) => {
    const s = (t - 0.5) * run;
    const a = Math.abs(s);
    const sg = Math.sign(s) || 1;
    let [x, y] = [a, h];
    if (a > flat / 2) {
      const q = Math.min((a - flat / 2) / R, Math.PI / 2);
      x = flat / 2 + R * Math.sin(q);
      y = h - R * (1 - Math.cos(q)) - Math.max(0, a - flat / 2 - arc);
    }
    // Pushed outward so the nearest surface is always the outside one.
    return body.eval(V3(sg * x * 1.02, y + 0.3, z));
  };
  return { hoop, run };
}

// Hangs a zip's pull down from where a point lands on the cloth.
function hang(pk, ck, g, [x, y, z], reach) {
  const { p, n } = packBody(pk).eval(V3(x, y, z));
  const f = n.clone().addScaledVector(UP, -n.y).normalize();
  zipPull(g, p.addScaledVector(f, 0.35), f, DOWN, ck, undefined, reach);
}

export function buildClam(pk, ck, g) {
  const { zip } = pk.clam;
  const { hoop } = hoops(pk);
  const tack = fabric(ck, 'tack');
  // The zip runs under a strip of cloth, which stays on the back part.
  g.add(sewn(hoop(zip - 1.45), 2.4, 0, 0.3, fabric(ck, 'body'), 170));
  g.add(sewn(hoop(zip - 2.5), 0.12, 0.2, 0.34, tack, 170));
  if (pk.open?.main) openFront(pk, ck, g);
  else {
    g.add(sewn(hoop(zip), 0.45, 0, 0.12, plain('#1b1b1a'), 170));
    g.add(sewn(hoop(zip - 0.65), 0.12, 0.2, 0.34, tack, 170));
    closedFront(pk, ck, g);
  }
  if (pk.style === 'niukka') niukka(pk, ck, g);
  else medic(pk, ck, g);
}

// Front pocket: the edge of its flap runs across the front right below the loop field. One row of stitches follows it,
// and another higher up goes on through the loop field.
function closedFront(pk, ck, g) {
  const { w } = pk.dims;
  const lf = pk.loopField;
  const tack = fabric(ck, 'tack');
  const edge = lf.y - lf.h / 2 - 0.25;
  const reach = w / 2 - 1.2;
  const across = (a, b, y) => (t) => onFace(pk, 'front', lerp(a, b, t), y);
  g.add(sewn(across(-reach, reach, edge + 0.2), 0.4, -0.05, 0.17, fabric(ck, 'body'), 50));
  for (const s of [-1, 1]) for (const y of [edge + 0.65, edge + 0.25 + lf.through]) stitches(g, across(s * (lf.w / 2 + 0.3), s * reach, y), reach - lf.w / 2 - 0.3, 0, tack);
  if (pk.style === 'niukka') {
    for (const [at, long] of [[[-w / 2 - 1, 37.5, 3.6], 1], [[-w / 2 - 1, 34.8, 3.6], 0.8], [[w / 2 + 1, 37, 3.6], 1], [[-w / 2 + 1.4, edge - 0.1, 9], 0.9]]) hang(pk, ck, g, at, long);
    return;
  }
  // Both pairs of pulls are in the middle: the pocket's below its flap, and the big zip's on top, falling forward.
  for (const [x, long] of [[-4.6, 1], [-3.2, 0.92]]) hang(pk, ck, g, [x, edge - 0.1, 9], long);
  const { hoop } = hoops(pk);
  for (const [t, side] of [[0.462, -0.75], [0.5, -0.3]]) {
    const { p, n } = hoop(pk.clam.zip + 0.35)(t);
    zipPull(g, p.addScaledVector(n, 0.15), n, V3(side, 0, 0.75).addScaledVector(n, -0.75 * n.z - side * n.x).normalize(), ck, undefined, 0.6);
  }
}

// ---------------------------------------------------------------- what is only on one of them

function niukka(pk, ck, g) {
  const { w } = pk.dims;
  const body = packBody(pk);
  const web = fabric(ck, 'web');
  const tack = fabric(ck, 'tack');
  for (const sx of [-1, 1]) {
    // Seam under the top panel, and the webbing loop hanging from it.
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), 37.6, lerp(-7, 0.4, t))), 0.3, 0, 0.1, tack, 20));
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), lerp(37.5, 31.8, t), -2.8)), PALS.webbing, (k) => 0.05 + 0.4 * Math.sin((k / 20) * Math.PI), (k) => 0.2 + 0.4 * Math.sin((k / 20) * Math.PI), web, 20));
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), 32.6 + 0.18 * t, -2.8)), 2.4, 0.1, 0.3, tack, 1));
  }
}

// How far from the middle the medic pack's upright straps and the ends of its handle are.
const SPREAD = 6.2;

function medic(pk, ck, g) {
  const { dims: { w, h, d }, clam: { foot } } = pk;
  const web = fabric(ck, 'web');
  const cloth = fabric(ck, 'pack');
  const tack = fabric(ck, 'tack');
  // The compartment underneath, a little shallower than the main one.
  const [deep, back] = [d - 1.6, -d / 2 + 0.3];
  const r = 1.9;
  const low = new SoftBody(w, foot - 0.3, deep, { r, crown: [0.4, 0.2, 0.5], wrinkle: 0.35, seed: 14, center: [0, (foot - 0.3) / 2, back + deep / 2] });
  g.add(low.mesh(cloth, 0.9));
  // Around its sides and front at height y, from one back corner to the other.
  const [fx, sz] = [w / 2 - r, deep - r - 1.2];
  const legs = [sz, (Math.PI / 2) * r, 2 * fx, (Math.PI / 2) * r, sz];
  const whole = legs.reduce((a, b) => a + b);
  const around = (t, y) => {
    let s = t * whole;
    let [x, z] = [-w / 2, back + 1.2];
    if (s < legs[0]) z += s;
    else if ((s -= legs[0]) < legs[1]) [x, z] = [-fx - r * Math.cos(s / r), back + 1.2 + sz + r * Math.sin(s / r)];
    else if ((s -= legs[1]) < legs[2]) [x, z] = [-fx + s, back + deep];
    else if ((s -= legs[2]) < legs[3]) [x, z] = [fx + r * Math.sin(s / r), back + 1.2 + sz + r * Math.cos(s / r)];
    else [x, z] = [w / 2, back + 1.2 + sz - (s - legs[3])];
    return low.eval(V3(x, y, z));
  };
  // Its zip is under a wide hem.
  const hem = foot - 3.7;
  const fold = (a, b) => { const e = around(a, lerp(hem, foot + 0.1, b)); return e.p.addScaledVector(e.n, 0.42 - 0.3 * b + 0.07 * Math.sin(a * 37) * (1 - b)); };
  g.add(cut(fold, 90, 6, cloth));
  g.add(sewn((t) => { const e = around(t, hem - 0.05); e.p.addScaledVector(e.n, 0.12); return e; }, 0.3, -0.1, 0.12, plain('#171716'), 90));
  stitches(g, (t) => ({ p: fold(t, 0.17), n: around(t, hem + 0.6).n }), whole, 0.02, tack);
  for (const [x, long] of [[-0.5, 1], [0.6, 0.85]]) {
    const { p, n } = low.eval(V3(x, hem + 0.2, back + deep));
    zipPull(g, p.addScaledVector(n, 0.5), n, DOWN, ck, undefined, long);
  }
  // Two straps go around it, buckled in front, and are held together underneath.
  for (const sx of [-1, 1]) {
    const x = sx * SPREAD;
    const front = (y) => low.eval(V3(x, y, back + deep));
    g.add(sewn((t) => { const e = front(lerp(foot + 0.4, foot - 2.6, t)); e.p.addScaledVector(e.n, 0.4 + 0.25 * t); return e; }, PALS.webbing, 0, 0.18, web, 10));
    const start = foot - 6;
    const total = start + deep + foot;
    g.add(sewn((t) => {
      const s = t * total;
      if (s < start) return front(start - s);
      if (s < start + deep) return low.eval(V3(x, 0, back + deep - (s - start)));
      return low.eval(V3(x, s - start - deep, back));
    }, PALS.webbing, 0.03, 0.2, web, 90));
    const tail = (t) => { const e = front(lerp(start - 0.2, start - 4.4, t)); e.p.addScaledVector(e.n, 0.22 + 0.3 * t); return e; };
    g.add(sewn(tail, PALS.webbing * 0.96, 0, 0.16, web, 10));
    const buckle = srBuckle(fabric(ck, 'hardware', pk.hardware), web);
    const { p } = front(foot - 4.3);
    buckle.position.set(x, foot - 4.3, p.z + 0.42);
    g.add(buckle);
  }
  g.add(sewn((t) => low.eval(V3(lerp(-7.8, 7.8, t), 0, back + deep * 0.55)), PALS.webbing, 0.12, 0.28, web, 24));

  handles(pk, ck, g);
}

// Two handles on top, one sewn on in front and one behind, that are held together by cloth wrapped around both. When the pack is
// open the one in front goes with the front.
function handles(pk, ck, g) {
  const { dims: { h, d } } = pk;
  const web = fabric(ck, 'web');
  const open = pk.open?.main;
  // Where the front one comes out of the strips beside the cross, and over the edge.
  const [start, edge] = [[h - 2.4, d / 2, 0.3], [h + 1, d / 2 - 2.6, 0.35]].map(([y, z, off]) => { const { p, n } = packBody(pk).eval(V3(SPREAD, y, z)); return p.addScaledVector(n, off); });
  const legs = {
    front: [[SPREAD, start.y, start.z, 0.1, 1], [SPREAD, edge.y, edge.z, 0.75, 0.65], [5.9, h + 1.7, d / 2 - 4.6, 0.75, 0.65], [4.9, h + 3.6, 0.95, 0.75, 0.65], [3.7, h + 4.3, 0.45, 0.3, 1], [0, h + 4.4, 0.4, 0.1, 1]],
    back: [[SPREAD, h - 2.2, -d / 2 - 0.35, 0.1, -1], [SPREAD, h - 0.3, -d / 2 + 0.2, 0.4, -0.9], [5.9, h + 1.7, -d / 2 + 3, 0.75, -0.65], [4.9, h + 3.6, -0.95, 0.75, -0.65], [3.7, h + 4.3, -0.45, 0.3, -1], [0, h + 4.4, -0.4, 0.1, -1]],
    // On its own, it falls back.
    loose: [[SPREAD, h - 2.2, -d / 2 - 0.35, 0.1, -1], [SPREAD, h - 0.2, -d / 2 + 0.1, 0.4, -0.9], [6, h + 2.2, -d / 2 + 0.6, 0.1, -1], [5.2, h + 4.6, -d / 2 - 0.3, -0.1, -1], [3.8, h + 5.4, -d / 2 - 0.7, -0.2, -1], [0, h + 5.5, -d / 2 - 0.8, -0.2, -1]],
  };
  for (const half of open ? ['loose'] : ['front', 'back']) {
    const list = legs[half].map(([x, y, z, ny, nz]) => ({ p: V3(x, y, z), n: V3(0, ny, nz).normalize() }));
    const mirrored = list.slice(0, -1).map(({ p, n }) => ({ p: V3(-p.x, p.y, p.z), n: n.clone() }));
    g.add(strap([...mirrored, ...list.reverse()], PALS.webbing, web, 0.2));
  }
  const at = open ? V3(0, h + 5.2, -d / 2 - 0.75) : V3(0, h + 4.2, 0);
  const wrap = new SoftBody(8.2, 3.7, open ? 1.1 : 1.9, { r: 0.55, crown: [0.1, 0.15, 0.25], wrinkle: 0.1, seed: 4, center: at.toArray() });
  g.add(wrap.mesh(fabric(ck, 'pack'), 0.5));
  for (const y of [-1.3, 1.3]) for (const z of [-3, 3]) stitches(g, (t) => wrap.eval(at.clone().add(V3(lerp(-3.8, 3.8, t), y, z))), 7.6, 0, fabric(ck, 'tack'));
}

// The handle low on each side of the medic pack. It lies flat behind a pouch, where it can't be seen.
export function sideHandles(pk, lo, g) {
  const [top, bottom] = pk.sideHandles ?? [];
  if (!top) return;
  const { w } = pk.dims;
  const web = fabric(lo.packColor, 'web');
  const z = -5.2;
  for (const [face, sx] of [['left', -1], ['right', 1]]) {
    const hidden = lo.pouches.some((p) => { if (p.face !== face) return false; const r = pouchRect(pk, p); const along = [-sx * r.u0, -sx * r.u1]; return r.y1 > bottom && r.y0 < top && Math.max(...along) > z - 1.3 && Math.min(...along) < z + 1.3; });
    if (hidden) continue;
    const on = (y, off) => { const { p } = packBody(pk).eval(V3(sx * (w / 2 + 1), y, z)); return p.add(V3(sx * off, 0, 0)); };
    const pts = Array.from({ length: 33 }, (_, k) => { const t = k / 32; return on(lerp(top, bottom, t), 0.16 + 3.7 * Math.sin(Math.PI * t) ** 0.75); });
    const nrm = pts.map((_, k) => { const t = pts[Math.min(32, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize(); return V3(-t.y * sx, t.x * sx, 0).multiplyScalar(sx).normalize(); });
    g.add(ribbon(pts, nrm.map((n) => (n.x * sx < 0 ? n.negate() : n)), V3(0, 0, 1), PALS.webbing, 0, 0.2, web));
  }
}

// The Medic pack's loop field: black with a cross, between two strips like the cross.
export function crossField(on, { w, h, y, colors }, ck) {
  const g = new THREE.Group();
  const [mid, strip] = [w - 2 * PALS.webbing, PALS.webbing];
  const color = fabric(ck, 'loop', colors);
  const black = fabric('black', 'loop');
  g.add(slab(on, 0, y, mid + 0.2, h, -0.9, LOOP, black));
  for (const s of [-1, 1]) g.add(slab(on, s * (w - strip) / 2, y, strip, h, -0.9, LOOP + 0.03, color));
  for (const [a, b] of [[9, strip], [strip, 8.5]]) g.add(slab(on, 0, y, a, b, 0, LOOP + 0.12, color));
  return g;
}

// ---------------------------------------------------------------- open

const like = (table) => (ck) => table[ck] ?? table[{ m05: 'green', multicam: 'brown' }[ck]];
// Coated cloth inside, the sleeve on the back wall, and the tape zips are sewn to.
const LINING = like({ black: '#1d1d1f', green: '#2d2a20', brown: '#3a3025' });
const SLEEVE = like({ black: '#25262a', green: '#45412d', brown: '#54452f' });
const TAPE = like({ black: '#232325', green: '#43392a', brown: '#54432f' });

// Cloth that faces about the way `toward` points at its middle.
function skin(at, nx, ny, material, toward) {
  const e = 0.02;
  const [p, a, b] = [at(0.5, 0.5), at(0.5 + e, 0.5), at(0.5, 0.5 + e)];
  const flip = a.sub(p).cross(b.sub(p)).dot(toward) < 0;
  return cut(flip ? (u, v) => at(1 - u, v) : at, nx, ny, material);
}

// Half as wide as the compartment is inside at a height, for what is stuck in there.
function roomAt({ dims: { w, h }, clam: { foot } }, y) {
  // Rounded corners above, and tighter ones below.
  const corner = (up, r) => (up > 0 ? r - Math.sqrt(Math.max(0, r * r - Math.min(up + 0.4, r) ** 2)) : 0);
  return w / 2 - 0.75 - 0.8 * corner(y - h + R, R) - corner(foot + 2.6 - y, 2.6) - 0.1 * (w / 2) * Math.max(0, (y - h + 9) / 9) ** 2;
}

function openFront(pk, ck, g) {
  const { dims: { w, h, d }, clam: { foot, zip, wall } } = pk;
  const body = packBody(pk);
  const { hoop } = hoops(pk);
  const lining = coated(LINING(ck), 0.34);
  const tape = plain(TAPE(ck), 0.9);
  const coil = fabric('black', 'coil');

  // The same cloth seen from inside, a little way in.
  const inner = body.geometry(0.95, zip);
  const { position, normal } = inner.attributes;
  for (let k = 0; k < position.count; k++) {
    const n = V3(0, 0, 0).fromBufferAttribute(normal, k);
    const p = V3(0, 0, 0).fromBufferAttribute(position, k).addScaledVector(n, -0.55);
    position.setXYZ(k, p.x, p.y, Math.min(p.z, zip));
    normal.setXYZ(k, -n.x, -n.y, -n.z);
  }
  const { array } = inner.index;
  for (let k = 0; k < array.length; k += 3) [array[k + 1], array[k + 2]] = [array[k + 2], array[k + 1]];
  g.add(mesh(inner, lining));
  // Its edge, with half of the zip.
  const rim = (t, inward) => { const { p, n } = hoop(zip)(t); return { p: p.addScaledVector(n.setZ(0).normalize(), -inward).setZ(p.z + 0.02), n: OUT.clone() }; };
  g.add(skin((a, b) => rim(a, lerp(-0.28, 1.5, b)).p, 130, 2, tape, OUT));
  g.add(sewn((t) => rim(t, 0.15), 0.55, -0.1, 0.16, coil, 170));

  // On the back wall: loop to stick things to, or a sleeve for a water bladder or a laptop.
  const zb = -d / 2 + 1.05;
  if (wall) {
    const field = piece(wall[0], wall[1], 4.4);
    g.add(skin((a, b) => { const [x, y] = field.fill(a, b); return V3(x, foot + 1 + y, zb + 0.24); }, 30, 36, fabric(ck, 'loop', pk.loopField.colors), OUT));
    for (const y of [12, 24]) stitches(g, (t) => ({ p: V3(lerp(-11.4, 11.4, t), foot + 1 + y, zb + 0.24), n: OUT.clone() }), 22.8, 0, fabric(ck, 'groove', pk.loopField.colors));
  } else sleeve(ck, g, zb);

  panel(pk, ck, g);
  // Cloth between the two at the hinge.
  const { at } = pk.front;
  const lip = (x) => { const e = body.eval(V3(x, foot - 1, zip - 1.2)); return e.p.addScaledVector(e.n, -0.6); };
  g.add(skin((a, b) => {
    const x = lerp(-1, 1, a) * (w / 2 - 0.7);
    const s = at(1.6);
    return lip(x).lerp(V3(x, s.y + 0.8, s.z), b).add(V3(0, 0.35 * Math.sin(Math.PI * b), 0));
  }, 24, 5, lining, UP));
}

// Gathered along its top by elastic, and slack below that.
function sleeve(ck, g, back) {
  const cloth = plain(SLEEVE(ck), 0.5);
  const [low, high] = [1.4, 37.6];
  const at = (x, y, off = 0) => {
    const up = smooth((y - low) / (high - low));
    const folds = 0.42 * Math.sin(x * 1.9 + 1.2 * Math.sin(x * 0.7)) * up ** 3 + 0.3 * Math.sin(x * 0.55 + 1.5 * Math.sin(y * 0.13)) * Math.sin((y - low) * 0.09);
    const edge = 1 - Math.abs(x / 11.6) ** 6;
    return V3(x, y - (y > high - 2 ? 0.25 * Math.sin(x * 2.6) : 0), back + 0.25 + (0.75 + folds + off) * edge);
  };
  g.add(skin((a, b) => at(lerp(-11.5, 11.5, a), lerp(low, high, b)), 90, 50, cloth, OUT));
  // The casing of the elastic, ruffled.
  g.add(skin((a, b) => { const x = lerp(-11.5, 11.5, a); return at(x, lerp(high - 1.9, high + 0.35, b), 0.3 * Math.sin(Math.PI * b) + 0.2 * Math.sin(x * 4.3 + Math.sin(x * 1.3)) * Math.sin(Math.PI * b)); }, 130, 6, cloth, OUT));
  // Above it, webbing with two loops to tie a bladder to.
  const web = fabric(ck, 'web');
  const strip = (from, to, y, lift, wide = 1.5) => g.add(sewn((t) => ({ p: V3(lerp(from, to, t), y, back + lift(t)), n: OUT.clone() }), wide, 0, 0.14, web, 20));
  strip(-10.6, 10.6, 40.6, () => 0.2);
  for (const x of [-3.6, 3.6]) strip(x - 1.3, x + 1.3, 40.6, (t) => 0.32 + 0.6 * Math.sin(Math.PI * t), 1.6);
}

// The front, lying open: a shallow tray with mesh pockets in it and the other half of the zip along its edge.
function panel(pk, ck, g) {
  const { dims: { w }, front: { at, long } } = pk;
  const T = pk.style === 'medic' ? 2.9 : 2.5;
  // `up` cm off the outside, square to it.
  const on = (x, s, up) => { const { y, z, a } = at(s); return V3(x, y + up * Math.cos(a), z + up * Math.sin(a)); };
  const face = (s) => { const { a } = at(s); return V3(0, Math.cos(a), Math.sin(a)); };
  const wide = w - 1.2;
  const tray = piece(wide, long, R);
  // Its sides are lower at the hinge.
  const tall = (s) => lerp(0.9, T, smooth(s / 6));
  const edge = (t, out, k, more = 0) => { const e = tray.edge(t, 0); return on(e.x + e.nx * out, Math.max(0, e.y + e.ny * out), k * tall(e.y) + more); };
  const cloth = fabric(ck, 'pack');
  const side = V3(0, 0.1, 1);
  // Outside: around its edge, rounding under, and flat below.
  const outer = [[-1.5, 0.02], [-0.5, 0.05], [0.1, 0.25], [0.3, 0.6], [0.1, 1]];
  g.add(skin((a, b) => edge(a, ...outer[Math.round(b * 4)]), 120, 4, cloth, side));
  g.add(skin((a, b) => { const [x, s] = tray.fill(a, b); return on(x * 0.95, s * 0.97, 0.03); }, 14, 26, cloth, DOWN));
  // Inside of the edge, tape over its seam, and the zip on top.
  const inner = [[0.1, 1], [-0.45, 0.95], [-0.8, 0.7], [-1.1, 0.3]];
  g.add(skin((a, b) => edge(a, ...inner[Math.round(b * 3)]), 120, 3, plain(TAPE(ck), 0.9), V3(0, 0.3, -1)));
  const top = (t) => { const e = tray.edge(t, 0); return { p: edge(t, 0.05, 1, 0.02), n: face(e.y) }; };
  const from = 1 / tray.run;
  g.add(sewn((t) => top(lerp(from, 1 - from, t)), 0.6, -0.12, 0.14, fabric('black', 'coil'), 170));
  g.add(sewn((t) => { const e = tray.edge(t, 0); return { p: edge(t, -1.35, 0.66), n: face(e.y).add(V3(-0.5 * e.nx, 0, -0.4 * e.ny)).normalize() }; }, 1.7, -0.05, 0.14, webbingFor(pk, ck, 'none'), 130));

  // Mesh, in two pockets one after the other. Each opens at a zip across its far end.
  const net = piece(wide - 2.6, long - 2.2, R - 1.3);
  const zips = [0.44, 0.9].map((k) => k * net.l);
  const swell = (x, s) => {
    const k = s < zips[0] ? s / zips[0] : clamp((s - zips[0]) / (zips[1] - zips[0]), 0, 1);
    return 0.75 * Math.max(0, Math.sin(Math.PI * k) * (1 - Math.abs((2 * x) / net.w) ** 3)) ** 0.7 + 0.12 * Math.sin(x * 0.6 + s * 0.35) * Math.sin(s * 0.5 - x * 0.2);
  };
  const mesh2 = (x, s, off = 0) => on(x, s + 1, 0.56 * tall(s + 1) + Math.max(0, swell(x, s)) + off);
  g.add(skin((a, b) => mesh2(...net.fill(a, b)), 34, 54, shaded(fabric('black', 'net'), 0.3), UP));
  const half = (s) => { const over = s - net.l + net.r; return net.w / 2 - (over > 0 ? net.r - Math.sqrt(Math.max(0, net.r ** 2 - over ** 2)) : 0); };
  for (const [k, s] of zips.entries()) {
    const across = (ds, lift) => (t) => ({ p: mesh2(lerp(-1, 1, t) * (half(s) + 0.4), s + ds, lift), n: face(s) });
    g.add(sewn(across(0, 0.12), 1.9, -0.1, 0.08, plain(TAPE(ck), 0.9), 40), sewn(across(0, 0.2), 0.5, -0.05, 0.12, fabric('black', 'coil'), 60));
    // Its pull lies toward the hinge.
    const x = half(s) - 2.2;
    const { a } = at(s + 1);
    zipPull(g, mesh2(x, s, 0.32), face(s), V3(0.25 * (k ? -1 : 1), Math.sin(a), -Math.cos(a)).normalize(), ck, undefined, 0.8);
  }
  if (pk.style === 'niukka') {
    // For keys, at the far pocket.
    const s = zips[1] - 0.6;
    const { a } = at(s);
    const back = V3(0, Math.sin(a), -Math.cos(a));
    const ring = dRing(plain('#1d1d1f', 0.5));
    ring.scale.setScalar(0.72);
    const x = -half(s) + 3;
    g.add(sewn((t) => ({ p: mesh2(x, s + 0.9 - 2.4 * t, 0.3), n: face(s) }), 1.9, 0, 0.16, fabric(ck, 'web'), 6));
    g.add(lay(ring, mesh2(x, s - 1.3, 0.42), back, face(s)));
  }
  // The big zip's pulls hang at both ends of it, by the hinge.
  for (const sx of [-1, 1]) {
    const e = at(0.6);
    zipPull(g, V3(sx * (wide / 2 + 0.55), e.y + 1, e.z), V3(sx * 0.8, 0.6, 0).normalize(), V3(sx * 0.35, -0.45, 0.8).normalize(), ck, undefined, 0.9);
  }
}

// The wall that things are stuck to inside, at face coordinates.
export function wallSurface(pk) {
  const fr = faceFrame(pk, 'main');
  return (u, y) => ({ p: facePoint(fr, u, y, 0), n: fr.n.clone() });
}
// Presses something in there clear of the sides and the rounded top. `s` is how it sits (mount.js).
export function within(pk, p, s) {
  const fr = faceFrame(pk, 'main');
  const r = pouchRect(pk, p);
  return {
    ...s,
    bend(q, n) {
      s.bend(q, n);
      const [u, y] = s.at(q.x, q.y);
      const b = clamp(y, pk.clam.foot + 0.95, pk.dims.h - 0.8);
      const room = roomAt(pk, b);
      const a = clamp(u, -room, room);
      if (p.turn) [q.x, q.y] = [b - (r.y0 + r.y1) / 2, r.u0 - a];
      else [q.x, q.y] = [a - r.cu, b - r.top];
    },
  };
}
