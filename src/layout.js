// Pure layout maths: where faces, grid cells and pouches sit. No rendering here.
import * as THREE from 'three';
import { BELT_PADS, CARRIER_ADDONS, FACE_NAMES, HARNESSES, PALS, PATCHES, PLACARDS, POUCHES } from './gear.js';

// ---------------------------------------------------------------- face geometry
// Each face has a 2D frame seen from outside the pack: u runs left to right, v runs "up" (toward
// the top on upright faces, toward the hinge at the back on the lid), n is the outward normal.
// A pouch's local x/y/z map onto u/v/n, so pouches hang "down" a face the way they would in use.

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

function makeFrame(u, v, n, off, width, yMin, yMax) {
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, n));
  return { u, v, n, off, width, yMin, yMax, q };
}

export const LID_TOP_RISE = 0.3;

export function faceFrame(pk, face) {
  if (pk.frames) return pk.frames[face];
  if (pk.faces[face]?.frame) return pk.faces[face].frame;
  const { w, h, d } = pk.dims;
  const up = V(0, 1, 0);
  if (face === 'front') return makeFrame(V(1, 0, 0), up, V(0, 0, 1), d / 2, w, 0, h);
  const corner = pk.faces[face]?.corner;
  if (corner) {
    // Across a rounded corner, its plane touching the cloth in the middle.
    const a = (corner.side * corner.turn * Math.PI) / 180;
    const [n, u, at] = [V(Math.sin(a), 0, Math.cos(a)), V(Math.cos(a), 0, -Math.sin(a)), V(corner.at[0], 0, corner.at[1])];
    return { ...makeFrame(u, up, n, at.dot(n), 10, 0, h), mid: at.dot(u) };
  }
  if (face === 'right') return makeFrame(V(0, 0, -1), up, V(1, 0, 0), w / 2, d, 0, h);
  if (face === 'left') return makeFrame(V(0, 0, 1), up, V(-1, 0, 0), w / 2, d, 0, h);
  if (face === 'bottom') return makeFrame(V(1, 0, 0), V(0, 0, 1), V(0, -1, 0), 0, w, -d / 2, d / 2);
  return makeFrame(V(1, 0, 0), V(0, 0, -1), up, h + LID_TOP_RISE, w, -d / 2, d / 2);
}

export function facePoint(fr, u, y, h) {
  return fr.n.clone().multiplyScalar(fr.off + h).addScaledVector(fr.u, u).addScaledVector(fr.v, y);
}

export const gridU0 = (g) => g.u0 ?? cornerMid(g.corner) - (g.columns * PALS.colPitch) / 2;
const cornerMid = (c) => (c ? c.at[0] * Math.cos((c.turn * Math.PI) / 180) - c.side * c.at[1] * Math.sin((c.turn * Math.PI) / 180) : 0);
// Rows are evenly spaced unless the face lists their heights in `tops`.
export const rowTop = (g, r) => g.tops?.[r] ?? g.topY - r * PALS.rowPitch;
export const nearestRow = (g, y) => (g.tops ? g.tops.reduce((a, t, r) => (Math.abs(t - y) < Math.abs(g.tops[a] - y) && !g.gap?.includes(r) ? r : a), 0) : Math.round((g.topY - y) / PALS.rowPitch));
export const lidBottom = (pk) => (pk.lid.type === 'none' ? pk.dims.h : pk.lid.type === 'flap' ? pk.dims.h - pk.lid.drop : pk.lid.front);
// From the cloth to a mounted pouch's back: room for one strap under one row of webbing.
export const POUCH_STANDOFF = 0.44;
// A padded belt's loops lie over its webbing.
const beltGap = (pk) => (pk.belt.pad === 'none' ? 0.46 : 0.58);
// Cordura gives about this much before an overlap or overhang becomes a real fit problem.
export const SNUG = 1.0;

// ---------------------------------------------------------------- pack hip belts
// Shaped as if worn: the wearer stands behind the pack, facing -z. `s` is the distance around the
// waist from the middle of the back; +x is the wearer's right.
const waists = new Map();
export function waistLine(pk) {
  if (pk.line) return pk.line;
  const { w, d } = pk.dims;
  const back = -d / 2;
  if (waists.has(`${w}|${d}`)) return waists.get(`${w}|${d}`);
  const k = Math.min(1.05, Math.max(0.94, w / 31));
  const half = [[0, -0.9], [7, -0.9], [12.4, -1.7], [16.4, -6], [17, -11], [15.4, -16], [11.2, -20.2], [5.6, -22.2], [0, -22.7]]
    .map(([x, z]) => V(x * k, 0, back + z));
  const curve = new THREE.CatmullRomCurve3(half, false, 'centripetal');
  curve.arcLengthDivisions = 400;
  const line = bothWays(curve);
  waists.set(`${w}|${d}`, line);
  return line;
}
// Walks a curve drawn for the +x half, on either side.
function bothWays(curve) {
  const length = curve.getLength();
  // h is off the line, away from the wearer.
  const at = (s, y, h = 0) => {
    const t = Math.min(1, Math.abs(s) / length);
    const sx = s < 0 ? -1 : 1;
    const p = curve.getPointAt(t);
    const dir = curve.getTangentAt(t);
    const n = V(-dir.z, 0, dir.x).normalize();
    p.addScaledVector(n, h);
    return { p: V(sx * p.x, y, p.z), n: V(sx * n.x, 0, n.z) };
  };
  return { at, length };
}
// Height of a hip belt's middle: it dips toward the front.
export function hipY(belt, s) {
  const t = Math.min(1, Math.max(0, (Math.abs(s) - belt.from) / 24));
  return belt.y[0] + (belt.y[1] - belt.y[0]) * t * t * (3 - 2 * t);
}
// An external frame holds the belt further back.
export const harnessShift = (pk) => (pk.harness?.tubeFrame ? -2.2 : 0);

// On a hip belt u runs left to right from outside, centered on its webbing: toward the buckle on
// the right hip, away from it on the left.
const hipS = (g, u) => g.hip * (g.hipBelt.s0 + (g.columns * PALS.colPitch) / 2 + g.hip * u);
export function hipFrame(pk, face, u, h = 0) {
  const g = pk.faces[face];
  const { p, n } = waistLine(pk).at(hipS(g, u), hipY(g.hipBelt, hipS(g, u)), h);
  p.z += harnessShift(pk);
  const up = V(0, 1, 0);
  const along = up.clone().cross(n).normalize();
  return { p, n, u: along, v: up, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, n)) };
}

// Which faces an item can go on. Hip belts take what fits their webbing, not pack side pouches.
export function takes(g, def) {
  if (sticks(def)) return !!g.loop && (canLie(g, def, false) || canLie(g, def, true));
  if (g.loop) return false;
  if (clipsOn(def)) return !g.hip && !g.pocket;
  if (g.pocket) return pocketSpots(g, def).length > 0;
  if (g.turned && (def.style === 'side' || def.style === 'hip')) return false;
  if (g.narrow && def.footprint[0] > g.columns) return false;
  if (g.corner && def.style === 'side') return false;
  if (!g.columns || (g.tops && !g.gap && def.style === 'side')) return false;
  return !g.hip || (def.style !== 'side' && def.style !== 'hip' && def.footprint[0] <= g.columns);
}

