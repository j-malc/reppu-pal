"""Trying every pack in every color does not pile up geometry or memory, and nothing redraws when idle."""
from browser import draw_shelf, tick
from visit import visit

PICK = "(id) => { const s = document.getElementById('pack-select'); s.value = id; s.dispatchEvent(new Event('change')); return document.getElementById('pack-colors').childElementCount; }"
COLOR = "(k) => document.getElementById('pack-colors').children[k].click()"
WAIST = "(v) => { const w = document.getElementById('waist'); w.value = v; w.dispatchEvent(new Event('input')); }"


def cycle(page):
    """Every pack in every color, each of them drawn."""
    for pack in page.evaluate("[...document.getElementById('pack-select').options].map((o) => o.value)"):
        colors = page.evaluate(PICK, pack)
        tick(page, 32)
        for k in range(colors):
            page.evaluate(COLOR, k)
            tick(page, 32)


def run(t):
    page = visit(t, viewport={'width': 420, 'height': 360})
    draw_shelf(page)
    tick(page, 1000)
    before = page.evaluate('R.info.render.frame')
    tick(page, 1500)
    t.ok('nothing is drawn when nothing happens', page.evaluate('R.info.render.frame') == before)

    devtools = page.context.new_cdp_session(page)

    def now():
        devtools.send('HeapProfiler.collectGarbage')
        heap = devtools.send('Runtime.getHeapUsage')
        return page.evaluate('R.info.memory.geometries'), round((heap['usedSize'] + heap.get('backingStorageSize', 0)) / 1e6)

    # The first rounds fill the caches. Once those have settled, another one must leave nothing behind.
    rounds = []
    while len(rounds) < 3 or (rounds[-1][0] != rounds[-2][0] and len(rounds) < 7):
        cycle(page)
        rounds.append(now())
    t.ok('geometry stops growing, in number', rounds[-1][0] == rounds[-2][0] < 400, rounds)
    t.ok('memory stops growing, in MB', rounds[-1][1] < 120 and rounds[-1][1] <= rounds[-2][1] * 1.05 + 2, rounds)
    page.evaluate(PICK, 'combat_belt')
    for waist in range(70, 120, 2):
        page.evaluate(WAIST, waist)
        tick(page, 32)
    t.ok('nor does the waist slider pile up belts', now()[0] < 400, now())
