"""What every check needs: a web server, a browser, and a record of what passed and failed.

No result depends on how fast the machine is. The page's clock is stopped, and its timers, animations
and frames only run when a check moves the clock on, with tick() or skip(). What the browser does by
itself, like filling the clipboard, is waited for by its effect, for as long as it takes. So a check
that waits for something that never comes hangs, and the last line printed says which one it is.

Without a graphics card, painting a frame takes over ten times as long as working out what is in it. So frames of
the main view are worked out but not painted, except where a check looks at the picture: see look() and shot().
"""
import contextlib
import functools
import http.server
import json
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'shots'
# Served from a folder, as on GitHub Pages, so a path that only works from the top of a site fails.
FOLDER = '/reppu-pal'

PHONE = {'viewport': {'width': 390, 'height': 844}, 'has_touch': True, 'is_mobile': True}
DESKTOP = {'viewport': {'width': 1440, 'height': 860}}

STORE = 'reppu-pal:v1'


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can have .js registered as plain text, which browsers refuse to run as a module.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def do_GET(self):
        if not self.path.startswith(FOLDER + '/'):
            self.send_error(404)
            return
        self.path = self.path[len(FOLDER):]
        super().do_GET()

    def log_message(self, *args):
        pass


# three.js announces each renderer to its dev tools, which is how a check gets hold of it, as window.R. The main view is
# the only one with a camera that makes room for a toolbar. Shelf pictures and lighting are always painted.
UNPAINTED = """(() => {
  window.painting = PAINT;
  let skipping = false;
  window.__THREE_DEVTOOLS__ = new EventTarget();
  __THREE_DEVTOOLS__.addEventListener('observe', ({ detail: r }) => {
    if (!r.info) return;
    window.R = r;
    const render = r.render;
    r.render = (scene, camera) => {
      if (!camera.view?.enabled) return render.call(r, scene, camera);
      window.paintFrame = () => render.call(r, scene, camera);
      skipping = !window.painting;
      try { render.call(r, scene, camera); } finally { skipping = false; }
    };
  });
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer']) {
    const call = gl[name];
    gl[name] = function (...args) { if (!skipping) call.apply(this, args); };
  }
})();"""


def look(page):
    """Paints the frame that is on show, for a screenshot."""
    page.evaluate('window.paintFrame?.()')


def profile(browser, paint=False, **options):
    """A fresh browser profile with its clock stopped, and no limit on how long anything may take."""
    context = browser.new_context(**options)
    context.add_init_script(UNPAINTED.replace('PAINT', json.dumps(paint)))
    context.set_default_timeout(0)
    context.clock.install(time=0)
    context.clock.pause_at(1000)
    return context


def tick(page, ms=50):
    """Lets this much time pass on the page, drawing every frame of it."""
    page.clock.run_for(ms)


def skip(page, ms=5000):
    """Lets time pass without drawing the frames in between, as if the computer had been asleep."""
    page.clock.fast_forward(ms)
    tick(page)


def draw_shelf(page):
    """Runs the page until every pouch on the shelf has its picture. They are drawn one a frame."""
    while page.evaluate("[...document.querySelectorAll('.card:not([hidden]) img')].some((i) => !i.src)"):
        tick(page)


@contextlib.contextmanager
def serve():
    """Serves the repo on a free port and gives the app's address."""
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f'http://127.0.0.1:{server.server_port}{FOLDER}/'
    finally:
        server.shutdown()
        server.server_close()


def launch(playwright):
    # Draws in software, so no graphics card is needed.
    return playwright.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])


