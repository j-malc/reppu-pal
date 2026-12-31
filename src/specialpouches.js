// Pouches with a construction of their own: magazine, tool, dump, medical, Askare and Hatka. Units are cm.
import * as THREE from 'three';
import { HATKA_LOOP, HATKA_ROWS, PALS } from './gear.js';
import { UV_SPAN, fabric, plain } from './materials.js';
import { SoftBody, V3, box, cord, drape, lerp, mesh, ribbon, sewn, sheet, slab, smooth, srBuckle } from './shapes.js';
import { BACK, LOOP, UP, curvedLoopPanel, overTop, palsRow, panel } from './webbing.js';
import { backStraps, cup, hatkaLoop, overBrow, piping, pouchBody, stitches, zipPull, zipPulls } from './pouches.js';
import { aroundBar } from './strapends.js';

// Binding tape folded over a cut edge: an even width all along, however the edge turns. `edge` is
// the edge as { p, n } points and `into` a point well inside the cloth.
function bindEdge(g, edge, into, material, width = 0.95) {
  const n = edge.length - 1;
  for (let pass = 0; pass < 5; pass++) for (const v of ['p', 'n']) {
    const was = edge.map((e) => e[v].clone());
    for (let k = 1; k < n; k++) edge[k][v].copy(was[k]).multiplyScalar(2).add(was[k - 1]).add(was[k + 1]).divideScalar(4);
  }
  for (const e of edge) e.n.normalize();
  const bands = edge.map((e, k) => e.n.clone().cross(edge[Math.min(n, k + 1)].p.clone().sub(edge[Math.max(0, k - 1)].p)).normalize());
  const mid = edge[n >> 1];
  if (bands[n >> 1].dot(into.clone().sub(mid.p)) < 0) for (const v of bands) v.negate();
  g.add(ribbon(edge.map((e, k) => e.p.clone().addScaledVector(bands[k], width / 2 - 0.08)), edge.map((e) => e.n), bands, width, -0.1, 0.13, material));
}

// The same on an edge that also turns corners: the tape is laid on the cloth itself. at(t, s) is the
// surface t along the edge and s cm up from it, both as the cloth was cut, and `length` the edge's.
function bindOver(g, at, length, material, width = 0.95) {
  const N = Math.round(length / 0.22);
  // Square across the edge from each point of it: how far along and how far up that is on the cloth.
  let steps = Array.from({ length: N + 1 }, (_, k) => {
    const t = k / N;
    const [a, b] = [Math.max(0, t - 0.004), Math.min(1, t + 0.004)];
    const along = at(b, 0).p.sub(at(a, 0).p).divideScalar(b - a);
    const up = at(t, 0.4).p.sub(at(t, 0).p).divideScalar(0.4);
    const skew = up.dot(along) / along.lengthSq();
    return [-skew, 1].map((v) => v / up.clone().addScaledVector(along, -skew).length());
  });
  const edge = steps.map((_, k) => at(k / N, 0).p);
  for (let pass = 0; pass < 12; pass++) {
    steps = steps.map((v, k) => v.map((x, i) => (steps[Math.max(0, k - 1)][i] + 2 * x + steps[Math.min(N, k + 1)][i]) / 4));
    // Keeps it the same width around the corners, where the cloth turns under it.
    if (pass % 3 === 1) steps = steps.map(([dt, ds], k) => {
      const { p } = at(Math.min(1, Math.max(0, k / N + dt * width)), ds * width);
      const wide = Math.min(...edge.slice(Math.max(0, k - 8), k + 9).map((q) => q.distanceTo(p)));
      return [dt, ds].map((v) => (v * width) / wide);
    });
  }
  // Folded around the edge: [up from it, off the cloth], from the inside out and up.
  const fold = [[0.35, -0.1], [-0.05, -0.1], [-0.1, 0.02], [-0.05, 0.13], [0.2, 0.13], [0.45, 0.13], [0.7, 0.13], [width - 0.04, 0.13], [width, 0.02]];
  const len = [0];
  for (let k = 1; k < fold.length; k++) len.push(len[k - 1] + Math.hypot(fold[k][0] - fold[k - 1][0], fold[k][1] - fold[k - 1][1]));
  g.add(sheet((a, b) => {
    const [s, off] = fold[Math.round(b * (fold.length - 1))];
    const [dt, ds] = steps[Math.round(a * N)];
    const e = at(Math.min(1, Math.max(0, a + dt * s)), ds * s);
    e.p.addScaledVector(e.n, off);
    return e;
  }, N, fold.length - 1, 0, material, length / width, len.at(-1) / width));
}

// The tuck tab under a lid: webbing that comes out from under the edge and lies down on the pouch,
// with a pinched fold to grab across it near the end. at(y) is the surface it lies on, `from` how
// far off that it starts.
function tuckTab(g, at, y0, y1, width, from, web) {
  const N = 72;
  const grip = lerp(y0, y1, 0.74);
  g.add(sewn((t) => {
    const y = lerp(y0, y1, t);
    const e = at(y);
    const out = Math.max(0, 1 - (y0 - y) / 1.8);
    const end = Math.max(0, (grip - y) / (grip - y1));
    e.p.addScaledVector(e.n, 0.04 + from * out * out * (3 - 2 * out) + 0.42 * Math.exp(-(((y - grip) / 0.17) ** 2)) + 0.1 * end * end);
    return e;
  }, width, 0, 0.15, web, N));
}

