"""Links carry a whole loadout, never overwrite the visitor's own, and survive hostile input."""
import json

from browser import LIMIT_SAVED, PHONE, choose, saved, tick
from visit import TOAST, put, shown, visit

SMALL = {'viewport': {'width': 1100, 'height': 500}}
CLIPBOARD = {**SMALL, 'permissions': ['clipboard-read', 'clipboard-write']}

# Fills every pack in every color twice, once with small pouches and once with one of each, and
# compares it with what comes back out of its own link.
ROUND_TRIP = """async () => {
  const [G, L, S, H] = await Promise.all(['gear', 'layout', 'store', 'share'].map((m) => import(`./src/${m}.js`)));
  const content = (k, lo) => { const l = S.sanitize(k, lo); return JSON.stringify({ ...l, pouches: l.pouches.map(({ id, ...p }) => p) }); };
  const bad = [];
  for (const k in G.PACKS) for (const c in G.COLORS) for (const small of [true, false]) {
    const extras = G.PACKS[k].kind ? { padColor: 'm05', pad: 'three', harness: 'ex', harnessColor: 'brown', waist: 101, placard: small ? 'pals' : 'mags', sides: small, flap: true, lid: small, door: true, patch: G.PACKS[k].kind === 'belt' ? null : 'mood_mad' } : { patch: 'mood_mad', lidRouting: 'over' };
    const lo = S.sanitize(k, { packColor: c, ...extras });
    const pk = L.setUp(G.PACKS[k], lo);
    const types = (small ? ['mag_1', 'mag_ot_pistol', 'zipped_gp_2x2', 'multitool_pouch', 'organizer_x2', 'trinket_10x15'] : Object.keys(G.POUCHES)).filter((type) => L.suits(pk, G.POUCHES[type]));
    for (let more = true; more;) {
      more = false;
      for (const type of types) {
        const spot = L.bestSpot(pk, type, lo.pouches);
        if (spot) { lo.pouches.push({ id: 0, type, color: 'multicam', ...spot, note: '' }); more = true; }
      }
    }
    // Sent on in a sentence, a link often picks up what follows it.
    const back = H.fromHash(`${H.toHash(k, lo)}).`);
    if (back?.packId !== k || back.loadout.pouches.length !== lo.pouches.length || content(k, back.loadout) !== content(k, lo)) bad.push(`${k} ${c}`);
    const at = (p) => [p.type, p.face, p.col, p.row, !!p.turn].join(' ');
    S.sanitize(k, lo).pouches.forEach((p, i) => { if (at(p) !== at(lo.pouches[i])) bad.push(`${k}: the app put ${at(lo.pouches[i])}, and a reload ${at(p)}`); });
  }
  // As many of the smallest pouch as there is webbing for.
  for (const k of ['jaakari_xl', 'varjelus', 'kantamus_60']) {
    const lo = S.sanitize(k, { waist: 140, placard: 'pals', flap: true });
    const pk = L.setUp(G.PACKS[k], lo);
    for (let spot; (spot = L.bestSpot(pk, 'multitool_pouch', lo.pouches));) lo.pouches.push({ id: 0, type: 'multitool_pouch', color: 'black', ...spot, note: '' });
    const back = H.fromHash(H.toHash(k, lo)).loadout.pouches.length;
    if (back !== lo.pouches.length || lo.pouches.length < 50) bad.push(`${k}: ${lo.pouches.length} pouches go in a link, and ${back} come out`);
  }
  // A tall pouch on a short pack starts above the first row.
  const high = S.sanitize('jaakari_s', { packColor: 'black', pouches: [{ type: 'side_pouch_8l', color: 'black', face: 'left', col: 0, row: -1 }] });
  if (high.pouches[0].row !== -1 || H.fromHash(H.toHash('jaakari_s', high)).loadout.pouches[0].row !== -1) bad.push('a row above the first');
  return [...new Set(bad)];
}"""

# Links from before the front of the Jääkäri L and XL got its missing columns: a pouch stays as near as it can to where
# it was, a pair stays a pair, and nothing else moves.
OLDER = """async () => {
  const H = await import('./src/share.js');
  const at = (hash) => H.fromHash(hash).loadout.pouches.map((p) => p.col).join();
  const pair = (a, b) => `/zipped-gp-3x3.black.front.${a}.0/zipped-gp-3x3.black.front.${b}.0`;
  return [
    ['#v1/jaakari-l.black.under.none' + pair(0, 3), '1,4'], ['#v2/jaakari-l.black.under.none' + pair(0, 3), '0,3'],
    ['#v1/jaakari-xl.black.under.none' + pair(0, 3), '0,4'], ['#v2/jaakari-xl.black.under.none' + pair(0, 3), '0,3'],
    ['#v1/jaakari-l.black.under.none/side-pouch-4l.black.left.1.0', '1'], ['#v1/kantamus-40.black.under.none' + pair(0, 3), '0,3'],
  ].filter(([hash, cols]) => at(hash) !== cols).map(([hash, cols]) => `${hash} gives ${at(hash)}, not ${cols}`);
}"""

