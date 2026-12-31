// Gear data. All dimensions in cm.
// Pouch dims: w = across the face it mounts on, h = vertical, d = how far it sticks out.
// Pack dims: w = left-right, h = vertical, d = front-back.
// `weight` is Savotta's published empty weight in grams.
// `est` lists the fields that are estimates rather than specs or measurements; the UI lists them.

export const PALS = {
  colPitch: 3.81, // 1.5" between bar-tacks
  rowPitch: 5.08, // 1" webbing + 1" gap, center to center
  webbing: 2.54,
};

// Front-to-back span of two webbing rows: row, gap, row.
const PALS_SPAN_2 = PALS.rowPitch + PALS.webbing;

// Savotta's fabric colors. pack / body / lid are the pack body, pouch body and pouch lid shades;
// patterned fabrics take their colors from the pattern in materials.js. web is webbing and binding
// tape; hardware is buckles and zipper pulls, which Savotta matches to the fabric.
// `web` is plain webbing, `loop` hook-and-loop fields, `cord` elastic cord where it isn't dark. Camo gear also has webbing with the camo printed on it, and `solid` is the
// plain cloth used for parts of it.
export const COLORS = {
  black:    { label: 'Black',        swatch: '#26272a', pack: '#2b2b2d', body: '#303032', lid: '#2b2b2d', web: '#3b3b3e', loop: '#121214', hardware: '#19191b' },
  green:    { label: 'Green',        swatch: '#5f5c42', pack: '#625e41', body: '#676344', lid: '#625e41', web: '#575a4a', loop: '#4d4b37', hardware: '#6e6350' },
  brown:    { label: 'Brown',        swatch: '#8a6d42', pack: '#7e6b45', body: '#846f48', lid: '#7e6b45', web: '#68533c', loop: '#8d7b5f', cord: '#7a6048', hardware: '#978468' },
  m05:      { label: 'M05 woodland', swatch: '#5c5d34', pattern: 'm05', web: '#4d4f39', loop: '#4d4632', solid: '#645a3b', hardware: '#6e6350' },
  multicam: { label: 'Multicam',     swatch: '#a8976f', pattern: 'multicam', web: '#5a432b', loop: '#8e6f52', cord: '#6b4d36', solid: '#85683f', hardware: '#a07f5b' },
  // Hook-backed gear only.
  white:    { label: 'White',        swatch: '#dddbd3', pack: '#d8d6ce', body: '#d8d6ce', lid: '#d8d6ce', web: '#2f2f31', hardware: '#19191b' },
  orange:   { label: 'Orange',       swatch: '#f26a21', pack: '#f0641e', body: '#f0641e', lid: '#f0641e', web: '#2f2f31', hardware: '#19191b' },
};
// What gear comes in, unless it has its own `colors`.
const SHADES = ['black', 'green', 'brown', 'm05', 'multicam'];
export const colorsOf = (item) => item.colors ?? SHADES;

// Hook-and-loop patches, w x h in cm. `art` names the face drawing in patches.js.
export const PATCHES = {
  happy_green:  { maker: 'Savotta', name: 'Happy Patch (green)', w: 13, h: 5, art: 'happy', bg: '#5d6232', ink: '#1d2326', edge: '#a69d5c' },
  happy_black:  { maker: 'Savotta', name: 'Happy Patch (black)', w: 13, h: 5, art: 'happy', bg: '#1b1b1b', ink: '#f2f2f2', edge: '#2a2a2a' },
  mood_sad:     { maker: 'Varusteleka', name: 'Mood Patch: Sad', w: 13, h: 5, art: 'sad', bg: '#615e48', ink: '#151515', edge: '#8e8a62' },
  mood_grumpy:  { maker: 'Varusteleka', name: 'Mood Patch: Grumpy', w: 13, h: 5, art: 'grumpy', bg: '#615e48', ink: '#151515', edge: '#8e8a62' },
  mood_mad:     { maker: 'Varusteleka', name: 'Mood Patch: Mad', w: 13, h: 5, art: 'mad', bg: '#615e48', ink: '#151515', edge: '#8e8a62' },
};

export const FACE_NAMES = { corner_left: 'Front left corner', corner_right: 'Front right corner', main: 'Main compartment', lid_in: 'Inside the lid', door: 'Inside the zipped pouch', pals_left: 'Front left', pals_right: 'Front right', placard: 'Placard', flap: 'Groin flap', back: 'Back', hip_left: 'Left hip belt', hip_right: 'Right hip belt', bottom: 'Bottom', belt: 'Belt', front: 'Front', left: 'Left', right: 'Right', lid: 'Lid' };

// Face grids: `topY` is the height above the pack bottom of the top edge of the first webbing row.
// On the lid (top of the fold-over flap) "up" points toward the hinge at the back, and `topY` is
// measured from the pack's front-to-back center line, positive toward the back.
// `gap` lists rows that are missing, where a zip runs through. A grid is centered on its face unless
// `u0` gives its left edge; `tail` is webbing past the last column.
// Columns count left to right as seen from outside the pack, so column 1 is the back edge on the
// left face and the front edge on the right face.
// Side compression straps that buckle into the given front rows, u cm either side of center.
const compression = (topY, rows, u) => rows.flatMap((row) => ['left', 'right'].map((side) => ({
  type: 'compression', side, y: topY - row * PALS.rowPitch - PALS.webbing / 2, buckleU: side === 'left' ? -u : u,
})));

// Two PALS rows across the pack bottom, `apart` center to center. On the bottom face "up" is toward
// the pack's front, measured from its front-to-back center line; z is the middle between the rows.
const underneath = (z = 0, apart = 3 * PALS.webbing) => {
  const tops = [z + (apart + PALS.webbing) / 2, z - (apart - PALS.webbing) / 2];
  return { columns: 6, rows: 2, topY: tops[0], tops, blocked: [], sparse: true };
};

// Jääkäri packs in green and M05 have a tan-brown loop field, and brown ones a yellower one than other packs.
const TAN_LOOP = { green: '#6e5b3c', m05: '#6a5739', brown: '#8b7a57' };

