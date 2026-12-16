/* Sound. Effects are layered from recordings (tools/sound/fx.mjs; see CREDITS.md). The music is this game's own (tools/sound/score.mjs):
   one tune, with its own arrangement for every room. While you sneak the room plays alone; move, and the drums come in under it, harder the better you
   flow; be half seen, and a clock and the strings creep over it; be seen, and the whole band takes the tune. All of them share one tempo and one set of
   chords and run on one clock, so anything can come in on the next beat. The escape is faster and has its own. */
import INDEX from './snd/fx.json';
import fxBin from './snd/fx.bin?url';
import room0 from './snd/room0.mp3?url'; import room1 from './snd/room1.mp3?url'; import room2 from './snd/room2.mp3?url'; import room3 from './snd/room3.mp3?url'; import room4 from './snd/room4.mp3?url';
import move from './snd/move.mp3?url'; import fear from './snd/fear.mp3?url'; import chase from './snd/chase.mp3?url'; import escape from './snd/escape.mp3?url'; import theme from './snd/theme.mp3?url'; import open from './snd/open.mp3?url'; import win from './snd/win.mp3?url';
import bed0 from './snd/bed0.mp3?url'; import bed1 from './snd/bed1.mp3?url'; import bed2 from './snd/bed2.mp3?url'; import bed3 from './snd/bed3.mp3?url'; import bed4 from './snd/bed4.mp3?url';

