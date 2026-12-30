// Hook-backed gear: mesh trinket pouches and elastic organizers. Units are cm, in the frame all pouches
// are drawn in: x across, y down from the top edge, z out from the back.
import * as THREE from 'three';
import { UV_SPAN, fabric, plain } from './materials.js';
import { V3, lerp, mesh, slab, smooth } from './shapes.js';
import { lies } from './layout.js';


// A mesh from a list of points { p, n, uv, c } and the triangles between them. `c` is how much of the light
// reaches a point: what lies in folds and under loops is painted darker, which the lamps alone don't do.
function shape(points, triangles, material) {
  const geo = new THREE.BufferGeometry();
  const list = (name, size, get) => geo.setAttribute(name, new THREE.Float32BufferAttribute(points.flatMap(get), size));
  list('position', 3, ({ p }) => [p.x, p.y, p.z]);
  list('normal', 3, ({ n }) => [n.x, n.y, n.z]);
  list('uv', 2, ({ uv }) => uv);
  if (material.vertexColors) list('color', 3, ({ c = 1 }) => material.userData.dim.map((e) => c ** e));
  geo.setIndex(triangles);
  return mesh(geo, material);
}

// Grid of cloth, where at(i, j) gives a point. `flip` turns it to face the other way.
function sheet(nx, ny, at, material, flip = false) {
  const points = [];
  const triangles = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    points.push(at(i, j));
    if (i === nx || j === ny) continue;
    const a = j * (nx + 1) + i;
    const [b, c, d] = [a + 1, a + nx + 1, a + nx + 2];
    triangles.push(...(flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
  }
  return shape(points, triangles, material);
}

// Webbing or elastic along a list of { p, n }, `side` being the direction across it. It is one piece all
// the way around, with rounded edges, so that it stays closed when it is drawn swollen as the outline of a
// selected pouch. `c` is the light on its outside, and `under` that on its inside. `fine` is how much closer
// together its ribs are than in ordinary webbing.
function strap(path, side, width, thick, material, fine = 1) {
  const [a, b] = [width / 2, thick / 2];
  const half = [[a - 0.06, b, 0, 1], [a - 0.03, b, 0.7, 0.7], [a, 0, 1, 0], [a - 0.03, -b, 0.3, -1]];
  const deep = path[0].under === undefined ? [] : [[0, -b, 0, -1]];
  const section = [...half, ...deep, ...half.map(([x, z, nx, nz]) => [-x, z, -nx, nz]).reverse(), half[0]];
  const run = [0];
  for (let k = 1; k < path.length; k++) run.push(run[k - 1] + path[k].p.distanceTo(path[k - 1].p));
  const flip = path[1].p.clone().sub(path[0].p).cross(side).dot(path[0].n) < 0;
  return sheet(path.length - 1, section.length - 1, (i, j) => {
    const { p, n, c, under } = path[i];
    const [x, z, nx, nz] = section[j];
    return {
      p: p.clone().addScaledVector(side, x).addScaledVector(n, z),
      n: side.clone().multiplyScalar(nx).addScaledVector(n, nz).normalize(),
      uv: [(fine * run[i]) / width, x / width + 0.5],
      // Inside it is darkest in the middle, furthest from both ends of the loop.
      c: nz >= 0 || under === undefined ? c : x ? under : under * 0.35,
    };
  }, material, flip);
}

// Flat dashes of thread along a line, where at(cm) gives { p, n }. `side` is the direction across it.
function thread(length, side, at, material, pitch = 0.4, half = 0.027) {
  const count = Math.floor(length / pitch);
  const points = [];
  const triangles = [];
  for (let k = 0; k < count; k++) {
    const ends = [0.08, 0.92].map((t) => at(((k + t) * length) / count));
    for (const { p, n } of ends) for (const s of [-1, 1]) points.push({ p: p.clone().addScaledVector(side, s * half), n, uv: [s, k] });
    const a = 4 * k;
    const out = side.clone().cross(ends[1].p.clone().sub(ends[0].p)).dot(ends[0].n) > 0;
    triangles.push(...(out ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3]));
  }
  return shape(points, triangles, material);
}

// ---------------------------------------------------------------- trinket pouches