// Lidded magazine pouch: bound flap with a tuck tab, a wide reinforcing band around the bottom, a
// flat bound back panel and a shock cord around the middle.
export function liddedMag(type, def, ck) {
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const web = fabric(ck, 'web');
  const pipe = fabric(ck, 'piping');
  const body = pouchBody(type);
  const single = type === 'mag_1';
  const bandW = Math.min(4.6, h * 0.24);
  const lh = h * (single ? 0.56 : 0.5);
  const face = (x, y) => body.eval(V3(x, y, d));
  if (single) {
    // A strip of a lid goes straight over the top; the magazine shows at its sides.
    const mouth = h * 0.36;
    const shell = new THREE.Group();
    cup(shell, { w: w - 0.4, h: h - mouth, d: d - 0.1 }, { r: 0.8, wrinkle: 0.15, seed: 6 }, ck).collar(0.5);
    shell.position.y = -mouth;
    g.add(shell);
    g.add(new SoftBody(w - 1.8, h * 0.6, d - 1, { r: 0.45, crown: [0, 0, 0], wrinkle: 0, center: [0, -0.5 - h * 0.3, d / 2] }).mesh(plain('#1c1d1c', 0.6), 1.2));
    const back = 3;
    const length = lh - body.r + d - 2 * body.r + Math.PI * body.r + back - body.r;
    const [hw, cut] = [w / 2 - 0.35, 2.6];
    const half = (s) => hw - 1.5 * Math.max(0, 1 - s / cut) ** 1.5;
    // s runs from the front edge up and over to the back.
    const lid = (s, x) => {
      const e = overBrow(body, d, body.r, 0, lh, back)(s / length);
      e.p.x = x;
      e.n.setX(0).normalize();
      const front = Math.min(1, Math.max(0, (length - back - s) / 2));
      e.p.addScaledVector(e.n, 0.1 + 0.28 * front);
      return e;
    };
    g.add(sheet((a, b) => { const s = length * b; return lid(s, (2 * a - 1) * half(s)); }, 10, 44, 0.08, fabric(ck, 'lid')));
    const edge = [];
    for (let k = 0; k <= 60; k++) edge.push([length * (1 - k / 60), -1]);
    for (let k = 1; k < 24; k++) edge.push([0, (2 * k) / 24 - 1]);
    for (let k = 0; k <= 60; k++) edge.push([length * (k / 60), 1]);
    const run = edge.map(([s, x]) => { const e = lid(s, x * half(s)); e.p.addScaledVector(e.n, 0.04); return e; });
    bindEdge(g, run, lid(lh * 0.4, 0).p, web);
    g.add(panel(face, 0, -lh - 2.9, 5, 5.2, 0.24, fabric(ck, 'loop')));
    stitches(g, (t) => { const e = lid(5.2, lerp(-1.6, 1.6, t)); e.p.addScaledVector(e.n, 0.08); return e; }, 3.2, 0, pipe);
    for (const x of [-1.6, 1.6]) stitches(g, (t) => { const e = lid(lerp(1.4, 5.2, t), x); e.p.addScaledVector(e.n, 0.08); return e; }, 3.8, 0, pipe);
  } else {
    g.add(body.mesh(fabric(ck, 'body'), 0.6));
    const lw = w + 0.5;
    const ld = d + 0.45;
    const r = Math.min(1, d / 2 - 0.2);
    const mid = d / 2 + 0.1;
    const lid = new SoftBody(lw, lh, ld, {
      r, crown: [0.25, 0.4, 0.3], wrinkle: 0.15, seed: h, center: [0, -lh / 2 + 0.1, mid], openBottom: true,
      // The flap is a tongue: longest across the front, cut back steeply along the sides.
      warp: (q) => {
        const down = Math.max(0, 0.5 - q.y / lh);
        const rear = 0.5 - q.z / ld;
        q.y += down * (lh * 0.2 * (Math.abs(q.x) / (lw / 2)) ** 2.2 * (1 - rear) + lh * 0.62 * rear);
      },
    });
    g.add(lid.mesh(fabric(ck, 'lid'), 0.6));
    // Around the lid's lower edge: one side, the front, the other side.
    const [fx, fz] = [lw / 2 - r, ld / 2 - r];
    const plan = [];
    for (let k = 0; k < 24; k++) plan.push([-lw / 2, lerp(-ld / 2, fz, k / 24)]);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * (Math.PI / 2); plan.push([-fx - r * Math.cos(a), fz + r * Math.sin(a)]); }
    for (let k = 0; k <= 30; k++) plan.push([lerp(-fx, 0, k / 30), ld / 2]);
    for (const [x, z] of plan.slice(0, -1).reverse()) plan.push([-x, z]);
    const hem = -lh + 0.1;
    const dist = [0];
    for (let k = 1; k < plan.length; k++) dist.push(dist[k - 1] + Math.hypot(plan[k][0] - plan[k - 1][0], plan[k][1] - plan[k - 1][1]));
    bindOver(g, (t, s) => {
      const d = t * dist.at(-1);
      const k = Math.max(1, dist.findIndex((q) => q >= d - 1e-9));
      const [x, z] = [0, 1].map((i) => lerp(plan[k - 1][i], plan[k][i], (d - dist[k - 1]) / (dist[k] - dist[k - 1])));
      return lid.eval(V3(x, hem + 0.01 + s, mid + z));
    }, dist.at(-1) * 1.25, web);
    const front = (x, y) => lid.eval(V3(x, y, d + 1));
    stitches(g, (t) => front(lerp(-1.6, 1.6, t), -lh * 0.6), 3.2, 0, pipe);
    for (const x of [-1.6, 1.6]) stitches(g, (t) => front(x, lerp(-lh * 0.6, -lh + 1.1, t)), lh * 0.4 - 1.1, 0, pipe);
  }
  const bandTop = -h + 1 + bandW;
  tuckTab(g, (y) => { const e = face(0, y); e.p.addScaledVector(e.n, single ? 0.24 : 0.16 * Math.min(1, Math.max(0, (bandTop + 0.7 - y) / 0.6))); return e; }, -lh + 0.9, -lh - 4.6, 2.5, 0.22, web);
  // Reinforcement around the lower end.
  g.add(sewn((t) => {
    const a = lerp(-0.18, 1.18, t) * Math.PI;
    const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return body.eval(V3(-Math.cos(a) * k * (w / 2), -h + 1 + bandW / 2, d / 2 + Math.sin(a) * k * (d / 2)));
  }, bandW, 0, 0.14, fabric(ck, 'printwide'), 90));
  // It runs under the lid across the front.
  if (!single) g.add(shockCord((a, y) => {
    const e = body.eval(V3(Math.cos(a) * (w / 2), y, d / 2 + Math.sin(a) * (d / 2)));
    e.p.addScaledVector(e.n, -0.4 * Math.min(1, Math.max(0, (e.p.z - d + 1) / 0.7)));
    return e;
  }, -lh + 2.3, 0.02, ck));
  if (single) backPanel(g, def, ck, h * 0.96, -h * 0.03);
  else backPanel(g, def, ck, h * 0.86, -h * 0.13);
  backStraps(g, def, ck);
  return g;
}

