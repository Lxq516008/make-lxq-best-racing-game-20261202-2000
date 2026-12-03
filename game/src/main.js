// Ember Coast Grand Prix — bootstrap and game loop.
// The loop runs the race on a fixed timestep, draws every animation frame,
// and wires the title and results buttons to the mouse.

import { Race, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE } from './race.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { stageShot } from './shots.js';
import { STEP } from './config.js';

const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;
const trackIndex = Number.parseInt(params.get('track') || '0', 10) || 0;
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const audio = new AudioEngine();

let race;
let frozen = false;
if (shotName) {
  // A staged screenshot: play the real race forward, then hold the frame.
  race = stageShot(shotName, seed);
  frozen = true;
} else {
  race = new Race(trackIndex, seed);
}

function resultsButton() {
  const rows = race.standings.length;
  const th = 46 + rows * 40;
  return { x: renderer.viewW / 2 - 150, y: 190 + th + 28, w: 300, h: 60 };
}

function handleClicks() {
  for (const click of input.takeClicks()) {
    audio.ensure();
    if (race.phase === PHASE_TITLE) {
      const buttons = renderer.titleButtons(race.tracks);
      for (const rect of buttons.tracks) {
        if (input.hit(click, rect)) {
          race.switchTrack(rect.index);
          return;
        }
      }
      if (input.hit(click, buttons.start)) {
        race.startCountdown();
        audio.countdown();
      }
    } else if (race.phase === PHASE_FINISHED) {
      if (input.hit(click, resultsButton())) {
        race.startCountdown();
        audio.countdown();
      }
    }
  }
}

function handleKeys() {
  if (input.down('r') && (race.phase === PHASE_RACING || race.phase === PHASE_FINISHED)) {
    input.keys.delete('r');
    race.startCountdown();
    audio.countdown();
  }
  if (input.down('enter', ' ') && race.phase === PHASE_TITLE) {
    input.keys.delete('enter');
    input.keys.delete(' ');
    audio.ensure();
    race.startCountdown();
    audio.countdown();
  }
  audio.setMuted(input.muted);
}

let last = performance.now();
let acc = 0;
let statusAt = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!frozen) {
    handleClicks();
    handleKeys();
    if (!input.paused && race.phase !== PHASE_TITLE) {
      acc += dt;
      while (acc >= STEP) {
        race.step(STEP, input.drive());
        acc -= STEP;
      }
    }
    audio.update(race.player.speed, race.player.drifting, race.phase === PHASE_RACING);
  }
  renderer.draw(race, input, now / 1000);
  if (input.paused && race.phase !== PHASE_TITLE) {
    const ctx = renderer.ctx;
    ctx.fillStyle = 'rgba(8, 12, 18, 0.6)';
    ctx.fillRect(0, 0, renderer.viewW, renderer.viewH);
    ctx.fillStyle = '#fff';
    ctx.font = '900 48px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', renderer.viewW / 2, renderer.viewH / 2);
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillStyle = '#dfe3ea';
    ctx.fillText('Press P to resume', renderer.viewW / 2, renderer.viewH / 2 + 40);
  }
  if (now - statusAt > 1000) {
    statusAt = now;
    if (race.phase === PHASE_RACING || race.phase === PHASE_FINISHED) {
      statusEl.textContent = `Lap ${race.playerLap} of 3, position ${race.position} of 6, ${race.player.speedKmh} kilometres per hour.`;
    }
  }
}

window.addEventListener('resize', () => renderer.resize());
requestAnimationFrame(frame);
// One synchronous draw so a headless screenshot has a frame even before
// the first animation frame fires.
renderer.draw(race, input, 0);
if (frozen) document.body.dataset.ready = '1';
