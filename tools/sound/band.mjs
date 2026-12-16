/* The band: every instrument of the score, made from nothing. Notes are MIDI numbers, times seconds. */
import { SR, TAU, R, rr, hz, clamp, buf, svf, lp, hp, bp, sat, reseed } from './dsp.mjs';

/** a desk with a left, a right and a hall. Everything placed past the end of the piece comes round to its start, so a piece repeats without a seam */
export class Desk {
  constructor(len, ring = true) { this.n = Math.round(len * SR); this.ring = ring; this.say = {}; this.tag = 'hits'; this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.s = new Float32Array(this.n); this.s2 = new Float32Array(this.n); }
  /** b: mono, or [left, right] */
  put(b, at, g = 1, pan = 0, send = 0.25) {
    const st = Array.isArray(b), l = st ? b[0] : b, r = st ? b[1] : b, a = (pan + 1) * Math.PI / 4, gl = g * Math.cos(a) * 1.414, gr = g * Math.sin(a) * 1.414, o = Math.round(at * SR), n = this.n; let z = 0, e = 0;
    for (let i = 0; i < l.length; i++) { let j = i + o; if (j < 0 || j >= n) { if (!this.ring) continue; j = ((j % n) + n) % n; } const x = l[i] * gl, y = r[i] * gr; this.L[j] += x; this.R[j] += y; this.s[j] += x * send; this.s2[j] += y * send; z += (x - z) * 0.035; e += (x - z) ** 2; }
    this.say[this.tag] = (this.say[this.tag] || 0) + e;
  }
  /** g(t): ride the whole desk */
  ride(g) { for (let i = 0; i < this.n; i++) { const k = g(i / SR); this.L[i] *= k; this.R[i] *= k; this.s[i] *= k; this.s2[i] *= k; } return this; }
  out({ secs = 2.6, dark = 4200, wet = 1, low = 45 } = {}) {
    const [a, b] = hall(this.s, this.s2, secs, dark, this.ring), o = [this.L, this.R];
    for (const [c, w] of [[0, a], [1, b]]) for (let i = 0; i < this.n; i++) o[c][i] += w[i] * wet;
    return o.map((x) => hp(x, low));
  }
}
/** a stone hall: eight delay lines feeding each other. A looped piece goes round twice, so its tail is already ringing when it starts */
export function hall(l, r, secs, dark, ring) {
  const D = [1423, 1777, 1987, 2243, 2477, 2833, 3163, 3511], line = D.map((d) => new Float32Array(d)), p = new Int32Array(8), z = new Float64Array(8), hpz = [0, 0], g = D.map((d) => 10 ** (-3 * d / SR / secs)), k = 1 - Math.exp(-TAU * dark / SR), n = l.length, a = new Float32Array(n), b = new Float32Array(n), pre = Math.round(0.018 * SR), v = new Float64Array(8);
  for (let pass = ring ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) {
    const j = i - pre, x = j >= 0 ? l[j] : ring ? l[j + n] : 0, y = j >= 0 ? r[j] : ring ? r[j + n] : 0; hpz[0] += (x - hpz[0]) * 0.02; hpz[1] += (y - hpz[1]) * 0.02; const X = x - hpz[0], Y = y - hpz[1]; let s = 0;
    for (let q = 0; q < 8; q++) { z[q] += (line[q][p[q]] - z[q]) * k; v[q] = z[q] * g[q]; s += v[q]; } s *= 0.25;
    for (let q = 0; q < 8; q++) { line[q][p[q]] = v[q] - s + (q & 1 ? Y : X) * 0.5; if (++p[q] === D[q]) p[q] = 0; }
    if (pass) { a[i] = v[0] - v[2] + v[4] - v[6]; b[i] = v[1] - v[3] + v[5] - v[7]; }
  }
  return [a, b];
}
const blep = (t, d) => { if (t < d) { t /= d; return t + t - t * t - 1; } if (t > 1 - d) { t = (t - 1) / d; return t * t + t + t + 1; } return 0; };
const peak = (b, f, q, g) => { const p = bp(b, f, q); for (let i = 0; i < b.length; i++) b[i] += p[i] * g; return b; };
const memo = new Map(), keep = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
/** take one of three recordings of a note, so a repeated one never sounds copied */
const take = (k, f) => keep(k + '|' + Math.floor(R() * 3), () => level(k.slice(0, 2), f()));
/** what brings each instrument to the same loudness, in dB, as a laptop would play it: the score then only says who leads */
const EVEN = { hc: 10, hp: 7, pz: 11, ce: 3, be: 1, or: 8, sp: 1, tm: 2, fr: 1, rm: 8, ti: 10, sh: 10, cy: 4, strings: -5, solo: -5, horn: -6, choir: 3, flute: 1 };
const level = (k, b) => { const g = 10 ** ((EVEN[k] || 0) / 20); if (g !== 1) for (const c of Array.isArray(b) ? b : [b]) for (let i = 0; i < c.length; i++) c[i] *= g; return b; };