// A pack's `had` says how many columns a face had in saves and links made before that count was corrected.
export const PACKS = {
  jaakari_s: {
    name: 'Jääkäri S',
    dims: { w: 25, h: 45, d: 16 },
    volume: [20, 30],
    weight: 775,
    // Older Jääkäri S packs came with green buckles rather than the current tan ones.
    hardware: { green: '#3d4237' },
    lid: { type: 'flap', drop: 10.6 },
    // Loop field at the top of the flap front: center height y.
    loopField: { w: 13, h: 5, y: 42.1, colors: TAN_LOOP },
    label: 37.3,
    // Black on black and brown packs, tan on the green and M05 ones.
    labelLook: { w: 5.8, h: 3.4, green: '#85714f', m05: '#7d6a45' },
    // Unpadded harness: 40 mm webbing straps (25 mm webbing sewn on top) hang from a band of the same
    // webbing, sewn seam to seam across the back, to ladderlocks in the bottom corners.
    // x values are distances from the center line; slack is how far a strap bows off the back.
    harness: {
      type: 'webbing', bandY: 40.4, bandW: 24, bandH: 4,
      topX: 4.3, bottomX: 9.9, bottomY: 6.2, slack: 2.6, strapW: 4, handle: true,
    },
    faces: {
      front: { columns: 6, rows: 4, topY: 27.4, blocked: [] },
      // Side rows sit one webbing width higher than the front rows, interleaving with them.
      left:  { columns: 4, rows: 5, topY: 27.4 + 2.54, blocked: [] },
      right: { columns: 4, rows: 5, topY: 27.4 + 2.54, blocked: [] },
      // Front-most row starts 1.5 cm behind the front fold of the 16 cm deep pack.
      lid:   { columns: 6, rows: 2, topY: -(16 / 2 - 1.5) + PALS_SPAN_2, blocked: [] },
    },
    straps: [
      { type: 'lid', face: 'front', u: -6.1, buckleY: 28.5 },
      { type: 'lid', face: 'front', u: 6.1, buckleY: 28.5 },
      // Side compression straps buckle into female buckles looped through front PALS row 3,
      // outermost column on each side.
      { type: 'compression', side: 'left', y: 27.4 - 2 * PALS.rowPitch - PALS.webbing / 2, buckleU: -10.4 },
      { type: 'compression', side: 'right', y: 27.4 - 2 * PALS.rowPitch - PALS.webbing / 2, buckleU: 10.4 },
    ],
    est: [
      'Webbing heights (within 1 cm), strap positions and lid drop are scaled from product photos',
    ],
  },
  jaakari_m: {
    name: 'Jääkäri M',
    dims: { w: 25, h: 52, d: 17 },
    volume: [30, 30],
    weight: 1750,
    lid: { type: 'floating', style: 'bound', top: 58.9, front: 46.3, back: 50.1, strapTop: 50.9 },
    loopField: { w: 13, h: 5, y: 54.2, colors: TAN_LOOP },
    label: 48.9,
    harness: { type: 'padded', belt: 'jaakari_m' },
    // `edge`: 'bound' has thin dark elastic along the mouth, otherwise it is gathered into a wide
    // casing. `slant` is how much lower the mouth is at the back.
    sidePockets: { h: 13.6, edge: 'bound', slant: 6.4 },
    zipU: 12,
    // Where the webbing loops for utility straps sit along the bottom front edge.
    toolLoops: [-5.6, 5.9],
    // The other two of the four hang behind the bottom edge. Savotta's side view shows them.
    hangLoops: [-5.75, 5.75],
    faces: {
      // Five full columns. The webbing starts at the left seam and ends short of the cover on the
      // zip at the right, where the last 2 cm is too narrow for a strap.
      front: { columns: 5, rows: 5, topY: 38.7, u0: -11.43, tail: 2, blocked: [] },
      left:  { columns: 4, rows: 5, topY: 41.2, blocked: [] },
      right: { columns: 4, rows: 5, topY: 41.2, blocked: [] },
    },
    straps: [
      { type: 'lid', face: 'front', u: -6, buckleY: 41.9 },
      { type: 'lid', face: 'front', u: 6, buckleY: 41.9 },
      ...compression(38.7, [0, 4], 10.6),
    ],
    est: [
      'Webbing heights (within 1 cm), lid shape and strap positions are scaled from product photos',
    ],
  },
  jaakari_l: {
    name: 'Jääkäri L',
    dims: { w: 31, h: 65, d: 22 },
    volume: [55, 55],
    weight: 2400,
    lid: { type: 'floating', style: 'bound', top: 70, front: 53.5, back: 60, strapTop: 60.4 },
    loopField: { w: 13, h: 5, y: 63.2, colors: TAN_LOOP },
    label: 57.6,
    harness: { type: 'padded', belt: 'jaakari_l' },
    faces: {
      // Its outer columns run on around the corners.
      front: { columns: 8, rows: 5, topY: 41.4, blocked: [] },
      left:  { columns: 4, rows: 5, topY: 44, blocked: [] },
      right: { columns: 4, rows: 5, topY: 44, blocked: [] },
      bottom: underneath(-0.4, 11),
    },
    // Plain webbing near the bottom that the app doesn't mount pouches on.
    trim: [{ y: 5.6, columns: 8 }],
    had: { front: 6 },
    straps: [
      { type: 'lid', face: 'front', u: -9.53, buckleY: 48.2, lowerBuckleY: 14.6 },
      { type: 'lid', face: 'front', u: 9.53, buckleY: 48.2, lowerBuckleY: 14.6 },
      ...compression(41.4, [1, 4], 12.9),
    ],
    est: [
      'Webbing heights (within 1 cm), lid shape and strap positions are scaled from product photos',
    ],
  },
  jaakari_xl: {
    name: 'Jääkäri XL',
    dims: { w: 32, h: 79, d: 23 },
    // Listed height includes the lid; the bag under it is shorter.
    bodyH: 70,
    volume: [70, 70],
    weight: 3900,
    lid: { type: 'floating', style: 'bound', top: 80, front: 60, back: 66, strapTop: 67, browRows: 2 },
    loopField: { w: 13, h: 5, y: 70.6, colors: TAN_LOOP },
    label: 64.3,
    harness: { type: 'padded', belt: 'jaakari_l', tubeFrame: true },
    sidePockets: { h: 18.6, edge: 'bound', slant: 5 },
    // Arched zip door to the lower compartment.
    door: { halfW: 13, y0: 3, y1: 30.5 },
    toolLoops: [-5.8, 6.6],
    had: { front: 6 },
    faces: {
      // The door's zip interrupts the webbing: four rows above it, four on it.
      front: { columns: 7, rows: 10, topY: 53.3, blocked: [], gap: [4, 5] },
      left:  { columns: 5, rows: 7, topY: 55.8, blocked: [] },
      right: { columns: 5, rows: 7, topY: 55.8, blocked: [] },
      // The front row lies right behind the front edge.
      bottom: underneath(0, 15.8),
    },
    straps: [
      { type: 'lid', face: 'front', u: -7.62, buckleY: 56, lowerBuckleY: 28 },
      { type: 'lid', face: 'front', u: 7.62, buckleY: 56, lowerBuckleY: 28 },
      ...[52.03, 22.4].flatMap((y) => [
        { type: 'compression', side: 'left', y, buckleU: -14.6 },
        { type: 'compression', side: 'right', y, buckleU: 14.6 },
      ]),
    ],
    est: [
      'Webbing underneath: two rows, but where the rear one runs and the column count (6)',
      'Webbing heights (within 1 cm), lid, door, frame and strap positions are scaled from product photos',
    ],
  },
  kantamus_40: {
    name: 'Kantamus 40L',
    // Which of its webbing is printed when the pack is camo. The rest is plain.
    print: ['pals', 'shoulder'],
    dims: { w: 30, h: 60, d: 22 },
    // Main compartment, and with the 8 L lid filled.
    volume: [40, 48],
    weight: 2400,
    // Heights of the floating lid's crown and of its lower edge at the front and back.
    lid: { type: 'floating', style: 'bungee', top: 65.5, front: 49, back: 57 },
    // Where the roll-top's collar is sewn on.
    collar: 54,
    zipU: 13.6,
    loopField: { w: 15, h: 10, y: 55.6, crossed: true, tag: true },
    harness: { type: 'padded', belt: 'kantamus' },
    sidePockets: { h: 13 },
    faces: {
      front: { columns: 6, rows: 5, topY: 40.2, blocked: [0, 5] },
      // Side rows interleave with the front rows, starting above them.
      left:  { columns: 4, rows: 7, topY: 47.8, blocked: [] },
      right: { columns: 4, rows: 7, topY: 47.8, blocked: [] },
      bottom: underneath(),
    },
    straps: [
      { type: 'lid', face: 'front', u: -9.53, buckleY: 44.4 },
      { type: 'lid', face: 'front', u: 9.53, buckleY: 44.4 },
      // Two compression straps a side, buckled into the first and fifth front rows.
      ...compression(40.2, [0, 4], 13.8),
    ],
    est: [
      'Webbing heights (within 1 cm), lid shape and strap positions are scaled from product photos',
    ],
  },
  kantamus_60: {
    name: 'Kantamus 60L',
    print: ['pals', 'shoulder'],
    dims: { w: 33, h: 65, d: 28 },
    // Main compartment, and with the 12 L lid filled.
    volume: [60, 72],
    weight: 2850,
    lid: { type: 'floating', style: 'bungee', top: 73, front: 52, back: 60.5 },
    collar: 57,
    zipU: 15,
    loopField: { w: 15, h: 10, y: 60, crossed: true, tag: true },
    harness: { type: 'padded', belt: 'kantamus' },
    sidePockets: { h: 15 },
    faces: {
      front: { columns: 6, rows: 5, topY: 43.9, blocked: [0, 5] },
      left:  { columns: 6, rows: 7, topY: 51.1, blocked: [] },
      right: { columns: 6, rows: 7, topY: 51.1, blocked: [] },
      bottom: underneath(-1.2),
    },
    straps: [
      { type: 'lid', face: 'front', u: -9.53, buckleY: 47.4 },
      { type: 'lid', face: 'front', u: 9.53, buckleY: 47.4 },
      ...compression(43.9, [0, 4], 14.2),
    ],
    est: [
      'Webbing heights (within 1 cm), lid shape and strap positions are scaled from product photos',
    ],
  },
};