// Where on a side with a pocket something goes, as columns: 0 in the pocket, 1 outside it under the straps.
export function pocketSpots(g, def) {
  const side = def.style === 'side';
  const out = side ? def.volume <= g.outside : (def.style === 'lidded' || def.style === 'zipped') && def.dims.h >= g.span;
  return [...(side && def.volume <= g.inside ? [0] : []), ...(out ? [1] : [])];
}
export const outsidePocket = (pk, p) => !!pk.faces[p.face].pocket && p.col === 1;

// Middle of the pack's side compression straps, where clip-on gear hangs.
export function strapHeights(pk) {
  return [...new Set(pk.straps.filter((s) => s.type === 'compression').map((s) => s.y))].sort((a, b) => b - a);
}
export const clipsOn = (def) => def.mount === 'straps';

// ---------------------------------------------------------------- loop
// Hook-backed gear goes anywhere on a loop face where its hook gets enough hold, upright or on its side.
// Such a face is counted in whole cm from the top left of where things may lie: `area` is that, and
// `fields` are the pieces of loop on it, each as [left, bottom, right, top] in face coordinates.
export const sticks = (def) => def.mount === 'loop';
const loopFace = (area, fields, more) => ({ loop: true, area, fields, columns: Math.floor(area[2] - area[0]), rows: Math.floor(area[3] - area[1]), blocked: [], ...more });
// Width and height of something as it lies there.
export const lies = (def, turn) => (turn ? [def.dims.h, def.dims.w] : [def.dims.w, def.dims.h]);
// From the cloth to its back: the pile of the loop, and the hook in it.
const LOOP_STANDOFF = 0.34;
const QUARTER = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2);

export const canLie = (g, def, turn) => holds(g, def, turn).length > 0;
// Every place on a loop face where something holds, with how much of its hook is on loop. Across strips that
// is never all of it. Something goes on a face that has a place with a good grip, and there on any with some.
// Organizers are webbing themselves, so they go where they line up with what they are on.
const [GRIP, SOME, LINED_UP] = [0.4, 0.3, 0.85];
const places = new WeakMap();
function holds(g, def, turn) {
  if (!places.has(g)) places.set(g, new Map());
  const known = places.get(g);
  const key = `${def.name}|${!!turn}`;
  if (known.has(key)) return known.get(key);
  const [w, h] = lies(def, turn);
  const [hw, hh] = turn ? [def.hook[1], def.hook[0]] : def.hook;
  const [l, b, r, t] = g.area;
  const all = [];
  for (let row = 0; t - row - h > b - 0.01; row++) for (let col = 0; l + col + w < r + 0.01; col++) {
    const [u, y] = [l + col + w / 2, t - row - h / 2];
    const on = g.fields.reduce((sum, f) => sum + Math.max(0, Math.min(f[2], u + hw / 2) - Math.max(f[0], u - hw / 2)) * Math.max(0, Math.min(f[3], y + hh / 2) - Math.max(f[1], y - hh / 2)), 0);
    all.push({ col, row, hold: on / (hw * hh) });
  }
  const best = all.reduce((most, a) => Math.max(most, a.hold), 0);
  known.set(key, best < GRIP ? [] : all.filter((a) => a.hold >= (def.loops ? LINED_UP * best : SOME)));
  return known.get(key);
}

// Those of its places on its face, lying one way or the other, that are clear of everything else there.
export function freePlaces(pk, p, turn, others) {
  const g = pk.faces[p.face];
  const def = POUCHES[p.type];
  const [w, h] = lies(def, turn);
  const there = others.filter((o) => o.face === p.face).map((o) => pouchRect(pk, o));
  return holds(g, def, turn).filter(({ col, row }) => {
    const [u, y] = [g.area[0] + col, g.area[3] - row];
    return !there.some((r) => overlaps(r, { u0: u, u1: u + w, y0: y - h, y1: y }, 0.05));
  });
}
const least = (list, cost) => (list.length ? list.reduce((a, q) => (cost(q) < cost(a) ? q : a)) : null);

// Where something held over its loop goes: the nearest free place, or null.
export function nearestPlace(pk, p, others, col, row) {
  return least(freePlaces(pk, p, p.turn, others), (q) => Math.hypot(q.col - col, q.row - row));
}

// One step with an arrow key. On loop, that is the next free place more or less that way.
export function stepAnchor(pk, p, others, dc, dr) {
  const g = pk.faces[p.face];
  if (!g.loop) return clampAnchor(g, POUCHES[p.type], p.col + dc, p.row + dr);
  const on = (q) => (q.col - p.col) * dc + (q.row - p.row) * dr;
  const off = (q) => Math.abs((q.col - p.col) * dr) + Math.abs((q.row - p.row) * dc);
  const { col, row } = least(freePlaces(pk, p, p.turn, others).filter((q) => on(q) > 0 && off(q) < 4), (q) => on(q) + 3 * off(q)) ?? p;
  return { col, row };
}

// The same thing turned a quarter about its middle, clear of its neighbours, or null when there is no room for that.
export function turnedSpot(pk, p, others) {
  const [w, h] = lies(POUCHES[p.type], p.turn);
  const spot = least(freePlaces(pk, p, !p.turn, others), (q) => (q.col - p.col - (w - h) / 2) ** 2 + (q.row - p.row - (h - w) / 2) ** 2);
  return spot && { turn: !p.turn, col: spot.col, row: spot.row };
}

// Whether two outlines on one face overlap by more than this much both ways.
const overlaps = (a, b, much) => Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > much && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > much;
// Whether two pouches need the same webbing, or the same loop.
export function crowded(pk, a, b) {
  if (pk.faces[a.face].loop) return a.face === b.face && overlaps(pouchRect(pk, a), pouchRect(pk, b), 0.05);
  const taken = new Set(cells(pk, a));
  return cells(pk, b).some((k) => taken.has(k));
}

// ---------------------------------------------------------------- belts
// A belt's one face is a curve: u is the distance around the waist from the middle of the back,
// growing to the right as seen from outside (so toward the wearer's right hip), and the wearer
// faces +z.
export const isBelt = (pk) => pk.kind === 'belt';
export const isCarrier = (pk) => pk.kind === 'carrier';
export const isDuffel = (pk) => pk.kind === 'duffel';
// Packs whose front unzips and folds down.
export const isClam = (pk) => !!pk.clam;
// Hip packs and chest packs.
export const isSmall = (pk) => pk.kind === 'hip' || pk.kind === 'chest';
export const faceName = (pk, face) => pk.faceNames?.[face] ?? FACE_NAMES[face];
export const BELT_Y = 26;
const HARNESS_TOP = 70.5;

// Oval of a given circumference, a little wider than deep, with a table for walking it by distance.
function oval(length) {
  const ratio = 0.76;
  const at = (a, t) => [-a * Math.sin(t), -a * ratio * Math.cos(t)];
  const N = 720;
  const walk = (a) => {
    const len = [0];
    let [px, pz] = at(a, -Math.PI);
    for (let k = 1; k <= N; k++) {
      const [x, z] = at(a, -Math.PI + (k / N) * 2 * Math.PI);
      len.push(len[k - 1] + Math.hypot(x - px, z - pz));
      [px, pz] = [x, z];
    }
    return len;
  };
  const a = length / walk(1)[N];
  const len = walk(a);
  const angle = (u) => {
    const d = Math.min(length, Math.max(0, u + length / 2));
    let lo = 0;
    let hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m; }
    return -Math.PI + ((lo + (d - len[lo]) / (len[hi] - len[lo] || 1)) / N) * 2 * Math.PI;
  };
  // The other way: distance around at an angle.
  const distance = (t) => {
    const k = ((t + Math.PI) / (2 * Math.PI)) * N;
    const i = Math.min(N - 1, Math.max(0, Math.floor(k)));
    return len[i] + (len[i + 1] - len[i]) * (k - i) - length / 2;
  };
  return { a, b: a * ratio, angle, distance };
}

