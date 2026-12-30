// Rows of PALS webbing and flat panels laid on a curved surface, shared by packs and pouches. Units are cm.
import { PALS } from './gear.js';
import { fabric } from './materials.js';
import { V3, bridge, drape, lerp, sewn, sheet, slab } from './shapes.js';

export const BACK = V3(0, 0, -1);
export const UP = V3(0, 1, 0);
export 
// PALS webbing puckers up a little between its bar-tacks, where a strap would slide through.
function pucker(count, from, to, columns) {
  return (k) => {
    const x = Math.max(0, lerp(from, to, k / count)) / PALS.colPitch;
    return x > columns ? 0.13 : 0.13 + 0.26 * Math.abs(Math.sin(Math.PI * x)) ** 0.6;
  };
}

// One PALS row: webbing plus a bar-tack at every column edge. surf(u) gives { p, n } at distance
// u (cm) from the grid's left edge.
// `under` lists the middles of straps that run behind the row.
export function palsRow(g, surf, columns, web, tack, overrun = 0.4, tail = overrun, under = []) {
  const w = columns * PALS.colPitch;
  const from = -overrun;
  const to = w + tail;
  const count = Math.round((to - from) / 0.42);
  // Loops, sewn down at the bar-tacks and open underneath for straps to pass through.
  const flat = pucker(count, from, to, columns);
  const ease = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
  const lift = under.length ? (k) => Math.max(flat(k), ...under.map((u) => 0.13 + 0.42 * ease((3 - Math.abs(lerp(from, to, k / count) - u)) / 1.4))) : flat;
  g.add(sewn((t) => surf(lerp(from, to, t)), PALS.webbing, (k) => lift(k) - 0.12, lift, web, count));
  for (let c = 0; c <= columns; c++) {
    const u = c * PALS.colPitch;
    if (under.some((x) => Math.abs(x - u) < PALS.webbing / 2 + 0.3)) continue;
    g.add(sewn((t) => surf(u - 0.09 + 0.18 * t), PALS.webbing * 0.94, 0.05, 0.2, tack, 1));
  }
}

export function panel(fn, cx, cy, w, h, lift, material) {
  return sheet((a, b) => fn(cx + (a - 0.5) * w, cy + (b - 0.5) * h), 16, 8, lift, material);
}

// Loop field: stiff enough to span the wrinkles under it, so it stands a little proud all round.
export const LOOP = 0.24;

// `over` lifts it clear of webbing it is sewn on top of.
export function loopPanel(fn, cx, cy, w, h, ck, over = 0) {
  return slab(bridge(fn, cx, cy, w, h), cx, cy, w, h, -0.9, LOOP + over, fabric(ck, 'loop'));
}

// The same on a pouch that bulges: it hugs the curve out to its corners.
export function curvedLoopPanel(fn, cx, cy, w, h, ck, over = 0) {
  return slab(drape(fn, cx, cy, w, h), cx, cy, w, h, -0.5, LOOP + over, fabric(ck, 'loop'));
}

// Walks around the outline of a body in the plane z = const: over the top from low on the left
// side to low on the right. `drop` is how far down the sides it goes.
export function overTop(body, w, r, z, drop) {
  const reach = w / 2 - r + (Math.PI / 2) * r + Math.max(0, drop - r);
  return (t) => {
    const s = lerp(-reach, reach, t);
    const a = Math.abs(s);
    const sg = Math.sign(s) || 1;
    const flat = w / 2 - r;
    let x = a;
    let y = 0;
    if (a > flat) {
      const q = Math.min((a - flat) / r, Math.PI / 2);
      x = flat + r * Math.sin(q);
      y = -r * (1 - Math.cos(q)) - Math.max(0, a - flat - (Math.PI / 2) * r);
    }
    return body.eval(V3(sg * x, y, z));
  };
}
