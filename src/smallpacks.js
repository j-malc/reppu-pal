// Hip packs and the chest pack: Kukkaro, Suur-Kukkaro, Askare and Rintamus, worn or hung on other gear. Units are cm.
// All but the Askare are one bag in different sizes, made in a pouch's frame: x across, y up from its top edge, z out
// from its back. Worn, it is moved to where the pack is.
import * as THREE from 'three';
import { PACKS, PALS } from './gear.js';
import { UV_SPAN, fabric, plain, webbingFor } from './materials.js';
import { SoftBody, V3, bake, clamp, cord, drape, lerp, ribbon, sewn, sheet, slab, slide, smooth, srBuckle } from './shapes.js';
import { filled } from './layout.js';
import { LOOP, UP, overTop } from './webbing.js';
import { stitches, zipPull } from './pouches.js';
import { askareBag, askareBody } from './specialpouches.js';
import { buildChestHarness } from './chestharness.js';
import { recent } from './cache.js';

// Webbing stands up a little where a strap would go under it. `x` is how far along that channel, as 0 to 1.
const slack = (x) => 0.26 * (x > 0 && x < 1 ? Math.sin(Math.PI * x) ** 0.6 : 0);

// ---------------------------------------------------------------- the bag

// How far it is from the middle of a rounded corner to the edge of the cloth, at an angle. The corner is a
// square of `side`, rounded by `r`.
function toCorner(angle, side, r) {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const k = side - r;
  if (side * s <= k * c) return side / c;
  if (side * c <= k * s) return side / s;
  return k * (c + s) + Math.sqrt((k * (c + s)) ** 2 - 2 * k * k + r * r);
}

// Folds in the front where the filling pulls at the seam along its top: how far across it, as -1 to 1, how wide, long
// and deep, and which way they lean.
const FOLDS = [[-0.83, 0.5, 1.2, 0.34, 0.5], [-0.42, 0.45, 0.8, 0.26, 0.2], [-0.22, 0.5, 1.4, 0.34, 0.5], [0.27, 0.45, 0.9, 0.28, -0.3], [0.62, 0.5, 1.6, 0.38, -0.6]];

// Thread, which goes with the cloth and only shows by the dents it makes.
const THREAD = { black: '#1f1f21', green: '#3f3d2c', brown: '#594631', m05: '#3a3a28', multicam: '#4e422d' };
const threadOf = (ck) => plain(THREAD[ck], 1);

