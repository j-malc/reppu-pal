// Fabric, webbing and hardware materials. Every texture is drawn here in code.
import * as THREE from 'three';
import { COLORS } from './gear.js';

function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fractal value noise over the unit square, in [0, 1]. Every lattice period divides the square,
// so the field tiles seamlessly.
function noiseField(seed, periods) {
  const layers = periods.map((p, i) => ({ p, g: Array.from({ length: p * p }, rng(seed + i * 101)) }));
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    for (const { p, g } of layers) {
      const fx = x * p;
      const fy = y * p;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = smooth(fx - ix);
      const ty = smooth(fy - iy);
      const at = (i, j) => g[(j % p) * p + (i % p)];
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
      const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      sum += (a + (b - a) * ty) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

// The same kind of noise for every pixel of a W x W picture, a row at a time, which is far quicker. `wide` stretches it
// sideways, and `rough` is how much each finer period counts for.
function noisePicture(W, { seed, periods, wide = 1, rough = 0.5 }) {
  const out = new Float32Array(W * W);
  const total = periods.reduce((sum, _, i) => sum + rough ** i, 0);
  const smooth = (t) => t * t * (3 - 2 * t);
  periods.forEach((p, i) => {
    const q = p / wide;
    const g = Float32Array.from({ length: p * q }, rng(seed + i * 101));
    const amp = rough ** i / total;
    const row = new Float32Array(q + 1);
    const across = Float32Array.from({ length: W }, (_, x) => ((x + 0.5) / W) * q);
    const [cell, blend] = [Uint16Array.from(across, Math.floor), across.map((u) => smooth(u % 1))];
    for (let y = 0; y < W; y++) {
      const at = ((y + 0.5) / W) * p;
      const [above, below] = [Math.floor(at) * q, ((Math.floor(at) + 1) % p) * q];
      const t = smooth(at % 1);
      for (let k = 0; k < q; k++) row[k] = amp * (g[above + k] + (g[below + k] - g[above + k]) * t);
      row[q] = row[0];
      for (let x = 0; x < W; x++) out[y * W + x] += row[cell[x]] + (row[cell[x] + 1] - row[cell[x]]) * blend[x];
    }
  });
  return out;
}

// Later layers paint over earlier ones wherever their noise exceeds `cut`, fading in over `soft`. `near` keeps a layer
// close to another: [which, how much]. Colors, how much there is of each and the size of the marks are measured in
// Savotta's photos of the Niukka, Kahakka and Kantamus.
const PATTERNS = {
  // Finnish M05 woodland: ragged patches of olive green over a yellower light green. The dark ones mostly lie
  // inside the brown.
  m05: {
    base: '#746b2c',
    layers: [
      { color: '#4a4c2b', seed: 13, periods: [15, 30, 60, 120], wide: 1.25, rough: 0.82, cut: 0.445 },
      { color: '#7a5f43', seed: 71, periods: [15, 30, 60, 120], wide: 1.25, rough: 0.82, cut: 0.567, near: [2, 0.8] },
      { color: '#363031', seed: 59, periods: [14, 28, 56, 112], rough: 0.72, cut: 0.611 },
    ],
  },
  // Loop comes with a print of its own: grayer and blurred here, browner and with larger marks in MultiCam.
  m05loop: {
    base: '#6c6e40',
    layers: [
      { color: '#43452b', seed: 7, periods: [20, 40, 80], rough: 0.7, cut: 0.4, soft: 0.11 },
      { color: '#6e6046', seed: 19, periods: [18, 36, 72], rough: 0.7, cut: 0.579, soft: 0.1 },
      { color: '#1f2023', seed: 31, periods: [20, 40, 80], rough: 0.62, cut: 0.628, soft: 0.08 },
    ],
  },
  // Webbing's own print is paler than the cloth beside it, here with more gray and brown.
  m05web: {
    base: '#656b50',
    layers: [
      { color: '#555841', seed: 3, periods: [14, 28, 56], rough: 0.62, cut: 0.545 },
      { color: '#8d9862', seed: 17, periods: [14, 28, 56, 112], rough: 0.68, cut: 0.553 },
      { color: '#877561', seed: 41, periods: [13, 26, 52, 104], rough: 0.68, cut: 0.572 },
      { color: '#4a4741', seed: 59, periods: [16, 32, 64, 128], rough: 0.62, cut: 0.639 },
    ],
  },
  // Beige fading into light olive and brown, with smooth marks lying on their side.
  multicam: {
    base: '#947d64',
    layers: [
      { color: '#8e7d57', seed: 5, periods: [12, 24], wide: 2, cut: 0.423, soft: 0.12 },
      { color: '#6c523f', seed: 29, periods: [14, 28], wide: 2, cut: 0.63, soft: 0.09 },
      { color: '#575d3b', seed: 19, periods: [18, 36, 72], wide: 1.5, rough: 0.6, cut: 0.619, soft: 0.03 },
      { color: '#baad95', seed: 63, periods: [28, 56], wide: 2, cut: 0.694, soft: 0.04 },
      { color: '#3b2a22', seed: 47, periods: [30, 60], wide: 2, cut: 0.682, soft: 0.035 },
    ],
  },
  // Mostly brown, with bands of olive that fade into yellow.
  multicamweb: {
    base: '#8d664a',
    layers: [
      { color: '#b39f6d', seed: 5, periods: [12, 24], rough: 0.4, cut: 0.578, soft: 0.05 },
      { color: '#7f7b52', seed: 23, periods: [12, 24, 48], rough: 0.4, cut: 0.588, soft: 0.05 },
      { color: '#594b3e', seed: 37, periods: [15, 30], rough: 0.4, cut: 0.725, soft: 0.035 },
      { color: '#d1c4a7', seed: 71, periods: [24, 48], rough: 0.4, cut: 0.803, soft: 0.03 },
    ],
  },
  multicamloop: {
    base: '#6c5336',
    layers: [
      { color: '#897c46', seed: 3, periods: [14, 28, 56], rough: 0.45, cut: 0.562, soft: 0.03 },
      { color: '#58613a', seed: 22, periods: [14, 28, 56], rough: 0.45, cut: 0.531, soft: 0.03 },
      { color: '#867c61', seed: 33, periods: [20, 40], cut: 0.738, soft: 0.04 },
      { color: '#302216', seed: 48, periods: [22, 44], cut: 0.692, soft: 0.05 },
    ],
  },
};
const PATTERN_PX = 512;
export const UV_SPAN = 50; // cm of fabric covered by one pattern tile

const textures = new Map();
function canvasTexture(w, h, paint, srgb) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d', { willReadFrequently: true }), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function patternTexture(name) {
  if (textures.has(name)) return textures.get(name);
  const { base, layers } = PATTERNS[name];
  const rgb = (c) => { const v = parseInt(c.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
  const t = canvasTexture(PATTERN_PX, PATTERN_PX, (ctx, W) => {
    const noise = layers.map((l) => noisePicture(W, l));
    const colors = layers.map((l) => rgb(l.color));
    const under = rgb(base);
    const img = ctx.createImageData(W, W);
    for (let i = 0; i < W * W; i++) {
      // From the top layer down, until nothing below it shows.
      let [r, g, b, left] = [0, 0, 0, 1];
      for (let n = layers.length - 1; n >= 0 && left > 0; n--) {
        const { cut, soft = 0.012, near } = layers[n];
        const v = near ? (noise[n][i] + near[1] * noise[near[0]][i]) / (1 + near[1]) : noise[n][i];
        const k = Math.min(1, Math.max(0, (v - cut) / soft + 0.5));
        const share = left * k * k * (3 - 2 * k);
        const c = colors[n];
        r += share * c[0];
        g += share * c[1];
        b += share * c[2];
        left -= share;
      }
      const o = 4 * i;
      img.data[o] = r + left * under[0];
      img.data[o + 1] = g + left * under[1];
      img.data[o + 2] = b + left * under[2];
      img.data[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  textures.set(name, t);
  return t;
}

// Paints a normal map from a height function sampled on a wrapping pixel grid.
function normalTexture(w, h, height, strength) {
  return canvasTexture(w, h, (ctx) => {
    const H = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = height(x, y);
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (i, j) => H[((j + h) % h) * w + ((i + w) % w)];
      const nx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const ny = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      img.data.set([127.5 + (127.5 * nx) / len, 127.5 + (127.5 * ny) / len, 127.5 + 127.5 / len, 255], 4 * (y * w + x));
    }
    ctx.putImageData(img, 0, 0);
  }, false);
}

// Cordura: a plain weave of thick, slightly uneven threads.
const WEAVE_CM = 3.2;
const WEAVE_PX = 256;
const THREADS = 32;
function weaveCell(x, y) {
  const s = WEAVE_PX / THREADS;
  const i = Math.floor(x / s);
  const j = Math.floor(y / s);
  const fx = (x % s) / s - 0.5 + 0.5 / s;
  const fy = (y % s) / s - 0.5 + 0.5 / s;
  return { i, j, warp: (i + j) % 2 === 0, fx, fy };
}
let weave;
function weaveMaps() {
  if (weave) return weave;
  const r = rng(7);
  // No two threads are quite the same shade. Each makes up for the ones beside it: left to chance, a few light threads
  // together show as stripes from further away, and every 3 cm again.
  const threads = () => {
    const by = Array.from({ length: THREADS }, r);
    return by.map((v, i) => 0.965 + 0.028 * (by.at(i - 1) - 2 * v + by[(i + 1) % THREADS]));
  };
  const tone = [...threads(), ...threads()];
  const map = canvasTexture(WEAVE_PX, WEAVE_PX, (ctx, W) => {
    const img = ctx.createImageData(W, W);
    const grain = rng(9);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const c = weaveCell(x, y);
      const edge = c.warp ? Math.abs(c.fx) : Math.abs(c.fy);
      const v = 255 * (c.warp ? tone[c.i] : tone[THREADS + c.j]) * (1 - 0.5 * edge * edge * 4 * 0.6) * (0.96 + 0.04 * grain());
      img.data.set([v, v, v, 255], 4 * (y * W + x));
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  const normalMap = normalTexture(WEAVE_PX, WEAVE_PX, (x, y) => {
    const c = weaveCell(x, y);
    const across = c.warp ? c.fx : c.fy;
    const along = c.warp ? c.fy : c.fx;
    return Math.cos(across * Math.PI) * (0.6 + 0.4 * Math.cos(along * Math.PI));
  }, 1.1);
  for (const t of [map, normalMap]) t.repeat.setScalar(UV_SPAN / WEAVE_CM);
  weave = { map, normalMap };
  return weave;
}

// Loop pile: a dense, uneven fuzz of tiny curls.
let pile;
function pileMaps() {
  if (pile) return pile;
  const at = noiseField(63, [64, 128]);
  const map = canvasTexture(WEAVE_PX, WEAVE_PX, (ctx, W) => {
    const img = ctx.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const v = 255 * Math.min(1, 0.72 + 0.32 * at(x / W, y / W));
      img.data.set([v, v, v, 255], 4 * (y * W + x));
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  const normalMap = normalTexture(WEAVE_PX, WEAVE_PX, (x, y) => at(((x + WEAVE_PX) % WEAVE_PX) / WEAVE_PX, ((y + WEAVE_PX) % WEAVE_PX) / WEAVE_PX), 1.6);
  for (const t of [map, normalMap]) t.repeat.setScalar(UV_SPAN / WEAVE_CM);
  pile = { map, normalMap };
  return pile;
}

// Loop of the kind that is sewn on outside: knitted in fine upright ribs, no two stitches the same shade.
let knit;
function knitMaps() {
  if (knit) return knit;
  const [ribs, rows] = [20, 24];
  const r = rng(51);
  const tone = Array.from({ length: ribs * rows }, () => 0.92 + 0.08 * r());
  const cell = (x, y) => {
    const [a, b] = [(x / WEAVE_PX) * ribs, (y / WEAVE_PX) * rows];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    return { i, j, up: Math.sin((a - i) * Math.PI) ** 0.7 * (0.55 + 0.45 * Math.sin((b - j) * Math.PI)) };
  };
  const map = canvasTexture(WEAVE_PX, WEAVE_PX, (ctx, W) => {
    const img = ctx.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const { i, j, up } = cell(x + 0.5, y + 0.5);
      const v = 255 * tone[j * ribs + i] * (0.7 + 0.36 * up);
      img.data.set([v, v, v, 255], 4 * (y * W + x));
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  knit = { map, normalMap: normalTexture(WEAVE_PX, WEAVE_PX, (x, y) => cell(((x + WEAVE_PX) % WEAVE_PX) + 0.5, ((y + WEAVE_PX) % WEAVE_PX) + 0.5).up, 1) };
  for (const t of Object.values(knit)) t.repeat.setScalar(UV_SPAN / WEAVE_CM);
  return knit;
}

// Webbing: rows of ribs with a pale fleck, tighter edges. u runs along the strap (1 = one width).
const webbing = new Map();
function webbingMaps(edged = true) {
  if (webbing.has(edged)) return webbing.get(edged);
  const W = 128;
  const H = 128;
  const ribs = 16;
  const rows = edged ? 9 : 10;
  const cell = (x, y) => {
    const j = Math.floor((y / H) * rows);
    const fx = ((x / W) * ribs + (j % 2) * 0.5) % 1;
    const fy = ((y / H) * rows) % 1;
    return Math.sin(fx * Math.PI) * Math.sin(fy * Math.PI);
  };
  const map = canvasTexture(W, H, (ctx) => {
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const edge = edged && Math.min(y, H - 1 - y) < 5 ? 0.8 : 1;
      const v = 255 * edge * (0.62 + 0.38 * cell(x, y));
      img.data.set([v, v, v, 255], 4 * (y * W + x));
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  const normalMap = normalTexture(W, H, cell, 2.4);
  webbing.set(edged, { map, normalMap });
  return webbing.get(edged);
}

const ELASTIC = { green: '#4c4339', m05: '#575249', multicam: '#6b5a44' };

// Staggered oval holes, about three to a centimetre.
let holes = null;
function spacerMesh() {
  holes ??= canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#2b2b2d';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#0c0c0d';
    for (const [x, y] of [[16, 16], [48, 48]]) { ctx.beginPath(); ctx.ellipse(x, y, 10, 12, 0, 0, 7); ctx.fill(); }
  }, true);
  holes.wrapS = holes.wrapT = THREE.RepeatWrapping;
  holes.repeat.setScalar(UV_SPAN / 0.7);
  return holes;
}

// Open mesh of pockets: thin threads around big holes, and the dark behind them.
let pocket = null;
function pocketMesh() {
  pocket ??= canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 64, 64);
    for (const [grow, shade] of [[1.5, '#8a8a8a'], [0, '#222222']]) {
      ctx.fillStyle = shade;
      for (const [x, y] of [[16, 16], [48, 48]]) { ctx.beginPath(); ctx.ellipse(x, y, 15.5 + grow, 17.5 + grow, 0, 0, 7); ctx.fill(); }
    }
  }, true);
  pocket.repeat.setScalar(UV_SPAN / 0.68);
  return pocket;
}

// Sports mesh for trinket pouches: big oval holes in staggered rows, `NET` cm from one to the next along
// a row and down a column. Through a single layer you look into the dark, and where it is folded double
// mostly onto the layer behind.
const NET = [0.49, 0.59];
let net = null;
function netMaps() {
  if (net) return net;
  const n = 4;
  const W = 256;
  const cell = W / n;
  const step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const r = rng(3);
  // For each point, how far it is from the middle of the nearest hole, where 1 is the rim, and what
  // shows there.
  const rim = new Float32Array(W * W).fill(9);
  const single = new Float32Array(W * W);
  const double = new Float32Array(W * W);
  for (let k = 0; k < 2 * n * n; k++) {
    const [cx, cy] = [((k >> 1) % n + 0.25 + (k % 2) / 2) * cell, (Math.floor(k / 2 / n) + 0.25 + (k % 2) / 2) * cell];
    const [a, b, tone, sx, sy] = [0.092 * (0.94 + 0.12 * r()), 0.132 * (0.94 + 0.12 * r()), r(), (r() < 0.5 ? -1 : 1) * (0.12 + 0.07 * r()), 0.24 * (r() - 0.5)];
    for (let y = -cell / 2; y < cell / 2; y++) for (let x = -cell / 2; x < cell / 2; x++) {
      const [dx, dy] = [(x / cell) * NET[0], (y / cell) * NET[1]];
      const far = Math.hypot(dx / a, dy / b);
      const at = ((cy + y + W) % W) * W + ((cx + x + W) % W);
      if (far >= rim[at]) continue;
      rim[at] = far;
      single[at] = 12 + 14 * tone;
      // The holes behind are out of line with these.
      double[at] = 20 + step(0.8, 1.1, Math.hypot((dx - sx) / a, (dy - sy) / b)) * (140 + 24 * tone);
    }
  }
  const noise = noiseField(71, [32, 64]);
  const grain = rim.map((_, k) => noise((k % W) / W, Math.floor(k / W) / W) - 0.5);
  const knit = (x, y) => Math.cos((x * Math.PI) / 4) * Math.cos((y * Math.PI) / 4);
  const scaled = (t) => { t.repeat.set(UV_SPAN / (n * NET[0]), UV_SPAN / (n * NET[1])); return t; };
  const paint = (under) => scaled(canvasTexture(W, W, (ctx) => {
    const img = ctx.createImageData(W, W);
    for (let k = 0; k < W * W; k++) {
      const cloth = 226 + 26 * grain[k] - 6 * knit(k % W, Math.floor(k / W));
      const v = under[k] + (cloth - under[k]) * step(0.9, 1.12, rim[k]);
      img.data.set([v, v, v, 255], 4 * k);
    }
    ctx.putImageData(img, 0, 0);
  }, true));
  const normalMap = scaled(normalTexture(W, W, (x, y) => { const k = y * W + x; return step(0.7, 1.4, rim[k]) + 0.3 * grain[k] - 0.17 * knit(x, y); }, 0.7));
  net = { netting: { map: paint(single), normalMap }, netfold: { map: paint(double), normalMap } };
  return net;
}

// Gives the mesh its thickness: seen at an angle, the far wall of each hole comes into view. Nothing in
// the dark behind it shines. From so far off that a hole is hardly two pixels, it is one even tone, where
// holes and pixels would otherwise make rings.
function deepen(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_fragment>', `#include <map_fragment>
	vec3 out3 = normalize( vNormal ), eye3 = normalize( vViewPosition );
	vec3 px = -dFdx( vViewPosition ), py = -dFdy( vViewPosition );
	vec3 sx = cross( py, out3 ), sy = cross( out3, px );
	vec3 slant = ( out3 * dot( eye3, out3 ) - eye3 ) * 0.09 / max( dot( eye3, out3 ), 0.3 );
	float area = dot( px, sx );
	vec2 shift = area == 0.0 ? vec2( 0.0 ) : ( dFdx( vMapUv ) * dot( slant, sx ) + dFdy( vMapUv ) * dot( slant, sy ) ) / area;
	float lit = max( sampledDiffuseColor.r, 0.45 * texture2D( map, vMapUv + shift ).r );
	vec2 tile = max( abs( dFdx( vMapUv ) ), abs( dFdy( vMapUv ) ) );
	lit = mix( lit, texture2D( map, vMapUv, 9.0 ).r, smoothstep( 0.1, 0.16, max( tile.x, tile.y ) ) );
	diffuseColor.rgb = diffuse * lit;`)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor;')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${DULL}\n\treflectedLight.directSpecular *= lit;\n\treflectedLight.indirectSpecular *= lit;`);
}
// Where a model is painted darker, because little light gets there, it shines less too.
const DULL = '\treflectedLight.directSpecular *= vColor;\n\treflectedLight.indirectSpecular *= vColor;';
const dull = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', DULL); };
const NETTING = { black: '#343437', green: '#4b503e', orange: '#ff7a36' };

// Zip coil: two rows of teeth that meet in the middle. u runs along it, four teeth to a tile.
let coil = null;
function coilMaps() {
  if (coil) return coil;
  const W = 64;
  const height = (px, py) => {
    const [x, y] = [(px / W) * 4, (py / W - 0.5) * 2];
    // The sides are half a tooth apart, and reach in between each other.
    const tooth = (shift) => Math.max(0, Math.cos((x + shift) * Math.PI * 2)) ** 0.7;
    return Math.max(y < 0.16 ? tooth(0) : 0, y > -0.16 ? tooth(0.5) : 0) * (Math.abs(y) > 0.9 ? 0.3 : 1);
  };
  const map = canvasTexture(W, W, (ctx) => {
    const img = ctx.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const mid = Math.abs((y + 0.5) / W - 0.5) < 0.09 ? 1.8 : 1;
      const v = Math.min(255, (46 + 46 * height(x, y)) * mid);
      img.data.set([v, v, v, 255], 4 * (y * W + x));
    }
    ctx.putImageData(img, 0, 0);
  }, true);
  coil = { map, normalMap: normalTexture(W, W, height, 1.6) };
  return coil;
}

// Woven bands drawn over their whole width, for looking at closely. at(x, y) is both how light and how high it is
// at a pixel, x along the band and y across it.
const bands = new Map();
function bandMaps(name, W, H, repeat, at, strength) {
  if (bands.has(name)) return bands.get(name);
  const map = canvasTexture(W, H, (ctx) => {
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 255 * at(x, y); img.data.set([v, v, v, 255], 4 * (y * W + x)); }
    ctx.putImageData(img, 0, 0);
  }, true);
  const normalMap = normalTexture(W, H, at, strength);
  for (const t of [map, normalMap]) t.repeat.x = repeat;
  bands.set(name, { map, normalMap });
  return bands.get(name);
}
const hill = (x, k = 1) => Math.abs(Math.sin(x * Math.PI)) ** k;
// 25 mm elastic: fine columns of little stitches across it, and a thin ribbed edge.
const elasticMaps = () => bandMaps('elastic', 128, 256, 2.5 / 0.96, (x, y) => {
  const rim = Math.min(y, 255 - y);
  if (rim < 11) return rim < 1 ? 0.6 : 0.72 + 0.28 * hill((x + 0.7 * rim) / 6.4);
  if (rim < 13) return 0.4;
  const column = x / 8;
  return 0.52 + 0.4 * hill(column, 0.8) * (0.45 + 0.55 * hill(y / 6 + 0.45 * hill(column)));
}, 1.3);
// 50 mm webbing: ribs across it, every second one lighter, each a stack of little arrowheads, and a woven edge.
const stripMaps = () => bandMaps('strip', 64, 512, 1, (x, y) => {
  const rim = Math.min(y, 511 - y);
  if (rim < 15) return 0.42 + 0.5 * hill((x + 0.3 * rim) / 6.4);
  const rib = x / 16;
  const light = Math.floor(rib) % 2 ? 1 : 0.62;
  return 0.22 + 0.78 * light * hill(rib, 0.9) * (0.35 + 0.65 * hill((y - 15) / 11.2 + 0.5 * hill(rib)));
}, 2);

const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

// `open` is how much of the light from all around gets to something: less than 1 for the inside of things.
const mats = new Map();
const light = (open) => canvasTexture(1, 1, (ctx) => { ctx.fillStyle = `rgb(${Array(3).fill(Math.round(255 * open))})`; ctx.fillRect(0, 0, 1, 1); }, false);
export function plain(color, roughness = 0.85, open = 1) {
  const key = `${color}|${roughness}|${open}`;
  if (mats.has(key) === false) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness, ...(open < 1 ? { aoMap: light(open) } : {}) }));
  return mats.get(key);
}
// Any other material the same way.
export function shaded(material, open) {
  const key = `${material.uuid}|${open}`;
  if (mats.has(key) === false) mats.set(key, Object.assign(material.clone(), { aoMap: light(open) }));
  return mats.get(key);
}

// Coated lining: dark and dull, but for patches here and there that are shiny enough for its creases to glint.
let creased;
function creaseMaps() {
  if (creased) return creased;
  const W = WEAVE_PX;
  const [shine, rough] = [noiseField(83, [4, 8]), noiseField(29, [8, 16])];
  const roughnessMap = canvasTexture(W, W, (ctx) => {
    const img = ctx.createImageData(W, W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = 255 * (0.8 - 0.38 * Math.min(1, Math.max(0, shine(x / W, y / W) - 0.55) / 0.2)); img.data.set([v, v, v, 255], 4 * (y * W + x)); }
    ctx.putImageData(img, 0, 0);
  }, false);
  creased = { roughnessMap, normalMap: normalTexture(W, W, (x, y) => 1 - Math.abs(2 * rough(((x + W) % W) / W, ((y + W) % W) / W) - 1), 1.2) };
  for (const t of Object.values(creased)) t.repeat.set(UV_SPAN / 34, UV_SPAN / 13);
  return creased;
}
export function coated(color, open) {
  const key = `coated|${color}|${open}`;
  if (mats.has(key)) return mats.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, ...creaseMaps(), aoMap: light(open) });
  m.userData.cloth = true;
  mats.set(key, m);
  return m;
}

// Clear plastic: hardly there but for what it reflects.
let pane = null;
export function clear() {
  if (pane) return pane;
  pane = new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: 0.12, transparent: true, opacity: 0.1, depthWrite: false });
  pane.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n\tgl_FragColor.a = min( 1.0, gl_FragColor.a + 1.2 * dot( totalSpecular, vec3( 0.333 ) ) );'); };
  return pane;
}

