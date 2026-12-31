// Fit checks: what the picture can't show about a loadout. Returns [{ level, text, ids }], where ids
// are the pouches a finding is about. Levels: 'err' cannot work, 'warn' works badly. Anything you can
// see on the model, like a pouch past an edge or a strap across it, is left out on purpose.
import { POUCHES } from './gear.js';
import { SNUG, clash, packClash, clipsOn, crowded, strapHeights, faceName, heldRows, isBelt, isCarrier, waistPlace, lidBottom, loadoutBox, outsidePocket, pouchBox, pouchRect, sticks } from './layout.js';

const cm = (n) => `${n.toFixed(1)} cm`;

const ou0 = (a, b) => Math.min(a.r.u1, b.r.u1) - Math.max(a.r.u0, b.r.u0);
const oy0 = (a, b) => Math.min(a.r.y1, b.r.y1) - Math.max(a.r.y0, b.r.y0);

export function analyze(pk, lo) {
  const out = [];
  const add = (level, text, ...its) => out.push({ level, text, ids: its.map((i) => i.p.id) });
  const items = lo.pouches.map((p) => ({ p, def: POUCHES[p.type], r: pouchRect(pk, p), g: pk.faces[p.face] }));
  // Name pouches plainly; add the columns only when two of the same kind share a face.
  const label = (it) => {
    const twin = items.some((o) => o !== it && o.p.type === it.p.type && o.p.face === it.p.face);
    if (clipsOn(it.def)) return it.def.name;
    if (it.g.loop) return `${it.def.name} (${faceName(pk, it.p.face).toLowerCase()})`;
    if (it.g.belt) return `${it.def.name} (${waistPlace(pk, it.r.cu).toLowerCase()})`;
    if (it.g.narrow) return `${it.def.name} (${faceName(pk, it.p.face).toLowerCase()})`;
    const cols = `, columns ${it.p.col + 1}\u2013${it.p.col + Math.min(it.def.footprint[0], it.g.columns)}`;
    return `${it.def.name} (${faceName(pk, it.p.face).toLowerCase()}${twin ? cols : ''})`;
  };

  for (const it of items) {
    // It only goes where it holds.
    if (sticks(it.def)) continue;
    if (clipsOn(it.def)) {
      if (pk.gHooks && it.p.type === 'hatka_12l') add('warn', `Savotta lists the ${it.def.name} for its bigger packs, not the ${pk.name}.`, it);
      if (!pk.gHooks && strapHeights(pk).length < 2) add('warn', `The ${it.def.name} hangs from two buckles here and can swing.`, it);
      continue;
    }
    const [fw, fh] = it.def.footprint;
    if (it.g.pocket && it.p.col && it.def.style !== 'side') add('warn', `${label(it)} has no loops for the side straps to go through, so it can slide down.`, it);
    if (it.g.belt || it.g.pocket) continue;
    if (it.g.short) {
      // One row short is how taller pouches hang on a cummerbund.
      const held = heldRows(it.g, it.def, it.p.row, it.p.col);
      if (held < Math.min(fh, 2) || held < fh - 1) add('warn', `${label(it)} needs ${fh} rows but reaches ${held}. The rest of its straps have nothing to hold.`, it);
      continue;
    }
    if (it.g.hip) {
      const deep = packClash(pk, it.p);
      if (deep > 2) add('warn', `${label(it)} presses ${cm(deep)} into the pack's side.`, it);
      continue;
    }
    if (fw > it.g.columns) add('err', `${label(it)} needs ${fw} columns. This panel has ${it.g.columns}.`, it);
    const used = heldRows(it.g, it.def, it.p.row);
    if (it.g.sparse) {
      // Savotta names pouches of up to two rows for the front of an Askare, where they hang from one.
      if (fh > (it.g.single ? 2 : 1) && used < 2) add('warn', `${label(it)} holds on one row only, so its bottom can swing.`, it);
      continue;
    }
    const min = it.def.minRows;
    if (used >= fh) continue;
    if (min !== undefined && used >= min) continue;
    if (min !== undefined)
      add('warn', `${label(it)} holds on only ${used} rows. Savotta's minimum is ${min}, so expect it to flop.`, it);
    else
      add('warn', `${label(it)} needs ${fh} rows but reaches ${used}. The rest of its straps have nothing to hold.`, it);
  }

  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [a, b] = [items[i], items[j]];
      if (a.p.face !== b.p.face) {
        if (a.g.loop || b.g.loop) continue;
        if (crowded(pk, a.p, b.p)) {
          add('err', `${label(a)} and ${label(b)} use the same webbing.`, a, b);
          continue;
        }
        if (a.g.hip || b.g.hip || a.g.corner || b.g.corner) {
          const deep = clash(pk, a.p, b.p);
          if (deep > SNUG) add('warn', `${label(a)} and ${label(b)} push into each other by ${cm(deep)}.`, a, b);
          continue;
        }
        // Pouches on different faces can still collide around a corner.
        if (pouchBox(pk, a.p).expandByScalar(-0.3).intersectsBox(pouchBox(pk, b.p).expandByScalar(-0.3)))
          add('warn', `${label(a)} and ${label(b)} ${isCarrier(pk) ? 'need the same space' : 'collide around the corner'}.`, a, b);
        continue;
      }
      if (clipsOn(a.def) || clipsOn(b.def)) {
        if (ou0(a, b) > 0.05 && oy0(a, b) > 0.05) add('err', `${label(a)} and ${label(b)} need the same space on the front.`, a, b);
        continue;
      }
      if (crowded(pk, a.p, b.p)) {
        add('err', `${label(a)} and ${label(b)} ${a.g.loop || a.g.pocket ? 'need the same space' : 'use the same webbing'}.`, a, b);
        continue;
      }
      if (a.g.loop) continue;
      const ou = ou0(a, b);
      const oy = oy0(a, b);
      if (Math.min(ou, oy) <= SNUG) continue; // Soft pouches give this much.
      if (a.g.narrow) add('warn', `${label(a)} and ${label(b)} push into each other by ${cm(Math.min(ou, oy))}.`, a, b);
      else if (ou < oy) add('warn', `${label(a)} and ${label(b)} press together and bulge: ${cm(ou)} too wide side by side.`, a, b);
      else add('warn', `${label(a)} and ${label(b)} overlap ${cm(oy)} top to bottom.`, a, b);
    }
  }

  if (isBelt(pk)) return tidy([...out, ...beltChecks(pk, lo, items, label)]);

  if (pk.frames) return tidy(out);
  const lb = lidBottom(pk);
  for (const it of items) {
    // A clipped-on pack can slide a little on its straps.
    if (it.p.face === 'front' && it.r.y1 > lb + (clipsOn(it.def) ? SNUG : 0.05)) add('warn', `${label(it)} reaches ${cm(it.r.y1 - lb)} up under the lid.`, it);
  }
  return tidy(out);
}