// The bag's shape, and points on it. Its highest point is at y = 0. `front` and `back` are where its seams are and
// `zip` the zip between them, off the back. `drop` is how far down the sides the zip goes.
const bags = new Map();
function bagOf(pk) {
  if (bags.has(pk.name)) return bags.get(pk.name);
  if (pk.sewn) {
    // An Askare has a bag of its own, which is drawn with the pouches.
    const { w, h, d } = pk.dims;
    const body = askareBag(w, h, d);
    const cloth = (x, y) => body.eval(V3(x, y, d));
    const { w: lw, h: lh, y: ly } = pk.loopField;
    const face = (x, y) => { const e = cloth(x, y); if (Math.abs(x) < lw / 2 + 0.2 && Math.abs(y - ly + h) < lh / 2 + 0.2) e.p.addScaledVector(e.n, 0.32); return e; };
    const bag = { body, wide: w, h, r: body.r, front: d - 0.9, back: 0.9, cloth, face, plate: face, behind: (x, y) => body.eval(V3(x, y, 0)), side: (sx, y, z) => body.eval(V3((sx * w) / 2, y, z)) };
    bags.set(pk.name, bag);
    return bag;
  }
  const { wide, tall: h, back, front, deep } = filled(pk);
  // Its corners are nearly square at the seams. The cloth of the front goes a little beyond its seam before it turns.
  const [r, edge] = [0.45, front + 0.3];
  const zip = (front + back) / 2;
  const drop = h - pk.zipEnd;
  const swell = (t) => 1 - Math.min(1, Math.abs(t)) ** 3;
  const warp = (q) => {
    const [across, up, z] = [q.x / (wide / 2), q.y / (h / 2), q.z + edge / 2];
    // How far from the zip toward either seam. The zip takes the corners in a wide bend.
    const off = Math.min(1, Math.abs(z - zip) / (front - zip));
    const side = lerp(up > 0 ? 0.18 * pk.dims.w : 1.6, 0.65, off * off);
    const [x, y] = [Math.abs(q.x) - wide / 2 + side, Math.abs(q.y) - h / 2 + side];
    if (x > 0 && y > 0) {
      const k = 1 - side / toCorner(Math.atan2(y, x), side, r);
      q.x -= Math.sign(q.x) * x * k;
      q.y -= Math.sign(q.y) * y * k;
    }
    if (z > zip) {
      const below = h / 2 - 0.2 - q.y;
      const folds = FOLDS.reduce((sum, [at, w, l, d, lean]) => sum + d * Math.exp(-(((q.x - at * wide / 2 - lean * below) / w) ** 2) - (below / l) ** 2), 0) * smooth(below / 0.6);
      q.z += (deep - edge) * swell(across) * swell(up) - smooth(off) * (0.4 * Math.max(0, -up) ** 2 + folds);
    }
    // It is tallest and widest along the zip. Underneath, the webbing holds it in and the cloth puffs out between.
    if (up > 0) q.y -= smooth(up * 1.6) * (1.55 * off ** 1.5 + 0.3 * across * across);
    else {
      const band = q.x / PALS.rowPitch + (pk.bands - 1) / 2;
      const puff = 0.15 * smooth((Math.abs(band - clamp(Math.round(band), 0, pk.bands - 1)) - 0.27) / 0.2) * (1 - across * across);
      q.y += smooth(-up * 8 - 6) * (0.45 * off * off + (1 - off * off) * (0.4 * across * across - puff));
    }
    q.x *= 1 - ((z > zip ? 1.25 : 0.9) * off * off) / (wide / 2);
  };
  const body = new SoftBody(wide, h, edge, { r, crown: 0, wrinkle: 0.16, seed: pk.dims.w, center: [0, -h / 2, edge / 2], warp });
  // The cloth straight in from a point, or level with it. The bag's shape draws points along with it, so this works
  // back to where one came from.
  const on = (p, ...axes) => {
    const from = p.clone();
    for (let k = 0; k < 4; k++) { const { q } = body.project(from.clone().sub(body.center)); q.add(body.center); for (const a of axes) from[a] += p[a] - q[a]; }
    return body.eval(from);
  };
  const cloth = (x, y) => on(V3(x, y, deep), 'x', 'y');
  // Loop bends with the bag, but not into its folds. On a chest pack it lies over two rows of webbing.
  const { w: lw, h: lh, y: ly } = pk.loopField;
  const flat = drape(cloth, 0, ly - h, lw, lh);
  const over = pk.kind === 'chest' ? 0.16 : 0;
  const plate = (x, y) => { const e = flat(x, y); e.p.addScaledVector(e.n, over); return e; };
  // What something on the front lies on: the back of the loop, and the cloth around it.
  const face = (x, y) => {
    const past = Math.hypot(Math.max(0, Math.abs(x) - lw / 2), Math.max(0, Math.abs(y - ly + h) - lh / 2));
    const e = cloth(x, y);
    if (past >= 0.9) return e;
    const f = plate(x, y);
    const k = 1 - smooth(past / 0.9);
    e.p.lerp(f.p, k);
    e.n.lerp(f.n, k).normalize();
    return e;
  };
  const bag = {
    body, wide, h, r, front, back, zip, drop, cloth, plate, face,
    behind: (x, y) => on(V3(x, y, 0), 'x', 'y'),
    under: (x, z) => on(V3(x, -h, z), 'x', 'z'),
    side: (sx, y, z) => on(V3((sx * wide) / 2, y, z), 'y'),
  };
  bags.set(pk.name, bag);
  return bag;
}

