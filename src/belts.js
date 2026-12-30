// Belts and belt pads, wrapped around the waist oval from layout.js. Units are cm.
import * as THREE from 'three';
import { BELT_PADS, PALS } from './gear.js';
import { fabric } from './materials.js';
import { V3, bake, cord, dRing, lerp, ribbon, sewn, sheet, srBuckle } from './shapes.js';
import { BELT_Y, beltFrame, padSpots } from './layout.js';

const UP = V3(0, 1, 0);
// Heights off the pad's face: two layers of webbing, the outer one bowed between bar-tacks.
const BASE = 0.12;
const OUTER = 0.3;

export function buildBelt(pk, lo) {
  const g = new THREE.Group();
  const { belt, width } = pk;
  const ck = lo.packColor;
  const web = fabric(ck, 'beltweb');
  const half = belt.length / 2;
  const at = (u, y = BELT_Y, h = 0) => {
    const f = beltFrame(pk, u, h);
    return { p: f.p.setY(y), n: f.n };
  };

  if (belt.pad === 'slim') slimPad(g, at, belt.slim.length, lo.padColor);
  if (belt.pad === 'three') {
    for (const u of padSpots(pk)) widePad(g, at, u, lo.padColor, pk);
  }

  // Inner layer all the way to the buckle; channels as far around as this waist lets them go.
  const end = half - 2.6;
  g.add(sewn((t) => at(lerp(-end, end, t)), width, 0, BASE, web, 180));
  const columns = belt.size.channels;
  const run = Math.min(end - 0.6, (columns * PALS.colPitch) / 2);
  const count = 260;
  const lift = (k) => {
    const x = lerp(-run, run, k / count) / PALS.colPitch + columns / 2;
    return OUTER - 0.07 + 0.19 * Math.abs(Math.sin(Math.PI * x)) ** 0.6;
  };
  g.add(sewn((t) => at(lerp(-run, run, t)), width, (k) => lift(k) - 0.11, lift, web, count));
  for (let c = 0; c <= columns; c++) {
    const u = (c - columns / 2) * PALS.colPitch;
    if (Math.abs(u) <= run + 0.01) g.add(sewn((t) => at(u - 0.08 + 0.16 * t), width * 0.95, BASE, OUTER - 0.04, fabric(ck, 'tack'), 1));
  }

  // Buckle at the front. Its hardware is a straight bar across the curve.
  const mid = at(half);
  const along = V3(1, 0, 0);
  const buckle = srBuckle(fabric(ck, 'hardware', { green: '#4f3e2d' }), web);
  buckle.scale.set(1.9, 1.5, 1.5);
  buckle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP.clone().negate(), along, V3(0, 0, 1)));
  buckle.position.copy(mid.p).add(V3(0, 0, -0.15));
  g.add(buckle);
  for (const s of [-1, 1]) {
    // Webbing doubles back out of the buckle's slot, and what is left over is rolled up.
    const spare = Math.max(6, (belt.size.range[1] - belt.length) / 2);
    const from = half - 4.4;
    const to = half - 7.6;
    g.add(sewn((t) => at(s * lerp(half - 3.2, to, t)), width, 0.45, 0.62, web, 14));
    roll(g, at(s * to), s, spare, width, web, fabric(ck, 'tack'));
    g.add(sewn((t) => at(s * lerp(half - 2.9, from, t)), width, 0.05, 0.62, web, 4));
  }
  return bake(g);
}

// Spare webbing in a loose roll standing against the belt, held by a strip of hook-and-loop.
function roll(g, { p, n }, side, spare, width, web, tie) {
  const pitch = 0.2;
  const outer = Math.min(1.75, Math.sqrt((spare * pitch) / Math.PI + 0.09) + 0.15);
  const turns = Math.max(1.2, (outer - 0.3) / pitch);
  const across = UP.clone().cross(n).normalize().multiplyScalar(side);
  const center = p.clone().addScaledVector(n, 0.62 + outer * 0.86);
  const steps = Math.round(turns * 22);
  const pts = [];
  const nrm = [];
  for (let k = 0; k <= steps; k++) {
    const a = (k / steps) * turns * Math.PI * 2;
    const r = lerp(0.3, outer, k / steps);
    const dir = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a) * 0.86);
    pts.push(center.clone().addScaledVector(dir, r));
    nrm.push(dir.normalize());
  }
  g.add(ribbon(pts, nrm, UP, width, -0.07, 0.07, web));
  const ring = Array.from({ length: 25 }, (_, k) => {
    const a = (k / 24) * Math.PI * 2;
    return across.clone().multiplyScalar(Math.cos(a)).addScaledVector(n, Math.sin(a) * 0.86);
  });
  g.add(ribbon(ring.map((d) => center.clone().addScaledVector(d, outer + 0.08)), ring.map((d) => d.clone().normalize()), UP, 1.6, 0, 0.07, tie));
}

