"""Something missing gives a short message or a working app, never a blank page."""
import http.server
import io
import json
import re
import threading
import urllib.request

from browser import SHOTS, choose, draw_shelf, profile, saved, skip, tick
from visit import NOTICE, STARTED, TOAST, put, visit

SMALL = {'viewport': {'width': 1100, 'height': 600}}
POUCH = {'type': 'mag_1', 'color': 'black', 'face': 'front', 'col': 0, 'row': 0}
IMG = '<img src=x onerror=window.pwned=1>'
DAMAGED = {
    'a number': '5', 'text': '"x"',
    'the wrong kinds of things': json.dumps({'packId': 7, 'loadouts': 5, 'limit': 'abc', 'kits': 'abc', 'shelfColor': {}}),
    'built-in names': json.dumps({'packId': 'constructor', 'shelfColor': 'toString', 'loadouts': {'jaakari_s': {
        'packColor': 'constructor', 'patch': 'valueOf', 'pouches': [{**POUCH, 'type': 'constructor'}, {**POUCH, 'face': 'toString'}]}}}),
    'broken pouches': json.dumps({'loadouts': {'jaakari_m': None, 'jaakari_l': [], 'kantamus_40': {'pouches': 'x'}, 'jaakari_s': {
        'pouches': [None, 3, 'x', [], {}, {**POUCH, 'col': 'z', 'row': None, 'note': {}}, {**POUCH, 'note': IMG}]}}}),
    'a broken belt': json.dumps({'packId': 'combat_belt', 'loadouts': {'combat_belt': {
        'size': 'nope', 'waist': 'wide', 'pad': 1, 'harness': None, 'pouches': [{**POUCH, 'face': 'belt', 'col': 1e9}]}}}),
    'broken kits': json.dumps({'kits': [None, 1, {'name': 'a'}, {'name': 'b', 'packId': 'jaakari_s'}, {'name': 'c', 'packId': 'jaakari_s', 'loadout': {}},
                                        {'name': 5, 'packId': 'jaakari_s', 'loadout': {'pouches': 7}}, {'name': IMG, 'packId': 'jaakari_m', 'loadout': {'pouches': [POUCH]}}]}),
}


def run(t):
    not_starting(t)
    storage(t)
    graphics(t)
    frame(t)


def not_starting(t):
    no_webgl = 'const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : get.call(this, kind, ...a); };'
    old = lambda page: page.route(t.url, lambda r: r.fulfill(body=re.sub(r'<script type="importmap">.*?</script>', '', r.fetch().text(), flags=re.S), content_type='text/html'))
    blocked = lambda file: lambda page: page.route(f'**/{file}', lambda r: r.abort())
    for what, says, options in [
        ('no WebGL', 'WebGL', {'init': no_webgl}),
        ('main.js missing', 'did not load', {'route': blocked('src/main.js')}),
        ('another module missing', 'did not load', {'route': blocked('src/shapes.js')}),
        ('three.js missing', 'did not load', {'route': blocked('three.module.js')}),
        ('no import maps', 'newer browser', {'route': old}),
    ]:
        page = visit(t, broken=True, **options, **SMALL)
        t.ok(f'{what} is explained', says in page.evaluate(NOTICE), page.evaluate(NOTICE))
        t.shot(page, what.replace(' ', '-'))
        page.context.close()
    page = visit(t, broken=True, java_script_enabled=False, **SMALL)
    t.ok('no JavaScript is explained', 'JavaScript' in page.inner_text('body') and not page.is_visible('#app'))
    page.context.close()


