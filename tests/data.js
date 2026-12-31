// Is the data in gear.js well formed? Each function returns a list of problems, empty when all is well.
import { BELT_PADS, COLORS, colorsOf, DEFAULT_LOADOUTS, FACE_NAMES, HARNESSES, HIP_BELTS, PACKS, PALS, PATCHES, PLACARDS, POUCHES, STYLE_NAMES } from '../src/gear.js';
import { bestSpot, clampAnchor, crowded, setUp, sticks, suits, takes } from '../src/layout.js';
import { analyze } from '../src/fit.js';

const hex = (v) => /^#[0-9a-f]{6}$/i.test(v);
const text = (v) => typeof v === 'string' && v.trim() !== '';
const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const whole = (v, min, max) => Number.isInteger(v) && within(v, min, max);

// Collects "what: problem" lines.
function report() {
  const problems = [];
  const need = (what, ok, problem) => { if (!ok) problems.push(`${what}: ${problem}`); };
  return { problems, need };
}

export function colors() {
  const { problems, need } = report();
  for (const [key, c] of Object.entries(COLORS)) {
    need(key, text(c.label), 'no label');
    const shades = c.pattern ? ['swatch', 'web', 'hardware', 'loop', 'solid'] : ['swatch', 'web', 'hardware', 'pack', 'body', 'lid'];
    for (const k of shades) need(key, hex(c[k]), `${k} is ${c[k]}, not a color like #54523d`);
  }
  for (const [key, p] of Object.entries(PATCHES)) {
    need(key, text(p.name), 'no name');
    need(key, within(p.w, 1, 30) && within(p.h, 1, 30), `size is ${p.w} x ${p.h} cm`);
    for (const k of ['bg', 'ink', 'edge']) need(key, hex(p[k]), `${k} is ${p[k]}, not a color`);
  }
  return problems;
}

export function pouches() {
  const { problems, need } = report();
  for (const [key, p] of Object.entries(POUCHES)) {
    const { w, h, d } = p.dims ?? {};
    need(key, text(p.name), 'no name');
    need(key, p.style in STYLE_NAMES, `unknown style ${p.style}`);
    need(key, [w, h, d].every((v) => within(v, 1, 60)), `dims are ${w} x ${h} x ${d} cm`);
    need(key, within(p.weight, 10, 2000), `weight is ${p.weight} g`);
    need(key, p.only === undefined || p.only === 'pack' || p.only === 'belt', `only is ${p.only}`);
    // What is inside a duffel is in the bag's own volume.
    need(key, !!sticks(p) !== ('volume' in p), sticks(p) ? 'its volume would count twice' : 'no volume');
    // Savotta gives some pouches a volume a little over width x height x depth; soft bags bulge.
    if ('volume' in p) need(key, within(p.volume, 0.1, (w * h * d) / 1000 * 1.25), `${p.volume} L does not go in ${w} x ${h} x ${d} cm`);
    need(key, Array.isArray(p.est), 'no est list');
    for (const f of p.est ?? []) need(key, f === 'webbing' || f in p || f in p.dims, `est names ${f}, which it does not have`);

    need(key, colorsOf(p).every((c) => c in COLORS), `unknown color in ${p.colors}`);
    if (p.mount === 'straps') continue; // Hangs from straps, so it uses no webbing.
    if (sticks(p)) { // Its hook is no bigger than its back.
      need(key, p.hook?.length === 2 && within(p.hook[0], 1, w) && within(p.hook[1], 1, h), `hook is ${p.hook}`);
      continue;
    }
    const [columns, rows] = p.footprint ?? [];
    need(key, whole(columns, 1, 12) && whole(rows, 1, 10), `footprint is ${p.footprint}`);
    need(key, columns * PALS.colPitch < w + PALS.colPitch, `${columns} columns are wider than its ${w} cm`);
    need(key, within(p.palsTop, 0, h), `palsTop is ${p.palsTop}`);
    if (p.minRows !== undefined) need(key, whole(p.minRows, 1, rows), `minRows is ${p.minRows} of ${rows}`);
    if (p.backRows) need(key, p.backRows.every((r, i) => whole(r, i ? p.backRows[i - 1] + 1 : 0, 20)), `backRows ${p.backRows} do not count upward`);
  }
  return problems;
}

