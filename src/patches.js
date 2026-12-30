import * as THREE from 'three';
import { PATCHES } from './gear.js';

// ---------------------------------------------------------------- patches

const PATCH_PX_PER_CM = 40;
const patchTextures = new Map();

const PATCH_ART = {
  // Savotta Happy Patch: two dot eyes over a wide smile with angled end bars.
  happy(ctx, W, H, p) {
    ctx.fillStyle = p.ink;
    for (const ex of [0.29, 0.71]) {
      ctx.beginPath();
      ctx.arc(W * ex, H * 0.3, H * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = H * 0.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.16, H * 0.53);
    ctx.quadraticCurveTo(W * 0.5, H * 1.02, W * 0.84, H * 0.53);
    ctx.stroke();
    ctx.lineCap = 'butt';
    for (const [x0, x1] of [[0.11, 0.19], [0.89, 0.81]]) {
      ctx.beginPath();
      ctx.moveTo(W * x0, H * 0.6);
      ctx.lineTo(W * x1, H * 0.44);
      ctx.stroke();
    }
  },

  // Varusteleka mood patches. Coordinates are fractions of the patch, measured from product photos.
  sad(ctx, W, H, p) {
    ctx.fillStyle = p.ink;
    for (const ex of [0.3, 0.7]) {
      ctx.beginPath();
      ctx.arc(W * ex, H * 0.2, H * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFrown(ctx, W, H, p);
  },

  grumpy(ctx, W, H, p) {
    ctx.fillStyle = p.ink;
    // Dot eyes with the inner top cut away on a slant, like lowered brows.
    for (const [ex, dir] of [[0.29, 1], [0.71, -1]]) {
      const cx = W * ex;
      const cy = H * 0.22;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - dir * W * 0.08, cy - H * 0.2);
      ctx.lineTo(cx + dir * W * 0.08, cy + H * 0.08);
      ctx.lineTo(cx + dir * W * 0.08, cy + H * 0.3);
      ctx.lineTo(cx - dir * W * 0.08, cy + H * 0.3);
      ctx.closePath();
      ctx.clip();
      ctx.beginPath();
      ctx.arc(cx, cy, H * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = p.ink;
    ctx.lineWidth = H * 0.045;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(W * 0.43, H * 0.13);
    ctx.lineTo(W * 0.5, H * 0.25);
    ctx.lineTo(W * 0.57, H * 0.13);
    ctx.stroke();
    drawFrown(ctx, W, H, p);
  },

  mad(ctx, W, H, p) {
    ctx.fillStyle = p.ink;
    // Block eyes with the inner top corner cut down toward the nose.
    for (const flip of [false, true]) {
      const X = (x) => W * (flip ? 1 - x : x);
      ctx.beginPath();
      ctx.moveTo(X(0.2), H * 0.1);
      ctx.lineTo(X(0.255), H * 0.1);
      ctx.lineTo(X(0.305), H * 0.25);
      ctx.lineTo(X(0.305), H * 0.3);
      ctx.lineTo(X(0.2), H * 0.3);
      ctx.closePath();
      ctx.fill();
    }
    // Clenched teeth: a bar with flared teeth above and below, posts at both ends.
    ctx.fillRect(W * 0.1, H * 0.6, W * 0.8, H * 0.2);
    for (let k = 0; k <= 8; k++) {
      const x = W * (0.1 + k * 0.1);
      for (const [tip, root] of [[0.5, 0.6], [0.9, 0.8]]) {
        ctx.beginPath();
        ctx.moveTo(x - W * 0.006, H * tip);
        ctx.lineTo(x + W * 0.006, H * tip);
        ctx.lineTo(x + W * 0.013, H * root);
        ctx.lineTo(x - W * 0.013, H * root);
        ctx.closePath();
        ctx.fill();
      }
    }
  },
};

// Frown shared by the sad and grumpy faces: a shallow arch ending in the middle of a bar laid
// square across each end, so mouth and cheek bars join as one stitched shape.
function drawFrown(ctx, W, H, p) {
  const ends = [[W * 0.155, H * 0.74], [W * 0.845, H * 0.74]];
  const ctrl = [W * 0.5, H * 0.18];
  ctx.strokeStyle = p.ink;
  ctx.lineCap = 'butt';
  ctx.lineWidth = H * 0.05;
  ctx.beginPath();
  ctx.moveTo(...ends[0]);
  ctx.quadraticCurveTo(...ctrl, ...ends[1]);
  ctx.stroke();
  // A quadratic's end tangent points at its control point; the bar runs perpendicular to it.
  const half = H * 0.165;
  ctx.lineWidth = H * 0.07;
  for (const [x, y] of ends) {
    const tx = ctrl[0] - x;
    const ty = ctrl[1] - y;
    const len = Math.hypot(tx, ty);
    const nx = -ty / len;
    const ny = tx / len;
    ctx.beginPath();
    ctx.moveTo(x - nx * half, y - ny * half);
    ctx.lineTo(x + nx * half, y + ny * half);
    ctx.stroke();
  }
}

export function patchTexture(id) {
  if (patchTextures.has(id)) return patchTextures.get(id);
  const p = PATCHES[id];
  const canvas = document.createElement('canvas');
  const W = Math.round(p.w * PATCH_PX_PER_CM);
  const H = Math.round(p.h * PATCH_PX_PER_CM);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const edge = H * 0.05;
  ctx.fillStyle = p.edge;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = p.bg;
  ctx.fillRect(edge, edge, W - 2 * edge, H - 2 * edge);
  PATCH_ART[p.art](ctx, W, H, p);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  patchTextures.set(id, t);
  return t;
}
