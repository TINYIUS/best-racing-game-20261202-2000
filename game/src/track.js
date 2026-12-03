// Emberline GP — track geometry: the circuit spline, its samples, and every
// question the cars ask it (where am I, how sharp is the corner ahead, am I
// off the road). One clear job: the shape of the road.

import { TRACK_HALF_WIDTH, TRACK_HALF_WIDTH_NARROW } from './config.js';

/** Distance between dense samples, in world units. */
const SAMPLE_STEP = 8;
/** How far around a hint index the nearest-sample search looks, each way. */
const SEARCH_WINDOW = 48;

/** One point of a Catmull-Rom segment, t in 0..1. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build the dense centreline. Each sample holds its position, the direction of
 * the road, the half-width (narrower where the road bends hard), the local
 * curvature, and its distance s along the lap.
 */
export function buildTrack(circuit) {
  const points = circuit.points;
  const count = points.length;
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = points[(i - 1 + count) % count];
    const p1 = points[i];
    const p2 = points[(i + 1) % count];
    const p3 = points[(i + 2) % count];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let k = 0; k < steps; k += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, k / steps));
    }
  }
  const samples = raw.map(([x, y]) => ({ x, y, angle: 0, halfWidth: TRACK_HALF_WIDTH, curvature: 0, s: 0 }));
  const n = samples.length;
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    a.angle = Math.atan2(dy, dx);
    a.s = length;
    length += Math.hypot(dx, dy);
  }
  // Curvature from the change in road direction; it sets the width and the
  // corner speed the AI aims for. Smoothed over neighbours so it is stable.
  for (let i = 0; i < n; i += 1) {
    const prev = samples[(i - 4 + n) % n];
    const next = samples[(i + 4) % n];
    let turn = next.angle - prev.angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const arc = (next.s - prev.s + length) % length;
    const bend = Math.abs(turn) / Math.max(32, arc);
    samples[i].curvature = bend;
    const narrow = Math.min(1, bend * 900);
    samples[i].halfWidth = TRACK_HALF_WIDTH - (TRACK_HALF_WIDTH - TRACK_HALF_WIDTH_NARROW) * narrow;
  }
  // The world the scenery and the minimap live in: the loop's own bounds.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x > maxX) maxX = s.x;
    if (s.y > maxY) maxY = s.y;
  }
  return {
    samples, length, count: n, circuit,
    pads: circuit.pads,
    bounds: { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 },
  };
}

/** The sample `distance` units ahead of sample `index`, wrapping the lap. */
export function sampleAhead(track, index, distance) {
  const step = Math.max(1, Math.round(distance / SAMPLE_STEP));
  return track.samples[(index + step) % track.count];
}

/** Interpolated centreline point at distance `s` along the lap. */
export function pointAtDistance(track, s) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  const index = Math.floor(wrapped / SAMPLE_STEP) % track.count;
  const a = track.samples[index];
  const b = track.samples[(index + 1) % track.count];
  const segLen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const t = Math.min(1, Math.max(0, (wrapped - a.s) / segLen));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    halfWidth: a.halfWidth,
    curvature: a.curvature,
    index,
  };
}

/**
 * The nearest centreline sample to (x, y), searching a window around `hint`
 * (the caller's last answer). Returns the sample, its index, the signed
 * lateral offset (positive = left of the road direction) and the distance.
 */
export function nearestSample(track, x, y, hint) {
  const n = track.count;
  let best = null;
  let bestDist = Infinity;
  for (let k = -SEARCH_WINDOW; k <= SEARCH_WINDOW; k += 1) {
    const i = (hint + k + n * 2) % n;
    const s = track.samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = { sample: s, index: i };
    }
  }
  const s = best.sample;
  const dx = x - s.x;
  const dy = y - s.y;
  // Lateral offset: positive to the left of the direction of travel.
  const lateral = -dx * Math.sin(s.angle) + dy * Math.cos(s.angle);
  return { sample: s, index: best.index, lateral, distance: Math.sqrt(bestDist) };
}

/** True when (x, y) is off the asphalt, by more than `margin` units. */
export function isOffTrack(track, x, y, hint, margin = 6) {
  const near = nearestSample(track, x, y, hint);
  return { off: Math.abs(near.lateral) > near.sample.halfWidth + margin, near };
}

/**
 * The fastest speed (world units/s) a car should carry `distance` ahead of
 * sample `index`, from the sharpest bend in that look-ahead. A bend of radius
 * R allows about sqrt(R / 1400) of top speed: the hairpin (R ~ 130) wants
 * about a third, a sweeper (R ~ 800) about three quarters, a straight the lot.
 */
export function cornerSpeed(track, index, distance, topSpeed) {
  const steps = Math.max(1, Math.round(distance / SAMPLE_STEP));
  let worst = 0;
  for (let k = 0; k <= steps; k += 1) {
    const c = track.samples[(index + k) % track.count].curvature;
    if (c > worst) worst = c;
  }
  const radius = 1 / Math.max(worst, 0.00001);
  const factor = Math.min(1, Math.sqrt(radius / 1400));
  return topSpeed * Math.max(0.35, factor);
}
