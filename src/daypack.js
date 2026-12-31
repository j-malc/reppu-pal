// The small packs: Kahakka and Niukka. Shapes of their own that the bigger packs don't share, and
// the frameless padded harness all three use. Units are cm, in pack coordinates.
import * as THREE from 'three';
import { PALS, POUCHES } from './gear.js';
import { clipsOn, pouchRect } from './layout.js';
import { fabric, plain, webbingFor } from './materials.js';
import { SoftBody, V3, bake, box, dRing, flatSlide, lerp, mesh, pad, ribbon, sewn, sheet, slide, smooth, srBuckle, strapLock, wireRing } from './shapes.js';
import { acrossOf, cubicAt, facing, oneSide, strapLoops } from './packharness.js';
import { flapSurface, onFace, packBody } from './bodies.js';
import { buildPouch, hatkaLoop, pouchBody, stitches, zipPull } from './pouches.js';
import { aroundBar, band, lay, lockAt, straight, throughLock, throughRing } from './strapends.js';
import { buildHipBelt } from './hipbelt.js';

const BACK = V3(0, 0, -1);
const UP = V3(0, 1, 0);
const DOWN = V3(0, -1, 0);
const bez = (a, b, c, e, n) => Array.from({ length: n + 1 }, (_, k) => cubicAt(a, b, c, e, k / n));

export function buildDayDetails(pk, ck, g) {
  if (pk.style === 'niukka') niukka(pk, ck, g);
  else kahakka(pk, ck, g);
}

// ---------------------------------------------------------------- Kahakka

// Open-topped pleated pouch sewn to each side, shown empty and cinched flat.
const pockets = new Map();
export function sidePocket(pk, sx) {
  const key = `${pk.name}|${sx}`;
  if (pockets.has(key)) return pockets.get(key);
  const { w, d } = pk.dims;
  const { h } = pk.sidePockets;
  const depth = d - 2.6;
  const pleat = depth * 0.29;
  const body = new SoftBody(2.8, h, depth, {
    r: 1, crown: [0.35, 0.15, 0.2], wrinkle: 0.3, seed: 5 + sx, center: [sx * (w / 2 - 0.3), 0.6 + h / 2, 0],
    warp: (q) => {
      if (sx * q.x <= 0) return;
      // Two folds running top to bottom.
      q.x -= sx * 0.75 * Math.exp(-(((Math.abs(q.z) - pleat) / 0.42) ** 2)) * smooth((h / 2 + q.y) / 4);
    },
  });
  pockets.set(key, body);
  return body;
}

// The same pocket with a pouch standing in it, in the pouch's own frame (layout.js pouchPose). The cloth goes around the
// pouch, and its mouth hangs lower on the outside, where it has further to go.
const [WALL, DROOP] = [0.6, 2];
export function stuffed(pk, p) {
  const { dims: { w, d } } = POUCHES[p.type];
  const { top } = pouchRect(pk, p);
  const wide = Math.max(pk.dims.d - 2.6, w + 2 * WALL);
  const deep = d + 2 * WALL;
  const tall = pk.sidePockets.h;
  // A body with an open lower end, turned over.
  const mid = V3(0, 0.6 + tall / 2 - top, d / 2);
  const mouth = (z) => -tall / 2 + DROOP * smooth(z / deep + 0.5);
  const body = new SoftBody(wide, tall, deep, {
    r: 1.6, crown: [0.4, 0.3, 0.5], wrinkle: 0.45, seed: 21, openBottom: true,
    warp: (q) => { q.y = lerp(q.y, tall / 2, (DROOP * smooth(q.z / deep + 0.5)) / tall * (0.5 - q.y / tall)); },
  });
  // Surface nearest a point given in the pouch's frame.
  const at = (x, y, z) => {
    const e = body.eval(V3(-x, mid.y - y, z - mid.z));
    return { p: V3(-e.p.x, mid.y - e.p.y, e.p.z + mid.z), n: V3(-e.n.x, -e.n.y, e.n.z) };
  };
  // Once around, `down` cm below the mouth.
  const ring = (t, y) => {
    const a = t * Math.PI * 2;
    const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return at((Math.cos(a) * k * wide) / 2, y, mid.z + (Math.sin(a) * k * deep) / 2);
  };
  const lip = (t, down) => ring(t, mid.y + tall / 2 - down);
  return { body, mid, mouth, deep, tall, top, at, lip, around: (y) => Array.from({ length: 96 }, (_, k) => ring(k / 96, y - top).p) };
}

