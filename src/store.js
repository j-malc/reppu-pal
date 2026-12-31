// App state: the current pack, a loadout per pack, saved kits, undo history, and storage.
import { BELT_PADS, CARRIER_ADDONS, COLORS, DEFAULT_LOADOUTS, HARNESSES, WAIST, PACKS, PATCHES, PLACARDS, POUCHES, colorsOf } from './gear.js';
import { bestSpot, canLie, clampAnchor, clipsOn, crowded, isBelt, isCarrier, setUp, sticks, suits, takes } from './layout.js';

const STORAGE_KEY = 'reppu-pal:v1';
// What it was called before; kits saved then are still picked up.
const OLD_KEY = 'savotta-pal:v2';
const RENAMED_COLORS = { coyote: 'brown' };
const HISTORY_MAX = 80;
// More than the webbing of any pack holds.
const POUCHES_MAX = 120;

let nextId = 1;
export const newId = () => nextId++;

// Saves and links can hold anything, so only what the tables themselves list counts.
const has = (table, key) => typeof key === 'string' && Object.hasOwn(table, key);
const list = (a) => (Array.isArray(a) ? a : []);

// One of the colors something is made in.
function colorKey(item, c) {
  const k = has(RENAMED_COLORS, c) ? RENAMED_COLORS[c] : c;
  const made = colorsOf(item);
  return made.includes(k) ? k : made[0];
}
// Links carry settings as text.
const yes = (v) => v === true || v === 'true';

const waistIn = ({ min, max }, waist) => Math.min(max, Math.max(min, Math.round(Number(waist)) || 95));

// Settings only some kinds of gear have, filled in where a save has none.
function wornSettings(pk, lo) {
  if (isCarrier(pk)) return {
    waist: waistIn(pk.waist, lo.waist),
    placard: has(PLACARDS, lo.placard) ? lo.placard : 'none',
    ...Object.fromEntries(Object.keys(CARRIER_ADDONS).map((k) => [k, yes(lo[k])])),
  };
  // What is open on it.
  if (pk.opens) return Object.fromEntries(Object.keys(pk.opens).map((k) => [k, yes(lo[k])]));
  if (pk.kind === 'hip') return { waist: waistIn(pk.waist, lo.waist) };
  if (!isBelt(pk)) return {};
  const harness = has(HARNESSES, lo.harness) ? lo.harness : 'none';
  return {
    size: has(pk.sizes, lo.size) ? lo.size : Object.keys(pk.sizes)[0],
    waist: waistIn(WAIST, lo.waist),
    pad: has(BELT_PADS, lo.pad) ? lo.pad : 'none',
    padColor: colorKey({}, lo.padColor),
    harness,
    harnessColor: colorKey(HARNESSES[harness], lo.harnessColor),
  };
}

// Kits saved before a webbing count was corrected can put two pouches on the same webbing. The
// later one moves to the best open spot.
function uncrowd(pk, p, placed) {
  if (!placed.some((o) => crowded(pk, p, o))) return p;
  const spot = bestSpot(pk, p.type, placed, p.face) ?? bestSpot(pk, p.type, placed);
  if (!spot) return p;
  // The new spot says which way up it goes.
  const { turn, ...rest } = p;
  return { ...rest, ...spot };
}

// Which webbing counts saves and links were made with. Older ones have their columns counted anew: a face that has since
// got wider did so on both sides, and by an odd number a pouch keeps to its own half.
export const GRID = 2;
export function recount(packId, saved, grid) {
  const { had, faces } = PACKS[packId];
  if (!had || grid >= GRID || !saved) return saved;
  return { ...saved, pouches: list(saved.pouches).map((p) => {
    if (!has(had, p?.face) || !has(POUCHES, p.type) || clipsOn(POUCHES[p.type])) return p;
    const { columns } = faces[p.face];
    const col = (p.col | 0) + (columns - had[p.face]) / 2;
    return { ...p, col: col + POUCHES[p.type].footprint[0] / 2 > columns / 2 ? Math.ceil(col) : Math.floor(col) };
  }) };
}

export function sanitize(packId, saved) {
  const lo = saved ?? {};
  const base = PACKS[packId];
  const worn = wornSettings(base, lo);
  const pk = setUp(base, worn);
  return {
    ...worn,
    pouches: list(lo.pouches)
      .slice(0, POUCHES_MAX)
      .filter((p) => p && has(POUCHES, p.type) && has(pk.faces, p.face) && suits(pk, POUCHES[p.type]) && takes(pk.faces[p.face], POUCHES[p.type]))
      .map((p) => {
        const def = POUCHES[p.type];
        const g = pk.faces[p.face];
        // On its side if it was, unless it only goes there the other way.
        const was = p.turn === true || p.turn === 't';
        const turn = sticks(def) && (canLie(g, def, was) ? was : !was);
        return {
          id: newId(),
          type: p.type,
          color: colorKey(def, p.color),
          face: clipsOn(def) ? 'front' : p.face,
          ...clampAnchor(g, def, p.col | 0, p.row | 0, turn),
          ...(turn ? { turn } : {}),
          note: String(p.note ?? '').slice(0, 200),
        };
      })
      .reduce((placed, p) => [...placed, uncrowd(pk, p, placed)], []),
    packColor: colorKey(base, lo.packColor),
    patch: has(PATCHES, lo.patch) ? lo.patch : null,
    lidRouting: lo.lidRouting === 'over' ? 'over' : 'under',
  };
}