// Open-top magazine pouch: stiff front, bound back panel standing a little taller, shock cord.
export function openMag(def, ck) {
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const tall = 1;
  const shell = new THREE.Group();
  const c = cup(shell, { w: w - 0.6, h: h - tall, d: d - 0.3 }, { r: 0.7, wrinkle: 0.1, seed: 6, z: 0.2 }, ck);
  c.collar(0.5);
  const front = (x, y) => c.at(V3(x, y, d));
  if (w > 6) {
    // Three webbing rows, two channels wide, for stacking another pouch.
    for (const y of [-1.7, -6.3, -10.9])
    {
      shell.add(sewn((t) => c.ring(lerp(-0.1, 0.6, t), y), PALS.webbing, 0, 0.16, fabric(ck, 'printweb'), 80));
      for (const x of [-3.4, 0, 3.4]) shell.add(sewn((t) => front(x + (t - 0.5) * 0.18, y), PALS.webbing * 0.94, 0.05, 0.22, fabric(ck, 'tack'), 1));
    }
  } else {
    shell.add(sewn((t) => front(0, lerp(-0.75, -(h - tall) + 0.4, t)), 3, 0.02, 0.2, fabric(ck, 'printwide'), 24));
  }
  for (const [y, tilt] of w > 6 ? [[-3.9, 0.25], [-8.5, -0.25]] : [[-2.6, 0], [-4.7, 0]])
    shell.add(shockCord((a, yy) => c.ring(((a / (Math.PI * 2)) % 1 + 1) % 1, yy), y, tilt, ck));
  shell.position.y = -tall;
  g.add(shell);
  backPanel(g, def, ck, h, 0);
  backStraps(g, def, ck);
  return g;
}

function shockCord(ring, y, tilt, ck) {
  const pts = Array.from({ length: 72 }, (_, k) => {
    const a = (k / 72) * Math.PI * 2;
    const { p, n } = ring(a, y + tilt * Math.sin(a));
    p.addScaledVector(n, 0.13);
    // It passes between the pouch and its back panel.
    p.z = Math.max(p.z, 0.1);
    return p;
  });
  return cord(pts, 0.15, fabric(ck, 'bungee'), true, 160);
}

// Flat back with binding tape around its edge.
function backPanel(g, def, ck, height, top) {
  const w = def.dims.w;
  const r = 1.2;
  const panelBody = new SoftBody(w, height, 0.5, { r: 0.24, crown: [0, 0, 0], wrinkle: 0, center: [0, top - height / 2, 0.1],
    // Corners drawn in to the same curve as the binding.
    warp: (q) => {
      const ax = Math.abs(q.x) - (w / 2 - r);
      const ay = Math.abs(q.y) - (height / 2 - r);
      const l = Math.hypot(ax, ay);
      if (ax <= 0 || ay <= 0 || l <= r) return;
      q.x = Math.sign(q.x) * (w / 2 - r + (ax * r) / l);
      q.y = Math.sign(q.y) * (height / 2 - r + (ay * r) / l);
    } });
  g.add(panelBody.mesh(fabric(ck, 'body'), 0.5));
  const pts = [];
  for (const [cx, cy, a0] of [[w / 2 - r, top - r, 0], [-w / 2 + r, top - r, 90], [-w / 2 + r, top - height + r, 180], [w / 2 - r, top - height + r, 270]])
    for (let k = 0; k <= 6; k++) { const a = ((a0 + k * 15) * Math.PI) / 180; pts.push(V3(cx + r * Math.cos(a), cy + r * Math.sin(a), 0.2)); }
  pts.push(pts[0].clone());
  // Enough points along the straight sides to bend with what it is mounted on.
  for (let k = pts.length - 1; k > 0; k--) {
    const n = Math.floor(pts[k].distanceTo(pts[k - 1]));
    for (let i = n; i > 0; i--) pts.splice(k, 0, pts[k - 1].clone().lerp(pts[k + n - i], i / (n + 1)));
  }
  const c = V3(0, top - height / 2, 0.2);
  const nrm = pts.map((p) => p.clone().sub(c).setZ(0).normalize());
  g.add(ribbon(pts, nrm, V3(0, 0, 1), 0.85, -0.2, 0.12, fabric(ck, 'web')));
}

