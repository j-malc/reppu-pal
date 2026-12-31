// Builds the 3D models the way the app does and looks for broken ones. Numbers that are not finite are
// how a mistake in the geometry usually shows: the part vanishes, or the whole view does.
import { Vector3 } from 'three';
import { BELT_PADS, colorsOf, DEFAULT_LOADOUTS, HARNESSES, PACKS, PLACARDS, POUCHES } from '../src/gear.js';
import { canLie, clampAnchor, clipsOn, loadoutBox, pocketSpots, setUp, sticks, suits, takes } from '../src/layout.js';
import { buildMounted, buildPack, buildPouch, buildStraps } from '../src/models.js';

export const packIds = Object.keys(PACKS).filter((id) => !PACKS[id].kind);
export const beltIds = Object.keys(PACKS).filter((id) => PACKS[id].kind === 'belt');

export const carrierIds = Object.keys(PACKS).filter((id) => PACKS[id].kind === 'carrier');
export const duffelIds = Object.keys(PACKS).filter((id) => PACKS[id].kind === 'duffel');
export const smallIds = Object.keys(PACKS).filter((id) => ['hip', 'chest'].includes(PACKS[id].kind));

// Checks models as they are built. `problems` says each thing once.
function inspector() {
  const problems = new Set();
  let built = 0;
  function look(what, object, mayBeEmpty = false) {
    built++;
    let points = 0;
    object.traverse((o) => {
      if (!o.geometry) return;
      const { position, normal } = o.geometry.attributes;
      points += position.count;
      if (!position.array.every(Number.isFinite)) problems.add(`${what}: broken shape`);
      if (normal && !normal.array.every(Number.isFinite)) problems.add(`${what}: broken shading`);
    });
    if (points === 0 && !mayBeEmpty) problems.add(`${what}: nothing to see`);
  }
  return { look, problems, result: () => ({ built, problems: [...problems] }) };
}

function lookAtPack(look, what, pk, lo) {
  const { body, harness } = buildPack(pk, lo);
  look(what, body);
  look(`${what}, harness`, harness, true);
}

// Every pouch in every color.
export function loose() {
  const { look, result } = inspector();
  for (const type in POUCHES) for (const color of colorsOf(POUCHES[type])) look(`${type} in ${color}`, buildPouch(type, color));
  return result();
}

// One pack: in every color, open and closed if it unzips, then with each pouch on each face, next to a side pouch, with the lid
// straps routed either way.
export function pack(id) {
  const { look, problems, result } = inspector();
  const base = PACKS[id];
  const pk = setUp(base, { pouches: [] });
  for (const packColor of colorsOf(pk)) lookAtPack(look, `${id} in ${packColor}`, pk, { ...DEFAULT_LOADOUTS[id], packColor });
  if (base.opens) for (const packColor of colorsOf(base)) {
    const lo = { packColor, main: true, pouches: [] };
    const open = setUp(base, lo);
    lookAtPack(look, `${id} in ${packColor}, open`, open, lo);
    const [size, was] = [open, pk].map((k) => loadoutBox(k, lo).getSize(new Vector3()));
    if (!size.equals(was)) problems.add(`${id}: measures ${size.toArray()} open and ${was.toArray()} closed`);
    if (packColor === colorsOf(base)[0]) lookAtFaces(look, `${id}, open`, open, lo);
  }
  if (base.opens && base.faces.bottom) {
    // With something underneath, the front hangs down to the floor.
    const lo = { packColor: 'black', main: true, pouches: [{ id: 1, type: 'zipped_gp_3x3', color: 'black', face: 'bottom', ...clampAnchor(base.faces.bottom, POUCHES.zipped_gp_3x3, 1, 0) }] };
    const open = setUp(base, lo);
    lookAtPack(look, `${id} open, with a pouch underneath`, open, lo);
    const { y } = open.front.at(open.front.long);
    const floor = loadoutBox(open, lo).min.y;
    if (Math.abs(y - floor) > 0.5) problems.add(`${id}: its front ends at ${y.toFixed(1)} cm, and the floor is at ${floor.toFixed(1)}`);
  }
  for (const [type, def] of Object.entries(POUCHES)) {
    if (!suits(pk, def)) continue;
    for (const face of clipsOn(def) ? ['front'] : Object.keys(pk.faces)) {
      if (!takes(pk.faces[face], def) || pk.faces[face].shut) continue;
      // In a side pocket and outside it.
      for (const at of pk.faces[face].pocket ? pocketSpots(pk.faces[face], def) : [1]) for (const lidRouting of ['under', 'over']) {
        const pouches = [{ id: 1, type, color: 'black', face, ...clampAnchor(pk.faces[face], def, at, 0) }];
        if (pk.faces.right && face !== 'right' && takes(pk.faces.right, POUCHES.side_pouch_4l)) pouches.push({ id: 2, type: 'side_pouch_4l', color: 'black', face: 'right', ...clampAnchor(pk.faces.right, POUCHES.side_pouch_4l, 0, 0) });
        const lo = { packColor: 'black', patch: null, lidRouting, pouches };
        look(`${id} with ${type} on ${face}, straps ${lidRouting}`, buildStraps(pk, lo), true);
        look(`${type} on ${id} ${face}, straps ${lidRouting}`, buildMounted(pk, pouches[0], lo));
      }
    }
  }
  return result();
}