// A front panel with one row near the top and one near the bottom. `gap` rows are only there to keep
// the count; `tops` gives each real row's top edge.
const twoRows = (top, low, rows) => ({
  columns: 6, rows, topY: top, blocked: [], sparse: true,
  gap: Array.from({ length: rows - 2 }, (_, k) => k + 1),
  tops: [top, ...Array.from({ length: rows - 2 }, (_, k) => top - ((k + 1) * (top - low)) / (rows - 1)), low],
});
// A side with an open-topped pocket, and compression straps across it at these heights. One pouch goes there: in the pocket
// (column 0), or outside it, held against the side by the straps (column 1). `inside` and `outside` are the biggest side
// pouches that go there, in liters. `floor` is how far up one in the pocket stands. Outside, anything has to reach
// both straps, and a little past them.
const pocketSide = (inside, outside, [high, low]) => ({ pocket: true, inside, outside, floor: 1.4, span: high - low + PALS.webbing + 1, middle: (high + low) / 2, columns: 1, rows: 1, topY: PALS.webbing, blocked: [] });
const POCKET_SIDES = { left: 'Left side', right: 'Right side' };
// Compression straps closed with steel G-hooks at the front corners.
const hooked = (ys, more) => ys.flatMap((y) => ['left', 'right'].map((side) => ({ type: 'compression', side, y, ...more(side === 'left' ? -1 : 1) })));

Object.assign(PACKS, {
  kahakka_15: {
    name: 'Kahakka 15L',
    print: ['pals', 'side', 'shoulder'],
    dims: { w: 25, h: 42.5, d: 15 },
    volume: [15, 20],
    weight: 1000,
    style: 'kahakka',
    gHooks: true,
    // The front panel folds back over the top and rolls up behind.
    bodyH: 41.7,
    lid: { type: 'flap', fold: true, drop: 12, drape: -0.3, profile: [[-4.2, 42.4], [4.9, 42.5, 1.8], [7.85, 39.4, 1.8]] },
    loopField: { w: 15, h: 10, y: 35.7, crossed: true, tag: true },
    harness: { type: 'day', plainBack: true },
    sidePockets: { h: 30.4 },
    // Nobody has said that a side pouch goes inside these.
    faces: { front: twoRows(28.8, 11.6, 4), left: pocketSide(0, 6, [27.5, 10.3]), right: pocketSide(0, 6, [27.5, 10.3]), bottom: underneath(-0.7) },
    faceNames: POCKET_SIDES,
    straps: hooked([27.5, 10.3], (s) => ({ buckleU: s * 11.4 })),
    est: [
      'Top fold, side pouch and strap positions are scaled from product photos',
    ],
  },
  kahakka_25: {
    name: 'Kahakka 25L',
    print: ['pals', 'side', 'shoulder', 'lid'],
    dims: { w: 27.5, h: 48, d: 19 },
    // Listed height includes the zipped pocket on the lid.
    bodyH: 45,
    volume: [25, 30],
    weight: 1300,
    style: 'kahakka',
    gHooks: true,
    lid: { type: 'flap', drop: 15.9, drape: 0.9, cut: 7.4, cutIn: 5.2, wall: 44.6, seam: 40, strapTop: 39.8,
      // The lid pocket: a low back wall, a flat top, then a slope that faces the loop field up and out.
      profile: [[-9.2, 45], [-8.5, 47, 1], [1.6, 48, 2], [10.25, 40.8, 1.6]] },
    loopField: { w: 15, h: 10, y: 46.6, crossed: true, tag: true },
    harness: { type: 'day', plainBack: true, webBelt: true },
    sidePockets: { h: 33 },
    faces: { front: twoRows(31.3, 10.5, 5), left: pocketSide(6, 8, [30, 9.2]), right: pocketSide(6, 8, [30, 9.2]), bottom: underneath(-2.6) },
    faceNames: POCKET_SIDES,
    straps: [
      { type: 'lid', face: 'front', u: -6.6, buckleY: 35.7, tail: 15, underRows: true },
      { type: 'lid', face: 'front', u: 6.6, buckleY: 35.7, tail: 15, underRows: true },
      ...hooked([30, 9.2], (s) => ({ buckleU: s * 12.6 })),
    ],
    est: [
      'Lid, side pocket and strap positions are scaled from product photos',
      'A side pocket with a pouch in it is drawn from what an owner says, not from a photo',
    ],
  },
  niukka_20: {
    name: 'Niukka 20L',
    print: ['pals', 'shoulder', 'loop'],
    dims: { w: 25, h: 45, d: 17 },
    volume: [20, 20],
    weight: 950,
    style: 'niukka',
    gHooks: true,
    lid: { type: 'none' },
    loopField: { w: 15, h: 10, y: 36.2, crossed: true, tag: true, through: 2.7 },
    harness: { type: 'day', blackBack: true },
    // No webbing on the front. The face is there for gear that hangs from the straps.
    faces: { front: { columns: 0, rows: 0, topY: 30, blocked: [] }, bottom: underneath(-1) },
    straps: hooked([24.5, 10.7], (s) => ({ buckleU: s * 12.5, sideZ: 3.4 })),
    est: [
      'Zip, strap and front pocket positions are scaled from product photos',
    ],
  },
});

// Packs that unzip around three sides, whose front then folds down on a hinge along its lower edge. `foot` is how high that
// is, `zip` where the zip runs, from the middle of the pack toward its front, and `wall` the loop its back is lined with
// inside, as width and height. What they can have open is a setting of the loadout, named in `opens`.
PACKS.niukka_20.clam = { foot: 0, zip: 3.35 };
PACKS.niukka_20.opens = { main: 'Main compartment' };
Object.assign(PACKS, {
  medic_18: {
    name: 'Medic pack 18L',
    print: ['pals'],
    dims: { w: 25, h: 50, d: 15 },
    volume: [18, 18],
    weight: 1220,
    style: 'medic',
    clam: { foot: 13.4, zip: 2.9, wall: [23.4, 34.3] },
    opens: { main: 'Main compartment' },
    lid: { type: 'none' },
    // Black in the middle with a cross in the pack's own color, between two strips of that.
    loopField: { w: 15, h: 10, y: 42.9, cross: true, tag: true, through: 2.7, colors: { black: '#4a4a4d', green: '#66644a', m05: '#5d5f44', brown: '#97835f' } },
    harness: { type: 'day', rise: 10, handle: false },
    // Savotta says that the buckles on its front come off, so they can go on whatever is clipped there.
    looseBuckles: true,
    // A handle on each side, from this high to that.
    sideHandles: [33.4, 22.6],
    faces: {
      front: { columns: 6, rows: 4, topY: 36.4, blocked: [] },
      // The straps run between the first two of these rows, and between the fourth and fifth. Toward the front there is a bit
      // more webbing, too short for a pouch.
      left: { columns: 2, rows: 6, topY: 44.02, u0: -6.7, tail: 1.2, blocked: [], narrow: true },
      right: { columns: 2, rows: 6, topY: 44.02, u0: -0.92, head: 1.2, tail: 0.4, blocked: [], narrow: true },
    },
    straps: compression(36.4, [0, 3], 9.8),
    est: [
      'Webbing heights (within 1 cm), strap, handle and zip positions are scaled from product photos',
      'How its front lies when it is open is drawn from photos of it in use',
    ],
  },
});