export function stuffPocket(pk, p, ck, g) {
  const { body, mid, mouth, deep, tall, top, at, lip } = stuffed(pk, p);
  const cloth = body.mesh(fabric(ck, 'pack'), 0.42);
  // Without the lid that closes the open end.
  const { index, attributes: { position: v } } = cloth.geometry;
  const keep = [];
  for (let k = 0; k < index.count; k += 3) {
    const t = [0, 1, 2].map((j) => index.getX(k + j));
    const [a, b, c] = t.map((i) => V3(0, 0, 0).fromBufferAttribute(v, i));
    const level = Math.abs(b.clone().sub(a).cross(c.clone().sub(a)).normalize().y) > 0.6;
    if (!level || a.y > mouth(a.z) + 2) keep.push(...t);
  }
  cloth.geometry.setIndex(keep);
  cloth.rotation.z = Math.PI;
  cloth.position.copy(mid);
  g.add(cloth);
  // Inside of the mouth, and its coated edge.
  const dark = plain('#1b1a17', 1);
  dark.side = THREE.DoubleSide;
  // Toward the pack it lies in front of the empty pocket drawn there.
  const inner = (t, down) => { const e = lip(t, down); e.p.addScaledVector(e.n, -0.12); e.p.z = Math.max(e.p.z, 1); return e; };
  const deepest = 12;
  g.add(sheet((a, b) => inner(a, 0.1 + deepest * b), 96, 8, 0, dark));
  // Closed off there, below anything the gap around the pouch lets you see. The rest of it is inside the pouch.
  g.add(sheet((a, b) => { const { p } = inner(a, deepest); return { p: V3(p.x * b, p.y, lerp(mid.z, p.z, b)), n: V3(0, 1, 0) }; }, 96, 3, 0, dark));
  g.add(sewn((t) => lip(t, 0.75), 1, -0.1, 0.12, plain('#2b2a26', 0.55), 110));
  // The webbing down its middle, over the straps.
  const ys = [...new Set(pk.straps.filter((s) => s.type === 'compression').map((s) => s.y - top))];
  const [y0, y1] = [mid.y - tall / 2 + 1, mid.y + tall / 2 - DROOP - 0.2];
  const lift = (k) => {
    const y = lerp(y0, y1, k / 90);
    return 0.13 + 0.05 * Math.abs(Math.sin(y * 0.82)) + 0.5 * Math.max(...ys.map((s) => 1 - smooth((Math.abs(y - s) - 1.3) / 1.1)));
  };
  g.add(sewn((t) => at(0, lerp(y0, y1, t), mid.z + deep), PALS.webbing, (k) => lift(k) - 0.12, lift, webbingFor(pk, ck, 'side'), 90));
}

// A side pouch on the side of a pack: the pack's straps go through the webbing down its outer face, which also keeps one
// that nothing else holds from sliding down.
export function holdStraps(pk, p, lo, g) {
  const def = POUCHES[p.type];
  if (def.style !== 'side' || (p.face !== 'left' && p.face !== 'right')) return;
  const { w, h, d } = def.dims;
  const body = pouchBody(p.type);
  const { top, cu } = pouchRect(pk, p);
  const clip = lo.pouches.map((q) => POUCHES[q.type]).find(clipsOn);
  // Straps that go to the sides of something on the front slant all the way, and no longer meet the loops.
  if (clip?.sideZ && !pk.faces[p.face].pocket) return;
  const print = fabric(p.color, 'printweb');
  for (const y of new Set(pk.straps.filter((s) => s.type === 'compression').map((s) => s.y - top))) for (const x of [-(w / 2 - 3.1), w / 2 - 3.1]) {
    if (y > -2 || y < 2 - h) continue;
    // Toward the front they start to slant up or down to what is clipped on there.
    if (clip && !pk.faces[p.face].pocket && (p.face === 'left' ? 1 : -1) * (cu + x) > pk.dims.d / 2 - 4) continue;
    const lift = (k) => 0.2 + 0.58 * smooth((1 - Math.abs(k / 12 - 1)) / 0.42);
    g.add(sewn((t) => body.eval(V3(x, y + lerp(2.6, -2.6, t), d)), PALS.webbing * 1.01, (k) => lift(k) - 0.13, lift, print, 24));
    for (const e of [2.6, -2.6]) g.add(sewn((t) => body.eval(V3(x, y + e + (t - 0.5) * 0.2, d)), PALS.webbing * 0.94, 0.05, 0.24, fabric(p.color, 'tack'), 1));
  }
}

