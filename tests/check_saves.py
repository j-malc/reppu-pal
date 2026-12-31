"""Kits and loadouts survive a reload, and old or damaged saves still open."""
import json

from browser import choose, pouches, saved, tick


def run(t):
    page = t.open()
    choose(page, 'kantamus_40')
    page.click('.card[data-type=zipped_gp_2x2]')
    before = pouches(page)
    page.click('#kits-btn')
    page.fill('#kit-name', 'Weekend')
    page.keyboard.press('Enter')
    t.ok('a kit is saved', page.locator('#kit-list li').count() == 1)
    page.click('#reset')
    t.ok('reset goes back to the default', len(pouches(page)) == 1)
    page.reload()
    tick(page)
    t.ok('the pack is still chosen after a reload', page.input_value('#pack-select') == 'kantamus_40')
    page.click('#kits-btn')
    page.click('#kit-list .open')
    spots = [(p['type'], p['face'], p['col'], p['row']) for p in pouches(page)]
    t.ok('opening the kit brings the pouches back', spots == [(p['type'], p['face'], p['col'], p['row']) for p in before], spots)
    page.click('#kits-btn')
    page.click('#kit-list .danger')
    page.click('#kit-list .danger')
    t.ok('deleting the kit takes two taps and removes it', saved(page)['kits'] == [])

    # Colors get renamed, gear goes and webbing counts get corrected between versions.
    old = {'packId': 'jaakari_s', 'showGrid': True, 'loadouts': {'jaakari_s': {'packColor': 'coyote', 'pouches': [
        {'type': 'zipped_gp_3x3', 'color': 'coyote', 'face': 'front', 'col': 0, 'row': 0},
        {'type': 'zipped_gp_3x3', 'color': 'black', 'face': 'front', 'col': 1, 'row': 0},
        {'type': 'zipped_gp_3x3', 'color': 'black', 'face': 'front', 'col': 99, 'row': 99},
        {'type': 'no_longer_made', 'color': 'black', 'face': 'front', 'col': 0, 'row': 0},
        {'type': 'zipped_gp_2x2', 'color': 'black', 'face': 'no_such_face', 'col': 0, 'row': 0}]}}}
    page = t.open(saved=json.dumps(old))
    page.click('#undo', force=True)  # Nothing to undo; must do no harm.
    page.click('.card[data-type=multitool_pouch]')
    lo = saved(page)['loadouts']['jaakari_s']
    t.ok('an old save keeps its pack color under the new name', lo['packColor'] == 'brown', lo['packColor'])
    t.ok('gear that is gone is left out', [p['type'] for p in lo['pouches']] == ['zipped_gp_3x3'] * 3 + ['multitool_pouch'], lo['pouches'])
    places = [(p['face'], p['col'], p['row']) for p in lo['pouches']]
    t.ok('crowded pouches move apart', len(set(places)) == len(places) and places[1] != ('front', 1, 0), places)

    # Saves from before the front of the Jääkäri L got its missing columns, which then stay put.
    old = {'packId': 'jaakari_l', 'loadouts': {'jaakari_l': {'pouches': [{'type': 'zipped_gp_3x3', 'color': 'black', 'face': 'front', 'col': 0, 'row': 0}]}},
           'kits': [{'name': 'Old L', 'packId': 'jaakari_l', 'loadout': {'pouches': [{'type': 'zipped_gp_3x3', 'color': 'black', 'face': 'front', 'col': 3, 'row': 0}]}}]}
    page = t.open(saved=json.dumps(old))
    page.click('#pack-colors [data-key=brown]')
    for when in ['at first', 'after a reload']:
        s = saved(page)
        cols = [lo['pouches'][0]['col'] for lo in [s['loadouts']['jaakari_l'], s['kits'][0]['loadout']]]
        t.ok(f'a Jääkäri L from before keeps its pouches in place, {when}', cols == [1, 4], cols)
        page.reload()
        tick(page)
        page.click('#pack-colors [data-key=green]')

    # Saves from before the app was renamed.
    page = t.open()
    page.evaluate("([key, text]) => { localStorage.clear(); localStorage.setItem(key, text); }", ['savotta-pal:v2', json.dumps(
        {'packId': 'niukka_20', 'kits': [{'name': 'Old kit', 'packId': 'niukka_20', 'loadout': {}}]})])
    page.reload()
    tick(page)
    page.click('#kits-btn')
    t.ok('kits saved under the old app name are still there', 'Old kit' in page.inner_text('#kit-list'))

    for what, text in [('text that is not data', '{"packId":'), ('an empty save', '{}'), ('a list', '[]'), ('null', 'null'),
                       ('an unknown pack', '{"packId":"gone","kits":[{"name":"x","packId":"gone","loadout":{}}]}')]:
        page = t.open(saved=text)
        t.ok(f'opens with {what} in storage', page.input_value('#pack-select') in page.evaluate(
            "[...document.querySelectorAll('#pack-select option')].map((o) => o.value)"))
        choose(page, 'niukka_20')
        t.ok(f'and saves over {what}', saved(page)['packId'] == 'niukka_20')