/** a plucked string (Karplus-Strong): noise in a loop of string, duller each time round */
function string(f, dur, bright, damp, pos = 0.17) {
  const n = Math.ceil(dur * SR), o = new Float32Array(n), per = SR / f, N = Math.floor(per - 0.5), fr = per - 0.5 - N, d = new Float32Array(N + 2); let e = 0, m = 0; const k = 1 - Math.exp(-TAU * bright / SR);
  for (let i = 0; i < N + 2; i++) { e += ((R() * 2 - 1) - e) * k; d[i] = e; m += e / (N + 2); } for (let i = 0; i < N + 2; i++) d[i] -= m;
  const c = Math.max(1, Math.floor(N * pos)), x = d.slice(); for (let i = 0; i < N + 2; i++) d[i] = x[i] - x[(i + c) % (N + 2)]; let pk = 1e-6; for (const q of d) pk = Math.max(pk, Math.abs(q));
  const L = N + 2, rho = 10 ** (-3 / (f * damp)); let w = 0, last = 0; const at = (i) => d[((i % L) + L) % L];
  for (let i = 0; i < n; i++) { const a = at(w - N), b = at(w - N - 1), y = a * (1 - fr) + b * fr, v = i < N ? d[i] : rho * (0.5 * y + 0.5 * last); last = y; o[i] = (i < N ? d[i] : v) / pk; if (i >= N) d[w % L] = v; w++; }
  for (let i = 0; i < Math.min(n, 400); i++) o[n - 1 - i] *= i / 400; return o;
}
export const harpsi = (m, dur = 1.6) => take(`hc${m}/${dur}`, () => { const f = hz(m), a = string(f * 1.0006, dur, 9000, 1.9, 0.11), b = string(f * 2 * 0.9995, dur, 11000, 1.1, 0.13), c = string(f * 0.9993, dur, 7000, 1.7, 0.2); for (let i = 0; i < a.length; i++) a[i] = a[i] * 0.5 + b[i] * 0.3 + c[i] * 0.4; return peak(hp(a, 120), 2400, 1.2, 0.35); });
export const harp = (m, dur = 2.4) => take(`hp${m}/${dur}`, () => { const a = string(hz(m), dur, 2600, 2.6, 0.4), b = string(hz(m) * 1.0012, dur, 1800, 2.2, 0.46); for (let i = 0; i < a.length; i++) a[i] = (a[i] + b[i]) * 0.55 * Math.min(1, i / 60); return a; });
export const pizz = (m, dur = 0.5) => take(`pz${m}/${dur}`, () => { const f = hz(m), o = buf(dur); for (let v = 0; v < 4; v++) { const a = string(f * 2 ** (rr(-9, 9) / 1200), dur, 2200, 0.42, 0.3), d = Math.round(rr(0, 0.007) * SR); for (let i = d; i < o.length; i++) o[i] += a[i - d] * 0.35; } return peak(peak(o, 280, 1.5, 0.5), 900, 1.2, 0.35); });

