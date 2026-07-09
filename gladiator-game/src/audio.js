// ==========================================================================
//  Procedural sound via the WebAudio API — no asset files needed. Sword
//  swings, metal clangs, flesh impacts, a crowd roar bed, and death cries.
// ==========================================================================

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this._startCrowd();
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  _env(node, gain, attack, decay) {
    const t = this.ctx.currentTime;
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(gain, t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  _noise(dur) {
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, sr * dur, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  swing() {
    if (!this.ctx) return;
    const src = this._noise(0.3);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1600; bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    src.connect(bp); bp.connect(g); g.connect(this.master);
    const t = this.ctx.currentTime;
    bp.frequency.setValueAtTime(900, t);
    bp.frequency.exponentialRampToValueAtTime(3200, t + 0.18);
    this._env(g, 0.35, 0.02, 0.22);
    src.start(); src.stop(t + 0.3);
  }

  clang() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [1800, 2700, 3900, 5200].forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.05);
      o.connect(g); g.connect(this.master);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25 / (i + 1), t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.start(t); o.stop(t + 0.5);
    });
  }

  flesh() {
    if (!this.ctx) return;
    const src = this._noise(0.25);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 500;
    const g = this.ctx.createGain();
    src.connect(lp); lp.connect(g); g.connect(this.master);
    this._env(g, 0.5, 0.005, 0.18);
    // low thud body
    const o = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = 90;
    o.connect(og); og.connect(this.master);
    this._env(og, 0.4, 0.005, 0.16);
    const t = this.ctx.currentTime;
    src.start(); src.stop(t + 0.25);
    o.start(t); o.stop(t + 0.25);
  }

  death() {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    const t = this.ctx.currentTime;
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.6);
    const dist = this.ctx.createWaveShaper();
    dist.curve = this._distCurve(30);
    o.connect(dist); dist.connect(g); g.connect(this.master);
    this._env(g, 0.4, 0.02, 0.7);
    o.start(t); o.stop(t + 0.8);
    this.flesh();
  }

  hurt() {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'square';
    const t = this.ctx.currentTime;
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.2);
    o.connect(g); g.connect(this.master);
    this._env(g, 0.25, 0.01, 0.25);
    o.start(t); o.stop(t + 0.3);
  }

  cheer() {
    // brief swell of the crowd bed
    if (!this.crowdGain) return;
    const t = this.ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, t);
    this.crowdGain.gain.linearRampToValueAtTime(0.28, t + 0.15);
    this.crowdGain.gain.linearRampToValueAtTime(0.09, t + 2.2);
  }

  _distCurve(amount) {
    const n = 256, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * Math.PI / 180) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  _startCrowd() {
    // filtered noise bed = distant murmuring crowd
    const src = this._noise(4);
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 700;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 120;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.09;
    src.connect(hp); hp.connect(lp); lp.connect(this.crowdGain);
    this.crowdGain.connect(this.master);
    src.start();
    // slow LFO on the crowd to make it breathe
    const lfo = this.ctx.createOscillator();
    const lfoG = this.ctx.createGain();
    lfo.frequency.value = 0.15; lfoG.gain.value = 0.03;
    lfo.connect(lfoG); lfoG.connect(this.crowdGain.gain);
    lfo.start();
  }
}
