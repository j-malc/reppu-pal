// Whole packs: flap, pockets, door, edges, webbing rows and patch. Units are cm.
import * as THREE from 'three';
import { PALS, PATCHES } from './gear.js';
import { recent } from './cache.js';
import { fabric, plain, webbingFor } from './materials.js';
import { V3, bake, bridge, cord, lerp, ribbon, sewn, sheet, slab } from './shapes.js';
import { gridU0, isBelt, isCarrier, rowTop } from './layout.js';
import { patchTexture } from './patches.js';
import { buildBelt } from './belts.js';
import { buildCarrier, chestPatch } from './carrier.js';
import { buildDuffel } from './duffel.js';
import { buildSmall } from './smallpacks.js';
import { hostSurface } from './mounted.js';
import { buildHarness } from './harness.js';
import { buildDayHarness, buildHatka, buildKahakka } from './daypack.js';
import { buildClam, crossField } from './clamshell.js';
import { LOOP, palsRow } from './webbing.js';
import { flapSurface, floatingLid, lidFront, onFace, packBody } from './bodies.js';
import { buildPaddedHarness, buildWebbingHarness } from './packharness.js';
import { stitches, zipPull } from './pouches.js';

// What a pack's loop field and any patch on it both lie on, so they stay parallel.
const PATCH = PATCHES.happy_green;

const lidPlate = (pk) => bridge(lidFront(pk), 0, pk.loopField.y, Math.max(pk.loopField.w, PATCH.w), Math.max(pk.loopField.h, PATCH.h));

function buildFlap(pk, ck, g) {
  const s = flapSurface(pk);
  const lid = fabric(ck, 'lid');
  const web = fabric(ck, 'web');
  const cloth = sheet((a, b) => {
    const bb = (1 - b) * s.length;
    return s.at(bb, (a * 2 - 1) * s.halfWidth(bb));
  }, 40, 52, 0.0, lid);
  g.add(cloth);
  // Binding tape folded around the edge: down one side, across the bottom, up the other.
  const L = s.length;
  const run = L * 2 + s.halfWidth(L) * 2;
  const edge = (q) => {
    if (q < L) return s.at(q, -s.halfWidth(q) + 0.35);
    if (q > run - L) return s.at(run - q, s.halfWidth(run - q) - 0.35);
    return s.at(L - 0.3, q - L - s.halfWidth(L));
  };
  // Averaged over a tape's width, so it rounds the folds instead of creasing.
  g.add(sewn((t) => {
    const q = t * run;
    const near = Math.min(0.5, q, run - q);
    const e = edge(q);
    for (const k of [-1, -0.5, 0.5, 1]) { const o = edge(q + k * near); e.p.add(o.p); e.n.add(o.n); }
    return { p: e.p.multiplyScalar(0.2), n: e.n.normalize() };
  }, 1.0, -0.2, 0.2, web, 150));
  if (s.seam) {
    // The Jääkäri S lid is one piece with its back panel: no seam between them, and the same binding
    // goes on down the back corners.
    const { w, d } = pk.dims;
    const body = packBody(pk);
    for (const sx of [-1, 1]) g.add(sewn((t) => body.eval(V3((sx * w) / 2, lerp(1, s.at(0, 0).p.y, t), -d / 2)), 1, 0, 0.2, web, 60));
  }
}

// Creases where elastic pulls cloth in: no two the same width, depth, length or distance apart.
function gathers(length, gap, seed) {
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const list = [];
  for (let x = gap * 0.6; x < length - gap * 0.4; x += gap * (0.45 + 1.1 * r()))
    // Some stay in the elastic, others carry on down the pocket as folds.
    list.push({ x, w: gap * (0.13 + 0.13 * r()), deep: 0.45 + 0.55 * r(), long: r() < 0.45 ? 1.2 + 2 * r() : 5 + 8 * r(), lean: 0.4 * (r() - 0.5) });
  return list;
}