function load() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(OLD_KEY)); } catch { return null; }
}

const saved = load();
export const store = {
  grid: GRID,
  packId: has(PACKS, saved?.packId) ? saved.packId : 'jaakari_s',
  loadouts: {},
  limit: list(saved?.limit).length === 3 && saved.limit.every((n) => Number.isFinite(n) && n > 0) ? saved.limit : [45, 36, 20],
  showLimit: saved?.showLimit === true,
  // The color the next pouch comes in, and the next hook-backed one.
  shelfColor: colorKey({}, saved?.shelfColor),
  hookColor: has(COLORS, saved?.hookColor) ? saved.hookColor : 'orange',
  kits: list(saved?.kits).filter((k) => has(PACKS, k?.packId) && k.loadout && k.name)
    .map((k) => ({ name: String(k.name).slice(0, 60), packId: k.packId, loadout: sanitize(k.packId, recount(k.packId, k.loadout, saved.grid)) })),
};
for (const id of Object.keys(PACKS)) store.loadouts[id] = sanitize(id, recount(id, saved?.loadouts?.[id], saved?.grid) ?? DEFAULT_LOADOUTS[id]);

export const newColor = (type) => { const def = POUCHES[type]; return colorKey(def, sticks(def) ? store.hookColor : store.shelfColor); };

export const loadout = () => store.loadouts[store.packId];
export const pack = () => setUp(PACKS[store.packId], loadout());

// Returns false when the browser won't store anything, or has no room left.
export function save() {
  const own = viewingLink() ? { [link.packId]: link.own } : {};
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...store, loadouts: { ...store.loadouts, ...own } }));
    return true;
  } catch { return false; }
}

// ---------------------------------------------------------------- links

// A loadout opened from a link, and the visitor's own for the same pack. While the linked one is
// only being looked at, their own is what gets stored.
let link = null;
const content = (lo) => JSON.stringify(lo, (k, v) => {
  // Looking inside something is no change to it.
  if (k === 'id' || k === 'lid' || k === 'door' || k === 'main') return undefined;
  return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v;
});
const showing = (what) => content(store.loadouts[link.packId]) === what;
export const viewingLink = () => link !== null && showing(link.shown);

export function openLink({ packId, loadout: shown }) {
  if (viewingLink()) store.loadouts[link.packId] = link.own;
  link = { packId, shown: content(shown), own: store.loadouts[packId], undone: false };
  store.packId = packId;
  store.loadouts[packId] = shown;
}

// Once the linked loadout is changed it takes the place of the visitor's own, which then moves to
// their kits. Gives the new kit's name, or null if there was nothing to keep.
export function keepOwn() {
  if (link === null) return null;
  const { packId, own, undone } = link;
  if (viewingLink()) { link.undone = false; return null; }
  if (showing(content(own))) { link.undone = true; return null; }
  link = null;
  if (undone) return null;
  const known = [sanitize(packId, DEFAULT_LOADOUTS[packId]), ...store.kits.filter((k) => k.packId === packId).map((k) => k.loadout)];
  if (known.some((lo) => content(lo) === content(own))) return null;
  const base = `My ${PACKS[packId].name}`;
  let name = base;
  for (let n = 2; store.kits.some((k) => k.name === name); n++) name = `${base} ${n}`;
  store.kits.push({ name, packId, loadout: own });
  return name;
}

// ---------------------------------------------------------------- undo

const snapshot = () => JSON.stringify({ packId: store.packId, loadouts: store.loadouts });
let past = [];
let future = [];
let current = snapshot();
let doing = null;

// Records the state after a change. Returns false when nothing actually changed. Changes one after another that
// go by the same name, like a run of arrow presses, are one step.
export function record(act = null) {
  const now = snapshot();
  if (now === current) return false;
  if (act === null || act !== doing) past.push(current);
  if (past.length > HISTORY_MAX) past.shift();
  doing = act;
  future = [];
  current = now;
  return true;
}

function travel(from, to) {
  if (from.length === 0) return false;
  doing = null;
  to.push(current);
  current = from.pop();
  Object.assign(store, JSON.parse(current));
  return true;
}
export const undo = () => travel(past, future);
export const redo = () => travel(future, past);
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

// ---------------------------------------------------------------- kits

export function saveKit(name) {
  const kit = { name, packId: store.packId, loadout: JSON.parse(JSON.stringify(loadout())) };
  const i = store.kits.findIndex((k) => k.name.toLowerCase() === name.toLowerCase());
  if (i >= 0) store.kits[i] = kit;
  else store.kits.push(kit);
}

export function openKit(kit) {
  store.packId = kit.packId;
  store.loadouts[kit.packId] = sanitize(kit.packId, kit.loadout);
}
