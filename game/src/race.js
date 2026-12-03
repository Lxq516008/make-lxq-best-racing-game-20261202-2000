// The race itself: countdown lights, laps, timing, positions and the
// messages the HUD shows. Cars do the driving; this file keeps the score.

import { CARS, LAPS, STEP, TRACKS } from './config.js';
import { Car, collideCars } from './car.js';
import { Track } from './track.js';
import { makeRng } from './random.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

function formatTime(t) {
  if (!t || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export class Race {
  constructor(trackIndex, seed) {
    this.trackIndex = trackIndex % TRACKS.length;
    this.tracks = TRACKS;
    this.trackDef = TRACKS[this.trackIndex];
    this.track = new Track(this.trackDef);
    this.seed = seed;
    this.rng = makeRng(seed);
    this.cars = CARS.map((def, i) => new Car(def, i));
    this.player = this.cars[0];
    this.phase = PHASE_TITLE;
    this.time = 0;
    this.countdown = 0;
    this.lights = 0;
    this.message = '';
    this.messageUntil = 0;
    this.skids = [];
    this.particles = [];
    this.standings = [];
    this.finishOrder = [];
    this.lapFlash = 0;
    this.reset();
  }

  reset() {
    this.rng = makeRng(this.seed);
    // Shuffle the grid: the player starts somewhere in the pack, never on pole.
    const order = this.cars.slice();
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    // Keep the player out of the front row so there is racing to do.
    const playerSlot = order.indexOf(this.player);
    if (playerSlot < 2) {
      const swap = order[2 + Math.floor(this.rng() * 3)];
      order[order.indexOf(swap)] = this.player;
      order[playerSlot] = swap;
    }
    order.forEach((car, slot) => car.reset(this.track, slot, this.rng));
    this.phase = PHASE_TITLE;
    this.time = 0;
    this.countdown = 0;
    this.lights = 0;
    this.message = '';
    this.messageUntil = 0;
    this.skids = [];
    this.particles = [];
    this.standings = this.cars.slice();
    this.finishOrder = [];
    this.playerFinishAt = 0;
    this.lapFlash = 0;
  }

  switchTrack(index) {
    if (index === this.trackIndex) return;
    this.trackIndex = index % TRACKS.length;
    this.trackDef = TRACKS[this.trackIndex];
    this.track = new Track(this.trackDef);
    this.reset();
  }

  startCountdown() {
    if (this.phase !== PHASE_TITLE && this.phase !== PHASE_FINISHED) return;
    this.reset();
    this.phase = PHASE_COUNTDOWN;
    this.countdown = 3.2;
    this.lights = 0;
  }

  /** The race clock only runs once the lights go out. */
  step(dt, input) {
    if (this.phase === PHASE_COUNTDOWN) {
      this.countdown -= dt;
      this.lights = this.countdown > 2.4 ? 1 : this.countdown > 1.6 ? 2 : this.countdown > 0.8 ? 3 : this.countdown > 0 ? 4 : 5;
      if (this.countdown <= 0) {
        this.phase = PHASE_RACING;
        this.time = 0;
        this.cars.forEach((c) => { c.lapStart = 0; });
        this.showMessage('GO!', 1.2);
      }
      return;
    }
    if (this.phase !== PHASE_RACING && this.phase !== PHASE_FINISHED) return;

    this.time += dt;
    if (this.phase === PHASE_RACING) {
      for (const car of this.cars) {
        if (car.finished) {
          // A finished car keeps cruising on autopilot while the rest come home.
          const cruise = car.driveAI(dt, this.track, this.time, this.cars);
          car.step(dt, this.track, cruise, false);
          continue;
        }
        const ctrl = car.isPlayer
          ? input
          : car.driveAI(dt, this.track, this.time, this.cars);
        const draft = car.findDraft(this.cars, this.track);
        const prevX = car.x;
        const prevY = car.y;
        car.step(dt, this.track, ctrl, draft);
        if (car.drifting) this.addSkid(prevX, prevY, car.x, car.y);
        if (car.offTrack && Math.abs(car.speed) > 120 && this.rng() < 0.5) {
          this.particles.push({ x: car.x, y: car.y, vx: (this.rng() - 0.5) * 60, vy: (this.rng() - 0.5) * 60, life: 0.7, max: 0.7, kind: 'dust' });
        }
        // Lap counting: progress is unwrapped distance along the track, so the
        // number of finished laps is how many whole lengths it holds. Crossing
        // the line the first time only starts lap 1's clock.
        const lapsDone = Math.max(0, Math.floor(car.progress / this.track.length));
        if (lapsDone > car.lapsDone) {
          if (lapsDone >= 1) {
            const lapTime = this.time - car.lapStart;
            car.lastLap = lapTime;
            if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
          }
          car.lapStart = this.time;
          car.lapsDone = lapsDone;
          car.lap = Math.min(lapsDone + 1, LAPS);
          if (car.isPlayer && lapsDone >= 1) {
            this.lapFlash = 1;
            this.showMessage(car.lap === LAPS ? 'FINAL LAP' : `LAP ${car.lap}/${LAPS}`, 1.6);
          }
        }
        if (car.progress >= LAPS * this.track.length && !car.finished) {
          car.finished = true;
          car.finishTime = this.time;
          this.finishOrder.push(car);
          if (car.isPlayer) {
            this.playerFinishAt = this.time;
            this.showMessage('FINISH', 3);
          }
        }
      }
      // Car-to-car contact.
      for (let i = 0; i < this.cars.length; i += 1) {
        for (let j = i + 1; j < this.cars.length; j += 1) {
          collideCars(this.cars[i], this.cars[j]);
        }
      }
      // Positions: finished cars first by time, then by progress.
      this.standings = this.cars.slice().sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      });
      // Everyone home: the results wait until every car finishes, or 25 s
      // after the player crossed the line, so nobody reads as DNF mid-race.
      if (this.finishOrder.length === this.cars.length) this.phase = PHASE_FINISHED;
      else if (this.playerFinishAt && this.time - this.playerFinishAt > 25) this.phase = PHASE_FINISHED;
    }
    // Particles and skid marks fade whether the race is running or done.
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
    if (this.lapFlash > 0) this.lapFlash = Math.max(0, this.lapFlash - dt);
  }

  addSkid(x1, y1, x2, y2) {
    this.skids.push({ x1, y1, x2, y2, life: 6 });
  }

  showMessage(text, seconds) {
    this.message = text;
    this.messageUntil = this.time + seconds;
  }

  get position() {
    return this.standings.indexOf(this.player) + 1;
  }

  get playerLap() {
    return Math.min(this.player.lap, LAPS);
  }

  get raceOver() {
    return this.phase === PHASE_FINISHED;
  }

  formatTime(t) {
    return formatTime(t);
  }
}

export { formatTime, STEP };
