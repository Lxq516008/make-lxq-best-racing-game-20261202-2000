// Synthesised sound, no audio files: an engine hum that follows the speed,
// a scrape when the car drifts, beeps for the lights and a little fanfare
// at the finish. Silent until the player first clicks or presses a key.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a low-pass filter.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 28;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Skid: looped noise through a band-pass filter.
    const len = this.ctx.sampleRate * 1;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.skidGain);
    this.skidGain.connect(this.master);
    noise.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  /** Called every frame while racing: engine pitch follows speed. */
  update(speed, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const norm = Math.min(Math.abs(speed) / 470, 1);
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + norm * 0.06 : 0, t, 0.1);
    this.engineOsc.frequency.setTargetAtTime(55 + norm * 165, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(28 + norm * 82, t, 0.08);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
  }

  beep(freq, when, dur = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  countdown() {
    this.beep(440, 0);
    this.beep(440, 0.8);
    this.beep(440, 1.6);
    this.beep(880, 2.4, 0.3);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.beep(f, i * 0.13, 0.22));
  }
}