// Heights on a Hatka's front, up from its bottom: the middles of its rows of webbing, and of its loop field.
export const HATKA_ROWS = [31.3, 26.52, 11.28, 6.2];
export const HATKA_LOOP = 33.3;
// The three lower rows, with room for two more between the pairs.
const hatkaRows = (columns, u0) => ({ columns, rows: 5, topY: HATKA_ROWS[1] + PALS.webbing / 2, ...(u0 !== undefined && { u0 }), blocked: [], sparse: true, gap: [1, 2] });
// Two channels around a front corner, beside the loop field and below it, on all four rows. Something there lies across the
// corner: `at` is the middle of the cloth it lies on, seen from above, and `turn` how far around that looks from the front.
// The top row can only be used here. Lower down it is the same webbing as the last column on the front, and that on the side.
const hatkaCorner = (side) => ({
  columns: 2, rows: 6, topY: HATKA_ROWS[0] + PALS.webbing / 2, tops: [HATKA_ROWS[0], HATKA_ROWS[1], 21.44, 16.36, HATKA_ROWS[2], HATKA_ROWS[3]].map((y) => y + PALS.webbing / 2), gap: [2, 3],
  blocked: [], sparse: true, narrow: true, corner: { side, at: [side * 11, 5.2], turn: 47 },
  shares: side > 0 ? [['front', 5], ['right', 0]] : [['left', 0], ['front', 0]],
});
// Worn by itself. Its bag is the one drawn for riding on a bigger pack.
Object.assign(PACKS, {
  hatka_12: {
    name: 'Hatka 12L',
    dims: { w: 25, h: 40, d: 15 },
    volume: [12, 12],
    weight: 480,
    style: 'hatka',
    lid: { type: 'none' },
    loopField: { w: 14.6, h: 10, y: HATKA_LOOP, proud: 0.3 },
    // Its shoulder straps stand up to `top`.
    harness: { type: 'hatka', top: 52 },
    // Four rows, in two pairs, run around the front from one side seam to the other: four channels either way from the
    // middle, and a short end. The outer ones are on its sides. The top row is mostly under the loop field, so only its
    // corners take anything.
    faces: {
      front: hatkaRows(6),
      left: { ...hatkaRows(1, 1.1), narrow: true },
      right: { ...hatkaRows(1, -4.9), narrow: true },
      corner_left: hatkaCorner(-1),
      corner_right: hatkaCorner(1),
    },
    straps: [],
    est: [
      'Webbing heights and shoulder strap positions are scaled from product photos',
      'Rolled down once it stands about 46 cm tall, though Savotta lists 40',
    ],
  },
});

// Belts are packs with one curved face. Channel counts, adjustment ranges (cm) and weights (g)
// are Savotta's, per size. The channels are centered on the wearer's back; the buckle is in front.
const VALJAS = { kind: 'belt', colors: ['black', 'green', 'brown'], volume: [0, 0], width: 5, straps: [] };
Object.assign(PACKS, {
  utility_belt: {
    ...VALJAS,
    name: 'Utility belt',
    sizes: {
      s_l: { label: 'S-L', channels: 20, range: [84, 144], weight: 170 },
      l_2xl: { label: 'L-2XL', channels: 24, range: [100, 160], weight: 185 },
    },
    // Can also be shortened from the other side of the buckle, down to nothing.
    shortens: true,
    light: true,
    est: ['Waist shape is a plain oval, so spacing around the hips is approximate'],
  },
  combat_belt: {
    ...VALJAS,
    name: 'Combat belt',
    sizes: {
      s_m: { label: 'S-M', channels: 18, range: [76, 111], weight: 245 },
      m_l: { label: 'M-L', channels: 22, range: [92, 127], weight: 285 },
      l_xl: { label: 'L-XL', channels: 26, range: [108, 142], weight: 325 },
    },
    est: ['Waist shape is a plain oval, so spacing around the hips is approximate'],
  },
  // A plate carrier is worn like a belt: its wearer faces +z, and its front plate bag is the taller of
  // the two at the bottom, standing on y = 0. layout.js works out its faces from the waist.
  varjelus: {
    kind: 'carrier',
    name: 'Varjelus plate carrier',
    colors: ['green', 'm05', 'multicam'],
    print: ['pals', 'loop'],
    volume: [0, 0],
    weight: 830,
    waist: { min: 85, max: 140 },
    straps: [],
    lid: { type: 'none' },
    // Each plate bag, and how far up the back one sits. `bend` is the radius it curves around.
    bag: { w: 26.4, h: 31, d: 2.9, bend: 46, lift: 5 },
    // Webbing heights, top edges. The chest has four rows edge to edge, the top one short, so straps use
    // the second and the fourth.
    chest: { columns: 6, tops: [26.75, 21.67] },
    backPanel: { columns: 6, rows: 6, topY: 33.2 },
    placardGrid: { columns: 6, rows: 4, topY: 19 },
    // The groin flap's webbing runs up and down, so pouches lie on their side: a column is a step down
    // the flap, and a row is one of its strips, from the wearer's left.
    flapGrid: { columns: 5, rows: 5, topY: 2 * PALS.rowPitch + PALS.webbing / 2, u0: 0.15 },
    // From the middle of the front: where the webbing starts, and how many columns have a third row.
    cummerbund: { s0: 12, topY: 13.1, most: 13, third: 3 },
    faceNames: { front: 'Chest', hip_left: 'Right side', hip_right: 'Left side' },
    est: ['Body shape is a plain oval, so spacing around the sides is approximate', 'Webbing heights are scaled from product photos'],
  },
});

