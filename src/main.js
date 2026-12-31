// Wires state, the 3D stage and the panels together. Every edit goes through `actions`.
import { DEFAULT_LOADOUTS, HARNESSES, POUCHES } from './gear.js';
import { bestSpot, clampAnchor, clipsOn, crowded, isBelt, isCarrier, isDuffel, mirrorSpot, pocketSpots, stepAnchor, sticks, takes, turnedSpot } from './layout.js';
import { keepOwn, loadout, newColor, newId, openKit, openLink, pack, record, redo, sanitize, save, saveKit, store, undo, viewingLink } from './store.js';
import { fromHash, toHash } from './share.js';
import { createStage } from './stage.js';
import { createUI, packingList, toast } from './ui.js';

let selectedId = null;
let beforeDrag = null;
// Where something was before Turn, and where that put it.
let turned = null;
const find = (id) => loadout().pouches.find((p) => p.id === id);

function draw() {
  // What is gone or shut away can't stay picked.
  if (!find(selectedId) || pack().faces[find(selectedId).face].shut) selectedId = null;
  stage.rebuild();
  ui.render(selectedId);
  stage.setInset(ui.toolbarHeight());
}
function keep() {
  const kit = keepOwn();
  if (kit) toast(`Yours is in Kits as ${kit}`);
  // The address stops standing for what is shown once that changes.
  if (isLink() && !viewingLink()) try { history.replaceState(null, '', location.pathname + location.search); } catch { /* not allowed in this frame */ }
  return save();
}
function commit(act) {
  record(act);
  keep();
  draw();
}
// Makes a change that can alter the outline of what is shown, and fits the view to it if it did.
function reshape(change) {
  const outline = () => { const { lid, door, flap } = loadout(); return [store.packId, lid, door, flap].join(); };
  const before = outline();
  change();
  if (outline() !== before) stage.setView('three');
}
// Opens a duffel's lid or pouch, or closes the pouch, so that something on it can be seen.
function uncover(p) {
  const { when, shut } = pack().faces[p.face];
  if (shut) loadout()[when[0]] = when[1];
  return shut === true;
}
function select(id) {
  selectedId = id;
  const p = find(id);
  const opened = p && uncover(p);
  if (opened) { record(); keep(); }
  draw();
  if (p) stage.reveal(p, opened);
}
const others = (id) => loadout().pouches.filter((p) => p.id !== id);

function removePouch(p) {
  loadout().pouches = others(p.id);
  commit();
}

// Lid straps run behind clip-on gear; its own buckles are where they would cross.
function tuckLidStraps(p) {
  if (clipsOn(POUCHES[p.type])) loadout().lidRouting = 'under';
}

// Any face that takes it will do until the pointer finds one.
function startAt(pk, type) {
  const def = POUCHES[type];
  if (sticks(def)) return bestSpot(pk, type, loadout().pouches);
  const face = Object.keys(pk.faces).find((f) => takes(pk.faces[f], def)) ?? Object.keys(pk.faces)[0];
  return { face, ...clampAnchor(pk.faces[face], def, 1, 0) };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* some frames only allow the old way */ }
  const back = document.activeElement;
  const field = Object.assign(document.createElement('textarea'), { value: text, readOnly: true, className: 'offscreen' });
  (document.querySelector('dialog[open]') ?? document.body).append(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  back?.focus();
  if (!copied) toast('Your browser blocked copying');
  return copied;
}

// Where links lead: here, or the public site when this is a copy embedded in another page. That one
// is known once og:image in index.html has its full address.
function linkAddress() {
  // `window.claude` exists only in the private preview on claude.ai, nowhere else.
  if (window.top === window && !window.claude) return location.origin + location.pathname;
  const image = document.querySelector('meta[property="og:image"]')?.content;
  return /^https:/.test(image) ? new URL('.', image).href : null;
}

const isLink = () => location.hash.startsWith('#v');
// Shows the loadout in the page's address, if there is one, as a step that can be undone.
function followLink() {
  if (!isLink()) return false;
  const linked = fromHash(location.hash);
  if (!linked) { toast('This link is broken'); return false; }
  openLink(linked);
  store.shelfColor = loadout().packColor;
  record();
  selectedId = null;
  return true;
}