// Low pocket on each side, sewn into the seams at its front and back corners and along the bottom.
function buildPockets(pk, ck, g) {
  const { h: ph, edge, slant = 0 } = pk.sidePockets;
  const { w, d } = pk.dims;
  const { r } = packBody(pk);
  const bound = edge === 'bound';
  const low = 1.2;
  const casing = bound ? 0.9 : 2.3;
  const back = d / 2 - 1.2;
  // It starts at the edge of the zip's cover strip where there is one.
  const front = pk.zipU ? d / 2 - r + (Math.PI / 2) * r - (pk.zipU + 1 - (w / 2 - r)) : d / 2 - 1.4;
  const len = front + back;
  for (const sx of [-1, 1]) {
    const folds = gathers(len, bound ? 1.7 : 1.15, 40 + sx * 9 + ph);
    // `x` runs from the back seam to the front one, `down` from the mouth.
    const mouth = (x) => 1.6 + ph - slant * (1 - x / len) - (bound ? 0.7 : 1.5) * Math.sin((Math.PI * x) / len) ** 0.8;
    const ruffle = (x) => folds.reduce((a, f) => a + f.deep * Math.exp(-(((x - f.x) / (1.3 * f.w)) ** 2)), 0);
    const at = (x, down, off, creased = 1) => {
      const e = onFace(pk, sx > 0 ? 'right' : 'left', -sx * (x - back), Math.max(low, mouth(x) - down - (bound ? 0 : 0.22 * ruffle(x) * Math.max(0, 1 - down / casing))));
      const tall = mouth(x) - low;
      const side = 1 - (1 - Math.min(1, Math.min(x, len - x) / 3.2)) ** 2.2;
      const foot = 1 - (1 - Math.min(1, Math.max(0, tall - down) / 3)) ** 2.2;
      const sag = Math.min(1, down / (tall * 0.6));
      const belly = 0.75 + 1.05 * sag * sag * (3 - 2 * sag);
      let dent = 0;
      for (const f of folds) {
        const past = Math.max(0, down - casing);
        // Below the elastic the folds spread, and are drawn in toward the middle.
        const c = f.x + past * (f.lean + 0.5 * (0.5 - f.x / len));
        const k = (x - c) / (f.w * (1 + 0.6 * past ** 0.75));
        if (Math.abs(k) < 3) dent += f.deep * (1 + Math.min(0.9, past * 0.35)) * Math.max(0, 1 - past / f.long) ** 1.2 * Math.exp(-k * k);
      }
      // Pulled tight along the stitching.
      const stitched = bound ? 0 : 0.16 * Math.exp(-(((down - casing) / 0.22) ** 2));
      const soft = 0.2 * Math.sin(x * 0.55 + down * 0.4 + sx) * Math.sin(down * 0.5 + x * 0.2);
      e.p.addScaledVector(e.n, -0.12 + side * foot * (belly + soft - stitched - creased * (bound ? 0.3 : 0.42) * Math.min(1, Math.max(0, tall - down - 1.2) / 4) * dent) + off);
      return e;
    };
    // Up the outside, over the lip and a little way back down the inside.
    const lip = 1.3;
    g.add(sheet((a, b) => {
      const x = (sx > 0 ? 1 - a : a) * len;
      const tall = mouth(x) - low;
      const s = b * (tall + lip) - tall;
      if (s <= 0) return at(x, -s, 0);
      return at(x, s, -Math.min(0.34, s * 0.9) * Math.min(1, Math.min(x, len - x) / 1.5));
    }, Math.round(len / 0.16), Math.round((ph + lip) / 0.3), 0, fabric(ck, 'pack')));
    const along = (down) => (t) => at(lerp(0.1, len - 0.1, t), down, 0, bound ? 0.35 : 1);
    if (bound) g.add(sewn(along(0.32), 0.95, -0.3, 0.1, plain('#262629', 0.85), 120));
    else g.add(sewn(along(casing), 0.1, -0.06, 0.03, fabric(ck, 'piping'), 160));
  }
}

