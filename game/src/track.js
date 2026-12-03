// The circuit: a closed Catmull-Rom spline through the track's control points,
// sampled into a dense polyline. Everything else — cars, laps, the minimap —
// asks this file where the road is and which way it bends.

import { ROAD_HALF } from './config.js';

const SAMPLES_PER_SPAN = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor(def) {
    this.def = def;
    this.halfWidth = ROAD_HALF;
    const pts = def.points;
    const n = pts.length;
    const raw = [];
    for (let i = 0; i < n; i += 1) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SPAN; k += 1) {
        raw.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SPAN));
      }
    }
    // Resample to even spacing so "distance along the track" is uniform.
    const cum = [0];
    for (let i = 1; i <= raw.length; i += 1) {
      const a = raw[i - 1];
      const b = raw[i % raw.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = cum[raw.length];
    const count = Math.round(this.length / 6);
    this.samples = [];
    let j = 0;
    for (let i = 0; i < count; i += 1) {
      const target = (i / count) * this.length;
      while (j < cum.length - 2 && cum[j + 1] < target) j += 1;
      const segLen = cum[j + 1] - cum[j] || 1;
      const f = (target - cum[j]) / segLen;
      const a = raw[j % raw.length];
      const b = raw[(j + 1) % raw.length];
      this.samples.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    this.count = this.samples.length;
    this.step = this.length / this.count;
    // Smooth the centreline: Catmull-Rom kinks at control points would make
    // corners tighter than the road is wide. Three passes of a small box
    // filter round them off while keeping the track's shape.
    for (let pass = 0; pass < 3; pass += 1) {
      const smoothed = [];
      const r = 5;
      for (let i = 0; i < this.count; i += 1) {
        let sx = 0;
        let sy = 0;
        for (let k = -r; k <= r; k += 1) {
          const p = this.samples[(i + k + this.count) % this.count];
          sx += p[0];
          sy += p[1];
        }
        smoothed.push([sx / (2 * r + 1), sy / (2 * r + 1)]);
      }
      this.samples = smoothed;
    }
    // Heading and curvature at each sample.
    this.headings = new Float64Array(this.count);
    this.curvature = new Float64Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      const a = this.samples[(i - 2 + this.count) % this.count];
      const b = this.samples[(i + 2) % this.count];
      this.headings[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const h1 = this.headings[(i - 4 + this.count) % this.count];
      const h2 = this.headings[(i + 4) % this.count];
      let dh = h2 - h1;
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      this.curvature[i] = Math.abs(dh) / (8 * this.step);
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of this.samples) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    this.bounds = { minX: minX - 260, minY: minY - 260, maxX: maxX + 260, maxY: maxY + 260 };
  }

  wrap(s) {
    let v = s % this.length;
    if (v < 0) v += this.length;
    return v;
  }

  indexAt(s) {
    return Math.floor(this.wrap(s) / this.step) % this.count;
  }

  /** Centreline point, heading and curvature at distance s along the track. */
  pointAt(s) {
    const i = this.indexAt(s);
    const p = this.samples[i];
    return { x: p[0], y: p[1], heading: this.headings[i], curve: this.curvature[i] };
  }

  /** Largest curvature in the stretch [s, s + ahead]. */
  maxCurveAhead(s, ahead) {
    let worst = 0;
    const steps = Math.ceil(ahead / this.step);
    let i = this.indexAt(s);
    for (let k = 0; k < steps; k += 1) {
      const c = this.curvature[i];
      if (c > worst) worst = c;
      i = (i + 1) % this.count;
    }
    return worst;
  }

  /**
   * Nearest centreline distance for a point, searching around a hint index
   * (cars move a little each step, so the hint is almost always right).
   * Returns { s, lateral, heading, curve }: lateral is signed, positive left.
   */
  nearest(x, y, hintIndex) {
    let best = -1;
    let bestD2 = Infinity;
    const span = 90;
    for (let k = -span; k <= span; k += 1) {
      const i = (hintIndex + k + this.count * 2) % this.count;
      const p = this.samples[i];
      const dx = x - p[0];
      const dy = y - p[1];
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    // If the hint was stale (a teleport, a reset), fall back to a full scan.
    if (bestD2 > 220 * 220) {
      for (let i = 0; i < this.count; i += 1) {
        const p = this.samples[i];
        const dx = x - p[0];
        const dy = y - p[1];
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    }
    const p = this.samples[best];
    const heading = this.headings[best];
    const dx = x - p[0];
    const dy = y - p[1];
    const lateral = -dx * Math.sin(heading) + dy * Math.cos(heading);
    return { s: best * this.step, lateral, heading, curve: this.curvature[best], index: best };
  }
}