// By the pouch's width: how round its free corners are, how far along the top and the side the two corners with
// a loop are trimmed off, and how far the load draws in the edges between corners: left, right, bottom and top.
const OUTLINE = {
  10: { round: 1.95, trim: [1.9, 2.45], draw: [0.35, 0.31, 0.26, 0.2] },
  15: { round: 2.7, trim: [2.5, 2], draw: [0.34, 0.36, 0.52, 0.42] },
  20: { round: 3.2, trim: [2.6, 2.1], draw: [0.45, 0.6, 0.42, 0.5] },
};
// Half the width of the zip's tape that shows between the folded edges of the mesh, and how far from
// the zip the fold reaches.
const TAPE = 0.66;
const FOLD = 1.65;
// What is inside shows as soft boxes: where, how wide and tall, and how high, in parts of the pouch's own size.
// By the pouch's width.
const LOADS = {
  10: [[-0.4, -0.38, 0.55, 0.45, 0.24], [0.45, 0.4, 0.5, 0.4, 0.15], [0.5, -0.12, 0.4, 0.22, 0.06]],
  15: [[0.42, 0.42, 0.5, 0.42, 0.17], [-0.4, -0.45, 0.5, 0.4, 0.2], [0.45, -0.25, 0.35, 0.3, 0.07]],
  20: [[0.42, 0.4, 0.42, 0.36, 0.13], [-0.42, -0.45, 0.45, 0.4, 0.14], [-0.5, 0.15, 0.32, 0.3, 0.07], [0.45, -0.3, 0.34, 0.32, 0.08]],
};
// Folds: from the seam to where they run out, how deep and how wide. Most run straight across or straight down.
const FOLDS = {
  10: [[-1, 0.3, -0.5, 0.2, 0.17, 0.45], [-1, -0.25, -0.2, -0.36, 0.2, 0.5], [0.1, -1, 0.02, -0.5, 0.2, 0.5], [1, 0.1, 0.3, 0.02, 0.21, 0.5], [0.45, 1, 0.4, 0.35, 0.18, 0.5]],
  15: [
    [-1, 0.25, -0.5, 0.2, 0.2, 0.55], [-1, -0.2, -0.25, -0.27, 0.27, 0.6], [-1, -0.62, -0.5, -0.56, 0.18, 0.5], [-0.3, -1, -0.24, -0.45, 0.26, 0.6], [0.25, -1, 0.2, -0.6, 0.2, 0.5],
    [1, 0.1, 0.3, 0.18, 0.27, 0.6], [1, -0.32, 0.62, -0.25, 0.2, 0.5], [0.6, 1, 0.62, 0.55, 0.17, 0.5], [0.05, 1, 0.1, 0.4, 0.26, 0.6],
  ],
  20: [
    [-0.5, 1, -0.12, 0.45, 0.17, 0.8], [0.15, 1, 0.3, 0.2, 0.17, 0.75], [0.65, 1, 0.68, 0.3, 0.14, 0.7], [1, 0.45, 0.45, 0.4, 0.12, 0.65], [1, 0.05, 0.25, 0.1, 0.16, 0.75], [1, -0.45, 0.6, -0.15, 0.15, 0.8],
    [-1, 0.4, -0.55, 0.15, 0.14, 0.75], [-1, -0.02, -0.4, -0.08, 0.13, 0.65], [-1, -0.42, -0.3, -0.48, 0.15, 0.7], [-0.5, -1, -0.45, -0.35, 0.15, 0.7], [0, -1, -0.08, -0.4, 0.17, 0.75], [0.45, -1, 0.2, -0.6, 0.14, 0.75],
  ],
};
// The same things packed another way: as they are, half a turn around, or mirrored over the zip, so that pouches
// side by side differ. Which one it is depends on where on the loop a pouch lies.
const PACKED = [(x, y) => [x, y], (x, y) => [-x, -y], (x, y) => [-y, -x]];
export function packing(def, { col, row, turn }) {
  const [w, h] = lies(def, turn);
  return Math.abs(Math.floor(col / w) + Math.floor(row / h)) % PACKED.length;
}

// The lesser of two lengths, rounded over where they are about the same.
const lesser = (a, b, soft) => Math.min(a, b) - Math.max(0, soft - Math.abs(a - b)) ** 2 / (4 * soft);

