"""Zooming with a wheel or a trackpad goes as far as it should, on any kind of screen, and toward the pointer."""
from browser import skip, tick

# How far the camera is from what it looks at, and where on screen a point on the pack is.
WATCH = """async () => {
  const T = await import('three');
  T.Scene.prototype.onBeforeRender = (renderer, scene, camera) => { if (camera.view?.enabled) window.seen = [T, camera]; };
}"""
FAR = "window.seen[1].position.length()"
POINT = """() => { const [T, camera] = window.seen; const p = new T.Vector3(0, 40, 8).project(camera); return [p.x, p.y]; }"""
WHEEL = """([deltaY, ctrlKey, deltaMode, x, y]) => {
  const c = document.querySelector('#viewport canvas');
  const r = c.getBoundingClientRect();
  const e = new WheelEvent('wheel', { deltaY, ctrlKey, deltaMode, clientX: r.left + r.width * x, clientY: r.top + r.height * y, bubbles: true, cancelable: true });
  c.dispatchEvent(e);
  return e.defaultPrevented;
}"""
PINCH = """(scales) => {
  const c = document.querySelector('#viewport canvas');
  scales.forEach((scale, i) => c.dispatchEvent(Object.assign(new UIEvent(i ? 'gesturechange' : 'gesturestart', { bubbles: true, cancelable: true }), { scale, clientX: 450, clientY: 200 })));
}"""


def run(t):
    # A browser zoomed out to 90%, and a sharp screen.
    for dpr in [0.9, 2]:
        page = t.open(viewport={'width': 900, 'height': 360}, device_scale_factor=dpr)
        page.evaluate(WATCH)

        def zoom(steps, delta, pinch=False, mode=0, x=0.5, y=0.5):
            page.keyboard.press('1')
            skip(page, 1500)
            before = page.evaluate(FAR)
            for _ in range(steps):
                page.evaluate(WHEEL, [delta, pinch, mode, x, y])
                tick(page, 16)
            tick(page, 300)
            return page.evaluate(FAR) / before

        # Fingers moving a third further apart come in as many small steps.
        got = zoom(6, -5, pinch=True)
        t.ok(f'{dpr}x: a pinch follows the fingers', 0.66 < got < 0.84, got)
        got = zoom(1, -100)
        t.ok(f'{dpr}x: a notch of a wheel is a step you can see', 0.78 < got < 0.92, got)
        got = zoom(1, 100)
        t.ok(f'{dpr}x: and back out', 1.08 < got < 1.3, got)
        got = zoom(1, -3, mode=1)
        t.ok(f'{dpr}x: also where the browser counts in lines', 0.78 < got < 0.92, got)
        if dpr > 1:
            page.context.close()
            continue
        got = zoom(8, -240)
        t.ok(f'{dpr}x: it stops close up', 0.1 < got < 0.7, got)
        got = zoom(8, 240)
        t.ok(f'{dpr}x: and far off', 1.1 < got < 6, got)
        page.context.close()

    page = t.open(viewport={'width': 900, 'height': 360})
    page.evaluate(WATCH)
    page.keyboard.press('1')
    skip(page, 1500)
    t.ok('the page itself does not zoom or scroll', page.evaluate(WHEEL, [-5, True, 0, 0.5, 0.5]))
    tick(page, 400)
    # What is under the pointer stays there.
    x, y = page.evaluate(POINT)
    for _ in range(5):
        page.evaluate(WHEEL, [-100, False, 0, (x + 1) / 2, (1 - y) / 2])
        tick(page, 16)
    tick(page, 400)
    x1, y1 = page.evaluate(POINT)
    t.ok('what is under the pointer stays there', abs(x1 - x) < 0.06 and abs(y1 - y) < 0.06, [x, y, x1, y1])
    before = page.evaluate(FAR)
    page.evaluate(PINCH, [1, 1.1, 1.25])
    tick(page, 400)
    got = page.evaluate(FAR) / before
    t.ok('a pinch in Safari on a Mac does too', 0.7 < got < 0.9, got)
