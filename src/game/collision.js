import { SHIP_SCALE } from '../coordinates.js';

/**
 * Área de colisão da Libélula no plano de voo, em unidades do OBJ (antes da escala 1,1).
 * Corpo: cápsula ao longo do casco, sem o bico do propulsor.
 * Aro: círculo da estrutura frontal. As asas ficam de fora porque abrem em profundidade.
 */
const BODY = { x0: -5.1, x1: 2.1, y: 0.02, r: 0.5 };
const RING = { x: 3.72, y: -0.05, r: 0.85 };

export function shipShapes(x, y, pitchDegrees, inflate = 1, out = {}) {
  const angle = (pitchDegrees * Math.PI) / 180;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = SHIP_SCALE;
  out.ax = x + (BODY.x0 * c - BODY.y * s) * k;
  out.ay = y + (BODY.x0 * s + BODY.y * c) * k;
  out.bx = x + (BODY.x1 * c - BODY.y * s) * k;
  out.by = y + (BODY.x1 * s + BODY.y * c) * k;
  out.bodyR = BODY.r * k * inflate;
  out.rx = x + (RING.x * c - RING.y * s) * k;
  out.ry = y + (RING.x * s + RING.y * c) * k;
  out.ringR = RING.r * k * inflate;
  return out;
}

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lengthSq)) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function pointBoxDistance(px, py, box) {
  const dx = Math.max(box.minX - px, 0, px - box.maxX);
  const dy = Math.max(box.minY - py, 0, py - box.maxY);
  return Math.hypot(dx, dy);
}

function segmentCrossesBox(ax, ay, bx, by, box) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return clip(-dx, ax - box.minX) && clip(dx, box.maxX - ax) && clip(-dy, ay - box.minY) && clip(dy, box.maxY - ay);
}

function segmentBoxDistance(ax, ay, bx, by, box) {
  if (segmentCrossesBox(ax, ay, bx, by, box)) return 0;
  return Math.min(
    pointBoxDistance(ax, ay, box),
    pointBoxDistance(bx, by, box),
    pointSegmentDistance(box.minX, box.minY, ax, ay, bx, by),
    pointSegmentDistance(box.maxX, box.minY, ax, ay, bx, by),
    pointSegmentDistance(box.minX, box.maxY, ax, ay, bx, by),
    pointSegmentDistance(box.maxX, box.maxY, ax, ay, bx, by)
  );
}

export function circleHitsShip(shapes, cx, cy, radius) {
  if (Math.hypot(cx - shapes.rx, cy - shapes.ry) <= radius + shapes.ringR) return true;
  return pointSegmentDistance(cx, cy, shapes.ax, shapes.ay, shapes.bx, shapes.by) <= radius + shapes.bodyR;
}

export function boxHitsShip(shapes, box) {
  if (pointBoxDistance(shapes.rx, shapes.ry, box) <= shapes.ringR) return true;
  return segmentBoxDistance(shapes.ax, shapes.ay, shapes.bx, shapes.by, box) <= shapes.bodyR;
}