function kahakka(pk, ck, g) {
  const { w, d } = pk.dims;
  const h = pk.bodyH ?? pk.dims.h;
  const body = packBody(pk);
  const web = fabric(ck, 'web');
  const tack = fabric(ck, 'tack');
  const cloth = fabric(ck, 'lid');
  const flap = flapSurface(pk);
  const ys = [...new Set(pk.straps.filter((s) => s.type === 'compression').map((s) => s.y))];

  for (const sx of [-1, 1]) {
    // Binding tape over the seams at all four upright corners.
    for (const sz of [-1, 1]) g.add(sewn((t) => body.eval(V3((sx * w) / 2, lerp(0.8, h - 1, t), (sz * d) / 2)), 1, 0, 0.2, web, 60));
    const pocket = sidePocket(pk, sx);
    const top = 0.6 + pk.sidePockets.h;
    const out = (y, z) => (y < top - 0.8 ? pocket : body).eval(V3(sx * (w / 2 + 2), y, z));
    g.add(pocket.mesh(fabric(ck, 'pack'), 0.42));
    // Coated edge along its mouth.
    const mouth = (d - 4.4) / 2;
    g.add(sewn((t) => pocket.eval(V3(sx * (w / 2 + 2), top - 1, lerp(-mouth, mouth, t))), 1, 0, 0.12, plain('#2b2a26', 0.55), 60));
    // Webbing from the bottom seam to the top, sewn down in short runs. The straps pass under it.
    const y1 = h - 3.4;
    const n = 90;
    const lift = (k) => {
      const y = lerp(1.4, y1, k / n);
      const near = Math.max(...ys.map((s) => 1 - smooth((Math.abs(y - s) - 1.3) / 1.1)));
      return 0.13 + 0.05 * Math.abs(Math.sin(y * 0.82)) + 0.5 * near;
    };
    const side = webbingFor(pk, ck, 'side');
    g.add(sewn((t) => out(lerp(1.4, y1, t), 0), PALS.webbing, (k) => lift(k) - 0.12, lift, side, n));
    if (pk.lid.fold) {
      // It carries on up into the lid's edge.
      const on = gusset(pk, flap, sx);
      const mid = 4.2;
      g.add(sewn((t) => (t < 0.1 ? out(y1 - 0.4 + 4 * t, 0) : on(mid, lerp(0.95, 0.08, (t - 0.1) / 0.9))), PALS.webbing, 0.05, 0.17, side, 20));
    }
    for (let y = 3.2; y < y1; y += 3.8) if (ys.every((s) => Math.abs(s - y) > 2)) g.add(sewn((t) => out(y + 0.18 * t, 0), 2.4, 0.05, 0.24, tack, 1));
  }

  if (pk.lid.fold) foldTop(pk, ck, g, flap);
  else {
    // Seam where the lid pocket ends, and its zip along the back edge.
    const b = flap.yToB(pk.lid.seam);
    g.add(sewn((t) => flap.at(b, lerp(-1, 1, t) * (flap.halfWidth(b) - 0.6)), 0.5, 0, 0.16, cloth, 50));
    const e = flap.at(1.2, -w / 2 + 4);
    zipPull(g, e.p.add(V3(0, 0.2, 0)), V3(0, 0.3, -1).normalize(), V3(1, 0, 0), ck);
    // Lid straps carry on underneath, below the webbing rows.
    for (const s of pk.straps) if (s.type === 'lid') g.add(sewn((t) => onFace(pk, 'bottom', s.u, lerp(d / 2 - 3, -d / 2 + 1, t)), PALS.webbing, 0, 0.1, webbingFor(pk, ck, 'lid'), 30));
  }
  // Zip under the hem on the front, with its pulls at one end.
  if (pk.lid.fold) {
    const y = pk.dims.h - pk.lid.drop;
    for (const k of [0, 1]) {
      const { p, n } = onFace(pk, 'front', -w * 0.3 + k * 1.1, y - 0.2);
      zipPull(g, p.addScaledVector(n, 0.55), n, DOWN, ck, undefined, 0.9 - 0.15 * k);
    }
  }
}

