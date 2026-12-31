"""Nothing is cut off or overflows, from a small phone to a big monitor."""
from browser import choose, skip, tick

SCREENS = [(320, 568), (360, 740), (390, 844), (430, 932), (768, 1024), (844, 390), (1024, 768), (1280, 720), (1440, 900), (1920, 1080)]

# Buttons off the edge or squashed, a toolbar wider than its box, a page that scrolls sideways.
CUT_OFF = """() => {
  const bad = [];
  for (const e of document.querySelectorAll('#actions button:not([hidden]), #bar button:not([hidden]), #bar select')) {
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > innerWidth + 0.5 || r.left < -0.5 || r.width < 20)) bad.push(`${e.id || e.dataset.key} is cut off`);
  }
  const bar = document.getElementById('actions');
  if (bar.hidden) bad.push('the pouch toolbar does not show');
  if (bar.scrollWidth > bar.clientWidth + 1) bad.push('the pouch toolbar overflows');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  const view = document.querySelector('#viewport canvas').getBoundingClientRect();
  if (view.width < 200 || view.height < 150) bad.push(`the 3D view is only ${view.width} x ${view.height}`);
  return bad;
}"""

# Remembers the camera of the main view, the only one that makes room for a toolbar, and what it looks at.
WATCH = """async () => {
  const T = await import('three');
  T.Scene.prototype.onBeforeRender = (renderer, scene, camera) => { if (camera.view?.enabled) window.seen = [T, scene, camera]; };
}"""
# How many pixels are free on the left and on the right of the pack.
ROOM = """() => {
  const [T, scene, camera] = window.seen;
  const v = new T.Vector3();
  let left = Infinity;
  let right = Infinity;
  scene.traverseVisible((o) => {
    if (!o.isMesh || !o.castShadow) return;
    const place = o.geometry.attributes.position;
    for (let n = 0; n < (o.isInstancedMesh ? o.count : 1); n++) {
      const m = new T.Matrix4();
      if (o.isInstancedMesh) o.getMatrixAt(n, m);
      m.premultiply(o.matrixWorld).premultiply(camera.matrixWorldInverse).premultiply(camera.projectionMatrix);
      for (let i = 0; i < place.count; i++) {
        const { x } = v.fromBufferAttribute(place, i).applyMatrix4(m);
        left = Math.min(left, x + 1);
        right = Math.min(right, 1 - x);
      }
    }
  });
  const half = document.getElementById('viewport').clientWidth / 2;
  return [Math.round(left * half), Math.round(right * half)];
}"""
# These have the deepest shoulder straps and hip belts for their size.
DEEP = ['jaakari_m', 'jaakari_xl', 'kantamus_40', 'kahakka_15', 'kahakka_25', 'niukka_20', 'medic_18', 'hatka_12']


def run(t):
    for w, h in SCREENS:
        page = t.open(viewport={'width': w, 'height': h})
        if page.is_visible('#tabs'):
            page.click('#tabs [data-tab=shelf]')
        page.locator('.card:not([hidden])').nth(2).click()
        tick(page)
        t.none(f'{w} x {h}', page.evaluate(CUT_OFF))
        t.shot(page, f'{w}x{h}')

    page = t.open(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    page.evaluate(WATCH)
    off = []
    for pack in DEEP:
        choose(page, pack)
        for key, view in {'1': 'from the front corner', '2': 'from the front', '3': 'from the left', '5': 'from the back'}.items():
            page.keyboard.press(key)
            skip(page, 1500)
            room = page.evaluate(ROOM)
            if min(room) < 8:
                off.append(f'{pack} {view}: {room[0]} px free on the left, {room[1]} on the right')
    t.none('on a phone every pack fits, straps and all', off)