// Zipper paint, and the light fleck in the dark braided pull cord, from product photos.
const ZIPPER = { black: '#242426', green: '#615f4e', brown: '#84714f', m05: '#50543f', multicam: '#84714f' };
const ZIP_FLECK = { black: '#3c3c40', green: '#5b5c53', brown: '#6d5f52', m05: '#54574b', multicam: '#6d5f52' };

// Round braid seen side on: dark strands crossing both ways with a lighter one among them.
const braids = new Map();
function braidTexture(fleck) {
  if (braids.has(fleck)) return braids.get(fleck);
  const t = canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = '#17181a';
    ctx.fillRect(0, 0, 64, 64);
    ctx.lineWidth = 6;
    for (let k = -4; k < 12; k++) {
      ctx.strokeStyle = k % 4 === 0 ? fleck : k % 2 ? '#26282a' : '#1e2022';
      ctx.beginPath(); ctx.moveTo(k * 16, 0); ctx.lineTo(k * 16 + 32, 32); ctx.lineTo(k * 16, 64); ctx.stroke();
    }
  }, true);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 2);
  braids.set(fleck, t);
  return t;
}

// Kinds of printed webbing, and what each is in a plain color.
const PRINTED = { printweb: 'web', printbelt: 'beltweb', printwide: 'wideweb' };