// Side fabric of the Kahakka 15 gathered into its lid's edge: from the side panel (t = 1) up to the
// binding (t = 0), all the way from under the roll to the front corner. b runs along the lid.
function gusset(pk, flap, sx) {
  const { w } = pk.dims;
  const body = packBody(pk);
  const x = sx * (flap.halfWidth(0) - 0.35);
  return (b, t) => {
    const e = flap.at(Math.max(0, b), x);
    if (b < 0) e.p.z += b;
    e.p.addScaledVector(e.n, -0.1);
    // Level under the roll, then up onto the lid.
    e.p.y -= 2.3 * (1 - smooth((b - 1.2) / 2));
    // Down the side it runs out flat onto the panel.
    const reach = lerp(4.2, 2.6, smooth((b - 9) / 6));
    const low = body.eval(e.p.clone().setX(sx * (w / 2 + 2)).addScaledVector(e.n, -reach));
    const p = e.p.lerp(low.p.addScaledVector(low.n, 0.05), t);
    const pleat = Math.sin(b * 3.1 + 1.1 * Math.sin(b * 1.3 + sx)) + 0.5 * Math.sin(b * 5.3 + 2 * sx);
    const full = smooth((b + 2.1) / 2) * smooth((flap.length + 0.2 - b) / 4);
    p.x += sx * Math.sin(Math.PI * Math.min(1, t * 1.08)) * (0.42 + 0.13 * pleat * (1 - t)) * full;
    return { p, n: V3(sx, 0, 0) };
  };
}

// The Kahakka 15's front panel runs over the top and rolls up along the back edge, flat under two
// buckles. The roll carries straight on from the lid.
function foldTop(pk, ck, g, flap) {
  const { d, h } = pk.dims;
  const cloth = fabric(ck, 'lid');
  const web = fabric(ck, 'web');
  const start = flap.at(0, 0).p;
  const [rz, ry] = [1.75, 0.95];
  const N = 84;
  const curl = Array.from({ length: N + 1 }, (_, k) => {
    const a = (k / N) * Math.PI * 3.6;
    const m = 1 - 0.17 * (a / Math.PI);
    const n = V3(0, Math.cos(a) / ry, -Math.sin(a) / rz).normalize();
    return { p: V3(0, start.y - ry + ry * m * Math.cos(a), start.z - rz * m * Math.sin(a)), n };
  });
  const strip = (x, width, inner, outer, m) => g.add(ribbon(curl.map((q) => q.p.clone().add(V3(x, 0, 0))), curl.map((q) => q.n), V3(1, 0, 0), width, inner, outer, m));
  const half = flap.halfWidth(0);
  strip(0, 2 * half - 0.5, -0.1, 0.02, cloth);
  for (const sx of [-1, 1]) strip(sx * (half - 0.4), 0.95, -0.14, 0.12, web);

  for (const sx of [-1, 1]) {
    const on = gusset(pk, flap, sx);
    const front = flap.length - 0.6;
    g.add(sheet((a, c) => on(lerp(-2.1, front, sx > 0 ? 1 - a : a), 1 - c), 110, 12, 0, fabric(ck, 'pack')));
  }

  const buckleZ = start.z + 0.9;
  for (const sx of [-1, 1]) {
    const x = sx * 6;
    const from = flap.yToB(39.4);
    const path = Array.from({ length: 17 }, (_, k) => flap.at(lerp(from, buckleZ + 1.9 - start.z, k / 16), x));
    g.add(ribbon(path.map((q) => q.p), path.map((q) => q.n), V3(1, 0, 0), PALS.webbing, 0.05, 0.22, web));
    const clip = srBuckle(fabric(ck, 'hardware', pk.hardware), web);
    clip.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3(1, 0, 0), V3(0, 0, -1), V3(0, 1, 0)));
    clip.position.set(x, start.y + 0.12, buckleZ);
    g.add(clip);
    // Its other half comes up from the back, round the outside of the roll.
    const down = bez(V3(x, start.y + 0.3, buckleZ - 1.9), V3(x, start.y + 0.35, start.z - 3.6), V3(x, start.y - 0.4, -d / 2 - 0.5), V3(x, h - 3.6, -d / 2 - 0.25), 16);
    g.add(ribbon(down, facing(down, V3(1, 0, 0), V3(0, 1, -1)), V3(1, 0, 0), PALS.webbing, 0, 0.2, web));
  }
}