const actions = {
  select,
  add(type) {
    const spot = bestSpot(pack(), type, loadout().pouches);
    if (!spot) {
      toast('No room');
      return;
    }
    const p = { id: newId(), type, color: newColor(type), note: '', ...spot };
    loadout().pouches.push(p);
    tuckLidStraps(p);
    const opened = uncover(p);
    selectedId = p.id;
    commit();
    stage.reveal(p, opened);
  },
  // Starts dragging a pouch that isn't on the pack yet.
  dragNew(type, e) {
    const spot = startAt(pack(), type);
    if (!spot) { toast('No room'); return; }
    beforeDrag = JSON.stringify(loadout());
    const p = { id: newId(), type, color: newColor(type), note: '', ...spot };
    loadout().pouches.push(p);
    selectedId = p.id;
    stage.beginDrag(p, e, true);
  },
  // The next pouch comes in the last color picked for its kind.
  setColor(id, c) {
    const p = find(id);
    p.color = c;
    store[sticks(POUCHES[p.type]) ? 'hookColor' : 'shelfColor'] = c;
    commit();
  },
  setNote(id, note) { const p = find(id); if (p) { p.note = note; commit(); } },
  nudge(dc, dr) {
    const p = find(selectedId);
    if (!p) return;
    const g = pack().faces[p.face];
    // On a groin flap, across is from strip to strip, and so it is under a small pack.
    if (g.turned) [dc, dr] = p.face === 'bottom' ? [dr, dc] : [dr, -dc];
    Object.assign(p, stepAnchor(pack(), p, others(p.id), dc, dr));
    commit(`move ${p.id}`);
    // Walking a pouch around a belt takes it out of sight.
    stage.reveal(p);
  },
  mirror() {
    const p = find(selectedId);
    if (!p) return;
    const pk = pack();
    const all = loadout().pouches;
    let spot = mirrorSpot(pk, p, all);
    if (sticks(POUCHES[p.type])) {
      if (!spot) return;
    } else if (all.some((o) => o.face === spot.face && (pk.faces[o.face].pocket || (o.col === spot.col && o.row === spot.row)))) spot = bestSpot(pk, p.type, all);
    if (!spot) { toast('No room'); return; }
    const copy = { ...p, ...spot, id: newId(), note: '' };
    all.push(copy);
    selectedId = copy.id;
    commit();
    stage.reveal(copy);
  },
  // Turns something on loop on its side, or back up.
  turn() {
    const p = find(selectedId);
    if (!p || !sticks(POUCHES[p.type])) return;
    const at = () => [p.id, p.face, p.col, p.row, !!p.turn].join();
    // Turned straight back, it goes where it was.
    const back = turned?.to === at() && !others(p.id).some((o) => crowded(pack(), { ...p, ...turned.from }, o));
    const spot = back ? turned.from : turnedSpot(pack(), p, others(p.id));
    if (!spot) { toast('No room'); return; }
    const from = { col: p.col, row: p.row, turn: p.turn };
    Object.assign(p, spot);
    if (!p.turn) delete p.turn;
    turned = { from, to: at() };
    commit();
  },
  // Moves something on a pack's side into the pocket there, or out of it.
  pocket() {
    const p = find(selectedId);
    const g = p && pack().faces[p.face];
    if (!g?.pocket || pocketSpots(g, POUCHES[p.type]).length < 2) return;
    p.col = 1 - p.col;
    commit();
  },
  remove() { const p = find(selectedId); if (p) removePouch(p); },
  setPack(id) {
    if (id === store.packId) return;
    store.packId = id;
    // New pouches start out matching the pack.
    store.shelfColor = loadout().packColor;
    selectedId = null;
    commit();
    stage.setView('three');
  },
  setPackColor(c) {
    if (store.shelfColor === loadout().packColor) store.shelfColor = c;
    loadout().packColor = c;
    commit();
  },
  // Size, waist, pad or placard, or what is open on a duffel. Pouches keep their place around the back when a belt changes, and
  // around the front on a plate carrier.
  // `live` is a slider still moving: shown at once, recorded for undo when it stops.
  setWorn(change, live = false) {
    const lo = loadout();
    const before = pack().faces;
    Object.assign(lo, change);
    const { faces } = pack();
    if (isCarrier(pack())) {
      // What is on a placard or the groin flap comes off with it.
      lo.pouches = lo.pouches.filter((p) => p.face in faces);
      for (const p of lo.pouches) {
        const shift = p.face === 'hip_left' ? faces.hip_left.columns - before.hip_left.columns : 0;
        Object.assign(p, clampAnchor(faces[p.face], POUCHES[p.type], p.col + shift, p.row));
      }
      if (live) draw();
      else commit();
      // The groin flap makes it much taller.
      if ('flap' in change) stage.setView('three');
      return;
    }
    if (!isBelt(pack())) {
      if (live) draw();
      else commit();
      if (isDuffel(pack())) stage.setView('three');
      return;
    }
    const { colors } = HARNESSES[lo.harness];
    if (colors && !colors.includes(lo.harnessColor)) lo.harnessColor = colors[0];
    const g = faces.belt;
    const shift = Math.round((g.columns - before.belt.columns) / 2);
    for (const p of lo.pouches) Object.assign(p, clampAnchor(g, POUCHES[p.type], p.col + shift, 0));
    if (live) draw();
    else commit();
  },
  setPatch(id) {
    reshape(() => {
      const { when, shut } = pack().faces.front ?? {};
      if (id && shut) loadout()[when[0]] = when[1];
      loadout().patch = id;
      commit();
    });
  },
  setRouting(v) { loadout().lidRouting = v; commit(); },
  setLimit(i, v) { store.limit[i] = v; commit(); },
  showLimit(on) { store.showLimit = on; commit(); },
  view: (name) => stage.setView(name),
  undo() { reshape(() => { if (undo()) { keep(); draw(); } }); },
  redo() { reshape(() => { if (redo()) { keep(); draw(); } }); },
  saveKit(name) {
    saveKit(name);
    if (!save()) toast('Kept only until you close this page. Your browser is not storing it.');
  },
  openKit(kit) { openKit(kit); selectedId = null; commit(); stage.setView('three'); },
  deleteKit(kit) { store.kits = store.kits.filter((k) => k !== kit); save(); },
  reset() {
    reshape(() => {
      store.loadouts[store.packId] = sanitize(store.packId, DEFAULT_LOADOUTS[store.packId]);
      selectedId = null;
      commit();
    });
  },
  canLink: linkAddress() !== null,
  copyList() {
    return copyText(packingList());
  },
  // Phones get their own share sheet. Gives true once a link is on the clipboard.
  async shareLink() {
    const url = linkAddress() + toHash(store.packId, loadout());
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) try {
      await navigator.share({ title: `${pack().name} loadout`, url });
      return false;
    } catch (e) { if (e.name === 'AbortError') return false; }
    return copyText(url);
  },
  async photo() {
    const blob = await stage.photo();
    return new File([blob], `${pack().name.replace(/ä/g, 'a').replace(/[^\w]+/g, '-').toLowerCase()}.png`, { type: 'image/png' });
  },
  async savePhoto(file) {
    // In that preview, downloads go through the host; everywhere else, a plain link works.
    if (window.claude?.use) {
      try {
        const downloads = await window.claude.use('downloads');
        if (downloads) await downloads.save({ filename: file.name, data: file });
        else toast('Press and hold the picture to save it.');
      } catch { toast('Not saved. Press and hold the picture to save it instead.'); }
      return;
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
};

// No 3D at all, as when WebGL is turned off.
function start(...args) {
  try { return createStage(...args); } catch (e) {
    window.notice('Reppu Pal draws in 3D with WebGL, and this browser has it turned off.');
    throw e;
  }
}
const stage = start(document.getElementById('viewport'), {
  pack,
  loadout,
  store,
  selected: () => selectedId,
  select,
  // The lid or the pouch of a duffel: tapped, or `on` or off along the way of a drag, which is recorded at its end.
  open(part, on) {
    if (on === undefined) actions.setWorn({ [part]: !loadout()[part] });
    else loadout()[part] = on;
  },
  changed(p) {
    if (beforeDrag !== null) tuckLidStraps(p);
    beforeDrag = null;
    commit();
  },
  dropOutside(p) {
    // A pouch that never made it onto the pack just goes back on the shelf.
    if (beforeDrag !== null) { this.cancelDrag(); return; }
    removePouch(p);
  },
  cancelDrag() {
    if (beforeDrag === null) { commit(); return; }
    reshape(() => {
      store.loadouts[store.packId] = JSON.parse(beforeDrag);
      beforeDrag = null;
      draw();
    });
  },
  // The graphics card took the view away, and has or hasn't given it back.
  lost: (gone) => window.notice(gone ? 'The 3D view stopped. Reload the page to go on.' : ''),
  onDrag({ active, outside }) {
    // Something that isn't on the pack yet can't come off it.
    ui.dropHint(active && outside && beforeDrag === null);
    if (active) ui.busy(true);
  },
});
const ui = createUI(actions, stage.thumbnail);

window.addEventListener('keydown', (e) => {
  if (e.target.closest('input:not([type=checkbox]), select, dialog')) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const run = (fn) => { e.preventDefault(); fn(); };
  if (mod && key === 'z') return run(e.shiftKey ? actions.redo : actions.undo);
  if (mod && key === 'y') return run(actions.redo);
  if (mod || e.altKey) return;
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (nudge && selectedId !== null) return run(() => actions.nudge(...nudge));
  if (e.key === 'Delete' || e.key === 'Backspace') return run(actions.remove);
  if (e.key === 'Escape') return run(() => select(null));
  if (key === 'm') return run(actions.mirror);
  if (key === 't') return run(actions.turn);
  if (key === 'o') return run(actions.pocket);
  const view = { 1: 'three', 2: 'front', 3: 'left', 4: 'right', 5: 'back', 6: 'top', 7: pack().faces.bottom && 'under' }[key];
  if (view) run(() => actions.view(view));
});

window.addEventListener('hashchange', () => {
  if (!followLink()) return;
  draw();
  stage.setView('three');
});
followLink();
draw();
document.documentElement.classList.add('started');
window.notice('');
