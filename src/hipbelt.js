// Pack hip belts, closed as if worn. Units are cm, in pack coordinates: the pack's back is at
// z = `back` and the wearer stands behind it, facing -z.
import * as THREE from 'three';
import { HIP_BELTS, PALS } from './gear.js';
import { hipY, waistLine } from './layout.js';
import { fabric } from './materials.js';
import { V3, bergBuckle, clamp, cord, ladderlock, lerp, pullBuckle, sewn, sheet, srBuckle } from './shapes.js';

const UP = V3(0, 1, 0);
const smooth = (t) => t * t * (3 - 2 * t);

// Foam pad between s0 and s1. `mid`, `tall` give its middle height and height at a fraction t of
// its length; `h0`, `h1` its two faces. `groove` returns 0 to 1 where a seam pulls it down.
function cushion(g, line, { s0, s1, mid, tall, h0, h1, r, box = 0.5, soft = 1.6, out, inside, grooveIn, bound }) {
  const len = s1 - s0;
  const reach = (t) => {
    const x = Math.abs(t - 0.5) * len;
    const R = Math.min(r, tall(t) / 2 - 0.05);
    const over = Math.max(0, x - (len / 2 - R));
    return tall(t) / 2 - R + Math.sqrt(Math.max(0, R * R - over * over));
  };
  const nx = Math.max(24, Math.round(Math.abs(len) / (grooveIn ? 0.22 : 0.55)));
  const ny = grooveIn ? 48 : 24;
  const spread = (a) => { const t = a * 2 - 1; return 0.5 + 0.5 * (0.7 * t + 0.3 * Math.sin((t * Math.PI) / 2)); };
  const spreadV = (b) => { const t = b * 2 - 1; return 0.6 * t + 0.4 * Math.sin((t * Math.PI) / 2); };
  const hm = (h0 + h1) / 2;
  const face = (a, b, front) => {
    const t = spread(a);
    const v = spreadV(b);
    const hh = reach(t);
    const edge = Math.min(((0.5 - Math.abs(t - 0.5)) * len) / soft, ((1 - Math.abs(v)) * hh) / soft);
    let puff = clamp(edge, 0, 1) ** box;
    if (!front && grooveIn) puff *= 1 - 0.62 * grooveIn(lerp(s0, s1, t), v);
    return line.at(lerp(s0, s1, t), mid(t) + v * hh, lerp(hm, front ? h1 : h0, puff));
  };
  g.add(sheet((a, b) => face(a, b, true), nx, ny, 0.01, out, len / 50, tall(0.5) / 50));
  g.add(sheet((a, b) => { const e = face(1 - a, b, false); e.n.negate(); return e; }, nx, ny, 0.01, inside, len / 50, tall(0.5) / 50));
  if (bound) {
    // Webbing folded over the raw edge.
    const pts = [];
    const n = 40;
    for (let k = 0; k <= n; k++) { const t = 0.5 - 0.5 * Math.cos((k / n) * Math.PI); pts.push(line.at(lerp(s0, s1, t), mid(t) + reach(t), hm).p); }
    for (let k = n; k >= 0; k--) { const t = 0.5 - 0.5 * Math.cos((k / n) * Math.PI); pts.push(line.at(lerp(s0, s1, t), mid(t) - reach(t), hm).p); }
    const clean = pts.filter((p, i) => i === 0 || p.distanceTo(pts[i - 1]) > 0.25);
    if (clean[0].distanceTo(clean.at(-1)) < 0.25) clean.pop();
    g.add(cord(clean, bound.radius, bound.material, true, 220));
  }
}

// Webbing along the belt with bar-tacked channels, starting at s0 and running away from the back.
function pals(g, line, side, { s0, columns, y, width, h, over = 0.6 }, web, tack) {
  const end = s0 + columns * PALS.colPitch;
  const count = columns * 9;
  // A loop over each channel, open underneath for a pouch's straps.
  const lift = (k) => {
    const x = clamp((lerp(s0 - over, end + over, k / count) - s0) / PALS.colPitch, 0, columns);
    return h + 0.13 + 0.26 * Math.abs(Math.sin(Math.PI * x)) ** 0.6;
  };
  g.add(sewn((t) => { const s = lerp(s0 - over, end + over, t); return line.at(side * s, y(s)); }, width, (k) => lift(k) - 0.12, lift, web, count));
  for (let c = 0; c <= columns; c++) {
    const s = s0 + c * PALS.colPitch;
    g.add(sewn((t) => line.at(side * (s - 0.09 + 0.18 * t), y(s)), width * 0.95, h + 0.05, h + 0.24, tack, 1));
  }
}

// Webbing going around the pad from its top edge to its bottom edge, `h` off the line.
function hoop(g, line, s, y, tall, h, width, web, drop = 0.5) {
  g.add(sewn((t) => {
    const v = t * 2 - 1;
    const e = line.at(s, y - v * (tall / 2 - 0.05));
    e.p.addScaledVector(e.n, h - drop * Math.max(0, Math.abs(v) - 0.8) * 5);
    return e;
  }, width, 0, 0.17, web, 26));
}