// ---------------------------------------------------------------- Niukka

// One soft shape: the main bag, and in front of it a slimmer pocket whose top slopes back.
export function niukkaBody(pk) {
  const { w, h, d } = pk.dims;
  return new SoftBody(w, h, d, {
    r: 3.4, crown: [0.5, 0.7, 0.8], wrinkle: 0.28, seed: 9, center: [0, h / 2, 0],
    warp: (q) => {
      const up = Math.max(0, (q.y - h / 2 + 9) / 9);
      const front = smooth((q.z - 3.6) / 1.3);
      q.x *= 1 - 0.1 * up * up - 0.06 * front;
      if (q.y > 0) q.y -= 2.1 * front * (q.y / (h / 2)) ** 3;
      if (q.z > 0) q.z -= 2.4 * Math.max(0, (q.y - 7) / (h / 2 - 7)) ** 2 * (q.z / (d / 2));
    },
  });
}

function niukka(pk, ck, g) {
  const { w, h } = pk.dims;
  const body = packBody(pk);
  const cloth = fabric(ck, 'body');
  const web = fabric(ck, 'web');
  const tack = fabric(ck, 'tack');
  // Around the bag from one bottom corner over the top to the other, at a given depth.
  const R = 5;
  const side = h - R - 1;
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
  // Clamshell zip under its cover strip.
  g.add(sewn(hoop(1.9), 2.4, 0, 0.3, cloth, 170));
  g.add(sewn(hoop(3.35), 0.45, 0, 0.12, plain('#1b1b1a'), 170));
  for (const z of [0.85, 2.7]) g.add(sewn(hoop(z), 0.12, 0.2, 0.34, tack, 170));

  // Front pocket: the edge of its flap runs across the front right below the loop field. One row of stitches follows it,
  // and another higher up goes on through the loop field.
  const lf = pk.loopField;
  const edge = lf.y - lf.h / 2 - 0.25;
  const reach = w / 2 - 1.2;
  const across = (a, b, y) => (t) => onFace(pk, 'front', lerp(a, b, t), y);
  g.add(sewn(across(-reach, reach, edge + 0.2), 0.4, -0.05, 0.17, cloth, 50));
  for (const s of [-1, 1]) for (const y of [edge + 0.65, edge + 0.25 + lf.through]) stitches(g, across(s * (lf.w / 2 + 0.3), s * reach, y), reach - lf.w / 2 - 0.3, 0, tack);

  const hang = (x, y, z, reach) => {
    const { p, n } = body.eval(V3(x, y, z));
    const f = n.clone().addScaledVector(UP, -n.y).normalize();
    zipPull(g, p.addScaledVector(f, 0.35), f, DOWN, ck, undefined, reach);
  };
  hang(-w / 2 - 1, 37.5, 3.6, 1);
  hang(-w / 2 - 1, 34.8, 3.6, 0.8);
  hang(w / 2 + 1, 37, 3.6, 1);
  hang(-w / 2 + 1.4, edge - 0.1, 9, 0.9);

  for (const sx of [-1, 1]) {
    // Seam under the top panel, and the webbing loop hanging from it.
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), 37.6, lerp(-7, 0.4, t))), 0.3, 0, 0.1, tack, 20));
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), lerp(37.5, 31.8, t), -2.8)), PALS.webbing, (k) => 0.05 + 0.4 * Math.sin((k / 20) * Math.PI), (k) => 0.2 + 0.4 * Math.sin((k / 20) * Math.PI), web, 20));
    g.add(sewn((t) => body.eval(V3(sx * (w / 2 + 1), 32.6 + 0.18 * t, -2.8)), 2.4, 0.1, 0.3, tack, 1));
  }
}

// ---------------------------------------------------------------- Hatka