// Duffel bags lie along x with the lid's hinge at the -x end. `main` is the main compartment and `pouch`
// the zipped one on its `face`, `u` off the middle of that face. `cover` is the lid: how far its hinge is from the end of
// the main compartment, its length and width, the width of its lining, and the strips of loop inside as
// [left, from, right, to], across from its middle and along from the hinge. Shut, it is a soft dome, measured up from the
// top edge of the side panels: `dome` is how high its middle is, how far from the hinge it gets there, and how square it is
// across, and `edge` how high the underside of its edge is at the hinge, along the sides and in the middle of the free end, and
// how far from the hinge it levels off. `zip` is how far under that edge the zip is along the sides and at the free end, and how
// much further in along the sides, and `pulls` where its two pulls are, from the middle of the free end. `door` lists the strips for the
// pouch's front, which opens downward. `loops` are the fields outside, 15 x 10 cm: how far their middle is
// from the middle of the bag, and how high. Each is centered on the panel it is sewn to, though photos taken at an angle
// make it look off. Along both long top edges, from the middle of the main compartment: `grip` is the distance between
// the two ends of a handle, and `tabs` are small loops of webbing. `rings` is how far the D-rings nearest the hinge are
// from that end, and how far the outer two at the other end are from its middle. `haul` is the short handle at each end:
// the distance between its ends, and its width.
const strips = (n) => Array.from({ length: n }, (_, k) => [-13.5, 1.6 + 10.2 * k, 13.5, 6.6 + 10.2 * k]);
const KEIKKA = {
  kind: 'duffel', colors: ['black', 'green', 'brown'], straps: [], tabs: [],
  opens: { lid: 'Lid', door: 'Zipped pouch' },
  door: [[-15.5, 2.6, 15.5, 7.6], [-15.5, 12.6, 15.5, 17.6]],
};
const KEIKKA_EST = ['Loop strips, lid outline and handle positions are scaled from product photos'];
Object.assign(PACKS, {
  keikka_30: {
    ...KEIKKA,
    name: 'Keikka 30L',
    dims: { w: 45, h: 25, d: 30 },
    volume: [30, 30],
    weight: 1180,
    main: { w: 45, d: 25 },
    // Only here is the zipped pouch on the long side.
    pouch: { face: 'front', w: 35, h: 23, d: 5, u: -2 },
    cover: { from: 2, l: 39.5, w: 24, lining: 18, strips: [[-7.6, 1.6, -2.6, 36], [2.6, 1.6, 7.6, 36]], dome: [6.4, 4, 2.2], edge: [-0.2, 4.1, 4.2, 12], zip: [0.5, 1.2, 1], pulls: [0, 2] },
    loops: { front: [-2, 10.5], right: [2.5, 11.5] },
    grip: 19.5,
    rings: [6.3, 9],
    haul: [12.5, 2.54],
    est: KEIKKA_EST,
  },
  keikka_50: {
    ...KEIKKA,
    name: 'Keikka 50L',
    dims: { w: 55, h: 25, d: 35 },
    volume: [50, 50],
    weight: 1420,
    main: { w: 50, d: 35 },
    pouch: { face: 'right', w: 34, h: 23, d: 5, u: 0 },
    cover: { from: 2, l: 44.5, w: 33, lining: 27, strips: strips(4), dome: [6.6, 5, 2.2], edge: [-0.3, 4.65, 5.5, 12], zip: [1.4, 0.9, 0], pulls: [-6, -9] },
    loops: { front: [-2.5, 13.5], right: [0, 9.5] },
    grip: 19.5,
    tabs: [0],
    rings: [6.3, 11],
    haul: [14, 5],
    est: KEIKKA_EST,
  },
  keikka_80: {
    ...KEIKKA,
    name: 'Keikka 80L',
    dims: { w: 80, h: 30, d: 35 },
    volume: [80, 80],
    weight: 1880,
    main: { w: 75, d: 35 },
    pouch: { face: 'right', w: 34, h: 23, d: 5, u: 0 },
    cover: { from: 2, l: 69.5, w: 33, lining: 27, strips: strips(6), dome: [6.9, 14, 4], edge: [-0.4, 0.6, 6.7, 6], zip: [1.7, 1.7, 0.6], pulls: [-5, -7.5] },
    loops: { front: [-2.5, 17], right: [0, 10] },
    grip: 24.5,
    tabs: [0, 27],
    rings: [11.5, 11],
    haul: [14, 5],
    // Straps with steel G-hooks over the lid.
    hookStraps: [-16.8, 16.8],
    est: KEIKKA_EST,
  },
});

// Small packs worn on the body, standing on y = 0 with their wearer facing +z. `bands` is how many pieces of
// webbing run front to back underneath. `bandY` is the middle of the upper of two rows of webbing: on the
// wings of a hip pack, or on the front of a chest pack, where `channelU` is how far from the middle the open channel
// on either side of its loop is. `wing` is how far a wing goes beyond the edge of the pack, and `wingBox` whether
// the belt is sewn to it with a crossed box. `topLoops` is how far from the middle the loops at the top of the back are,
// and `zipEnd` how high up its sides the zip ends. The Askare is made another way: `sewn` says how. Its webbing is two
// channels on either side of its loop field, `channelU` from the middle, in two rows further apart than those of a pouch,
// and 2 x 2 on both sides, all listed by their middles. Its wings are bare, and its belt is wider.
const SMALL = { straps: [], lid: { type: 'none' } };
Object.assign(PACKS, {
  kukkaro: {
    ...SMALL,
    kind: 'hip',
    name: 'Kukkaro',
    dims: { w: 20, h: 12, d: 5 },
    volume: [1.5, 1.5],
    weight: 215,
    waist: { min: 65, max: 144 },
    loopField: { w: 12, h: 5, y: 7.4, colors: { green: '#575b44', m05: '#575b44', brown: '#af9676' } },
    zipEnd: 6.3,
    bands: 3,
    bandY: 10.1,
    wing: 8.3,
    wingBox: true,
    faceNames: { hip_left: 'Right wing', hip_right: 'Left wing' },
    est: ['Drawn packed, so a little taller and fuller than the listed size', 'Wing and webbing positions are scaled from product photos', 'Waist shape is a plain oval'],
  },
  suur_kukkaro: {
    ...SMALL,
    kind: 'hip',
    name: 'Suur-Kukkaro',
    dims: { w: 25, h: 15, d: 7 },
    volume: [2.6, 2.6],
    weight: 260,
    waist: { min: 65, max: 150 },
    print: ['loop'],
    loopField: { w: 15, h: 10, y: 7.6, colors: { green: '#5b5b46', brown: '#af9676' } },
    zipEnd: 7,
    bands: 4,
    bandY: 12.5,
    wing: 8.3,
    topLoops: 6.9,
    faceNames: { hip_left: 'Right wing', hip_right: 'Left wing' },
    est: ['Drawn packed, so a little taller and fuller than the listed size', 'Wing and webbing positions are scaled from product photos', 'Waist shape is a plain oval'],
  },
  askare_7: {
    ...SMALL,
    kind: 'hip',
    name: 'Askare',
    dims: { w: 35, h: 20, d: 9 },
    volume: [7, 7],
    weight: 445,
    waist: { min: 75, max: 145 },
    loopField: { w: 15, h: 10, y: 10.8 },
    sewn: { front: [14.61, 6.99], sides: [10.4, 5.32], wing: [10, 4.2], belt: 4 },
    channelU: 12.3,
    bandY: 14.5,
    wing: 8.3,
    topLoops: 9.4,
    faceNames: { hip_left: 'Right wing', hip_right: 'Left wing', pals_left: 'Front, right side', pals_right: 'Front, left side', left: 'Right side', right: 'Left side' },
    est: ['Webbing and wing positions are scaled from product photos', 'Waist shape is a plain oval', 'How short the belt goes is a guess'],
  },
  rintamus: {
    ...SMALL,
    kind: 'chest',
    name: 'Rintamus',
    print: ['pals', 'loop'],
    // Its buckles are lighter than those on M05 pouches.
    hardware: { m05: '#76664e' },
    dims: { w: 25, h: 15, d: 7 },
    volume: [2.6, 2.6],
    weight: 380,
    loopField: { w: 15, h: 10, y: 7.4, colors: { green: '#5b5b46', brown: '#af9676' } },
    zipEnd: 6.6,
    // Savotta's text says five bands; its photos of the bottom show four.
    bands: 4,
    bandY: 10.7,
    channelU: 9.6,
    topLoops: 8.4,
    faceNames: { pals_left: 'Front, right side', pals_right: 'Front, left side' },
    est: ['Drawn packed, so a little taller and fuller than the listed size', 'Webbing positions are scaled from product photos', 'The harness is shown on an average torso', 'Webbing underneath: four bands, as in Savotta\'s photos; their text says five'],
  },
});