// The Kantamus's lighter plain cloth: a roll-top collar sewn on under the lid, and the whole back.
function buildCollar(pk, ck, g) {
  const { w, h, d } = pk.dims;
  const { r } = packBody(pk);
  const cloth = fabric(ck, 'solid');
  // Around the bag at height y, starting from the middle of the back.
  const [X, Z] = [w / 2 - r, d / 2 - r];
  const arc = (Math.PI / 2) * r;
  const legs = [[X, 0, -1], [arc], [2 * Z, 1, 0], [arc], [2 * X, 0, 1], [arc], [2 * Z, -1, 0], [arc], [X, 0, -1]];
  const run = legs.reduce((a, l) => a + l[0], 0);
  const around = (t, y) => {
    let s = Math.min(t, 1 - 1e-6) * run;
    let [x, z] = [0, -Z];
    let turn = -Math.PI / 2;
    for (const [len, nx] of legs) {
      const part = Math.min(s, len);
      if (nx === undefined) turn += part / r;
      else { x -= Math.sin(turn) * part; z += Math.cos(turn) * part; }
      s -= part;
      if (s <= 0) break;
    }
    const e = onSurface(V3(x + r * Math.cos(turn), y, z + r * Math.sin(turn)));
    e.p.addScaledVector(e.n, 0.12);
    return e;
  };
  const onSurface = (p) => packBody(pk).eval(p);
  g.add(sheet((a, b) => around(1 - a, lerp(pk.collar, h - 0.6, b)), 180, 14, 0.14, cloth));
  for (const dy of [0.35, 1.3]) g.add(sewn((t) => around(t, pk.collar + dy), 0.1, 0.1, 0.18, fabric(ck, 'tack'), 150));
  g.add(sheet((a, b) => onSurface(V3(lerp(1, -1, a) * (w / 2 - 1.2), lerp(1.6, pk.collar + 0.2, b), -d / 2)), 60, 90, 0.16, cloth));
}

// Arched zip door on the front of the lower compartment, with its two grab loops.
function buildDoor(pk, ck, g) {
  const { halfW, y0, y1 } = pk.door;
  const R = 7;
  const straight = y1 - R - y0;
  const arc = (Math.PI / 2) * R;
  const run = 2 * (straight + arc) + 2 * (halfW - R);
  const at = (t) => {
    const s = (t - 0.5) * run;
    const a = Math.abs(s);
    const sg = Math.sign(s) || 1;
    let x = a;
    let y = y1;
    if (a > halfW - R) {
      const q = Math.min((a - halfW + R) / R, Math.PI / 2);
      x = halfW - R + R * Math.sin(q);
      y = y1 - R * (1 - Math.cos(q)) - Math.max(0, a - (halfW - R) - arc);
    }
    return onFace(pk, 'front', sg * x, y);
  };
  g.add(sewn(at, 2, 0, 0.3, fabric(ck, 'body'), 120));
  g.add(sewn((t) => { const e = at(lerp(3.4 / run, 1 - 3.4 / run, t)); e.p.y -= 1.2; return e; }, 0.4, 0.02, 0.16, plain('#1b1b1a'), 120));
  for (const x of [-3.2, 3.2]) {
    const { p } = onFace(pk, 'front', x, y1 + 1.4);
    const pts = Array.from({ length: 15 }, (_, k) => { const a = (k / 14) * Math.PI; return p.clone().add(V3(-1.5 * Math.cos(a), -4.4 * Math.sin(a), 0.5 + 0.5 * Math.sin(a))); });
    g.add(ribbon(pts, pts.map((q) => V3(q.x - p.x, q.y - p.y + 1.5, 0.4).normalize()), V3(0, 0, 1), 1.6, 0, 0.18, fabric(ck, 'web')));
  }
}

// Jääkäri-style floating lid: binding tape around the lower edge and one PALS row across the brow.
function buildLidEdge(pk, ck, g) {
  const lid = floatingLid(pk);
  const web = fabric(ck, 'web');
  const [hx, , hz] = lid.half;
  const y = pk.lid.front + 0.6;
  const { z } = lid.center;
  const run = 2 * (2 * hz + hx);
  g.add(sewn((t) => {
    const q = t * run;
    if (q < 2 * hz) return lid.eval(V3(-hx, y, z - hz + q));
    if (q > run - 2 * hz) return lid.eval(V3(hx, y, z - hz + run - q));
    return lid.eval(V3(q - 2 * hz - hx, y, z + hz));
  }, 1.1, -0.05, 0.14, web, 120));
  const w = 6 * PALS.colPitch;
  const brow = pk.loopField.y + pk.loopField.h / 2 + 2;
  palsRow(g, (u) => lid.eval(V3((u - w / 2) * 0.94, brow, z + hz)), 6, web, fabric(ck, 'tack'), -0.4);
  if (pk.lid.browRows > 1) palsRow(g, (u) => lid.eval(V3((u - w / 2) * 0.94, pk.lid.top + 2, z + hz * 0.45)), 6, web, fabric(ck, 'tack'), -0.4);
}