// All the way around the edge, `z` from the back: points on the cloth, closer together at the corners.
function rim({ body, wide, h, r }, z) {
  const [fx, fy] = [wide / 2 - r, h / 2 - r];
  const pts = [];
  const add = (x, y) => pts.push(body.eval(V3(x, y - h / 2, z)));
  [[fx, fy], [-fx, fy], [-fx, -fy], [fx, -fy]].forEach(([cx, cy], c, corners) => {
    for (let k = 0; k < 6; k++) { const a = ((c + k / 6) * Math.PI) / 2; add(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    const [nx, ny] = corners[(c + 1) % 4];
    const a = ((c + 1) * Math.PI) / 2;
    const n = Math.ceil(Math.hypot(nx - cx, ny - cy) / 0.32);
    for (let k = 0; k < n; k++) add(lerp(cx, nx, k / n) + r * Math.cos(a), lerp(cy, ny, k / n) + r * Math.sin(a));
  });
  return pts;
}

// What shows of a seam where one cloth is rolled over another: a dark line, and a low ridge on the side `out` of it.
const CREASE = { black: '#141415', green: '#26241a', brown: '#33291b', m05: '#1f2117', multicam: '#362f21' };
function seam(g, bag, z, out, ck) {
  const line = rim(bag, z);
  g.add(sewn((t) => { const { p, n } = line[Math.round(t * line.length) % line.length]; return { p: p.clone(), n }; }, 0.15, -0.1, 0.025, plain(CREASE[ck], 1), line.length));
  g.add(cord(rim(bag, z + out).map(({ p, n }) => p.addScaledVector(n, 0.13 - 0.2)), 0.2, fabric(ck, 'body'), true, 240));
}

// Two-way zip over the top, deep between two folds of cloth that meet over it, and the seam across each side
// that closes it off. Both sliders are on one side, `pulls`: at the end of the zip, or `park` cm up from there. `down` is
// the way they hang.
function zipper(g, bag, ck, { pulls, park, down }) {
  const { body, wide, h, r, front, back, zip, drop, side } = bag;
  const [skin, thread] = [fabric(ck, 'body'), threadOf(ck)];
  const line = (off) => overTop(body, wide, r, zip + off, drop);
  const half = wide / 2 - r + (Math.PI / 2) * r + drop - r;
  // Across both folds from the stitching at the front to that at the back: how far off the zip, and how high.
  const fold = [[1.66, -0.12], [1.5, 0.01], [1.24, 0.1], [0.9, 0.22], [0.56, 0.31], [0.3, 0.31], [0.12, 0.2], [0.05, 0.02]];
  const across = [...fold, ...fold.map(([off, up]) => [-off, up]).reverse()];
  g.add(sheet((a, b) => {
    const [off, up] = across[Math.round(b * (across.length - 1))];
    // They part a little along the top, and flatten out toward the ends.
    const [mid, end] = [1 - (2 * a - 1) ** 2, smooth(((1 - Math.abs(2 * a - 1)) * half) / 0.8)];
    const e = line(Math.abs(off) < 0.4 ? off + Math.sign(off) * 0.1 * mid : off)(a);
    e.p.addScaledVector(e.n, 0.02 + up * (up > 0 ? lerp(0.5, 1, end) : 1));
    return e;
  }, 96, across.length - 1, 0, skin, (2 * half) / UV_SPAN, 3.6 / UV_SPAN));
  g.add(sewn(line(0), 0.36, -0.1, 0.08, plain('#171715', 1), 80), sewn(line(0), 0.13, 0, 0.13, fabric(ck, 'tack'), 80));
  for (const off of [-1.5, 1.5]) stitches(g, line(off), 2 * half, -0.02, thread);
  for (const sx of [-1, 1]) {
    const hem = (t, up) => { const e = side(sx, -drop - 0.1, lerp(back + 0.1, front - 0.05, t)); e.p.y += up; return e; };
    // It lies over the end of the zip, with a shadow along its edge.
    const lift = (k) => 0.08 * Math.min(1, 0.15 + Math.min(k, 16 - k) / 3);
    g.add(sewn((t) => hem(t, 0), 0.5, -0.05, lift, skin, 16), sewn((t) => hem(t, 0.28), 0.08, -0.05, lift, plain(CREASE[ck], 1), 16));
    stitches(g, (t) => hem(lerp(0.05, 0.95, t), -0.14), (front - back) * 0.9, 0.05, thread);
  }
  for (const [from, stand] of [[1, 0.38], [3.4, 0.62]]) {
    const { p, n } = line(0)(0.5 + pulls * (0.5 - (from + park) / (2 * half)));
    // Square to the bag. They are stiff, so they stand off from it, and their cords hang from the end.
    const flat = n.clone().addScaledVector(down, -n.dot(down)).normalize();
    zipPull(g, p.addScaledVector(n, 0.3), flat, down, ck, (x) => stand * clamp(x, 0, 2.8), 0.11 * h);
  }
}

// The flat edge of the loop, and the stitching sunk into its pile, from product photos.
const TAPE = { black: '#29292b', green: '#5c5e50', brown: '#938a79', m05: '#4b4d3d', multicam: '#7d6d54' };
const SUNK = { black: '#0d0d0e', green: '#2a2b20', brown: '#66523e', m05: '#25271c', multicam: '#40362a' };

// The front: a seam down the middle, through the field of loop, and on a chest pack webbing behind that.
function frontPanel(g, pk, { body, h, front, cloth, plate, face }, ck) {
  const { w: lw, h: lh, y, colors } = pk.loopField;
  const mid = y - h;
  // The seams along its top and bottom. On a chest pack the middle one stops right above the loop.
  const [high, low] = [0, -h].map((v) => body.eval(V3(0, v, front)).p.y);
  for (const [a, b] of [[pk.channelU ? mid + lh / 2 + 0.5 : high - 0.2, mid + lh / 2], [mid - lh / 2, low + 0.2]])
    stitches(g, (t) => cloth(0, lerp(a, b, t)), a - b, 0, threadOf(ck));
  if (pk.channelU) {
    // Two rows go from seam to seam, with a channel open on either side of the loop.
    const reach = pk.dims.w / 2 - 0.75;
    const u = (k) => lerp(-reach, reach, k / 100);
    const lift = (k) => 0.13 + slack((Math.abs(u(k)) - pk.channelU) / PALS.colPitch + 0.5);
    for (const at of [pk.bandY, pk.bandY - PALS.rowPitch]) g.add(sewn((t) => cloth(u(100 * t), at - h), PALS.webbing, (k) => lift(k) - 0.12, lift, webbingFor(pk, ck, 'pals'), 100));
  }
  // The pile stops short of the edges it is woven with, above and below.
  const pile = fabric(ck, pk.print?.includes('loop') ? 'printloop' : 'loop', colors);
  g.add(slab(plate, 0, mid, lw - 0.3, lh - 0.3, -0.9, LOOP - 0.15, fabric(ck, 'body')));
  g.add(slab(plate, 0, mid, lw, lh, LOOP - 0.18, LOOP - 0.1, plain(TAPE[ck], 0.95)));
  g.add(slab(plate, 0, mid, lw - 0.06, lh - 0.34, LOOP - 0.15, LOOP, pile));
  // It is stitched down through the middle and all around, where the pile stands up as a rim beyond the stitches.
  const line = (x0, y0, x1, y1, wide, up, material) => g.add(sewn((t) => plate(lerp(x0, x1, t), mid + lerp(y0, y1, t)), wide, 0, LOOP + up, material, 16));
  line(0, lh / 2 - 0.2, 0, 0.2 - lh / 2, 0.12, 0.01, plain(SUNK[ck], 1));
  for (const [inset, ...look] of [[0.4, 0.12, 0.01, plain(SUNK[ck], 1)], [0.21, 0.26, 0.05, pile]]) {
    const [x, y] = [lw / 2 - inset, lh / 2 - inset - 0.13];
    for (const [a, b] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) line(a * x, b * y, b * x, -a * y, ...look);
  }
  // Small woven tab hanging out from under it, without the name.
  g.add(slab(face, lw / 2 - 3.25, mid - lh / 2 - 0.4, 4.6, 1.3, 0, 0.13, plain('#1b1b1c', 0.9)));
}

// Webbing underneath, front to back from seam to seam. It is sewn across near both ends, which leaves a channel.
// Two steel grommets let water out.
function underside(g, pk, { body, h, front, back, zip, under }, ck) {
  const [web, tack] = [fabric(ck, 'web'), fabric(ck, 'tack')];
  // It is held off by whatever stands out furthest under its width.
  const lie = (x, z) => { const e = under(x, z); e.p.y = Math.min(...[-1.2, -0.6, 0, 0.6, 1.2].map((off) => under(x + off, z).p.y)); return e; };
  for (let k = 0; k < pk.bands; k++) {
    const x = (k - (pk.bands - 1) / 2) * PALS.rowPitch;
    const [z0, z1] = [back, front].map((z) => body.eval(V3(x, -h, z)).p.z);
    const lift = (i) => 0.08 + slack((lerp(z0, z1, i / 24) - zip) / PALS.colPitch + 0.5);
    g.add(sewn((t) => lie(x, lerp(z0, z1, t)), PALS.webbing, (i) => lift(i) - 0.12, lift, web, 24));
    for (const s of [-1, 1]) g.add(sewn((t) => lie(x, zip + (s * PALS.colPitch) / 2 + (t - 0.5) * 0.12), PALS.webbing * 0.92, 0, 0.12, tack, 1));
  }
  for (const s of [-1, 1]) {
    const { p, n } = under(s * (pk.bands / 2 - 1) * PALS.rowPitch, zip);
    p.addScaledVector(n, 0.05);
    const [a, b] = [V3(1, 0, 0), V3(1, 0, 0).cross(n)];
    const at = (turn, rad) => p.clone().addScaledVector(a, rad * Math.cos(turn * 2 * Math.PI)).addScaledVector(b, rad * Math.sin(turn * 2 * Math.PI));
    g.add(cord(Array.from({ length: 16 }, (_, k) => at(k / 16, 0.37)), 0.13, plain('#8b8d90', 0.3), true, 28));
    g.add(sheet((u, v) => ({ p: at(u, 0.3 * v), n: n.clone() }), 16, 1, 0, plain('#0d0d0d', 1)));
  }
}

// The mesh here is finer than most: how many cm one tile of its pattern covers.
const MESH = [0.43, 0.38].map((cm) => (cm / 0.7) * UV_SPAN);

// A flat compartment on the back, narrower at the top and open at both sides for a belt to go through. A chest
// pack has padding under mesh there instead, `pad` thick.
function backPanel(g, pk, { body, h, back, behind }, ck, pad) {
  const { w } = pk.dims;
  const mesh = pk.kind === 'chest';
  const [low, high] = [-h, 0].map((v) => body.eval(V3(0, v, back)).p.y);
  // From one edge to the other as -1 to 1, and up from the bottom as 0 to 1. Its ends go into the seams.
  const at = (x, t) => {
    const e = behind(x * (w / 2 - 0.9) * lerp(0.97, 0.82, t), lerp(low, high, t));
    const swell = Math.sin(Math.PI * t) ** 0.5 * (mesh ? pad * (1 - Math.abs(x) ** 3) ** 0.7 : 0.04 + 0.11 * Math.abs(x) ** 6);
    e.p.addScaledVector(e.n, lerp(-0.2, 0.07 + swell, smooth(Math.min(t, 1 - t) * 24)));
    return e;
  };
  g.add(sheet((a, b) => at(1 - 2 * a, b), 28, 24, 0, fabric(ck, mesh ? 'mesh' : 'body'), ...(mesh ? [w / MESH[0], (high - low) / MESH[1]] : [])));
  for (const s of [-1, 1]) {
    if (mesh) { g.add(sewn((t) => at(s, t), 0.7, 0, 0.12, plain('#29292b', 0.95), 24)); continue; }
    g.add(sewn((t) => at(s, t), 0.14, -0.15, 0.01, fabric(ck, 'piping'), 24));
    stitches(g, (t) => at(s * 0.95, lerp(0.03, 0.97, t)), high - low, 0, threadOf(ck));
  }
}

// Loops of webbing standing out of the seam along the top of the back, toward `out`. A chest pack also has one
// at the foot of either side.
function loops(g, pk, ck, out) {
  const { body, h, side, back } = bagOf(pk);
  // `over` is from one end of the loop to the other, where they are sewn in.
  const loop = (p, out, over) => g.add(sewn((t) => {
    const [up, on] = [Math.sin, Math.cos].map((f) => f(lerp(-0.12, 1.12, t) * Math.PI));
    return { p: p.clone().addScaledVector(out, 1.6 * up).addScaledVector(over, 0.26 * on), n: out.clone().multiplyScalar(up).addScaledVector(over, on).normalize() };
  }, PALS.webbing * 0.96, 0, 0.14, fabric(ck, 'web'), 18));
  for (const s of pk.topLoops ? [-1, 1] : []) {
    loop(body.eval(V3(s * pk.topLoops, 0, back)).p, out, V3(0, -out.z, out.y));
    if (pk.sewn) loop(body.eval(V3(s * pk.topLoops, -h, back)).p, V3(0, -0.3, -0.95), V3(0, -0.95, 0.3));
    if (pk.kind === 'chest') loop(side(s, 2.6 - h, back).p, V3(s * 0.94, 0, -0.34), V3(s * 0.34, 0, 0.94));
  }
}

// The bag without what it is worn by.
function sewBag(g, pk, ck, { pulls = 1, park = 0, down = V3(0, -1, 0), pad = 1.25 } = {}) {
  const bag = bagOf(pk);
  if (pk.sewn) {
    g.add(askareBody(pk.dims.w, pk.dims.h, pk, ck));
    backPanel(g, pk, bag, ck, pad);
    return;
  }
  g.add(bag.body.mesh(fabric(ck, 'body'), 0.55));
  seam(g, bag, bag.front + 0.17, -0.27, ck);
  seam(g, bag, bag.back - 0.12, 0.27, ck);
  zipper(g, bag, ck, { pulls, park, down });
  frontPanel(g, pk, bag, ck);
  underside(g, pk, bag, ck);
  backPanel(g, pk, bag, ck, pad);
}

// ---------------------------------------------------------------- worn

// What a pouch lies on, as { p, n } at face coordinates.
export function smallSurface(pk, face) {
  const bag = bagOf(pk);
  const { h } = bag;
  // Beside the loop, a pouch lies on the edge of that too.
  const beside = (u, y) => {
    const { w: lw, h: lh, y: ly } = pk.loopField;
    if (Math.abs(u) > lw / 2 + 0.1 || Math.abs(y - ly) > lh / 2) return bag.cloth(u, y - h);
    const e = bag.plate(u, y - h);
    e.p.addScaledVector(e.n, LOOP + 0.3);
    return e;
  };
  // On its sides u runs front to back, and an Askare's webbing in front lies over other webbing.
  const along = (sx) => (u, y) => bag.side(sx, y - h, -sx * u - pk.back);
  const on = pk.sewn ? { front: (u, y) => bag.face(u, y - h), left: along(-1), right: along(1) }[face] ?? ((u, y) => { const e = bag.cloth(u, y - h); e.p.addScaledVector(e.n, 0.2); return e; }) : { bottom: (u, y) => bag.under(-y, u - pk.back), front: (u, y) => bag.face(u, y - h) }[face] ?? beside;
  return (u, y) => { const e = on(u, y); e.p.y += h; e.p.z += pk.back; return e; };
}

// How deep a wing is at the bag, and at its tip.
const wingOf = (pk) => pk.sewn?.wing ?? [10.8, 2.6];
// Half the thickness of its two layers.
const LAYERS = 0.16;

// A wing of a hip pack, sewn into the seam at the back of the bag: level along the top, cut off straight at the tip,
// and in one slant from there down to the bag. `s` is the distance around the waist from the middle of the front.
function wing(g, pk, sx, ck) {
  const bag = bagOf(pk);
  const { h } = bag;
  const [DEEP, TIP] = wingOf(pk);
  // Of the two camos, only M05 has it on this webbing too.
  const [skin, web] = ['body', ck === 'm05' ? 'printweb' : 'web'].map((part) => fabric(ck, part));
  const start = pk.dims.w / 2;
  const [root, tip] = [start - 0.7, start + pk.wing];
  const top = pk.bandY + 1.5;
  const low = (s) => Math.max(1, top - lerp(DEEP, TIP, (s - start) / pk.wing));
  // How far out the slant is at a height.
  const cut = (y) => start + ((DEEP - top + y) / (DEEP - TIP)) * pk.wing;
  // Out of the seam, it soon lies along the body.
  const sewnIn = pk.line.at(sx * root, 0).p;
  const at = (s, y, off = 0) => {
    const e = pk.line.at(sx * s, y);
    const k = 1 - smooth((s - root) / 2.4);
    if (k > 0) { const { p } = bag.side(sx, y - h, bag.back); e.p.add(V3(p.x - sewnIn.x, 0, p.z + pk.back - sewnIn.z).multiplyScalar(k)); }
    e.p.addScaledVector(e.n, off);
    return e;
  };
  // Two layers, sewn together around the edge but for the tip, where the belt comes out from between them.
  for (const out of [1, -1]) g.add(sheet((a, b) => {
    const s = lerp(root, tip, out * sx > 0 ? a : 1 - a);
    const y = lerp(low(s), top, b);
    const e = at(s, y, out * LAYERS * clamp(Math.min(top - y, (y - low(s)) * 0.7) / 0.3, 0, 1) ** 0.5);
    e.n.multiplyScalar(out);
    return e;
  }, 24, 18, 0, skin));
  const row = (s0, y0, s1, y1) => stitches(g, (t) => at(lerp(s0, s1, t), lerp(y0, y1, t)), Math.hypot(s1 - s0, y1 - y0), LAYERS - 0.02, threadOf(ck));
  const [side, y1] = [tip - 0.25, top - 0.28];
  const foot = Math.max(cut(1), root + 0.6);
  row(foot, y1, side, y1);
  row(side, y1, side, low(tip) + 0.3);
  row(side, low(side) + 0.4, foot, low(foot) + 0.4);
  // Where the belt is sewn in between them.
  if (pk.wingBox) {
    const [a, y0, y2] = [side - 1.8, top - 0.5, top - 2.1];
    for (const line of [[a, y0, side, y0], [a, y2, side, y2], [a, y0, a, y2], [a, y0, side, y2], [a, y2, side, y0]]) row(...line);
  } else row(tip - 2.8, top - 0.35, tip - 2.8, top - 2.4);
  if (pk.sewn) return;
  // Two loops for a pouch. They stand open: out of the seam, and folded in again under their own end, as far out as
  // the slant leaves room.
  const end = cut(pk.bandY - PALS.rowPitch - PALS.webbing / 2) - start;
  for (const y of [pk.bandY, pk.bandY - PALS.rowPitch]) {
    const way = [[-0.6, 0.2], [0.1, 0.62], [0.9, 1.02], [end - 1.1, 1.08], [end - 0.35, 0.86], [end, 0.52], [end - 0.2, 0.24], [end - 0.7, LAYERS]];
    const pts = new THREE.CatmullRomCurve3(way.map(([s, off]) => at(start + s, y, off).p), false, 'centripetal').getSpacedPoints(24);
    const out = pts.map((_, k) => pts[Math.min(k + 1, 24)].clone().sub(pts[Math.max(k - 1, 0)]).cross(UP).multiplyScalar(sx).normalize());
    g.add(ribbon(pts, out, UP, PALS.webbing, 0, 0.14, web));
  }
}

// Lays a buckle on a belt whose webbing runs around at { p, n }.
function lay(o, { p, n }, off) {
  const along = V3(0, 1, 0).cross(n).normalize();
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().cross(n), along, n));
  o.position.copy(p).addScaledVector(n, off);
  return o;
}

