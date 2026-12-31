# Reppu Pal

A 3D planner for [Savotta](https://www.savotta.fi/) backpacks, duffel bags, hip and chest packs, belts, plate carrier and pouches. Pick one, put pouches on its webbing or loop, and see what fits, how it looks, what it weighs and how big it gets. It runs in a browser, on a phone or a computer.

**Try it: https://j-malc.github.io/reppu-pal/**

![The planner on a computer and on a phone](docs-img/app.jpg)

This is an unofficial fan project. It is not made by, affiliated with or endorsed by Savotta.

## Using it

- Packs: Jääkäri S, M, L and XL, Kantamus 40L and 60L, Kahakka 15L and 25L, Niukka 20L, Medic pack 18L, Hatka 12L. The Hatka also clips onto the bigger ones. Tap the front of the Niukka or the Medic pack to unzip it and fold it down.
- Duffel bags: Keikka 30L, 50L and 80L. Tap the lid or the zipped pouch to open it. Med organizers, trinket pouches and elastic organizers stick to the loop inside, and to the back wall of the Medic pack.
- Hip and chest packs: Kukkaro, Suur-Kukkaro, Askare and Rintamus, with webbing for small pouches. They also go on other gear: the Kukkaros and the Askare on a belt, and the Suur-Kukkaro, Askare and Rintamus between a pack's compression straps.
- Belts: Utility belt and Combat belt, with an optional pad and harness. Set the waist, measured over your clothes.
- Plate carrier: Varjelus, with a PALS placard, a 3x2 magazine placard or neither, side armour bags, a groin flap and comfort pads. The waist sets how far the cummerbund wraps.
- Click or tap a pouch on the shelf to add it to the best open spot, or drag it onto the pack.
- Among the pouches are the horizontal and vertical ones that Savotta no longer makes.
- Zoom with a pinch, on a phone or a trackpad, or with the wheel.
- Drag a pouch along its webbing or around to another side, or off the pack to remove it. On a phone, tap it first; swiping anywhere else turns the pack.
- On a Kahakka, side pouches ride outside the side pockets, with the pack's straps through their webbing. On the 25L, 4L and 6L ones also go inside: pick one and press Inside or Outside. Tall lidded and zipped pouches can be strapped on too.
- On loop, organizers and trinket pouches go anywhere their hook has something to hold on to, upright or on their side.
- The Jääkäri L and XL, Kantamus, Kahakka and Niukka packs also take pouches underneath, and the hip belts of the bigger packs take small ones.
- Loadout lists what is on the pack and warns about problems the picture can't show, and says whether it is within an airline's carry-on size, which you can change. Kits saves loadouts by name, and makes a link that opens the current one on someone else's screen.

| Key | Does |
|---|---|
| Arrow keys | Move the selected pouch |
| M | Mirror it to the other side |
| T | Turn hook-backed gear on its side |
| O | Move a pouch into a Kahakka's side pocket or outside it |
| Delete | Take it off |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| 1 to 7 | 3/4, front, left, right, back, top and underneath view |
| Esc | Deselect |

Loadouts are kept in your browser and sent nowhere. A shared link holds the loadout itself, without your notes. The app loads nothing from other sites.

## Running it

There is nothing to install or build. You need a copy of this repo and any web server; Python has one:

```
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open http://127.0.0.1:8765/. On Windows the command is `python` instead of `python3`, here and below. Opening `index.html` straight from the disk does not work, because browsers don't load JavaScript modules that way.

To put it online, serve the files as they are, from any folder. GitHub Pages works: Settings, Pages, deploy from a branch, root folder.

## Testing it

The checks drive the app in a real browser, using Python and [Playwright](https://playwright.dev/python/):

```
python3 -m pip install -r tests/requirements.txt
python3 -m playwright install chromium
python3 tests/run.py
```

That takes a few minutes, less on a computer with more cores: it runs as many checks at once as there are. `--jobs 1` runs them one at a time. `python3 tests/run.py --list` says what each check does, and `python3 tests/run.py data drag` runs only those two. Pictures of what happened go to `tests/shots/`.

Painting takes by far the longest without a graphics card, so the main view is only painted for the screenshots and where a check calls `look()`. The checks give the same answer on a slow machine as on a fast one. The page's clock is stopped, and a check moves it on with `tick()` or `skip()` from `tests/browser.py`. In a new check, use those or wait for the thing itself; never wait for a number of real seconds. If a run hangs, something it waits for never came, and the last name printed is the check to look at.

To look at one pack or pouch closely while working on it:

```
python3 tests/render.py kantamus_60 --turn 150 --tilt 10
```

## How the code is laid out

Plain JavaScript modules and [three.js](https://threejs.org/). All shapes and fabrics are drawn in code; there are no model or texture files.

| File | What is in it |
|---|---|
| `src/gear.js` | All product data: sizes, webbing, straps, weights, colors, default loadouts |
| `src/layout.js` | Where faces, webbing and pouches sit; finding open spots; overall size |
| `src/fit.js` | Warnings and totals |
| `src/store.js`, `src/share.js` | State, undo, saved kits, browser storage; loadouts as links |
| `src/main.js`, `src/ui.js`, `src/style.css` | The actions, the panels and their looks |
| `src/stage.js` | The 3D view: camera, light, picking, dragging, thumbnails |
| `src/models.js` | The way in to the files below |
| `src/shapes.js`, `src/materials.js` | Building blocks: soft bodies, webbing, buckles; fabric and camouflage |
| `src/cache.js` | Keeps the latest models, so nothing is made twice in a row |
| `src/bodies.js`, `src/webbing.js` | The cloth shapes of packs and lids; webbing rows laid on them |
| `src/packs.js`, `src/packharness.js`, `src/strapends.js`, `src/hipbelt.js`, `src/daypack.js` | Packs, shoulder straps and how they fasten, hip belts, and what only the Kahakka and Hatka have |
| `src/clamshell.js` | The Niukka and the Medic pack, open and closed |
| `src/duffel.js` | Duffel bags, open and closed |
| `src/smallpacks.js`, `src/chestharness.js` | Hip and chest packs, also as pouches on other gear; the chest pack's harness |
| `src/pouches.js`, `src/specialpouches.js`, `src/medical.js`, `src/hookback.js` | Pouches; those built their own way; the medical ones; and others with hook on the back |
| `src/mount.js`, `src/mounted.js` | Seating a pouch on what it hangs from |
| `src/straps.js` | Lid and compression straps |
| `src/belts.js`, `src/harness.js` | Belts, their pads and harnesses |
| `src/carrier.js` | The plate carrier, its cummerbund and placards |
| `src/patches.js` | Patch drawings |
| `tests/` | The checks |
| `vendor/` | three.js and the Montserrat font |

Everything is in centimeters and grams. A pack stands on y = 0 with its front toward +z. Webbing columns are 3.81 cm apart and rows 5.08 cm, the usual PALS spacing. On loop, columns and rows are single centimeters.

## Adding a pouch

A lidded, zipped or side pouch needs only an entry in `POUCHES` in `src/gear.js`. Say there were a zipped pouch four columns wide and three rows tall:

```js
zipped_gp_4x3: {
  name: 'Zipped GP 4x3',
  style: 'zipped',               // which group on the shelf, and how it is built
  dims: { w: 17, h: 16, d: 8 },  // width, height, depth
  footprint: [4, 3],             // webbing columns and rows it takes up
  palsTop: 0.3,                  // from its top edge down to its first webbing row
  backRows: [1, 2, 3, 5],        // webbing rows on its own back
  volume: 2.2,                   // liters; if unknown, w x h x d / 1000, and 'volume' in est
  weight: 175,
  zipDrop: 8,                    // how far the zip runs down each side
  est: ['palsTop'],              // the numbers above that are guesses
},
```

It then shows on the shelf by itself, with a picture. Look at it with `python3 tests/render.py zipped_gp_4x3`, then run `python3 tests/run.py data geometry`. The comments above `POUCHES` explain the other fields. Lidded pouches have `lidH`, the height of the lid's front, instead of `zipDrop`. Anything shaped differently also needs a function of its own in `src/specialpouches.js`.

## Adding a pack

Copy the entry in `PACKS` that is most like it and change the numbers. This one borrows the lid, harness and hip belt of the Jääkäri M:

```js
example_35: {
  name: 'Example 35L',
  dims: { w: 27, h: 54, d: 18 },
  volume: [35, 35],
  weight: 1800,
  // Heights of the lid's crown and of its lower edge at the front and back.
  lid: { type: 'floating', style: 'bound', top: 60, front: 47, back: 51, strapTop: 52 },
  loopField: { w: 13, h: 5, y: 55.2 },
  harness: { type: 'padded', belt: 'jaakari_m' },
  faces: {
    // topY is the height of the top edge of the first webbing row.
    front: { columns: 6, rows: 5, topY: 39, blocked: [] },
    left: { columns: 4, rows: 5, topY: 41.5, blocked: [] },
    right: { columns: 4, rows: 5, topY: 41.5, blocked: [] },
  },
  straps: [
    { type: 'lid', face: 'front', u: -6, buckleY: 42.5 },
    { type: 'lid', face: 'front', u: 6, buckleY: 42.5 },
    ...compression(39, [0, 4], 11.5),
  ],
  est: ['Lid shape and strap positions are guesses'],
},
```

Every pack also needs a starting point in `DEFAULT_LOADOUTS`:

```js
example_35: { pouches: [], packColor: 'green', lidRouting: 'under' },
```

Check it with `python3 tests/render.py example_35` and `python3 tests/run.py data loadouts geometry`. A lid, frame or harness unlike the existing ones needs code too, in `src/bodies.js`, `src/packs.js` or `src/packharness.js`.

## What is measured and what is guessed

Outside sizes, weights, most volumes and most webbing counts are the ones Savotta publishes. Where it gives a pouch no volume, that is width x height x depth. The rest, such as how high the webbing starts and where the straps and buckles sit, is scaled from product photos. Expect that to be a centimeter or two off, and sewn gear to vary about as much.

The guesses are named in each item's `est` list in `src/gear.js`, and in the app under About. Fit warnings can only be as good as those numbers, so check anything tight before buying it.

To correct one, measure it, change the number in `src/gear.js`, and take it off the `est` list. Or [open an issue](../../issues/new/choose) with the measurement and somebody else can. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The code is under the [MIT license](LICENSE). That covers the code only, not what it depicts: brand and product names, product designs, patch artwork and camouflage patterns belong to their owners. Savotta and its product names belong to Finn-Savotta Oy.

`vendor/` holds other people's work under its own licenses. The files are unmodified, taken from the npm packages below after checking them against the registry's integrity hash.

- `vendor/three/`: `build/three.module.js`, `examples/jsm/controls/OrbitControls.js` and `LICENSE` from `three@0.160.0`, MIT.

  ```
  sha512-DLU8lc0zNIPkM7rH5/e1Ks1Z8tWCGRq6g8mPowdDJpw1CFBJMU7UoJjC6PefXW7z//SSl0b2+GCw14LB+uDhng==
  ```

- `vendor/fonts/`: the Latin variable font from `@fontsource-variable/montserrat@5.3.1`, SIL Open Font License, included as `OFL.txt`.

  ```
  sha512-KlgXE1upHkZ4oVuzjI1RgIvHweICnltgti0Z5UA+Yq9bUuHb/1KL9NSeQlqNWLFNmvyfoeffak00DBmW1XfQRg==
  ```

To upgrade one, do the same with the new version and keep the paths; the import map in `index.html` and `src/style.css` point at them.

Built with a lot of help from Claude, Anthropic's AI model.
