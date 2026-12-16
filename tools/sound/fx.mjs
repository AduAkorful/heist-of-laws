/* Every effect, layered from CC0 recordings in ./clips (see CREDITS.md). S() takes a piece of a recording, M() stacks pieces: [sound, start, gain].
   Big things are small things slowed down: a slammed door at half speed is a statue landing. */
import { readFileSync, existsSync } from 'node:fs'; import { spawnSync } from 'node:child_process';
import { SR, mix as M, lp, hp, rev, norm, mul, sat, bp } from './dsp.mjs';
const DIR = process.env.CLIPS || new URL('./clips/', import.meta.url).pathname, seen = new Map();
export const used = new Set();
function clip(n) {
  if (seen.has(n)) return seen.get(n); used.add(n); const f = ['.ogg', '.wav'].map((e) => DIR + n + e).find(existsSync); if (!f) throw new Error('no clip ' + n);
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1e9 }).stdout; let x = new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + (r.length & ~3)));
  norm(x, 1); let a = x.findIndex((v) => Math.abs(v) > 0.04), b = x.length - 1; while (b > a && Math.abs(x[b]) < 0.004) b--; x = x.slice(Math.max(0, a - 40), b); seen.set(n, x); return x; // straight to the sound itself
}
/** r speed (and pitch), from/to seconds of the original, a fade in, z fade out, low/high pass, back = reversed */
function S(n, { r = 1, from = 0, to = 99, a = 0, z = 0.02, low = 0, high = 0, back = false } = {}) {
  const x = clip(n), i0 = from * SR, len = Math.min(x.length - 3 - i0, (to - from) * SR), o = new Float32Array(Math.floor(len / r));
  for (let i = 0; i < o.length; i++) { const p = i0 + i * r, k = Math.floor(p), f = p - k, A = x[k - 1] || 0, B = x[k], C = x[k + 1], D = x[k + 2]; o[i] = B + 0.5 * f * (C - A + f * (2 * A - 5 * B + 4 * C - D + f * (3 * (B - C) + D - A))); }
  let y = back ? rev(o) : o; if (low) y = lp(y, low); if (high) y = hp(y, high); norm(y, 1);
  const N = y.length, fa = a * SR, fz = Math.max(0.004, z) * SR; for (let i = 0; i < N; i++) y[i] *= Math.min(1, fa ? i / fa : 1) * Math.min(1, (N - i) / fz) ** 1.5; return y;
}
const V = (n, f) => [...Array(n)].map((_, i) => f(i)), gust = (y, p = 1) => mul(y, (t) => Math.sin(Math.PI * Math.min(1, t * SR / y.length)) ** p);
const FEET = ['Fantozzi-StoneL1', 'Fantozzi-StoneR1', 'Fantozzi-StoneL2', 'Fantozzi-StoneR2', 'Fantozzi-StoneL3', 'Fantozzi-StoneR3'], SAND = ['Fantozzi-SandL1', 'Fantozzi-SandR1', 'Fantozzi-SandL2', 'Fantozzi-SandR2'];
const ROCK = ['bfh1_rock_falling_09', 'bfh1_rock_falling_02', 'bfh1_rock_falling_05', 'bfh1_rock_falling_08'], BREAK = ['bfh1_rock_breaking_03', 'bfh1_rock_breaking_01', 'bfh1_breaking_02'], BOOM = ['explosion', 'slam_02', 'bfh1_hit_02'];
/** name: [how loud it is in the game, dB; variants...] */
export const FX = {
  // --- the thief: light feet, cloth, air ---
  step: [-27, ...FEET.map((f) => M([S(f, { r: 1.06 }), 0, 1]))],
  run: [-23.5, ...FEET.map((f, i) => M([S(f, { r: 0.98 }), 0, 1], [S('sfx100v2_footstep_0' + (1 + i % 2), { r: 0.9, low: 1800 }), 0.01, 0.35]))],
  jump: [-23, ...V(3, (i) => M([S('swish-' + [1, 3, 8][i], { r: 0.62 }), 0, 0.8], [S('sfx100v2_air_03', { r: 1.1, a: 0.02, z: 0.1 }), 0, 0.28], [S(FEET[i], { r: 1.25 }), 0, 0.3]))],
  wings: [-22, ...V(3, (i) => M([S('book_0' + [1, 3, 4][i], { r: 0.8, low: 5200, z: 0.15 }), 0, 0.9], [S('swish-' + [4, 7, 9][i], { r: 0.5 }), 0, 0.8], [S('swish-' + [9, 4, 7][i], { r: 0.45 }), 0.17, 0.6], [S('sfx100v2_air_02', { r: 1.7, z: 0.3 }), 0.02, 0.22]))],
  mantle: [-23, ...V(2, (i) => M([S(SAND[i], { r: 0.9 }), 0, 0.7], [S('swish-6', { r: 0.55 }), 0.05, 0.6], [S(FEET[i + 2], { r: 0.9 }), 0.2, 0.7]))],
  slide: [-21, ...V(2, (i) => M([S(SAND[i], { r: 0.42, a: 0.01, z: 0.3 }), 0, 1], [S(SAND[i + 2], { r: 0.5, a: 0.08, z: 0.35 }), 0.16, 0.8], [S('stones_03', { r: 0.9, to: 0.6, a: 0.05, z: 0.3 }), 0.02, 0.25], [S(FEET[i], { r: 0.8 }), 0, 0.7], [S('swish-7', { r: 0.5 }), 0, 0.35]))],
  dash: [-16.5, ...V(3, (i) => M([S('spell_fire_0' + [2, 6, 5][i], { r: 1.5, a: 0.004, z: 0.3, high: 180 }), 0, 0.8], [S('swish-' + [9, 7, 4][i], { r: 0.4 }), 0, 1], [S('book_0' + [3, 1, 4][i], { r: 1.2, z: 0.2 }), 0.05, 0.3], [S('slam_02', { r: 0.9, low: 260, z: 0.2 }), 0, 0.5]))],
  form: [-22, ...V(2, (i) => M([S('sfx100v2_air_02', { r: 2.6 + i * 0.3, back: true, z: 0.02 }), 0, 0.5], [S('book_04', { r: 1.1 }), 0.02, 0.5], [S('swish-3', { r: 0.6 }), 0.03, 0.9]))],
  hook: [-19, ...V(2, (i) => M([S('swish-' + [5, 9][i], { r: 0.75 }), 0, 0.7], [S('chain_0' + (1 + i), { r: 1.1 }), 0.07, 0.6], [S('metal_spring_01', { r: 0.8, z: 0.25 }), 0.1, 0.45]))],
  fling: [-18, ...V(2, (i) => M([S('spell_fire_0' + [5, 2][i], { r: 0.95, high: 140, z: 0.45 }), 0, 0.8], [S('swish-9', { r: 0.32 }), 0.02, 1], [S('book_0' + [1, 3][i], { r: 0.75, z: 0.2 }), 0.1, 0.35]))],
  kick: [-16, ...V(2, (i) => M([S('bfh1_hit_0' + [6, 7][i], { r: 0.85 }), 0, 1], [S(ROCK[i + 1], { r: 0.9 }), 0, 0.6], [S('swish-7', { r: 0.6 }), 0.03, 0.4]))],
  land: [-21, ...V(3, (i) => M([S('sfx100v2_footstep_wood_0' + [1, 2, 4][i], { r: 0.75 }), 0, 1], [S(FEET[i], { r: 0.85 }), 0, 0.7], [S(FEET[i + 3], { r: 0.95 }), 0.035, 0.45]))],
  hit: [-12, ...V(2, (i) => M([S('bfh1_hit_0' + [2, 6][i], { r: 0.75 }), 0, 1], [S('sfx100v2_hit_01', { r: 0.8 }), 0, 0.8], [S(BREAK[i], { r: 0.9, to: 0.4, z: 0.2 }), 0, 0.5], [S('sfx100v2_metal_hit_01', { r: 0.7, z: 0.5 }), 0, 0.45]))],
  // --- stone: the statues ---
  stonestep: [-14, ...V(4, (i) => M([S(['wood_slam_04', 'sfx100v2_wood_hit_02', 'bfh1_hit_07', 'bfh1_wood_hit_03'][i], { r: 0.46, z: 0.3 }), 0, 1], [S(FEET[i], { r: 0.5, z: 0.15 }), 0, 0.55], [S(ROCK[i], { r: 0.6, z: 0.2 }), 0.02, 0.45], [S('stones_01', { r: 0.85 + i * 0.07, z: 0.3 }), 0.12, 0.16]))],
  windup: [-16, M([S('item_stone_01', { r: 0.62, a: 0.05, z: 0.2 }), 0, 1], [S('door_01', { r: 0.8, from: 0.4, to: 1.2, a: 0.1, z: 0.25, low: 1500 }), 0, 0.6], [S('swish-9', { r: 0.25, a: 0.1 }), 0.42, 0.7]), M([S('stones_02', { r: 0.6, a: 0.05, z: 0.2 }), 0, 0.6], [S('bfh1_falling_04', { r: 0.7, to: 0.7, a: 0.08, z: 0.25, low: 2200 }), 0, 0.9], [S('swish-7', { r: 0.25, a: 0.1 }), 0.4, 0.7])],
  slam: [-7.5, ...V(3, (i) => M([S(BOOM[i], { r: 0.5, z: 0.5 }), 0, 1], [S('bfh1_hit_02', { r: 0.42, z: 0.6 }), 0, 0.8], [S(BREAK[i], { r: 0.62, z: 0.3 }), 0, 0.75], [S('sfx100v2_thunder_01', { r: 1.15, from: 0.55, to: 2.2, z: 0.9 }), 0.01, 0.45], [S('bfh1_falling_0' + [4, 5, 1][i], { r: 0.8, z: 0.5 }), 0.09, 0.35]))],
  scrape: [-20, ...V(2, (i) => S(['item_stone_01', 'bfh1_falling_05'][i], { r: 0.95, a: 0.02, z: 0.25, to: 0.6 }))],
  grind: [-13, ...V(2, (i) => M([S(['door_01', 'door_02'][i], { r: 0.55, from: 0.3, to: 1.3, a: 0.2, z: 0.5, low: 1300 }), 0, 0.9], [S('sfx100v2_thunder_01', { r: 0.8, from: 2, to: 3.6, a: 0.2, z: 0.6 }), 0, 0.6], [S('bfh1_falling_04', { r: 0.6, a: 0.1, z: 0.6, low: 3000, to: 1.1 }), 0.05, 0.6]))],
  crack: [-17, ...V(3, (i) => M([S(BREAK[i], { r: 0.95 }), 0, 1], [S('wood_cracking_0' + [2, 4, 2][i], { r: 0.7 }), 0, 0.6], [S(ROCK[i], { r: 0.75 }), 0.06, 0.6], [S('stones_0' + [2, 3, 1][i], { r: 1, z: 0.4 }), 0.12, 0.22]))],
  shatter: [-11, ...V(2, (i) => M([S('explosion', { r: 0.7, z: 0.3 }), 0, 0.8], [S(BREAK[1 - i], { r: 0.75 }), 0, 1], [S('bfh1_glass_breaking_0' + [1, 3][i], { r: 0.62, z: 0.4 }), 0.005, 0.45], [S('bfh1_falling_0' + [4, 1][i], { r: 0.9, z: 0.5 }), 0.07, 0.55], [S('stones_03', { r: 0.85, z: 0.6 }), 0.25, 0.3]))],
  thud: [-17, ...V(2, (i) => M([S(['sfx100v2_wood_hit_02', 'slam_04'][i], { r: 0.55, z: 0.25 }), 0, 1], [S(['bfh1_hit_07', 'bfh1_hit_02'][i], { r: 0.6 }), 0, 0.7], [S(SAND[i], { r: 0.7 }), 0.02, 0.25]))],
  rumble: [-14, M([S('sfx100v2_thunder_01', { r: 0.78, a: 0.1, z: 1.6, to: 3.2 }), 0, 1], [S('bfh1_falling_04', { r: 0.5, a: 0.2, z: 1.2, low: 1800 }), 0.4, 0.35]), M([S('sfx100v2_thunder_01', { r: 0.62, from: 1.2, a: 0.2, z: 1.8, to: 3.6 }), 0, 1], [S('bfh1_falling_01', { r: 0.45, a: 0.3, z: 1, low: 1600 }), 0.6, 0.35])],
  // --- the vault ---
  bell: [-9.5, M([S('gong_01', { r: 0.27, z: 2.6 }), 0, 1], [S('gong_02', { r: 0.5, z: 1 }), 0, 0.7], [S('bell_01', { r: 0.17, z: 4 }), 0, 0.3], [S('sfx100v2_metal_hit_01', { r: 0.6 }), 0, 0.5])],
  lens: [-19, M([S('lock_01', { r: 0.8 }), 0, 0.7], [S('metal_open_01', { r: 0.8, to: 0.6, z: 0.3 }), 0.03, 0.6], [S('sfx100v2_misc_12', { r: 0.5, from: 0.2, to: 1.1, a: 0.1, z: 0.8 }), 0.06, 0.3], [S('lock_03', { r: 0.7 }), 0.2, 0.7])],
  wind: [-19, ...V(2, (i) => M([gust(S('sfx100v2_misc_37', { r: [1.3, 1.05][i], z: 0.6 })), 0, 1], [gust(S('sfx100v2_loop_ambient_01', { r: 0.8, from: i * 4, to: i * 4 + 3 }), 1.5), 0, 0.5]))],
  splash: [-21, ...V(4, (i) => M([S(['sfx100v2_footstep_wet_01', 'sfx100v2_footstep_wet_02', 'sfx100v2_footstep_wet_03', 'splash_10'][i], { r: 0.92 }), 0, 1], [S('splash_' + ['09', '14', '08', '14'][i], { r: 1.05, to: 0.4, z: 0.2 }), 0.02, 0.4]))],
  roar: [-10, M([S('creature_roar_03', { r: 0.48, a: 0.05, z: 0.5 }), 0, 1], [S('creature_roar_02', { r: 0.6, a: 0.1, z: 0.5 }), 0.1, 0.8], [S('monster_07', { r: 0.6, z: 0.5 }), 0.05, 0.4], [S('sfx100v2_thunder_01', { r: 1, from: 0.5, to: 2.4, a: 0.1, z: 1 }), 0, 0.3]), M([S('creature_roar_02', { r: 0.45, a: 0.05, z: 0.6 }), 0, 1], [S('creature_monster_03', { r: 0.5, z: 0.5 }), 0, 0.8], [S('creature_roar_03', { r: 0.7, z: 0.5 }), 0.25, 0.5], [S('sfx100v2_thunder_01', { r: 0.9, from: 0.5, to: 2.4, a: 0.1, z: 1 }), 0, 0.3])],
  snap: [-13, ...V(2, (i) => M([S('sfx100v2_metal_hit_01', { r: [0.8, 0.65][i], z: 0.5 }), 0, 1], [S('metal_falling_02', { r: 0.9, z: 0.4 }), 0.07, 0.4], [S('chain_03', { r: 0.8, z: 0.4 }), 0.05, 0.45], [S('bfh1_hit_02', { r: 0.6 }), 0, 0.6]))],
  plunge: [-19, M([S('sfx100v2_air_01', { r: 1.1, back: true, a: 0.5, z: 0.1 }), 0, 0.8], [S('sfx100v2_misc_37', { r: 1.7, a: 0.4, z: 0.3 }), 0, 0.9])],
  fall: [-18, M([S('spell_fire_05', { r: 0.7, a: 0.05, z: 0.8, high: 120 }), 0, 0.9], [S('book_03', { r: 0.6 }), 0.1, 0.3], [S('swish-9', { r: 0.22 }), 0, 0.9])],
  heart: [-20, M([S('sfx100v2_wood_hit_02', { r: 0.55, low: 420 }), 0, 1], [S('sfx100v2_wood_hit_02', { r: 0.66, low: 420 }), 0.2, 0.65])],
  gate: [-17, M([S('metal_open_01', { r: 0.55, z: 0.5 }), 0, 1], [S('chain_03', { r: 0.7, z: 0.4 }), 0.1, 0.5], [S('slam_03', { r: 0.6 }), 0, 0.6])],
  // --- keepers: heavier boots, a buckle, and a growl instead of words ---
  boot: [-21, ...V(5, (i) => M([S(FEET[i], { r: 0.74 }), 0, 1], [S('sfx100v2_footstep_wood_0' + (1 + i % 4), { r: 0.9 }), 0, 0.5], [S('chain_0' + (1 + i % 2), { r: 1.5, z: 0.1 }), 0.02, 0.12]))],
  growl: [-20, ...['creature_monster_03', 'troll_02', 'monster_06', 'grunt_03', 'troll_01', 'creature_monster_04'].map((n) => M([S(n, { r: 0.62, a: 0.03, z: 0.25 }), 0, 1], [S('item_stone_01', { r: 0.7, a: 0.05, z: 0.25 }), 0.05, 0.22]))],
  suspect: [-17, ...V(2, (i) => M([S('gong_02', { r: 0.7, back: true, z: 0.02 }), 0, 0.45], [S(['creature_monster_03', 'monster_06'][i], { r: 0.6, a: 0.05, z: 0.3 }), 0.3, 0.8], [S('sfx100v2_misc_12', { r: 0.42, to: 0.9, a: 0.3, z: 1 }), 0.3, 0.2]))],
  stinger: [-9, M([S('gong_02', { r: 0.62, z: 0.8 }), 0, 1], [S('bfh1_hit_02', { r: 0.5 }), 0, 0.9], [S('explosion', { r: 0.6 }), 0, 0.6], [S('creature_roar_03', { r: 0.75, z: 0.6 }), 0.06, 0.6], [S('metal_falling_02', { r: 0.6, z: 0.6 }), 0, 0.3])],
  horn: [-15, M([S('gong_01', { r: 0.36, z: 2 }), 0, 1], [S('gong_02', { r: 0.55, z: 1 }), 0, 0.7], [S('gong_01', { r: 0.36, z: 2 }), 1.1, 0.8], [S('gong_02', { r: 0.55, z: 1 }), 1.1, 0.55])],
  caught: [-8, M([S('explosion', { r: 0.4, z: 0.6 }), 0, 1], [S('gong_02', { r: 0.38, z: 1.6 }), 0, 0.9], [S('sfx100v2_thunder_01', { r: 0.8, from: 0.5, to: 3, z: 1.6 }), 0.02, 0.7], [S('creature_roar_02', { r: 0.5, z: 0.6 }), 0.12, 0.7], [S('door_close_04', { r: 0.5 }), 0, 0.7])],
  // --- laws: torn out of the world. Gravity falls, solidity breaks, sight rings ---
  take0: [-11.5, M([S('sfx100v2_thunder_01', { r: 1.4, from: 0.5, to: 1.4, back: true, a: 0.1 }), 0, 0.6], [S('explosion', { r: 0.42, z: 0.5 }), 0.5, 1], [S('sfx100v2_misc_37', { r: 2.2, z: 0.6 }), 0.3, 0.7], [S('spell_01', { r: 0.5, z: 0.5 }), 0.46, 0.7]), ],
  take1: [-11.5, M([S('bfh1_falling_04', { r: 1.6, back: true, a: 0.1, to: 0.8 }), 0, 0.6], [S('bfh1_rock_breaking_01', { r: 0.7, z: 0.4 }), 0.46, 1], [S('bfh1_hit_02', { r: 0.6 }), 0.46, 0.8], [S('bfh1_glass_falling_02', { r: 0.6, z: 0.6 }), 0.5, 0.35], [S('spell_01', { r: 0.8, z: 0.4 }), 0.42, 0.5])],
  take2: [-12.5, M([S('sfx100v2_misc_12', { r: 1, back: true, a: 0.2, from: 0.4, to: 1.1 }), 0, 0.6], [S('sfx100v2_glass_02', { r: 0.55, z: 0.5 }), 0.62, 0.7], [S('sfx100v2_misc_12', { r: 0.667, z: 1.6, from: 0.3 }), 0.6, 0.55], [S('slam_02', { r: 0.6 }), 0.62, 0.7], [S('spell_02', { r: 0.7, z: 0.4 }), 0.6, 0.6])],
  give: [-17, M([S('spell_02', { r: 0.9, back: true, from: 0.25 }), 0, 0.6], [S('slam_03', { r: 0.7 }), 0.2, 0.9], [S('lock_02', { r: 0.7 }), 0.2, 0.5], [S('sfx100v2_misc_12', { r: 0.5, to: 0.9, from: 0.3, z: 1 }), 0.2, 0.3])],
  spend: [-8.5, M([S('explosion', { r: 0.5, z: 0.5 }), 0, 1], [S('spell_fire_03', { r: 0.9, from: 0.2, a: 0.01, z: 0.8 }), 0, 0.8], [S('spell_01', { r: 0.6, z: 0.5 }), 0, 0.8], [S('gong_02', { r: 0.45, z: 1 }), 0, 0.5], [S('sfx100v2_thunder_01', { r: 1.1, from: 0.5, to: 2.2, z: 1 }), 0.03, 0.4])],
  slip: [-19, M([S('spell_02', { r: 0.75, z: 0.3 }), 0, 0.7], [S('swish-9', { r: 0.3 }), 0, 0.9])],
  deny: [-21, M([S('lock_03', { r: 0.7 }), 0, 0.8], [S('door_close_04', { r: 0.8 }), 0, 0.9])],
  relic: [-18, ...V(3, (i) => M([S('sfx100v2_misc_12', { r: [0.75, 0.89, 1][i], z: 1.2 }), 0, 0.8], [S('sfx100v2_misc_12', { r: [1.12, 1.335, 1.5][i], z: 1 }), 0.09, 0.5], [S('item_gem_01', { r: 1 }), 0, 0.3]))],
  style: [-23, M([S('sfx100v2_footstep_wood_01', { r: 0.6 }), 0, 0.8], [S('item_gem_01', { r: 0.9 }), 0, 0.6], [S('sfx100v2_misc_12', { r: 0.75, from: 0.3, to: 1.3, z: 0.9 }), 0, 0.35])],
  flow: [-29, ...[1, 1.19, 1.335, 1.587, 2].map((r) => M([S('item_gem_01', { r }), 0, 1], [S('swish-8', { r: 0.7 * r }), 0, 0.4]))],
  win: [-10, M([S('gong_01', { r: 0.4, z: 1.8 }), 0, 1], [S('explosion', { r: 0.4, z: 0.6 }), 0, 0.8], [S('sfx100v2_misc_12', { r: 0.5, z: 2.4 }), 0.1, 0.5], [S('sfx100v2_misc_12', { r: 0.75, z: 2 }), 0.25, 0.4], [S('sfx100v2_thunder_01', { r: 0.8, z: 2 }), 0, 0.5])],
};
/** some sounds swell before they land: how much of the swell to skip, so a key press is answered at once */
export const TRIM = { take0: 0.3, take1: 0.26, take2: 0.4, give: 0.3 };
/** small speakers stop at about 150 Hz: the weight of these is doubled an octave up so a laptop has it too */
const HEAVY = new Set(['stonestep', 'slam', 'thud', 'rumble', 'roar', 'grind', 'hit', 'kick', 'land', 'shatter', 'heart', 'caught', 'stinger', 'spend', 'take0', 'take1', 'win']);
export const finish = (n, b) => { b = hp(norm(b.slice(Math.round((TRIM[n] || 0) * SR)), 1), 38); return HEAVY.has(n) ? sat(M([b, 0, 1], [lp(hp(sat(bp(b, 75, 0.6).map((v) => v * 1.6), 5), 130), 560), 0, 0.28]), 1.9) : sat(b, 1.15); };
/** the air of each room: [recording, speed, loudness, lowpass] laid over each other and looped */
export const BEDS = {
  bed0: [['sfx100v2_loop_ambient_02', 0.5, 0.6, 700], ['sfx100v2_loop_ambient_01', 0.6, 0.35, 2500]],
  bed1: [['sfx100v2_loop_machine_01', 0.6, 0.6, 500], ['sfx100v2_loop_machine_02', 0.55, 0.5, 1600]],
  bed2: [['sfx100v2_loop_ambient_01', 0.42, 0.9, 1400], ['sfx100v2_loop_ambient_03', 0.4, 0.5, 400]],
  bed3: [['loop_water_02', 0.8, 0.7, 2200], ['loop_water_01', 0.7, 0.25, 3000]],
  bed4: [['sfx100v2_loop_ambient_03', 0.5, 0.8, 500], ['sfx100v2_loop_machine_04', 0.45, 0.4, 900]],
};
export { S, M };
