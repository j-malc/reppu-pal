// Pouches: the shared zipped and lidded construction, zips, piping and the webbing on their backs. Units are cm.
import * as THREE from 'three';
import { PALS, POUCHES } from './gear.js';
import { recent } from './cache.js';
import { fabric, plain } from './materials.js';
import { SoftBody, V3, bake, box, cord, lerp, ribbon, sewn, sheet, smooth, srBuckle } from './shapes.js';
import { sticks } from './layout.js';
import { flattenBack, ownSpan, strapColumns } from './mount.js';
import { BACK, UP, overTop, palsRow } from './webbing.js';
import { SPECIAL, liddedMag, openMag } from './specialpouches.js';
import { organizer, trinketPouch } from './hookback.js';
import { MEDICAL, medOrganizer } from './medical.js';
import { buildSmallPouch, onEnd } from './smallpacks.js';

const pouchBodies = new Map();

// The bag of a Hatka, with its top edge at y = `top` and its back at z = `back`. It narrows toward the rolled top, and
// leans out there, clear of the lid of the pack it may be riding on.
export function hatkaBody(top = 0, back = 0) {
  const { dims: { w, h, d }, over } = POUCHES.hatka_12l;
  const tall = h + over - 2.5;
  return new SoftBody(w, tall, d, {
    r: 4.6, crown: [0.8, 1.2, 1], wrinkle: 0.5, seed: 11, center: [0, top - h + tall / 2, back + d / 2],
    warp: (q) => {
      const up = Math.max(0, q.y / tall - 0.2) / 0.3;
      // Gathered where it goes into the roll.
      const pull = 0.3 * up ** 4;
      const [x, z] = [q.x / (w / 2), q.z / (d / 2)];
      q.z -= Math.sign(q.z) * pull * z * z * (0.5 + 0.5 * Math.sin(q.x * 1.15 + 0.9 * Math.sin(q.x * 0.4)));
      q.x -= Math.sign(q.x) * pull * x * x * (0.5 + 0.5 * Math.sin(q.z * 1.6 + 0.7));
      q.x *= 1 - 0.13 * up * up;
      q.z = q.z * (1 - 0.42 * up * up) + 0.9 * up * up;
    },
  });
}

// The loop of webbing in a Hatka's side seam that holds the lower end of a shoulder strap, on side `sx` of its bag. `bar` is
// the middle of the ring's straight bar in it; the ring lies against the side, its round end `up`, and looks `out`.
export function hatkaLoop(body, sx, bottom, back) {
  const { w } = POUCHES.hatka_12l.dims;
  const at = (z) => body.eval(V3((sx * w) / 2, bottom + 4.1, back + z));
  const [seam, there] = [at(6.25), at(4.75)];
  const out = there.n;
  const up = V3(0, 0.42, -0.9);
  up.addScaledVector(out, -up.dot(out)).normalize();
  return { bar: there.p.clone().addScaledVector(out, 0.5), up, out, from: seam.p, n: seam.n };
}

export function pouchBody(type) {
  if (pouchBodies.has(type)) return pouchBodies.get(type);
  const def = POUCHES[type];
  const { w, h, d } = def.dims;
  if (type === 'hatka_12l') return pouchBodies.set(type, hatkaBody()).get(type);
  if (def.sideZ) {
    pouchBodies.set(type, onEnd(def));
    return pouchBodies.get(type);
  }
  if (def.style === 'hip') {
    const b = new SoftBody(w, h, d, { r: 2.4, crown: [0.7, 0.8, 1], wrinkle: 0.2, seed: 3, center: [0, -h / 2, d / 2] });
    pouchBodies.set(type, b);
    return b;
  }
  if (def.style === 'mag') {
    const b = new SoftBody(w - 0.4, h - 0.4, d, { r: Math.min(0.9, d / 2 - 0.1), crown: [0.2, 0.3, 0.3], wrinkle: 0.18, seed: h, center: [0, -(h + 0.4) / 2, d / 2] });
    pouchBodies.set(type, b);
    return b;
  }
  const small = Math.min(w, d) / 14;
  const lidded = def.style === 'lidded';
  const drop = lidded ? 0.5 : 0;
  const body = new SoftBody(w, h - drop, d, {
    r: lidded ? 1.3 : def.style === 'zipped' ? 1.6 : 1.8,
    warp: def.arch ? (q) => { const [reach, down] = def.arch; q.y -= down * smooth((Math.abs(q.x) - w / 2 + reach) / reach) ** 2 * smooth(q.y / (h / 2)); } : null,
    crown: lidded ? [0.45, 0.5, 0.55] : [0.5 + 0.5 * small, 0.5 + 0.4 * small, 0.6 + 0.5 * small],
    wrinkle: 0.2, seed: w + h, center: [0, -(h + drop) / 2, d / 2],
  });
  pouchBodies.set(type, body);
  return body;
}