function onBelt(o, { p, n }, side, h) {
  // Buckle frame: webbing runs along +y, which here is toward the front of the waist.
  const along = UP.clone().cross(n).multiplyScalar(side).normalize();
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along.clone().cross(n), along, n));
  o.position.copy(p).addScaledVector(n, h);
  return o;
}

const STYLES = {
  // Plain 50 mm webbing from the pack's bottom corners, with the big hook buckle.
  webbing(g, line, m) {
    const y = (s) => 5.4 - 0.9 * smooth(clamp((Math.abs(s) - 8) / 24, 0, 1));
    for (const side of [-1, 1]) {
      g.add(sewn((t) => { const s = lerp(8, line.length - 1.6, t); return line.at(side * s, y(s)); }, 5, 0, 0.18, m.belt, 80));
      g.add(sewn((t) => { const s = lerp(line.length - 15, line.length - 3, t); return line.at(side * s, y(s) - 0.5 * (1 - t), 0.2 + 0.25 * Math.sin(t * Math.PI)); }, 5, 0, 0.16, m.belt, 30));
    }
    const c = bergBuckle(m.hardware, m.belt);
    g.add(onBelt(c, line.at(line.length, y(40)), -1, 0.1));
  },

  // Three separate pads threaded on 50 mm PALS webbing, closed with a big hook buckle.
  kantamus(g, line, m) {
    const y = (s) => hipY(HIP_BELTS.kantamus, s);
    // Lumbar pad: black, two lobes with a seam between them.
    cushion(g, line, {
      s0: -13.2, s1: 13.2, h0: -3.5, h1: -0.3, r: 3, box: 0.42, soft: 1.9,
      mid: (t) => 8.6 - 0.45 * Math.exp(-(((t - 0.5) * 26.4) ** 2) / 5),
      tall: (t) => 14.6 - 0.9 * Math.exp(-(((t - 0.5) * 26.4) ** 2) / 5) - 1.6 * (Math.abs(t - 0.5) * 2) ** 4,
      out: m.lining, inside: m.lining,
      grooveIn: (s) => Math.exp(-((s / 0.42) ** 2)),
    });
    for (const side of [-1, 1]) {
      const s0 = 10.7;
      const s1 = HIP_BELTS.kantamus.padEnd;
      const tall = (t) => lerp(11.6, 8.8, t);
      const at = (s) => (s - s0) / (s1 - s0);
      const flip = (f) => (side > 0 ? f : (t) => f(1 - t));
      cushion(g, line, {
        s0: side > 0 ? s0 : -s1, s1: side > 0 ? s1 : -s0, h0: -1.5, h1: 0.5, r: 1.1, box: 0.4, soft: 1,
        mid: flip((t) => y(lerp(s0, s1, t))), tall: flip(tall), out: m.cloth, inside: m.lining,
      });
      pals(g, line, side, { ...HIP_BELTS.kantamus, y, width: 5, h: 0.5, over: 1.4 }, m.belt, m.tack);
      // Belt loops at both ends of the pad, over the webbing.
      for (const s of [s0 + 2.6, s1 - 2.6]) hoop(g, line, side * s, y(s), tall(at(s)), 0.92, PALS.webbing, m.web, 1.4);
      closure(g, line, side, { from: s1 + 0.2, y, width: 5, buckle: pullBuckle(m.hardware, 5), gap: 3.4, tail: 9.5, tailDrop: 0.9 }, m);
    }
    const c = bergBuckle(m.hardware, m.belt);
    onBelt(c, line.at(line.length, y(40)), -1, 0.1);
    g.add(c);
  },

  // One contoured, bound belt with quilted lining, a raised lumbar cushion and two rows of PALS.
  jaakari_l(g, line, m) {
    const y = (s) => hipY(HIP_BELTS.jaakari_l, s);
    const s1 = 36;
    for (const side of [-1, 1]) {
      const flip = (f) => (side > 0 ? f : (t) => f(1 - t));
      const s0 = 6;
      cushion(g, line, {
        s0: side > 0 ? s0 : -s1, s1: side > 0 ? s1 : -s0, h0: -1.7, h1: 0.3, r: 4.6, box: 0.5, soft: 1.8,
        mid: flip((t) => y(lerp(s0, s1, t))), tall: flip((t) => lerp(13, 10.4, t)), out: m.cloth, inside: m.lining,
        // Leaf-shaped quilting.
        grooveIn: (s, v) => {
          const u = (Math.abs(s) - 14) / 6.5;
          if (u < 0) return 0;
          const w = Math.abs((u % 1) - 0.5 - 0.32 * (1 - v * v) * (Math.floor(u) % 2 ? -1 : 1));
          return Math.exp(-((w / 0.05) ** 2)) + 0.8 * Math.exp(-((v / 0.05) ** 2)) * (u % 1 > 0.2 ? 1 : 0);
        },
        bound: { radius: 0.42, material: m.tack },
      });
      for (const row of [2.55, -2.55]) pals(g, line, side, { ...HIP_BELTS.jaakari_l, y: (s) => y(s) + row * lerp(1, 0.86, clamp((s - 14) / 20, 0, 1)), width: PALS.webbing, h: 0.3 }, m.web, m.tack);
      for (const [s, tall] of [[10.9, 12.4], [28.8, 11]]) hoop(g, line, side * s, y(s), tall, 0.72, PALS.webbing, m.web, 1);
      closure(g, line, side, { from: s1 - 2.2, y, width: 4, buckle: pullBuckle(m.hardware, 4), gap: 3.6, tail: 8, tailDrop: 1.4 }, m);
    }
    const arch = (s, v) => {
      // Two curved seams, bowing toward each other.
      const c = 3.1 + 2.6 * v * v;
      return Math.exp(-(((Math.abs(s) - c) / 0.36) ** 2));
    };
    cushion(g, line, {
      s0: -12.6, s1: 12.6, h0: -4, h1: -1.2, r: 5, box: 0.5, soft: 3,
      mid: () => 8.6, tall: (t) => 18.4 - 3.4 * (Math.abs(t - 0.5) * 2) ** 2, out: m.cloth, inside: m.cloth, grooveIn: arch,
      bound: { radius: 0.38, material: m.tack },
    });
    centerClip(g, line, y(47), 4, 1.5, m);
  },

  // Slimmer sewn-on wings with bound edges, one row of PALS and 25 mm webbing.
  jaakari_m(g, line, m) {
    const y = (s) => hipY(HIP_BELTS.jaakari_m, s);
    const s1 = 32;
    for (const side of [-1, 1]) {
      const flip = (f) => (side > 0 ? f : (t) => f(1 - t));
      const s0 = 8;
      cushion(g, line, {
        s0: side > 0 ? s0 : -s1, s1: side > 0 ? s1 : -s0, h0: -1.5, h1: 0.3, r: 2.8, box: 0.5, soft: 1.5,
        mid: flip((t) => y(lerp(s0, s1, t))), tall: flip((t) => lerp(10.6, 8, t)), out: m.cloth, inside: m.cloth,
        bound: { radius: 0.4, material: m.tack },
      });
      pals(g, line, side, { s0: 12.6, columns: 4, y, width: PALS.webbing, h: 0.3, over: 1.6 }, m.web, m.tack);
      closure(g, line, side, { from: s1 - 1.6, y, width: 2.54, buckle: ladderlock(m.hardware), gap: 2.6, tail: 7, tailDrop: 1 }, m);
    }
    // Nearly as wide as the back, arched along its top edge. Two seams come in from the top corners
    // and run down side by side in the middle.
    const arch = (t) => 1.7 * (1 - (Math.abs(t - 0.5) * 2) ** 2);
    const seam = (s, v) => Math.exp(-(((Math.abs(s) - 1.2 - 6.6 * ((v + 1) / 2) ** 2.4) / 0.36) ** 2));
    cushion(g, line, {
      s0: -12.2, s1: 12.2, h0: -3.3, h1: -0.6, r: 4, box: 0.5, soft: 2.4,
      mid: (t) => 8.2 + arch(t), tall: (t) => 10.8 + 2 * arch(t) * 0.8, out: m.cloth, inside: m.cloth, grooveIn: seam, bound: { radius: 0.36, material: m.tack },
    });
    centerClip(g, line, y(47), 2.54, 1, m);
  },
};

