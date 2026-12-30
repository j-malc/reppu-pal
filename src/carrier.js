// The Varjelus plate carrier, worn by nobody: two plate bags, a skeleton cummerbund, shoulder straps
// and whatever placard hangs on the front. Its wearer faces +z. Units are cm.
import * as THREE from 'three';
import { CARRIER_ADDONS, PALS } from './gear.js';
import { UV_SPAN, fabric, plain } from './materials.js';
import { SoftBody, V3, bake, box, bridge, clamp, cord, gHook, lerp, pad, ribbon, sewn, sheet, slab, smooth } from './shapes.js';
import { LOOP, palsRow } from './webbing.js';
import { FLAP_DROP, FLAP_OFF, PLACARD_OFF, SHOULDER_Y } from './layout.js';
import { buildPouch, stitches } from './pouches.js';

// Webbing past the last channel: whole steps of palsRow's ripple, so its low points meet the bar-tacks.
const HEM = (2 * PALS.colPitch) / 9;
// Bare LDPE sheet.
const plastic = () => plain('#1b1c1d', 0.5);

// ---------------------------------------------------------------- surfaces

const bags = new Map();
// A plate bag seen from outside, with its face toward +z; the back one is turned around to face away.
function bag(pk) {
  if (bags.has(pk.key)) return bags.get(pk.key);
  const { w, h, d } = pk.bag;
  const { off, dip } = pk.body;
  const b = new SoftBody(w, h, d, {
    r: 1.15, crown: [0.15, 0.25, 0.35], wrinkle: 0.1, seed: 21, center: [0, h / 2, off - d / 2],
    // Curved like the plate inside, with the top corners cut back.
    warp: (q) => { q.x *= 1 - 0.13 * smooth((q.y - h / 2 + 4.5) / 4.5); q.z -= dip(q.x); },
  });
  if (bags.size > 8) bags.clear();
  bags.set(pk.key, b);
  return b;
}

// Curved like the front bag, `off` in front of it.
const inFront = (pk, off) => (x, y) => {
  const n = V3(x / pk.bag.bend, 0, 1).normalize();
  return { p: V3(x, y, pk.body.off + off - pk.body.dip(x)), n };
};

// What a pouch lies on, in the carrier's coordinates.
export function carrierSurface(pk, face) {
  if (face === 'placard') return inFront(pk, PLACARD_OFF);
  if (face === 'flap') { const on = inFront(pk, FLAP_OFF); return (u, y) => on(y, -u); }
  const b = bag(pk);
  const z = pk.body.off + 2;
  if (face !== 'back') return (u, y) => b.eval(V3(u, y, z));
  const turn = (v) => v.set(-v.x, v.y, -v.z);
  return (u, y) => {
    const e = b.eval(V3(u, y - pk.bag.lift, z));
    turn(e.p).y += pk.bag.lift;
    turn(e.n);
    return e;
  };
}

// ---------------------------------------------------------------- parts

// A row of webbing faced with loop, sewn flat between its channels.
function loopRow(g, on, columns, y, ck, tacked = true) {
  const w = columns * PALS.colPitch;
  const count = columns * 9;
  const lift = (k) => 0.14 + (tacked ? 0.13 * Math.abs(Math.sin((Math.PI * k) / 9)) ** 0.5 : 0.06);
  g.add(sewn((t) => on(lerp(-w / 2 - 0.35, w / 2 + 0.35, t), y), 2.44, 0, lift, fabric(ck, 'printloop'), count));
  if (tacked) for (let c = 0; c <= columns; c++) {
    const u = (c - columns / 2) * PALS.colPitch;
    g.add(sewn((t) => on(u - 0.07 + 0.14 * t, y), 2.3, 0.05, 0.175, fabric(ck, 'tack'), 1));
  }
}

// Short piece of webbing standing out as a loop, for a hook to go through.
function keeper(g, on, u, y, material, w = 2.5, h = 0.9) {
  g.add(sewn((t) => on(u + lerp(-w / 2, w / 2, t), y), h, 0.05, (k) => 0.16 + 0.24 * Math.sin((Math.PI * k) / 10) ** 0.6, material, 10));
}