def storage(t):
    for what, init in [('blocked', "Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('', 'SecurityError'); } });"),
                       ('full', "Storage.prototype.setItem = () => { throw new DOMException('', 'QuotaExceededError'); };")]:
        page = visit(t, init=init, **SMALL)
        n = page.locator('#pouch-list .item').count()
        page.locator('.card:not([hidden])').nth(2).click()
        t.ok(f'works with storage {what}', page.locator('#pouch-list .item').count() == n + 1)
        page.click('#kits-btn')
        page.fill('#kit-name', 'A')
        page.keyboard.press('Enter')
        t.ok(f'storage {what}: a kit works for now, and says it will not last', page.locator('#kit-list li').count() == 1 and 'until you close' in page.evaluate(TOAST))
        t.ok(f'storage {what}: the message is on top of the dialog', page.locator('dialog #toast').count() == 1)
    for what, text in DAMAGED.items():
        page = visit(t, init=put(text), **SMALL)
        page.click('#kits-btn')
        kits = page.locator('#kit-list .open')
        if kits.count():
            kits.first.click()
        else:
            page.keyboard.press('Escape')
        choose(page, 'niukka_20')
        t.ok(f'opens with {what} in storage', saved(page)['packId'] == 'niukka_20' and not page.evaluate('window.pwned') and page.evaluate(NOTICE) == '')


def graphics(t):
    """The graphics card taken away and given back, as phones do to pages in the background."""
    from PIL import Image, ImageChops
    page = visit(t, paint=True, **SMALL)
    draw_shelf(page)
    skip(page)
    look = lambda: Image.open(io.BytesIO(page.locator('#viewport').screenshot(animations='disabled'))).convert('RGB')
    before = look()
    # The browser says when it is done with either.
    page.evaluate("""() => {
      const canvas = document.querySelector('#viewport canvas');
      const card = canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      const after = (event, act) => new Promise((done) => { canvas.addEventListener(event, () => done(), { once: true }); act(); });
      window.lose = () => after('webglcontextlost', () => card.loseContext());
      window.restore = () => after('webglcontextrestored', () => card.restoreContext());
    }""")
    page.evaluate('lose()')
    tick(page, 500)
    page.evaluate('restore()')
    skip(page)
    after = look()
    change = ImageChops.difference(before, after)
    if not t.ok('the view comes back as it was', change.getbbox() is None, f'{change.getbbox()} differs by up to {max(high for _, high in change.getextrema())}'):
        # It has failed once on GitHub and passed when run again. The pictures show what differed.
        SHOTS.mkdir(exist_ok=True)
        before.save(SHOTS / 'failures-graphics-before.png')
        after.save(SHOTS / 'failures-graphics-after.png')
    page.evaluate('lose()')
    skip(page)
    t.ok('a view that stays away is explained', 'Reload' in page.evaluate(NOTICE))
    page.evaluate('restore()')
    tick(page)
    t.ok('and the message goes if it returns late', page.evaluate(NOTICE) == '')


def frame(t):
    """In a sandboxed frame: no storage, and no address of its own."""
    class Relay(http.server.BaseHTTPRequestHandler):
        # Such a frame only gets modules that any site may read.
        def do_GET(self):
            with urllib.request.urlopen(t.url + self.path.lstrip('/')) as r:
                body, kind = r.read(), r.headers['Content-Type']
            self.send_response(200)
            self.send_header('Content-Type', kind)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass
    relay = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Relay)
    threading.Thread(target=relay.serve_forever, daemon=True).start()
    context = profile(t.browser, viewport={'width': 1220, 'height': 720})
    t.contexts.append(context)
    page = context.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    page.set_content(f'<iframe sandbox="allow-scripts" style="width:1200px;height:700px" src="http://127.0.0.1:{relay.server_port}/"></iframe>')
    f = page.frames[1]
    f.wait_for_function(STARTED)
    tick(page)
    n = f.locator('#pouch-list .item').count()
    f.locator('.card:not([hidden])').nth(2).click()
    t.ok('works in a sandboxed frame', f.locator('#pouch-list .item').count() == n + 1)
    f.click('#copy-list')
    f.wait_for_function(f"document.getElementById('copy-list').textContent === 'Copied' || ({TOAST}).includes('blocked')")
    t.ok('copying there works or says it was blocked', True)
    f.click('#kits-btn')
    public = f.evaluate("document.querySelector('meta[property=\"og:image\"]').content.startsWith('https:')")
    t.ok('it offers a link only once there is a public address', f.is_visible('#share-link') == public)
    relay.shutdown()