const belts = new Map();
// A pack as currently set up. Packs are fixed; a belt's shape follows its size, waist and pad.
export function setUp(pk, lo) {
  if (isCarrier(pk)) return fitCarrier(pk, lo);
  if (isDuffel(pk)) return fitDuffel(pk, lo);
  if (isSmall(pk)) return fitSmall(pk, lo);
  if (isClam(pk)) return fitClam(pk, lo);
  if (!isBelt(pk)) return pk;
  const size = pk.sizes[lo.size] ? lo.size : Object.keys(pk.sizes)[0];
  const pad = lo.pad in BELT_PADS ? lo.pad : 'none';
  const harness = lo.harness in HARNESSES ? lo.harness : 'none';
  const key = `${pk.name}|${size}|${lo.waist}|${pad}|${harness}`;
  if (belts.has(key)) return belts.get(key);
  const S = pk.sizes[size];
  const P = BELT_PADS[pad];
  const length = lo.waist + 2 * Math.PI * P.thick;
  const slim = P.sizes?.reduce((best, z) => (Math.abs(length - z.length - 22) < Math.abs(length - best.length - 22) ? z : best));
  const out = {
    ...pk,
    key,
    belt: { ...oval(length), length, pad, harness, thick: P.thick, slim, size: S },
    weight: S.weight + (slim?.weight ?? P.weight ?? 0) + HARNESSES[harness].weight,
    dims: { w: 0, h: pk.width, d: 0 },
    faces: { belt: { columns: S.channels, rows: 1, topY: BELT_Y + pk.width / 2, blocked: [], belt: true } },
  };
  out.dims.w = 2 * out.belt.a;
  out.dims.d = 2 * out.belt.b;
  if (belts.size > 60) belts.clear();
  belts.set(key, out);
  return out;
}

// ---------------------------------------------------------------- plate carriers
// Its flat panels work like a pack's faces, and the cummerbund like a pack's hip belt: `hip_left` is
// the -x side, and distances run around from the middle of the front.
export const SHOULDER_Y = 41;
const carriers = new Map();
export const PLACARD_OFF = 1.15;
// The top of the groin flap is tucked into the front bag, so its face lies back from the bag's.
export const FLAP_OFF = -0.45;
// How far it hangs below the bag.
export const FLAP_DROP = 31.5;
function fitCarrier(pk, lo) {
  const placard = lo.placard in PLACARDS ? lo.placard : 'none';
  const addons = Object.keys(CARRIER_ADDONS).filter((k) => lo[k]);
  const flap = addons.includes('flap');
  const key = `${pk.name}|${lo.waist}|${placard}|${addons}`;
  if (carriers.has(key)) return carriers.get(key);
  const { a, b } = oval(lo.waist);
  const { w, h, d, bend, lift } = pk.bag;
  const off = b + d;
  const up = V(0, 1, 0);
  const dip = (x) => (x * x) / (2 * bend);
  // Over the front bag to its edge, around the body, and in at the side of the back bag.
  const side = [0.95, 0.62, 0.25, -0.15, -0.5, -0.78].map((t) => V((a + 0.7) * Math.cos(t), 0, (b + 0.7) * Math.sin(t))).filter((p) => p.x > w / 2 + 1.2 && p.z < off - 5 && p.z > -off + 4);
  const line = bothWays(Object.assign(new THREE.CatmullRomCurve3([
    ...[0, 4, 8, w / 2 - 1.3].map((x) => V(x, 0, off + 0.45 - dip(x))), V(w / 2 + 0.45, 0, off - dip(w / 2) - 1.4), ...side, V(w / 2 + 0.4, 0, -(off - dip(w / 2) - 1.2)),
  ], false, 'centripetal'), { arcLengthDivisions: 400 }));
  const c = pk.cummerbund;
  const columns = Math.min(c.most, Math.floor((line.length - c.s0 - 0.3) / PALS.colPitch));
  const hip = (sx) => ({ columns, rows: 3, topY: c.topY - 6.5, blocked: [], hip: sx, short: c.third, hipBelt: { s0: c.s0, y: [6.5, 6.5], from: 0, webbing: PALS.webbing, standoff: 0.62 } });
  const out = {
    ...pk,
    key,
    waist: lo.waist,
    waistRange: pk.waist,
    placard,
    addons,
    body: { a, b, off, dip },
    line,
    weight: pk.weight + PLACARDS[placard].weight + addons.reduce((sum, k) => sum + CARRIER_ADDONS[k].weight, 0),
    dims: { w: 2 * (a + 1.5), h: h + lift, d: 2 * off },
    frames: {
      front: makeFrame(V(1, 0, 0), up, V(0, 0, 1), off, w, 21, h),
      placard: makeFrame(V(1, 0, 0), up, V(0, 0, 1), off + PLACARD_OFF, w, 0, 20.6),
      back: makeFrame(V(-1, 0, 0), up, V(0, 0, -1), off, w, lift, h + lift),
      // Turned on its side: u goes down, and "up" is toward the wearer's left.
      flap: { ...makeFrame(V(0, -1, 0), V(1, 0, 0), V(0, 0, 1), off + FLAP_OFF, FLAP_DROP, -12.5, 12.5), mid: FLAP_DROP / 2 },
    },
    faces: {
      // Three double magazine pouches cover the chest webbing.
      ...(placard === 'mags' ? {} : { front: { columns: pk.chest.columns, rows: 2, topY: pk.chest.tops[0], tops: pk.chest.tops, blocked: [], sparse: true } }),
      ...(placard === 'pals' ? { placard: { ...pk.placardGrid, blocked: [] } } : {}),
      hip_right: hip(1),
      hip_left: hip(-1),
      back: { ...pk.backPanel, blocked: [] },
      ...(flap ? { flap: { ...pk.flapGrid, blocked: [], turned: true } } : {}),
    },
  };
  if (carriers.size > 60) carriers.clear();
  carriers.set(key, out);
  return out;
}