/** struck metal and glass: a handful of partials, each dying at its own speed */
const modal = (f, dur, parts, click = 0.1) => { const o = buf(dur); for (const [r, a, t] of parts) { if (f * r > SR * 0.42) continue; const w = TAU * f * r / SR, ph = rr(0, TAU), k = Math.exp(-6.9 / (t * SR)); let e = a; for (let i = 0; i < o.length; i++) { o[i] += Math.sin(w * i + ph) * e; e *= k; } } if (click) { const c = hp(buf(0.02).map(() => R() * 2 - 1), 2500); for (let i = 0; i < c.length; i++) o[i] += c[i] * click * (1 - i / c.length) ** 3; } for (let i = 0; i < 40; i++) o[i] *= i / 40; for (let i = 0; i < Math.min(1000, o.length); i++) o[o.length - 1 - i] *= i / 1000; return o; };
export const celesta = (m, dur = 1.8) => take(`ce${m}`, () => modal(hz(m), dur, [[1, 0.62, 1.7], [2.003, 0.1, 0.9], [4.01, 0.2, 0.5], [6.9, 0.05, 0.16], [1.003, 0.2, 1.4]], 0.06));
export const glass = (m, dur = 2.6) => take(`gl${m}`, () => modal(hz(m), dur, [[1, 0.5, 2.6], [1.004, 0.3, 2.2], [2.76, 0.22, 1.1], [5.4, 0.1, 0.5], [8.93, 0.04, 0.2]], 0.05));
export const bell = (m, dur = 5.5) => take(`be${m}`, () => modal(hz(m), dur, [[0.5, 0.35, 5.5], [1, 0.45, 4], [1.183, 0.3, 3], [1.506, 0.22, 2.4], [2, 0.4, 2.6], [2.51, 0.16, 1.4], [2.66, 0.14, 1.2], [3.01, 0.2, 1], [4.17, 0.12, 0.6], [5.43, 0.08, 0.4], [6.8, 0.05, 0.25]], 0.16));
export const anvil = (m = 81, dur = 0.9) => take(`an${m}`, () => modal(hz(m), dur, [[1, 0.3, 0.7], [1.52, 0.25, 0.5], [2.31, 0.3, 0.45], [3.17, 0.2, 0.3], [4.6, 0.16, 0.2], [6.1, 0.1, 0.12]], 0.4));

/** a pipe organ: ranks an octave and a fifth apart, breathing a little */
export const organ = (m, dur, bright = 1) => take(`or${m}/${dur.toFixed(2)}/${bright}`, () => [0, 1].map(() => {
  const n = Math.ceil((dur + 0.35) * SR), o = new Float32Array(n), f = hz(m); for (const [r, a, h] of [[1, 0.5, 5], [2, 0.3, 4], [3, 0.1 * bright, 2], [4, 0.2 * bright, 3], [6, 0.06 * bright, 1], [8, 0.09 * bright, 2]]) { const ph = rr(0, TAU), w = TAU * f * r * 2 ** (rr(-3, 3) / 1200) / SR; for (let q = 1; q <= h; q++) { if (f * r * q > 9000) break; const A = a / q ** 1.6, W = w * q, P = ph * q; for (let i = 0; i < n; i++) o[i] += Math.sin(W * i + P) * A; } }
  const c = bp(buf(0.12).map(() => R() * 2 - 1), f * 3, 2), tr = rr(4.6, 5.2); for (let i = 0; i < c.length; i++) o[i] += c[i] * 0.25 * (1 - i / c.length) ** 2; for (let i = 0; i < n; i++) { const t = i / SR; o[i] *= 0.42 * Math.min(1, t / 0.05) * clamp((dur + 0.3 - t) / 0.3, 0, 1) * (1 + 0.03 * Math.sin(TAU * tr * t)); } return o;
}));

/** many players on one moving line. notes: [midi or null, start, length, loudness]. The pitch slides between joined notes the way hands and breath do.
    kind: strings, horn, choir, reed, flute */
