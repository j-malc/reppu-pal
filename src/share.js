// A loadout as the part of a link after '#', and back again:
//   #v2/<pack>.<color>.<settings>/<pouch>.<color>.<face>.<column>.<row>/…
// with .t at the end for something turned on its side.
// Only letters, digits, dots, dashes and slashes, which chats and forums leave alone. They tend to
// escape the underscores in gear.js ids, so those travel as dashes. What is packed in a pouch is the
// owner's business and stays out. The number is that of the webbing counts it goes by: see recount() in store.js.
import { PACKS } from './gear.js';
import { isBelt, isCarrier, isClam, isDuffel, isSmall } from './layout.js';
import { GRID, recount, sanitize } from './store.js';

const PACK = ['packColor', 'lidRouting', 'patch'];
const CLAM = [...PACK, 'main'];
const BELT = ['packColor', 'size', 'waist', 'pad', 'padColor', 'harness', 'harnessColor'];
const CARRIER = ['packColor', 'waist', 'placard', 'patch', 'sides', 'flap', 'pads'];
const DUFFEL = ['packColor', 'patch', 'lid', 'door'];
const SMALL = ['packColor', 'patch', 'waist'];
const POUCH = ['type', 'color', 'face', 'col', 'row', 'turn'];
const LONGEST = 8000;

const settings = (packId) => {
  const pk = PACKS[packId];
  return isBelt(pk) ? BELT : isCarrier(pk) ? CARRIER : isDuffel(pk) ? DUFFEL : isSmall(pk) ? SMALL : isClam(pk) ? CLAM : PACK;
};
const read = (keys, values) => Object.fromEntries(keys.map((k, i) => [k, values[i]]));

export function toHash(packId, lo) {
  const head = [packId, ...settings(packId).map((k) => lo[k] ?? 'none')];
  const parts = [head, ...lo.pouches.map((p) => POUCH.map((k) => (k === 'turn' ? p.turn && 't' : p[k])).filter((v) => v !== undefined && v !== false))];
  return `#v${GRID}/${parts.map((p) => p.join('.')).join('/')}`.replaceAll('_', '-');
}

// Gives null for anything that isn't a loadout. What it does give has been through sanitize().
export function fromHash(hash) {
  if (hash.length > LONGEST) return null;
  // Sentences leave a bracket, a comma or a full stop on the end of a link.
  const [version, head, ...pouches] = hash.slice(1).replace(/\W+$/, '').toLowerCase().replaceAll('-', '_').split('/').map((p) => p.split('.'));
  const grid = Number(/^v(\d)$/.exec(version[0])?.[1]);
  if (!(grid >= 1 && grid <= GRID) || !head || !Object.hasOwn(PACKS, head[0])) return null;
  const packId = head[0];
  return { packId, loadout: sanitize(packId, recount(packId, { ...read(settings(packId), head.slice(1)), pouches: pouches.map((p) => { const q = read(POUCH, p); return { ...q, row: q.row?.replace('_', '-') }; }) }, grid)) };
}
