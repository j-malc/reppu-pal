"""Takes the pictures that come with the app again: preview.jpg, which link previews show, and docs-img/app.jpg for the
README. Run it after changing how something looks.

    python3 tests/pictures.py
"""
import base64
import json

from playwright.sync_api import sync_playwright

from browser import ROOT, Run, choose, draw_shelf, find_pouch, launch, saved, serve, skip

PREVIEW = (1200, 630)
# The pack stands right of the middle, so the page is made wider than the picture and cut off.
WIDE = 1740


def loaded(run, pack, change, **device):
    """The app with this pack open and these changes to its default loadout."""
    page = run.open(**device)
    choose(page, pack)
    state = saved(page)
    state['loadouts'][pack] = {**state['loadouts'][pack], **change}
    page = run.open(saved=json.dumps(state), **device)
    draw_shelf(page)
    skip(page, 1500)
    return page


def pouch(kind, color, face, col, row):
    return {'type': kind, 'color': color, 'face': face, 'col': col, 'row': row}


def as_url(png):
    return 'data:image/png;base64,' + base64.b64encode(png).decode()


with serve() as url, sync_playwright() as p:
    run = Run(launch(p), url, 'pictures', paint=True)
    page = loaded(run, 'jaakari_xl', {'packColor': 'brown', 'patch': None, 'pouches': [
        pouch('lidded_gp_3x4', 'brown', 'front', 0, 0),
        pouch('lidded_gp_3x4', 'brown', 'front', 4, 0),
        pouch('zipped_gp_3x3', 'brown', 'front', 0, 5),
        pouch('side_pouch_8l', 'brown', 'left', 1, 0),
        pouch('side_pouch_8l', 'brown', 'right', 0, 0),
    ]}, viewport={'width': WIDE, 'height': PREVIEW[1]})
    page.add_style_tag(content='''
        body > :not(#app):not(#title), #app > :not(#viewport), #viewport > :not(canvas) { display: none !important; }
        #viewport { position: fixed !important; inset: 0 !important; }
        #title { position: fixed; z-index: 9; left: 72px; bottom: 62px; color: #161714; font: 800 78px/0.98 Montserrat; }
        #title p { margin: 26px 0 0; font: 500 27px/1.2 Montserrat; }
    ''')
    page.evaluate("document.body.insertAdjacentHTML('beforeend', '<div id=\"title\">REPPU<br>PAL<p>Unofficial, for Savotta gear</p></div>')")
    skip(page, 1500)
    page.mouse.move(WIDE / 2, PREVIEW[1] / 2)
    page.mouse.wheel(0, -137)
    skip(page, 1500)
    page.screenshot(path=str(ROOT / 'preview.jpg'), type='jpeg', quality=86, clip={'x': 0, 'y': 0, 'width': PREVIEW[0], 'height': PREVIEW[1]})

    computer = loaded(run, 'keikka_50', {}, viewport={'width': 1440, 'height': 900}).screenshot()
    phone = loaded(run, 'kahakka_25', {'pouches': [
        pouch('zipped_gp_2x2', 'm05', 'front', 0, 0),
        pouch('zipped_gp_2x2', 'm05', 'front', 4, 0),
    ]}, viewport={'width': 412, 'height': 846}, has_touch=True, is_mobile=True, device_scale_factor=2)
    phone.locator('#tabs button', has_text='Add').click()
    skip(phone, 1500)
    phone.mouse.click(*find_pouch(phone))
    skip(phone, 1500)
    phone = phone.screenshot()
    both = run.browser.new_page(viewport={'width': 1440 + 24 + 438, 'height': 900})
    both.set_content(f'<body style="margin:0;display:flex;gap:24px;background:#fff"><img src="{as_url(computer)}" height="900"><img src="{as_url(phone)}" height="900">')
    both.screenshot(path=str(ROOT / 'docs-img' / 'app.jpg'), type='jpeg', quality=86)
    run.browser.close()