// The bag as it rides on bigger packs, with what shows when it doesn't: the compartment on its back and its
// shoulder straps. Those are plain webbing, from D-rings at the top to ones at the bottom seam.
export function buildHatka(pk, ck) {
  const { w, h, d } = pk.dims;
  const back = -d / 2;
  const body = packBody(pk);
  const g = new THREE.Group();
  const web = fabric(ck, 'web');
  const tack = fabric(ck, 'tack');
  const hw = fabric(ck, 'hardware');
  const bag = buildPouch('hatka_12l', ck);
  bag.position.set(0, h, back);
  g.add(bag);
  const on = (x, y) => body.eval(V3(x, y, back));

  // Hem of the back compartment, and the seams down its sides.
  const mouth = 38.4;
  const cloth = fabric(ck, 'body');
  g.add(sewn((t) => on(lerp(-w / 2 + 2.2, w / 2 - 2.2, t), mouth - 0.6), 1.3, 0, 0.16, cloth, 50));
  g.add(sewn((t) => on(lerp(-w / 2 + 2.2, w / 2 - 2.2, t), mouth + 0.1), 0.14, 0, 0.1, plain('#1b1b1a'), 50));
  stitches(g, (t) => on(lerp(-w / 2 + 2.4, w / 2 - 2.4, t), mouth - 1.1), w - 4.8, 0.15, tack);
  for (const sx of [-1, 1]) g.add(sewn((t) => body.eval(V3((sx * w) / 2, lerp(3, mouth, t), -1.2)), 0.3, 0, 0.12, cloth, 50));

  const harness = new THREE.Group();
  const strap = ({ pts, across }) => harness.add(band(pts, across, web));
  // A ring with a strap in it that leaves along `dir`.
  const hold = (ring, dir) => {
    const at = straight(ring.bar.clone().addScaledVector(ring.up, 1.86), dir, ring.out);
    const [far, { n, across }] = [2.6, at(0)];
    harness.add(lay(dRing(hw), ring.bar.clone().addScaledVector(ring.out, -0.26), ring.up, ring.out), lay(slide(hw), at(far).p.addScaledVector(n, 0.1), dir, n));
    return { ...throughRing(at, ring, { far }), own: across };
  };
  for (const sx of [-1, 1]) {
    // At the top, webbing sewn on above the compartment holds the ring.
    const x = sx * 4.3;
    const at = on(x, 40).p;
    const sewnOn = on(x, 38.8);
    const lean = V3(sx * 0.1, 0.92, -0.38).normalize();
    const out = V3(0, -0.38, -0.92);
    out.addScaledVector(lean, -out.dot(lean)).normalize();
    const high = { bar: on(x, 41).p.addScaledVector(out, 0.55), up: lean, out, from: sewnOn.p, n: sewnOn.n };
    g.add(aroundBar(high, web));
    const start = hold(high, V3(sx * 0.16, 0.88, -0.45).normalize());
    const over = new THREE.CatmullRomCurve3([
      start.pts.at(-1), V3(sx * 6.6, 51.2, at.z - 6.6), V3(sx * 8, 51.4, at.z - 9), V3(sx * 9.6, 45, at.z - 10.6),
      V3(sx * 10.8, 33, at.z - 9.6), V3(sx * 11.6, 21, at.z - 7.6), V3(sx * 12, 14.6, at.z - 5.8),
    ], false, 'centripetal').getSpacedPoints(46).slice(1);
    // Its face turns from the wearer's back to over the shoulder.
    const nrm = facing(over, V3(1, 0, sx * 0.3).normalize(), V3(0, 0.6, -1));
    for (let k = 1; k < nrm.length; k++) if (nrm[k].dot(nrm[k - 1]) < 0) nrm[k].negate();
    const across = acrossOf(over, nrm).map((v, k) => (k < 8 ? start.own.clone().lerp(v, smooth(k / 8)).normalize() : v));
    strap({ pts: [...start.pts, ...over], across: [...start.across, ...across] });

    // It ends in a ladderlock that looks away from the bag. The rest is one piece, from the ring in the side seam: it turns
    // to face the wearer on its way up, and comes down again as the loose end.
    const lock = lockAt(over, nrm.at(-1).clone().negate());
    harness.add(lay(strapLock(hw), lock.mid, lock.rise, lock.away));
    const low = hatkaLoop(body, sx, 0, back);
    const dir = lock.mid.clone().sub(low.bar).addScaledVector(low.up, -1.86).normalize();
    const lower = hold(low, dir);
    const z = lock.mid.z;
    strap(throughLock(lower, lower.own, dir, lock, V3(sx * 12.7, 5, z + 0.4), V3(sx * 12.5, 1, z + 2.2)));
  }
  return { body: bake(g), harness: bake(harness) };
}