// Pads worn under a belt. Slim comes in three lengths; the app picks the one that leaves closest
// to the 15 to 30 cm front gap Savotta recommends.
export const BELT_PADS = {
  none: { label: 'None', thick: 0 },
  slim: { label: 'Slim', thick: 0.8, height: 8.5, sizes: [{ label: 'S-M', length: 70, weight: 140 }, { label: 'M-L', length: 80, weight: 160 }, { label: 'L-XL', length: 95, weight: 190 }] },
  three: { label: '3-piece', thick: 1, height: 12, length: 28, weight: 240 },
};
// PALS on the pack hip belts, by belt design. Distances run around the waist from the middle of
// the back: `s0` is where the first channel starts and `padEnd` where the padding stops. `y` is the
// belt's middle height at the back and toward the front, `top` the upper webbing edge above that.
export const HIP_BELTS = {
  kantamus: { columns: 3, rows: 1, s0: 12.2, padEnd: 28.8, y: [8.4, 5.4], from: 12, webbing: 5, top: 2.5, standoff: 0.94 },
  jaakari_l: { columns: 4, rows: 2, s0: 12.2, padEnd: 36, y: [8.6, 6], from: 10, webbing: 2.54, top: 3.8, standoff: 0.74 },
  jaakari_m: { columns: 4, rows: 1, s0: 12.6, padEnd: 32, y: [8.2, 5.6], from: 10, webbing: 2.54, top: 1.27, standoff: 0.74 },
};
for (const pk of Object.values(PACKS)) {
  const belt = HIP_BELTS[pk.harness?.belt];
  if (!belt) continue;
  for (const [face, hip] of [['hip_left', -1], ['hip_right', 1]]) pk.faces[face] = { columns: belt.columns, rows: belt.rows, topY: belt.top, blocked: [], hip, hipBelt: belt };
  if (pk.harness.belt !== 'jaakari_l') pk.est.push('Hip belt channel positions are scaled from product photos');
}

// Four-point harnesses. Their straps clip to the D-rings on the 3-piece pad, or loop around the belt.
export const HARNESSES = {
  none: { label: 'None', weight: 0 },
  h: { label: 'H', name: 'H-harness', weight: 170, colors: ['black', 'green', 'brown', 'm05', 'multicam'] },
  ex: { label: 'EX', name: 'EX-harness', weight: 145, colors: ['black', 'green', 'brown', 'm05', 'multicam'] },
};
// What goes on the front of a plate carrier. The front ends of its cummerbund close underneath.
export const PLACARDS = {
  none: { label: 'None', weight: 0 },
  pals: { label: 'PALS', name: 'PALS placard', weight: 105 },
  mags: { label: '3×2 mag', name: '3x2 AR15/AK placard', weight: 290 },
};
// Soft armor and padding that go on a plate carrier, each a setting that is on or off. Panels and
// plates are not counted.
export const CARRIER_ADDONS = {
  sides: { label: 'Side armour bags', name: 'Side armour bags (pair)', weight: 70, w: 24.5, h: 15, d: 0.9 },
  flap: { label: 'Groin flap', name: 'Groin flap', weight: 100, w: 25, h: 36, d: 1.1 },
  pads: { label: 'Comfort pads', name: 'Comfort pads (pair)', weight: 90, w: 25, h: 30, d: 0.5 },
};
export const WAIST = { min: 65, max: 150 };

export const STYLE_NAMES = { lidded: 'Lidded', zipped: 'Zipped', side: 'Side pouches', hip: 'Hip, chest and day packs', mag: 'Mag pouches', special: 'Small and special', medical: 'Medical', trinket: 'Trinket pouches', organizer: 'Elastic organizers' };

// A hip or chest pack hung on other gear. Its numbers are those in PACKS, where `of` is.
function hung(of, more) {
  const { name, kind, dims: { w, h, d }, volume, weight } = PACKS[of];
  return { name: `${name} ${kind} pack`, style: 'hip', of, dims: more.mount ? { w: h, h: w, d } : { w, h, d }, volume: volume[0], weight, ...more };
}