// A big field of loop, sewn round the edge and corner to corner.
function field(g, on, x, y, w, h, ck, z = LOOP) {
  g.add(slab(on, x, y, w, h, -0.2, z, fabric(ck, 'printloop')));
  const thread = fabric(ck, 'tack');
  const line = (x0, y0, x1, y1) => stitches(g, (t) => on(lerp(x0, x1, t), lerp(y0, y1, t)), Math.hypot(x1 - x0, y1 - y0), z - 0.03, thread);
  const [a, b] = [w / 2 - 0.6, h / 2 - 0.6];
  line(x - a, y + b, x + a, y + b); line(x - a, y - b, x + a, y - b);
  line(x - a, y - b, x - a, y + b); line(x + a, y - b, x + a, y + b);
  return line;
}

function frontBag(g, pk, ck) {
  const on = carrierSurface(pk, 'front');
  const web = fabric(ck, 'web');
  g.add(bag(pk).mesh(fabric(ck, 'body'), 0.9));
  lining(g, pk);
  const [, low] = pk.chest.tops;
  const mid = (r) => low + PALS.webbing * (2 - r) - PALS.webbing / 2;
  // Rows sit edge to edge; the top one is short, clear of the shoulder straps.
  for (let r = -1; r < 3; r++) loopRow(g, on, r < 0 ? 4 : 6, mid(r), ck);
  for (const u of [-9.6, 9.6]) for (const y of [mid(-1) - 0.1, mid(2) - PALS.webbing / 2 - 0.45]) keeper(g, on, u, y, web);
  // Upper half of the loop field is a flap over the lower one.
  const seam = 9.6;
  const top = low - PALS.webbing - 0.75;
  const w = 24.6;
  field(g, on, 0, (seam + 0.9) / 2, w, seam - 0.9, ck, 0.16);
  const cross = field(g, on, 0, (seam + top) / 2, w, top - seam, ck);
  for (const s of [-1, 1]) cross(s * (w / 2 - 0.8), top - 0.8, s * 2.2, seam + 0.7);
  // Elastic loops for the wings of a chest rig, one each side.
  for (const s of [-1, 1]) {
    const e = on(s * (pk.bag.w / 2 - 1.3), 15.6);
    const x = s * (pk.bag.w / 2 + 0.7);
    const m = fabric(ck, 'elastic');
    g.add(box(2.6, 5, 0.16, m, x, 15.6, e.p.z - 1.1), box(2.6, 5, 0.16, m, x, 15.6, e.p.z - 1.45), box(0.3, 5, 0.5, m, x + s * 1.25, 15.6, e.p.z - 1.28));
  }
}

// Sheet over fn(x, y), filling out from its edges to `z` off it. x runs from -hw(y) to hw(y).
function padded(g, on, hw, y0, y1, z, material, soft = 0.8) {
  const wide = hw((y0 + y1) / 2) * 2;
  g.add(sheet((a, b) => {
    const y = lerp(y0, y1, b);
    const x = lerp(-hw(y), hw(y), a);
    const e = on(x, y);
    e.p.addScaledVector(e.n, z * Math.sqrt(clamp(Math.min(hw(y) - Math.abs(x), y - y0, y1 - y) / soft, 0, 1)));
    return e;
  }, 40, 36, 0.01, material, wide / UV_SPAN, (y1 - y0) / UV_SPAN));
}