// ---------------------------------------------------------------- harness

// No frame: a foam sheet in a sleeve down the back, padded straps hung from steel rings at the top
// and run down to rings at the bottom corners, a sternum strap and a carry handle.
export function buildDayHarness(pk, ck) {
  const g = new THREE.Group();
  const { w, d } = pk.dims;
  const h = pk.bodyH ?? pk.dims.h;
  const back = -d / 2;
  const cloth = fabric(ck, 'body');
  const web = fabric(ck, 'web');
  const strapWeb = webbingFor(pk, ck, 'shoulder');
  const tack = fabric(ck, 'tack');
  const hw = fabric(ck, 'hardware', pk.hardware);
  const foam = fabric(ck, 'pad');
  const steel = plain('#303236', 0.4);

  g.add(new SoftBody(w - 2.4, h - 3.6, 2.2, { r: 0.9, crown: [0.2, 0.3, 0.6], wrinkle: 0.2, seed: 4, center: [0, (h - 3.6) / 2 + 0.7, back - 0.6] }).mesh(pk.harness.blackBack ? foam : pk.harness.plainBack ? fabric(ck, 'solid') : cloth, 1));

  for (const sx of [-1, 1]) {
    const pts = bez(V3(sx * 6.8, h + 0.4, back - 1.6), V3(sx * 6.9, h + 5.6, back - 9), V3(sx * 9.6, h - 8, back - 19.5), V3(sx * 12.6, h * 0.4, back - 10.4), 34);
    const nrm = oneSide(facing(pts, V3(1, 0, sx * 0.25).normalize(), V3(0, 0.5, -1)));
    const across = acrossOf(pts, nrm);
    // The pad stops short of the ring above and the ladderlock below.
    const padded = (list) => list.slice(3, 34);
    const wide = (t) => 6.4 - 2.2 * lerp(3 / 34, 33 / 34, t) ** 2 - 1.5 * (1 - smooth(t * 9));
    g.add(pad(padded(pts), padded(nrm), padded(across), wide, 1, cloth));
    g.add(pad(padded(pts).map((p, k) => p.clone().addScaledVector(nrm[k + 3], -0.26)), padded(nrm), padded(across), (t) => wide(t) - 0.3, 0.8, foam));

    // Webbing runs down the middle, loose between its stitches. Its upper end goes through a steel ring, held by webbing
    // from the back seam, and back into a slide.
    const run = [0];
    for (let k = 1; k < pts.length; k++) run.push(run[k - 1] + pts[k].distanceTo(pts[k - 1]));
    const long = run.at(-1);
    const on = (a) => {
      const k = Math.min(pts.length - 2, Math.max(0, run.findIndex((r) => r > a) - 1));
      const f = (a - run[k]) / (run[k + 1] - run[k]);
      const n = nrm[k].clone().lerp(nrm[k + 1], f).normalize();
      const off = lerp(0.42, 0.62, smooth(a / 2)) * smooth((long - a) / 1.6);
      return { p: pts[k].clone().lerp(pts[k + 1], f).addScaledVector(n, off), n, across: across[k].clone().lerp(across[k + 1], f).normalize() };
    };
    const lean = V3(0, 0.9, -0.44).normalize();
    const high = { bar: on(0).p.addScaledVector(lean, -1.74), up: lean, out: V3(0, 0.44, 0.9).normalize() };
    g.add(lay(wireRing(steel), high.bar, high.up, high.out));
    g.add(aroundBar({ ...high, out: high.out.clone().negate(), from: V3(sx * 6.8, h - 3.2, back - 0.3), n: BACK }, strapWeb, 0.3));
    const far = 3.2;
    const { p, n, across: side } = on(far);
    g.add(lay(flatSlide(steel), p.clone().addScaledVector(n, 0.1), n.clone().cross(side), n));
    const start = throughRing(on, high, { r: 0.3, far, thick: 0.24 });
    const rest = Array.from({ length: 90 }, (_, k) => {
      const a = lerp(start.stop, long - 0.01, (k + 1) / 90);
      const e = on(a);
      return { ...e, p: e.p.addScaledVector(e.n, 0.2 * Math.abs(Math.sin(((a - start.stop) / (long - 1.6 - start.stop)) * Math.PI * 8)) * smooth((long - 1.6 - a) / 0.5)) };
    });
    const line = [...start.pts, ...rest.map((e) => e.p)];
    g.add(band(line, [...start.across, ...rest.map((e) => e.across)], strapWeb));

    // Below, the ladderlock, and webbing down to a ring on a fabric wing at the corner.
    const lock = lockAt(line, nrm.at(-1));
    g.add(lay(strapLock(hw), lock.mid, lock.rise, lock.away));
    const body = packBody(pk);
    // Clear of a hip belt.
    const rise = pk.harness.webBelt ? 4 : 0;
    const [top, bottom] = [8.4 + rise, 1.8 + rise].map((y) => body.eval(V3((sx * w) / 2, y, back + 1.4)).p);
    const out = V3(sx * 0.86, 0, -0.5);
    const up = V3(0, 0.7, -0.72);
    up.addScaledVector(out, -up.dot(out)).normalize();
    const flat = out.clone().cross(up);
    const tip = V3(sx * (w / 2 + 0.3), 6.1 + rise, back - 1.7);
    const ends = [1, -1].map((s) => tip.clone().addScaledVector(flat, s * sx * 1.45));
    if (ends[0].y < ends[1].y) ends.reverse();
    for (const s of [1, -1]) g.add(sheet((a, b) => ({ p: top.clone().lerp(bottom, s * sx > 0 ? b : 1 - b).lerp(ends[0].clone().lerp(ends[1], s * sx > 0 ? b : 1 - b), a), n: out.clone().multiplyScalar(s) }), 8, 8, 0.08, cloth, 5, 6));
    const low = { bar: tip.clone().addScaledVector(up, 1.2), up, out, from: tip.clone().addScaledVector(up, -0.3).addScaledVector(out, -0.16), n: out };
    g.add(lay(wireRing(steel), low.bar, up, out), aroundBar(low, web, 0.3));
    const from = low.bar.clone().addScaledVector(up, 1.74);
    const dir = lock.mid.clone().sub(from).normalize();
    const at = straight(from, dir, out);
    const z = lock.mid.z;
    const { pts: tail, across: turned } = throughLock(throughRing(at, low, { r: 0.3, far: 2.2, slide: false }), at(0).across, dir, lock, V3(sx * 13.2, 6, z + 0.8), V3(sx * 13, 2.2, z + 3.2));
    g.add(band(tail, turned, web));
    // The sternum strap's end goes around the shoulder strap, under its webbing.
    strapLoops(g, pts, nrm, across, [21], web);
  }

  // Sternum strap between the shoulder straps.
  const mid = (t) => cubicAt(V3(6.8, h + 0.4, back - 1.6), V3(6.9, h + 5.6, back - 9), V3(9.6, h - 8, back - 19.5), V3(12.6, h * 0.4, back - 10.4), t);
  const at = mid(0.62);
  const line = bez(V3(-at.x, at.y, at.z - 0.7), V3(-4, at.y - 0.4, at.z - 1.7), V3(4, at.y - 0.4, at.z - 1.7), V3(at.x, at.y, at.z - 0.7), 20);
  g.add(ribbon(line, facing(line, UP, BACK), UP, 2.2, -0.1, 0.12, web));
  const clip = srBuckle(hw, web);
  clip.scale.setScalar(0.85);
  clip.rotation.set(0, Math.PI, Math.PI / 2);
  clip.position.set(0, at.y - 0.3, at.z - 1.4);
  g.add(clip);

  // Carry handle.
  const hp = bez(V3(-4.2, h - 1.8, back - 0.5), V3(-4.2, h + 7, back - 2.4), V3(4.2, h + 7, back - 2.4), V3(4.2, h - 1.8, back - 0.5), 28);
  const hn = hp.map((p) => V3(p.x * 0.14, 0.3, -1).normalize());
  g.add(ribbon(hp, hn, acrossOf(hp, hn), PALS.webbing, 0, 0.26, web));
  for (const x of [-4.2, 4.2]) g.add(box(2.4, 1.4, 0.25, tack, x, h - 1.6, back - 0.75));

  if (pk.harness.webBelt) g.add(buildHipBelt(pk, ck));
  return g;
}