const pouchCache = recent();

// On a belt, straps only go around the belt; what is left tucks away behind the pouch. `lie` is how a trinket
// pouch lies: { way, turn }, as in hookback.js.
export function buildPouch(type, ck, bare = false, lie = {}) {
  return pouchCache(`${type}|${ck}|${bare}|${lie.way}|${lie.turn}`, 12, () => {
    const g = bake(makePouch(type, ck, bare ? 0 : Infinity, lie));
    // The hook on the back of what sticks to loop is flat as it is.
    return bare && !sticks(POUCHES[type]) ? flattenBack(g, POUCHES[type].dims) : g;
  }).clone();
}

// Piping: a corded seam all the way around the edge between two panels. It turns each corner on the
// body's own radius, so it keeps to the same line around the edge.
export function piping(body, w, h, z, material, radius = 0.17) {
  const { r } = body;
  // Sunk into the seam, so that seen end on it is a low ridge and not a cord lying on top.
  const proud = radius > 0.15 ? 0.1 : 0.04;
  const pts = [];
  const add = (x, y) => { const { p, n } = body.eval(V3(x, y - h / 2, z)); pts.push(p.addScaledVector(n, proud - radius)); };
  const [fx, fy] = [w / 2 - r, h / 2 - r];
  const corners = [[fx, fy], [-fx, fy], [-fx, -fy], [fx, -fy]];
  corners.forEach(([cx, cy], c) => {
    for (let k = 0; k <= 8; k++) { const a = ((c + k / 8) * Math.PI) / 2; add(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    const [nx, ny] = corners[(c + 1) % 4];
    const a = ((c + 1) * Math.PI) / 2;
    const n = Math.ceil(Math.hypot(nx - cx, ny - cy) / 0.6);
    for (let k = 1; k < n; k++) add(lerp(cx, nx, k / n) + r * Math.cos(a), lerp(cy, ny, k / n) + r * Math.sin(a));
  });
  return cord(pts, radius, material, true, Math.max(170, Math.round((w + h) / 0.2)));
}

// Row of stitches along a path: short raised dashes, about three to a centimetre.
export function stitches(g, path, length, lift, material) {
  const n = Math.round(length / 0.42);
  for (let k = 0; k < n; k++) g.add(sewn((t) => path((k + 0.2 + 0.6 * t) / n), 0.075, lift, lift + 0.05, material, 1));
}

// Zip around the top of a pouch, hidden under a stitched fold of its own cloth. `zip` is how far
// from the back it runs; the fold lies toward `fold` (+1 front, -1 back). Both sliders of the closed
// two-way zip are parked at its lower end on one side, one below the other.
function zipCover(g, body, w, r, zip, fold, drop, ck) {
  const line = (z, d = drop) => overTop(body, w, r, z, d);
  const corner = w / 2 - r + (Math.PI / 2) * r;
  const reach = corner + Math.max(0, drop - r);
  const wide = 1.35;
  // The fold: flush where it is sewn on, standing up a little over the teeth at its free edge.
  const paths = Array.from({ length: 5 }, (_, k) => line(zip - fold * 0.12 + fold * wide * (k / 4)));
  const rise = [0.24, 0.23, 0.17, 0.08, 0.0];
  const across = fold > 0 ? (b) => 1 - b : (b) => b;
  const skin = (a, b) => {
    const c = across(b) * 4;
    const k = Math.min(3, Math.floor(c));
    const f = c - k;
    const [p, q] = [paths[k](a), paths[k + 1](a)];
    p.p.lerp(q.p, f).addScaledVector(p.n, lerp(rise[k], rise[k + 1], f));
    return p;
  };
  // Runs right to left when needed so its face always points out.
  g.add(sheet(skin, 90, 8, 0.02, fabric(ck, 'body')));
  // Dark gap under the free edge.
  g.add(sewn(line(zip - fold * 0.14), 0.12, 0.0, 0.15, plain('#1a1a18'), 90));
  stitches(g, line(zip + fold * 0.95, drop - 0.2), 2 * reach, 0.1, fabric(ck, 'piping'));
  zipPulls(g, line(zip - fold * 0.1), (t) => (reach + t) / (2 * reach), reach, ck);
}

// One zipper pull: a ring on the slider, a long painted tab, and a doubled length of braided cord
// threaded through the tab and tied off in a knot. `lift(x)` raises it at x cm along.
export function zipPull(g, a, n, down, ck, lift = () => 0, reach = 1, braid = fabric(ck, 'cord')) {
  const across = n.clone().cross(down).normalize();
  const at = (along, side, off) => a.clone().addScaledVector(down, along).addScaledVector(across, side).addScaledVector(n, off + lift(along));
  const paint = fabric(ck, 'zipper');
  const loop = (x0, x1, half, off0, off1, radius) => {
    const pts = [];
    for (let k = 0; k <= 8; k++) { const q = (k / 8) * Math.PI; pts.push(at(x0 - half * Math.sin(q), half * Math.cos(q), off0)); }
    for (let k = 0; k <= 8; k++) { const q = (k / 8) * Math.PI; pts.push(at(x1 + half * Math.sin(q), -half * Math.cos(q), off1)); }
    g.add(cord(pts, radius, paint, true, 60));
  };
  // Slider nose showing past the fold, and its ring.
  g.add(sewn((t) => ({ p: at(-0.5 + 0.75 * t, 0, 0.02), n: n.clone() }), 0.5, -0.1, 0.16, paint, 2));
  loop(0.0, 0.32, 0.2, 0.22, 0.3, 0.075);
  // Tab: a thick rim around a slot, with a thin web at the ring end.
  const L = 2.5;
  loop(0.62, L, 0.29, 0.32, 0.34, 0.09);
  g.add(sewn((t) => ({ p: at(0.45 + 0.75 * t, 0, 0.32), n: n.clone() }), 0.5, -0.05, 0.05, paint, 3));
  const end = L + 2.2 * reach;
  g.add(cord([at(end, 0.1, 0.34), at(L + 1 * reach, 0.17, 0.46), at(L + 0.15, 0.13, 0.56), at(L - 0.2, 0.03, 0.44), at(L + 0.1, -0.12, 0.2), at(L + 1 * reach, -0.17, 0.24), at(end, -0.1, 0.32)], 0.155, braid, false, 44));
  // Overhand knot and the two cut ends.
  const knot = [];
  for (let k = 0; k < 24; k++) {
    const q = (k / 24) * Math.PI * 2;
    const R = 0.21 + 0.09 * Math.cos(3 * q);
    knot.push(at(end + 0.2 + R * Math.sin(2 * q) * 1.15, R * Math.cos(2 * q), 0.34 + 0.13 * Math.sin(3 * q)));
  }
  g.add(cord(knot, 0.155, braid, true, 72));
  for (const x of [-1, 1]) g.add(cord([at(end + 0.3, x * 0.06, 0.34), at(end + 0.55, x * 0.11, 0.34), at(end + 0.85 + x * 0.1, x * 0.17, 0.3)], 0.135, braid, false, 8));
}

// The two sliders in line on the zip. `at` turns a distance from its middle into a place along
// `path`. The upper pull lies over the lower one.
export function zipPulls(g, path, at, end, ck, down = V3(0, -1, 0)) {
  const gap = 1.9;
  for (const [k, reach] of [[0, 1], [1, 0.92]]) {
    const { p, n } = path(at(end - 0.7 - k * gap));
    // Hang square to the surface even where it curves.
    const flat = n.clone().addScaledVector(down, -n.dot(down)).normalize();
    zipPull(g, p.addScaledVector(n, 0.08), flat, down, ck, k ? (x) => 0.42 * Math.min(1, Math.max(0, (x - 0.5) / 1.3)) : undefined, reach);
  }
}

function makePouch(type, ck, strapMax, lie) {
  const def = { ...POUCHES[type], strapMax };
  const own = SPECIAL[type] ?? MEDICAL[type];
  if (own) return own(def, ck);
  if (def.style === 'medical') return medOrganizer(def, ck);
  if (def.style === 'trinket') return trinketPouch(def, ck, lie);
  if (def.style === 'organizer') return organizer(def, ck);
  if (def.of) return buildSmallPouch(def, ck);
  if (def.style === 'mag') return def.openTop ? openMag(def, ck) : liddedMag(type, def, ck);
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const body = pouchBody(type);
  const cloth = fabric(ck, 'body');
  const web = fabric(ck, 'web');
  const print = fabric(ck, 'printweb');
  const tack = fabric(ck, 'tack');
  const pipe = fabric(ck, 'piping');
  const hardware = fabric(ck, 'hardware');
  g.add(body.mesh(cloth, 0.8));

  // Attachment straps on the back, filling the gap to the pack.
  backStraps(g, def, ck, body);

  if (def.style === 'lidded') {
    const lh = def.lidH;
    const lw = w + 0.7;
    const ld = d + 0.7;
    // Lid hangs lowest at the front center and rises toward the back.
    const lid = new SoftBody(lw, lh, ld, {
      r: 1.3, crown: [0.4, 0.7, 0.45], wrinkle: 0.2, seed: w, center: [0, -lh / 2 + 0.15, d / 2 + 0.05], openBottom: true,
      warp: (q) => {
        const down = Math.max(0, 0.5 - q.y / lh);
        const rear = 0.5 - q.z / ld;
        q.y += down * (1.0 * (Math.abs(q.x) / (lw / 2)) ** 2 * (1 - rear) + 2.2 * rear);
        q.z = Math.max(q.z, 0.15 - d / 2); // sewn flat to the back, under the webbing
      },
    });
    g.add(lid.mesh(fabric(ck, 'lid'), 0.7));
    const low = -lh + 0.55;
    const zf = d + 0.4;
    // Binding along the lid's lower edge: left side, front, right side.
    const run = 2 * d + lw;
    g.add(sewn((t) => {
      const q = t * run;
      if (q < d) return lid.eval(V3(-lw / 2, low, q));
      if (q > run - d) return lid.eval(V3(lw / 2, low, run - q));
      return lid.eval(V3(q - d - lw / 2, low, zf));
    }, 0.9, -0.05, 0.12, web, 80));
    // Buckle strap: short tab on the lid, long run down the body to the bottom.
    g.add(sewn((t) => lid.eval(V3(0, lerp(-1.2, -lh * 0.55, t), zf)), PALS.webbing, 0, 0.2, print, 10));
    g.add(sewn((t) => body.eval(V3(0, lerp(-lh - 0.4, -h + 1.4, t), d)), PALS.webbing, 0.05, 0.25, print, 24));
    const tail = 4.2;
    g.add(sewn((t) => {
      const e = body.eval(V3(0, lerp(-lh - 1, -lh - 1 - tail, t), d));
      e.p.addScaledVector(e.n, 0.25 + 0.35 * t);
      return e;
    }, PALS.webbing * 0.96, 0, 0.16, print, 10));
    const b = srBuckle(hardware, print);
    const { p } = lid.eval(V3(0, -lh * 0.72, zf));
    b.position.set(0, -lh * 0.74, p.z + 0.1);
    g.add(b);
  } else {
    const side = def.style === 'side';
    const r = body.r;
    g.add(piping(body, w, h, d - 0.75, pipe));
    g.add(piping(body, w, h, 0.75, pipe, 0.12));
    if (side) {
      // Rain flap over the zip, with a stitched edge.
      zipCover(g, body, w, r, d * 0.74, -1, def.zipDrop, ck);
      // Seam where the reinforced lower half starts.
      for (const sx of [-1, 1]) g.add(sewn((t) => body.eval(V3((sx * w) / 2, -def.zipDrop, lerp(0.9, d - 0.9, t))), 0.24, 0, 0.12, pipe, 10));
      // Vertical webbing on the outer face keeps the pack's compression strap in place.
      for (const x of [-(w / 2 - 3.1), w / 2 - 3.1]) {
        const y0 = -0.9;
        const y1 = -h + 0.9;
        const cells = Math.max(3, Math.round(h / 7.5));
        const wave = (k) => 0.12 + 0.22 * Math.abs(Math.sin((k / 60) * cells * Math.PI)) ** 0.6;
        g.add(sewn((t) => body.eval(V3(x, lerp(y0, y1, t), d)), PALS.webbing, 0, wave, print, 60));
        for (let k = 1; k < cells; k++) {
          const y = lerp(y0, y1, k / cells);
          g.add(sewn((t) => body.eval(V3(x, y + (t - 0.5) * 0.2, d)), PALS.webbing * 0.94, 0.05, 0.2, tack, 1));
        }
      }
    } else {
      zipCover(g, body, w, r, d * 0.5, 1, def.zipDrop, ck);
      // Seam across each side that closes off the zip.
      for (const sx of [-1, 1]) {
        const seam = (t) => body.eval(V3((sx * w) / 2, -def.zipDrop - 0.1, lerp(1, d - 1, t)));
        // Its ends run in under the piping.
        const flat = (top) => (k) => top * Math.min(1, 0.15 + Math.min(k, 16 - k) / 3);
        g.add(sewn(seam, 0.5, -0.05, flat(0.12), cloth, 16));
        stitches(g, (t) => { const e = seam(lerp(0.12, 0.88, t)); e.p.y -= 0.1; return e; }, (d - 2) * 0.76, 0.12, pipe);
      }
    }
  }

  if (def.sidePals) {
    const { columns, rows, top } = def.sidePals;
    for (let k = 0; k < rows; k++) {
      const y = -top - PALS.webbing / 2 - k * PALS.rowPitch;
      for (const sx of [-1, 1])
        palsRow(g, (u) => body.eval(V3((sx * w) / 2, y, d / 2 + (u - (columns * PALS.colPitch) / 2) * 0.92)), columns, print, tack, -0.1);
    }
  }
  return g;
}

// Runs over the top of a body front to back, in the plane x = const. `front` and `back` are how
// far down each face it reaches.
export function overBrow(body, d, r, x, front, back) {
  const over = d - 2 * r + Math.PI * r;
  const run = front - r + over + back - r;
  return (t) => {
    let q = t * run;
    if (q < front - r) return body.eval(V3(x, -front + q, d));
    q -= front - r;
    if (q < (Math.PI / 2) * r) return body.eval(V3(x, -r + r * Math.sin(q / r), d - r + r * Math.cos(q / r)));
    q -= (Math.PI / 2) * r;
    if (q < d - 2 * r) return body.eval(V3(x, 0, d - r - q));
    q -= d - 2 * r;
    if (q < (Math.PI / 2) * r) return body.eval(V3(x, -r + r * Math.cos(q / r), r - r * Math.sin(q / r)));
    q -= (Math.PI / 2) * r;
    return body.eval(V3(x, -r - q, 0));
  };
}

// On a soft `body` rows and straps follow the curve of its back and stop short of its corners.
export function backStraps(g, def, ck, body = null) {
  // Mounted, the straps are woven into the host instead (mount.js).
  if (def.strapMax <= 0) return;
  const { w, h } = def.dims;
  const r = body?.r ?? 0;
  const sag = (x, y) => (body ? Math.min(def.lidH ? 0.1 : 9, Math.max(0, body.eval(V3(x, Math.max(y, -h + 0.7), 0)).p.z)) : 0);
  const { backRows: own = [], footprint: [, fh] } = def;
  const web = fabric(ck, 'web');
  const top = -def.palsTop;
  const last = Math.max(2 * fh - 2, ...own);
  // The lowest row stays clear of the bottom seam.
  const slot = Math.min(PALS.webbing, (h - def.palsTop - 1) / (last + 1));
  const start = Math.min(top, -0.6);
  const length = Math.min(start - top + (last + 1) * slot + 0.3, h + start - 0.5);
  // Stowed, the straps run under the pouch's own webbing wherever that meshes with the pack's, and
  // the end is tucked out over the lowest row.
  const over = (r) => r % 2 === 1 && r < 2 * fh - 1;
  const xs = strapColumns(def);
  for (const x of xs) {
    const pts = Array.from({ length: 9 }, (_, k) => V3(x, start - (length * k) / 8, sag(x, start - (length * k) / 8)));
    g.add(ribbon(pts, Array(9).fill(BACK), V3(1, 0, 0), PALS.webbing * 0.95, 0, 0.28, web));
    g.add(box(PALS.webbing * 0.8, 0.14, 0.06, fabric(ck, 'tack'), x, start - length + 0.5, sag(x, start - length + 0.5) - 0.3));
  }
  const span = ownSpan(def);
  // Magazine pouches have a separate back panel, which stands this far out.
  const out = def.style === 'mag' ? 0.2 : 0;
  // Half the width of the back at a height, inside the seam.
  const reach = (y) => { const k = Math.max(0, r - Math.min(-y, h + y)); return w / 2 - 0.35 - (r - Math.sqrt(Math.max(0, r * r - k * k))); };
  for (const row of own) {
    const n = 60;
    const y = top - (row + 0.5) * slot;
    const half = r ? Math.min(span / 2, reach(y + slot / 2), reach(y - slot / 2)) : span / 2;
    const pts = Array.from({ length: n + 1 }, (_, k) => {
      const x = lerp(-half, half, k / n);
      const near = Math.min(...xs.map((c) => Math.abs(x - c))) - slot / 2;
      return V3(x, y, sag(x, y) - Math.max(out, over(row) ? 0.3 * (1 - Math.min(1, Math.max(0, near / 0.45))) : 0));
    });
    g.add(ribbon(pts, Array(n + 1).fill(BACK), UP, slot * 0.96, 0, 0.12, web));
  }
}

// An open-topped fabric box. It is a body with an open lower end, turned over. at() finds the
// surface under a point in pouch coordinates; collar() binds the mouth and darkens the inside.
export function cup(g, { w, h, d }, { r, wrinkle, seed, z = 0 }, ck) {
  const flip = new SoftBody(w, h, d, { r, crown: [0.3, 0.3, 0.3], wrinkle, seed, openBottom: true });
  const mid = V3(0, -h / 2, z + d / 2);
  const m = flip.mesh(fabric(ck, 'body'), 0.7);
  m.rotation.z = Math.PI;
  m.position.copy(mid);
  g.add(m);
  const at = (p) => {
    const q = flip.eval(V3(-p.x, -(p.y + h / 2), p.z - mid.z));
    return { p: V3(-q.p.x, -q.p.y - h / 2, q.p.z + mid.z), n: V3(-q.n.x, -q.n.y, q.n.z) };
  };
  const ring = (t, y) => {
    const a = t * Math.PI * 2;
    const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return at(V3(Math.cos(a) * k * (w / 2), y, mid.z + Math.sin(a) * k * (d / 2)));
  };
  const collar = (width) => {
    g.add(sewn((t) => { const e = ring(t, -0.5); e.p.y += 0.25; return e; }, width, -0.28, 0.14, fabric(ck, 'web'), 90));
    const dark = plain('#141413', 1);
    dark.side = THREE.DoubleSide;
    g.add(sheet((a, b) => {
      const e = ring(a, -1);
      return { p: V3(lerp(0, e.p.x, 1 - b), 0.06, lerp(mid.z, e.p.z, 1 - b)), n: V3(0, 1, 0) };
    }, 40, 4, 0, dark));
  };
  return { at, ring, collar };
}