// Body side: black cloth with two panels of loop, and hook-and-loop ties for cables over them.
function lining(g, pk) {
  const { w, h } = pk.bag;
  // x runs right to left here, to be seen from inside.
  const on = (x, y) => bag(pk).eval(V3(-x, y, pk.body.off - pk.bag.d - 3));
  g.add(sheet((a, b) => on(lerp(-w / 2 + 0.9, w / 2 - 0.9, a), lerp(1, h - 0.8, b)), 16, 16, 0.12, plain('#1c1c1d', 0.95)));
  const tie = plain('#0f0f11', 0.8);
  for (const s of [-1, 1]) {
    g.add(slab(on, s * 7.9, 15, 8.6, 27, 0, 0.24, plain('#121213', 1)));
    for (const y of [10.8, 19.6]) g.add(sewn((t) => on(s * 7.9 + lerp(-4.7, 4.7, t), y), 2.4, 0.2, 0.34, tie, 12));
    g.add(sewn((t) => on(s * 5.4, lerp(21.5, h - 0.6, t)), 2.4, 0.2, 0.34, tie, 12));
  }
  // Blank care label.
  g.add(slab(on, 0, 20.6, 4.2, 6.8, 0, 0.15, plain('#6a5a2c', 0.6)));
  if (!pk.addons.includes('pads')) return;

  // Comfort pad: spacer mesh in the shape of the plate, quilted in three, its edge bound.
  const { w: pw, h: ph, d } = CARRIER_ADDONS.pads;
  const [y0, y1] = [0.5, 0.5 + ph];
  const hw = (y) => pw / 2 - 5.8 * clamp((y - y1 + 6) / 6, 0, 1) - 1.2 * Math.max(0, 1 - (y - y0) / 1.2) ** 2;
  const seam = (x) => 1 - 0.75 * Math.exp(-(((Math.abs(x) - 6.6) / 0.35) ** 2));
  const over = (x, y) => { const e = on(x, y); e.p.addScaledVector(e.n, 0.36 + d * (seam(x) - 1)); return e; };
  padded(g, over, hw, y0, y1, d, fabric('black', 'mesh'));
  const edge = [];
  for (let k = 0; k <= 30; k++) { const y = lerp(y0, y1, k / 30); edge.push([hw(y), y]); }
  for (let k = 1; k < 8; k++) edge.push([lerp(hw(y1), -hw(y1), k / 8), y1]);
  for (let k = 30; k >= 0; k--) { const y = lerp(y0, y1, k / 30); edge.push([-hw(y), y]); }
  for (let k = 1; k < 12; k++) edge.push([lerp(-hw(y0), hw(y0), k / 12), y0]);
  g.add(cord(edge.map(([x, y]) => { const e = on(x, y); return e.p.addScaledVector(e.n, 0.4); }), 0.3, plain('#18181a', 0.9), true, 200));
}

function backBag(pk, ck) {
  const g = new THREE.Group();
  const b = bag(pk);
  const { h, lift } = pk.bag;
  const on = (u, y) => b.eval(V3(u, y, pk.body.off + 2));
  g.add(b.mesh(fabric(ck, 'body'), 0.9));
  lining(g, pk);
  const grid = pk.backPanel;
  const top = grid.topY - lift;
  for (let k = 0; k < 4; k++) loopRow(g, on, grid.columns, top + PALS.webbing * (0.5 - k), ck, k % 2 === 1);
  const web = fabric(ck, 'printweb');
  const w = grid.columns * PALS.colPitch;
  for (let r = 2; r < grid.rows; r++) {
    const y = top - r * PALS.rowPitch - PALS.webbing / 2;
    palsRow(g, (u) => on(u - w / 2, y), grid.columns, web, fabric(ck, 'tack'), HEM);
  }
  // Drag handle: its grip stands up out of the top edge.
  const grip = [[0, 0], [0.1, 1.6], [0.5, 3.1], [1.1, 3.9], [1.8, 3.6], [1.7, 2.6], [1.1, 1.2], [0.9, 0]].map(([z, y]) => V3(0, h - 0.7 + y, pk.body.off - 2.6 + z));
  const curve = new THREE.CatmullRomCurve3(grip);
  g.add(sewn((t) => { const d = curve.getTangentAt(t); return { p: curve.getPointAt(t), n: V3(0, d.z, -d.y).normalize() }; }, 3.8, -0.08, 0.08, plain('#2b2a27', 0.9), 30));
  g.rotation.y = Math.PI;
  g.position.y = lift;
  return g;
}

// ---------------------------------------------------------------- shoulders