// ---------------------------------------------------------------- duffel bags
// The lid and the front of the zipped pouch are open or closed as the loadout has them. What is stuck
// inside stays there either way. `when` names the setting a face depends on and what that has to be for the
// face to show, and `shut` is set while it doesn't. `inside` faces add nothing to the size of the bag.
const LID_ANGLE = (108 * Math.PI) / 180;
// Height of the inside of the pouch's front as it lies open on the floor.
const DOOR_Y = 0.9;
// How far a packed bag bulges past its listed size.
export const BULGE = 0.55;
const HANDLE_RISE = 14;
const duffels = new Map();
function fitDuffel(pk, lo) {
  const open = { lid: lo.lid === true, door: lo.door === true };
  const key = `${pk.name}|${open.lid}|${open.door}`;
  if (duffels.has(key)) return duffels.get(key);
  const { dims: { w, h, d }, main, pouch, cover, loops } = pk;
  const up = V(0, 1, 0);
  const onEnd = pouch.face === 'right';
  // Middle of the main compartment, and the middle of the hinge at its top edge.
  const mid = V(onEnd ? -pouch.d / 2 : 0, 0, onEnd ? 0 : -pouch.d / 2);
  const hinge = V(mid.x - main.w / 2 + cover.from, h - 0.5, mid.z);
  // Open, the lid stands up leaning back, its lining toward the bag's other end.
  const along = V(Math.cos(LID_ANGLE), Math.sin(LID_ANGLE), 0);
  const inward = V(along.y, -along.x, 0);
  const lid = makeFrame(V(0, 0, -1), along, inward, hinge.dot(inward), cover.w, hinge.dot(along), hinge.dot(along) + cover.l);
  lid.mid = -mid.z;
  // The pouch's front folds down flat, its lining up. "Up" on it is toward the bag.
  const back = onEnd ? V(-1, 0, 0) : V(0, 0, -1);
  const edge = onEnd ? -w / 2 : -d / 2;
  const door = makeFrame(back.clone().cross(up), back, up, DOOR_Y, pouch.w, edge - pouch.h, edge);
  door.mid = onEnd ? 0 : pouch.u;
  // Around a field outside there is room for the middle size of trinket pouch, either way up.
  const field = ([u, y]) => { const b = Math.min(h - 20, Math.max(0, y - 10)); return loopFace([u - 10.5, b, u + 10.5, b + 20], [[u - 7.5, y - 5, u + 7.5, y + 5]], {}); };
  const show = (part, on) => ({ when: [part, on], shut: open[part] !== on });
  const out = {
    ...pk,
    key,
    open,
    mid,
    hinge,
    patchAt: loops.front,
    frames: {
      lid_in: lid,
      door,
      front: makeFrame(V(1, 0, 0), up, V(0, 0, 1), d / 2 + BULGE, w, 0, h),
      right: makeFrame(V(0, 0, -1), up, V(1, 0, 0), w / 2 + BULGE, d, 0, h),
    },
    faces: {
      // Far enough from the lid's tip that nothing pokes out past its rounded corners.
      lid_in: loopFace([lid.mid - cover.w / 2 + 1, lid.yMin + 0.5, lid.mid + cover.w / 2 - 1, lid.yMax - 4], cover.strips.map(([l, from, r, to]) => [lid.mid + l, lid.yMin + from, lid.mid + r, lid.yMin + to]), { ...show('lid', true), inside: true }),
      door: loopFace([door.mid - pouch.w / 2 + 1, edge - pouch.h + 1, door.mid + pouch.w / 2 - 1, edge - 0.8], pk.door.map(([l, from, r, to]) => [door.mid + l, edge - to, door.mid + r, edge - from]), { ...show('door', true), inside: true }),
      front: field(loops.front),
      right: field(loops.right),
    },
  };
  Object.assign(out.faces[pouch.face], show('door', false));
  duffels.set(key, out);
  return out;
}

// ---------------------------------------------------------------- packs that unzip
// Open, the front lies on the floor before the pack, and what is on its outside is out of sight under it. `when` and `shut` are
// as on a duffel.
const clams = new Map();
function fitClam(pk, lo) {
  const open = { main: lo.main === true };
  // What is underneath holds the pack up off the floor.
  const lift = open.main ? Math.max(0, ...(lo.pouches ?? []).filter((p) => p.face === 'bottom').map((p) => POUCHES[p.type].dims.d + POUCH_STANDOFF)) : 0;
  const key = `${pk.name}|${open.main}|${lift}`;
  if (clams.has(key)) return clams.get(key);
  const { dims: { w, d }, clam: { foot, wall }, faces: { front, ...rest } } = pk;
  const out = {
    ...pk,
    key,
    open,
    faces: { front: { ...front, when: ['main', false], shut: open.main }, ...rest },
  };
  // Its back wall inside. Things as wide as the compartment go right to its sides.
  if (wall) out.faces.main = {
    ...loopFace([-w / 2 - 0.02, foot + 0.4, w / 2 + 0.02, foot + 36.44], [[-wall[0] / 2, foot + 1, wall[0] / 2, foot + 1 + wall[1]]], { when: ['main', true], shut: !open.main, inside: true }),
    frame: makeFrame(V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), -d / 2 + 1.3, w, foot + 0.4, foot + 36.44),
  };
  if (open.main) out.front = unfold(pk, -lift);
  clams.set(key, out);
  return out;
}
// How the front lies when it is open: its outside, from the hinge on. Out over whatever is below that, then down until its
// far end is on the floor. at(s) is a point `s` cm along it, as { y, z, a }, where `a` is how steeply it goes down there.
function unfold({ dims: { h, d }, clam: { foot, zip } }, floor) {
  const long = h - foot - 1.2;
  const step = 0.5;
  const shelf = d / 2 - zip;
  const walk = (steep) => {
    const line = [{ y: foot + 0.15, z: zip, a: 0 }];
    for (let s = step; s < long + 4; s += step) {
      const k = Math.min(1, Math.max(0, (s - shelf + 1.5) / 8));
      const a = steep * k * k * (3 - 2 * k);
      const { y, z } = line.at(-1);
      line.push({ y: y - step * Math.sin(a), z: z + step * Math.cos(a), a });
    }
    return line;
  };
  const at = (line) => (s) => {
    const k = Math.min(line.length - 2, Math.max(0, Math.floor(s / step)));
    const [p, q, t] = [line[k], line[k + 1], s / step - k];
    return { y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t, a: p.a + (q.a - p.a) * t };
  };
  let [low, high] = [0, 1.4];
  for (let k = 0; k < 24; k++) { const m = (low + high) / 2; if (at(walk(m))(long).y > floor + 0.1) low = m; else high = m; }
  return { long, at: at(walk(low)) };
}