// Two flat pieces of mesh sewn together around the edge and stuffed. x and y run from its middle here.
function cushion({ w, h, d }, way) {
  const { round, trim, draw } = OUTLINE[w];
  const [A, B] = [w / 2, h / 2];
  const packed = PACKED[way];
  // An edge is drawn in most somewhere around its middle, and wavers a little.
  const dip = (k, v) => { const u = (v - 0.2 * Math.sin(2.3 * k + 2.6 * way + w)) / 0.7; return 0.035 + 0.035 * Math.sin((5 + k) * v + 2 * k + 1.7 * way) + (u * u < 1 ? draw[k] * (1 - u * u) ** 2 : 0); };
  const edge = (k, v, across) => lerp(dip(k, v), dip(k + 1, v), smooth(across / 2 + 0.5));
  const steep = Math.hypot(1 / trim[0], 1 / trim[1]);
  // How far in from the seam a point lies, and how much nearer it is to a side than to the top or bottom.
  const place = (x, y) => {
    const [i, j] = [x / A, y / B];
    const [s, t] = [A - edge(0, j, i) - Math.abs(x), B - edge(2, i, j) - Math.abs(y)];
    const loop = x * y < 0;
    const r = loop ? 1 : round * (x > 0 === way > 0 ? 1.13 : 0.9);
    let near = s < r && t < r ? r - Math.hypot(r - s, r - t) : Math.min(s, t);
    if (loop) near = lesser(near, (s / trim[0] + t / trim[1] - 1) / steep, 0.6);
    if (near <= 0) return [near, 0.5];
    // Further in, a measure without a ridge where two edges are equally far takes over.
    const [S, T] = [s - (s * s) / (2 * (s + Math.abs(x))), t - (t * t) / (2 * (t + Math.abs(y)))];
    return [(near ** -4 + (S + T - Math.hypot(S, T)) ** -4) ** -0.25, T / (S + T)];
  };
  const inside = (x, y) => place(x, y)[0];
  const full = inside(0, 0);
  // The seam floats off the loop, lowest at the corners.
  const seam = (x, y) => d * (0.4 - 0.13 * (x / A) ** 2 * (y / B) ** 2);
  // The zip runs from the top left corner to the bottom right one. `beside` is the distance from it.
  const len = Math.hypot(w, h);
  const dir = [w / len, -h / len];
  const beside = (x, y) => (x * h + y * w) / len;

  // How far the load pushes the cloth out, `t` cm in from the seam.
  const loads = LOADS[w].map(([x, y, a, b, up]) => [...packed(x, y), ...(way === 2 ? [b, a] : [a, b]), up]);
  const fill = (x, y, t) => {
    const k = Math.max(0, t) / (0.8 * full);
    let more = 1;
    for (const [cx, cy, a, b, up] of loads) more += up * Math.exp(-(((x / A - cx) / a) ** 4) - ((y / B - cy) / b) ** 4);
    return (k / Math.cbrt(1 + k ** 3)) ** 0.62 * more;
  };
  const creases = FOLDS[w].map(([x0, y0, x1, y1, deep, wide]) => {
    const [[sx, sy], [ex, ey]] = [packed(x0, y0), packed(x1, y1)].map(([x, y]) => [x * A, y * B]);
    const [lx, ly] = [ex - sx, ey - sy];
    const long = Math.hypot(lx, ly);
    // A valley with a low ridge on both sides.
    return (x, y) => {
      const u = ((x - sx) * ly - (y - sy) * lx) / long / wide;
      const t = ((x - sx) * lx + (y - sy) * ly) / long ** 2;
      if (t > 1 || u * u > 9) return 0;
      return -deep * smooth((1 - t) / 0.7) * smooth((t + 0.4) / 0.65) * (1 - 1.1 * u * u) * Math.exp(-0.6 * u * u);
    };
  });
  // The cloth gathers where it is sewn, and lies smooth along the zip.
  const wave = 5.2 / (1.6 + 0.045 * w);
  const folds = (x, y, t, side) => {
    const loose = smooth((Math.abs(beside(x, y)) - 1.5) / 1.4);
    if (t <= 0 || loose === 0) return 0;
    const near = (t / 0.6) * Math.exp(1 - t / 0.6);
    const across = side * Math.sin(wave * y + 2.2 * Math.sin(0.43 * y + 0.4 * x + way) + x) + (1 - side) * Math.sin(wave * x + 2.2 * Math.sin(0.39 * x - 0.3 * y + way) + y);
    let deep = 0;
    for (const f of creases) deep += f(x, y);
    return loose * (0.06 * near * across * (0.5 + 0.5 * Math.sin(0.55 * x + 0.75 * y + 2 * way)) + smooth(t / 0.7) * deep);
  };

  // Heights on a grid, for the highest point and for how far the cloth runs from the middle to anywhere:
  // its pattern follows that, as on the real thing.
  const step = 0.3;
  const [nx, ny] = [Math.ceil(A / step), Math.ceil(B / step)];
  const row = 2 * nx + 1;
  const cells = new Float32Array(row * (2 * ny + 1)).map((_, k) => {
    const [x, y] = [((k % row) - nx) * step, (Math.floor(k / row) - ny) * step];
    return fill(x, y, inside(x, y));
  });
  const lift = (0.985 * d - seam(0, 0)) / cells.reduce((a, b) => Math.max(a, b));
  const run = [new Float32Array(cells.length), new Float32Array(cells.length)];
  for (let j = 0; j <= 2 * ny; j++) for (const s of [1, -1]) for (let i = 1; i <= nx; i++) {
    const k = j * row + nx + s * i;
    run[0][k] = run[0][k - s] + s * Math.hypot(step, lift * (cells[k] - cells[k - s]));
  }
  for (let i = 0; i < row; i++) for (const s of [1, -1]) for (let j = 1; j <= ny; j++) {
    const k = (ny + s * j) * row + i;
    run[1][k] = run[1][k - s * row] + s * Math.hypot(step, lift * (cells[k] - cells[k - s * row]));
  }
  const uv = (x, y) => {
    const [a, b] = [Math.min(2 * nx - 0.001, Math.max(0, x / step + nx)), Math.min(2 * ny - 0.001, Math.max(0, y / step + ny))];
    const k = Math.floor(b) * row + Math.floor(a);
    return run.map((v) => lerp(lerp(v[k], v[k + 1], a % 1), lerp(v[k + row], v[k + row + 1], a % 1), b % 1) / UV_SPAN);
  };

  const top = (x, y) => { const [t, side] = place(x, y); return seam(x, y) + lift * fill(x, y, t) + folds(x, y, t, side); };
  // Folds and the seam lie in their own shade.
  const light = (x, y) => { const [t, side] = place(x, y); return (0.78 + 0.22 * smooth(t / 0.7)) * Math.min(1.08, Math.exp(1.3 * folds(x, y, t, side))); };
  // Point on a panel, `off` cm above it.
  const on = (fn, x, y, off = 0, back = false) => {
    // Measured toward the middle, where there is always cloth.
    const [ex, ey] = [x > 0 ? -0.07 : 0.07, y > 0 ? -0.07 : 0.07];
    const z = fn(x, y);
    const n = V3((z - fn(x + ex, y)) / ex, (z - fn(x, y + ey)) / ey, 1).normalize();
    if (back) n.negate();
    return { p: V3(x, y, z).addScaledVector(n, off), n, uv: uv(x, y), c: light(x, y) };
  };
  // Where a line from a point inside meets the seam.
  const reach = (x, y, dx, dy) => {
    let [near, far] = [0, w + h];
    for (let k = 0; k < 26; k++) { const m = (near + far) / 2; if (inside(x + dx * m, y + dy * m) > 0) near = m; else far = m; }
    return near;
  };
  // Where the loop in the top left (-1) or bottom right corner (1) is sewn in, and which way that corner faces.
  const corner = (s) => {
    const out = V3(s / trim[0], -s / trim[1], 0).normalize();
    const p = V3(s * (A - trim[0]), -s * (B - trim[1]), 0);
    p.addScaledVector(out, reach(p.x, p.y, out.x, out.y));
    return { p: p.setZ(seam(p.x, p.y)), out };
  };
  return { inside, seam, top, on, reach, corner, dir, beside, len };
}

