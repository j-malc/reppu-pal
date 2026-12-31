"""With a finger, only the selected pouch drags; any other swipe turns the pack."""
from browser import PHONE, choose, find_pouch, look, pouches, skip, tick


def run(t):
    page = t.open(**PHONE)
    touch = page.context.new_cdp_session(page)

    def swipe(start, dx):
        x, y = start
        touch.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for k in range(1, 11):
            touch.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + dx * k / 10, 'y': y}]})
            tick(page, 16)
        touch.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        # The pack coasts a little after a swipe.
        tick(page, 600)

    def view():
        look(page)
        return page.locator('#viewport').screenshot(animations='disabled')

    choose(page, 'kahakka_15')
    page.click('#tabs [data-tab=shelf]')
    page.tap('.card[data-type=zipped_gp_2x2]')
    page.click('#tabs [data-tab=shelf]')  # Closes the sheet over the pack.
    skip(page)
    start = pouches(page)
    t.ok('a tap on the shelf adds a pouch', len(start) == 1)
    at = find_pouch(page)

    swipe(at, 70)
    moved = pouches(page)
    t.ok('swiping the selected pouch moves it', len(moved) == 1 and moved[0]['col'] != start[0]['col'], moved)
    t.shot(page, 'moved')

    # Tapping the empty corner lets go of it.
    box = page.locator('#viewport canvas').bounding_box()
    page.touchscreen.tap(box['x'] + 12, box['y'] + 12)
    page.wait_for_function("document.getElementById('actions').hidden")
    skip(page)
    at = find_pouch(page)
    before = view()
    swipe(at, 70)
    t.ok('swiping one that is not selected leaves it where it was', pouches(page) == moved, pouches(page))
    t.ok('and turns the pack instead', view() != before)
    t.shot(page, 'turned')