// Several straps can say the same thing about one pouch.
function tidy(out) {
  const seen = new Set();
  return out.filter((f) => !seen.has(f.text) && seen.add(f.text));
}

// What it takes to mount a loadout that isn't sold with the gear, for the packing list.
export function needs(pk, lo) {
  const clip = lo.pouches.some((p) => clipsOn(POUCHES[p.type]));
  return clip && !pk.gHooks && !pk.looseBuckles ? [`${2 * strapHeights(pk).length} PALS-mount 25 mm female buckles, sold separately`] : [];
}

function beltChecks(pk, lo, items, label) {
  const out = [];
  const add = (level, text, ...its) => out.push({ level, text, ids: its.map((i) => i.p.id) });
  const { length, size, thick } = pk.belt;
  const [min, max] = size.range;
  const needs = Math.round(length);
  const sizes = Object.values(pk.sizes);
  const worn = thick ? `${lo.waist} cm waist plus the pad needs about ${needs} cm` : `${lo.waist} cm waist`;
  if (length > max) add('err', `This size stops at ${max} cm: ${worn}. ${size === sizes.at(-1) ? 'It is the largest one' : 'Go up a size'}.`);
  else if (length < min && !pk.shortens) {
    add('err', `This size starts at ${min} cm: ${worn}. ${size === sizes[0] ? 'It is the smallest one' : 'Go down a size'}.`);
  }

  // Both ends of the channels meet at the front, either side of the buckle.
  const half = length / 2;
  for (const it of items) {
    const reach = Math.max(Math.abs(it.r.u0), Math.abs(it.r.u1));
    if (reach > half - 1) add('warn', `${label(it)} runs into the buckle.`, it);
  }
  const left = items.reduce((a, it) => (!a || it.r.u0 < a.r.u0 ? it : a), null);
  const right = items.reduce((a, it) => (!a || it.r.u1 > a.r.u1 ? it : a), null);
  if (left && left !== right && right.r.u1 - left.r.u0 > length) add('warn', `${label(left)} and ${label(right)} meet in front of the buckle.`, left, right);

  return out;
}

export function totals(pk, lo, limit) {
  const defs = lo.pouches.map((p) => POUCHES[p.type]);
  const size = loadoutBox(pk, lo);
  const dims = { w: size.max.x - size.min.x, h: size.max.y - size.min.y, d: size.max.z - size.min.z };
  const pouchVolume = defs.reduce((s, d) => s + (d.volume ?? 0), 0);
  // The top of a pack's range counts its side pockets. One with a pouch in it holds only that.
  const pockets = Object.keys(pk.faces).filter((f) => pk.faces[f].pocket);
  const full = lo.pouches.filter((p) => pockets.includes(p.face) && !outsidePocket(pk, p)).length / (pockets.length || 1);
  const sorted = [dims.w, dims.h, dims.d].sort((a, b) => b - a);
  const lim = [...limit].sort((a, b) => b - a);
  return {
    dims,
    volume: [pk.volume[0], pk.volume[1] - full * (pk.volume[1] - pk.volume[0])].map((v) => v + pouchVolume),
    weight: pk.weight + defs.reduce((s, d) => s + d.weight, 0),
    fits: sorted.every((v, i) => v <= lim[i] + 0.05),
  };
}
