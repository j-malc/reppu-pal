"""Hook-backed gear: duffels open to show it, and it sticks to loop, turns, moves and comes off. Also dragging
onto hip and chest packs."""
from browser import DESKTOP, PHONE, choose, find_pouch, pouches, saved, skip, spots, tick
from visit import shown, visit

# Pairs of pouches on one side of the pack that lie over each other, by the app's own outlines of them.
OVER = """async () => {
  const [S, L] = await Promise.all(['store', 'layout'].map((m) => import(`./src/${m}.js`)));
  const at = S.loadout().pouches.map((p) => ({ face: p.face, ...L.pouchRect(S.pack(), p) }));
  const over = (a, b) => a.face === b.face && Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 0.05 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.05;
  return at.flatMap((a, i) => at.slice(0, i).filter((b) => over(a, b)).map((b) => [a, b]));
}"""


def run(t):
    phone(t)
    packing(t)
    desktop(t)
    small_packs(t)
    link(t)


def bag(page):
    s = saved(page)
    return s['loadouts'][s['packId']]


def place(p):
    return p['face'], p['col'], p['row'], p.get('turn', False)


def drag(page, start, end, shot=None):
    (x0, y0), (x1, y1) = start, end
    page.mouse.move(x0, y0)
    page.mouse.down()
    for k in range(1, 9):
        page.mouse.move(x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8)
        tick(page, 16)
    if shot:
        shot()
    page.mouse.up()
    skip(page, 1000)


def phone(t):
    page = t.open(**PHONE)

    def tab(name):
        if page.get_attribute('#app', 'data-tab') != name:
            page.click(f'#tabs [data-tab={name}]')

    choose(page, 'keikka_30')
    t.ok('a Keikka 30 starts closed', not page.evaluate("document.getElementById('open-lid').checked"))
    # The handles over the lid count as part of it.
    box = page.locator('#viewport canvas').bounding_box()
    middle = box['x'] + box['width'] / 2
    down = iter(range(int(box['y'] + box['height'] * 0.3), int(box['y'] + box['height'] * 0.6), 12))
    while not bag(page)['lid']:
        page.touchscreen.tap(middle, next(down))
        skip(page, 1000)
    t.ok('tapping the lid opens it', bag(page) | {'pouches': 0} == bag(page) | {'pouches': 0, 'lid': True, 'door': False}, bag(page))
    page.click('#undo')
    t.ok('and undo shuts it', not bag(page)['lid'])

    measures = lambda: page.evaluate("document.querySelector('#totals').textContent").split('Size')[1]
    size = measures()
    tab('shelf')
    names = page.evaluate("[...document.querySelectorAll('.card:not([hidden])')].map((c) => c.dataset.type)")
    t.ok('only hook-backed gear is offered for a duffel', len(names) == 6 and all(n.startswith(('trinket_', 'organizer_')) for n in names), names)
    page.click('.card[data-type=trinket_10x15]')
    skip(page, 1000)
    got = pouches(page)
    t.ok('a trinket pouch opens the lid and goes inside', bag(page)['lid'] and [(p['face'], p['color']) for p in got] == [('lid_in', 'orange')], bag(page))
    page.click('#act-mirror')
    t.ok('mirror puts another on the other side', len(pouches(page)) == 2 and pouches(page)[1]['row'] == got[0]['row'] and not page.is_visible('#act-mirror'), pouches(page))
    before = place(pouches(page)[1])
    page.click('#act-turn')
    t.ok('turn lays it on its side', pouches(page)[1].get('turn') is True and page.get_attribute('#act-turn', 'aria-pressed') == 'true', pouches(page))
    page.click('#act-turn')
    t.ok('and back to where it was', place(pouches(page)[1]) == before, pouches(page))
    page.click('#sel-colors [data-key=green]')
    page.click('.card[data-type=organizer_x2]')
    t.ok('organizers come in black only, so there is nothing to choose', pouches(page)[2]['color'] == 'black' and not page.is_visible('#sel-colors'))
    page.click('.card[data-type=trinket_10x15]')
    t.ok('the next trinket pouch comes in the last color picked for one', pouches(page)[3]['color'] == 'green', pouches(page))
    t.shot(page, 'lid')
    while page.evaluate("document.getElementById('toast').textContent") != 'No room':
        page.click('.card[data-type=trinket_10x15]')
        tick(page)
    t.ok('and only what is on the outside makes the bag bigger', {p['face'] for p in pouches(page)} == {'lid_in', 'door', 'front', 'right'} and measures() != size, measures())
    t.none('it fills up without anything on top of anything else', page.evaluate(OVER))
    t.shot(page, 'full')

    # Takes off what is outside, then picks something inside. The last one added is still picked.
    page.click('#act-remove')
    tab('loadout')
    page.locator('#pouch-list .item button').last.click()
    page.click('#act-remove')
    t.ok('without that it measures what it did empty', measures() == size, (measures(), size))
    page.locator('#pouch-list .item button').first.click()
    tab('pack')
    held = len(pouches(page))
    page.uncheck('#open-lid')
    t.ok('shutting the lid keeps what is in it, and lets go of it', len(pouches(page)) == held and not page.is_visible('#actions'))
    tab('loadout')
    page.locator('#pouch-list .item button').first.click()
    t.ok('picking something from the list opens the lid on it', bag(page)['lid'] and page.is_visible('#actions'))
    page.click('#undo')
    t.ok('undo shuts it again, and lets go', not bag(page)['lid'] and not page.is_visible('#actions'))
    tab('pack')
    patch = page.locator('#patches button').nth(2)
    patch.click()
    t.ok('picking a patch shows it, with the zipped pouch shut', not bag(page)['door'] and bag(page)['patch'] == patch.get_attribute('data-key'), bag(page))


