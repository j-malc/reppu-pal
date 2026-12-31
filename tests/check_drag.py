"""Dragging pouches with a mouse, and moving them with the keyboard."""
from browser import choose, find_pouch, pouches, skip, tick


def run(t):
    page = t.open()

    def drag(start, end, shot=None):
        (x0, y0), (x1, y1) = start, end
        page.mouse.move(x0, y0)
        page.mouse.down()
        for k in range(1, 9):
            page.mouse.move(x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8)
            tick(page, 16)
        if shot:
            t.shot(page, shot)
        page.mouse.up()
        tick(page)

    def card(kind):
        c = page.locator(f'.card[data-type={kind}]')
        c.scroll_into_view_if_needed()
        box = c.bounding_box()
        return box['x'] + 40, box['y'] + 40

    def view(key):
        page.keyboard.press(key)
        skip(page)

    box = page.locator('#viewport').bounding_box()
    middle = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    shelf = (100, box['y'] + 300)

    for pack in ['kahakka_25', 'kahakka_15']:
        choose(page, pack)
        view('2')
        drag(card('zipped_gp_3x3'), middle, pack)
        got = pouches(page)
        if not t.ok(f'{pack}: a pouch dropped on the front stays there', [p['face'] for p in got] == ['front'], got):
            continue

        # With the keyboard, one column over and back.
        col = got[0]['col']
        way, back = ('ArrowLeft', 'ArrowRight') if col > 0 else ('ArrowRight', 'ArrowLeft')
        page.keyboard.press(way)
        t.ok(f'{pack}: an arrow key moves it one column', abs(pouches(page)[0]['col'] - col) == 1)
        page.keyboard.press(back)
        t.ok(f'{pack}: the other one moves it back', pouches(page)[0]['col'] == col)
        page.keyboard.press('Escape')

        x, y = find_pouch(page)
        drag((x, y), (x + (60 if col == 0 else -60), y))
        t.ok(f'{pack}: dragging moves it along the webbing', pouches(page)[0]['col'] != col, pouches(page))

        drag(find_pouch(page), shelf, pack + '-off')
        t.ok(f'{pack}: dragging it off the pack removes it', pouches(page) == [], pouches(page))
        page.keyboard.press('Control+z')
        t.ok(f'{pack}: and undo puts it back', len(pouches(page)) == 1)

    # The side pockets of a Kahakka 25L take side pouches up to 6 L, one each.
    choose(page, 'kahakka_25')
    while pouches(page):
        page.locator('#pouch-list .item button').first.click()
        page.keyboard.press('Delete')
    view('4')
    drag(card('zipped_gp_3x3'), middle)
    t.ok('nothing else goes in a side pocket', all(p['face'] not in ('left', 'right') for p in pouches(page)), pouches(page))
    if pouches(page):
        page.keyboard.press('Delete')
    view('4')
    drag(card('side_pouch_6l'), middle, 'side-pocket')
    t.ok('a side pouch goes in a side pocket', [p['face'] for p in pouches(page)] == ['right'], pouches(page))
    page.keyboard.press('m')
    t.ok('and mirrors into the other one', [(p['face'], p['col']) for p in pouches(page)] == [('right', 0), ('left', 0)], pouches(page))
    page.click('#act-pocket')
    t.ok('the button takes it outside, under the straps', pouches(page)[1]['col'] == 1 and page.inner_text('#act-pocket') == 'Inside', pouches(page))
    t.shot(page, 'outside-pocket')
    page.keyboard.press('o')
    t.ok('and O puts it back in', pouches(page)[1]['col'] == 0, pouches(page))
    page.click('.card[data-type=side_pouch_4l]')
    t.ok('a third one goes elsewhere', pouches(page)[-1]['face'] == 'front', pouches(page))
    t.none('with pouches in both pockets there is nothing to warn about', page.locator('#problems li').all_inner_texts())

    # A Hatka by itself has webbing low on its front and sides, and nothing for gear that clips to straps.
    choose(page, 'kahakka_15')
    while pouches(page):
        page.locator('#pouch-list .item button').first.click()
        page.keyboard.press('Delete')
    page.click('.card[data-type=side_pouch_4l]')
    t.ok('on a Kahakka 15L a side pouch goes outside, with no choice', [(p['face'], p['col']) for p in pouches(page)] == [('left', 1)] and not page.is_visible('#act-pocket'), pouches(page))
    view('4')
    drag(card('zipped_gp_3x4'), middle)
    t.ok('a tall pouch can be strapped on too', [(p['face'], p['col']) for p in pouches(page)][-1] == ('right', 1), pouches(page))
    t.ok('with a warning that it can slide', 'slide down' in page.inner_text('#problems'), page.inner_text('#problems'))

    choose(page, 'hatka_12')
    t.ok('nothing clips to a Hatka', not page.is_visible('.card[data-type=askare]') and not page.is_visible('.card[data-type=hatka_12l]'))
    page.click('.card[data-type=horizontal_1l]')
    t.ok('a tapped pouch goes where two rows hold it', [(p['face'], p['row']) for p in pouches(page)] == [('front', 3)], pouches(page))
    t.none('and that gives no warning', page.locator('#problems li').all_inner_texts())
    view('4')
    drag(card('mag_ot_pistol'), (middle[0] - 30, box['y'] + box['height'] * 0.72))
    t.ok('a small pouch goes on its side', [p['face'] for p in pouches(page)] == ['front', 'right'], pouches(page))
    t.shot(page, 'hatka')
    # Beside the loop field, where both upper rows can be used.
    view('1')
    drag(card('zipped_gp_2x2'), (middle[0] + 105, middle[1] - 55), 'hatka-corner')
    got = pouches(page)
    t.ok('one goes around the corner beside the loop field', [(p['face'], p['row']) for p in got][2:] == [('corner_right', 0)], got)
    t.none('held by two rows, and in nobody\'s way', [s for s in page.locator('#problems li').all_inner_texts() if 'GP 2x2' in s])
    page.click('#act-mirror')
    t.ok('and mirrors to the other corner', [(p['face'], p['row']) for p in pouches(page)][3:] == [('corner_left', 0)], pouches(page))

    choose(page, 'niukka_20')
    drag(card('zipped_gp_3x3'), shelf)
    t.ok('a pouch dropped back on the shelf is not added', pouches(page) == [])
    view('7')
    drag(card('zipped_gp_3x3'), middle, 'underneath')
    t.ok('a pouch goes underneath a Niukka', [p['face'] for p in pouches(page)] == ['bottom'], pouches(page))

    choose(page, 'combat_belt')
    before = len(pouches(page))
    page.click('.card[data-type=mag_1]')
    t.ok('a pouch goes on a belt', len(pouches(page)) == before + 1)
    page.keyboard.press('Delete')
    t.ok('the Delete key takes it off', len(pouches(page)) == before)

    # The groin flap's webbing runs up and down: pouches lie on their side, and left is one strip over.
    choose(page, 'varjelus')
    page.check('#addon-flap')
    page.locator('#addon-flap').blur()
    view('2')
    worn = len(pouches(page))
    drag(card('mag_ot_pistol'), (middle[0], box['y'] + box['height'] * 0.64), 'groin-flap')
    got = pouches(page)
    if t.ok('a pouch goes on the groin flap', len(got) == worn + 1 and got[-1]['face'] == 'flap', got):
        row = got[-1]['row']
        page.keyboard.press('ArrowLeft')
        t.ok('an arrow key moves it one strip over', pouches(page)[-1]['row'] == row + 1, pouches(page)[-1])
        page.uncheck('#addon-flap')
        t.ok('and it comes off with the flap', len(pouches(page)) == worn, pouches(page))
