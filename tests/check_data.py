"""gear.js is well formed: sizes, webbing, weights and colors are all there and make sense."""


def run(t):
    page = t.open()
    for part in ['colors', 'pouches', 'packs', 'spots']:
        t.none(part, page.evaluate("async (part) => (await import('./tests/data.js'))[part]()", part))