// The belt of a hip pack. From the wing on the wearer's right it goes up through a slider and around the waist to
// the buckle on the left, and then back along itself to the slider, so there is no loose end.
function waistbelt(g, pk, ck) {
  const { line } = pk;
  const [web, hardware] = [fabric(ck, 'web'), fabric(ck, 'hardware', pk.hardware)];
  // Wider webbing takes bigger hardware.
  const wide = pk.sewn?.belt ?? PALS.webbing;
  const size = wide / PALS.webbing;
  const sized = (o) => { o.scale.setScalar(size); return o; };
  // It fills the tip of the wing.
  const y = pk.bandY + 1.5 - wingOf(pk)[1] / 2;
  const tip = pk.dims.w / 2 + pk.wing;
  const buckle = tip + 2.6 + 2 * size;
  const slider = 5;
  // Distance along it from the end of the right wing.
  const run = 2 * line.length - tip - buckle;
  const at = (q) => line.at(tip + q < line.length ? -tip - q : 2 * line.length - tip - q, y);
  const strip = (from, to, inner, outer, count, place = at) => g.add(sewn((t) => place(lerp(from, to, t)), wide, inner, outer, web, count));
  strip(-0.1, run - 2 * size, -0.07, 0.07, 150);
  strip(slider, run - 2 * size, 0.09, 0.23, 150);
  g.add(sized(lay(slide(hardware), at(slider), 0)));
  const over = (up) => (k) => up + 0.42 * size * Math.sin((Math.PI * k) / 10) ** 0.5;
  strip(slider - 0.95 * size, slider + 0.95 * size, over(0), over(0.14), 10);
  // The other half of the buckle is on a short doubled piece.
  for (const up of [-0.14, 0]) strip(tip - 0.1, buckle - 2 * size, up, up + 0.13, 8, (s) => line.at(s, y));
  g.add(sized(lay(srBuckle(hardware, web), line.at(buckle, y), -0.12)));
}