// ---------------------------------------------------------------- hip and chest packs
// Worn in front. A hip pack's wings and belt go around the waist from the middle of the front, like a
// cummerbund. `back` is where the back of the pack is.
const CHEST = 96;
// Highest point of a chest pack's harness, over the shoulders.
export const CHEST_TOP = 30;
const smalls = new Map();
// Its size when it is packed. It stands a little taller than it measures flat. The listed depth is that of its sides, from
// the seam around its back to the one around its front, and the front bellies out beyond that. `back` and `front` are
// those seams and `deep` its fullest point, all from the plane it rests on.
export function filled({ dims: { w, h, d }, sewn }) {
  // An Askare is a plain box of its listed size.
  if (sewn) return { wide: w, tall: h, back: 0, front: d, deep: d };
  const back = 0.3;
  return { wide: w + 0.6, tall: 1.08 * h, back, front: back + d, deep: back + d + 0.07 * w };
}
function fitSmall(pk, lo) {
  const hip = pk.kind === 'hip';
  const key = `${pk.name}|${hip ? lo.waist : ''}`;
  if (smalls.has(key)) return smalls.get(key);
  const { w, h, d } = pk.dims;
  const { a, b } = oval(hip ? lo.waist : CHEST);
  const full = filled(pk);
  // A chest pack has thick padding behind it.
  const back = b + (hip ? 0.9 : 1.7);
  const mid = back + (full.back + full.front) / 2;
  const up = V(0, 1, 0);
  // Flat behind the pack, straight from its corner to where it touches the body, then on around that.
  const on = (t) => V((a + 0.5) * Math.sin(t), 0, (b + 0.5) * Math.cos(t));
  const turn = V(w / 2 - 0.5, 0, back);
  const outward = (t) => { const p = on(t).sub(turn); return Math.atan2(p.x, -p.z); };
  let touch = 0;
  for (let t = 0; t < Math.PI; t += 0.01) if (outward(t) > outward(touch)) touch = t;
  const toward = (d) => turn.clone().addScaledVector(on(touch).sub(turn).normalize(), d);
  const straight = turn.distanceTo(on(touch));
  // The last point is close to the one before it, so that both halves meet square.
  const around = [...Array.from({ length: 12 }, (_, k) => on(touch + ((k + 1) / 12) * (Math.PI - 0.03 - touch))), on(Math.PI)];
  const line = bothWays(Object.assign(new THREE.CatmullRomCurve3([
    ...[0, w / 4, w / 2 - 1.5].map((x) => V(x, 0, back)), turn.clone().lerp(toward(0.6), 0.5), ...[1.2, straight * 0.4, straight * 0.7].map(toward), on(touch), ...around,
  ], false, 'centripetal'), { arcLengthDivisions: 400 }));
  const wing = (sx) => ({ columns: 1, rows: 2, topY: 1.5 * PALS.webbing, blocked: [], hip: sx, hipBelt: { s0: w / 2 + 0.3, y: [pk.bandY - PALS.webbing, pk.bandY - PALS.webbing], from: 0, webbing: PALS.webbing, standoff: 0.62 } });
  const pair = (u) => ({ columns: 1, rows: 2, topY: pk.bandY + PALS.webbing / 2, u0: u - PALS.colPitch / 2, blocked: [], narrow: true });
  const front = makeFrame(V(1, 0, 0), up, V(0, 0, 1), back + full.deep, w, 0, full.tall);
  // Each channel of a chest pack has its half of the front.
  const half = (u) => ({ ...front, mid: u, width: 2 * pk.channelU });
  // Two rows of two on an Askare, listed by their middles. On the front a pouch only reaches one of them.
  const patch = (rows, u, single = false) => ({ single, columns: 2, rows: 2, topY: rows[0] + PALS.webbing / 2, tops: rows.map((y) => y + PALS.webbing / 2), u0: u - PALS.colPitch, blocked: [], sparse: true, narrow: true });
  const { sewn } = pk;
  const deep = back + d / 2;
  const out = {
    ...pk,
    key,
    back,
    patchAt: [0, pk.loopField.y],
    body: { a, b },
    line,
    ...(hip ? { waist: lo.waist, waistRange: pk.waist } : {}),
    frames: {
      front,
      ...(hip ? {} : { pals_left: half(-pk.channelU), pals_right: half(pk.channelU) }),
      ...(sewn && {
        pals_left: { ...half(-pk.channelU), width: 10.4 }, pals_right: { ...half(pk.channelU), width: 10.4 },
        left: { ...makeFrame(V(0, 0, 1), up, V(-1, 0, 0), w / 2, d, 0, h), mid: deep }, right: { ...makeFrame(V(0, 0, -1), up, V(1, 0, 0), w / 2, d, 0, h), mid: -deep },
      }),
      // Its webbing runs front to back, so pouches lie on their side: a row is one of its bands, from the
      // wearer's right, and a column is a step toward the front.
      bottom: { ...makeFrame(V(0, 0, 1), V(-1, 0, 0), V(0, -1, 0), 0, d, -w / 2, w / 2), mid },
    },
    faces: sewn ? {
      pals_right: patch(sewn.front, pk.channelU, true), pals_left: patch(sewn.front, -pk.channelU, true), right: patch(sewn.sides, -deep), left: patch(sewn.sides, deep),
    } : {
      ...(hip ? { hip_right: wing(1), hip_left: wing(-1) } : { pals_right: pair(pk.channelU), pals_left: pair(-pk.channelU) }),
      bottom: { columns: 1, rows: pk.bands, topY: ((pk.bands - 1) * PALS.rowPitch + PALS.webbing) / 2, u0: mid - PALS.colPitch / 2, blocked: [], turned: true, narrow: true },
    },
  };
  if (smalls.size > 60) smalls.clear();
  smalls.set(key, out);
  return out;
}

// Middles of the three wide pads, by distance around the waist.
export function padSpots(pk) {
  const side = Math.max(BELT_PADS.three.length + 1, pk.belt.length * 0.28);
  return [-side, 0, side];
}

// Frame touching the belt at distance u, `h` off its surface.
export function beltFrame(pk, u, h = 0) {
  const { a, b, angle } = pk.belt;
  const t = angle(u);
  const n = V(-Math.sin(t) / a, 0, -Math.cos(t) / b).normalize();
  const up = V(0, 1, 0);
  const along = up.clone().cross(n).normalize();
  const p = V(-a * Math.sin(t), 0, -b * Math.cos(t)).addScaledVector(n, h);
  return { u: along, v: up, n, p, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, up, n)) };
}

// Where a mounted pouch goes: its top-center-back point and its rotation. It is centered on its footprint, and its
// first webbing row lines up with the host's. `gap` is how far its back
// stands off the host's surface, `floor` how far up the host's webbing starts.
export function pouchPose(pk, p) {
  const r = pouchRect(pk, p);
  if (isBelt(pk)) {
    const gap = beltGap(pk);
    const f = beltFrame(pk, r.cu, gap);
    return { position: f.p.setY(r.top), q: f.q, n: f.n, gap, floor: 0.12 };
  }
  if (pk.faces[p.face].hip) {
    const gap = pk.faces[p.face].hipBelt.standoff;
    const f = hipFrame(pk, p.face, r.cu, gap);
    return { position: f.p.setY(r.top), q: f.q, n: f.n, gap, floor: gap - POUCH_STANDOFF };
  }
  const fr = faceFrame(pk, p.face);
  if (pk.faces[p.face].loop) return {
    // Turned on its side, its top points left.
    position: p.turn ? facePoint(fr, r.u0, (r.y0 + r.y1) / 2, LOOP_STANDOFF) : facePoint(fr, r.cu, r.top, LOOP_STANDOFF),
    q: p.turn ? fr.q.clone().multiply(QUARTER) : fr.q, n: fr.n, gap: LOOP_STANDOFF, floor: 0,
  };
  // Outside a pocket, with that flat behind it.
  const gap = outsidePocket(pk, p) ? 1.4 : POUCH_STANDOFF;
  return { position: facePoint(fr, r.cu, r.top, gap), q: fr.q, n: fr.n, gap, floor: 0 };
}

// Which part of the waist a distance around it falls on, from the wearer's point of view.
export function waistPlace(pk, u) {
  const f = Math.abs(u) / (pk.belt.length / 2);
  if (f < 0.16) return 'Back';
  const side = u < 0 ? 'left' : 'right';
  return f < 0.38 ? `Back ${side}` : f < 0.66 ? `${side === 'left' ? 'Left' : 'Right'} hip` : `Front ${side}`;
}