// A strip of extra wide webbing with real thickness: fn(a, b) is its inner side, `su` and `sv` its size
// in cm along a and b.
function webStrip(fn, nx, ny, thick, material, su, sv) {
  const pos = [];
  const uv = [];
  const idx = [];
  const add = (a, b, up) => {
    const { p, n } = fn(a, b);
    p.addScaledVector(n, up * thick);
    pos.push(p.x, p.y, p.z);
    uv.push((a * su) / UV_SPAN, (b * sv) / UV_SPAN);
  };
  const quads = (cols, rows, from, flip) => {
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = from + j * (cols + 1) + i;
      const [p, q] = flip ? [k + cols + 1, k + 1] : [k + 1, k + cols + 1];
      idx.push(k, p, q, k + cols + 2, q, p);
    }
  };
  const c = fn(0.5, 0.5);
  const face = fn(0.6, 0.5).p.sub(c.p).cross(fn(0.5, 0.5 + 1 / ny).p.sub(c.p)).dot(c.n) < 0;
  for (const up of [1, 0]) { const from = pos.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) add(i / nx, j / ny, up); quads(nx, ny, from, up ? face : !face); }
  for (const a of [0, 1]) { const from = pos.length / 3; for (let j = 0; j <= ny; j++) for (const up of [0, 1]) add(a, j / ny, up); quads(1, ny, from, face === (a === 1)); }
  for (const b of [0, 1]) { const from = pos.length / 3; for (const up of [0, 1]) for (let i = 0; i <= nx; i++) add(i / nx, b, up); quads(nx, 1, from, face === (b === 1)); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return mesh(geo, material);
}

// The bag of an Askare, W across and H high, with its top edge at y = 0 and its back at z = 0.
export const askareBag = (W, H, d) => new SoftBody(W, H, d, { r: 2.4, crown: [0.8, 0.7, 1], wrinkle: 0.25, seed: 5, center: [0, -H / 2, d / 2] });
// How far the middles of its webbing are below that edge: the two rows on the front, and the two on both sides.
const [ASKARE_FRONT, ASKARE_SIDES] = [[5.39, 13.01], [9.6, 14.68]];
const ASKARE_LOOP = { green: '#5b5b46', brown: '#af9676' };

// Askare hip pack, W across and H high.
export function askareBody(W, H, def, ck, down = V3(0, -1, 0)) {
  const { d } = def.dims;
  const g = new THREE.Group();
  const web = fabric(ck, 'printweb');
  const tack = fabric(ck, 'tack');
  const pipe = fabric(ck, 'piping');
  const body = askareBag(W, H, d);
  g.add(body.mesh(fabric(ck, 'body'), 0.8));
  g.add(piping(body, W, H, d - 0.9, pipe));
  g.add(piping(body, W, H, 0.9, pipe, 0.12));
  g.add(sewn(overTop(body, W, body.r, d * 0.5, 7), 1.6, 0.01, 0.07, pipe, 110));
  g.add(sewn(overTop(body, W, body.r, d * 0.5, 7), 0.62, 0.02, 0.16, plain('#1b1b1a'), 110));
  const zipReach = W / 2 - body.r + (Math.PI / 2) * body.r + 7 - body.r;
  // Stood on end, the pulls hang along the zip's top run instead of down its side.
  zipPulls(g, overTop(body, W, body.r, d * 0.5, 7), (x) => (zipReach + x) / (2 * zipReach), down.y ? zipReach - 0.5 : -W * 0.1, ck, down);
  const front = (x, y) => body.eval(V3(x, y, d));
  for (const x of [-9.4, 9.4]) {
    const wave = (k) => 0.12 + 0.2 * Math.abs(Math.sin((k / 48) * 4 * Math.PI)) ** 0.6;
    g.add(sewn((t) => front(x, lerp(-0.8, -H + 0.8, t)), PALS.webbing, 0, wave, web, 48));
    for (const k of [1, 2, 3]) g.add(sewn((t) => front(x, lerp(-0.8, -H + 0.8, k / 4) + (t - 0.5) * 0.2), PALS.webbing * 0.94, 0.05, 0.2, tack, 1));
  }
  for (const y of ASKARE_FRONT) {
    g.add(sewn((t) => front(lerp(-W / 2 + 1, W / 2 - 1, t), -y), PALS.webbing, 0.2, 0.42, web, 60));
    // Sewn down once beyond the loop field, which leaves two channels.
    for (const x of [-12.8, 12.8]) g.add(sewn((t) => front(x + (t - 0.5) * 0.2, -y), PALS.webbing * 0.94, 0.2, 0.45, tack, 1));
  }
  // A seam down the middle, and the loop field with it, sewn down all around.
  const flat = drape(front, 0, -9.2, 15, 10);
  const over = (x, y) => { const e = flat(x, y); e.p.addScaledVector(e.n, 0.32); return e; };
  const thread = fabric(ck, 'groove', ASKARE_LOOP);
  g.add(sewn((t) => front(0, lerp(-0.6, -H + 0.6, t)), 0.16, 0, 0.07, pipe, 40));
  g.add(slab(over, 0, -9.2, 15, 10, -0.9, LOOP, fabric(ck, 'loop', ASKARE_LOOP)));
  const seam = (x0, y0, x1, y1) => stitches(g, (t) => over(lerp(x0, x1, t), -9.2 + lerp(y0, y1, t)), Math.hypot(x1 - x0, y1 - y0), LOOP - 0.03, thread);
  for (const s of [-1, 1]) { seam(-7.2, 4.7 * s, 7.2, 4.7 * s); seam(7.2 * s, -4.7, 7.2 * s, 4.7); }
  seam(0, 4.7, 0, -4.7);
  // Small woven tab hanging out from under it, without the name.
  g.add(slab(front, 4.6, -14.7, 4.4, 1.5, 0, 0.45, plain('#1b1b1c', 0.9)));
  for (let k = 0; k < 2; k++) for (const sx of [-1, 1])
    palsRow(g, (u) => body.eval(V3((sx * W) / 2, -ASKARE_SIDES[k], d / 2 + (u - PALS.colPitch) * 0.9)), 2, web, tack, -0.1);
  return g;
}