// The bag is the same at every waist, so it isn't sewn again at each step of the slider.
const kept = recent();

export function buildSmall(pk, ck) {
  const hip = pk.kind === 'hip';
  const { body: cloth, h, side, back } = bagOf(pk);
  const [body, harness] = [new THREE.Group(), new THREE.Group()];
  const bag = kept(`${pk.name}|${ck}`, 2, () => {
    const g = new THREE.Group();
    sewBag(g, pk, ck, { pulls: hip ? 1 : -1 });
    if (hip) loops(g, pk, ck, V3(0, 0.55, -0.84));
    return bake(g);
  }).clone();
  bag.position.set(0, h, pk.back);
  body.add(bag);
  if (hip) {
    for (const sx of [-1, 1]) wing(body, pk, sx, ck);
    waistbelt(harness, pk, ck);
  } else {
    // Its straps come out of the seams where the loops would be.
    harness.add(buildChestHarness(pk, ck, [cloth.eval(V3(pk.topLoops, 0, back)), side(1, 2.6 - h, back)].map(({ p }) => p.add(bag.position))));
  }
  return { body: bake(body), harness: bake(harness) };
}

// ---------------------------------------------------------------- hung on other gear

// Its wings and belt are tucked away behind it, and a chest pack's harness is off. On a belt it hangs as it is
// worn. Between a pack's straps it stands on end, its top to the left.
export function buildSmallPouch(def, ck) {
  const pk = PACKS[def.of];
  const { h, drop } = bagOf(pk);
  const stands = def.mount === 'straps';
  const g = new THREE.Group();
  // On end, the pulls hang from its upper corner, where they are clear of the floor.
  sewBag(g, pk, ck, stands ? { park: drop + 1.5, down: V3(-1, 0, 0), pad: 0.1 } : {});
  loops(g, pk, ck, V3(0, 1, 0.1).normalize());
  if (stands) { g.rotation.z = Math.PI / 2; g.position.set(-h / 2, -def.dims.h / 2, 0); } else g.position.y = h - def.dims.h;
  return g;
}

// The outline of one on end, for the straps that hold it.
export function onEnd(def) {
  const { body, h } = bagOf(PACKS[def.of]);
  const far = def.dims.h / 2;
  return { section: (axis, value) => (axis === 'x' ? body.section('y', -h / 2 - value) : body.section('x', value + far)).map((p) => V3(-p.y - h / 2, p.x - far, p.z)) };
}
