// One racing car: arcade physics with drift, and the AI driver that races it.
// The player car and the rivals share this file; only the steering input differs.

import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, PHYSICS } from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class Car {
  constructor(def, index) {
    this.def = def;
    this.index = index;
    this.name = def.name;
    this.number = def.number;
    this.color = def.color;
    this.dark = def.dark;
    this.topSpeed = def.topSpeed;
    this.accel = def.accel;
    this.brake = def.brake;
    this.grip = def.grip;
    this.skill = def.skill ?? 1;
    this.isPlayer = !!def.isPlayer;
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    /** Forward speed along the car's heading. */
    this.speed = 0;
    /** Sideways slide: what makes a drift look and feel like a drift. */
    this.slide = 0;
    this.hintIndex = 0;
    /** Unwrapped distance travelled along the track (laps included). */
    this.progress = 0;
    this.s = 0;
    this.lateral = 0;
    this.offTrack = false;
    this.drifting = false;
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lastLap = 0;
    this.bestLap = 0;
    this.lap = 1;
    this.lapsDone = 0;
    this.wobble = 0;
    this.drafting = false;
    /** Racing-line offset this car prefers (its own line through corners). */
    this.lineOffset = 0;
    this.throttle = 0;
    this.steerInput = 0;
  }

  reset(track, slot, rng) {
    const behind = 26 + Math.floor(slot / 2) * 34;
    const side = slot % 2 === 0 ? -24 : 24;
    const p = track.pointAt(-behind);
    const nx = Math.cos(p.heading + Math.PI / 2);
    const ny = Math.sin(p.heading + Math.PI / 2);
    this.x = p.x + nx * side;
    this.y = p.y + ny * side;
    this.angle = p.heading;
    this.speed = 0;
    this.slide = 0;
    this.progress = -behind;
    this.s = track.wrap(-behind);
    this.lateral = side;
    this.hintIndex = track.indexAt(-behind);
    this.offTrack = false;
    this.drifting = false;
    this.finished = false;
    this.finishTime = 0;
    this.lapStart = 0;
    this.lastLap = 0;
    this.bestLap = 0;
    this.lap = 1;
    this.lapsDone = 0;
    this.lineOffset = (rng() - 0.5) * 44;
    this.wobble = rng() * Math.PI * 2;
  }

  /**
   * One physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1 }.
   * `draft` is 1 when this car sits in another's slipstream.
   */
  step(dt, track, input, draft) {
    const top = this.topSpeed * (this.offTrack ? PHYSICS.grassTopFactor : 1) + (draft ? PHYSICS.draftBonus : 0);
    if (input.throttle > 0) this.speed += this.accel * input.throttle * dt * (1 - Math.max(0, this.speed) / (top * 1.15));
    if (input.brake > 0) {
      this.speed -= this.brake * input.brake * dt;
      if (this.speed < -90) this.speed = -90;
    }
    // Rolling drag, and heavy drag on the grass.
    const drag = this.offTrack ? PHYSICS.grassDrag : 0.22;
    this.speed -= this.speed * drag * dt;
    if (Math.abs(this.speed) < 2 && input.throttle === 0) this.speed = 0;

    // Steering bites less the faster you go, and not at all standing still.
    const speedFactor = clamp(Math.abs(this.speed) / 240, 0, 1);
    const steerRate = PHYSICS.steerLow + (PHYSICS.steerHigh - PHYSICS.steerLow) * speedFactor;
    const dir = this.speed >= 0 ? 1 : -1;
    this.angle += input.steer * steerRate * speedFactor * dir * dt;
    // Hard steering at speed throws the tail out: that sideways slide is the drift.
    this.slide -= input.steer * Math.abs(this.speed) * 2.4 * speedFactor * dt;

    // Split velocity into forward and sideways; grip kills the slide.
    const forwardX = Math.cos(this.angle);
    const forwardY = Math.sin(this.angle);
    const fwdSpeed = this.speed;
    const latSpeed = this.slide;
    const gripRate = PHYSICS.gripBase * this.grip * (this.offTrack ? 0.45 : 1);
    const newSlide = latSpeed * Math.exp(-gripRate * dt);
    this.drifting = Math.abs(newSlide) > 35 && Math.abs(fwdSpeed) > 180;
    this.slide = newSlide;
    this.x += (forwardX * fwdSpeed - forwardY * newSlide) * dt;
    this.y += (forwardY * fwdSpeed + forwardX * newSlide) * dt;

    // Where am I on the road?
    const near = track.nearest(this.x, this.y, this.hintIndex);
    this.hintIndex = near.index;
    const prevS = this.s;
    this.s = near.s;
    this.lateral = near.lateral;
    let ds = this.s - prevS;
    if (ds > track.length / 2) ds -= track.length;
    if (ds < -track.length / 2) ds += track.length;
    this.progress += ds;
    this.offTrack = Math.abs(this.lateral) > track.halfWidth - 4;

    // The edge: pushed back onto the road, speed scrubbed by the scrape.
    const edge = track.halfWidth - CAR_HALF_WIDTH - 2;
    if (Math.abs(this.lateral) > edge) {
      const over = Math.abs(this.lateral) - edge;
      const sign = this.lateral > 0 ? 1 : -1;
      const nx = Math.cos(near.heading + Math.PI / 2);
      const ny = Math.sin(near.heading + Math.PI / 2);
      this.x -= nx * sign * over;
      this.y -= ny * sign * over;
      this.speed *= Math.pow(0.5, dt * 3);
      this.slide *= 0.4;
      this.lateral = sign * edge;
    }
    this.drafting = !!draft;
  }

  /**
   * The AI driver: aim at a point up the road on its own line, brake for the
   * bend ahead, and wobble a little like a human who is not perfect.
   */
  driveAI(dt, track, time, traffic) {
    const lookAhead = 60 + Math.abs(this.speed) * 0.55;
    const target = track.pointAt(this.s + lookAhead);
    const nx = Math.cos(target.heading + Math.PI / 2);
    const ny = Math.sin(target.heading + Math.PI / 2);
    const tx = target.x + nx * this.lineOffset;
    const ty = target.y + ny * this.lineOffset;
    const want = Math.atan2(ty - this.y, tx - this.x);
    let steer = clamp(angleDiff(want, this.angle) * 2.4, -1, 1);
    // A rival ahead on my line: ease off the steering, don't ram them.
    for (const other of traffic) {
      if (other === this || other.finished) continue;
      const dx = other.x - this.x;
      const dy = other.y - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 55 && dist > 1) {
        const ahead = dx * Math.cos(this.angle) + dy * Math.sin(this.angle);
        if (ahead > 0) steer += clamp((-dy * Math.cos(this.angle) + dx * Math.sin(this.angle)) / 40, -0.6, 0.6);
      }
    }
    // Brake for the corner ahead: the tighter the bend, the slower the entry.
    const curve = track.maxCurveAhead(this.s + Math.abs(this.speed) * 0.4, 130);
    const cornerSpeed = curve > 0.0004 ? Math.sqrt((this.grip * 150) / curve) : this.topSpeed;
    const targetSpeed = Math.min(this.topSpeed, cornerSpeed) * this.skill;
    this.wobble += dt * 2.2;
    steer += Math.sin(this.wobble) * 0.05;
    const throttle = this.speed < targetSpeed ? 1 : 0;
    const brake = this.speed > targetSpeed + 12 ? 1 : 0;
    return { throttle, brake, steer: clamp(steer, -1, 1) };
  }

  /** True when this car sits in another car's slipstream. */
  findDraft(traffic, track) {
    for (const other of traffic) {
      if (other === this || other.finished) continue;
      const gap = other.progress - this.progress;
      if (gap > 4 && gap < PHYSICS.draftRange && Math.abs(other.lateral - this.lateral) < 30) return true;
    }
    return false;
  }

  get speedKmh() {
    return Math.round(Math.abs(this.speed) * 0.62);
  }

  get bounds() {
    return { x: this.x, y: this.y, halfLength: CAR_HALF_LENGTH, halfWidth: CAR_HALF_WIDTH };
  }
}

/** Push two overlapping cars apart and trade a little speed. The separation is
 * positional; the speed loss is small, so a bump costs momentum without
 * gluing two cars together for the rest of the lap. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR_HALF_LENGTH + 6;
  if (dist >= min || dist === 0) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.speed - a.speed) * 0.15;
  a.speed += rel;
  b.speed -= rel;
  // A sideways shove along each car's own lateral axis, so the cars slide
  // past each other instead of pressing together nose to tail.
  a.slide += (nx * Math.sin(a.angle) - ny * Math.cos(a.angle)) * 40;
  b.slide += (-nx * Math.sin(b.angle) + ny * Math.cos(b.angle)) * 40;
  a.speed *= 0.995;
  b.speed *= 0.995;
}