// One belt in every size, with every pad and harness, on small to large waists.
export function belt(id) {
  const { look, problems, result } = inspector();
  const base = PACKS[id];
  const types = Object.keys(POUCHES).filter((t) => suits(base, POUCHES[t]));
  for (const size in base.sizes) for (const pad in BELT_PADS) for (const harness in HARNESSES) for (const waist of [65, 84, 100, 130, 150]) {
    const what = `${id} ${size}, ${waist} cm, pad ${pad}, harness ${harness}`;
    const lo = { size, waist, pad, harness, packColor: 'black', padColor: 'm05', harnessColor: 'multicam', pouches: [] };
    const pk = setUp(base, lo);
    lookAtPack(look, what, pk, lo);
    // Distance around the belt and back again.
    for (const u of [-30, 0, 17.3]) if (Math.abs(pk.belt.distance(pk.belt.angle(u)) - u) > 0.05) problems.add(`${what}: lost its place around the waist`);
    const box = loadoutBox(pk, lo);
    if (![...box.min, ...box.max].every(Number.isFinite)) problems.add(`${what}: no overall size`);
  }
  // Each pouch on a tight curve and a wide one.
  for (const waist of [84, 130]) {
    const lo = { size: Object.keys(base.sizes)[0], waist, pad: 'three', harness: 'none', packColor: 'black', padColor: 'black', harnessColor: 'black', pouches: [] };
    const pk = setUp(base, lo);
    for (const type of types) {
      const p = { id: 1, type, color: 'black', face: 'belt', ...clampAnchor(pk.faces.belt, POUCHES[type], 4, 0) };
      look(`${type} on ${id}, ${waist} cm`, buildMounted(pk, p, { ...lo, pouches: [p] }));
    }
  }
  return result();
}

// Each thing that goes on a face, at one end of it and at the other, and on its side where it can be.
function lookAtFaces(look, what, pk, lo) {
  for (const [type, def] of Object.entries(POUCHES)) for (const [face, g] of Object.entries(pk.faces)) {
    if (g.shut || !suits(pk, def) || !takes(g, def)) continue;
    for (const turn of sticks(def) ? [false, true].filter((t) => canLie(g, def, t)) : [false]) for (const [col, row] of [[0, 0], [99, 99]]) {
      const p = { id: 1, type, color: colorsOf(def)[0], face, ...clampAnchor(g, def, col, row, turn), ...(turn ? { turn } : {}) };
      look(`${type} on ${face}${turn ? ', turned' : ''}, ${what}`, buildMounted(pk, p, { ...lo, pouches: [p] }));
    }
  }
}

// One duffel in its colors, with its lid and side pouch open and closed.
export function duffel(id) {
  const { look, problems, result } = inspector();
  const base = PACKS[id];
  for (const packColor of colorsOf(base)) for (const lid of [false, true]) for (const door of [false, true]) {
    const what = `${id} in ${packColor}${lid ? ', lid open' : ''}${door ? ', pouch open' : ''}`;
    const lo = { packColor, lid, door, pouches: [] };
    const pk = setUp(base, lo);
    lookAtPack(look, what, pk, lo);
    // It measures the same, open or closed.
    const { x, y, z } = loadoutBox(pk, lo).getSize(new Vector3());
    if (x !== base.dims.w || y !== base.dims.h || z !== base.dims.d) problems.add(`${what}: measures ${x} x ${y} x ${z}`);
    if (packColor === colorsOf(base)[0]) lookAtFaces(look, what, pk, lo);
  }
  return result();
}

// One hip or chest pack in its colors, on small to large waists.
export function small(id) {
  const { look, problems, result } = inspector();
  const base = PACKS[id];
  for (const packColor of colorsOf(base)) for (const waist of base.waist ? [base.waist.min, 80, 95, 120, base.waist.max] : [0]) {
    const what = `${id} in ${packColor}${waist ? `, ${waist} cm` : ''}`;
    const lo = { packColor, waist, pouches: [] };
    const pk = setUp(base, lo);
    lookAtPack(look, what, pk, lo);
    const box = loadoutBox(pk, lo, true);
    if (![...box.min, ...box.max].every(Number.isFinite)) problems.add(`${what}: no overall size`);
    if (packColor === colorsOf(base)[0]) lookAtFaces(look, what, pk, lo);
  }
  return result();
}

// One plate carrier in its colors, with every placard, on small to large waists, and each pouch in
// two places on every face.
export function carrier(id) {
  const { look, problems, result } = inspector();
  const base = PACKS[id];
  // How a pouch sits on a flat panel is the same at every waist, and what is in front makes no difference to the rest.
  const seen = new Set();
  for (const packColor of base.colors) for (const placard in PLACARDS) for (const addons of [false, true]) for (const waist of [base.waist.min, 95, 110, 125, base.waist.max]) {
    const what = `${id} in ${packColor}, ${waist} cm, placard ${placard}${addons ? ', with add-ons' : ''}`;
    const lo = { packColor, waist, placard, sides: addons, flap: addons, pads: addons, pouches: [] };
    const pk = setUp(base, lo);
    look(what, buildPack(pk, lo).body);
    const box = loadoutBox(pk, lo);
    if (![...box.min, ...box.max].every(Number.isFinite)) problems.add(`${what}: no overall size`);
    if (packColor !== base.colors[0]) continue;
    for (const [type, def] of Object.entries(POUCHES)) for (const [face, g] of Object.entries(pk.faces)) {
      if (!suits(pk, def) || !takes(g, def) || (addons && face !== 'flap')) continue;
      for (const col of [0, 9]) {
        const p = { id: 1, type, color: 'black', face, ...clampAnchor(g, def, col, 0) };
        const same = [type, face, p.col, p.row, g.hip && waist].join();
        if (seen.has(same)) continue;
        seen.add(same);
        look(`${type} on ${face}, ${what}`, buildMounted(pk, p, { ...lo, pouches: [p] }));
      }
    }
  }
  return result();
}