export function packs() {
  const { problems, need } = report();
  for (const [key, p] of Object.entries(PACKS)) {
    need(key, text(p.name), 'no name');
    need(key, Array.isArray(p.est) && p.est.every(text), 'est is not a list of sentences');
    need(key, (p.colors ?? []).every((c) => c in COLORS), `unknown color in ${p.colors}`);
    if (p.kind === 'belt') {
      for (const [size, s] of Object.entries(p.sizes)) {
        need(`${key} ${size}`, text(s.label), 'no label');
        need(`${key} ${size}`, whole(s.channels, 1, 40), `${s.channels} channels`);
        need(`${key} ${size}`, s.range[0] < s.range[1], `range is ${s.range}`);
        need(`${key} ${size}`, s.channels * PALS.colPitch < s.range[1], `${s.channels} channels are longer than the belt`);
        need(`${key} ${size}`, within(s.weight, 50, 2000), `weight is ${s.weight} g`);
      }
      continue;
    }
    if (p.kind === 'carrier') {
      need(key, within(p.weight, 200, 8000), `weight is ${p.weight} g`);
      need(key, p.waist.min < p.waist.max, `waist is ${p.waist.min} to ${p.waist.max}`);
      for (const placard in PLACARDS) for (const waist of [p.waist.min, p.waist.max]) {
        const pk = setUp(p, { waist, placard, flap: true });
        const { w, h, lift } = p.bag;
        for (const [face, g] of Object.entries(pk.faces)) {
          if (g.hip) need(`${key} ${face}`, whole(g.columns, 4, 14), `${g.columns} columns on a ${waist} cm waist`);
          else if (g.turned) grid(`${key} ${face}`, { ...g, columns: 0 }, face, { w, h, d: 0 }, need);
          else grid(`${key} ${face}`, g, face, { w, h: h + lift, d: 0 }, need);
        }
      }
      continue;
    }
    const { w, h, d } = p.dims;
    if (['duffel', 'hip', 'chest'].includes(p.kind)) {
      need(key, [w, h, d].every((v) => within(v, 4, 100)), `dims are ${w} x ${h} x ${d} cm`);
      need(key, within(p.weight, 150, 4000), `weight is ${p.weight} g`);
      // A soft bag holds about what its outside measures.
      need(key, within(p.volume[0], 0.5, (w * h * d) / 1000 * 1.25) && p.volume[1] >= p.volume[0], `volume is ${p.volume}`);
      for (const [face, g] of Object.entries(setUp(p, { waist: 95, lid: true, door: true }).faces)) {
        need(`${key} ${face}`, face in FACE_NAMES, 'unknown face');
        if (!g.loop) { need(`${key} ${face}`, whole(g.columns, 1, 12) && whole(g.rows, 1, 14), `${g.columns} columns, ${g.rows} rows`); continue; }
        const [l, b, r, t] = g.area;
        need(`${key} ${face}`, r - l > 5 && t - b > 5 && g.fields.length > 0, `loop on ${(r - l).toFixed(1)} x ${(t - b).toFixed(1)} cm`);
        for (const f of g.fields) need(`${key} ${face}`, f[0] < f[2] && f[1] < f[3] && f[0] < r && f[2] > l && f[1] < t && f[3] > b, `a strip at ${f} is not on it`);
      }
      continue;
    }
    need(key, [w, h, d].every((v) => within(v, 10, 120)), `dims are ${w} x ${h} x ${d} cm`);
    need(key, within(p.weight, 200, 8000), `weight is ${p.weight} g`);
    need(key, p.volume?.length === 2 && within(p.volume[0], 1, p.volume[1]) && p.volume[1] <= 150, `volume is ${p.volume}`);
    need(key, p.lid?.type, 'no lid type (use none for a pack without one)');
    for (const [face, g] of Object.entries(p.faces)) grid(`${key} ${face}`, g, face, p.dims, need);
  }
  for (const [key, b] of Object.entries(HIP_BELTS)) need(key, whole(b.columns, 1, 8) && whole(b.rows, 1, 3), `${b.columns} x ${b.rows} webbing`);
  return problems;
}

