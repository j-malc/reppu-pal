"""The loadouts a visitor sees first are possible, and come with no warnings."""


def run(t):
    page = t.open()
    for what, part in [('they name real things in real places', 'defaults'),
                       ('they come with no warnings', 'warnings'),
                       ('a bad loadout does get a warning', 'knownBad')]:
        t.none(what, page.evaluate("async (part) => (await import('./tests/data.js'))[part]()", part))