// Zip slider lying along y, its wide front toward +y, and its pull, which hangs down y from where it is
// hinged.
const arc = (cx, cy, r, from, to, n) => Array.from({ length: n + 1 }, (_, k) => { const a = ((from + ((to - from) * k) / n) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
function cut(outline, holes, depth, bevel) {
  const points = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(points(outline));
  shape.holes = holes.map((list) => new THREE.Path(points(list)));
  return new THREE.ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, steps: 1 }).translate(0, 0, bevel);
}
function slider(material) {
  const half = [[0.26, -0.67], [0.34, -0.3], [0.42, 0.1], [0.45, 0.38], [0.32, 0.67]];
  // Flat bridge over it, cut out as seen from the side.
  const bridge = cut([[0.2, -0.47], [0.42, -0.44], [0.53, -0.3], [0.53, 0.3], [0.42, 0.44], [0.2, 0.47], [0.2, 0.38], [0.42, 0.26], [0.42, -0.26], [0.2, -0.38]], [], 0.4, 0.04).rotateY(-Math.PI / 2).translate(0.2, 0, 0);
  return new THREE.Group().add(mesh(cut([...half, ...half.map(([x, y]) => [-x, y]).reverse()], [], 0.34, 0.08), material), mesh(bridge, material));
}
// Two rings in one: a small one around the bridge and a big one to pull at, this far from it.
const PULL = 1.2;
function pull(material) {
  return mesh(cut([...arc(0, 0, 0.39, 0, 180, 8), ...arc(0, -PULL, 0.49, 180, 360, 12)], [arc(0, 0, 0.32, 0, 360, 9).slice(1), arc(0, -PULL, 0.435, 0, 360, 12).slice(1)], 0.15, 0.035), material);
}

// The two panels of mesh.
function panels(g, c, { dims: { w, h }, hook }, net) {
  // Front: a grid that ends on the seam, closer together toward it, where the cloth curves most.
  const step = 0.26 + 0.0115 * w;
  const [nx, ny] = [2 * Math.round(w / step / 2), 2 * Math.round(h / step / 2)];
  const spread = (n) => Array.from({ length: n + 1 }, (_, k) => { const t = (2 * k) / n - 1; return lerp(t, Math.sin((t * Math.PI) / 2), 0.6); });
  const [S, T] = [spread(nx), spread(ny)];
  const seamAt = (s, t) => {
    const l = Math.hypot(s * w, t * h);
    const [x, y] = [(s * w) / l, (t * h) / l];
    const r = c.reach(0, 0, x, y);
    return [x * r, y * r];
  };
  const [low, high] = [-1, 1].map((t) => S.map((s) => seamAt(s, t)));
  const [left, right] = [-1, 1].map((s) => T.map((t) => seamAt(s, t)));
  // Between the four edges, evenly blended.
  const spot = (i, j) => {
    const [a, b] = [(S[i] + 1) / 2, (T[j] + 1) / 2];
    return [0, 1].map((k) => lerp(low[i][k], high[i][k], b) + lerp(left[j][k], right[j][k], a)
      - lerp(lerp(low[0][k], low[nx][k], a), lerp(high[0][k], high[nx][k], a), b));
  };
  // Sunk a little under the zip, so it doesn't come through what is sewn on there.
  const sink = (x, y) => -0.16 * (1 - smooth((Math.abs(c.beside(x, y)) - 0.7) / 0.7));
  // Both panels turn straight outward at the seam, so nothing opens up between them when they are drawn
  // swollen, as the outline of a selected pouch.
  const square = (q) => { q.n.setZ(0).normalize(); return q; };
  g.add(sheet(nx, ny, (i, j) => {
    const [x, y] = spot(i, j);
    const q = c.on(c.top, x, y, sink(x, y));
    return i % nx && j % ny ? q : square(q);
  }, net));

  // Back: from the seam to flat under the panel of hook. Nothing shows behind that.
  const [hw, hh] = hook.map((v) => v / 2);
  const flat = c.inside(hw, hh);
  const behind = (x, y) => { const k = 1 - Math.min(1, Math.max(0, c.inside(x, y)) / flat); return 0.18 + (c.seam(x, y) - 0.18) * (1 - Math.sqrt(1 - k * k)); };
  const around = [
    ...S.slice(0, -1).map((s, i) => [low[i], [s, -1]]), ...T.slice(0, -1).map((t, j) => [right[j], [1, t]]),
    ...S.slice(1).map((_, i) => [high[nx - i], [S[nx - i], 1]]), ...T.map((_, j) => [left[ny - j], [-1, T[ny - j]]]),
  ];
  const rings = 4;
  const rim = around.map(([[x, y], [s, t]]) => {
    const line = Array.from({ length: rings + 1 }, (_, j) => {
      const k = (j / rings) ** 1.4;
      return c.on(behind, lerp(x, s * hw * 0.94, k), lerp(y, t * hh * 0.94, k), 0, true);
    });
    square(line[0]);
    // The pattern of the mesh runs on around the edge.
    const out = [x - s * hw, y - t * hh];
    const l = Math.hypot(...out) * UV_SPAN;
    let gone = 0;
    for (let j = 1; j <= rings; j++) {
      gone += line[j].p.distanceTo(line[j - 1].p);
      line[j].uv = line[0].uv.map((v, i) => v + (out[i] / l) * gone);
    }
    return line;
  });
  g.add(sheet(rim.length - 1, rings, (i, j) => rim[i][j], net, true));
}

// Where the sliders are parked, as a part of the way down the zip, and how far each pull swings aside from
// hanging straight down, for the three ways of packing. By the pouch's width.
const PARKED = { 10: [0.1, 0.1, 0.1], 15: [0.47, 0.38, 0.62], 20: [0.5, 0.46, 0.55] };
const SWING = [[-0.45, 0.3], [0.5, -0.3], [-0.2, -0.65]];

// The zip from corner to corner, with the mesh folded back and sewn down along both sides of it.
function zip(g, c, w, ck, { way, turn }) {
  const [dx, dy] = c.dir;
  // Lines side by side, `e` from the middle, each ending on the seam.
  const ends = new Map();
  const reach = (e) => {
    if (!ends.has(e)) ends.set(e, [-1, 1].map((s) => s * c.reach(-dy * e, dx * e, s * dx, s * dy)));
    return ends.get(e);
  };
  const spot = (q, e) => [dx * q - dy * e, dy * q + dx * e];
  const count = Math.round(c.len / 0.55);
  // `profile` lists how far from the middle and how high above the mesh each line runs, and how much light it gets.
  const strip = (profile, material, uv) => g.add(sheet(count, profile.length - 1, (i, j) => {
    const [e, off, c1 = 1] = profile[j];
    const t = i / count;
    const q = lerp(...reach(e), lerp(t, (1 - Math.cos(t * Math.PI)) / 2, 0.6));
    const [x, y] = spot(q, e);
    // It runs into the seam at both ends.
    const s = c.on(c.top, x, y, lerp(0.02, off, smooth(c.inside(x, y) / 0.35)));
    return { ...s, c: s.c * c1, uv: uv ? uv(q, e) : s.uv };
  }, material));
  const across = V3(-dy, dx, 0);
  for (const s of [1, -1]) {
    const side = (list) => (s > 0 ? list : list.map(([e, ...more]) => [-e, ...more]).reverse());
    strip(side([[0.24, 0.02], [TAPE + 0.1, 0.02]]), fabric('black', 'body'), (q, e) => [q / UV_SPAN, e / UV_SPAN]);
    strip(side([[TAPE + 0.03, 0.0, 0.6], [TAPE, 0.07, 0.85], [TAPE + 0.07, 0.14, 1.06], [TAPE + 0.27, 0.1, 0.88], [TAPE + 0.55, 0.12, 1.04], [FOLD, 0.03, 0.9]]), fabric(ck, 'netfold'));
    const e = s * (TAPE + 0.27);
    const [from, to] = reach(e);
    // Sewn by hand and eye, so not quite straight.
    g.add(thread(to - from - 0.4, across, (q) => {
      const [x, y] = spot(from + 0.2 + q, e + 0.035 * Math.sin(1.3 * q + 2 * s + way) + 0.02 * Math.sin(3.1 * q + s));
      return c.on(c.top, x, y, 0.13 * smooth(c.inside(x, y) / 0.35));
    }, fabric(ck, 'tack'), 0.36, 0.02));
  }
  strip([[-0.35, 0.02], [-0.26, 0.13], [-0.05, 0.13], [0.05, 0.13], [0.26, 0.13], [0.35, 0.02]], fabric('black', 'coil'), (q, e) => [q / 0.5, 0.5 + e / 0.7]);

  // One slider on the small pouch, at the top. The others have two, which nearly meet.
  // `face` is which way along the zip a slider faces, `hang` the direction its pull hangs in.
  const metal = fabric('black', 'slider');
  const put = (o, y, z, p) => { o.applyMatrix4(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(p)); g.add(o); };
  const level = (v, n) => v.addScaledVector(n, -n.dot(v)).normalize();
  const place = (q, face, hang) => {
    const { p, n } = c.on(c.top, ...spot(q, 0), 0.05);
    const y = level(V3(dx * face, dy * face, 0), n);
    put(slider(metal), y, n, p);
    const from = p.clone().addScaledVector(y, -0.15).addScaledVector(n, 0.4);
    // Its far end lies on the mesh, unless that falls away so much that it rests on the slider.
    const down = c.on(c.top, from.x + (PULL + 0.2) * Math.cos(hang), from.y + (PULL + 0.2) * Math.sin(hang), 0.16).p.sub(from);
    const drop = -down.dot(n);
    const up = level(down, n).addScaledVector(n, -Math.min(0.25, drop / (PULL + 0.2))).normalize().negate();
    put(pull(metal), up, level(n.clone(), up), from);
  };
  const [start, end] = reach(0);
  const q = lerp(start, end, PARKED[w][way]);
  const straight = turn ? Math.PI : -Math.PI / 2;
  if (w < 12) place(q, -1, straight + SWING[way][0]);
  else for (const [k, s] of [-1, 1].entries()) place(q + 1.27 * s, -s, straight + SWING[way][k]);
}

// Webbing folded into a loop in a corner, which opens like a drop. `lift` is how far it is raised, from lying flat
// outward (0) to standing on end (90 degrees) and past that over the pouch, and `yaw` how far it is turned aside.
function cornerLoop({ p, out }, lift, yaw, web) {
  const [co, si] = [Math.cos(lift), Math.sin(lift)];
  const drop = [[0.16, -0.08], [0.75, -0.19], [1.4, -0.35], [1.95, -0.41], [2.38, -0.26], [2.5, 0], [2.38, 0.25], [1.95, 0.41], [1.4, 0.34], [0.75, 0.16], [0.16, 0.06]];
  const line = [[-0.5, -0.05], ...drop.map(([a, b]) => [a * co - b * si, a * si + b * co]), [-0.5, 0.05]];
  const pts = new THREE.CatmullRomCurve3(line.map(([a, b]) => V3(a, b, 0))).getPoints(18);
  const way = out.clone().applyAxisAngle(V3(0, 0, 1), yaw);
  return strap(pts.map((q, k) => {
    const t = pts[Math.min(18, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize();
    return { p: p.clone().addScaledVector(way, q.x).setZ(p.z + q.y), n: way.clone().multiplyScalar(-t.y).setZ(t.x) };
  }), V3(way.y, -way.x, 0), 2.54, 0.13, web, 1.6);
}
// On the bag they stand up and lean over the zip's ends, each a little differently, so that they stay clear of
// whatever lies next to the pouch. On the shelf they are pulled out flat.
const LOOPS = [[[1.88, 0.02], [2, 0]], [[1.98, -0.02], [1.93, 0.02]], [[1.92, 0], [2.03, 0.03]]];
const FLAT = [[0.22, 0], [0.3, 0]];

// `way` is how it is packed, one of three, or null for the picture on the shelf. `turn` says that it lies on its side.
export function trinketPouch(def, ck, { way = null, turn = false } = {}) {
  const { w, h } = def.dims;
  const g = new THREE.Group();
  const c = cushion(def.dims, way ?? 0);
  panels(g, c, def, fabric(ck, 'netting'));
  zip(g, c, w, ck, { way: way ?? 0, turn });
  (way === null ? FLAT : LOOPS[way]).forEach(([lift, yaw], k) => g.add(cornerLoop(c.corner(2 * k - 1), lift, yaw, fabric(ck, 'web'))));

  // Hook on the back, sewn on around the edge and from corner to corner.
  g.add(slab((x, y) => ({ p: V3(-x, y, 0.2), n: V3(0, 0, -1) }), 0, 0, ...def.hook, 0, 0.2, fabric(ck, 'loop')));
  const [a, b] = def.hook.map((v) => v / 2 - 0.35);
  for (const [x0, y0, x1, y1] of [[-a, -b, a, -b], [a, -b, a, b], [a, b, -a, b], [-a, b, -a, -b], [-a, -b, a, b], [-a, b, a, -b]]) {
    const l = Math.hypot(x1 - x0, y1 - y0);
    g.add(thread(l, V3((y0 - y1) / l, (x1 - x0) / l, 0), (q) => ({ p: V3(lerp(x0, x1, q / l), lerp(y0, y1, q / l), -0.015), n: V3(0, 0, -1) }), fabric(ck, 'tack'), 0.5));
  }

  g.position.y = -h / 2;
  return g;
}

// ---------------------------------------------------------------- organizers

// From one big loop to the next. They are equally wide on all three.
const LOOP_WIDE = 4.2;

// Elastic sewn to a strip of wide webbing with hook behind it: a row of big loops standing open, one folded
// flat past each end for a pen, and a tight layer of elastic under them all.
export function organizer(def, ck) {
  const { w, h, d } = def.dims;
  const [bw, bh] = def.hook;
  const g = new THREE.Group();
  const thick = 0.33;
  const elastic = fabric(ck, 'stretch');
  const tack = plain('#0f0f10', 1, 0.5);
  // The strip, with its edges turned down in one piece: drawn swollen, as the outline of a selected one,
  // it has to stay closed. Each line of the grid is { at, z, out, c }, from one edge to the other.
  const grid = (size, more) => {
    const from = [{ at: size / 2, z: 0, out: 1 }, { at: size / 2, z: thick - 0.06, out: 1 }, { at: size / 2 - 0.06, z: thick, out: 0 }, ...more].map((e) => ({ c: 1, z: thick, out: 0, ...e }));
    return [...from.map((e) => ({ ...e, at: -e.at, out: -e.out })), ...from.reverse()];
  };
  // Its cut ends are pale and frayed. Along the elastic it lies in shade.
  const X = grid(bw, [{ at: bw / 2 - 0.1, c: 1.9 }, { at: bw / 2 - 0.16 }, { at: bw / 3 }, { at: bw / 6 }]);
  for (const e of X) if (Math.abs(e.at) > bw / 2 - 0.1) e.c = 1.9;
  const Y = grid(bh, [{ at: 1.75 }, { at: 1.3, c: 0.55 }]);
  g.add(sheet(X.length - 1, Y.length - 1, (i, j) => {
    const [a, b] = [X[i], Y[j]];
    const z = Math.min(a.z, b.z);
    return { p: V3(a.at, b.at, z), n: V3(a.out, b.out, z < thick ? 0 : 1).normalize(), uv: [a.at / 0.72, b.at / bh + 0.5], c: a.c * b.c };
  }, fabric(ck, 'strip')));

  // Elastic through a list of [x, z, light on it, light inside], bent smoothly.
  const band = (points, out) => {
    const count = 2 * (points.length - 1);
    const [pts, lit] = [points.map(([x, z]) => V3(x, 0, z)), points.map(([, , c, under]) => V3(c, under ?? 0, 0))].map((list) => new THREE.CatmullRomCurve3(list, false, 'catmullrom', 0.5).getPoints(count));
    g.add(strap(pts.map((p, k) => {
      const t = pts[Math.min(count, k + 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize();
      return { p, n: V3(-t.z, 0, t.x).multiplyScalar(out), c: Math.max(0.05, lit[k].x), under: points[0][3] === undefined ? undefined : Math.max(0.05, lit[k].y) };
    }), V3(0, 1, 0), 2.5, 0.1, elastic));
  };
  const first = (-LOOP_WIDE * def.loops) / 2;
  const low = thick + 0.06;
  band(Array.from({ length: def.loops + 1 }, (_, k) => [first + k * LOOP_WIDE, low, 0.14]), 1);
  const up = d - 0.2;
  for (let k = 0; k < def.loops; k++) {
    const a = first + k * LOOP_WIDE;
    const b = a + LOOP_WIDE;
    // It rises from its seam, in the shade of the one before if there is one, runs flat, and turns back in a
    // crease that hangs over the next one.
    const [dim, half] = k ? [0.08, 0.45] : [0.35, 0.75];
    band([
      [a + 0.03, low + 0.1, 0.05, 0.1], [a + 0.27, low + 0.18, dim, 0.1], [a + 0.56, low + 0.55, half, 0.12], [a + 0.86, low + 1.15, 0.95, 0.2], [a + 1.25, up - 0.07, 1, 0.35], [(a + b) / 2, up, 1, 0.42],
      [b - 0.35, up - 0.02, 1, 0.35], [b + 0.1, up - 0.08, 1.05, 0.3], [b + 0.18, up - 0.24, 0.6, 0.25], [b + 0.04, up - 0.7, 0.15, 0.15], [b - 0.12, low + 0.65, 0.06, 0.1], [b - 0.08, low + 0.1, 0.05, 0.1],
    ], 1);
  }
  // `v` is how far out from the seam.
  const tip = w / 2 + first - 0.09;
  for (const s of [-1, 1]) band([[0, 0.13, 0.12], [0.22, 0.2, 0.5], [0.6, 0.27, 0.95], [tip - 0.25, 0.25, 1], [tip - 0.02, 0.18, 1.1], [tip, 0.12, 0.8], [tip - 0.12, 0.05, 0.4], [0.6, 0.03, 0.2], [0, 0.02, 0.1]].map(([v, z, c]) => [s * (v - first), low + z, c]), s);

  // Sewn down in one box around it all, over the elastic at both ends.
  const [sx, sy] = [-first, bh / 2 - 0.47];
  const row = (length, side, at) => g.add(thread(length, side, (q) => ({ p: at(q), n: V3(0, 0, 1) }), tack, 0.3, 0.022));
  for (const s of [-1, 1]) {
    row(2 * sx, V3(0, 1, 0), (q) => V3(q - sx, s * sy, thick + 0.012));
    row(2.4, V3(1, 0, 0), (q) => V3(s * sx, q - 1.2, low + 0.2));
    for (const t of [-1, 1]) row(sy - 1.3, V3(1, 0, 0), (q) => V3(s * sx, t * (1.3 + q), thick + 0.012));
  }
  g.position.y = -h / 2;
  return g;
}
