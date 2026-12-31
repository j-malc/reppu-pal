// A pouch as it sits on its host, with everything behind it that pushes it out. Units are cm.
import * as THREE from 'three';
import { POUCHES } from './gear.js';
import { recent } from './cache.js';
import { bake, clamp } from './shapes.js';
import { clipsOn, isBelt, isCarrier, isDuffel, isSmall, outsidePocket } from './layout.js';
import { contactShade, press, seat, stick, weave } from './mount.js';
import { flapSurface, onFace, packBody } from './bodies.js';
import { carrierSurface } from './carrier.js';
import { duffelSurface } from './duffel.js';
import { smallSurface } from './smallpacks.js';
import { buildPouch } from './pouches.js';
import { packing } from './hookback.js';
import { holdStraps, stuffPocket } from './daypack.js';
import { wallSurface, within } from './clamshell.js';

// The surface a pouch lies on, at face coordinates (u, y).
export function hostSurface(pk, face) {
  if (isCarrier(pk)) return carrierSurface(pk, face);
  if (isDuffel(pk)) return duffelSurface(pk, face);
  if (isSmall(pk)) return smallSurface(pk, face);
  if (face === 'main') return wallSurface(pk);
  if (face !== 'lid') return (u, y) => onFace(pk, face, u, y);
  const s = flapSurface(pk);
  return (u, y) => s.at(s.zToB(-y), u);
}

// The pack's own straps and buckles that end up behind a front pouch.
function strapsBehind(pk, p, lo) {
  if (p.face !== 'front') return [];
  const clip = lo.pouches.some((q) => clipsOn(POUCHES[q.type]));
  return pk.straps.flatMap((s) => {
    if (s.type !== 'lid') return clip ? [] : [{ u: s.buckleU, hw: pk.gHooks ? 1.6 : 2.9, y0: s.y - 1.7, y1: s.y + 1.7, push: pk.gHooks ? 0.5 : 0.95 }];
    if (lo.lidRouting === 'over') return [];
    return [{ u: s.u, hw: 1.3, y0: 0, y1: s.buckleY, push: 0.22 }, ...[s.buckleY, s.lowerBuckleY].filter(Boolean).map((y) => ({ u: s.u, hw: 1.7, y0: y - 2.9, y1: y + 2.9, push: 0.95 }))];
  });
}

export function seatOf(pk, p, lo) {
  if (isBelt(pk) || pk.faces[p.face]?.hip) return seat(pk, p);
  if (p.face === 'main') return within(pk, p, stick(pk, p, hostSurface(pk, p.face)));
  if (pk.faces[p.face].loop) return stick(pk, p, hostSurface(pk, p.face));
  return seat(pk, p, hostSurface(pk, p.face), pk.frames ? 0.8 : p.face === 'lid' ? 0.7 : packBody(pk).r * 0.8, strapsBehind(pk, p, lo));
}

// A pouch as it sits on this pack or belt, in the frame pouchPose gives. While it is dragged, `from` is where it was
// picked up, so that what is in it doesn't shift about on the way.
const mounted = recent();

export function buildMounted(pk, p, lo, from = p) {
  const def = POUCHES[p.type];
  const lie = def.style === 'trinket' ? { way: packing(def, from), turn: !!p.turn } : {};
  const key = `${pk.key ?? pk.name}|${p.type}|${p.color}|${p.face}|${p.col}|${p.row}|${p.turn}|${lie.way}|${lo.lidRouting}|${lo.pouches.find((q) => clipsOn(POUCHES[q.type]))?.type}|${pk.faces[p.face].pocket && lo.packColor}`;
  // Always room for everything on this pack, so nothing on screen is let go.
  return mounted(key, lo.pouches.length + 24, () => {
    const s = seatOf(pk, p, lo);
    const all = new THREE.Group();
    const pouch = buildPouch(p.type, p.color, true, lie);
    if (outsidePocket(pk, p)) {
      all.add(pouch);
      holdStraps(pk, p, lo, all);
    } else if (pk.faces[p.face].pocket) {
      // Zip pulls and seams are pressed in by the cloth around them.
      const { w, d } = def.dims;
      all.add(press(bake(new THREE.Group().add(pouch)), (q) => { q.x = clamp(q.x, -w / 2, w / 2); q.z = Math.min(q.z, d); }));
      stuffPocket(pk, p, lo.packColor, all);
    } else {
      all.add(pouch, weave(def, p.color, s));
      holdStraps(pk, p, lo, all);
    }
    const g = press(bake(all), s.bend);
    if (s.rows.length || s.at) g.add(contactShade(pk, p, s, hostSurface(pk, p.face)));
    return g;
  }).clone();
}