function shoulders(g, pk, ck) {
  const { bag: { h, lift }, body: { off, dip } } = pk;
  const inner = off - pk.bag.d / 2;
  const cloth = fabric(ck, 'body');
  const elastic = fabric(ck, 'elastic');
  for (const s of [-1, 1]) {
    const x0 = 9.1;
    const z0 = inner - dip(x0);
    const curve = new THREE.CatmullRomCurve3([
      V3(s * x0, h - 2.2, z0 - 0.1), V3(s * (x0 + 0.5), h + 1.6, z0 - 0.7), V3(s * (x0 + 1.5), h + 5.6, z0 - 3.4), V3(s * (x0 + 2.1), SHOULDER_Y - 0.4, z0 * 0.42),
      V3(s * (x0 + 2.2), SHOULDER_Y, -1), V3(s * (x0 + 1.7), SHOULDER_Y - 0.9, -z0 * 0.6), V3(s * (x0 + 0.8), h + lift + 1.5, -z0 + 1.1), V3(s * x0, h + lift - 2, -z0 + 0.1),
    ], false, 'centripetal');
    const N = 80;
    const pts = [];
    const nrm = [];
    const across = [];
    for (let k = 0; k <= N; k++) {
      const p = curve.getPointAt(k / N);
      const t = curve.getTangentAt(k / N);
      const a = V3(1, -0.16 * s * clamp((p.y - h) / 6, 0, 1), 0);
      a.addScaledVector(t, -a.dot(t)).normalize();
      pts.push(p);
      across.push(a);
      // Away from the body: out at the ends, up at the top.
      const n = a.clone().cross(t).normalize();
      nrm.push(n.y < 0 ? n.negate() : n);
    }
    const run = (a, b, lift) => { const [i, j] = [Math.round(a * N), Math.round(b * N)]; return [pts.slice(i, j + 1).map((p, k) => p.clone().addScaledVector(nrm[i + k], lift)), nrm.slice(i, j + 1), across.slice(i, j + 1)]; };
    const strip = (a, b, width, lo, hi, m) => { const [p, n, c] = run(a, b, 0); return ribbon(p, n, c, width, lo, hi, m); };
    // The strap: cloth to begin with, webbing from there, loop over the top.
    g.add(strip(0, 1, 5.4, -0.12, 0.12, cloth));
    g.add(strip(0.07, 0.93, 4, 0.1, 0.24, fabric(ck, 'printweb')));
    // The pad under it, black mesh toward the shoulder.
    const len = curve.getLength();
    const half = Math.min(0.36, 11 / len);
    const [a, b] = [0.5 - half, 0.5 + half];
    const round = (w) => (t) => { const e = Math.max(0, Math.abs(2 * t - 1) - 0.72) / 0.28; return w * Math.sqrt(Math.max(0.05, 1 - e * e * 0.92)); };
    g.add(pad(...run(a, b, -0.75), round(8), 1.4, cloth));
    g.add(pad(...run(a + 0.01, b - 0.01, -1.12), round(7.5), 0.9, plain('#1a1a1b', 1)));
    g.add(strip(a + 0.03, b - 0.03, 5.2, 0.1, 0.42, fabric(ck, 'printloop')));
    for (const t of [a + 0.05, b - 0.05 - 3.4 / len]) g.add(pad(...run(t, t + 3.4 / len, -0.4), () => 8.15, 1.9, elastic));
  }
}

// ---------------------------------------------------------------- cummerbund

