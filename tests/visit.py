"""Opening the app in unusual circumstances: a link, a script run first, a missing file, a phone."""
from browser import DESKTOP, profile, tick

# three.js announces each renderer to its dev tools, which is how a check gets hold of it, as window.R.
WATCH = """window.__THREE_DEVTOOLS__ = new EventTarget();
__THREE_DEVTOOLS__.addEventListener('observe', (e) => { if (e.detail.info) window.R = e.detail; });"""

STARTED = "document.documentElement.classList.contains('started')"
NOTICE = "(() => { const n = document.getElementById('notice'); return getComputedStyle(n).display === 'none' ? '' : n.textContent; })()"
TOAST = "document.getElementById('toast').classList.contains('on') ? document.getElementById('toast').textContent : ''"


def visit(t, hash='', init='', route=None, broken=False, **options):
    """Like t.open. `route` may be a function that sets up the page's network first. A `broken` visit
    isn't expected to start, and may log errors."""
    context = profile(t.browser, **(options or DESKTOP))
    context.add_init_script(WATCH + init)
    page = context.new_page()
    page.errors = []
    page.on('pageerror', lambda e: page.errors.append(str(e)))
    if route:
        route(page)
    page.goto(t.url + hash)
    # goto() returns once every script has run or failed.
    if not broken:
        t.contexts.append(context)
        t.ok('the app starts', page.evaluate(STARTED))
        tick(page)
    return page


def shown(page):
    """The pack on screen and its loadout, without the ids, which differ from visit to visit."""
    return page.evaluate("""async () => { const s = await import('./src/store.js'); const lo = structuredClone(s.loadout());
        lo.pouches.forEach((p) => delete p.id); return [s.store.packId, lo]; }""")


def put(value):
    """A script that puts text in the app's storage before its first start."""
    import json
    from browser import STORE
    return f"if (!localStorage.getItem('{STORE}')) localStorage.setItem('{STORE}', {json.dumps(value)});"
