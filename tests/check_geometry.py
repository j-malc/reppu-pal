"""Every pouch, pack, bag and belt builds without broken geometry, in every way that changes its shape."""


def run(t):
    page = t.open()

    def build(what, call):
        r = page.evaluate(f"async () => (await import('./tests/geometry.js')).{call}")
        t.count += r['built'] - 1
        t.none(what, r['problems'])

    build('loose pouches', 'loose()')
    for pack in page.evaluate("async () => (await import('./tests/geometry.js')).packIds"):
        build(pack, f"pack('{pack}')")
    for belt in page.evaluate("async () => (await import('./tests/geometry.js')).beltIds"):
        build(belt, f"belt('{belt}')")
    for duffel in page.evaluate("async () => (await import('./tests/geometry.js')).duffelIds"):
        build(duffel, f"duffel('{duffel}')")
    for small in page.evaluate("async () => (await import('./tests/geometry.js')).smallIds"):
        build(small, f"small('{small}')")
    for carrier in page.evaluate("async () => (await import('./tests/geometry.js')).carrierIds"):
        build(carrier, f"carrier('{carrier}')")