function cummerbund(g, pk, ck) {
  const { line, cummerbund: c } = pk;
  const black = plastic();
  const web = fabric(ck, 'printweb');
  const tack = fabric(ck, 'tack');
  const columns = pk.faces.hip_right.columns;
  const y = (r) => c.topY - r * PALS.rowPitch - PALS.webbing / 2;
  const end = c.s0 + columns * PALS.colPitch;
  for (const s of [-1, 1]) {
    const at = (d, yy, h = 0) => line.at(s * d, yy, h);
    for (let r = 0; r < 3; r++) {
      const n = r < 2 ? columns : c.third;
      const to = c.s0 + n * PALS.colPitch;
      // Plastic behind the webbing, and the webbing on it.
      g.add(sewn((t) => at(lerp(c.s0 - 1, to + 0.5, t), y(r)), 2.9, -0.1, 0.06, black, n * 6 + 6));
      const count = n * 9;
      const lift = (k) => 0.18 + 0.27 * Math.abs(Math.sin((Math.PI * k) / 9)) ** 0.6;
      g.add(sewn((t) => at(lerp(c.s0, to, t), y(r)), PALS.webbing, (k) => lift(k) - 0.11, lift, web, count));
      for (let k = 0; k <= n; k++) g.add(sewn((t) => at(c.s0 + k * PALS.colPitch - 0.09 + 0.18 * t, y(r)), 2.4, 0.05, 0.24, tack, 1));
    }
    // Inside, loop along the first stretch for the side armour bags.
    const back = (d, yy, h) => { const e = at(d, yy, h); e.n.negate(); return e; };
    const stop = Math.min(end, c.s0 + 24);
    for (const r of [0, 1]) g.add(sewn((t) => back(lerp(c.s0, stop, t), y(r), -0.1), 2.4, 0, 0.1, plain('#51482d', 1), 40));
    if (pk.addons.includes('sides')) sideBag(g, pk, s, ck);
    // Ribs between the rows, with windows in between.
    for (let k = 0; k <= columns; k++) {
      const d = c.s0 + k * PALS.colPitch;
      const rows = k <= c.third ? 2 : 1;
      for (let r = 0; r < rows; r++) g.add(sewn((t) => at(d - 0.45 + 0.9 * t, (y(r) + y(r + 1)) / 2), 2.8, -0.1, 0.06, black, 2));
    }
    // The short row's plastic runs up to the next one at a slant.
    const to = c.s0 + c.third * PALS.colPitch;
    g.add(sewn((t) => at(lerp(to + 0.3, to + 3.4, t), lerp(y(2) - 0.6, y(1) - 1.3, t)), 0.9, -0.1, 0.06, black, 10));

    // Front end: a panel of loop on a slotted plastic edge.
    const h = 13;
    const mid = c.topY - h / 2 + 0.1;
    const on = (u, yy) => { const e = at(u, yy, 0.02); return e; };
    const [p0, p1] = [2.1, c.s0 - 0.1];
    const flip = (u, yy) => on(s > 0 ? u : p0 + p1 - u, yy);
    const face = field(g, flip, (p0 + p1) / 2, mid, p1 - p0, h, ck, 0.26);
    const [ax, ay] = [(p1 - p0) / 2 - 0.7, h / 2 - 0.7];
    for (const k of [-1, 1]) face((p0 + p1) / 2 - ax, mid - k * ay, (p0 + p1) / 2 + ax, mid + k * ay);
    g.add(sewn((t) => at(lerp(0.75, 2.4, t), mid), h + 0.3, -0.1, 0.1, black, 4));
    for (const dy of [-3.4, 3.4]) g.add(sewn((t) => at(lerp(1.15, 1.7, t), mid + dy), 3, 0.09, 0.115, plain('#4a4a42', 1), 2));
    for (const dy of [-5.8, 0, 5.8]) g.add(sewn((t) => at(lerp(1.25, 1.6, t), mid + dy), 0.4, 0.09, 0.115, plain('#4a4a42', 1), 2));

    // Laced to the back bag with shock cord, tied off through a cord lock.
    const edge = V3(s * (pk.bag.w / 2 - 0.3), 0, -(pk.body.off - pk.body.dip(pk.bag.w / 2) - 1.4));
    const holes = [y(0) + 0.9, y(0) - 0.9, y(1) + 0.9, y(1) - 0.9];
    const lace = [];
    holes.forEach((yy, k) => {
      const outer = at(end + 0.2, yy, 0.22).p;
      const inner = edge.clone().setY(yy - 0.5);
      if (k % 2) lace.push(inner, outer); else lace.push(outer, inner);
    });
    const rubber = plain('#19191a', 0.8);
    for (let k = 1; k < lace.length; k++) g.add(cord([lace[k - 1], lace[k].clone().lerp(lace[k - 1], 0.5).add(V3(s * 0.25, 0, 0)), lace[k]], 0.16, rubber, false, 8));
    const low = lace.at(-1).clone().lerp(edge.clone().setY(holes[3]), 0.5).add(V3(s * 0.5, -0.8, -0.3));
    const lock = box(1.3, 1.9, 0.9, plastic(), low.x, low.y, low.z);
    lock.rotation.y = -s * 0.7;
    g.add(lock);
    for (const dx of [-0.25, 0.25]) g.add(cord([low.clone().add(V3(dx, 0, 0)), low.clone().add(V3(dx * 1.6 + s * 0.3, -2.6, -0.2)), low.clone().add(V3(dx * 0.6 + s * 0.2, -5.2, 0.1))], 0.15, rubber, false, 14));
  }
}

