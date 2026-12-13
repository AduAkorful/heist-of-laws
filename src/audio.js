/** Procedural sound: everything is synthesised with Web Audio, so it adds no download weight. */
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.paused = false; this.master = null; this.noiseBuf = null; this.sirenT = 0; }

  init() {
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      this.master.connect(comp); comp.connect(ctx.destination);
      const len = ctx.sampleRate * 1.5, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbient();
    } catch { this.ctx = null; }
  }
  resume() { try { this.ctx?.resume(); } catch { /* ignore */ } }
  setPaused(p) {
    this.paused = p;
    if (!this.ctx) return;
    try { p ? this.ctx.suspend() : this.ctx.resume(); } catch { /* ignore */ }
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  startAmbient() {
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); out.gain.value = 0.05; out.connect(this.master);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 170; lp.connect(out);
    for (const [f, det] of [[55, 0], [55.4, 6], [82.5, -4]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(t);
    }
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 60;
    lfo.connect(lg); lg.connect(lp.frequency); lfo.start(t);
    // faint high airy shimmer
    const n = c.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 2400; hp.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = 0.004; n.connect(hp); hp.connect(ng); ng.connect(this.master); n.start(t);
  }

  tone({ f = 440, f2 = null, dur = 0.2, type = 'sine', vol = 0.2, delay = 0, attack = 0.005, out = null }) {
    const c = this.ctx; if (!c || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise({ dur = 0.1, vol = 0.2, hp = 200, lp = 6000, delay = 0, sweep = null, out = null }) {
    const c = this.ctx; if (!c || this.muted) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const h = c.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp;
    const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(lp, t);
    if (sweep) l.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(h); h.connect(l); l.connect(g); g.connect(out || this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  // --- events ---
  take(law) {
    if (law === 0) { this.tone({ f: 300, f2: 50, dur: 0.6, vol: 0.3 }); this.tone({ f: 600, f2: 120, dur: 0.5, type: 'triangle', vol: 0.1 }); }
    else if (law === 1) { this.noise({ dur: 0.25, vol: 0.28, hp: 80, lp: 1800, sweep: 200 }); this.tone({ f: 180, f2: 70, dur: 0.3, type: 'square', vol: 0.1 }); }
    else { this.tone({ f: 1500, f2: 260, dur: 0.5, vol: 0.18 }); this.tone({ f: 2250, f2: 390, dur: 0.4, vol: 0.06, delay: 0.03 }); }
  }
  give(law) {
    const f = [140, 220, 520][law];
    this.tone({ f, f2: f * 5, dur: 0.35, vol: 0.2 }); this.tone({ f: f * 2, f2: f * 7, dur: 0.3, type: 'triangle', vol: 0.07, delay: 0.04 });
  }
  /** burning a law: a rising shimmer chord in the law's register */
  spend(law) {
    const base = [196, 262, 392][law];
    [1, 1.5, 2, 3].forEach((m, i) => this.tone({ f: base * m * 0.5, f2: base * m, dur: 0.9, vol: 0.1 / (i + 1), type: i ? 'sine' : 'triangle', delay: i * 0.05, attack: 0.05 }));
    this.noise({ dur: 0.6, vol: 0.05, hp: 3000, lp: 9000, sweep: 6000 });
  }
  slip() { this.tone({ f: 520, f2: 130, dur: 0.5, vol: 0.12, type: 'triangle' }); }
  deny() { this.tone({ f: 130, dur: 0.12, type: 'square', vol: 0.07 }); }
  relic() { this.tone({ f: 880, dur: 0.35, vol: 0.16 }); this.tone({ f: 1320, dur: 0.5, vol: 0.14, delay: 0.09 }); this.tone({ f: 1760, dur: 0.6, vol: 0.06, delay: 0.18 }); }
  step(run) { this.noise({ dur: 0.05, vol: run ? 0.07 : 0.045, hp: 250, lp: 900 + Math.random() * 400 }); }
  jump() { this.tone({ f: 200, f2: 420, dur: 0.14, vol: 0.06, type: 'triangle' }); }
  mantle() { this.noise({ dur: 0.08, vol: 0.06, hp: 300, lp: 1800 }); this.tone({ f: 260, f2: 520, dur: 0.18, vol: 0.05, type: 'triangle', delay: 0.05 }); }
  slide() { this.noise({ dur: 0.55, vol: 0.08, hp: 500, lp: 3200, sweep: 900 }); }
  land(hard) { this.noise({ dur: 0.1, vol: Math.min(0.2, 0.05 + hard * 0.02), hp: 60, lp: 500 }); }
  style() { [1047, 1319, 1568].forEach((f, i) => this.tone({ f, dur: 0.22, vol: 0.07, type: 'triangle', delay: i * 0.05 })); }
  /** a guard's "huh?": a soft rising question */
  suspect() { this.tone({ f: 392, f2: 560, dur: 0.28, vol: 0.09, type: 'triangle' }); this.tone({ f: 196, dur: 0.5, vol: 0.05, type: 'sine' }); }
  /** spotted: a hard orchestral-ish stab, low hit + bright cluster */
  stinger() {
    this.tone({ f: 70, f2: 45, dur: 0.6, vol: 0.32, type: 'sine' }); this.noise({ dur: 0.25, vol: 0.16, hp: 60, lp: 900 });
    [622, 740, 932].forEach((f, i) => this.tone({ f, dur: 0.5, vol: 0.06, type: 'sawtooth', delay: 0.01 * i }));
  }
  /** a guard's boot on marble, panned and faded by where it is relative to the listener */
  guardStep(vol, pan, run) {
    const c = this.ctx; if (!c || this.muted || vol < 0.004) return;
    if (!this.panPool) this.panPool = [];
    let p = this.panPool.pop();
    if (!p) { p = c.createStereoPanner(); p.connect(this.master); }
    p.pan.value = Math.max(-1, Math.min(1, pan));
    this.noise({ dur: run ? 0.07 : 0.06, vol, hp: 180, lp: run ? 1700 : 1200, out: p });
    this.tone({ f: run ? 95 : 80, dur: 0.07, vol: vol * 0.6, out: p });
    setTimeout(() => this.panPool.push(p), 200);
  }
  /** keeper speech: gibberish syllables through vowel formants. voice = { f0, rate, buzz }, pan -1..1, vol 0..1 */
  voice(text, voice, pan = 0, vol = 1) {
    const c = this.ctx; if (!c || this.muted || vol < 0.03) return;
    const VOW = [[800, 1200], [400, 2300], [300, 2800], [500, 900], [350, 800], [650, 1700]];
    const ask = /\?\s*$/.test(text), shout = /!/.test(text);
    const n = Math.max(1, Math.min(9, Math.round(text.replace(/[^a-z]/gi, '').length / 3.2)));
    const { f0 = 150, rate = 0.13, buzz = 'sawtooth' } = voice || {};
    const out = c.createStereoPanner(); out.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(this.master);
    const g = c.createGain(); g.gain.value = 0; g.connect(out);
    const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 9;
    const o = c.createOscillator(); o.type = buzz;
    const mix = c.createGain(); mix.gain.value = 3.2; f1.connect(mix); f2.connect(mix); mix.connect(g);
    o.connect(f1); o.connect(f2);
    let t = c.currentTime + 0.02, seed = 0;
    for (let k = 0; k < text.length; k++) seed = (seed * 31 + text.charCodeAt(k)) % 9973; // same line, same words
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const peak = 0.11 * vol * (shout ? 1.5 : 1), base = f0 * (shout ? 1.25 : 1);
    o.frequency.setValueAtTime(base, t);
    for (let i = 0; i < n; i++) {
      const d = rate * (0.75 + rnd() * 0.6), v = VOW[Math.floor(rnd() * VOW.length)], last = i === n - 1;
      const pitch = base * (1 + (rnd() - 0.5) * 0.25) * (last ? (ask ? 1.45 : 0.82) : 1);
      o.frequency.linearRampToValueAtTime(pitch, t + d * 0.6);
      f1.frequency.setValueAtTime(v[0], t); f2.frequency.setValueAtTime(v[1], t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + d * 0.25); g.gain.linearRampToValueAtTime(peak * 0.6, t + d * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + d);
      if (rnd() < 0.6) this.noise({ dur: 0.03, vol: peak * 0.35, hp: 2500, lp: 7000, delay: t - c.currentTime, out }); // consonant tick
      t += d + (last ? 0 : 0.02);
    }
    o.start(c.currentTime); o.stop(t + 0.05);
    setTimeout(() => { try { out.disconnect(); } catch { /* gone */ } }, (t - c.currentTime) * 1000 + 300);
  }
  /** heartbeat that quickens and swells with danger (0..1); call every frame */
  heartbeat(dt, level) {
    this.hbT = (this.hbT ?? 0) - dt;
    if (level < 0.12) { this.hbT = Math.min(this.hbT, 0.2); return; }
    if (this.hbT > 0) return;
    const v = 0.05 + level * 0.16;
    this.tone({ f: 58, f2: 40, dur: 0.16, vol: v, type: 'sine' });
    this.tone({ f: 52, f2: 36, dur: 0.2, vol: v * 0.75, type: 'sine', delay: 0.22 });
    this.hbT = 1.05 - level * 0.55;
  }
  spot() { this.tone({ f: 740, dur: 0.12, vol: 0.14, type: 'square' }); this.tone({ f: 988, dur: 0.18, vol: 0.14, type: 'square', delay: 0.11 }); }
  siren() { this.tone({ f: 420, f2: 520, dur: 0.45, vol: 0.06, type: 'sawtooth' }); this.tone({ f: 520, f2: 420, dur: 0.45, vol: 0.06, type: 'sawtooth', delay: 0.45 }); }
  caught() { this.tone({ f: 330, f2: 55, dur: 1.0, vol: 0.28, type: 'sawtooth' }); this.noise({ dur: 0.5, vol: 0.18, hp: 100, lp: 1200, sweep: 120 }); }
  fall() { this.tone({ f: 700, f2: 60, dur: 0.9, vol: 0.12, type: 'triangle' }); }
  thud() { this.tone({ f: 90, f2: 40, dur: 0.3, vol: 0.3 }); this.noise({ dur: 0.2, vol: 0.12, hp: 40, lp: 400 }); }
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => { this.tone({ f, dur: 0.7, vol: 0.14, delay: i * 0.13 }); this.tone({ f: f / 2, dur: 0.8, vol: 0.08, type: 'triangle', delay: i * 0.13 }); }); }

  /** generative score: soft minor-pentatonic plucks over a bass pulse; denser and higher as tension rises.
   *  Notes are scheduled ~0.25 s ahead on the audio clock so frame hitches never smear the rhythm. */
  music(tension = 0, held = 0) {
    const c = this.ctx; if (!c || this.muted || this.paused) return;
    if (!this.mBus) {
      this.mBus = c.createGain(); this.mBus.gain.value = 0.55;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      const dl = c.createDelay(1); dl.delayTime.value = 0.375; const fb = c.createGain(); fb.gain.value = 0.32;
      this.mBus.connect(lp); lp.connect(this.master); lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(this.master);
      this.mT = c.currentTime + 0.1; this.mStep = 0;
    }
    if (this.mT < c.currentTime) this.mT = c.currentTime + 0.05; // after mute/pause: resume, don't replay the backlog
    const scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22];
    const prog = [0, -4, -2, -5];                         // Am  F  G  E-ish roots (semitones)
    const beat = tension > 0.5 ? 0.1875 : 0.25;            // 16ths at 80 bpm calm, faster when hunted
    while (this.mT < c.currentTime + 0.3) {
      const s = this.mStep++, bar = Math.floor(s / 16) % 4, root = 57 + prog[bar];
      const d = this.mT - c.currentTime;
      const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
      const note = (n, dur, vol, type) => this.tone({ f: hz(n), dur, vol, type, delay: d, attack: 0.008, out: this.mBus });
      if (s % 16 === 0) note(root - 24, 2.6, 0.11, 'triangle');                   // bass
      if (tension > 0.5 && s % 4 === 2) note(root - 12, 0.18, 0.07, 'square');   // urgent off-beat bass
      const density = 0.18 + held * 0.08 + tension * 0.45;
      if (this.rand(s) < density && (s % 2 === 0 || tension > 0.5)) {
        const i = Math.floor(this.rand(s * 7.13) * (5 + held * 2));
        note(root + scale[Math.min(scale.length - 1, i)], 0.5, 0.045, 'sine');
      }
      if (tension > 0.5 && s % 2 === 1) this.noise({ dur: 0.03, vol: 0.025, hp: 7000, lp: 12000, delay: d });
      this.mT += beat;
    }
  }
  rand(x) { const v = Math.sin(x * 12.9898 + (this.seed || (this.seed = Math.random() * 100)) * 78.233) * 43758.5453; return v - Math.floor(v); }
  /** call every frame while the alarm is up */
  alarmTick(dt, active) {
    if (!active) { this.sirenT = 0; return; }
    this.sirenT -= dt;
    if (this.sirenT <= 0) { this.siren(); this.sirenT = 1.3; }
  }
}