export function pouchRect(pk, p) {
  const def = POUCHES[p.type];
  if (clipsOn(def)) {
    const { w, h, d } = def.dims;
    const ys = strapHeights(pk);
    // Held at its sides by a single pair, it hangs from its upper hooks.
    const mid = (ys[0] + ys.at(-1)) / 2 - (def.sideZ && ys.length < 2 ? def.strapRow[1] : 0);
    const top = Math.max(h, mid + h / 2);
    return { face: 'front', u0: -w / 2, u1: w / 2, y0: top - h, y1: top, cu: 0, top, d };
  }
  const g = pk.faces[p.face];
  if (g.loop) {
    const [w, h] = lies(def, p.turn);
    let [u0, top] = [g.area[0] + p.col, g.area[3] - p.row];
    // Places are whole centimeters and strips aren't. What is as wide as a strip lies right on it.
    for (const [l, b, r, t] of g.fields) {
      if (Math.abs(t - b - h) < 0.1 && Math.abs(top - t) < 0.55) top = t;
      if (Math.abs(r - l - w) < 0.1 && Math.abs(u0 - l) < 0.55) u0 = l;
    }
    return { face: p.face, u0, u1: u0 + w, y0: top - h, y1: top, cu: u0 + w / 2, top, d: def.dims.d };
  }
  if (g.pocket) {
    const { w, h, d } = def.dims;
    const top = p.col ? Math.max(h, g.middle + h / 2) : g.floor + h;
    return { face: p.face, u0: -w / 2, u1: w / 2, y0: top - h, y1: top, cu: 0, top, d };
  }
  // A footprint wider than the grid (flagged by the fit checks) centers on the grid instead.
  const cu = gridU0(g) + (p.col + Math.min(def.footprint[0], g.columns) / 2) * PALS.colPitch;
  const top = rowTop(g, p.row) + def.palsTop + (g.hip ? hipY(g.hipBelt, hipS(g, cu)) : 0);
  return { face: p.face, u0: cu - def.dims.w / 2, u1: cu + def.dims.w / 2, y0: top - def.dims.h, y1: top, cu, top, d: def.dims.d };
}

// A pouch taller than the grid may start above it (negative row): Savotta's advice for short
// packs is to mount such a pouch a step higher and let its bottom hang.
export function clampAnchor(g, def, col, row, turn = false) {
  if (g.loop) {
    const away = (q) => (q.col - col) ** 2 + (q.row - row) ** 2;
    const near = holds(g, def, turn).reduce((a, q) => (away(q) < away(a) ? q : a), { col: Infinity, row: 0 });
    return near.col === Infinity ? { col: 0, row: 0 } : { col: near.col, row: near.row };
  }
  if (g.belt) return { col: Math.min(Math.max(0, g.columns - def.footprint[0]), Math.max(0, col)), row: 0 };
  if (clipsOn(def)) return { col: 0, row: 0 };
  if (g.pocket) { const spots = pocketSpots(g, def); return { col: spots.includes(Math.min(1, Math.max(0, col))) ? Math.min(1, Math.max(0, col)) : spots[0] ?? 0, row: 0 }; }
  const [fw, fh] = def.footprint;
  const spare = g.rows - fh;
  // Where any one row holds a pouch, it can hang from the last.
  const last = g.sparse ? g.rows - 1 : Math.max(0, spare);
  return {
    col: Math.min(Math.max(0, g.columns - fw), Math.max(0, col)),
    row: Math.min(last, Math.max(g.hip || g.single ? 0 : Math.min(0, spare), row)),
  };
}

// Host rows a pouch actually weaves into, as [first, end). On a `single` grid they are too far apart for it to reach a
// second one.
export function usedRows(g, def, row) {
  if (g.belt) return [0, 1];
  if (g.single) return [row, row + 1];
  return [Math.max(0, row), Math.min(row + def.footprint[1], g.rows)];
}

// Whether there is webbing at a spot. `gap` rows are missing, and with `short` the bottom row only
// goes that many columns back from the front.
export function hasCell(g, c, r) {
  if (g.gap?.includes(r)) return false;
  return !g.short || r < g.rows - 1 || (g.hip > 0 ? c < g.short : c >= g.columns - g.short);
}

// How many host rows a pouch actually holds on to, all the way across.
export function heldRows(g, def, row, col = 0) {
  const [r0, r1] = usedRows(g, def, row);
  let held = 0;
  for (let r = r0; r < r1; r++) if (hasCell(g, col, r) && hasCell(g, Math.min(g.columns, col + def.footprint[0]) - 1, r)) held++;
  return held;
}

// What a spot is called. A corner's lower rows are webbing of the faces beside it, and go by their names.
export function cellKey(g, face, c, r) {
  if (!g.shares || r === 0) return `${face}:${c},${r}`;
  const [other, column] = g.shares[c];
  return `${other}:${column},${r - 1}`;
}

export function cells(pk, p) {
  const g = pk.faces[p.face];
  const def = POUCHES[p.type];
  if (clipsOn(def) || sticks(def)) return [];
  if (g.pocket) return [`${p.face}:0,0`];
  const [r0, r1] = usedRows(g, def, p.row);
  const out = [];
  for (let c = p.col; c < Math.min(p.col + def.footprint[0], g.columns); c++)
    for (let r = r0; r < r1; r++) if (hasCell(g, c, r)) out.push(cellKey(g, p.face, c, r));
  return out;
}

// Anchors on one face where a pouch weaves into enough rows without sharing cells.
function openAnchors(pk, type, face, others) {
  const g = pk.faces[face];
  const def = POUCHES[type];
  if (!takes(g, def)) return [];
  // The straps are made for side pouches. Other things go anywhere else first.
  if (g.pocket) return others.some((o) => o.face === face) ? [] : [{ face, ...clampAnchor(g, def, 0, 0), cost: def.style === 'side' ? 0 : 90 }];
  const [fw, fh] = def.footprint;
  // Panels with only a couple of rows take anything one row can hold; the fit checks say how well.
  const need = g.sparse ? 1 : g.short ? Math.min(fh, 2) : Math.min(def.minRows ?? fh, g.hip ? g.rows : Infinity);
  const taken = new Set(others.flatMap((o) => cells(pk, o)));
  // Webbing behind a clipped-on pack is still there, but out of reach.
  const covers = face === 'front' ? others.filter((o) => clipsOn(POUCHES[o.type])).map((o) => pouchRect(pk, o)) : [];
  const out = [];
  for (let row = g.hip ? 0 : Math.min(0, g.rows - fh); row <= Math.max(0, g.rows - need); row++) {
    if (g.gap?.includes(row)) continue;
    for (let col = 0; col <= g.columns - fw; col++) {
      const held = heldRows(g, def, row, col);
      if (held < need) continue;
      const own = cells(pk, { type, face, col, row });
      if (own.some((k) => taken.has(k))) continue;
      const r = pouchRect(pk, { type, face, col, row });
      // A small pack has no webbing to spare for things that push into each other.
      if (g.narrow && others.some((o) => o.face === face && overlaps(r, pouchRect(pk, o), SNUG))) continue;
      if (covers.some((q) => q.u0 < r.u1 - SNUG && q.u1 > r.u0 + SNUG && q.y0 < r.y1 && q.y1 > r.y0)) continue;
      if (g.hip) {
        // Middle of the hip, clear of whatever hangs on the pack beside it.
        const spot = { type, face, col, row };
        const hits = others.some((o) => { if (o.face !== face) return clash(pk, spot, o) > 0.5; const q = pouchRect(pk, o); return !!g.short && Math.min(r.u1, q.u1) - Math.max(r.u0, q.u0) > SNUG; }) || packClash(pk, spot) > 1.5;
        out.push({ face, col, row, cost: (hits ? 60 : 0) + (g.short ? 2 * (fh - held) : 0) + Math.abs(col - (g.columns - fw) / 2) });
        continue;
      }
      const blocked = g.blocked.some((c) => c >= col && c < col + fw);
      // Around a corner things push into each other from one face to the next.
      const hits = others.some((o) => o.face !== face && (g.corner || pk.faces[o.face].corner) && clash(pk, { type, face, col, row }, o) > SNUG);
      // Side pouches sit toward the front edge of a side panel, clear of your arms.
      const fromFront = face === 'left' ? g.columns - fw - col : col;
      out.push({ face, col, row, cost: (hits ? 60 : 0) + (blocked ? 40 : 0) + Math.abs(row) * 4 + (g.sparse ? 4 * (Math.min(2, fh) - Math.min(2, held)) : fh - held) * 4 + fromFront });
    }
  }
  return out;
}