// Soft armor in a cloth sleeve, stuck to the inside of the cummerbund from its front end back.
function sideBag(g, pk, side, ck) {
  const { w, h, d } = CARRIER_ADDONS.sides;
  const { line, cummerbund: c } = pk;
  const s0 = c.s0 + 0.4;
  // On a small waist the end goes in behind the back bag.
  const s1 = Math.min(s0 + w, line.length - 0.3);
  const y1 = c.topY + 1.4;
  const mid = -0.25 - d / 2;
  const skin = (a, b, out) => {
    const s = lerp(s0, s1, side > 0 ? a : 1 - a);
    const y = lerp(y1 - h, y1, b);
    const puff = Math.sqrt(clamp(Math.min(s - s0, s1 - s, y - y1 + h, y1 - y) / 0.8, 0, 1));
    return line.at(side * s, y, mid + out * (d / 2) * puff);
  };
  const inner = plain('#19191b', 0.95);
  g.add(sheet((a, b) => skin(a, b, 1), 48, 14, 0.01, fabric(ck, 'body'), w / UV_SPAN, h / UV_SPAN));
  const inside = (a, b) => { const e = skin(1 - a, b, -1); e.n.negate(); return e; };
  g.add(sheet(inside, 48, 14, 0.01, inner));
  // The slots the panel goes in by, at both ends.
  for (const a of [0.085, 0.915]) g.add(sewn((t) => inside(a, lerp(0.02, 0.98, t)), 0.5, 0, 0.07, plain('#232326', 0.95), 14));
}

// ---------------------------------------------------------------- groin flap

function groinFlap(g, pk, ck) {
  const on = inFront(pk, FLAP_OFF);
  const { w, d } = CARRIER_ADDONS.flap;
  const cloth = fabric(ck, 'body');
  const hw = (y) => w / 2 - 3.3 * clamp((-y - FLAP_DROP + 6) / 6, 0, 1) - 0.9 * Math.max(0, 1 - (y + FLAP_DROP) / 1) ** 2;
  const [y0, y1] = [-FLAP_DROP, 2];
  // Two sides meeting in a seam.
  const seat = (x, y) => { const e = on(x, y); e.p.addScaledVector(e.n, -d / 2); return e; };
  padded(g, seat, hw, y0, y1, d / 2, cloth);
  const behind = (x, y) => { const e = seat(-x, y); e.n.negate(); return e; };
  padded(g, behind, hw, y0, y1, d / 2, cloth);
  // Strips running down it, sewn across at every channel.
  const grid = pk.flapGrid;
  for (let r = 0; r < grid.rows; r++) {
    const x = grid.topY - r * PALS.rowPitch - PALS.webbing / 2;
    palsRow(g, (u) => on(x, -grid.u0 - u), grid.columns, fabric(ck, 'printweb'), fabric(ck, 'tack'), HEM);
  }
  // Their ends go into the seam above the plain lower part.
  const low = -grid.u0 - grid.columns * PALS.colPitch - 0.5;
  g.add(sewn((t) => on(lerp(-w / 2 + 0.75, w / 2 - 0.75, t), low - 0.35), 1.1, 0, 0.3, cloth, 30));
  stitches(g, (t) => on(lerp(-w / 2 + 0.9, w / 2 - 0.9, t), low - 0.55), w - 1.8, 0.29, fabric(ck, 'tack'));
}

// ---------------------------------------------------------------- placards

