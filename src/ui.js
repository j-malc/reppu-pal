// Panels, shelf, toolbar and dialogs. Reads state and calls `actions`; never edits state itself.
import { BELT_PADS, CARRIER_ADDONS, COLORS, HARNESSES, PACKS, PATCHES, PLACARDS, POUCHES, STYLE_NAMES, WAIST, colorsOf } from './gear.js';
import { bestSpot, canLie, clipsOn, faceName, isBelt, isCarrier, mirrorSpot, outsidePocket, patchCovered, pocketSpots, pouchRect, sticks, suits, waistPlace } from './layout.js';
import { analyze, needs, totals } from './fit.js';
import { patchTexture } from './patches.js';
import { canRedo, canUndo, loadout, newColor, pack, store } from './store.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => (Math.round(n * 10) / 10).toString();
// How About words the pouch measurements that gear.js marks as estimates.
const GUESSED = {
  palsTop: (def) => (def.only === 'belt' ? `sits ${def.palsTop} cm above the belt` : `webbing starts ${def.palsTop} cm`),
  footprint: (def) => `webbing footprint ${def.footprint.join(' × ')}`,
  d: (def) => `${def.dims.d} cm thick when packed`,
  hook: (def) => `${def.hook.join(' × ')} cm of hook on its back`,
  volume: (def) => `${def.volume} L, from its size`,
};
// Everything that opens on some bag or pack.
const OPENS = Object.entries(Object.assign({}, ...Object.values(PACKS).map((p) => p.opens)));
// A color in running text. The camouflages have names.
const shade = (c) => (COLORS[c].pattern ? COLORS[c].label : COLORS[c].label.toLowerCase());
const range = ([a, b]) => (a === b ? fmt(a) : `${fmt(a)}\u2013${fmt(b)}`);
const kg = (g) => (g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${g} g`);

function el(tag, props = {}, ...children) {
  const { dataset, aria, ...rest } = props;
  const e = Object.assign(document.createElement(tag), rest);
  Object.assign(e.dataset, dataset);
  for (const [k, v] of Object.entries(aria ?? {})) e.setAttribute(k === 'role' ? k : `aria-${k}`, v);
  e.append(...children.filter((c) => c !== null));
  return e;
}

// One-of-many buttons with arrow-key support, updated in place so focus survives a redraw.
function radios(host, options, value, onPick, paint) {
  const kinds = options.map(([key]) => key).join('|');
  if (host.kinds !== kinds) {
    host.kinds = kinds;
    host.replaceChildren(...options.map(([key, label]) => {
      const b = el('button', { type: 'button', aria: { role: 'radio' }, dataset: { key } });
      paint(b, key, label);
      b.onclick = () => host.pick(key);
      return b;
    }));
    host.onkeydown = (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation();
      const all = [...host.children];
      const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
      next.focus();
      next.click();
    };
  }
  host.pick = onPick;
  const known = options.some(([k]) => k === value);
  [...host.children].forEach((b, i) => {
    const on = b.dataset.key === value;
    b.setAttribute('aria-checked', on);
    b.tabIndex = on || (!known && i === 0) ? 0 : -1;
  });
}

function dye(node, color) {
  const c = COLORS[color];
  node.classList.remove('camo-m05', 'camo-multicam');
  if (c.pattern) node.classList.add(`camo-${c.pattern}`);
  node.style.background = c.pattern ? '' : c.swatch;
  return node;
}
function swatches(host, value, onPick, only = colorsOf({})) {
  radios(host, only.map((k) => [k, COLORS[k].label]), value, onPick, (b, key, label) => {
    b.title = label;
    b.setAttribute('aria-label', label);
    b.append(dye(el('i'), key));
  });
}
const text = (b, _, label) => { b.textContent = label; };

let toastTimer;
export function toast(message) {
  // An open dialog covers everything outside it.
  (document.querySelector('dialog[open]') ?? $('viewport')).append($('toast'));
  $('toast').textContent = message;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600);
}

// Replaces a list's contents without losing the keyboard's place in it.
function refill(host, nodes) {
  const buttons = () => [...host.querySelectorAll('button')];
  const at = buttons().indexOf(document.activeElement);
  host.replaceChildren(...nodes);
  if (at >= 0) buttons()[Math.min(at, buttons().length - 1)]?.focus();
}

// Answers a tap on the button itself for a moment.
function flash(button, message) {
  const label = button.dataset.label ??= button.textContent;
  button.textContent = message;
  clearTimeout(button.flashing);
  button.flashing = setTimeout(() => { button.textContent = label; }, 1500);
}

export function packingList() {
  const pk = pack();
  const lo = loadout();
  const t = totals(pk, lo, store.limit);
  const belt = isBelt(pk);
  const lines = [`${pk.name}${belt ? ` ${pk.belt.size.label}` : ''}, ${shade(lo.packColor)}`];
  if (belt && lo.pad !== 'none') lines.push(`- ${padName(pk)}, ${shade(lo.padColor)}`);
  if (belt && lo.harness !== 'none') lines.push(`- ${HARNESSES[lo.harness].name}, ${shade(lo.harnessColor)}`);
  if (isCarrier(pk) && lo.placard !== 'none') lines.push(`- ${PLACARDS[lo.placard].name}, ${shade(lo.packColor)}`);
  if (isCarrier(pk)) for (const k of pk.addons) lines.push(`- ${CARRIER_ADDONS[k].name}${k === 'pads' ? '' : `, ${shade(lo.packColor)}`}`);
  for (const p of byFace(pk, lo))
    lines.push(`- ${POUCHES[p.type].name}, ${shade(p.color)} (${(belt ? waistPlace(pk, pouchRect(pk, p).cu) : [faceName(pk, p.face), pocketed(pk, p)].filter(Boolean).join(', ')).toLowerCase()})${p.note ? `: ${p.note}` : ''}`);
  for (const text of needs(pk, lo)) lines.push(`- ${text}`);
  lines.push('', `Volume: ${range(t.volume)} L`, `Empty weight: ${kg(t.weight)}`, belt || isCarrier(pk) ? `Waist: ${lo.waist} cm` : `Size: ${fmt(t.dims.w)} × ${fmt(t.dims.h)} × ${fmt(t.dims.d)} cm`);
  return lines.join('\n');
}

// How something on a side with a pocket is held there, for the packing list.
const pocketed = (pk, p) => (pk.faces[p.face].pocket ? (outsidePocket(pk, p) ? 'Under the side straps' : 'In the side pocket') : '');

const padName = (pk) => (pk.belt.slim ? `Slim belt pad ${pk.belt.slim.label}` : '3-piece belt pad');

function byFace(pk, lo) {
  const order = Object.keys(pk.faces);
  return [...lo.pouches].sort((a, b) => order.indexOf(a.face) - order.indexOf(b.face) || a.row - b.row || a.col - b.col);
}

export function createUI(actions, thumbnail) {
  // ------------------------------------------------------------ shelf
  function fillShelf(host) {
    for (const [style, title] of Object.entries(STYLE_NAMES)) {
      const cards = el('div', { className: 'cards' });
      for (const [type, def] of Object.entries(POUCHES)) {
        if (def.style !== style) continue;
        const short = def.name.replace(/^(Lidded|Zipped) GP |^Side pouch |^Trinket pouch |^Elastic organizer |^Med organizer /, '');
        const guessed = def.est.includes('volume');
        const card = el('button', { type: 'button', className: 'card', title: `Add ${def.name}`, dataset: { type }, aria: { label: `Add ${def.name}${def.volume ? `, ${guessed ? 'about ' : ''}${def.volume} litres` : ''}` } },
          el('span', { className: 'thumb' }, el('img', { alt: '', draggable: false })),
          el('b', {}, short.replace(/^(\d+)x(\d+)$/, '$1 × $2').replace(/ (hip|chest) pack/, '').replace('Trifold ', '').replace(' pouch, ', ', ').replace('mag pouch', 'mag').replace(/^(Horizontal|Vertical) pouch/, '$1')),
          def.volume && !/\dL/.test(def.name) ? el('small', {}, `${guessed ? '~' : ''}${def.volume} L`) : null);
        wireCard(card, type);
        cards.append(card);
      }
      host.append(el('div', {}, el('h3', {}, title), cards));
    }
  }
  function renderShelf(pk) {
    const host = $('shelf-list');
    if (host.childElementCount === 0) fillShelf(host);
    // Only what can go on this pack or belt.
    for (const group of host.children) {
      for (const card of group.querySelectorAll('.card')) card.hidden = !suits(pk, POUCHES[card.dataset.type]) || !bestSpot(pk, card.dataset.type, []);
      group.hidden = !group.querySelector('.card:not([hidden])');
    }
    paintShelf(host);
  }
  // Pictures for the cards on show, one a frame, so nothing else has to wait for them.
  let round = 0;
  function paintShelf(host) {
    const mine = ++round;
    const next = () => {
      if (mine !== round) return;
      const card = [...host.querySelectorAll('.card:not([hidden])')].find((c) => c.dataset.color !== newColor(c.dataset.type));
      if (!card) return;
      const color = newColor(card.dataset.type);
      const src = thumbnail(card.dataset.type, color);
      if (src) { card.dataset.color = color; card.querySelector('img').src = src; }
      setTimeout(() => requestAnimationFrame(next), src ? 0 : 500);
    };
    setTimeout(next);
  }

  // A tap adds to the best open spot. A card can also be dragged onto the pack: any way with a mouse, and with a
  // finger up off a shelf that scrolls sideways.
  function wireCard(card, type) {
    let start = null;
    let dragged = false;
    card.addEventListener('pointerdown', (e) => {
      dragged = false;
      start = e.button === 0 && (e.pointerType === 'mouse' || getComputedStyle(card).touchAction === 'pan-x') ? e : null;
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== start?.pointerId) return;
      const [dx, dy] = [e.clientX - start.clientX, e.clientY - start.clientY];
      if (Math.hypot(dx, dy) < 8) return;
      start = null;
      if (e.pointerType !== 'mouse' && -dy < Math.abs(dx)) return;
      dragged = true;
      actions.dragNew(type, e);
    });
    for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, () => { start = null; });
    card.addEventListener('touchmove', (e) => { if (dragged) e.preventDefault(); }, { passive: false });
    card.addEventListener('click', () => {
      if (!dragged) actions.add(type);
      dragged = false;
    });
  }

  // ------------------------------------------------------------ loadout list
  function renderList(pk, lo, selectedId) {
    const host = $('pouch-list');
    const focusedNote = document.activeElement?.dataset?.note;
    const belt = isBelt(pk);
    const nodes = [];
    let face = null;
    for (const p of byFace(pk, lo)) {
      if (p.face !== face) {
        face = p.face;
        if (!belt) nodes.push(el('h3', {}, faceName(pk, face)));
      }
      const def = POUCHES[p.type];
      const on = p.id === selectedId;
      const row = el('button', { type: 'button', aria: { pressed: on } },
        dye(el('i', { className: 'dot' }), p.color),
        el('span', { className: 'what' }, def.name, p.note || belt ? el('small', {}, p.note || waistPlace(pk, pouchRect(pk, p).cu)) : null));
      row.onclick = () => actions.select(on ? null : p.id);
      const item = el('div', { className: `item${on ? ' selected' : ''}` }, row);
      if (on) {
        const note = el('input', { type: 'text', value: p.note ?? '', maxLength: 200, placeholder: "What's inside?", dataset: { note: p.id }, aria: { label: `What's inside ${def.name}` } });
        note.onchange = () => actions.setNote(p.id, note.value.trim());
        note.onkeydown = (e) => { if (e.key === 'Enter') note.blur(); };
        item.append(note);
      }
      nodes.push(item);
    }
    refill(host, nodes);
    if (focusedNote) host.querySelector(`[data-note="${focusedNote}"]`)?.focus();
  }

  // ------------------------------------------------------------ everything
  function render(selectedId) {
    const pk = pack();
    const lo = loadout();
    const belt = isBelt(pk);
    $('app').dataset.kind = pk.kind ?? 'pack';
    const problems = analyze(pk, lo);
    const t = totals(pk, lo, store.limit);
    const sel = lo.pouches.find((p) => p.id === selectedId);

    const picker = $('pack-select');
    if (picker.options.length === 0) for (const [label, ...kinds] of [['Packs', undefined], ['Duffel bags', 'duffel'], ['Hip packs', 'hip'], ['Chest packs', 'chest'], ['Belts', 'belt'], ['Plate carriers', 'carrier']])
      picker.append(el('optgroup', { label }, ...Object.entries(PACKS).filter(([, p]) => kinds.includes(p.kind)).map(([k, p]) => new Option(p.name, k))));
    picker.value = store.packId;
    $('undo').disabled = !canUndo();
    $('redo').hidden = !canRedo();
    renderShelf(pk);

    // Selected pouch toolbar
    const inUse = document.activeElement?.closest('#actions') && document.activeElement.matches(':focus-visible');
    $('actions').hidden = !sel;
    if (sel) {
      const def = POUCHES[sel.type];
      $('actions').setAttribute('aria-label', def.name);
      // Clip-on gear has one place to go, and on loop the other side may be taken or not there.
      $('act-mirror').hidden = clipsOn(def) || (sticks(def) && !mirrorSpot(pk, sel, lo.pouches));
      $('act-turn').hidden = !sticks(def) || !canLie(pk.faces[sel.face], def, !sel.turn);
      $('act-turn').setAttribute('aria-pressed', !!sel.turn);
      const side = pk.faces[sel.face];
      $('act-pocket').hidden = !side.pocket || pocketSpots(side, def).length < 2;
      $('act-pocket').textContent = sel.col ? 'Inside' : 'Outside';
      const made = colorsOf(def);
      $('sel-colors').hidden = made.length === 1;
      swatches($('sel-colors'), sel.color, (c) => actions.setColor(sel.id, c), made);
    }

    const stat = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
    $('totals').replaceChildren(
      stat('Volume', `${range(t.volume)} L`),
      stat('Empty weight', kg(t.weight)),
      ...(belt || isCarrier(pk) ? [] : [stat('Size', `${t.dims.w.toFixed(0)} × ${t.dims.h.toFixed(0)} × ${t.dims.d.toFixed(0)} cm`)]));

    renderList(pk, lo, selectedId);
    // The toolbar goes with what it was for, and the keyboard moves on to what is left.
    if (inUse && !sel) ($('pouch-list').querySelector('button') ?? $('undo')).focus();
    $('copy-list').hidden = lo.pouches.length === 0;

    // Fit
    const order = { err: 0, warn: 1 };
    problems.sort((a, b) => order[a.level] - order[b.level]);
    refill($('problems'), problems.map((f) => {
      const b = f.ids.length ? el('button', { type: 'button' }, f.text) : el('p', {}, f.text);
      if (f.ids.length) b.onclick = () => actions.select(f.ids[0]);
      return el('li', { className: f.level }, b);
    }));
    const badge = $('fit-badge');
    badge.hidden = problems.length === 0;
    badge.textContent = problems.length;
    badge.className = problems.some((f) => f.level === 'err') ? 'err' : '';

    $('carry').querySelector('summary').textContent = t.fits ? 'Fits airline carry-on size' : 'Too big for airline carry-on';
    $('carry').open = store.showLimit;
    store.limit.forEach((v, i) => { if (document.activeElement !== $(`lim-${i}`)) $(`lim-${i}`).value = v; });

    // Pack
    $('pack-tab').textContent = { belt: 'Belt', carrier: 'Carrier', duffel: 'Bag' }[pk.kind] ?? 'Pack';
    $('opening').hidden = !pk.opens;
    for (const [k] of OPENS) {
      $(`open-${k}`).checked = !!lo[k];
      $(`open-${k}`).parentElement.hidden = !(k in (pk.opens ?? {}));
    }
    if (lo.waist) {
      Object.assign($('waist'), pk.waistRange ?? WAIST);
      for (const id of ['waist', 'waist-num']) { if (document.activeElement !== $(id) || id === 'waist') $(id).value = lo.waist; }
    }
    if (isCarrier(pk)) for (const k in CARRIER_ADDONS) $(`addon-${k}`).checked = lo[k];
    if (isCarrier(pk)) radios($('placard'), Object.entries(PLACARDS).map(([k, z]) => [k, z.label]), lo.placard, (placard) => actions.setWorn({ placard }), text);
    if (belt) {
      radios($('belt-size'), Object.entries(pk.sizes).map(([k, z]) => [k, z.label]), lo.size, (size) => actions.setWorn({ size }), text);
      radios($('belt-pad'), Object.entries(BELT_PADS).map(([k, z]) => [k, z.label]), lo.pad, (pad) => actions.setWorn({ pad }), text);
      $('pad-color-row').hidden = lo.pad === 'none';
      swatches($('pad-colors'), lo.padColor, (padColor) => actions.setWorn({ padColor }));
      const H = HARNESSES[lo.harness];
      radios($('harness'), Object.entries(HARNESSES).map(([k, z]) => [k, z.label]), lo.harness, (harness) => actions.setWorn({ harness }), text);
      $('harness-color-row').hidden = !H.name;
      if (H.name) swatches($('harness-colors'), lo.harnessColor, (harnessColor) => actions.setWorn({ harnessColor }), H.colors);
    }
    swatches($('pack-colors'), lo.packColor, actions.setPackColor, pk.colors);
    // Nowhere to put one while something else is stuck there.
    $('patches').hidden = $('patch-title').hidden = patchCovered(pk, lo);
    radios($('patches'), [['', 'None'], ...Object.entries(PATCHES).map(([k, p]) => [k, p.name])], lo.patch ?? '', (k) => actions.setPatch(k || null), (b, key, label) => {
      if (key) b.append(el('img', { src: patchTexture(key).image.toDataURL(), alt: label }));
      else b.append(label);
    });
    // Nothing to route on packs without straps down the front, or with nothing for them to cross.
    $('routing').hidden = $('routing-title').hidden = !pk.straps.some((s) => s.type === 'lid') || !lo.pouches.some((p) => p.face === 'front');
    radios($('routing'), [['under', 'Under pouches'], ['over', 'Over pouches']], lo.lidRouting, actions.setRouting, text);

    const est = pk.est.map((e) => `${pk.name}: ${e}`);
    if (belt && lo.harness !== 'none') est.push(`${HARNESSES[lo.harness].name}: shown on an average torso`);
    for (const def of new Set(lo.pouches.map((p) => POUCHES[p.type])))
      for (const f of def.est) est.push(`${def.name}: ${GUESSED[f](def)}`);
    $('estimates').replaceChildren(...est.map((e) => el('li', {}, e)));
  }

  // ------------------------------------------------------------ fixed controls
  $('addons').append(...Object.entries(CARRIER_ADDONS).map(([k, a]) => {
    const box = el('input', { type: 'checkbox', id: `addon-${k}` });
    box.onchange = () => actions.setWorn({ [k]: box.checked });
    return el('label', {}, box, a.label);
  }));
  $('opens').append(...OPENS.map(([k, label]) => {
    const box = el('input', { type: 'checkbox', id: `open-${k}` });
    box.onchange = () => actions.setWorn({ [k]: box.checked });
    return el('label', {}, box, label);
  }));
  $('waist').oninput = (e) => actions.setWorn({ waist: Number(e.target.value) }, true);
  $('waist').onchange = (e) => actions.setWorn({ waist: Number(e.target.value) });
  $('waist-num').onchange = (e) => {
    const v = Math.round(Number(e.target.value));
    if (v > 0) actions.setWorn({ waist: Math.min($('waist').max, Math.max($('waist').min, v)) });
    e.target.value = loadout().waist;
  };
  $('pack-select').onchange = (e) => actions.setPack(e.target.value);
  $('undo').onclick = actions.undo;
  $('redo').onclick = actions.redo;
  $('photo').onclick = async () => {
    const file = await actions.photo();
    const img = $('picture-img');
    URL.revokeObjectURL(img.src);
    img.src = URL.createObjectURL(file);
    // Phones get their own share sheet (not in the claude.ai preview, which blocks it), which can put the picture in Photos or a chat.
    let canShare = false;
    try { canShare = window.matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] }) && !window.claude; } catch { /* not offered here */ }
    $('picture-share').hidden = !canShare;
    $('picture-share').onclick = () => navigator.share({ files: [file] }).catch(() => {});
    $('picture-save').onclick = () => actions.savePhoto(file);
    $('picture').showModal();
  };
  $('picture').addEventListener('click', (e) => { if (e.target === $('picture')) $('picture').close(); });
  $('act-mirror').onclick = actions.mirror;
  $('act-turn').onclick = actions.turn;
  $('act-pocket').onclick = actions.pocket;
  $('act-remove').onclick = actions.remove;
  $('copy-list').onclick = async () => {
    if (await actions.copyList()) flash($('copy-list'), 'Copied');
  };
  // The limit shows as a box around the pack while this is open.
  $('carry').ontoggle = () => { if ($('carry').open !== store.showLimit) actions.showLimit($('carry').open); };
  [0, 1, 2].forEach((i) => {
    $(`lim-${i}`).onchange = (e) => {
      const v = parseFloat(e.target.value);
      if (v > 0) actions.setLimit(i, v);
      else e.target.value = store.limit[i];
    };
  });

  // Phone tabs: tapping the open one closes its sheet, giving the pack the whole screen.
  const app = $('app');
  function showTab(name) {
    app.dataset.tab = name;
    for (const b of document.querySelectorAll('#tabs button')) b.setAttribute('aria-pressed', b.dataset.tab === name);
    $('panel').scrollTop = 0;
  }
  for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => showTab(app.dataset.tab === b.dataset.tab ? '' : b.dataset.tab);
  showTab('');

  // Kits
  const dialog = $('kits');
  function renderKits() {
    refill($('kit-list'), store.kits.map((kit) => {
      const open = el('button', { type: 'button', className: 'open' }, kit.name, el('small', {}, `${PACKS[kit.packId].name}, ${kit.loadout.pouches.length} ${kit.loadout.pouches.length === 1 ? 'pouch' : 'pouches'}`));
      open.onclick = () => { dialog.close(); actions.openKit(kit); };
      const del = el('button', { type: 'button', className: 'btn danger' }, 'Delete');
      // Second tap confirms, so a kit is never lost to one stray touch.
      del.onclick = () => {
        if (del.dataset.sure) { actions.deleteKit(kit); renderKits(); } else {
          del.dataset.sure = '1';
          del.textContent = 'Sure?';
        }
      };
      return el('li', {}, open, del);
    }));
  }
  $('kits-btn').onclick = () => { renderKits(); $('kit-name').value = ''; dialog.showModal(); };
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('kit-form').onsubmit = (e) => {
    e.preventDefault();
    const name = $('kit-name').value.trim();
    if (!name) return;
    actions.saveKit(name);
    $('kit-name').value = '';
    renderKits();
  };
  // Hidden where the page has no address anyone else could open.
  $('share-link').hidden = !actions.canLink;
  $('share-link').onclick = async () => { if (await actions.shareLink()) flash($('share-link'), 'Link copied'); };
  $('reset').onclick = () => { dialog.close(); actions.reset(); };

  // Space the selected-pouch toolbar takes from the view. Wide screens have room beside it.
  const toolbarHeight = () => (!$('actions').hidden && window.matchMedia('(max-width: 1400px) and (min-height: 481px)').matches ? $('actions').offsetHeight + 14 : 0);

  return { render, toolbarHeight, showTab, dropHint: (on) => { $('drop-hint').hidden = !on; }, busy: (on) => { if (on) $('actions').hidden = true; } };
}
