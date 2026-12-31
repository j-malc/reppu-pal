"""Keyboard use, focus, names, contrast, reduced motion and finger-sized controls."""
from browser import PHONE, choose, draw_shelf, pouches, skip, tick
from visit import visit

VISIBLE = "[...document.querySelectorAll('button, input, select, summary')].filter((e) => e.checkVisibility())"
NAMELESS = f"""() => {VISIBLE}.filter((e) => !(e.getAttribute('aria-label') || e.labels?.length || e.textContent.trim() || e.querySelector('img[alt]:not([alt=""])'))).map((e) => e.outerHTML.slice(0, 80))"""
# Smaller than 40 px. A box to tick counts with the words beside it. On the smallest phones the toolbar's five colors share one row.
SMALL = f"""() => {VISIBLE}.map((e) => {{ const r = (e.type === 'checkbox' ? e.labels[0] : e).getBoundingClientRect(); const tight = innerWidth <= 340 && e.closest('#sel-colors'); return [e, r.width, r.height, tight ? 28 : 39.9]; }})
  .filter(([, w, h, least]) => w < least || h < 39.9).map(([e, w, h]) => `${{e.id || e.dataset.key || e.dataset.tab || e.textContent.slice(0, 20)}} is ${{w.toFixed(0)}} x ${{h.toFixed(0)}}`)"""
FAINT = """() => {
  const rgb = (s) => s.match(/[\\d.]+/g).map(Number);
  const lum = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const out = new Set();
  for (const e of document.querySelectorAll('#app *')) {
    if (!e.checkVisibility() || e.disabled || ![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
    let bg = null;
    for (let b = e; b && !bg; b = b.parentElement) { const c = rgb(getComputedStyle(b).backgroundColor); if (c.length < 4 || c[3] > 0) bg = c.slice(0, 3); }
    if (!bg) continue;
    const [a, d] = [lum(rgb(getComputedStyle(e).color).slice(0, 3)), lum(bg)].sort((x, y) => y - x);
    if ((a + 0.05) / (d + 0.05) < 4.5) out.add(`${e.textContent.slice(0, 30)}: ${((a + 0.05) / (d + 0.05)).toFixed(1)}`);
  }
  return [...out];
}"""


def run(t):
    keyboard(t)
    motion(t)
    fingers(t)


def keyboard(t):
    page = visit(t)
    inside = lambda selector: page.evaluate("(s) => document.activeElement.closest(s) !== null", selector)
    page.focus('#pouch-list button')
    page.keyboard.press('Enter')
    t.ok('picking a pouch in the list keeps the focus there', inside('.item.selected'))
    page.keyboard.press('ArrowRight')
    spots = pouches(page)
    page.focus('#pack-select')
    page.keyboard.press('ArrowDown')
    skip(page)
    t.ok('arrows on the pack list change the pack', page.input_value('#pack-select') == 'jaakari_m')
    page.keyboard.press('ArrowUp')
    skip(page)
    t.ok('and leave the pouches alone', pouches(page) == spots)
    page.focus('#pouch-list button')
    page.keyboard.press('Enter')
    page.keyboard.press('Delete')
    t.ok('Delete takes a pouch off and stays in the list', len(pouches(page)) == len(spots) - 1 and inside('#pouch-list'))
    page.focus('#pack-colors [aria-checked=true]')
    page.keyboard.press('ArrowRight')
    t.ok('arrows walk the colors', inside('#pack-colors [aria-checked=true]'))
    page.focus('#kits-btn')
    page.keyboard.press('Enter')
    t.ok('a dialog takes the focus', inside('#kits'))
    for name in 'AB':
        page.fill('#kit-name', name)
        page.keyboard.press('Enter')
    page.focus('#kit-list .danger')
    page.keyboard.press('Enter')
    page.keyboard.press('Enter')
    t.ok('deleting a kit keeps the focus in the list', page.locator('#kit-list li').count() == 1 and inside('#kit-list'))
    page.keyboard.press('Escape')
    t.ok('Escape closes it and gives the focus back', inside('#kits-btn'))
    for pack in ['jaakari_l', 'medic_18', 'keikka_50', 'kukkaro', 'varjelus']:
        choose(page, pack)
        page.locator('.card:not([hidden])').first.click()
        t.none(f'{pack}: every control has a name', page.evaluate(NAMELESS))
        t.none(f'{pack}: text stands out from its background', page.evaluate(FAINT))


def motion(t):
    page = visit(t, reduced_motion='reduce', viewport={'width': 1100, 'height': 600})
    draw_shelf(page)
    tick(page, 1000)
    before = page.evaluate('R.info.render.frame')
    page.keyboard.press('5')
    tick(page, 1000)
    drawn = page.evaluate('R.info.render.frame') - before
    t.ok('with reduced motion the view turns in one step', 1 <= drawn <= 2, drawn)


def fingers(t):
    for w, h in [(320, 568), (360, 740), (390, 844), (844, 390)]:
        page = visit(t, **{**PHONE, 'viewport': {'width': w, 'height': h}})
        small = {}

        def look(where):
            small.update({f'{where}: {s}': 1 for s in page.evaluate(SMALL)})
        page.tap('#tabs [data-tab=shelf]')
        page.locator('.card:not([hidden])').nth(2).tap()
        look('shelf')
        page.tap('#undo')
        look('after undo')
        page.tap('#tabs [data-tab=loadout]')
        page.tap('#pouch-list button')
        page.tap('#carry summary')
        look('loadout')
        page.tap('#tabs [data-tab=pack]')
        look('pack')
        choose(page, 'combat_belt')
        look('belt')
        choose(page, 'keikka_50')
        look('bag')
        page.tap('#tabs [data-tab=loadout]')
        page.tap('#pouch-list button')
        look('bag, something picked')
        choose(page, 'medic_18')
        page.tap('#tabs [data-tab=pack]')
        look('pack that opens')
        page.tap('#kits-btn')
        page.fill('#kit-name', 'A')
        page.keyboard.press('Enter')
        look('kits')
        t.none(f'controls fit a finger at {w} x {h}', small)