function placard(g, pk, ck) {
  const mags = pk.placard === 'mags';
  const on = inFront(pk, PLACARD_OFF);
  const web = fabric(ck, 'web');
  const print = fabric(ck, 'printweb');
  const [w, h] = [25, 20];
  const y0 = 0.4;
  g.add(slab(on, 0, y0 + h / 2, w, h, -0.4, 0, fabric(ck, 'body')));
  if (mags) {
    // Three double pouches with lids, side by side.
    const type = 'mag_2_ak';
    const one = buildPouch(type, ck, true);
    const size = new THREE.Box3().setFromObject(one);
    for (const k of [-1, 0, 1]) {
      const m = one.clone();
      // Each is cut from its own bit of the roll.
      m.children.forEach((part) => {
        if (!part.material.userData.cloth) return;
        part.geometry = part.geometry.clone();
        const { uv } = part.geometry.attributes;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.31 * k, uv.getY(i) + 0.17 * k);
      });
      const e = on(k * 8.35, 24.6);
      m.scale.set(8.3 / (size.max.x - size.min.x), 23.8 / (size.max.y - size.min.y), 5.4 / size.max.z);
      m.rotation.y = Math.atan2(e.n.x, e.n.z);
      m.position.copy(e.p).addScaledVector(e.n, 0.05);
      g.add(m);
    }
  } else {
    const grid = pk.placardGrid;
    const gw = grid.columns * PALS.colPitch;
    for (let r = 0; r < grid.rows; r++) {
      const y = grid.topY - r * PALS.rowPitch - PALS.webbing / 2;
      palsRow(g, (u) => on(u - gw / 2, y), grid.columns, print, fabric(ck, 'tack'), HEM);
    }
    const thread = fabric(ck, 'tack');
    for (const y of [y0 + 0.35, y0 + h - 0.35]) stitches(g, (t) => on(lerp(-w / 2 + 0.4, w / 2 - 0.4, t), y), w - 0.8, 0, thread);
  }
  for (const s of [-1, 1]) {
    // Loops along the sides, for split-bar buckles.
    for (const y of [6.2, 14.6]) {
      const e = on(s * w / 2, y);
      g.add(box(1.5, 2.6, 0.3, web, e.p.x + s * 0.3, y, e.p.z - 0.25));
    }
    // Tabs to pull it open by.
    const tab = on(s * (w / 2 - 0.9), y0 + 0.7);
    const out = V3(s, -1, 0).normalize();
    g.add(sewn((t) => ({ p: tab.p.clone().addScaledVector(out, lerp(-0.4, 4.2, t)).addScaledVector(tab.n, -0.3 - 0.4 * Math.sin(Math.PI * t * 0.5)), n: tab.n.clone() }), 2.54, -0.14, 0.02, print, 8));
    // Hung from the chest by a steel hook on a short strap.
    if (mags) continue;
    const u = s * 9.6;
    const top = y0 + h;
    const hook = gHook(plain('#18191a', 0.45), web);
    const e = on(u, top + 0.8);
    hook.position.copy(e.p).addScaledVector(e.n, -0.45);
    hook.rotation.set(0, Math.atan2(e.n.x, e.n.z), Math.PI);
    hook.scale.setScalar(0.86);
    g.add(hook);
    g.add(sewn((t) => { const q = on(u, lerp(top - 0.5, top + 0.6, t)); return q; }, 2.54, -0.35, 0.05, web, 4));
  }
}

export function buildCarrier(pk, ck) {
  const g = new THREE.Group();
  frontBag(g, pk, ck);
  g.add(backBag(pk, ck));
  shoulders(g, pk, ck);
  cummerbund(g, pk, ck);
  if (pk.placard !== 'none') placard(g, pk, ck);
  if (pk.addons.includes('flap')) groinFlap(g, pk, ck);
  return bake(g);
}

// A patch on the chest rows.
export function chestPatch(pk, { w, h }, material) {
  const y = pk.chest.tops[0] - PALS.webbing / 2;
  return slab(bridge(carrierSurface(pk, 'front'), 0, y, w, h), 0, y, w, h, 0.1, 0.42, material);
}