const BEDS = [bed0, bed1, bed2, bed3, bed4], VOL = 0.85;
const MUSIC = { room0, room1, room2, room3, room4, move, fear, chase, escape, theme, open, win }, BEAT = 60 / 126, BAR = BEAT * 4, PHRASE = BAR * 4, LAND = 5.2;
/** what repeats: seconds of music, with a quarter second of itself on either side. Those in SYNC share the beat */
const LOOPS = { room0: BAR * 32, room1: BAR * 32, room2: BAR * 32, room3: BAR * 32, room4: BAR * 32, move: BAR * 16, fear: BAR * 32, chase: BAR * 32, theme: BAR * 32, escape: 40 }, PAD = 0.25, SYNC = new Set(['room0', 'room1', 'room2', 'room3', 'room4', 'move', 'fear', 'chase']);
/** how each room answers back: seconds, darkness (Hz), how much */
const ROOMS = [[3.4, 3200, 0.34], [1.5, 2400, 0.24], [4.2, 1500, 0.3], [2.6, 4600, 0.36], [2.2, 2100, 0.28]];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.paused = 'title'; this.bufs = {}; this.beds = []; this.raw = {}; this.songs = {}; this.on = {}; this.want = {}; this.part = 0; this.last = {}; this.room = -1; this.heat = 0; this.mT = 0; }

  /** fetch and decode without waiting for a click; called once the first picture is up */
  async load() {
    if (this.loading) return; this.loading = true;
    try {
      const dc = this.dc = new OfflineAudioContext(2, 1, 48000), get = async (u) => (await fetch(u)).arrayBuffer(), dec = async (u) => dc.decodeAudioData(await get(u));
      const song = async (n) => { this.raw[n] = await get(MUSIC[n]); if (n === 'open' || n === 'room0' || n === 'chase') this.song(n); }, music = (async () => { for (const n of ['open', 'room0', 'chase', 'move', 'fear', 'room1', 'escape', 'win', 'room2', 'room3', 'room4', 'theme']) await song(n); })(), bin = await get(fxBin);
      await Promise.all(Object.entries(INDEX).map(async ([n, { v }]) => { this.bufs[n] = await Promise.all(v.map(([o, l]) => dc.decodeAudioData(bin.slice(o, o + l)))); }));
      for (let i = 0; i < 5; i++) this.beds[i] = await dec(BEDS[i]); await music;
    } catch (e) { console.warn('sound could not load', e); }
  }

  init() {
    this.load();
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC({ latencyHint: 'interactive' }), G = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 8; lim.ratio.value = 10; lim.attack.value = 0.003; lim.release.value = 0.16; // whatever still gets past it is rounded off, not cut off
      const N = 2048, soft = c.createWaveShaper(), curve = new Float32Array(N + 1); for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37)); } soft.curve = curve;
      lim.connect(G(0.5, soft)); soft.connect(c.destination);
      this.master = G(this.muted ? 0 : VOL, lim);
      this.fx = G(1, this.master);
      this.conv = c.createConvolver(); this.conv.connect(this.wet = G(0, this.master)); this.send = G(1, this.conv);
      this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 900; this.lp.Q.value = 0.3; this.lp.connect(this.duck = G(1, this.master));
      this.mBus = G(1.15 * (this.vol ?? 1) ** 2, this.lp); this.bBus = G(0, this.lp);
      this.mix = {}; for (const n in MUSIC) this.mix[n] = G(n === 'open' || n === 'win' ? 1 : 0, this.mBus);
      document.addEventListener('visibilitychange', () => { try { if (document.hidden) c.suspend(); else c.resume(); } catch { /* ignore */ } });
      this.setPaused(this.paused); this.enter(0);
    } catch { this.ctx = null; }
  }
  /** the player's own choice of how loud the music is */
  loudness(v) { this.vol = v; this.mBus?.gain.setTargetAtTime(1.15 * v * v, this.ctx.currentTime, 0.05); }
  resume() { try { this.ctx?.resume(); } catch { /* ignore */ } }
  /** p: false, 'pause' (the world falls silent and the music goes behind a door) or 'title' (only the music) */
  setPaused(p) { this.paused = p; const c = this.ctx; if (!c) return; this.fx.gain.setTargetAtTime(p ? 0 : 1, c.currentTime, 0.05); this.wet.gain.setTargetAtTime(p ? 0 : this.wetV ?? 0.3, c.currentTime, 0.2); this.lp.frequency.setTargetAtTime(p === 'pause' ? 600 : 19000, c.currentTime, p ? 0.08 : 0.2); this.bBus.gain.setTargetAtTime(p === 'title' ? 0 : 0.3, c.currentTime, 0.3); this.slowed = false; }
  toggleMute() { this.muted = !this.muted; if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : VOL, this.ctx.currentTime, 0.03); return this.muted; }

  /** walk into another room: its echo and its air */
  enter(i) {
    const c = this.ctx; if (!c || i === this.room || !ROOMS[i]) return; this.room = i; const [s, dark, wet] = ROOMS[i], t = c.currentTime; this.wetV = wet;
    this.wet.gain.cancelScheduledValues(t); this.wet.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => { if (this.room !== i) return; this.conv.buffer = this.echo(s, dark); this.wet.gain.setTargetAtTime(this.paused ? 0 : wet, c.currentTime, 0.1); }, 260);
  }
  echo(s, dark) {
    const c = this.ctx, n = Math.floor(s * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let y = 0, z = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate, k = 1 - Math.exp(-6.283 * (dark * Math.exp(-2.2 * t / s) + 180) / c.sampleRate); y += ((Math.random() * 2 - 1) - y) * k; z += (y - z) * 0.004; d[i] = (y - z) * 10 ** (-3 * t / s) * Math.min(1, t / 0.012); } for (const [at, g] of [[0.013, 0.5], [0.029, 0.4], [0.047, 0.3], [0.071, 0.22]]) d[Math.floor((at + ch * 0.004) * c.sampleRate)] += g * (ch ? -1 : 1); }
    return b;
  }

  /** one sound. v loudness, pan -1..1, rate pitch, wet how much echo, wait seconds, gap least time between two of them */
  play(name, { v = 1, pan = 0, rate = 1, vary = 0.05, wet = 0.5, wait = 0, gap = 0.035, pick = -1 } = {}) {
    const c = this.ctx, L = this.bufs[name]; if (!c || !L || this.muted || v < 0.01 || c.state !== 'running') return;
    const t = c.currentTime + wait; if (t - (this.last[name] ?? -9) < gap && pick < 0) return; this.last[name] = t;
    let i = pick >= 0 ? Math.min(pick, L.length - 1) : Math.floor(Math.random() * L.length); if (pick < 0 && L.length > 1 && i === this.last[name + '#']) i = (i + 1) % L.length; this.last[name + '#'] = i;
    const s = c.createBufferSource(), g = c.createGain(), e = c.createGain(); s.buffer = L[i]; s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * vary); g.gain.value = INDEX[name].g * v; e.gain.value = wet; s.connect(g);
    let o = g; if (pan) { o = c.createStereoPanner(); o.pan.value = clamp(pan, -0.9, 0.9); g.connect(o); }
    o.connect(this.fx); g.connect(e); e.connect(this.send); s.start(t); s.onended = () => { g.disconnect(); e.disconnect(); if (o !== g) o.disconnect(); };
  }
  /** the score ducks under something enormous */
  dip(to = 0.35, back = 0.5) { const c = this.ctx; if (!c) return; const g = this.duck.gain, t = c.currentTime; to = Math.max(to, 0.5); g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.012); g.setTargetAtTime(1, t + 0.16, back); }
  /** the half breath before something enormous: the score and the air of the room drop away for `s` seconds */
  hush(s) { const c = this.ctx; if (!c) return; const g = this.duck.gain, t = c.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.05, t, 0.05); g.setTargetAtTime(1, t + s + 0.25, 0.6); }
  /** the enormous thing itself, under whatever it is made of: a hit an octave down, a drop you feel, and stone settling after it.
      The orchestra waits until it has been heard */
  blow(k = 1, hold = 0) {
    const c = this.ctx; if (!c || this.muted || c.state !== 'running') return; const t = c.currentTime;
    this.play('slam', { v: 0.75 * k, rate: 0.62, vary: 0.02, wet: 1, gap: 0 }); this.play('crack', { v: 0.7 * k, rate: 0.6, vary: 0.02, wet: 1, gap: 0 }); this.play('thud', { v: 0.9 * k, rate: 0.7, vary: 0.02, wet: 0.8, gap: 0 }); this.play('rumble', { v: 0.5 * k, rate: 0.85, wet: 0.4, wait: 0.16, gap: 0 });
    const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(128, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.5); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * k, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + 0.95); o.connect(g); g.connect(this.fx); o.start(t); o.stop(t + 1); o.onended = () => g.disconnect();
    const d = this.duck.gain; d.cancelScheduledValues(t); d.setTargetAtTime(0.12, t, 0.01); d.setTargetAtTime(1, t + (hold || 0.3), hold ? 0.02 : 0.45); if (hold) this.held = t + hold;
  }
  /** slow motion: the score sinks under water with you */
  slow(on) { if (on === !!this.slowed || !this.ctx || this.paused) return; this.slowed = on; this.lp.frequency.setTargetAtTime(on ? 420 : 19000, this.ctx.currentTime, on ? 0.04 : 0.14); }

  // --- the thief ---
  step(run) { this.play(run ? 'run' : 'step', { vary: 0.09, wet: 0.4 }); }
  jump() { this.play('jump'); }
  wings() { this.play('wings'); }
  mantle() { this.play('mantle'); }
  slide() { this.play('slide'); }
  dash() { this.play('dash', { wet: 0.7 }); }
  form() { this.play('form'); }
  hook() { this.play('hook', { wet: 0.8 }); }
  fling() { this.play('fling', { wet: 0.6 }); }
  kick() { this.play('kick'); }
  land(hard) { this.play('land', { v: clamp(0.25 + hard * 0.06, 0.25, 1.5), rate: 1.1 - Math.min(0.25, hard * 0.012) }); }
  hit() { this.play('hit', { wet: 0.8 }); this.dip(0.5, 0.4); }
  flow(n) { this.play('flow', { pick: clamp(n - 1, 0, 4), vary: 0, wet: 0.9 }); }
  style() { this.play('style', { vary: 0, gap: 0.3 }); }
  // --- laws ---
  take(law) { this.play('take' + law, { vary: 0.02, wet: 0.7 }); this.dip(0.5, 0.6); }
  give(law) { this.play('give', { rate: [0.84, 1, 1.22][law], wet: 0.7 }); }
  spend(law) { this.play('spend', { rate: [0.84, 0.94, 1.12][law], vary: 0.01, wet: 0.6 }); this.dip(0.45, 0.7); }
  slip() { this.play('slip'); }
  deny() { this.play('deny', { vary: 0.02, wet: 0.3 }); }
  relic() { this.play('relic', { vary: 0, wet: 0.8 }); }
  /** out: the last chord of the escape, and then the theme */
  win() {
    this.play('win', { vary: 0, wet: 0.4 }); if (!this.ctx) return; this.once('win'); this.wonAt = this.ctx.currentTime;
  }
  // --- stone ---
  stoneStep(v, pan = 0) { this.play('stonestep', { v: v * 1.05, pan, vary: 0.07, wet: 0.8 }); }
  slam(v, pan = 0) { this.play('slam', { v: 1.1 * v, pan: pan * 0.5, wet: 1 }); this.dip(0.3, 0.6); }
  windup(v, pan = 0) { this.play('windup', { v, pan }); }
  scrape(v, pan = 0) { this.play('scrape', { v, pan, wet: 0.8 }); }
  grind(v = 0.25) { this.play('grind', { v: v * 2.4, wet: 0.8 }); }
  crack() { this.play('crack', { wet: 0.8 }); }
  shatter() { this.play('shatter', { wet: 0.8 }); }
  thud() { this.play('thud', { wet: 0.7 }); }
  rumble() { this.play('rumble', { wet: 0.3 }); }
  // --- the vault ---
  bell() { this.play('bell', { vary: 0, wet: 0.9 }); this.dip(0.4, 1.2); }
  lens() { this.play('lens'); }
  wind(dur, pan = 0) { this.play('wind', { pan, wet: 0.3 }); }
  splash(v = 0.6) { this.play('splash', { v: 0.35 + v * 0.8, vary: 0.12 }); }
  roar(v = 1) { this.play('roar', { v, wet: 0.7, vary: 0.04 }); this.dip(0.35, 1.2); }
  snap() { this.play('snap', { vary: 0.1, wet: 0.8 }); }
  plunge() { this.play('plunge', { vary: 0.02 }); }
  fall() { this.play('fall'); }
  caught() { this.heat = 0; this.play('caught', { vary: 0, wet: 0.4, gap: 0.5 }); this.dip(0.15, 1.4); }
  /** a lantern catches behind stone glass: a low gong, a crack, and the statue's own breath */
  wake() { this.play('bell', { v: 0.24, rate: 0.5, vary: 0, wet: 1, pick: 0 }); this.play('crack', { v: 0.6, rate: 0.8, wet: 1 }); this.play('growl', { v: 1.5, rate: 0.7, vary: 0, wet: 1, wait: 0.12, gap: 0 }); }
  // --- keepers ---
  guardStep(v, pan, run) { this.play('boot', { v: v * 7.5, pan, rate: run ? 1.08 : 0.94, vary: 0.07, wet: 0.7, gap: 0.02 }); }
  suspect() { this.play('suspect', { vary: 0.02, wet: 0.8 }); }
  stinger() { const late = (this.held || 0) - (this.ctx?.currentTime ?? 0); this.play('stinger', { vary: 0, gap: 0.6, wet: 0.3, wait: Math.max(0, late) }); if (late <= 0) this.dip(0.4, 0.5); }
  /** what a keeper says is written over its head; what you hear is the stone it is made of */
  growl(pitch = 1, pan = 0, v = 1) { this.play('growl', { v, pan, rate: pitch, wet: 1, gap: 1.6 }); }
  /** a heart that quickens with danger (0..1); every frame */
  heartbeat(dt, level) { this.hb = (this.hb ?? 0) - dt; if (level < 0.12) { this.hb = Math.min(this.hb, 0.2); return; } if (this.hb > 0) return; this.play('heart', { v: 0.25 + level * 0.75, wet: 0, vary: 0.01 }); this.hb = 1.08 - level * 0.6; }
  /** every frame while the alarm is up: the vault's gong, every other phrase of the chase music */
  alarmTick(dt, on) { if (!on) { this.hornT = PHRASE; return; } this.hornT = (this.hornT ?? PHRASE) - dt; if (this.hornT <= 0) { this.play('horn', { vary: 0, wet: 0.2 }); this.hornT = PHRASE * 2; } }

  // --- music ---
  /** the piece, decoded; null until it is. Minutes of decoded music are large, so only what the next few minutes can ask for is kept */
  song(n) {
    const b = this.songs[n]; if (b !== undefined) return b; const raw = this.raw[n]; if (!raw) return null; this.songs[n] = null;
    this.dc.decodeAudioData(raw.slice(0)).then((x) => { if (this.songs[n] === null) this.songs[n] = x; }, () => {}); return null;
  }
  /** a piece that is played through */
  once(n, at = 0) { const b = this.song(n), c = this.ctx; if (!b) return null; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g); g.connect(this.mix[n]); s.start(Math.max(at, c.currentTime)); s.onended = () => g.disconnect(); return { s, g, at: c.currentTime }; }
  stop(n, at) { const p = this.on[n]; if (!p) return; p.s.stop(at); p.s.onended = () => p.s.disconnect(); delete this.on[n]; }
  /** the next beat that can still be met */
  beat(t) { return this.at + Math.ceil((t + 0.03 - this.at) / BEAT) * BEAT; }
  /** start a piece at time st, already as far in as it would be had it been playing since `zero` */
  loop(n, st, zero) {
    const b = this.song(n); if (!b || this.on[n]) return; const c = this.ctx, s = c.createBufferSource(), len = LOOPS[n]; s.buffer = b; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + len; s.connect(this.mix[n]);
    s.start(st, PAD + (((st - zero) % len) + len) % len); this.on[n] = { s, idle: 0 };
  }
  fade(n, w, at, tc) { const was = this.want[n] ?? 0; if (Math.abs(w - was) < 0.02 && !(w === 0 && was)) return; this.want[n] = w; const g = this.mix[n].gain; g.setTargetAtTime(w, at, tc); }
  /** every frame. danger 0..1 (how nearly seen), alarm (seen), drive 0..1 (how well the thief is moving), intro (the opening shot is on), escape, title, results */
  music({ danger = 0, alarm = false, drive = 0, intro = false, escape = false, title = false, results = false, room = 0 } = {}) {
    const c = this.ctx; if (!c || c.state !== 'running') return; this.enter(room); const t = c.currentTime;
    const want = this.bedOn === room ? null : this.beds[room];
    if (want) { const old = this.bed, g = c.createGain(), s = c.createBufferSource(); g.gain.value = 0; g.gain.setTargetAtTime(1, t, 0.7); g.connect(this.bBus); s.buffer = want; s.loop = true; s.connect(g); s.start(); if (old) { old.g.gain.setTargetAtTime(0, t, 0.5); old.s.stop(t + 4); } this.bed = { g, s }; this.bedOn = room; }
    const dt = Math.min(0.2, t - (this.mT || t)), here = 'room' + room; this.mT = t;
    // have ready what may be asked for, and let go of rooms left behind
    for (const n of title ? ['open', 'room0', 'chase'] : [here, 'room' + Math.min(4, room + 1), 'move', 'fear', 'chase', ...(room > 2 ? ['escape', 'win'] : []), ...(escape || results ? ['theme'] : [])]) this.song(n);
    for (const n in this.songs) if (/^room/.test(n) && this.songs[n] && !this.on[n] && n !== here && n !== 'room' + (room + 1) && !title) delete this.songs[n];
    // the opening shot has a cue of its own, which ends on the first beat of the first room
    if (intro && !this.cue) this.cue = this.once('open');
    if (this.cue && !intro && !this.cue.cut) { this.cue.cut = true; this.landAt = this.cue.at + LAND; if (this.landAt - t > 0.7) { this.cue.g.gain.setTargetAtTime(0, t, 0.12); this.cue.s.stop(t + 1); this.landAt = t + 0.15; } }
    if (title) this.cue = null;
    // heat: 1 when seen. Shake them off and it cools, through the clock, back to sneaking
    const was = this.heat; if (alarm) this.heat = 1; else if (!this.paused) this.heat = Math.max(0, this.heat - dt * 0.12);
    this.near = (this.near || 0) + (danger - (this.near || 0)) * (1 - Math.exp(-dt * (danger > (this.near || 0) ? 5 : 1.1))); this.run = (this.run || 0) + (drive - (this.run || 0)) * (1 - Math.exp(-dt * (drive > (this.run || 0) ? 2.2 : 0.7)));
    const hot = this.heat > 0.8, quiet = title || intro || results || escape, held = this.held || 0;
    if (quiet) { this.at = 0; if (!escape) this.heat = 0; }
    else if (!this.at) { if (!this.song(here)) return; this.at = Math.max(t + 0.05, this.landAt || 0); this.landAt = 0; }
    const now = this.at ? this.beat(t) : t, on = {};
    if (escape) on.escape = 1; else if (results) { if (t - (this.wonAt ?? -99) > 10.5) on.theme = 1; }
    else if (!quiet) {
      if (hot && (was <= 0.8 || !this.chasing)) { // in on the next beat, or when the great blow has been heard, and never with the same eight bars twice running
        this.chasing = true; const st = held > t ? held : now; for (const n in this.on) this.stop(n, st); for (const n in this.want) if (SYNC.has(n)) { this.want[n] = 0; const g = this.mix[n].gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.04); }
        this.at = st - this.part * BAR * 8; this.part = (this.part + 1) % 4; this.from = st;
      }
      if (hot) on.chase = 1; else {
        this.chasing = false; const f = Math.max(this.heat > 0.05 ? 0.35 + this.heat * 0.7 : 0, clamp((this.near - 0.15) / 0.5, 0, 1)); on[here] = 1 - f * 0.25; on.move = this.run < 0.08 ? 0 : this.run; on.fear = f < 0.05 ? 0 : f;
      }
    }
    const st = hot && this.from > t ? this.from : this.at ? Math.max(this.at, now) : t + 0.02;
    for (const n in LOOPS) {
      const w = on[n] || 0, p = this.on[n]; if (w && !p) { if (SYNC.has(n)) this.loop(n, Math.max(st, t + 0.01), this.at); else { const go = Math.max(t + 0.02, n === 'escape' ? held : 0); this.loop(n, go, go); } }
      if (w && !this.on[n]) continue; // still being decoded
      this.fade(n, w, w && n === 'chase' ? Math.max(t, st - 0.01) : t, w ? (n === 'chase' || n === 'escape' ? 0.004 : n === here ? (this.want[here] ? 0.3 : 0.25) : n === 'theme' ? 0.6 : 0.15) : n === 'chase' ? (quiet ? 0.08 : 0.8) : escape || results ? 0.08 : 0.5);
      if (!w && this.on[n]) { const q = this.on[n]; q.idle ||= t; if (t - q.idle > 5) this.stop(n, t); } else if (this.on[n]) this.on[n].idle = 0;
    }
  }
}