// Front strap from the buckle at a pad's end to the middle, with the pulled-through tail lying
// forward on top of it.
function closure(g, line, side, { from, y, width, buckle, gap, tail, tailDrop }, m) {
  const web = width > 3 ? m.belt : m.web;
  const end = line.length - gap;
  const lift = (s) => 0.62 * (1 - smooth(clamp((s - from - 1) / 4, 0, 1)));
  g.add(sewn((t) => { const s = lerp(from, end, t); return line.at(side * s, y(s), lift(s)); }, width, 0, 0.16, web, 50));
  g.add(sewn((t) => {
    const s = from + 0.4 + t * tail;
    return line.at(side * s, y(s) - tailDrop * t * t, lift(s) + 0.42 + 0.5 * Math.sin(t * Math.PI) * 0.5);
  }, width, 0, 0.16, web, 30));
  g.add(onBelt(buckle, line.at(side * from, y(from)), side, 0.72));
}

function centerClip(g, line, y, width, scale, m) {
  const c = srBuckle(m.hardware, width > 3 ? m.belt : m.web);
  c.scale.set((width / 2.54) * 1.02, scale, scale);
  g.add(onBelt(c, line.at(line.length, y), 1, -0.15));
}

export function buildHipBelt(pk, ck) {
  const g = new THREE.Group();
  const line = waistLine(pk);
  STYLES[pk.harness.webBelt ? 'webbing' : pk.harness.belt](g, line, {
    cloth: fabric(ck, pk.harness.belt === 'kantamus' ? 'solid' : 'body'), lining: fabric(ck, 'pad'), web: fabric(ck, 'web'), belt: fabric(ck, 'beltweb'),
    tack: fabric(ck, 'tack'), hardware: fabric(ck, 'hardware', pk.hardware),
  });
  return g;
}