const KIND = {
  strings: { v: 7, det: 9, vib: 13, rate: 5.4, glide: 0.035, att: 0.09, rel: 0.22 }, solo: { v: 2, det: 4, vib: 20, rate: 5.7, glide: 0.05, att: 0.08, rel: 0.2 }, horn: { v: 4, det: 6, vib: 4, rate: 4.8, glide: 0.028, att: 0.05, rel: 0.16 },
  choir: { v: 8, det: 14, vib: 18, rate: 5.1, glide: 0.06, att: 0.16, rel: 0.4 }, reed: { v: 1, det: 2, vib: 22, rate: 5.3, glide: 0.07, att: 0.07, rel: 0.16 }, flute: { v: 1, det: 2, vib: 14, rate: 5, glide: 0.05, att: 0.09, rel: 0.2 },
};
export function line(kind, notes, { oct = 0, bright = 1 } = {}) {
  const K = KIND[kind], L = notes.filter((n) => n[0] != null), end = Math.max(...L.map((n) => n[1] + n[2])) + K.rel + 0.3, n = Math.ceil(end * SR), P = new Float32Array(n >> 5 | 0).fill(0), A = new Float32Array(n), V = new Float32Array(P.length);
  // pitch, held between notes, and loudness with a dip where the bow turns
  let q = 0, pit = L[0][0]; for (let j = 0; j < P.length; j++) { const t = j * 32 / SR; while (q + 1 < L.length && t >= L[q + 1][1] - 0.012) q++; pit += (L[q][0] - pit) * (1 - Math.exp(-32 / SR / (K.glide / 2.5))); P[j] = pit + oct; V[j] = clamp((t - L[q][1] - 0.16) / 0.45, 0, 1); }
  let a = 0; q = 0; for (let i = 0; i < n; i++) { const t = i / SR; while (q + 1 < L.length && t >= L[q + 1][1]) q++; const [, s, d, l = 1] = L[q], u = t - s, on = u >= 0 && u < d, to = on ? l * (0.82 + 0.18 * Math.sin(Math.PI * clamp(u / d, 0, 1))) * (u < 0.025 && q && s - L[q - 1][1] - L[q - 1][2] < 0.02 ? 0.45 : 1) : 0; a += (to - a) * (1 - Math.exp(-1 / SR / ((on ? K.att : K.rel) / 2.5))); A[i] = a; }
  return level(kind, [0, 1].map(() => {
    let o = new Float32Array(n);
    for (let v = 0; v < K.v; v++) {
      const det = K.v > 1 ? (v / (K.v - 1) * 2 - 1) * K.det + rr(-2, 2) : rr(-2, 2), r = K.rate * rr(0.9, 1.1), ph0 = rr(0, TAU), late = Math.round(rr(0, K.v > 2 ? 0.018 : 0) * SR); let ph = R(), drift = 0;
      for (let i = late; i < n; i++) { const j = Math.min(P.length - 1, i - late >> 5); if (!(i & 31)) drift = drift * 0.995 + rr(-0.25, 0.25); const d = hz(P[j] + (det + drift + K.vib * V[j] * Math.sin(TAU * r * i / SR + ph0)) / 100) / SR; ph += d; if (ph >= 1) ph--; if (A[i] < 1e-4) continue;
        if (kind === 'flute') { const s = Math.sin(TAU * ph); o[i] += s + 0.28 * Math.sin(2 * TAU * ph) + 0.09 * Math.sin(3 * TAU * ph); }
        else if (kind === 'reed') { const w = 0.3, p2 = (ph + w) % 1; o[i] += (2 * ph - 1 - blep(ph, d)) - (2 * p2 - 1 - blep(p2, d)); } else o[i] += 2 * ph - 1 - blep(ph, d); }
    }
    const g = 1 / Math.sqrt(K.v), amp = (t) => A[Math.min(n - 1, t * SR | 0)], air = buf(n / SR).map(() => R() * 2 - 1);
    if (kind === 'strings' || kind === 'solo') { o = lp(hp(o, 140), (t) => (1400 + 4200 * amp(t)) * bright, 0.6); peak(peak(peak(o, 290, 2, 0.5), 1150, 2, 0.35), 2900, 2.4, 0.4); const h = hp(air, 3500); for (let i = 0; i < n; i++) o[i] += h[i] * 0.02; }
    else if (kind === 'horn') { o = lp(lp(o, (t) => (350 + 2300 * amp(t) ** 1.4) * bright, 0.8), (t) => (900 + 4200 * amp(t) ** 1.4) * bright, 0.6); peak(peak(o, 420, 1.6, 0.7), 1200, 1.4, 0.4); }
    else if (kind === 'choir') { const s = lp(o, 5200, 0.6), h = hp(air, 1800); o = new Float32Array(n); for (const [f, w, k] of [[650, 5, 1], [1080, 7, 0.62], [2650, 9, 0.22], [3400, 9, 0.1], [320, 2.5, 0.5]]) { const b = bp(s, f, w); for (let i = 0; i < n; i++) o[i] += b[i] * k * 1.7; } for (let i = 0; i < n; i++) o[i] += h[i] * 0.03; }
    else if (kind === 'reed') { const s = o; o = lp(s, 1800 * bright, 0.7); for (const [f, w, k] of [[480, 3, 0.8], [1050, 4, 0.9], [2300, 5, 0.35]]) { const b = bp(s, f, w); for (let i = 0; i < n; i++) o[i] += b[i] * k; } for (let i = 0; i < n; i++) o[i] *= 0.45; }
    else { const h = bp(air, 2600, 0.8); for (let i = 0; i < n; i++) o[i] = o[i] * 0.55 + h[i] * 0.09; }
    for (let i = 0; i < n; i++) o[i] *= A[i] * g; return o;
  }));
}
/** a section holding one note, for chords */
export const hold = (kind, m, dur, loud = 1, bright = 1) => take(`${kind}${m}/${dur.toFixed(2)}/${loud}/${bright}`, () => line(kind, [[m, 0, dur, loud]], { bright }));
/** a section's short bowed note: it bites, and is gone */
export const spic = (m, dur = 0.2, hard = 1) => take(`sp${m}/${dur}/${hard}`, () => [0, 1].map(() => {
  const n = Math.ceil((dur + 0.16) * SR), o = new Float32Array(n), f = hz(m); for (let v = 0; v < 6; v++) { const d0 = f * 2 ** (rr(-11, 11) / 1200) / SR, s = Math.round(rr(0, 0.009) * SR); let p = R(); for (let i = s; i < n; i++) { const d = d0 * (1 + 0.012 * Math.exp(-(i - s) / SR / 0.02)); p += d; if (p >= 1) p--; o[i] += (2 * p - 1 - blep(p, d)) * 0.4; } }
  const y = peak(peak(lp(hp(o, 110), (t) => 900 + 5200 * hard * Math.exp(-t / 0.09), 0.7), 300, 2, 0.5), 1300, 1.6, 0.45), h = bp(buf(0.05).map(() => R() * 2 - 1), 2600, 0.8); for (let i = 0; i < h.length; i++) y[i] += h[i] * 0.5 * hard * (1 - i / h.length) ** 2;
  for (let i = 0; i < n; i++) { const t = i / SR; y[i] *= Math.min(1, t / 0.006) * (t < dur ? Math.exp(-t / (dur * 1.1)) : Math.exp(-dur / (dur * 1.1)) * Math.exp(-(t - dur) / 0.035)); } return y;
}));
/** low brass, or a wall of it: it opens as it gets loud and tears a little */
export const brass = (m, dur, hard = 1) => take(`br${m}/${dur.toFixed(2)}/${hard}`, () => [0, 1].map(() => {
  const n = Math.ceil((dur + 0.25) * SR); let o = new Float32Array(n); const f = hz(m), e = (t) => Math.min(1, t / 0.028) * (t < dur ? 0.62 + 0.38 * Math.exp(-t / 0.22) : 0.62 * Math.exp(-(t - dur) / 0.06));
  for (let v = 0; v < 5; v++) { const d0 = f * 2 ** (rr(-8, 8) / 1200) / SR; let p = R(); for (let i = 0; i < n; i++) { const d = d0 * (1 - 0.02 * Math.exp(-i / SR / 0.025)); p += d; if (p >= 1) p--; o[i] += (2 * p - 1 - blep(p, d)) * 0.45; } }
  o = lp(o, (t) => 260 + 3600 * hard * e(t) ** 1.6, 1); peak(peak(o, 480, 1.4, 0.6), 1500, 1.4, 0.35 * hard); for (let i = 0; i < n; i++) o[i] *= e(i / SR); return sat(o, 1 + hard);
}));
/** the bass: a low string with enough of its upper notes that a laptop can still say what it is playing */
export const bass = (m, dur = 0.35, hard = 1) => take(`ba${m}/${dur.toFixed(2)}/${hard}`, () => {
  const n = Math.ceil((dur + 0.08) * SR), f = hz(m); let o = new Float32Array(n), p = 0, p2 = 0.3; const d = f / SR; for (let i = 0; i < n; i++) { p += d; if (p >= 1) p--; p2 += d * 1.004; if (p2 >= 1) p2--; o[i] = (2 * p - 1 - blep(p, d)) * 0.5 + (2 * p2 - 1 - blep(p2, d)) * 0.4 + Math.sin(TAU * p) * 0.5; }
  o = lp(o, (t) => 260 + 1900 * hard * Math.exp(-t / 0.11), 1.3); for (let i = 0; i < n; i++) { const t = i / SR; o[i] *= Math.min(1, t / 0.004) * (t < dur ? Math.exp(-t / (dur * 1.6)) : Math.exp(-0.625) * Math.max(0, 1 - (t - dur) / 0.07)); } return peak(sat(o, 2.2), 620, 1, 0.4);
});

