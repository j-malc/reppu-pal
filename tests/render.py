"""Draws one pack or pouch from any side, to look at a part closely while working on it.

    python3 tests/render.py zipped_gp_3x4
    python3 tests/render.py kantamus_60 --color brown --turn 150 --tilt 10
    python3 tests/render.py jaakari_l --at 0 50 11 --distance 60 -o buckle.png
    python3 tests/render.py keikka_50 --set '{"lid": true, "pouches": []}'
"""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

from browser import SHOTS, launch, serve

args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
args.add_argument('name', help='a key from PACKS or POUCHES in src/gear.js')
args.add_argument('--color', help='black, green, brown, m05 or multicam')
args.add_argument('--turn', type=float, default=35, help='degrees around it: 0 front, 90 its right side, 180 back')
args.add_argument('--tilt', type=float, default=12, help='degrees above it')
args.add_argument('--distance', type=float, help='cm from the camera to what it looks at')
args.add_argument('--at', type=float, nargs=3, metavar=('X', 'Y', 'Z'), help='the point to look at, in cm')
args.add_argument('--set', type=json.loads, default={}, help='changes to its default loadout, as JSON')
args.add_argument('-o', '--out', type=Path, help='defaults to tests/shots/<name>.png')
options = vars(args.parse_args())
out = options.pop('out') or SHOTS / f'{options["name"]}.png'

with serve() as url, sync_playwright() as p:
    browser = launch(p)
    page = browser.new_page()
    page.goto(url)
    picture = page.evaluate("async (o) => (await import('./tests/render.js')).render(o)", options)
    browser.close()
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(base64.b64decode(picture.split(',')[1]))
print(out)
