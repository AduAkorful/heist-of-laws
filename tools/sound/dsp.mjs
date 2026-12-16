/* The few studio tools the sound build needs: gain, filters, reverb, mixing. SR 44100, buffers are Float32Array, stereo = [L, R]. */
export const SR = 44100, TAU = Math.PI * 2;
let seed = 7; export const reseed = (s) => { seed = s; };
export const R = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const rr = (a, b) => a + (b - a) * R();
export const buf = (s) => new Float32Array(Math.ceil(s * SR));
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** piecewise envelope: [[t, v], ...], curve > 1 bends the falls like something real dying away */
export const env = (pts, curve = 1) => (t) => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; let k = (t - a) / (b - a); if (y < x) k = 1 - (1 - k) ** curve; return x + (y - x) * k; } return pts.at(-1)[1]; };
export const fill = (b, f) => { for (let i = 0; i < b.length; i++) b[i] = f(i / SR, i); return b; };
export const add = (d, s, at = 0, g = 1) => { const o = Math.round(at * SR); for (let i = Math.max(0, -o); i < s.length && i + o < d.length; i++) d[i + o] += s[i] * g; return d; };
export const mul = (b, f) => { for (let i = 0; i < b.length; i++) b[i] *= typeof f === 'number' ? f : f(i / SR); return b; };
export const white = (s) => fill(buf(s), () => R() * 2 - 1);
export const pink = (s) => { let a = 0, b = 0, c = 0; return fill(buf(s), () => { const w = R() * 2 - 1; a = 0.99765 * a + w * 0.099; b = 0.963 * b + w * 0.2965; c = 0.57 * c + w * 1.0527; return (a + b + c + w * 0.1848) * 0.22; }); };
export const brown = (s) => { let a = 0; return fill(buf(s), () => { a = (a + (R() * 2 - 1) * 0.06) * 0.996; return a * 1.6; }); };
/** state-variable filter; cutoff may move: f = number | (t) => hz */
export function svf(b, type, f, q = 0.7) {
  let s1 = 0, s2 = 0, g = 0, k = 1 / q, a1 = 0; const mv = typeof f === 'function';
  const set = (h) => { g = Math.tan(Math.PI * clamp(h, 10, SR * 0.46) / SR); a1 = 1 / (1 + g * (g + k)); }; if (!mv) set(f);
  const o = new Float32Array(b.length);
  for (let i = 0; i < b.length; i++) { if (mv && !(i & 15)) set(f(i / SR)); const v3 = b[i] - s2, v1 = a1 * (s1 + g * v3), v2 = s2 + g * v1; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; o[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : type === 'hp' ? b[i] - k * v1 - v2 : b[i] + k * v1 * 2; }
  return o;
}
export const lp = (b, f, q) => svf(b, 'lp', f, q), hp = (b, f, q) => svf(b, 'hp', f, q), bp = (b, f, q = 2) => svf(b, 'bp', f, q);
export const sat = (b, g = 1.5) => { const n = Math.tanh(g); for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * g) / n; return b; };
export const mix = (...l) => { const o = new Float32Array(Math.max(...l.map(([b, at = 0]) => b.length + Math.ceil(at * SR)))); for (const [b, at = 0, g = 1] of l) add(o, b, at, g); return o; };
export const norm = (b, p = 0.9) => { const L = Array.isArray(b) ? b : [b]; let m = 1e-9; for (const c of L) for (const v of c) m = Math.max(m, Math.abs(v)); for (const c of L) mul(c, p / m); return b; };
export const rev = (b) => b.slice().reverse();