// One face's webbing: known face, and no wider or taller than the cloth it is sewn to.
function grid(what, g, face, { w, h, d }, need) {
  need(what, face in FACE_NAMES, 'unknown face');
  need(what, whole(g.columns, 0, 12) && whole(g.rows, 0, 14), `${g.columns} columns, ${g.rows} rows`);
  need(what, g.blocked.every((c) => whole(c, 0, g.columns - 1)), `blocked columns ${g.blocked} are not all there`);
  need(what, (g.gap ?? []).every((r) => whole(r, 0, g.rows - 1)), `missing rows ${g.gap} are not all there`);
  if (g.tops) need(what, g.tops.length === g.rows, `${g.tops.length} heights for ${g.rows} rows`);
  if (g.hip || g.columns === 0) return;
  const wide = { left: d, right: d }[face] ?? w;
  need(what, g.columns * PALS.colPitch <= wide + 1, `${g.columns} columns do not go on ${wide} cm`);
  if (face === 'lid' || face === 'bottom') return;
  const low = Math.min(...(g.tops ?? [g.topY - (g.rows - 1) * PALS.rowPitch])) - PALS.webbing;
  need(what, low >= 0 && g.topY <= h, `webbing runs from ${low.toFixed(1)} to ${g.topY} cm on a ${h} cm pack`);
}

// Everything on the shelf goes on something.
export function spots() {
  const { problems, need } = report();
  for (const [type, def] of Object.entries(POUCHES)) {
    const homes = Object.keys(PACKS).filter((id) => {
      const pk = setUp(PACKS[id], DEFAULT_LOADOUTS[id]);
      return suits(pk, def) && bestSpot(pk, type, []);
    });
    need(type, homes.length > 0, 'does not go on any pack or belt');
  }
  return problems;
}

// ---------------------------------------------------------------- the loadouts a visitor sees first

// They name things that exist, in places that exist.
export function defaults() {
  const { problems, need } = report();
  for (const id of Object.keys(PACKS)) need(id, id in DEFAULT_LOADOUTS, 'has no default loadout');
  for (const [id, lo] of Object.entries(DEFAULT_LOADOUTS)) {
    const base = PACKS[id];
    if (!base) { need(id, false, 'is not a pack'); continue; }
    const pk = setUp(base, lo);
    need(id, colorsOf(pk).includes(lo.packColor), `is not made in ${lo.packColor}`);
    need(id, !lo.patch || lo.patch in PATCHES, `unknown patch ${lo.patch}`);
    if (base.kind === 'belt') {
      need(id, lo.size in base.sizes, `unknown size ${lo.size}`);
      need(id, lo.pad in BELT_PADS, `unknown pad ${lo.pad}`);
      need(id, !lo.harness || lo.harness in HARNESSES, `unknown harness ${lo.harness}`);
    }
    if (base.kind === 'carrier') {
      need(id, lo.placard in PLACARDS, `unknown placard ${lo.placard}`);
      need(id, within(lo.waist, base.waist.min, base.waist.max), `waist is ${lo.waist}`);
    }
    for (const p of lo.pouches) {
      const def = POUCHES[p.type];
      const g = pk.faces[p.face];
      const what = `${id}, ${p.type} on ${p.face}`;
      if (!def || !g) { need(what, false, 'no such pouch or face'); continue; }
      need(what, colorsOf(def).includes(p.color), `is not made in ${p.color}`);
      need(what, suits(pk, def) && takes(g, def), 'does not go there');
      const at = clampAnchor(g, def, p.col, p.row, p.turn);
      need(what, at.col === p.col && at.row === p.row, `column ${p.col}, row ${p.row} is off the webbing, or doesn't hold on loop`);
      need(what, !lo.pouches.some((o) => o !== p && crowded(pk, p, o)), 'is in the way of another');
    }
  }
  return problems;
}

const findings = (id, lo) => analyze(setUp(PACKS[id], lo), { ...lo, pouches: lo.pouches.map((p, i) => ({ ...p, id: i })) }).map((f) => `${id}: ${f.text}`);

// None of them comes with a warning.
export const warnings = () => Object.entries(DEFAULT_LOADOUTS).flatMap(([id, lo]) => findings(id, lo));

// And the warnings do work: two pouches on the same webbing, and a pouch with too few rows.
export function knownBad() {
  const { problems, need } = report();
  const at = (type, face, col, row) => ({ type, color: 'black', face, col, row });
  const lo = { lidRouting: 'under', pouches: [at('zipped_gp_3x3', 'front', 0, 0), at('zipped_gp_3x3', 'front', 1, 0)] };
  need('two pouches in one place', findings('jaakari_s', lo).some((f) => f.includes('same webbing')), 'no warning');
  const short = { lidRouting: 'under', pouches: [at('side_pouch_12l', 'left', 0, 0)] };
  need('a pouch too tall for its webbing', findings('kantamus_40', short).length > 0, 'no warning');
  return problems;
}