// One pad: cloth outside, dark grippy lining inside, bound edge. Its corners are round.
function padBody(g, at, u0, length, height, thick, y0, r, ck) {
  const hl = length / 2;
  const hh = height / 2;
  // Half height at distance x along the pad.
  const reach = (x) => {
    const over = Math.max(0, Math.abs(x) - (hl - r));
    return hh - r + Math.sqrt(Math.max(0, r * r - over * over));
  };
  const nx = Math.round(length / 0.8);
  // Columns bunch up toward the ends, where the outline turns.
  const spread = (a) => { const t = a * 2 - 1; return hl * (0.75 * t + 0.25 * Math.sin((t * Math.PI) / 2)); };
  const skin = (a, b, front) => {
    const x = spread(a);
    const v = b * 2 - 1;
    const h = reach(x);
    const edge = Math.min(1, (hl - Math.abs(x)) / 1.4, ((1 - Math.abs(v)) * h) / 1.4);
    const puff = Math.sqrt(Math.max(0, edge));
    return at(u0 + x, y0 + v * h, front ? -thick / 2 + (thick / 2) * puff : -thick / 2 - (thick / 2) * puff);
  };
  const span = 50;
  g.add(sheet((a, b) => skin(a, b, true), nx, 16, 0.01, fabric(ck, 'body'), length / span, height / span));
  g.add(sheet((a, b) => { const e = skin(1 - a, b, false); e.n.negate(); return e; }, nx, 16, 0.01, fabric(ck, 'pad'), length / span, height / span));

  const edge = [];
  const push = (x, y) => edge.push(at(u0 + x, y0 + y, -thick / 2).p);
  const straight = Math.round((length - 2 * r) / 2.5);
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    for (let k = 0; k <= 8; k++) {
      const a = ((sx * sy > 0 ? 8 - k : k) / 8) * (Math.PI / 2);
      push(sx * (hl - r + r * Math.cos(a)), sy * (hh - r + r * Math.sin(a)));
    }
    if (sx * sy < 0) for (let k = 1; k < straight; k++) push(sx * lerp(hl - r, -(hl - r), k / straight), sy * hh);
  }
  g.add(cord(edge, thick / 2 + 0.04, fabric(ck, 'tack'), true, Math.round(length * 5)));
}

function slimPad(g, at, length, ck) {
  const { height, thick } = BELT_PADS.slim;
  padBody(g, at, 0, length, height, thick, BELT_Y, 3.4, ck);
  // Flat loops the belt runs through, 25 mm wide with 25 mm between.
  const n = Math.floor((length / 2 - 4) / PALS.rowPitch);
  for (let k = -n; k <= n; k++) loop(g, at, k * PALS.rowPitch, ck);
}

function loop(g, at, u, ck) {
  const lift = (k) => 0.1 + 0.4 * Math.sin((Math.PI * k) / 16) ** 0.35;
  g.add(sewn((t) => at(u, BELT_Y + lerp(-3.3, 3.3, t)), PALS.webbing, (k) => lift(k) - 0.1, lift, fabric(ck, 'printweb'), 16));
}

function widePad(g, at, u0, ck, pk) {
  const { length, height, thick } = BELT_PADS.three;
  // The belt runs above the middle, over a row of webbing along the lower edge.
  const y0 = BELT_Y - 1.5;
  const web = fabric(ck, 'printweb');
  padBody(g, at, u0, length, height, thick, y0, 4.6, ck);
  const y = y0 - height / 2 + 2.2;
  const w = 6 * PALS.colPitch;
  g.add(sewn((t) => at(u0 + lerp(-w / 2 - 0.4, w / 2 + 0.4, t), y), PALS.webbing, 0, (k) => 0.12 + 0.16 * Math.abs(Math.sin((k / 72) * 6 * Math.PI)) ** 0.6, web, 72));
  for (let c = 0; c <= 6; c++) g.add(sewn((t) => at(u0 + (c - 3) * PALS.colPitch - 0.08 + 0.16 * t, y), PALS.webbing * 0.94, 0.05, 0.2, fabric(ck, 'tack'), 1));
  for (const du of [-8.5, 0, 8.5]) {
    loop(g, at, u0 + du, ck);
    // Molded D-ring for a harness, standing above the loop.
    const f = beltFrame(pk, u0 + du, 0.02);
    const ring = dRing(fabric(ck, 'hardware', { green: '#4f3e2d', m05: '#4f3e2d' }));
    ring.position.copy(f.p).setY(BELT_Y + 3.7);
    ring.quaternion.copy(f.q);
    g.add(ring);
  }
}
