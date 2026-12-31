"""gear.js is well formed: sizes, webbing, weights and colors are all there and make sense. And index.html names every module."""
import re

from browser import ROOT


def run(t):
    page = t.open()
    for part in ['colors', 'pouches', 'packs', 'spots']:
        t.none(part, page.evaluate("async (part) => (await import('./tests/data.js'))[part]()", part))
    listed = set(re.findall(r'rel="modulepreload" href="src/([^"]+)"', (ROOT / 'index.html').read_text(encoding='utf-8')))
    t.none('modules index.html should load early, or has but should not', sorted(listed ^ {f.name for f in (ROOT / 'src').glob('*.js')}))