// --- drums ---
const hit = (f, drop, dec, parts, slap, tone, dur) => { const o = buf(dur); for (const [r, a, t] of parts) { let p = rr(0, 1); const d0 = f * r / SR; for (let i = 0; i < o.length; i++) { const s = i / SR; p += d0 * (1 + drop * Math.exp(-s / 0.03)); o[i] += Math.sin(TAU * p) * a * Math.exp(-s / (dec * t)); } } const w = bp(buf(0.09).map(() => R() * 2 - 1), tone, 0.8); for (let i = 0; i < w.length; i++) o[i] += w[i] * slap * Math.exp(-i / SR / 0.016); for (let i = 0; i < 30; i++) o[i] *= i / 30; return sat(o, 1.8); };
export const taiko = (k = 1) => take('tk' + k, () => hit(66 * k * rr(0.98, 1.02), 0.9, 0.34, [[1, 0.9, 1], [1.59, 0.5, 0.6], [2.14, 0.35, 0.45], [2.65, 0.25, 0.35], [3.6, 0.2, 0.22]], 1.1, 950, 1.3));
export const tom = (k = 1) => take('tm' + k, () => hit(128 * k * rr(0.98, 1.02), 0.5, 0.17, [[1, 0.8, 1], [1.59, 0.5, 0.6], [2.3, 0.3, 0.4], [3.2, 0.2, 0.25]], 0.9, 1700, 0.6));
export const frame = (k = 1) => take('fr' + k, () => hit(210 * k * rr(0.97, 1.03), 0.25, 0.09, [[1, 0.7, 1], [1.7, 0.4, 0.6], [2.6, 0.25, 0.5]], 1, 2800, 0.35));
export const rim = () => take('rm', () => modal(620 * rr(0.98, 1.02), 0.14, [[1, 0.6, 0.06], [1.83, 0.5, 0.05], [2.9, 0.4, 0.035], [4.4, 0.2, 0.02]], 0.8));
export const tick = (k = 1) => take('ti' + k, () => modal(1180 * k, 0.12, [[1, 0.55, 0.05], [2.41, 0.4, 0.035], [3.9, 0.25, 0.02]], 0.7));
export const shaker = () => take('sh', () => { const o = bp(buf(0.1).map(() => R() * 2 - 1), 6200, 0.9); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] *= Math.min(1, t / 0.012) * Math.exp(-t / 0.028); } return o; });
export const snare = () => take('sn', () => { const o = hit(190, 0.4, 0.08, [[1, 0.7, 1], [1.6, 0.45, 0.8]], 0.5, 2400, 0.4), w = hp(buf(0.4).map(() => R() * 2 - 1), 1600); for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.7 + w[i] * 0.5 * Math.exp(-i / SR / 0.075); return o; });
/** a cymbal: swell seconds coming up, then it falls */
export const cymbal = (swell = 0, fall = 1.8) => take(`cy${swell}/${fall}`, () => [0, 1].map(() => { const o = hp(buf(swell + fall).map(() => R() * 2 - 1), 3800), m = modal(2970 * rr(0.98, 1.02), swell + fall, [[1, 0.2, 9], [1.34, 0.2, 9], [1.79, 0.2, 9], [2.23, 0.15, 9], [2.71, 0.1, 9]], 0); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = (o[i] * 0.5 + m[i] * 0.3) * (t < swell ? (t / swell) ** 2.6 : Math.exp(-(t - swell) / (fall * 0.22))); } return o; }));
export { reseed, hz, R, rr };
