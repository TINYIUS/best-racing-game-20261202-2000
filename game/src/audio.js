// Emberline GP — all sound is synthesised live with WebAudio: no audio files,
// nothing to download. One clear job: engine, skids, beeps and fanfares.

/** Lazily built on the first user gesture, so autoplay rules are respected. */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.skidSource = null;
    this.skidGain = null;
  }

  /** Build the audio graph. Safe to call on every gesture; builds once. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    // Engine: a sawtooth whose pitch follows speed, through a low-pass.
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
    this.engineOsc.start();
    // Skid: looped filtered noise, silent until a drift starts.
    const noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    this.skidSource = this.ctx.createBufferSource();
    this.skidSource.buffer = noise;
    this.skidSource.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 0.8;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(band).connect(this.skidGain).connect(this.ctx.destination);
    this.skidSource.start();
  }

  /** Call every frame: engine pitch from speed, skid level from drifting. */
  update(speed01, drifting, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(racing ? 0.05 + speed01 * 0.05 : 0, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(58 + speed01 * 165 + (drifting ? 22 : 0), t, 0.06);
    this.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.05);
  }

  /** A short tone: countdown beeps, the go-note, lap chimes. */
  tone(freq, seconds, type = 'sine', volume = 0.16, when = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  countdownBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.12);
  }

  lapChime() {
    this.tone(660, 0.12, 'sine', 0.14);
    this.tone(990, 0.2, 'sine', 0.14, 0.1);
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((freq, i) => this.tone(freq, 0.35, 'triangle', 0.16, i * 0.13));
  }

  thud() {
    this.tone(90, 0.18, 'sine', 0.22);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }
}
