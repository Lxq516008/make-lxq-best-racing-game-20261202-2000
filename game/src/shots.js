// Screenshot scenes behind ?shot=start|play|duel|end&seed=N. Each one plays the
// real race forward from a fresh grid for a fixed amount of time, the player
// car steered by the same AI that drives the rivals, so the frame is what a
// real game looks like and the same seed always gives the same frame.

import { Race, PHASE_FINISHED, PHASE_RACING } from './race.js';
import { STEP } from './config.js';

function autopilotInput(race) {
  const player = race.player;
  return player.driveAI(STEP, race.track, race.time, race.cars);
}

/** Step the race forward `seconds` of game time with the autopilot driving. */
function simulate(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.phase === PHASE_FINISHED) break;
    race.step(STEP, autopilotInput(race));
  }
}

/**
 * Build the race for the named scene and return it, staged and ready to draw.
 * start: the title screen over the grid. play: mid-race, lap 2, in the pack.
 * duel: the final lap, nose to tail. end: the results screen.
 */
export function stageShot(name, seed) {
  const race = new Race(0, seed);
  if (name !== 'play' && name !== 'duel' && name !== 'end') return race;
  race.startCountdown();
  simulate(race, 3.4);
  if (race.phase !== PHASE_RACING) return race;
  if (name === 'play') simulate(race, 34);
  else if (name === 'duel') simulate(race, 72);
  else simulate(race, 400);
  return race;
}