// footprint = [channels wide, rows tall]. palsTop = pouch top to the top edge of its first webbing
// row. backRows = the pouch's own webbing rows, counted down its straps in steps of one webbing width, so
// host rows are at 0, 2, 4 and so on. minRows = fewest host rows Savotta says still holds the pouch (its bottom then hangs).
// zipDrop = how far down each side a wrap-around zipper runs from the top. Side pouches leave the
// middle rows off their backs; the footprint still spans every row in between.
// `mount: 'straps'` marks gear that clips to the pack's compression straps instead of its webbing, and
// `mount: 'loop'` gear that sticks to hook-and-loop.
// `only` limits gear to packs or to belts. `colors` is what it comes in, if not everything.
// Where Savotta gives no `volume`, it is width x height x depth, which is what its own figures come to within a tenth or so,
// and `est` says so. What goes inside a duffel has none: its liters are the bag's already.
export const POUCHES = {
  lidded_gp_3x4: {
    name: 'Lidded GP 3x4',
    style: 'lidded',
    dims: { w: 12, h: 20, d: 8 },
    footprint: [3, 4],
    palsTop: 0.4,
    backRows: [1, 2, 3, 5, 6],
    volume: 2,
    weight: 145,
    lidH: 8.4,
    est: [],
  },
  lidded_gp_4x5: {
    name: 'Lidded GP 4x5',
    style: 'lidded',
    dims: { w: 16, h: 26, d: 13 },
    footprint: [4, 5],
    palsTop: 0.3,
    backRows: [1, 2, 3, 5, 7, 8],
    volume: 6,
    weight: 210,
    lidH: 9,
    est: [],
  },
  zipped_gp_2x2: {
    name: 'Zipped GP 2x2',
    style: 'zipped',
    dims: { w: 10, h: 11, d: 6 },
    footprint: [2, 2],
    palsTop: 0.3,
    backRows: [1, 2, 3],
    volume: 0.65,
    weight: 105,
    zipDrop: 6.5,
    est: [],
  },
  zipped_gp_3x3: {
    name: 'Zipped GP 3x3',
    style: 'zipped',
    dims: { w: 14, h: 16, d: 8 },
    footprint: [3, 3],
    palsTop: 0.3,
    backRows: [1, 2, 3, 5],
    volume: 1.8,
    weight: 155,
    zipDrop: 8,
    // One row of 2-channel PALS low on each side panel, below where the zipper ends.
    // top = pouch top to the top edge of the first side row.
    sidePals: { columns: 2, rows: 1, top: 8.5 },
    est: [],
  },
  zipped_gp_3x4: {
    name: 'Zipped GP 3x4',
    style: 'zipped',
    dims: { w: 14, h: 22, d: 8 },
    footprint: [3, 4],
    palsTop: 0.4,
    backRows: [1, 2, 3, 5, 6],
    volume: 2.45,
    weight: 190,
    zipDrop: 9.5,
    sidePals: { columns: 2, rows: 2, top: 10 },
    est: [],
  },
  // No longer made. `arch` is how far in from its sides the top starts to curve down, and how far down it gets.
  horizontal_1l: {
    name: 'Horizontal pouch 1L',
    style: 'zipped',
    dims: { w: 20, h: 11, d: 5 },
    footprint: [4, 2],
    palsTop: 0.4,
    backRows: [1, 3],
    volume: 1,
    weight: 100,
    zipDrop: 5.6,
    arch: [4.2, 1.3],
    colors: ['black', 'green'],
    est: [],
  },
  horizontal_3l: {
    name: 'Horizontal pouch 3L',
    style: 'zipped',
    dims: { w: 25, h: 15, d: 8 },
    footprint: [4, 2],
    palsTop: 1.3,
    backRows: [1, 3],
    volume: 3,
    weight: 130,
    zipDrop: 8.6,
    arch: [4.2, 1.3],
    colors: ['black', 'green'],
    est: [],
  },
  vertical_2l: {
    name: 'Vertical pouch 2L',
    style: 'zipped',
    dims: { w: 14, h: 24, d: 6 },
    footprint: [3, 3],
    palsTop: 4.4,
    backRows: [1, 3, 5],
    volume: 2,
    weight: 120,
    zipDrop: 11.5,
    arch: [4.6, 2],
    colors: ['black', 'green'],
    est: ['palsTop'],
  },
  vertical_4l: {
    name: 'Vertical pouch 4L',
    style: 'zipped',
    dims: { w: 17, h: 26, d: 9 },
    footprint: [4, 3],
    palsTop: 5.2,
    backRows: [1, 3, 5],
    volume: 4,
    weight: 150,
    zipDrop: 13,
    arch: [5.6, 2.6],
    colors: ['black', 'green'],
    est: [],
  },
  vertical_6l: {
    name: 'Vertical pouch 6L',
    style: 'zipped',
    dims: { w: 17, h: 30, d: 12 },
    footprint: [4, 3],
    palsTop: 6.8,
    backRows: [1, 3, 5],
    volume: 6,
    weight: 215,
    zipDrop: 17,
    arch: [5.6, 2.6],
    colors: ['black', 'green', 'm05'],
    est: ['palsTop'],
  },
  side_pouch_4l: {
    name: 'Side pouch 4L',
    style: 'side',
    only: 'pack',
    dims: { w: 13, h: 30, d: 9 },
    footprint: [3, 5],
    minRows: 4,
    palsTop: 0.2,
    backRows: [1, 3, 7, 9],
    volume: 4,
    weight: 200,
    zipDrop: 16.5,
    est: [],
  },
  side_pouch_6l: {
    name: 'Side pouch 6L',
    style: 'side',
    only: 'pack',
    dims: { w: 17, h: 35, d: 9 },
    footprint: [4, 6],
    minRows: 5,
    palsTop: 0.2,
    backRows: [1, 3, 9, 11],
    volume: 6,
    weight: 240,
    zipDrop: 14,
    est: [],
  },
  side_pouch_8l: {
    name: 'Side pouch 8L',
    style: 'side',
    only: 'pack',
    dims: { w: 17, h: 40, d: 11 },
    footprint: [4, 7],
    minRows: 5,
    palsTop: 0.2,
    backRows: [1, 3, 11, 13],
    volume: 8,
    weight: 270,
    zipDrop: 18,
    est: [],
  },
  side_pouch_12l: {
    name: 'Side pouch 12L',
    style: 'side',
    only: 'pack',
    dims: { w: 21, h: 45, d: 12 },
    footprint: [5, 8],
    minRows: 7,
    palsTop: 0.2,
    backRows: [1, 3, 13, 15],
    volume: 12,
    weight: 320,
    zipDrop: 21,
    est: [],
  },
  askare: {
    name: 'Askare hip pack',
    style: 'hip',
    // Clips to a pack's side compression straps, standing on end with its zip to one side. These
    // are its dimensions that way up; worn on the hip it is 35 wide and 20 high.
    mount: 'straps',
    only: 'pack',
    dims: { w: 20, h: 35, d: 9 },
    footprint: [0, 0],
    palsTop: 0,
    // Distance from its middle to each of the two webbing rows the buckles sit on.
    strapRow: 9.4,
    buckleU: 5.6,
    volume: 7,
    weight: 445,
    est: [],
  },
  askare_belt: {
    name: 'Askare hip pack',
    style: 'hip',
    // Threaded onto the belt through its open back compartment, the way it is worn.
    only: 'belt',
    dims: { w: 35, h: 20, d: 9 },
    footprint: [9, 1],
    palsTop: 2.2,
    volume: 7,
    weight: 445,
    est: ['palsTop'],
  },
  hatka_12l: {
    name: 'Hatka 12L',
    style: 'hip',
    mount: 'straps',
    only: 'pack',
    dims: { w: 25, h: 40, d: 15 },
    footprint: [0, 0],
    palsTop: 0,
    strapRow: 10.01,
    // Rolled down once, as Savotta shows it, it stands this much taller than the 40 cm they list.
    over: 6,
    // The two webbing rows used sit a little above its middle.
    strapMid: 1.29,
    buckleU: 9.6,
    volume: 12,
    weight: 480,
    est: [],
  },
  // Standing on end between the pack's compression straps, its top to the left. They hook on at its sides: into
  // the loops along its top, and the webbing underneath it. `strapRow` and `sideZ`, how far off the pack that
  // is, are for the left and the right side.
  suur_kukkaro_clip: hung('suur_kukkaro', { mount: 'straps', only: 'pack', footprint: [0, 0], palsTop: 0, strapRow: [6.9, 7.62], sideZ: [0.5, 1.8], est: [] }),
  rintamus_clip: hung('rintamus', { mount: 'straps', only: 'pack', footprint: [0, 0], palsTop: 0, strapRow: [8.4, 7.62], sideZ: [0.5, 1.8], est: [] }),
  // On a belt, which goes through the open compartment behind them.
  kukkaro_belt: hung('kukkaro', { only: 'belt', footprint: [5, 1], palsTop: 1.6, est: ['palsTop'] }),
  suur_kukkaro_belt: hung('suur_kukkaro', { only: 'belt', footprint: [7, 1], palsTop: 1.8, est: ['palsTop'] }),
  // The 1-mag lid closes at two heights, 19 to 23 cm; this is the middle.
  mag_1: {
    name: '1-mag pouch AR15-AK',
    style: 'mag',
    dims: { w: 8, h: 21, d: 3 },
    footprint: [2, 4],
    palsTop: 1.1,
    backRows: [1, 3, 5],
    volume: 0.5,
    weight: 95,
    est: ['volume'],
  },
  mag_2_ar15: {
    name: '2-mag pouch AR15',
    style: 'mag',
    dims: { w: 8, h: 19, d: 5 },
    footprint: [2, 3],
    palsTop: 2.7,
    backRows: [1, 3, 5],
    volume: 0.75,
    weight: 100,
    est: ['volume'],
  },
  mag_2_ak: {
    name: '2-mag pouch AK',
    style: 'mag',
    dims: { w: 8, h: 23, d: 5 },
    footprint: [2, 4],
    palsTop: 4.7,
    backRows: [1, 3, 5],
    volume: 0.9,
    weight: 115,
    est: ['volume'],
  },
  mag_2_ar10: {
    name: '2-mag pouch AR10',
    style: 'mag',
    dims: { w: 8, h: 17, d: 6 },
    footprint: [2, 3],
    palsTop: 4.1,
    backRows: [1, 2, 3],
    volume: 0.8,
    weight: 105,
    est: ['volume'],
  },
  mag_ot_rifle: {
    name: 'OT mag pouch AR15-AK',
    style: 'mag',
    dims: { w: 8, h: 14, d: 3 },
    footprint: [2, 3],
    palsTop: 0.9,
    backRows: [1, 2, 3],
    volume: 0.35,
    weight: 80,
    openTop: true,
    est: ['volume'],
  },
  mag_ot_pistol: {
    name: 'OT mag pouch pistol',
    style: 'mag',
    dims: { w: 5, h: 11, d: 3 },
    footprint: [1, 2],
    palsTop: 1,
    backRows: [1, 2],
    volume: 0.15,
    weight: 38,
    openTop: true,
    est: ['volume'],
  },
  multitool_pouch: {
    name: 'Multitool pouch',
    style: 'special',
    dims: { w: 5, h: 13, d: 2 },
    footprint: [1, 2],
    palsTop: 0.6,
    backRows: [1],
    volume: 0.15,
    weight: 45,
    est: ['volume'],
  },
  etool_pouch: {
    name: 'Trifold E-tool pouch',
    style: 'special',
    dims: { w: 16, h: 25, d: 7 },
    footprint: [2, 2],
    palsTop: 3.5,
    backRows: [1, 2, 3],
    volume: 2.8,
    weight: 150,
    est: ['volume'],
  },
  dump_pouch: {
    name: 'Dump pouch',
    style: 'special',
    dims: { w: 13, h: 30, d: 13 },
    footprint: [2, 2],
    palsTop: 1.2,
    backRows: [1, 2],
    volume: 5,
    weight: 150,
    est: [],
  },
  sifak_horizontal: {
    name: 'S-IFAK pouch, horizontal',
    style: 'medical',
    dims: { w: 21, h: 10, d: 7 },
    footprint: [4, 2],
    palsTop: 0.5,
    backRows: [1, 2, 3],
    volume: 1.45,
    weight: 85,
    est: ['volume'],
  },
  sifak_vertical: {
    name: 'S-IFAK pouch, vertical',
    style: 'medical',
    dims: { w: 10, h: 21, d: 7 },
    footprint: [2, 3],
    palsTop: 4.3,
    backRows: [1, 3],
    volume: 1.45,
    weight: 80,
    est: ['volume'],
  },
  tourniquet_pouch: {
    name: 'Tourniquet pouch',
    style: 'medical',
    dims: { w: 5, h: 15, d: 4 },
    footprint: [1, 2],
    palsTop: 1.2,
    backRows: [1, 3],
    volume: 0.3,
    weight: 65,
    est: ['volume'],
  },
  // Hook-backed gear sticks to loop instead of webbing. `hook` is the panel of hook on its back, and `loops` how
  // many big loops an organizer has.
  ...Object.fromEntries([[10, 15, 3.6, [7.5, 11.5], 37], [15, 20, 4.6, [11, 15.5], 64], [20, 30, 5.4, [15, 23], 90]].map(([w, h, d, hook, weight]) => [`trinket_${w}x${h}`, {
    name: `Trinket pouch ${w}x${h}`, style: 'trinket', mount: 'loop', dims: { w, h, d }, hook, weight, colors: ['black', 'green', 'orange'], est: ['d', 'hook'],
  }])),
  // Boxes with a clear front, and one strip of hook across their back.
  ...Object.fromEntries([[25, 12, 110], [15, 15, 90]].map(([w, h, weight]) => [`med_organizer_${w}x${h}`, {
    name: `Med organizer ${w}x${h}`, style: 'medical', mount: 'loop', dims: { w, h, d: 7 }, hook: [w - 2, 5], weight, colors: ['orange', 'white', 'black', 'green', 'brown'], est: ['hook'],
  }])),
  ...Object.fromEntries([[2, 11, 16], [3, 16, 22], [4, 20, 28]].map(([n, w, weight]) => [`organizer_x${n}`, {
    name: `Elastic organizer X${n}`, style: 'organizer', mount: 'loop', dims: { w, h: 5, d: 2.3 }, hook: [Math.round(42 * n + 16) / 10, 5], loops: n, weight, colors: ['black'], est: ['hook'],
  }])),
};

