"""Adding, coloring, mirroring, removing and undoing, on a phone and on a computer."""
from browser import DESKTOP, LIMIT_SAVED, PHONE, choose, pouches, saved


def run(t):
    phone(t)
    desktop(t)


def phone(t):
    page = t.open(**PHONE)

    def tab(name):
        if page.get_attribute('#app', 'data-tab') != name:
            page.click(f'#tabs [data-tab={name}]')

    for pack in ['kahakka_15', 'kahakka_25', 'niukka_20', 'jaakari_l']:
        choose(page, pack)
        before = len(pouches(page))
        tab('shelf')
        page.click('.card[data-type=zipped_gp_2x2]')
        t.ok(f'{pack}: tapping a pouch adds it', len(pouches(page)) == before + 1)
        page.click('#act-mirror')
        t.ok(f'{pack}: mirror adds a second', len(pouches(page)) == before + 2)
        page.click('#sel-colors button[data-key=m05]')
        t.ok(f'{pack}: the color changes', pouches(page)[-1]['color'] == 'm05')
        t.shot(page, pack)
        page.click('#act-remove')
        t.ok(f'{pack}: remove takes it off', len(pouches(page)) == before + 1)
        t.ok(f'{pack}: remove does not chatter', not page.evaluate("document.getElementById('toast').classList.contains('on')"))
        page.click('#undo')
        t.ok(f'{pack}: undo puts it back', len(pouches(page)) == before + 2)
        page.click('#redo')
        t.ok(f'{pack}: redo takes it off again', len(pouches(page)) == before + 1)

    tab('loadout')
    page.click('#carry summary')
    # The browser reports the opening a moment after it happens.
    page.wait_for_function(LIMIT_SAVED)
    t.ok('the carry-on limit is remembered', saved(page)['showLimit'] is True)
    page.fill('#lim-0', '500')
    page.fill('#lim-1', '500')
    page.fill('#lim-2', '500')
    page.press('#lim-2', 'Enter')
    t.ok('anything fits in a huge limit', 'Fits' in page.inner_text('#carry summary'))
    t.shot(page, 'loadout')

    choose(page, 'combat_belt')
    tab('pack')
    page.click('#belt-pad [data-key=none]')
    page.fill('#waist-num', '110')
    page.press('#waist-num', 'Enter')
    belt = saved(page)['loadouts']['combat_belt']
    t.ok('the belt takes a waist and a pad', (belt['waist'], belt['pad']) == (110, 'none'), belt)
    t.shot(page, 'belt')

    choose(page, 'varjelus')
    tab('pack')
    on_placard = len(pouches(page))
    page.click('#placard [data-key=none]')
    t.ok('pouches come off with the placard', on_placard > 0 and pouches(page) == [], pouches(page))
    page.click('#undo')
    t.ok('and go back on with it', len(pouches(page)) == on_placard)
    for name in ['sides', 'flap', 'pads']:
        page.check(f'#addon-{name}')
    worn = saved(page)['loadouts']['varjelus']
    t.ok('the add-ons go on', worn['sides'] and worn['flap'] and worn['pads'], worn)
    t.shot(page, 'addons')
    page.uncheck('#addon-flap')
    page.fill('#waist-num', '20')
    page.press('#waist-num', 'Enter')
    t.ok('the carrier stops at its smallest waist', saved(page)['loadouts']['varjelus']['waist'] == 85)
    t.shot(page, 'carrier')
    t.ok('nothing sticks out sideways', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))


def desktop(t):
    page = t.open(**DESKTOP)
    choose(page, 'kahakka_25')
    page.click('.card[data-type=zipped_gp_3x3]')
    t.ok('clicking a pouch adds it', len(pouches(page)) == 1)
    page.fill('[data-note]', 'Rain jacket')
    page.press('[data-note]', 'Enter')
    t.ok('a note is kept', pouches(page)[0]['note'] == 'Rain jacket')
    page.evaluate('window.painting = true')
    page.click('#photo')
    page.wait_for_selector('#picture[open]')
    page.wait_for_function("document.getElementById('picture-img').naturalWidth > 100")
    t.ok('taking a picture gives a picture', True)
    t.shot(page, 'desktop')
