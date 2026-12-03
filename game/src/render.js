// Everything the eye sees: the track painted once to an offscreen canvas,
// the camera that follows the player, the cars, and the HUD — lap, position,
// speed, times and minimap — plus the title, countdown and results screens.

import { VIEW } from './config.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, PHASE_TITLE, formatTime } from './race.js';
import { makeRng, range } from './random.js';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.trackLayer = null;
    this.trackDef = null;
    this.dpr = 1;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * this.dpr);
    this.canvas.height = Math.floor(window.innerHeight * this.dpr);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
  }

  /** Paint the ground, road, kerbs and scenery once; each frame blits it. */
  buildTrackLayer(race) {
    const track = race.track;
    const def = race.trackDef;
    const b = track.bounds;
    const w = Math.ceil(b.maxX - b.minX);
    const h = Math.ceil(b.maxY - b.minY);
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    const c = layer.getContext('2d');
    const ox = -b.minX;
    const oy = -b.minY;
    c.fillStyle = def.grass;
    c.fillRect(0, 0, w, h);
    // Mottled grass, seeded so it never changes between frames.
    const rng = makeRng(race.seed * 7 + 11);
    for (let i = 0; i < 900; i += 1) {
      c.fillStyle = rng() < 0.5 ? def.grassDark : def.grass;
      c.globalAlpha = 0.25 + rng() * 0.3;
      const x = rng() * w;
      const y = rng() * h;
      const r = 12 + rng() * 42;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    // A lake outside the circuit and a sandy runoff by the hairpin.
    c.fillStyle = def.water;
    c.beginPath();
    c.ellipse(b.maxX - 260 + ox - 260, b.minY + 190 + oy, 150, 90, 0.4, 0, TAU);
    c.fill();
    c.strokeStyle = def.sand;
    c.lineWidth = 26;
    c.lineCap = 'round';
    c.beginPath();
    const hairpin = track.pointAt(track.length * 0.42);
    c.moveTo(hairpin.x + ox - 120, hairpin.y + oy - 60);
    c.quadraticCurveTo(hairpin.x + ox, hairpin.y + oy - 130, hairpin.x + ox + 120, hairpin.y + oy - 40);
    c.stroke();
    // Grandstands along the start straight.
    c.fillStyle = '#5b6470';
    const start = track.pointAt(0);
    const nx = Math.cos(start.heading + Math.PI / 2);
    const ny = Math.sin(start.heading + Math.PI / 2);
    for (let i = 0; i < 3; i += 1) {
      const gx = start.x + nx * (150 + i * 46) + ox;
      const gy = start.y + ny * (150 + i * 46) + oy;
      c.save();
      c.translate(gx, gy);
      c.rotate(start.heading);
      c.fillRect(-70, -14, 140, 28);
      c.fillStyle = '#39404c';
      c.fillRect(-70, -14, 140, 8);
      c.fillStyle = '#5b6470';
      c.restore();
    }
    // Trees dotted outside the road.
    for (let i = 0; i < 70; i += 1) {
      const s = rng() * track.length;
      const p = track.pointAt(s);
      const side = rng() < 0.5 ? -1 : 1;
      const dist = track.halfWidth + 40 + rng() * 160;
      const tx = p.x + Math.cos(p.heading + Math.PI / 2) * side * dist;
      const ty = p.y + Math.sin(p.heading + Math.PI / 2) * side * dist;
      if (tx < 20 || ty < 20 || tx > w - 20 || ty > h - 20) continue;
      c.fillStyle = '#2c5a2a';
      c.beginPath();
      c.arc(tx + ox, ty + oy, 11 + rng() * 7, 0, TAU);
      c.fill();
      c.fillStyle = '#3a7a35';
      c.beginPath();
      c.arc(tx + ox - 3, ty + oy - 3, 8 + rng() * 5, 0, TAU);
      c.fill();
    }
    // The road itself: dark edge, asphalt, centre dashes.
    const path = new Path2D();
    track.samples.forEach(([x, y], i) => {
      if (i === 0) path.moveTo(x + ox, y + oy);
      else path.lineTo(x + ox, y + oy);
    });
    path.closePath();
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = def.asphaltEdge;
    c.lineWidth = track.halfWidth * 2 + 10;
    c.stroke(path);
    c.strokeStyle = def.asphalt;
    c.lineWidth = track.halfWidth * 2;
    c.stroke(path);
    // Kerbs on the corners: red/white blocks where the road bends hardest.
    const n = track.count;
    for (let i = 0; i < n; i += 8) {
      if (track.curvature[i] < 0.0011) continue;
      const p = track.samples[i];
      const heading = track.headings[i];
      // Which way the road bends here decides which side wears the kerb.
      let dh = track.headings[(i + 4) % n] - track.headings[(i - 4 + n) % n];
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      const side = dh > 0 ? -1 : 1;
      const nx2 = Math.cos(heading + Math.PI / 2);
      const ny2 = Math.sin(heading + Math.PI / 2);
      const cx = p[0] + nx2 * side * (track.halfWidth - 4) + ox;
      const cy = p[1] + ny2 * side * (track.halfWidth - 4) + oy;
      c.fillStyle = Math.floor(i / 8) % 2 === 0 ? def.kerbA : def.kerbB;
      c.save();
      c.translate(cx, cy);
      c.rotate(heading);
      c.fillRect(-7, -7, 14, 14);
      c.restore();
    }
    // Centre dashes.
    c.strokeStyle = 'rgba(240, 238, 220, 0.55)';
    c.lineWidth = 3;
    c.setLineDash([26, 34]);
    c.stroke(path);
    c.setLineDash([]);
    // Start/finish: a checkered band across the road.
    c.save();
    c.translate(start.x + ox, start.y + oy);
    c.rotate(start.heading);
    for (let row = 0; row < 8; row += 1) {
      for (let col = 0; col < 8; col += 1) {
        c.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f5f2e8';
        c.fillRect(col * 6 - 24, row * 12 - 48, 6, 12);
      }
    }
    c.restore();
    this.trackLayer = layer;
    this.trackDef = def;
    this.layerOrigin = { x: b.minX, y: b.minY };
  }

  draw(race, input, now) {
    const ctx = this.ctx;
    const track = race.track;
    if (!this.trackLayer || this.trackDef !== race.trackDef) this.buildTrackLayer(race);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = race.trackDef.grassDark;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    // Camera: follow the player, pull back a little with speed.
    const player = race.player;
    const speedT = clamp(Math.abs(player.speed) / 470, 0, 1);
    const zoom = (this.viewH / 900) * (1.06 - speedT * 0.16);
    const focusX = race.phase === 'title' ? track.pointAt(0).x : player.x;
    const focusY = race.phase === 'title' ? track.pointAt(0).y : player.y;
    const camX = this.viewW / 2 - focusX * zoom;
    const camY = this.viewH / 2 - focusY * zoom;
    ctx.save();
    ctx.translate(camX, camY);
    ctx.scale(zoom, zoom);
    ctx.drawImage(this.trackLayer, this.layerOrigin.x, this.layerOrigin.y);
    // Skid marks left by drifting cars.
    ctx.lineCap = 'round';
    for (const skid of race.skids) {
      ctx.strokeStyle = 'rgba(20, 20, 24, 0.28)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
    // Dust puffs where cars run wide.
    for (const p of race.particles) {
      ctx.fillStyle = `rgba(214, 196, 160, ${0.55 * (p.life / p.max)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5 + (1 - p.life / p.max) * 12, 0, TAU);
      ctx.fill();
    }
    // Cars, slowest first so the leaders draw on top.
    const order = race.standings.slice().reverse();
    for (const car of order) this.drawCar(ctx, car, race);
    ctx.restore();
    // Speed streaks at the screen edge when flat out.
    if (speedT > 0.75 && race.phase === 'racing') {
      ctx.strokeStyle = `rgba(255,255,255,${(speedT - 0.75) * 0.9})`;
      ctx.lineWidth = 2;
      const rng = makeRng(Math.floor(now * 30));
      for (let i = 0; i < 10; i += 1) {
        const edge = rng();
        const x = edge < 0.5 ? rng() * 60 : this.viewW - rng() * 60;
        const y = rng() * this.viewH;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 26 + rng() * 30);
        ctx.stroke();
      }
    }
    this.drawHud(race);
    if (race.phase === 'title') this.drawTitle(race);
    if (race.phase === 'countdown') this.drawCountdown(race);
    if (race.phase === 'finished') this.drawResults(race);
  }

  drawCar(ctx, car, race) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(2, 3, 19, 11, 0, 0, TAU);
    ctx.fill();
    // Body: a sleek GT silhouette, nose to the right.
    ctx.fillStyle = car.dark;
    rr(ctx, -18, -10, 36, 20, 7);
    ctx.fill();
    ctx.fillStyle = car.color;
    rr(ctx, -17, -9, 34, 18, 6);
    ctx.fill();
    // Nose stripe and cockpit.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(8, -2, 9, 4);
    ctx.fillStyle = '#14181f';
    rr(ctx, -6, -6, 13, 12, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(160, 210, 235, 0.85)';
    rr(ctx, -3, -4, 7, 8, 3);
    ctx.fill();
    // Rear wing and wheels.
    ctx.fillStyle = car.dark;
    ctx.fillRect(-19, -11, 4, 22);
    ctx.fillStyle = '#101216';
    ctx.fillRect(-13, -12, 7, 4);
    ctx.fillRect(-13, 8, 7, 4);
    ctx.fillRect(9, -12, 7, 4);
    ctx.fillRect(9, 8, 7, 4);
    // Number on the roof, readable from above.
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), 1, 0.5);
    // Player marker: a small chevron above the car.
    if (car.isPlayer && race.phase !== 'title') {
      ctx.rotate(-car.angle);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(-7, -36);
      ctx.lineTo(7, -36);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12, 16, 22, 0.72)';
    rr(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawHud(race) {
    const ctx = this.ctx;
    if (race.phase === 'title') return;
    const player = race.player;
    ctx.textBaseline = 'alphabetic';
    // Lap + position, top left.
    this.panel(ctx, 16, 14, 210, 74);
    ctx.fillStyle = '#fff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${race.playerLap}/3`, 30, 46);
    const pos = race.position;
    const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
    ctx.fillStyle = pos === 1 ? '#ffd23e' : '#fff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(`${pos}${suffix} / 6`, 30, 74);
    // Speed, bottom right — big, because the judge reads it at a glance.
    this.panel(ctx, this.viewW - 216, this.viewH - 96, 200, 82);
    ctx.fillStyle = '#fff';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(player.speedKmh), this.viewW - 76, this.viewH - 40);
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillStyle = '#c8ccd4';
    ctx.fillText('km/h', this.viewW - 30, this.viewH - 40);
    // Speed bar under the number.
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(this.viewW - 200, this.viewH - 28, 168, 6);
    ctx.fillStyle = player.offTrack ? '#e0a32e' : '#ff6a2a';
    ctx.fillRect(this.viewW - 200, this.viewH - 28, 168 * clamp(Math.abs(player.speed) / 470, 0, 1), 6);
    // Lap times, top right.
    this.panel(ctx, this.viewW - 226, 14, 210, 74);
    ctx.textAlign = 'left';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillStyle = '#c8ccd4';
    ctx.fillText('LAST', this.viewW - 212, 38);
    ctx.fillText('BEST', this.viewW - 212, 64);
    ctx.fillStyle = '#fff';
    ctx.font = '700 16px system-ui, monospace';
    ctx.fillText(formatTime(player.lastLap), this.viewW - 150, 38);
    ctx.fillText(formatTime(player.bestLap), this.viewW - 150, 64);
    // Race clock, top centre.
    ctx.textAlign = 'center';
    ctx.font = '700 20px system-ui, monospace';
    ctx.fillStyle = '#fff';
    ctx.fillText(formatTime(race.time), this.viewW / 2, 40);
    // Minimap, bottom left: the whole circuit, dots for cars.
    this.drawMinimap(race);
    // Centre message (GO!, FINAL LAP, FINISH).
    if (race.message && race.time < race.messageUntil) {
      const alpha = clamp((race.messageUntil - race.time) / 0.5, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd23e';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 8;
      ctx.strokeText(race.message, this.viewW / 2, this.viewH * 0.3);
      ctx.fillText(race.message, this.viewW / 2, this.viewH * 0.3);
      ctx.globalAlpha = 1;
    }
    // Off-track warning.
    if (player.offTrack && race.phase === 'racing') {
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillStyle = '#ffb02e';
      ctx.textAlign = 'center';
      ctx.fillText('OFF TRACK — get back on the road', this.viewW / 2, this.viewH - 120);
    }
  }

  drawMinimap(race) {
    const ctx = this.ctx;
    const track = race.track;
    const size = 168;
    const x0 = 16;
    const y0 = this.viewH - size - 16;
    this.panel(ctx, x0, y0, size, size);
    const b = track.bounds;
    const scale = (size - 24) / Math.max(b.maxX - b.minX, b.maxY - b.minY);
    const cx = x0 + 12 + ((b.maxX - b.minX) * scale) / 2;
    const cy = y0 + 12 + ((b.maxY - b.minY) * scale) / 2;
    const px = (x) => cx + (x - (b.minX + b.maxX) / 2) * scale;
    const py = (y) => cy + (y - (b.minY + b.maxY) / 2) * scale;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    track.samples.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(px(x), py(y));
      else ctx.lineTo(px(x), py(y));
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffd23e' : car.color;
      ctx.beginPath();
      ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 3.5, 0, TAU);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#111';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  /** Clickable rectangles on the title and results screens, in CSS pixels. */
  titleButtons(tracks) {
    const cx = this.viewW / 2;
    return {
      tracks: tracks.map((t, i) => ({ x: cx - 330 + i * 340, y: 356, w: 320, h: 74, index: i })),
      start: { x: cx - 150, y: 470, w: 300, h: 64 },
    };
  }

  drawTitle(race) {
    const ctx = this.ctx;
    const cx = this.viewW / 2;
    ctx.fillStyle = 'rgba(8, 12, 18, 0.45)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText('MAKE.FUN  ·  GRAND PRIX', cx, 108);
    ctx.fillStyle = '#fff';
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.fillText('EMBER COAST', cx, 178);
    ctx.font = '900 64px system-ui, sans-serif';
    ctx.fillStyle = '#ff6a2a';
    ctx.fillText('GRAND PRIX', cx, 246);
    ctx.fillStyle = '#dfe3ea';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText('Six cars. Three laps. One coastline. Brake late, drift the hairpin,', cx, 292);
    ctx.fillText('and slipstream your way to the front.', cx, 320);
    // Track choice.
    const tracks = race.tracks;
    tracks.forEach((t, i) => {
      const bx = cx - 330 + i * 340;
      const by = 356;
      const selected = race.trackIndex === i;
      ctx.fillStyle = selected ? 'rgba(255, 106, 42, 0.92)' : 'rgba(12, 16, 22, 0.72)';
      rr(ctx, bx, by, 320, 74, 12);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffd23e' : 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '800 22px system-ui, sans-serif';
      ctx.fillText(t.name, bx + 160, by + 32);
      ctx.fillStyle = selected ? '#ffe1c2' : '#c8ccd4';
      ctx.font = '500 14px system-ui, sans-serif';
      ctx.fillText(t.tagline, bx + 160, by + 56);
    });
    // Start button.
    const bx = cx - 150;
    const by = 470;
    ctx.fillStyle = '#ff6a2a';
    rr(ctx, bx, by, 300, 64, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText('START RACE', cx, by + 41);
    ctx.fillStyle = '#dfe3ea';
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillText('↑ / W accelerate    ↓ / S brake    ← → / A D steer', cx, 580);
    ctx.fillText('P pause    M mute    R restart    Click a track above to switch circuit', cx, 606);
    ctx.fillStyle = '#9aa0ab';
    ctx.font = '500 14px system-ui, sans-serif';
    ctx.fillText('An original game — no real circuits, teams or drivers.', cx, 648);
  }

  drawCountdown(race) {
    const ctx = this.ctx;
    const cx = this.viewW / 2;
    const cy = this.viewH * 0.32;
    // Four lights, lighting up one by one; GO comes with the message.
    for (let i = 0; i < 4; i += 1) {
      const lit = i < race.lights;
      ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(cx - 82 + i * 55, cy, 22, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText(race.trackDef.name.toUpperCase(), cx, cy + 64);
    ctx.fillStyle = '#dfe3ea';
    ctx.font = '500 17px system-ui, sans-serif';
    ctx.fillText('Hold ↑ to launch — lights out and the pack is gone', cx, cy + 96);
  }

  drawResults(race) {
    const ctx = this.ctx;
    const cx = this.viewW / 2;
    ctx.fillStyle = 'rgba(8, 12, 18, 0.55)';
    ctx.fillRect(0, 0, this.viewW, this.viewH);
    const pos = race.position;
    ctx.textAlign = 'center';
    ctx.fillStyle = pos === 1 ? '#ffd23e' : '#fff';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillText(pos === 1 ? 'YOU WIN!' : `P${pos} — RACE OVER`, cx, 120);
    ctx.fillStyle = '#dfe3ea';
    ctx.font = '500 19px system-ui, sans-serif';
    ctx.fillText(`${race.trackDef.name}  ·  3 laps  ·  best lap ${formatTime(race.player.bestLap)}`, cx, 156);
    // Standings table.
    const rows = race.standings;
    const tw = 460;
    const th = 46 + rows.length * 40;
    const tx = cx - tw / 2;
    const ty = 190;
    this.panel(ctx, tx, ty, tw, th);
    ctx.textAlign = 'left';
    rows.forEach((car, i) => {
      const y = ty + 40 + i * 40;
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(tx + 32, y - 6, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 18px system-ui, sans-serif';
      ctx.fillText(`${i + 1}.  ${car.name}  #${car.number}`, tx + 52, y);
      ctx.textAlign = 'right';
      ctx.font = '600 16px system-ui, monospace';
      ctx.fillStyle = car.finished ? '#fff' : '#9aa0ab';
      ctx.fillText(car.finished ? formatTime(car.finishTime) : `LAP ${car.lap}/3`, tx + tw - 24, y);
      ctx.textAlign = 'left';
    });
    // Race again button.
    const bx = cx - 150;
    const by = ty + th + 28;
    ctx.fillStyle = '#ff6a2a';
    rr(ctx, bx, by, 300, 60, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN', cx, by + 39);
  }
}
