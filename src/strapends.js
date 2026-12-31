// How the shoulder straps of the small packs end: webbing through a ring and back into a slide, and over the bar of a
// ladderlock. Units are cm.
import * as THREE from 'three';
import { PALS } from './gear.js';
import { lerp, ribbon, smooth } from './shapes.js';

const RIDE = 0.09;
export const bezier = (a, b, c, e, n) => new THREE.CubicBezierCurve3(a, b, c, e).getPoints(n);

// The way a band looks at every point of its path, given the direction across it: one, or one for each point.
const squareTo = (pts, across) => pts.map((_, k) => pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).cross(Array.isArray(across) ? across[k] : across).normalize());
export const band = (pts, across, material, width = PALS.webbing) => ribbon(pts, squareTo(pts, across), across, width, -RIDE, RIDE, material);

// Turns a part so that its y runs along `up` and its front looks `out`.
export function lay(part, at, up, out) {
  part.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(out).normalize(), up, out));
  part.position.copy(at);
  return part;
}

// Webbing from where it is sewn on, around the bar of a ring and back. A `ring` is the middle of its straight bar, the way
// its round end points (`up`) and the way it looks (`out`); `from` and `n` are the place it is sewn to.
export function aroundBar({ bar, up, out, from, n }, material, r = 0.4) {
  const pts = [from.clone().addScaledVector(n, 0.1)];
  for (let k = 0; k <= 10; k++) { const a = ((k / 10) * 1.1 - 0.55) * Math.PI; pts.push(bar.clone().addScaledVector(up, r * Math.cos(a)).addScaledVector(out, r * Math.sin(a))); }
  pts.push(from.clone().addScaledVector(n, 0.32));
  return band(pts, out.clone().cross(up), material, 2.5);
}

// The end of a strap in a ring: through it and back on itself. `at(a)` is the strap's own line `a` cm from the ring's round
// end, as { p, n, across }. With a `slide`, `thick` cm deep, the end goes into that; without one it is sewn down. Gives the
// path from the end to `stop` cm out, and the directions across it. `r` is how far the webbing keeps from the ring's middle.
export function throughRing(at, ring, { r = 0.4, far = 2.6, thick = 0.46, slide = true } = {}) {
  const turn = [-0.5, -0.75, -1, -1.25, -1.5].map((k) => [r * Math.cos(k * Math.PI), r * Math.sin(k * Math.PI)]);
  const roll = thick + 0.05;
  const stop = far + 1.5;
  const line = [
    [far + 0.4, -0.2], [Math.max(0.9, far - 0.9), -0.24], [0.6, -r], ...turn, [0.6, r],
    ...(slide ? [[far - 1.05, 0], [far - 0.62, 0.4 * roll], [far - 0.3, roll], [far + 0.3, roll], [far + 0.62, 0.4 * roll], [far + 1.05, 0]] : [[1.4, 0.04], [far, 0]]), [stop, 0],
  ];
  const place = ([a, o]) => {
    const e = at(Math.max(0, a));
    const p = e.p.clone().addScaledVector(e.n, o);
    return a < 0 ? p.addScaledVector(e.n.clone().cross(e.across), -a) : p;
  };
  const pts = new THREE.CatmullRomCurve3(line.map(place), false, 'centripetal').getPoints(5 * (line.length - 1));
  // Square to the ring where it goes through, and to itself from the slide on.
  const through = ring.out.clone().cross(ring.up);
  const across = pts.map((_, k) => {
    const a = Math.max(0, lerp(line[Math.floor(k / 5)][0], line[Math.min(line.length - 1, Math.floor(k / 5) + 1)][0], (k % 5) / 5));
    return through.clone().lerp(at(a).across, smooth(a / Math.max(0.9, far - 0.9))).normalize();
  });
  return { pts, across, stop };
}

// A straight strap end for throughRing: from the round end of a ring at `top` along `dir`, looking as near `out` as it can.
export function straight(top, dir, out) {
  const n = out.clone().addScaledVector(dir, -out.dot(dir)).normalize();
  const across = n.clone().cross(dir);
  return (a) => ({ p: top.clone().addScaledVector(dir, a), n, across });
}

// Where the ladderlock sits at the lower end of a shoulder strap, whose webbing goes in behind its upper edge.
export function lockAt(path, look) {
  const end = path.at(-1);
  const rise = path.at(-3).clone().sub(end).normalize();
  const away = look.clone().addScaledVector(rise, -look.dot(rise)).normalize();
  return { mid: end.clone().addScaledVector(rise, -0.72).addScaledVector(away, 0.1), rise, away };
}

// The adjustable end of a shoulder strap in one piece: from a ring up to the ladderlock at `mid`, over its bar and down
// again as the loose end, which hangs by way of `h1` to `h2`. The ladderlock's far edge points along `rise`, and it looks
// `away`. `start` comes from throughRing and `own` is the direction across it where it stops.
export function throughLock(start, own, dir, { mid, rise, away }, h1, h2) {
  const lock = (a, o) => mid.clone().addScaledVector(rise, a).addScaledVector(away, o);
  const from = start.pts.at(-1);
  const to = lock(-1.9, -0.36);
  const reach = from.distanceTo(to) / 3;
  const climb = bezier(from, from.clone().addScaledVector(dir, reach), to.clone().addScaledVector(rise, -reach), to, 24).slice(1);
  const across = away.clone().cross(rise);
  const bar = new THREE.CatmullRomCurve3([[-1.9, -0.36], [-0.5, -0.3], [0.2, -0.1], [0.42, 0.3], [0.2, 0.68], [-0.2, 0.68], [-0.42, 0.3], [-0.75, -0.08], [-1.9, -0.12]].map((q) => lock(...q)), false, 'centripetal').getPoints(40).slice(1);
  const hang = bezier(bar.at(-1), lock(-4.5, -0.12), h1, h2, 18).slice(1);
  return {
    pts: [...start.pts, ...climb, ...bar, ...hang],
    across: [...start.across, ...climb.map((_, k) => own.clone().lerp(across, smooth((k + 1) / climb.length)).normalize()), ...bar.map(() => across), ...hang.map(() => across)],
  };
}