PACK = '#v1/jaakari-l.green.under.none/'
# name: (what follows the address, how many pouches it may show, None for the default loadout with a message)
HOSTILE = {
    'version only': ('#v1', None),
    'a newer version': ('#v3/jaakari-l.green', None),
    'a broken plate carrier': ('#v1/varjelus.pink.1e9.constructor.x/mag-1.black.placard.0.0', 0),
    'an unknown pack': ('#v1/nope.green', None),
    'a built-in name as pack': ('#v1/constructor.green', None),
    'broken escapes': ('#v1/%E0%A4%A', None),
    'escaped markup': ('#v1/%3Cimg%20src=x%20onerror=window.pwned=1%3E', None),
    'megabytes': (PACK + 'mag-1.black.front.0.0/' * 40000, None),
    'markup as a pouch': (PACK + '<img src=x onerror=window.pwned=1>.green.front.0.0', 0),
    'built-in names': (PACK + 'constructor.black.front.0.0/--proto--.black.--proto--.0.0/tostring.valueof.front.1.1', 0),
    'absurd numbers': (PACK + 'mag-1.black.front.1e99.-5/mag-1.black.front.NaN.Infinity', 2),
    'hundreds of pouches': (PACK + '/'.join(['mag-1.black.front.0.0'] * 340), 120),
    'a bracket stuck to the end': (PACK + 'mag-1.black.front.1.1)', 1),
    'a broken belt': ('#v1/combat-belt.x.y.1e9.z.q.constructor.w', 0),
}


def run(t):
    link, sent = copying(t)
    receiving(t, link, sent)
    hostile(t)
    phone(t)
    preview(t)


def copying(t):
    page = visit(t, **CLIPBOARD)
    t.none('every pack, filled up, comes back from its link unchanged', page.evaluate(ROUND_TRIP))
    t.none('older links put pouches where they were', page.evaluate(OLDER))
    choose(page, 'jaakari_l')
    page.click('#pouch-list .item button')
    page.fill('[data-note]', 'private <b>note</b>')
    page.press('[data-note]', 'Enter')
    page.click('#kits-btn')
    page.click('#share-link')
    page.wait_for_function("document.getElementById('share-link').textContent === 'Link copied'")
    link = page.evaluate('navigator.clipboard.readText()')
    t.ok('the link is this page', link.startswith(t.url + '#v2/jaakari-l.'), link)
    t.ok('notes stay out of it', 'private' not in link)
    t.ok('it has nothing chats would break', all(c.isalnum() or c in '/#.-' for c in link[len(t.url):]), link)
    pack, lo = shown(page)
    for p in lo['pouches']:
        p['note'] = ''
    return link[len(t.url):], [pack, lo]


def receiving(t, link, sent):
    own = {'packId': 'jaakari_l', 'kits': [], 'loadouts': {'jaakari_l': {'packColor': 'brown', 'pouches': [
        {'type': 'mag_1', 'color': 'brown', 'face': 'front', 'col': 2, 'row': 1, 'note': 'mine'}]}}}
    note = lambda lo: [p['note'] for p in lo['pouches']]
    page = visit(t, link, init=put(json.dumps(own)), **SMALL)
    t.ok('the link shows its loadout', shown(page) == sent, shown(page))
    t.ok('opening it stores nothing', saved(page) == own)
    page.click('#carry summary')
    page.wait_for_function(LIMIT_SAVED)
    s = saved(page)
    t.ok("looking around stores the visitor's own, not the link's", note(s['loadouts']['jaakari_l']) == ['mine'] and not s['kits'], s)
    page.click('#undo')
    t.ok('undo brings their own back', note(shown(page)[1]) == ['mine'] and '#' not in page.url)
    t.ok('and adds no kit', saved(page)['kits'] == [])
    page.click('#redo')
    page.click('#pack-colors [data-key=green]')
    s = saved(page)
    t.ok('changing the linked loadout moves theirs to Kits', [note(k['loadout']) for k in s['kits']] == [['mine']], s['kits'])
    t.ok('and says where it went', 'Kits' in page.evaluate(TOAST), page.evaluate(TOAST))
    page.reload()
    tick(page)
    t.ok('the changed one is there after a reload', shown(page)[1]['packColor'] == 'green')
    page.evaluate("(h) => new Promise((done) => { addEventListener('hashchange', () => done(), { once: true }); location.hash = h; })", link)
    t.ok('a link pasted into the open page works', shown(page) == sent)


def hostile(t):
    for what, (hash, most) in HOSTILE.items():
        page = visit(t, hash, viewport={'width': 360, 'height': 300})
        # Counted on the page: importing a module from an address this long upsets Chromium itself.
        n = page.locator('#pouch-list .item').count()
        told = page.evaluate("document.getElementById('toast').textContent") == 'This link is broken'
        t.ok(f'a link with {what} does no harm', (told and n == 4) if most is None else (not told and n <= most), (n, told))
        t.ok(f'a link with {what} runs nothing', not page.evaluate('window.pwned') and page.locator('img[src=x]').count() == 0)
        page.context.close()


def phone(t):
    page = visit(t, init="window.shared = []; navigator.share = async (d) => { shared.push(d); if (shared.length > 1) throw new DOMException('', 'AbortError'); };", **PHONE)
    page.tap('#kits-btn')
    page.tap('#share-link')
    page.tap('#share-link')
    page.wait_for_function('shared.length === 2')
    shared = page.evaluate('shared')
    t.ok('phones get the share sheet', len(shared) == 2 and '#v2/' in shared[0]['url'], shared)
    t.ok('closing it is not an error', page.evaluate(TOAST) == '' and page.inner_text('#share-link') == 'Share link')
    t.shot(page, 'phone')


def preview(t):
    """Inside another page, links go to the public site once index.html has its address."""
    site = 'https://someone.github.io/somewhere/'

    def public(page):
        page.route(t.url, lambda r: r.fulfill(body=r.fetch().text().replace('content="preview.jpg"', f'content="{site}preview.jpg"'), content_type='text/html'))
    page = visit(t, init='window.claude = {};', route=public, **CLIPBOARD)
    page.click('#kits-btn')
    page.click('#share-link')
    page.wait_for_function("document.getElementById('share-link').textContent === 'Link copied'")
    link = page.evaluate('navigator.clipboard.readText()')
    # Holds after launch too, when index.html has the real address.
    t.ok('an embedded copy links to the public site', link.startswith('https://') and '/#v2/' in link, link)