// Bungee criss-crossed over the floating lid through little webbing loops.
function buildBungee(pk, ck, g) {
  const lid = floatingLid(pk);
  const y = pk.lid.top + 2;
  const X = 11;
  const Z = 6.5;
  const pts = [[-X, Z], [X, -Z], [X, Z], [-X, -Z]];
  const line = [];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[(i + 1) % 4];
    for (let k = 0; k < 12; k++) {
      const { p, n } = lid.eval(V3(lerp(ax, bx, k / 12), y, lerp(az, bz, k / 12)));
      line.push(p.addScaledVector(n, 0.22));
    }
  }
  g.add(cord(line, 0.2, fabric(ck, 'bungee'), true, 160));
  for (const [x, z] of pts) g.add(sewn((t) => lid.eval(V3(x + Math.sign(x) * (t * 2 - 0.6), y, z)), 1.4, 0, 0.45, fabric(ck, 'web'), 6));
}

const packCache = recent();
// Kinds of gear with a way of their own to be put together. Straps that shouldn't get in the way of picking a
// pouch go in `harness`.
const MAKERS = { hatka: buildHatka, duffel: buildDuffel, hip: buildSmall, chest: buildSmall, carrier: (pk, ck) => ({ body: buildCarrier(pk, ck), harness: new THREE.Group() }) };

// Whatever was built before is off screen by the time something new is asked for.
export function buildPack(pk, lo) {
  const belt = isBelt(pk);
  const key = belt ? `${pk.key}|${lo.packColor}|${lo.padColor}|${lo.harnessColor}` : `${pk.key ?? pk.name}|${lo.packColor}`;
  const [body, harness] = packCache(key, 4, () => {
    const make = MAKERS[pk.kind ?? pk.style];
    const made = make ? make(pk, lo.packColor) : belt ? { body: buildBelt(pk, lo), harness: pk.belt.harness === 'none' ? new THREE.Group() : buildHarness(pk, lo) } : makePack(pk, lo.packColor);
    return new THREE.Group().add(made.body, made.harness);
  }).children;
  return { body: body.clone(), harness: harness.clone() };
}

