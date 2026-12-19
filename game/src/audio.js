// Aurora Run — synthesized sound: engine, wind, ring chimes, warnings.
// WebAudio only, created on the first user gesture; M mutes.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.wind = ctx.createBufferSource();
    this.wind.buffer = buf;
    this.wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    this.wind.start();
  }

  update(s) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 38 + s.throttle * 92 + (s.boost ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + s.throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(
      s.mode === 'fly' ? 0.035 + s.throttle * 0.075 : 0.012, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      s.mode === 'fly' ? Math.min(0.16, s.speed / 620) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + s.speed * 9, t, 0.15);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slide = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ring(centre) {
    this.tone(centre ? 1046 : 880, 0.34, 'sine', 0.18);
    this.tone(centre ? 1568 : 1318, 0.42, 'sine', 0.14, 0.07);
    if (centre) this.tone(2093, 0.5, 'sine', 0.1, 0.15);
  }
  click() { this.tone(660, 0.07, 'triangle', 0.1); }
  gear() { this.tone(220, 0.16, 'triangle', 0.12, 0, -90); }
  warn() { this.tone(980, 0.13, 'square', 0.05); }
  thud(hard) {
    this.tone(hard ? 70 : 96, 0.32, 'sine', 0.3, 0, -38);
    this.tone(180, 0.12, 'triangle', 0.1);
  }
  crash() {
    this.tone(120, 0.7, 'sawtooth', 0.22, 0, -85);
    this.tone(55, 0.9, 'sine', 0.32, 0, -25);
  }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, i * 0.13));
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