class Run:
    """One check's results, and the pages it opened."""

    def __init__(self, browser, url, name, paint=False):
        self.browser, self.url, self.name, self.paint = browser, url, name, paint
        self.count = 0
        self.failures = []
        self.contexts = []

    def ok(self, what, passed, detail=''):
        self.count += 1
        if not passed:
            self.failures.append(what + (f': {detail}' if detail != '' else ''))
        return passed

    def none(self, what, problems):
        """Passes when the list of problems is empty."""
        return self.ok(what, not problems, '\n'.join(map(str, problems)))

    def open(self, saved=None, **options):
        """Opens the app in a fresh browser profile. `saved` is put in its storage first, as text."""
        context = profile(self.browser, self.paint, **(options or DESKTOP))
        self.contexts.append(context)
        if saved is not None:
            # Only when empty, so what the app saves survives a reload.
            key, value = json.dumps(STORE), json.dumps(saved)
            context.add_init_script(f'if (localStorage.getItem({key}) === null) localStorage.setItem({key}, {value});')
        page = context.new_page()
        page.errors = []
        page.on('pageerror', lambda e: page.errors.append(str(e)))
        page.on('console', lambda m: page.errors.append(m.text) if m.type == 'error' else None)
        page.on('requestfailed', lambda r: page.errors.append(f'could not load {r.url}'))
        page.on('response', lambda r: page.errors.append(f'{r.status} for {r.url}') if r.status >= 400 else None)
        page.on('request', lambda r: page.errors.append(f'went to the network: {r.url}') if r.url.startswith('http') and not r.url.startswith(self.url) else None)
        page.goto(self.url)
        # The page has loaded, so the app has started. Its first frames are still to come.
        tick(page)
        return page

    def shot(self, page, name):
        SHOTS.mkdir(exist_ok=True)
        look(page)
        page.screenshot(path=str(SHOTS / f'{self.name}-{name}.png'))

    def close(self):
        for context in self.contexts:
            for page in context.pages:
                self.none('no errors in the page', page.errors)
            context.close()


# ---------------------------------------------------------------- reading and driving the app

def saved(page):
    """What the app has in browser storage: its state after every change."""
    return page.evaluate('(k) => JSON.parse(localStorage.getItem(k))', STORE)


# True once the page has stored that the carry-on limit is open.
LIMIT_SAVED = f"JSON.parse(localStorage.getItem('{STORE}') ?? '{{}}').showLimit === true"


def pouches(page):
    """The current loadout's pouches."""
    s = saved(page)
    return s['loadouts'][s['packId']]['pouches'] if s else []


def choose(page, pack):
    page.select_option('#pack-select', pack)
    # The view swings around to the new pack.
    skip(page, 1000)


def spots(page, cursor):
    """Places on screen where the mouse shows this cursor over the pack, from the top down."""
    tick(page)
    box = page.locator('#viewport canvas').bounding_box()
    found = []
    for y in range(int(box['y']) + 20, int(box['y'] + box['height']) - 20, 30):
        for x in range(int(box['x']) + 20, int(box['x'] + box['width']) - 20, 30):
            page.mouse.move(x, y)
            if page.evaluate("document.querySelector('#viewport canvas').style.cursor") == cursor:
                found.append((x, y))
    return found


def find_pouch(page):
    """Where a pouch is on screen, as (x, y): the one nearest the middle. The mouse shows what it can grab."""
    # What can be grabbed is where the last frame drew it.
    tick(page)
    box = page.locator('#viewport canvas').bounding_box()
    middle = (box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)

    def grabs(x, y):
        page.mouse.move(x, y)
        return page.evaluate("""([x, y]) => { const c = document.querySelector('#viewport canvas');
            return document.elementFromPoint(x, y) === c && c.style.cursor === 'grab'; }""", [x, y])

    reach = range(-300, 301, 30)
    spots = sorted(((dx, dy) for dx in reach for dy in reach), key=lambda s: s[0] ** 2 + s[1] ** 2)
    for dx, dy in spots:
        x, y = middle[0] + dx, middle[1] + dy
        # Well inside it, not on its edge.
        if abs(dx) < box['width'] / 2 - 20 and abs(dy) < box['height'] / 2 - 20 and all(grabs(x + k, y) for k in (0, -10, 10)):
            return x, y
    raise AssertionError('no pouch to be found on screen')