// Whether a pack has printed webbing differs by model: `print` in gear.js lists the parts that do.
export const webbingFor = (pk, ck, use) => fabric(ck, pk.print?.includes(use) ? 'printweb' : 'web');

// The print is laid out in real cm like the cloth's, with the ribs of the weave shaded over it.
function printedWebbing(print) {
  const { map: ribs, normalMap } = webbingMaps(false);
  const tile = (t) => { const c2 = t.clone(); c2.repeat.setScalar(UV_SPAN / 2.54); c2.needsUpdate = true; return c2; };
  const m = new THREE.MeshStandardMaterial({ map: print, aoMap: tile(ribs), normalMap: tile(normalMap), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.82, side: THREE.DoubleSide });
  // The ribs darken the print itself, so they show in full sun too.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= 0.68 + 0.6 * texture2D( aoMap, vAoMapUv ).r;')
      .replace('#include <aomap_fragment>', '');
  };
  m.userData.cloth = true;
  return m;
}

// Savotta's black packs are photographed nearly as dark on top as in front, where the big light above would turn them
// gray. So black takes in less light the more it faces up. It also shines less, loop least of all, or the shine would
// be most of what there is to see and loop, cloth and webbing would all look the same gray. `shine` is a uniform because
// three.js shares one program between materials whose onBeforeCompile reads the same.
const unlit = (shine) => (shader) => {
  shader.uniforms.shine = { value: shine };
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', 'uniform float shine;\n#include <common>').replace('#include <aomap_fragment>', `#include <aomap_fragment>
	float taken = 1.0 - 0.6 * smoothstep( 0.3, 1.0, inverseTransformDirection( normal, viewMatrix ).y );
	reflectedLight.directDiffuse *= taken;
	reflectedLight.indirectDiffuse *= taken;
	reflectedLight.directSpecular *= taken * shine;
	reflectedLight.indirectSpecular *= taken * shine;`);
};

// `part` is what it is for: one of those below, or any other name for the plain cloth.
export function fabric(colorKey, part, overrides = {}) {
  const c = COLORS[colorKey] ?? COLORS.black;
  const hw = overrides[colorKey] ?? c.hardware;
  const loop = overrides[colorKey] ?? c.loop ?? shade(c.web, 0.75);
  const key = `${colorKey}|${part}|${part === 'hardware' ? hw : ['loop', 'knit', 'groove'].includes(part) ? loop : ''}`;
  if (mats.has(key)) return mats.get(key);
  let m;
  if (part === 'hardware') {
    m = new THREE.MeshStandardMaterial({ color: hw, roughness: 0.42 });
  } else if (part === 'zipper') {
    // Savotta's zipper metal is painted to go with the fabric.
    m = new THREE.MeshStandardMaterial({ color: ZIPPER[colorKey], roughness: 0.42, metalness: 0.15 });
  } else if (part === 'slider') {
    // Bare black metal, which catches the light more.
    m = new THREE.MeshStandardMaterial({ color: '#535358', roughness: 0.27, metalness: 0.8 });
  } else if (part === 'cord') {
    m = new THREE.MeshStandardMaterial({ map: braidTexture(ZIP_FLECK[colorKey]), roughness: 0.9 });
  } else if (part === 'bungee') {
    m = new THREE.MeshStandardMaterial({ color: c.cord ?? '#232422', roughness: 0.8 });
  } else if (part === 'web') {
    // The weave map darkens the color, so start a little brighter.
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 1.45), roughness: 0.8, side: THREE.DoubleSide, ...webbingMaps() });
  } else if (PRINTED[part]) {
    // Webbing with the camo printed on it. Plain colors are ordinary webbing.
    if (!c.pattern) return fabric(colorKey, PRINTED[part]);
    if (part !== 'printweb') return fabric(colorKey, 'printweb');
    m = printedWebbing(patternTexture(`${c.pattern}web`));
  } else if (part === 'beltweb') {
    // 50 mm webbing: the same yarn as the 25 mm, so twice as many ribs across.
    const twice = (t) => { const c2 = t.clone(); c2.wrapS = c2.wrapT = THREE.RepeatWrapping; c2.repeat.set(2, 2); c2.needsUpdate = true; return c2; };
    const { map, normalMap } = webbingMaps();
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 1.45), roughness: 0.8, side: THREE.DoubleSide, map: twice(map), normalMap: twice(normalMap) });
  } else if (part === 'wideweb') {
    // Extra-wide webbing used as cloth: same weave, tiled by the centimetre.
    const tile = (t) => { const c2 = t.clone(); c2.repeat.setScalar(UV_SPAN / 2.5); c2.needsUpdate = true; return c2; };
    const { map, normalMap } = webbingMaps(false);
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 1.45), roughness: 0.85, side: THREE.DoubleSide, map: tile(map), normalMap: tile(normalMap), normalScale: new THREE.Vector2(0.6, 0.6) });
    m.userData.cloth = true;
  } else if (part === 'tack') {
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 0.55), roughness: 0.95 });
  } else if (part === 'groove') {
    // Stitches pulled down into loop, which show as a dark line. On black only their sheen does.
    m = new THREE.MeshStandardMaterial({ color: colorKey === 'black' ? '#1f1f21' : shade(loop, 0.4), roughness: 1 });
  } else if (part === 'printloop' && c.pattern) {
    // Each curl of the pile lands a little off its place in the print, which frays it.
    const { map, normalMap } = pileMaps();
    m = new THREE.MeshStandardMaterial({ map: patternTexture(`${c.pattern}loop`), aoMap: map, normalMap, roughness: 1 });
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', 'float curl = texture2D( aoMap, vAoMapUv ).r;\n\tdiffuseColor.rgb *= ( 0.25 + curl ) * texture2D( map, vMapUv + 0.01 * ( curl - 0.75 ) ).rgb;')
        .replace('#include <aomap_fragment>', '');
    };
    m.userData.cloth = true;
  } else if (part === 'printloop') {
    return fabric(colorKey, 'loop', overrides);
  } else if (part === 'loop' || part === 'knit') {
    m = new THREE.MeshStandardMaterial({ color: shade(loop, 1.12), roughness: 1, ...(part === 'knit' ? knitMaps() : pileMaps()) });
    if (colorKey === 'black') m.onBeforeCompile = unlit(0.35);
    m.userData.cloth = true;
  } else if (part === 'mesh') {
    // Black spacer mesh, by the centimetre.
    m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, map: spacerMesh() });
  } else if (part === 'net') {
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, colorKey === 'black' ? 1 : 1.15), roughness: 0.9, map: pocketMesh() });
    m.userData.cloth = true;
  } else if (part === 'netting' || part === 'netfold') {
    const color = NETTING[colorKey] ?? c.web;
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, vertexColors: true, ...netMaps()[part] });
    m.onBeforeCompile = deepen;
    // How each color dims in the shade of a fold. Light that has already bounced off orange makes that redder.
    m.userData.dim = colorKey === 'orange' ? [0.45, 1, 1.4] : [1, 1, 1];
    // Safety orange glows a little by itself, as fluorescent dye does.
    if (colorKey === 'orange') Object.assign(m, { emissive: new THREE.Color(color), emissiveIntensity: 0.2, emissiveMap: m.map });
  } else if (part === 'coil') {
    m = new THREE.MeshStandardMaterial({ color: '#77777c', roughness: 0.62, ...coilMaps() });
  } else if (part === 'elastic') {
    // Wide elastic: a fine weave in a brown of its own.
    m = fabric(colorKey, 'wideweb').clone();
    for (const k of ['map', 'normalMap']) { m[k] = m[k].clone(); m[k].repeat.multiplyScalar(2.4); m[k].needsUpdate = true; }
    m.normalScale.set(0.25, 0.25);
    m.color.set(ELASTIC[colorKey] ?? '#3b3b3c').multiplyScalar(1.45);
  } else if (part === 'stretch') {
    // Narrow elastic. Its shade is painted on, as is that of the strip it is sewn to.
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 1.25), roughness: 0.9, vertexColors: true, ...elasticMaps() });
    m.onBeforeCompile = dull;
    m.userData.dim = [1, 1, 1];
  } else if (part === 'strip') {
    m = new THREE.MeshStandardMaterial({ color: shade(c.web, 2.9), roughness: 0.85, vertexColors: true, ...stripMaps() });
    m.onBeforeCompile = dull;
    m.userData.dim = [1, 1, 1];
  } else if (part === 'pad') {
    m = new THREE.MeshStandardMaterial({ color: '#1f1f20', roughness: 1 });
  } else {
    const { map, normalMap } = weaveMaps();
    const normalScale = new THREE.Vector2(0.55, 0.55);
    const dim = part === 'piping' ? 0.72 : 1;
    m = c.pattern && part !== 'solid'
      ? new THREE.MeshStandardMaterial({ map: patternTexture(c.pattern), color: shade('#ffffff', dim), roughness: 0.92, normalMap, normalScale })
      : new THREE.MeshStandardMaterial({ map, color: shade(c[part] ?? (part === 'solid' ? c.body : c.pack), 1.14 * dim), roughness: 0.92, normalMap, normalScale });
    if (part === 'lid') m.side = THREE.DoubleSide;
    if (colorKey === 'black') m.onBeforeCompile = unlit(0.7);
    // Printed cloth: whatever is cut from it has its UVs in real size, one tile per UV_SPAN cm.
    m.userData.cloth = true;
  }
  mats.set(key, m);
  return m;
}