// The best free place on loop for something added with a tap, or null. Lids fill up like a page, each thing next to
// the last. Organizers lie along a strip, and pouches stand upright unless their long side reaches across the lid. On a
// field of its own something lies whichever way holds best, in the middle or as one of the pair that has room there.
function openPlace(pk, type, face, others) {
  const g = pk.faces[face];
  const def = POUCHES[type];
  if (!takes(g, def)) return null;
  const [l, b, r, t] = g.fields[0];
  const alone = g.fields.length === 1;
  const grip = (turn) => Math.max(0, ...holds(g, def, turn).map((q) => q.hold));
  const side = alone ? grip(true) > grip(false) + 0.01 : def.loops ? t - b > r - l : lies(def, true)[0] > 0.85 * g.columns && canLie(g, def, true);
  // Off the nearest of the places it could have beside others of its size, the first of them first.
  const off = (at, length, size) => { const n = Math.max(1, Math.floor((length + 1) / size)); return Math.min(...Array.from({ length: n }, (_, k) => Math.abs(at - ((k + 0.5) * length) / n) + k / 100)); };
  // Only stands the other way when that is all there is room for.
  for (const turn of [side, !side]) {
    const [w, h] = lies(def, turn);
    const cost = alone ? (q) => off(g.area[0] + q.col + w / 2 - l, r - l, w) + off(t - g.area[3] + q.row + h / 2, t - b, h)
      : (q) => q.row + q.col / 40 + 20 * (def.loops ? 1 - q.hold : 0);
    const spot = least(freePlaces(pk, { type, face }, turn, others), cost);
    if (spot) return { face, col: spot.col, row: spot.row, ...(turn ? { turn } : {}) };
  }
  return null;
}

const FACE_ORDER = { loop: ['main', 'lid_in', 'door', 'front', 'right'], small: ['hip_right', 'hip_left', 'pals_right', 'pals_left', 'right', 'left', 'bottom'], side: ['left', 'right', 'front'], other: ['front', 'left', 'right', 'corner_left', 'corner_right', 'hip_left', 'hip_right', 'lid', 'bottom'], carrier: ['placard', 'hip_left', 'hip_right', 'back', 'front', 'flap'] };

// Best open spot for a new pouch over all faces (or just one), or null when nothing is free.
export function bestSpot(pk, type, others, onlyFace = null) {
  if (sticks(POUCHES[type])) {
    // Inside a duffel first: what is open already, then what opens for it.
    const wait = (f) => { const g = pk.faces[f]; return (g.inside ? 0 : 2) + (g.shut ? 1 : 0); };
    for (const f of onlyFace ? [onlyFace] : FACE_ORDER.loop.filter((k) => k in pk.faces).sort((a, b) => wait(a) - wait(b))) {
      const spot = openPlace(pk, type, f, others);
      if (spot) return spot;
    }
    return null;
  }
  if (isBelt(pk)) {
    // Big hip packs ride on the lower back. Otherwise hips first, whichever side has more room, then around toward the back.
    const g = pk.faces.belt;
    const [fw] = POUCHES[type].footprint;
    const home = POUCHES[type].style === 'hip' ? 0 : pk.belt.length * 0.24;
    const taken = new Set(others.flatMap((o) => cells(pk, o)));
    let best = null;
    for (let col = 0; col <= g.columns - fw; col++) {
      const p = { type, face: 'belt', col, row: 0 };
      if (cells(pk, p).some((k) => taken.has(k))) continue;
      const r = pouchRect(pk, p);
      const squeeze = Math.max(0, ...others.map((o) => { const q = pouchRect(pk, o); return Math.min(r.u1, q.u1) - Math.max(r.u0, q.u0); }));
      const cost = Math.abs(Math.abs(r.cu) - home) + (squeeze > SNUG ? 30 : 0);
      if (!best || cost < best.cost - 0.01) best = { cost, spot: { face: 'belt', col, row: 0 } };
    }
    return best && best.spot;
  }
  if (clipsOn(POUCHES[type])) {
    const spot = { face: 'front', col: 0, row: 0 };
    const r = pouchRect(pk, { type, ...spot });
    const clash = others.some((o) => {
      const q = pouchRect(pk, o);
      return q.face === 'front' && q.u0 < r.u1 - SNUG && q.u1 > r.u0 + SNUG && q.y0 < r.y1 - SNUG && q.y1 > r.y0 + SNUG;
    });
    return clash ? null : spot;
  }
  const order = isCarrier(pk) ? FACE_ORDER.carrier : isSmall(pk) ? FACE_ORDER.small : POUCHES[type].style === 'side' ? FACE_ORDER.side : FACE_ORDER.other;
  const spots = (onlyFace ? [onlyFace] : order.filter((f) => f in pk.faces))
    .flatMap((f, i) => openAnchors(pk, type, f, others).map((s) => ({ ...s, cost: s.cost + i * 20 })));
  if (spots.length === 0) return null;
  const { face, col, row } = spots.reduce((a, b) => (b.cost < a.cost ? b : a));
  return { face, col, row };
}

// The same spot reflected left to right. Side pouches swap sides. On loop there may be none.
export function mirrorSpot(pk, p, all) {
  const def = POUCHES[p.type];
  if (sticks(def)) {
    const col = pk.faces[p.face].columns - lies(def, p.turn)[0] - p.col;
    const spot = least(freePlaces(pk, p, p.turn, all).filter((q) => q.row === p.row && Math.abs(q.col - col) < 2), (q) => Math.abs(q.col - col));
    return spot && { face: p.face, col: spot.col, row: spot.row, ...(p.turn ? { turn: true } : {}) };
  }
  const face = { left: 'right', right: 'left', hip_left: 'hip_right', hip_right: 'hip_left', pals_left: 'pals_right', pals_right: 'pals_left', corner_left: 'corner_right', corner_right: 'corner_left' }[p.face] ?? p.face;
  const g = pk.faces[face];
  if (g.pocket) return { face, ...clampAnchor(g, def, p.col, 0) };
  if (g.turned) return { face, ...clampAnchor(g, def, p.col, g.rows - def.footprint[1] - p.row) };
  return { face, ...clampAnchor(g, def, g.columns - def.footprint[0] - p.col, p.row) };
}