export const DEFAULT_LOADOUTS = {
  utility_belt: {
    pouches: [
      { type: 'zipped_gp_3x4', color: 'green', face: 'belt', col: 3, row: 0 },
      { type: 'lidded_gp_3x4', color: 'green', face: 'belt', col: 14, row: 0 },
      { type: 'multitool_pouch', color: 'green', face: 'belt', col: 1, row: 0 },
      { type: 'zipped_gp_2x2', color: 'green', face: 'belt', col: 9, row: 0 },
    ],
    packColor: 'green',
    size: 's_l',
    waist: 95,
    pad: 'slim',
    padColor: 'green',
  },
  combat_belt: {
    pouches: [
      { type: 'mag_2_ar15', color: 'black', face: 'belt', col: 3, row: 0 },
      { type: 'sifak_horizontal', color: 'black', face: 'belt', col: 9, row: 0 },
      { type: 'dump_pouch', color: 'black', face: 'belt', col: 16, row: 0 },
    ],
    packColor: 'black',
    size: 'm_l',
    waist: 98,
    pad: 'three',
    padColor: 'black',
    harness: 'ex',
    harnessColor: 'black',
  },
  varjelus: {
    pouches: [
      { type: 'mag_ot_rifle', color: 'm05', face: 'placard', col: 0, row: 0 },
      { type: 'mag_ot_rifle', color: 'm05', face: 'placard', col: 2, row: 0 },
      { type: 'mag_ot_rifle', color: 'm05', face: 'placard', col: 4, row: 0 },
    ],
    packColor: 'm05',
    waist: 95,
    placard: 'pals',
  },
  keikka_30: { pouches: [], packColor: 'green', patch: 'happy_green' },
  keikka_50: {
    pouches: [
      { type: 'trinket_15x20', color: 'orange', face: 'lid_in', col: 0, row: 20 },
      { type: 'trinket_15x20', color: 'orange', face: 'lid_in', col: 15, row: 20 },
      { type: 'trinket_20x30', color: 'black', face: 'lid_in', col: 0, row: 0, turn: true },
    ],
    packColor: 'black',
    patch: null,
    lid: true,
  },
  keikka_80: { pouches: [], packColor: 'green', patch: null, lid: true, door: true },
  kukkaro: { pouches: [], packColor: 'green', patch: null, waist: 95 },
  suur_kukkaro: { pouches: [], packColor: 'brown', patch: null, waist: 95 },
  askare_7: { pouches: [], packColor: 'green', patch: null, waist: 95 },
  rintamus: { pouches: [], packColor: 'm05', patch: null },
  kahakka_15: { pouches: [], packColor: 'green', patch: 'happy_green', lidRouting: 'under' },
  kahakka_25: { pouches: [], packColor: 'm05', patch: 'happy_green', lidRouting: 'under' },
  niukka_20: { pouches: [], packColor: 'brown', patch: 'happy_black', lidRouting: 'under' },
  medic_18: {
    pouches: [
      { type: 'med_organizer_25x12', color: 'orange', face: 'main', col: 0, row: 0 },
      { type: 'med_organizer_25x12', color: 'orange', face: 'main', col: 0, row: 12 },
      { type: 'med_organizer_25x12', color: 'orange', face: 'main', col: 0, row: 24 },
      { type: 'sifak_vertical', color: 'green', face: 'right', col: 0, row: 1 },
      { type: 'tourniquet_pouch', color: 'green', face: 'left', col: 1, row: 1 },
    ],
    packColor: 'green',
    patch: null,
    main: true,
  },
  hatka_12: { pouches: [], packColor: 'black', patch: 'happy_black' },
  jaakari_s: {
    pouches: [
      { type: 'lidded_gp_3x4', color: 'black', face: 'front', col: 0, row: 0 },
      { type: 'lidded_gp_3x4', color: 'black', face: 'front', col: 3, row: 0 },
      { type: 'side_pouch_4l', color: 'black', face: 'left', col: 1, row: 0 },
      { type: 'side_pouch_4l', color: 'black', face: 'right', col: 0, row: 0 },
    ],
    packColor: 'black',
    patch: 'happy_black',
    lidRouting: 'under',
  },
  jaakari_m: {
    pouches: [
      { type: 'side_pouch_4l', color: 'green', face: 'left', col: 1, row: 0 },
      { type: 'side_pouch_4l', color: 'green', face: 'right', col: 0, row: 0 },
    ],
    packColor: 'green',
    lidRouting: 'under',
  },
  jaakari_xl: {
    pouches: [
      { type: 'side_pouch_8l', color: 'green', face: 'left', col: 1, row: 0 },
      { type: 'side_pouch_8l', color: 'green', face: 'right', col: 0, row: 0 },
    ],
    packColor: 'green',
    lidRouting: 'under',
  },
  kantamus_60: {
    pouches: [
      { type: 'hatka_12l', color: 'brown', face: 'front', col: 0, row: 0 },
      { type: 'side_pouch_8l', color: 'brown', face: 'left', col: 1, row: 0 },
      { type: 'side_pouch_8l', color: 'brown', face: 'right', col: 1, row: 0 },
    ],
    packColor: 'brown',
    lidRouting: 'under',
  },
  jaakari_l: {
    pouches: [
      { type: 'askare', color: 'black', face: 'front', col: 0, row: 0 },
      { type: 'side_pouch_6l', color: 'black', face: 'left', col: 0, row: 0 },
      { type: 'side_pouch_6l', color: 'black', face: 'right', col: 0, row: 0 },
    ],
    packColor: 'black',
    lidRouting: 'under',
  },
  kantamus_40: {
    pouches: [{ type: 'lidded_gp_4x5', color: 'black', face: 'front', col: 1, row: 0 }],
    packColor: 'black',
    lidRouting: 'over',
  },
};