function makePack(pk, ck) {
  const g = new THREE.Group();
  const { d } = pk.dims;
  const body = packBody(pk);
  const web = fabric(ck, 'web');
  const palsWeb = webbingFor(pk, ck, 'pals');
  const tack = fabric(ck, 'tack');
  g.add(body.mesh(fabric(ck, 'pack'), 0.95, pk.open?.main ? pk.clam.zip : undefined));

  if (pk.lid.type === 'flap') buildFlap(pk, ck, g);
  if (pk.clam) buildClam(pk, ck, g);
  else if (pk.style) buildKahakka(pk, ck, g);
  if (pk.lid.type === 'floating') {
    g.add(floatingLid(pk).mesh(fabric(ck, 'lid'), 0.9));
    if (pk.lid.style === 'bungee') buildBungee(pk, ck, g);
    else buildLidEdge(pk, ck, g);
    if (pk.sidePockets) buildPockets(pk, ck, g);
    if (pk.collar) buildCollar(pk, ck, g);
    // Covered side-access zip: a raised fabric strip down each front corner, with cord pulls.
    if (pk.zipU) for (const u of [-pk.zipU, pk.zipU])
      g.add(sewn((t) => onFace(pk, 'front', u, lerp(5, pk.lid.front + 3, t)), 2.1, 0, 0.12, fabric(ck, 'body'), 40));
    if (pk.zipU) for (const dx of [0, 0.5]) {
      const { p, n } = onFace(pk, 'front', pk.zipU + 1.3, pk.lid.front - 2);
      zipPull(g, p.addScaledVector(n, 0.2).add(V3(0, dx * 3.8, 0)), n, V3(0, -1, 0).addScaledVector(n, n.y).normalize(), ck, dx ? (x) => 0.42 * Math.min(1, Math.max(0, (x - 0.5) / 1.3)) : undefined, 1.1);
    }
  }

  // Folded down, it lies on what is sewn to it.
  if (!pk.faces.front.shut) loopAndLabel(pk, ck, g);

  for (const [face, grid] of Object.entries(pk.faces)) {
    // Hip belts bring their own webbing, and side pockets and loop have none.
    if (grid.hip || grid.pocket || grid.loop || grid.shut) continue;
    const u0 = gridU0(grid);
    for (let r = 0; r < grid.rows; r++) {
      if (grid.gap?.includes(r)) continue;
      const y = rowTop(grid, r) - PALS.webbing / 2;
      if (face === 'lid') {
        const s = flapSurface(pk);
        palsRow(g, (u) => s.at(s.zToB(-y), u0 + u), grid.columns, palsWeb, tack);
      } else palsRow(g, (u) => onFace(pk, face, u0 + u, y), grid.columns, palsWeb, tack, grid.head, grid.tail, pk.straps.filter((k) => k.underRows && k.face === face).map((k) => k.u - u0));
    }
  }

  if (pk.door) buildDoor(pk, ck, g);
  // Loops along the bottom front edge, standing open for a strap to go through.
  for (const u of pk.toolLoops ?? []) {
    const on = (x, off) => { const e = onFace(pk, 'front', x, 0.4); e.n.set(0, -0.35, 1).normalize(); e.p.addScaledVector(e.n, off); return e; };
    g.add(sewn((t) => on(u + lerp(-2.6, 2.6, t), 0.1 + 1.5 * Math.sin(Math.PI * t) ** 0.7), PALS.webbing, 0, 0.16, web, 26));
    for (const e of [-2.6, 2.6]) g.add(sewn((t) => on(u + e - 0.15 + 0.3 * t, 0.1), PALS.webbing * 0.94, 0.1, 0.24, tack, 1));
  }
  // Behind the bottom edge, more of them hang down to the floor.
  for (const u of pk.hangLoops ?? []) {
    const drop = (t) => {
      const turn = Math.PI * 2 * t;
      const low = (1 - Math.cos(turn)) / 2;
      return V3(u, 6.8 - 6.6 * low, -d / 2 + 0.5 - 1.5 * low - 1.1 * Math.sin(turn) * Math.sin(turn / 2));
    };
    g.add(sewn((t) => ({ p: drop(t), n: drop(Math.min(1, t + 0.01)).sub(drop(Math.max(0, t - 0.01))).cross(V3(1, 0, 0)).normalize() }), PALS.webbing, -0.08, 0.08, web, 36));
  }
  for (const { y, columns } of pk.trim ?? []) {
    const w = columns * PALS.colPitch;
    palsRow(g, (u) => onFace(pk, 'front', u - w / 2, y), columns, palsWeb, tack);
  }

  const harness = pk.harness.type === 'day' ? buildDayHarness(pk, ck) : pk.harness.type === 'webbing' ? buildWebbingHarness(pk, ck) : buildPaddedHarness(pk, ck);
  // Lid straps carry on underneath, below the webbing rows.
  if (!pk.style) for (const s of pk.straps) if (s.type === 'lid') g.add(sewn((t) => onFace(pk, 'bottom', s.u, lerp(d / 2 - 3, -d / 2 + 1, t)), PALS.webbing, 0, 0.1, web, 30));
  // Without webbing rows there, each strap runs through two short pieces of webbing instead.
  if (!pk.faces.bottom) for (const s of pk.straps) if (s.type === 'lid') for (const z of [-0.29 * d, 0.29 * d])
    g.add(sewn((t) => onFace(pk, 'bottom', s.u + (t - 0.5) * 6.1, z), PALS.webbing, 0.05, (k) => (k > 2 && k < 10 ? 0.24 : 0.14), web, 12));
  return { body: bake(g), harness: bake(harness) };
}