// Plain, lying down or upright, with a two-way zip over its top from side to side between two seams, its pulls on top.
// Loops of webbing at both ends of the zip, and a label on the front.
function plainPouch(type, def, ck) {
  const { w, h, d } = def.dims;
  const g = new THREE.Group();
  const body = pouchBody(type);
  const cloth = fabric(ck, 'body');
  const thread = fabric(ck, 'piping');
  const { r } = body;
  g.add(body.mesh(cloth, 0.7));
  for (const z of [0.6, d - 0.6]) g.add(piping(body, w, h, z, thread, 0.12));
  const line = (z) => overTop(body, w, r, z, def.zipDrop);
  const mid = d * 0.5;
  // The edges of the cloth on either side of the teeth.
  for (const s of [-1, 1]) {
    g.add(sewn(line(mid + s * 0.85), 0.9, 0, 0.13, cloth, 90));
    stitches(g, line(mid + s * 1.1), w + 2 * def.zipDrop - 3, 0.12, thread);
  }
  g.add(sewn(line(mid), 0.8, 0, 0.08, plain('#1a1a18'), 90));
  for (const sx of [-1, 1]) {
    // Seam that closes off the zip.
    g.add(sewn((t) => body.eval(V3((sx * w) / 2, -def.zipDrop - 0.1, lerp(0.8, d - 0.8, t))), 0.3, 0, 0.12, thread, 14));
    const { p } = body.eval(V3((sx * w) / 2, -def.zipDrop + 0.9, mid));
    g.add(sewn((t) => { const a = lerp(-0.1, 1.1, t) * Math.PI; return { p: p.clone().add(V3(sx * 1.5 * Math.sin(a), 0.5 * Math.cos(a) - 0.5 * Math.sin(a), 0)), n: V3(sx * Math.sin(a), Math.cos(a), 0).normalize() }; }, 1.9, 0, 0.14, fabric(ck, 'web'), 16));
  }
  // Both pulls lie on top toward one end.
  for (const [k, x] of (w > h ? [0.5, w / 2 - r - 5] : [-2.4, 1]).entries()) {
    const { p, n } = body.eval(V3(x, 0, mid));
    const along = V3(1, 0, 0).addScaledVector(n, -n.x).normalize();
    // They hang down with the cloth where it curves away.
    const drop = (t) => { const q = p.clone().addScaledVector(along, t); return Math.min(0, body.eval(V3(Math.min(q.x, w / 2 - 1), 0, mid)).p.y - q.y); };
    zipPull(g, p.clone().addScaledVector(n, 0.12), n, along, ck, w > h ? undefined : drop, k ? 0.8 : 0.9);
  }
  // Label without the name, as plain bars.
  const front = (x, y) => body.eval(V3(x, y, d));
  const y = -(w > h ? 0.7 : 0.78) * h;
  g.add(panel(front, 0, y, 5.8, 3.3, 0.14, fabric(ck, 'tack')));
  for (const [dy, wide, tall] of [[0.6, 3.6, 0.36], [-0.3, 2, 0.17], [-0.75, 2.6, 0.17]]) g.add(panel(front, 0, y + dy, wide, tall, 0.2, plain('#cfcabb', 0.9)));
  backStraps(g, def, ck, body);
  return g;
}