// Space a pouch body takes up in pack coordinates.
export function pouchBox(pk, p) {
  const r = pouchRect(pk, p);
  if (isBelt(pk) || pk.faces[p.face].hip) {
    const { position, q } = pouchPose(pk, p);
    const { w, h, d } = POUCHES[p.type].dims;
    const b = new THREE.Box3();
    for (const x of [-w / 2, w / 2]) for (const y of [-h, 0]) for (const z of [0, d]) b.expandByPoint(V(x, y, z).applyQuaternion(q).add(position));
    return b;
  }
  const fr = faceFrame(pk, p.face);
  const { gap } = pouchPose(pk, p);
  const b = new THREE.Box3();
  for (const u of [r.u0, r.u1])
    for (const y of [r.y0, r.y1])
      for (const h of [gap, gap + r.d]) b.expandByPoint(facePoint(fr, u, y, h));
  return b;
}

// How far two upright boxes on the ground plan overlap, or a value below 0 when they are apart.
function overlap2D(a, b) {
  let least = Infinity;
  for (const { ax } of [a, b]) for (const d of ax) {
    const span = (o) => { const v = o.pts.map((p) => p.x * d.x + p.z * d.z); return [Math.min(...v), Math.max(...v)]; };
    const [a0, a1] = span(a);
    const [b0, b1] = span(b);
    least = Math.min(least, Math.min(a1, b1) - Math.max(a0, b0));
  }
  return least;
}
function plan(pk, p) {
  const { position, q } = pouchPose(pk, p);
  const { w, h, d } = POUCHES[p.type].dims;
  const at = (x, z) => V(x, 0, z).applyQuaternion(q).add(position);
  return { pts: [at(-w / 2, 0), at(w / 2, 0), at(w / 2, d), at(-w / 2, d)], ax: [V(1, 0, 0).applyQuaternion(q), V(0, 0, 1).applyQuaternion(q)], y0: position.y - h, y1: position.y };
}
// Overlap in cm between two upright pouches at any angle.
export function clash(pk, p, o) {
  if ([p.face, o.face].some((f) => f === 'lid' || f === 'bottom')) return -1;
  const [a, b] = [plan(pk, p), plan(pk, o)];
  return Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5 ? overlap2D(a, b) : -1;
}
// The same against the pack itself.
export function packClash(pk, p) {
  if (pk.frames) return -1;
  const { w, d } = pk.dims;
  const body = { pts: [V(-w / 2, 0, -d / 2), V(w / 2, 0, -d / 2), V(w / 2, 0, d / 2), V(-w / 2, 0, d / 2)], ax: [V(1, 0, 0), V(0, 0, 1)] };
  return overlap2D(plan(pk, p), body);
}

// Outside size of pack, lid and pouches. Harness and loose straps are left out, and so is the hip
// belt with its pouches unless `hips` is set.
export function loadoutBox(pk, lo, hips = false) {
  const { w, h, d } = pk.dims;
  if (isBelt(pk)) {
    const [below, above] = { none: [2.5, 2.5], slim: [4.3, 4.3], three: [7.5, 5.3] }[pk.belt.pad];
    const b = new THREE.Box3(V(-w / 2 - 1, BELT_Y - below, -d / 2 - 1), V(w / 2 + 1, pk.belt.harness === 'none' ? BELT_Y + above : HARNESS_TOP, d / 2 + 2));
    for (const p of lo.pouches) b.union(pouchBox(pk, p));
    return b;
  }
  if (isCarrier(pk)) {
    const b = new THREE.Box3(V(-w / 2, pk.faces.flap ? -FLAP_DROP : 0, -d / 2 - 0.5), V(w / 2, SHOULDER_Y + 1.5, d / 2 + 1.5));
    for (const p of lo.pouches) b.union(pouchBox(pk, p));
    return b;
  }
  // A duffel's size leaves out what is open or stuck inside, and a small pack's its harness, or its belt and what is
  // on its wings.
  if (isDuffel(pk)) {
    const b = new THREE.Box3(V(-w / 2, 0, -d / 2), V(w / 2, h, d / 2));
    for (const p of lo.pouches) if (hips ? !pk.faces[p.face].shut : !pk.faces[p.face].inside) b.union(pouchBox(pk, p));
    if (!hips) return b;
    if (pk.open.lid) for (const y of [pk.frames.lid_in.yMin, pk.frames.lid_in.yMax]) b.expandByPoint(facePoint(pk.frames.lid_in, pk.frames.lid_in.mid, y, 0));
    else b.expandByPoint(V(0, h + HANDLE_RISE, 0));
    if (pk.open.door) b.expandByPoint(facePoint(pk.frames.door, pk.frames.door.mid, pk.frames.door.yMin, 0));
    return b;
  }
  if (isSmall(pk)) {
    const b = new THREE.Box3(V(-w / 2, 0, pk.back), V(w / 2, h, pk.back + d));
    for (const p of lo.pouches) if (hips || !pk.faces[p.face].hip) b.union(pouchBox(pk, p));
    if (!hips) return b;
    const { a, b: deep } = pk.body;
    if (pk.kind === 'hip') return b.union(new THREE.Box3(V(-a - 1, pk.bandY - 1.3, -deep - 1), V(a + 1, pk.bandY + 1.3, deep + 1)));
    return b.union(new THREE.Box3(V(-a - 0.8, 0, -deep - 1.3), V(a + 0.8, CHEST_TOP, deep + 1)));
  }
  const top = pk.lid.type === 'flap' ? h + LID_TOP_RISE : pk.lid.top ?? h;
  const b = new THREE.Box3(V(-w / 2, 0, -d / 2), V(w / 2, top, d / 2 + 0.6));
  // Like a duffel's, its size leaves out what is open or inside.
  for (const p of lo.pouches) {
    const g = pk.faces[p.face];
    if (hips ? !g.shut : !g.hip && !g.inside) b.union(pouchBox(pk, p));
  }
  if (hips && pk.front) for (const x of [-w / 2, w / 2]) { const { y, z } = pk.front.at(pk.front.long); b.expandByPoint(V(x, y, z)); }
  return b;
}

// Whether something is stuck where a patch goes.
export function patchCovered(pk, lo) {
  if (!isDuffel(pk)) return false;
  const { w, h } = Object.values(PATCHES)[0];
  const [u, y] = pk.patchAt;
  return lo.pouches.some((p) => p.face === 'front' && overlaps(pouchRect(pk, p), { u0: u - w / 2, u1: u + w / 2, y0: y - h / 2, y1: y + h / 2 }, 0));
}
// Whether the loadout's patch can be seen. Its loop may also be folded away.
export const patchShows = (pk, lo) => !!lo.patch && !isBelt(pk) && !pk.faces.front?.shut && !patchCovered(pk, lo);

// Can this item go on this pack or belt at all?
export function suits(pk, def) {
  if (sticks(def)) return Object.values(pk.faces ?? {}).some((g) => takes(g, def));
  if (clipsOn(def) && !pk.straps.length) return false;
  if (isDuffel(pk)) return false;
  if (isCarrier(pk) || isSmall(pk)) return !clipsOn(def) && !def.only;
  return !def.only || def.only === (isBelt(pk) ? 'belt' : 'pack');
}