// The field of loop on the lid or the front, with the small label beside or below it.
function loopAndLabel(pk, ck, g) {
  const front = lidFront(pk);
  const lf = pk.loopField;
  g.add(lf.cross ? crossField(lidPlate(pk), lf, ck) : slab(lidPlate(pk), 0, lf.y, lf.w, lf.h, -0.9, LOOP, fabric(ck, pk.print?.includes('loop') ? 'printloop' : 'loop', lf.colors)));
  // Sewn down all around, and corner to corner where it is a big one.
  const plate = lidPlate(pk);
  const thread = fabric(ck, 'groove', lf.colors);
  const seam = (ax, ay, bx, by) => stitches(g, (t) => plate(lerp(ax, bx, t), lf.y + lerp(ay, by, t)), Math.hypot(bx - ax, by - ay), LOOP - 0.03, thread);
  const [ex, ey] = [lf.w / 2 - 0.35, lf.h / 2 - 0.35];
  for (const s of [-1, 1]) {
    seam(-ex, s * ey, ex, s * ey);
    seam(s * ex, -ey, s * ex, ey);
    if (lf.crossed) seam(-s * ex, -ey, s * ex, ey);
  }
  if (lf.through) seam(-lf.w / 2, lf.through - lf.h / 2, lf.w / 2, lf.through - lf.h / 2);
  // A narrow label folded into its right edge, reading upward. Like the big one, it has a plain bar for the lettering.
  if (lf.tag) {
    const [x, y] = [lf.w / 2 + 0.45, lf.y + lf.h / 2 - 2.7];
    const on = bridge(front, x, y, 1.2, 4.4);
    g.add(slab(on, x, y, 1.2, 4.4, -0.2, 0.1, plain(ck === 'multicam' ? '#2a2a2c' : '#454140', 0.9)));
    g.add(slab(on, x + 0.08, y, 0.26, 3.4, 0, 0.12, plain('#a8a19a', 0.9)));
  }
  // Small woven label without the name. Unless a pack has its own look: tan on M05, black on the rest.
  if (pk.label) {
    const { w: lw, h: lh, ...tan } = pk.labelLook ?? { w: 5, h: 2.7, m05: '#7a6643' };
    const on = bridge(front, 0, pk.label, lw, lh);
    g.add(slab(on, 0, pk.label, lw, lh, -0.4, 0.08, fabric(ck, 'tack')));
    g.add(slab(on, 0, pk.label, lw - 0.6, lh - 0.6, 0, 0.15, plain(tan[ck] ?? '#1b1b1c', 0.9)));
    // White thread where the lettering is, as plain bars.
    const thread = plain(tan[ck] ? '#cfc6b2' : '#c9c7c1', 0.9);
    for (const [y, wide, tall] of [[0.14, 0.56, 0.1], [-0.1, 0.34, 0.05], [-0.22, 0.28, 0.05]]) g.add(slab(on, 0, pk.label + y * lh, wide * lw, tall * lh, 0.1, 0.17, thread));
  }
}

const patchMats = new Map();

export function buildPatch(pk, id) {
  const p = PATCHES[id];
  if (patchMats.has(id) === false) patchMats.set(id, new THREE.MeshStandardMaterial({ map: patchTexture(id), color: '#d2d2d2', roughness: 0.95 }));
  const g = new THREE.Group();
  if (isCarrier(pk)) g.add(chestPatch(pk, p, patchMats.get(id)));
  else if (pk.patchAt) g.add(slab(bridge(hostSurface(pk, 'front'), ...pk.patchAt, 15, 8), ...pk.patchAt, p.w, p.h, LOOP - 0.02, LOOP + 0.26, patchMats.get(id)));
  else g.add(slab(lidPlate(pk), 0, pk.loopField.y, p.w, p.h, LOOP - 0.02, LOOP + 0.26 + (pk.loopField.proud ?? 0), patchMats.get(id)));
  return g;
}

// Local frame: centered on x, top edge at y = 0, back face at z = 0, front toward +z.