def packing(t):
    """Where taps put things, as someone would pack a lid: in rows, along the strips, in what is open."""
    page = t.open(**DESKTOP)
    choose(page, 'keikka_80')
    page.uncheck('#open-door')
    for _ in range(12):
        page.click('.card[data-type=trinket_10x15]')
    got = pouches(page)
    rows = sorted({p['row'] for p in got})
    t.ok('twelve small ones fill the lid of an 80 in straight rows', {p['face'] for p in got} == {'lid_in'} and [sum(p['row'] == r for p in got) for r in rows] == [3, 3, 3, 3], got)
    t.shot(page, 'rows')

    choose(page, 'keikka_30')
    page.check('#open-door')
    page.click('.card[data-type=trinket_10x15]')
    t.ok('with only the zipped pouch open, things go in there', not bag(page)['lid'] and pouches(page)[0]['face'] == 'door', bag(page))
    page.check('#open-lid')
    page.uncheck('#open-door')
    for _ in range(3):
        page.click('.card[data-type=organizer_x4]')
    t.ok('organizers lie along the strips', all(p.get('turn') for p in pouches(page)[1:3]), pouches(page))
    t.none('nothing is on top of anything else', page.evaluate(OVER))
    t.shot(page, 'strips')


def desktop(t):
    page = t.open(**DESKTOP)
    choose(page, 'keikka_30')
    box = page.locator('#viewport').bounding_box()
    shelf = (100, box['y'] + 300)
    shot = lambda name: lambda: t.shot(page, name)

    def card(kind):
        c = page.locator(f'.card[data-type={kind}]')
        c.scroll_into_view_if_needed()
        c = c.bounding_box()
        return c['x'] + 40, c['y'] + 40

    # What opens, from the top down: the lid, then the zipped pouch.
    opens = spots(page, 'pointer')
    lid, door = opens[len([p for p in opens if p[1] == opens[0][1]]) // 2], opens[-1]
    page.mouse.click(*door)
    skip(page, 1000)
    t.ok('a click on the zipped pouch opens it', bag(page)['door'] and not bag(page)['lid'], bag(page))
    page.keyboard.press('Control+z')
    skip(page, 1000)

    x, y = card('trinket_15x20')
    drag(page, (x, y), (x, y + 60))
    t.ok('dropped back on the shelf, nothing is added and nothing opens', pouches(page) == [] and not bag(page)['lid'], bag(page))
    drag(page, (x, y), lid, shot('dragging'))
    got = pouches(page)
    if not t.ok('dragged over a shut lid, that opens and it lands inside', [p['face'] for p in got] == ['lid_in'] and bag(page)['lid'], got):
        return
    was = place(got[0])
    x, y = find_pouch(page)
    drag(page, (x, y), (x, y + 60))
    now = place(pouches(page)[0])
    t.ok('dragging moves it by the centimetre', now != was and now[0] == 'lid_in', now)
    page.keyboard.press('t')
    t.ok('T turns it', place(pouches(page)[0])[3] != now[3])
    page.keyboard.press('Control+z')
    t.ok('and undo turns it back', place(pouches(page)[0]) == now, pouches(page))
    for _ in range(3):
        page.keyboard.press('ArrowUp')
    t.ok('arrow keys move it', pouches(page)[0]['row'] == now[2] - 3, pouches(page)[0])
    page.keyboard.press('Control+z')
    t.ok('and a run of them is one step to undo', place(pouches(page)[0]) == now, pouches(page)[0])

    # One dragged onto the other, or walked into it, stays beside it.
    page.click('.card[data-type=trinket_10x15]')
    skip(page, 1000)
    x, y = find_pouch(page)
    page.keyboard.press('Escape')
    both = spots(page, 'grab')
    drag(page, both[0], both[-1])
    t.none('one dragged onto another ends up beside it', page.evaluate(OVER))
    for key in ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'] * 3:
        page.keyboard.press(key)
    t.none('and so does one walked into it', page.evaluate(OVER))
    page.check('#open-lid')
    page.keyboard.press('Escape')
    page.keyboard.press('Control+z')
    t.ok('the keyboard still works after ticking a box', len(pouches(page)) == 2)

    while pouches(page):
        n = len(pouches(page))
        drag(page, find_pouch(page), shelf)
        if not t.ok('dragging one off the bag removes it', len(pouches(page)) == n - 1, pouches(page)):
            return


def small_packs(t):
    page = t.open(**DESKTOP)
    box = page.locator('#viewport').bounding_box()
    middle = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    for pack in ['kukkaro', 'suur_kukkaro', 'rintamus']:
        choose(page, pack)
        for k in range(4):
            page.click('.card[data-type=multitool_pouch]')
        faces = [p['face'] for p in pouches(page)]
        t.ok(f'{pack}: small pouches go on both sides and underneath, and no more', len(set(faces)) == len(faces) == 3 and 'bottom' in faces, faces)
        t.ok(f'{pack}: and are nothing to warn about', page.locator('#problems li').count() == 0)
        skip(page, 1000)
        t.shot(page, pack)
        page.keyboard.press('7')
        skip(page, 1000)
        t.shot(page, pack + '-under')
        t.ok(f'{pack}: what does not go on it is not offered', page.locator('.card:not([hidden])').count() == 2)

    # An Askare has two channels on both sides of its loop field, and on its own two sides.
    choose(page, 'askare_7')
    for k in range(5):
        page.click('.card[data-type=zipped_gp_2x2]')
    faces = [p['face'] for p in pouches(page)]
    t.ok('askare_7: a small pouch goes on every side of it, and no more', sorted(faces) == ['left', 'pals_left', 'pals_right', 'right'], faces)
    t.ok('askare_7: those on its front hang from one row, whose straps they fill', page.evaluate("async () => { const [L, s] = await Promise.all([import('./src/layout.js'), import('./src/store.js')]); return s.loadout().pouches.filter((p) => p.face.startsWith('pals')).every((p) => L.cells(s.pack(), p).length === 2); }"))
    t.none('askare_7: and they are nothing to warn about', page.locator('#problems li').all_inner_texts())
    skip(page, 1000)
    t.shot(page, 'askare_7')

    # A chest pack's two channels are side by side on its front.
    choose(page, 'rintamus')
    while pouches(page):
        page.locator('#pouch-list .item button').first.click()
        page.keyboard.press('Delete')
    page.keyboard.press('2')
    skip(page, 1000)
    c = page.locator('.card[data-type=multitool_pouch]').bounding_box()
    for side, dx in [('pals_left', -130), ('pals_right', 130)]:
        drag(page, (c['x'] + 40, c['y'] + 40), (middle[0] + dx, middle[1] + 120), lambda: t.shot(page, side))
        t.ok(f'rintamus: a pouch dragged to that side lands there ({side})', pouches(page)[-1]['face'] == side, pouches(page))


def link(t):
    """Opening a lid in someone else's bag is only looking."""
    page = visit(t, '#v1/keikka-50.black.none.false.false/trinket-15x20.orange.lid-in.0.3.t/organizer-x2.black.door.2.1')
    pack, lo = shown(page)
    t.ok('a link brings a duffel with what is stuck inside', pack == 'keikka_50' and [p['type'] for p in lo['pouches']] == ['trinket_15x20', 'organizer_x2'] and lo['pouches'][0].get('turn') is True and not lo['lid'], lo)
    page.locator('#pouch-list .item button').first.click()
    t.ok('looking inside opens it', shown(page)[1]['lid'] is True)
    t.ok('and is no change to the link', '#v1/' in page.url and saved(page)['kits'] == [] and saved(page)['loadouts']['keikka_50']['pouches'] != lo['pouches'], page.url)
    page = visit(t, '#v1/keikka-80.green.none.true.true/trinket-10x15.orange.lid-in.3.3.t/trinket-10x15.orange.lid-in.3.3.t')
    t.none('two in one place are moved apart', page.evaluate(OVER))
    # The corner of a Hatka is counted twice where it meets the front: a link can't put two things there.
    page = visit(t, '#v2/hatka-12.black.under.none/mag-ot-pistol.black.front.5.3/mag-ot-pistol.black.corner-right.0.4')
    lo = shown(page)[1]
    t.ok('nor on webbing that goes by two names', len(lo['pouches']) == 2 and (lo['pouches'][1]['face'], lo['pouches'][1]['col'], lo['pouches'][1]['row']) != ('corner_right', 0, 4), lo)
    t.none('which gives no error', [s for s in page.locator('#problems li').all_inner_texts() if 'same webbing' in s])
