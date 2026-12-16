/* node tools/sound/make.mjs [fx] [beds]  ->  src/snd/fx.bin (all the short sounds in one file), fx.json (its index), bed0..4.mp3. The music is made by score.mjs. */
import { execFileSync } from 'node:child_process'; import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { SR, norm, hp, lp, buf, add } from './dsp.mjs'; import { FX, BEDS, S, finish, used } from './fx.mjs';
const OUT = new URL('../../src/snd/', import.meta.url).pathname, d = mkdtempSync(join(tmpdir(), 'snd-')), pick = process.argv.slice(2), want = (j) => !pick.length || pick.includes(j);
function wav(st) { const L = Array.isArray(st) ? st : [st], n = L[0].length, c = L.length, b = Buffer.alloc(44 + n * c * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40); let o = 44; for (let i = 0; i < n; i++) for (const x of L) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), o); o += 2; } return b; }
function mp3(st, file, rate) { const w = join(d, 'a.wav'); writeFileSync(w, wav(st)); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', w, '-c:a', 'libmp3lame', '-b:a', rate, file]); return readFileSync(file); }
/** the loudest eighth of a second, as a laptop would play it */
export const loud = (b) => { const y = hp(b, 150), W = Math.floor(SR * 0.12); let m = 1e-9; for (let i = 0; i < Math.max(1, y.length - W / 2); i += W >> 2) { let e = 0; for (let j = i; j < i + W && j < y.length; j++) e += y[j] ** 2; m = Math.max(m, e / W); } return 10 * Math.log10(m); };
if (want('fx')) {
  const index = {}, bytes = []; let o = 0;
  for (const [n, [db, ...vs]] of Object.entries(FX)) {
    const L = vs.map((v) => { const b = norm(finish(n, v), 0.92), e = Math.min(900, b.length >> 2); for (let i = 0; i < e; i++) b[b.length - 1 - i] *= i / e; return b; }), l = L.map(loud), top = Math.min(...l); // one gain for all variants: the louder ones come down to the quietest
    L.forEach((b, i) => { const k = 10 ** ((top - l[i]) / 20); for (let j = 0; j < b.length; j++) b[j] *= k; });
    const g = +(10 ** ((db - top) / 20)).toFixed(3); index[n] = { g, v: L.map((b) => { const m = mp3(b, join(d, 'a.mp3'), '96k'), at = [o, m.length]; bytes.push(m); o += m.length; return at; }) };
    console.log(n.padEnd(10), 'gain', g, ' variants', L.map((b, i) => `${(b.length / SR).toFixed(2)}s ${l[i].toFixed(0)}dB`).join('  '));
  }
  writeFileSync(OUT + 'fx.bin', Buffer.concat(bytes)); writeFileSync(OUT + 'fx.json', JSON.stringify(index)); console.log('fx.bin', o);
}
if (want('beds')) for (const [n, layers] of Object.entries(BEDS)) {
  const X = 2 * SR, N = 18 * SR, out = [buf(18), buf(18)];
  layers.forEach(([c, r, g, low], k) => [0, 1].forEach((ch) => { // laid end over end with long crossfades, the second ear half a piece later
    const p = lp(S(c, { r, z: 0.01 }), low), x = Math.min(X, p.length >> 1), step = p.length - x, times = Math.max(1, Math.round(N / step)), st = N / times;
    for (let t = 0; t < times; t++) { const at = Math.round(t * st + ch * st * (0.5 + k * 0.13)); for (let i = 0; i < p.length; i++) out[ch][(at + i) % N] += p[i] * g * Math.sqrt(Math.min(1, i / x) * Math.min(1, (p.length - i) / x)); }
  }));
  const l = Math.max(loud(out[0]), loud(out[1])), k = 10 ** ((-17 - l) / 20); for (const c of out) for (let i = 0; i < N; i++) c[i] = Math.tanh(c[i] * k); mp3(out, OUT + n + '.mp3', '64k');
}
rmSync(d, { recursive: true });
console.log(used.size, 'recordings used'); if (process.env.LIST) writeFileSync(process.env.LIST, [...used].sort().join('\n'));