// The mouth of a Hatka, rolled down once into a flat band. It runs across the front, bends around both sides and comes
// back behind, where the webbing sewn along its edge comes out of either end and meets in a buckle.
function rolledMouth(g, def, ck) {
  const tall = 3.5;
  const y = def.over - tall / 2;
  const [half, front, back, turn] = [8.4, 10, 5.1, 1.7];
  const end = 4.7;
  // Seen from above, half of the band's middle line: from the middle of the front around to its end behind.
  const line = [];
  const arc = (cx, cz, a0) => { for (let k = 0; k <= 8; k++) { const a = a0 + (k / 8) * (Math.PI / 2); line.push([cx + turn * Math.cos(a), cz - turn * Math.sin(a)]); } };
  for (let x = 0; x < half - turn; x += 0.55) line.push([x, front]);
  arc(half - turn, front - turn, -Math.PI / 2);
  for (let z = front - turn - 0.5; z > back + turn; z -= 0.5) line.push([half, z]);
  arc(half - turn, back + turn, 0);
  for (let x = half - turn - 0.4; x > end; x -= 0.4) line.push([x, back]);
  line.push([end, back]);
  const path = [...line.slice(1).map(([x, z]) => [-x, z]).reverse(), ...line];
  const n = path.length - 1;
  const far = [0];
  for (let k = 1; k <= n; k++) far.push(far[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  const sides = 36;
  const [pos, uv, idx] = [[], [], []];
  const bent = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  path.forEach(([x, z], k) => {
    const [a, b] = [path[Math.max(0, k - 1)], path[Math.min(n, k + 1)]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Away from the middle of the bag.
    const out = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    const left = Math.min(far[k], far[n] - far[k]);
    // Thick where all of it is rolled up, and pressed flat where it ends.
    const deep = lerp(0.5, 1.1, smooth(left / 4.5)) * (1 - 0.35 * (1 - smooth(left / 0.5)));
    const high = (tall / 2) * (1 - 0.1 * (1 - smooth(left / 0.6)));
    const s = far[k];
    for (let q = 0; q <= sides; q++) {
      const t = (q / sides) * 2 * Math.PI;
      const [up, away] = [bent(Math.sin(t), 0.62), bent(Math.cos(t), 0.75)];
      const crease = 0.09 * Math.sin(s * 0.9 + 1.1 * up) + 0.06 * Math.sin(s * 2.3 - 1.7 * up + 1);
      const o = deep * away * (1 + 0.1 * Math.max(0, -up)) + crease * away;
      pos.push(x + out[0] * o, y + high * up + 0.1 * Math.sin(s * 0.55 + 2) * smooth(left / 3), z + out[1] * o);
      uv.push(s / UV_SPAN, ((q / sides) * (2 * tall + 3)) / UV_SPAN);
    }
  });
  const row = sides + 1;
  for (let k = 0; k < n; k++) for (let q = 0; q < sides; q++) { const a = k * row + q; idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); }
  for (const k of [0, n]) {
    const c = pos.length / 3;
    pos.push(path[k][0], y, path[k][1]);
    uv.push(uv[2 * k * row], 0);
    for (let q = 0; q < sides; q++) { const a = k * row + q; idx.push(...(k ? [c, a + 1, a] : [c, a, a + 1])); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // One shading across the line where the way around it starts and ends.
  const nor = geo.attributes.normal;
  for (let k = 0; k <= n; k++) {
    const [a, b] = [k * row, k * row + sides];
    const both = V3(0, 0, 0).fromBufferAttribute(nor, a).add(V3(0, 0, 0).fromBufferAttribute(nor, b)).normalize();
    for (const v of [a, b]) nor.setXYZ(v, ...both);
  }
  g.add(mesh(geo, fabric(ck, 'body')));
  // The cloth of its back, coming up into the roll behind the buckle.
  g.add(new SoftBody(2 * half - 1.2, 5, 4.2, { r: 1.6, crown: [0.3, 0.5, 0.2], wrinkle: 0.5, seed: 6, center: [0, y - 1.6, back + 2.5] }).mesh(fabric(ck, 'body'), 0.6));

  const web = fabric(ck, 'web');
  const clip = srBuckle(fabric(ck, 'hardware'), web);
  clip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP, V3(1, 0, 0), BACK));
  clip.position.set(0, y, back + 0.3);
  g.add(clip);
  for (const sx of [-1, 1]) {
    const run = [1.95, 2.6, 3.4, 4.2, end + 0.6].map((x) => V3(sx * x, y, back));
    g.add(ribbon(run, run.map(() => BACK), UP, PALS.webbing, -0.1, 0.1, web));
  }
}

export const SPECIAL = {
  horizontal_1l: (def, ck) => plainPouch('horizontal_1l', def, ck),
  horizontal_3l: (def, ck) => plainPouch('horizontal_3l', def, ck),
  vertical_2l: (def, ck) => plainPouch('vertical_2l', def, ck),
  vertical_4l: (def, ck) => plainPouch('vertical_4l', def, ck),
  vertical_6l: (def, ck) => plainPouch('vertical_6l', def, ck),
  // Worn, it lies 35 wide. On a pack it is stood on end.
  askare(def, ck) {
    const g = askareBody(def.dims.h, def.dims.w, def, ck, V3(-1, 0, 0));
    const out = new THREE.Group();
    g.rotation.z = Math.PI / 2;
    g.position.set(-def.dims.w / 2, -def.dims.h / 2, 0);
    out.add(g);
    return out;
  },
  askare_belt: (def, ck) => askareBody(def.dims.w, def.dims.h, def, ck),

  // Roll-top day pack without its shoulder straps, as it rides on the front of a bigger pack.
  hatka_12l(def, ck) {
    const { w, h, d } = def.dims;
    const g = new THREE.Group();
    const web = fabric(ck, 'web');
    const tack = fabric(ck, 'tack');
    const body = pouchBody('hatka_12l');
    g.add(body.mesh(fabric(ck, 'body'), 0.8));
    const front = (x, y) => body.eval(V3(x, y - h, d));
    // Webbing runs right around to the side seams, this far from the one down the middle. It has four channels either
    // way, a little wider than most, and a short end.
    const [reach, channel] = [19, 4.06];
    const around = (y) => (t) => {
      const half = w / 2;
      const run = 2 * reach;
      const s = (t - 0.5) * run;
      const a = Math.abs(s);
      const sg = Math.sign(s) || 1;
      const r = 4.6;
      const flat = half - r;
      if (a <= flat) return front(s, y);
      const q = Math.min((a - flat) / r, Math.PI / 2);
      const back = Math.max(0, a - flat - (Math.PI / 2) * r);
      return body.eval(V3(sg * (flat + r * Math.sin(q)), y - h, d - r * (1 - Math.cos(q)) - back));
    };
    for (const y of HATKA_ROWS) {
      g.add(sewn(around(y), PALS.webbing, 0, (k) => 0.12 + 0.2 * Math.abs(Math.sin(((k / 100 - 0.5) * 2 * reach * Math.PI) / channel)) ** 0.6, fabric(ck, 'printweb'), 100));
      for (let c = -4; c <= 4; c++) g.add(sewn((t) => around(y)(0.5 + (c * channel) / (2 * reach) + (t - 0.5) * 0.005), PALS.webbing * 0.94, 0.05, 0.2, tack, 1));
    }
    // Level edges, though the bag narrows toward the top.
    const level = (x, y) => { const e = front(x || 0.01, y); return front((x * x) / (x ? e.p.x : 1), y); };
    g.add(curvedLoopPanel(level, 0, HATKA_LOOP, 14.6, 10, ck, 0.3));
    g.add(sewn((t) => front(0, lerp(1.5, 41, t)), 0.16, 0, 0.07, fabric(ck, 'piping'), 40));
    // The seam down the middle goes through the panel too.
    const onPanel = drape(level, 0, HATKA_LOOP, 14.6, 10);
    stitches(g, (t) => onPanel(0, HATKA_LOOP + lerp(4.7, -4.7, t)), 9.4, 0.3 + LOOP - 0.02, fabric(ck, 'tack'));
    rolledMouth(g, def, ck);
    // Webbing loops standing up along the bottom seam, and the ones its shoulder straps come off.
    for (const x of [-7, 7]) {
      const at = body.eval(V3(x, -h + 1.1, d - 0.6));
      g.add(sewn((t) => { const a = lerp(-0.2, 1.2, t) * Math.PI; return { p: at.p.clone().addScaledVector(at.n, 0.9 * Math.sin(a)).add(V3(0, 0.32 * Math.cos(a), 0)), n: at.n.clone().multiplyScalar(Math.sin(a)).add(V3(0, Math.cos(a), 0)).normalize() }; }, 2.4, 0, 0.14, web, 14));
    }
    for (const sx of [-1, 1]) g.add(aroundBar(hatkaLoop(body, sx, -h, 0), web));
    return g;
  },

  // One wide webbing strip folded over, elastic down the sides, hook-and-loop flap with a pull tab.
  multitool_pouch(def, ck) {
    const { w, h, d } = def.dims;
    const g = new THREE.Group();
    const web = fabric(ck, 'printweb');
    const body = pouchBody('multitool_pouch');
    g.add(body.mesh(fabric(ck, 'tack'), 0.6));
    const r = Math.min(body.r, d / 2 - 0.05);
    const wide = fabric(ck, 'printwide');
    // It runs on around the bottom, so front and back are one piece.
    const over = overBrow(body, d, r, 0, h - r, h - r);
    g.add(sewn(over, w, 0.02, 0.16, wide, 70));
    g.add(sewn((t) => {
      const a = lerp(0, Math.PI, t);
      return body.eval(V3(0, -h + r - r * Math.sin(a), d / 2 + (d / 2) * Math.cos(a)));
    }, w, 0.02, 0.16, wide, 24));
    g.add(sewn(overBrow(body, d, r, 0, 9.6, 1.5), w * 0.98, 0.18, 0.34, wide, 60));
    g.add(sewn((t) => { const e = body.eval(V3(0, lerp(-9, -12.8, t), d)); e.p.addScaledVector(e.n, 0.2 + 0.35 * t); return e; }, 2.5, 0, 0.2, web, 8));
    backStraps(g, def, ck);
    return g;
  },

  // Two strips of extra wide webbing. One is the back, the bottom, the front and, over the top, the
  // flap; the other goes around the middle. The corners between them are open.
  etool_pouch(def, ck) {
    const { w, h, d } = def.dims;
    const g = new THREE.Group();
    const wide = fabric(ck, 'wideweb');
    const thread = fabric(ck, 'zipper');
    const T = 0.24;
    const zf = (y) => d - 1.35 + 0.3 * Math.sin((Math.PI * -y) / h);
    // Side view of the long strip, as [y, z] from the front's upper edge around to the flap's end.
    const line = [];
    const arc = (cy, cz, r, a0, a1) => { for (let k = 0; k <= 8; k++) { const a = lerp(a0, a1, k / 8); line.push([cy + r * Math.cos(a), cz + r * Math.sin(a)]); } };
    for (let y = -3.4; y > -h + 1.6; y -= 0.8) line.push([y, zf(y)]);
    arc(-h + 1.4, zf(-h + 1.4) - 1.4, 1.4, Math.PI / 2, Math.PI);
    arc(-h + 1.4, 1.5, 1.4, Math.PI, 1.5 * Math.PI);
    for (let y = -h + 2.4; y < -1.8; y += 1) line.push([y, 0.1]);
    arc(-1.6, 1.7, 1.6, -Math.PI / 2, 0);
    arc(-1.9, zf(-1.9) - 1.55, 1.9, 0, Math.PI / 2);
    for (let y = -2.7; y > -16.2; y -= 0.75) line.push([y, zf(y) + 0.35 + 0.37 * Math.min(1, (-1.9 - y) / 2.4)]);
    line.push([-16.2, zf(-16.2) + 0.72]);
    const curve = new THREE.CatmullRomCurve3(line.map(([y, z]) => V3(0, y, z)), false, 'centripetal');
    curve.arcLengthDivisions = 400;
    const L = curve.getLength();
    const strip = (t, x) => {
      const p = curve.getPointAt(t);
      const q = curve.getTangentAt(t);
      return { p: p.setX(x), n: V3(0, q.z, -q.y).normalize() };
    };
    // Lower corners of the flap cut off.
    const half = (s) => 6.2 - 3 * Math.min(1, Math.max(0, 1 - s / 3.6));
    g.add(webStrip((a, b) => strip(b, (2 * a - 1) * half(L * (1 - b))), 6, 110, T, wide, 12.4, L));
    // Around the middle, sewn to the back; a little slack at its open edges.
    const [top, tall] = [-4.3, 11.7];
    const ring = (t, y) => {
      const r = 1.5;
      const a = (y - top) / tall + 0.5;
      const [x0, z0, z1] = [w / 2 - T - 0.12 * Math.sin(3.1 * a + 1), 0.05, zf(y) + T];
      const [fx, fz] = [x0 - r, (z1 - z0) / 2 - r];
      const sides = [2 * fx, (Math.PI / 2) * r, 2 * fz, (Math.PI / 2) * r];
      let q = ((t % 1) + 1) % 1 * 2 * sides.reduce((u, v) => u + v, 0);
      let f = 1;
      if (q >= sides.reduce((u, v) => u + v, 0)) { q -= sides.reduce((u, v) => u + v, 0); f = -1; }
      let [x, z, nx, nz] = [0, 0, 0, 1];
      if (q < sides[0]) [x, z] = [-fx + q, fz + r];
      else if ((q -= sides[0]) < sides[1]) { [nx, nz] = [Math.sin(q / r), Math.cos(q / r)]; [x, z] = [fx + r * nx, fz + r * nz]; }
      else if ((q -= sides[1]) < sides[2]) [x, z, nx, nz] = [fx + r, fz - q, 1, 0];
      else { q -= sides[2]; [nx, nz] = [Math.cos(q / r), -Math.sin(q / r)]; [x, z] = [fx + r * nx, -fz + r * nz]; }
      return { p: V3(f * x, y, (z0 + z1) / 2 + f * z), n: V3(f * nx, 0, f * nz) };
    };
    g.add(webStrip((a, b) => ring(b, top - tall * a), 8, 120, T, wide, tall, 2 * (w + d)));
    // Shade inside the openings.
    const dark = plain('#131312', 1);
    g.add(new SoftBody(11.6, h - 1.2, d - 2, { r: 1.2, crown: [0.2, 0.2, 0.2], wrinkle: 0, center: [0, -h / 2, (d - 1.3) / 2] }).mesh(dark, 2));
    g.add(new SoftBody(w - 1.2, tall - 1.6, d - 2.1, { r: 1, crown: [0.2, 0.2, 0.2], wrinkle: 0, center: [0, top - tall / 2, (d - 1.3) / 2] }).mesh(dark, 2));
    // Stitching: the tab's box, the flap's hem, and where the strips cross.
    const flap = (x, s) => { const e = strip(1 - s / L, x); e.p.addScaledVector(e.n, T); return e; };
    const row = (x0, s0, x1, s1) => stitches(g, (t) => flap(lerp(x0, x1, t), lerp(s0, s1, t)), Math.hypot(x1 - x0, s1 - s0), 0.05, thread);
    row(-2.9, 5.6, 2.9, 5.6);
    for (const f of [-1, 1]) { row(f * 2.9, 5.5, f * 2.9, 0.5); row(f * 3, 0.4, f * 5.8, 3.75); }
    row(-2.8, 0.4, 2.8, 0.4);
    for (const f of [-1, 1]) stitches(g, (t) => { const e = ring(0, top - tall + 0.5); e.p.x = f * lerp(3.6, 6.1, t); e.p.addScaledVector(e.n, T); return e; }, 2.5, 0, thread);
    tuckTab(g, (y) => ({ p: V3(0, y, zf(y) + T), n: V3(0, 0, 1) }), -15.5, -22.2, 3.2, 0.3, fabric(ck, 'web'));
    backStraps(g, def, ck);
    return g;
  },

  // Open-topped bucket with a bound rim and a dark drawcord collar inside.
  dump_pouch(def, ck) {
    const g = new THREE.Group();
    const c = cup(g, def.dims, { r: 3.6, wrinkle: 0.5, seed: 9 }, ck);
    c.collar(1.4);
    backStraps(g, def, ck);
    return g;
  },

  // Sideways tube, elastic-gathered at both ends, with a loop strip and stitched cross on the front.
  sifak_horizontal(def, ck) {
    const { w, h, d } = def.dims;
    const g = new THREE.Group();
    const body = pouchBody('sifak_horizontal');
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
    backStraps(g, def, ck);
    return g;
  },
};

// A cinched strap lies on the convex hull of whatever it wraps. Each strap is solved in a 2D
// cross-section ({x, z} points), sampled from the real surfaces, then swept into webbing.
