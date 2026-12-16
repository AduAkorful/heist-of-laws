import * as THREE from 'three';
import { EDGES, CATH, FORT, FIRE_X, roomMid, roomHalf } from './layout.js';

/* One light model for the whole vault. Real point lights are paid for by every pixel of every material, so there is
   only one of them: a single shadow-casting lamp that becomes whatever the room you are in needs (the moon through
   broken windows, the great eye's searchlight, the eclipse, a shaft from a hole in the roof, the Core). Everything else
   is a few lines of shader that know which room a point is in.
   Importing this module patches MeshStandardMaterial and MeshLambertMaterial. */

export const CANDLES = [[-3.2, 3, -42.2, 0], [2.7, 3.5, -50.4, 0.5], [-9.9, 3.1, -62.8, 0], [8, 3.1, -65.4, 0], [-5, 4.3, -73.7, 4.5], [5, 4.3, -73.7, 4.5]];

export const candles = { out: 0 }; // the first keeper's: 1 when the bell has blown them out
export const atmo = {
  uAT: { value: 0 },
  uAlarm: { value: 0 },
  uWaveO: { value: new THREE.Vector3() },
  uWaveR: { value: -10 },
  uWaveC: { value: new THREE.Color(0, 0, 0) },
  uYou: { value: new THREE.Vector3() },       // a little light stays with the Moth, so you never lose yourself
  uYouC: { value: new THREE.Color(0.5, 0.56, 0.66) },
  uFlash: { value: new THREE.Vector4() },     // flare power: position + strength
  uDark: { value: 0 },                        // 1: the blackout power has every light in the place out
  uSunRoom: { value: 0 },                     // the one room the shadow lamp is lighting
  uSpotO: { value: new THREE.Vector4(0, 0, 0, 0) }, // lamp origin; w > 0: a beam with that cosine, otherwise it fills the room
  uSpotD: { value: new THREE.Vector3(0, -1, 0) },
  uHaunt: { value: new THREE.Vector4() },     // how awake each room's watcher is: statues, eye, face, giant
  uCoreP: { value: new THREE.Vector3(0, 13.5, EDGES[5] + 1.7) },
  uEyeP: { value: new THREE.Vector3(0, 8.9, FORT - 16) },       // where the great eye hangs on its rail
  uFire: { value: new THREE.Vector3() },                  // the three gratings over the furnace: 0 cold .. 1 burning
  uLamp: { value: [new THREE.Vector4(0, -99, 0, 0), new THREE.Vector4(0, -99, 0, 0)] }, // the two nearest keepers carry light
  uLampD: { value: [new THREE.Vector4(0, 0, -1, 1), new THREE.Vector4(0, 0, -1, 1)] }, // where each looks; w: cosine of half its cone
  uLampR: { value: [1, 1] },
  uLampC: { value: [new THREE.Color(), new THREE.Color()] },
  uSeeC: { value: new THREE.Vector4() },                  // the camera; w: 1 crates and keepers against the lens melt, 2 so does all it is sliding past
  uCutA: { value: new THREE.Vector4(0, 0, 0, 1) }, uCutB: { value: new THREE.Vector4(0, 0, 0, 1) }, uCutK: { value: new THREE.Vector2(1, 1) }, uCutY: { value: 0 }, // walls the camera stands behind: everything past these planes is left out
  uSeeT: { value: new THREE.Vector4() },                  // the thief's chest; w: how high the soles are
};

const F = (x) => x.toFixed(3);

/* The small lights, room by room: where, how soft, what colour, and how bright right now. The shader walks the lit ones of
   the room a point is in. (Written out one by one in the shader they made every material take a quarter of a second to
   compile.) */
const FLAME = [7, 3.5, 1.33], COLD = [0.5, 1, 1.15], WAX = [11.5, 6.4, 3.1], x4 = (c, k) => c.map((v) => v * k);
const beat = (t) => 0.86 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.4)) ** 3, H = atmo.uHaunt.value;
/* Most of them never change, so they are added up once, while loading, into a small 3D picture of the vault (how much light
   reaches a point, and from which side), and a pixel reads that instead of adding up ten candles. */
const STILL = [
  [[[0.5, -0.4, roomMid(0)], 10, [6, 8.6, 12.5]], [[-2.3, 0.9, 5.5 + CATH], 1.4, FLAME], [[2.3, 0.9, 5.5 + CATH], 1.4, FLAME], [[0, 1.7, 1.6 + CATH], 2, FLAME]], // the moon's patches bouncing off the floor, the candles round the first keeper's tomb
  [[[-11.2, 2.6, FORT - 7.3], 2.5, x4(COLD, 3.6)], ...[0, 11, 22, 33].map((z) => [[z % 2 ? 4 : -4, 7, FORT + 10 - z], 14, [22, 26, 32]])], // the one safe corner, and a cold grey light from the roof so that the way reads against the iron
  [[[11, 2.1, -18], 2.5, x4(COLD, 4)]], // the resting place
  [...CANDLES.map(([x, y, z]) => [[x, y + 0.8, z], 1.6, WAX]), [[-0.6, 2.6, -64.6], 6, [6, 8.8, 9.2]], [[-6.5, 3, EDGES[4] + 2.8], 3, [30, 13.8, 5.1]], [[-10.6, 4.9, -60.3], 2.5, x4(COLD, 4)]], // candles, the hole in the roof, the sleeper's face from below, the cold lamp on the shelf
];
const SMALL = [ // these do change
  [11, 5, -1].flatMap((z) => [-11.6, 11.6].map((x) => [[x, 5.6, z + CATH], 5, [0.55, 0.9, 1], () => H.x * 26])), // the watchers' lanterns
  [[atmo.uEyeP.value, 8, () => [26 + 34 * H.y, 30 - 22 * H.y, 36 - 31 * H.y], () => 1]],
  [],
  [[[0, 10.4, EDGES[4] + 4.5], 14, [0.86, 0.95, 1], () => 110 * H.z]],
  [ // the Core, the cold lamp where it can't reach, and the thing that is holding it
    [atmo.uCoreP.value, 40, [1, 0.16, 0.085], (t) => 230 * beat(t)], [[-9.9, 8.7, -92.9], 2.5, COLD, () => 5],
    [[0, 4, EDGES[5] - 1], 24, [1, 0.17, 0.09], (t) => 240 * beat(t)], [[0, 17, EDGES[5] + 1], 20, [1, 0.26, 0.15], (t) => (110 + 190 * H.w) * beat(t)],
  ],
];
const CELL = 0.7, V0 = [-15, -2, EDGES[4]], VN = [30, 14.7, EDGES[0] - EDGES[4]].map((v) => Math.round(v / CELL)), VS = VN.map((n) => n * CELL);
function stillLight() {
  const [X, Y, Z] = VN, A = new Uint16Array(X * Y * Z * 4), B = new Uint16Array(X * Y * Z * 4), half = THREE.DataUtils.toHalfFloat, one = half(1); let i = 0;
  for (let k = 0; k < Z; k++) { const z = V0[2] + (k + 0.5) * CELL, room = z > EDGES[1] ? 0 : z > EDGES[2] ? 1 : z > EDGES[3] ? 2 : 3, list = STILL[room];
    for (let j = 0; j < Y; j++) for (let h = 0; h < X; h++, i += 4) {
      const x = V0[0] + (h + 0.5) * CELL, y = V0[1] + (j + 0.5) * CELL; let r = 0, g = 0, b = 0, dx = 0, dy = 0, dz = 0, w = 1e-5;
      if (room !== 2 || (h && j && h < X - 1 && j < Y - 1)) for (const [at, soft, c] of list) { // (the abyss is open: what is at the edge of the picture goes on for ever)
        const lx = at[0] - x, ly = at[1] - y, lz = at[2] - z, d = lx * lx + ly * ly + lz * lz, f = 1 / (d + soft), q = (c[0] + c[1] + c[2]) * f, n = q / Math.sqrt(d + 0.02);
        r += c[0] * f; g += c[1] * f; b += c[2] * f; dx += lx * n; dy += ly * n; dz += lz * n; w += q;
      }
      A[i] = half(r); A[i + 1] = half(g); A[i + 2] = half(b); A[i + 3] = one; B[i] = half(dx / w); B[i + 1] = half(dy / w); B[i + 2] = half(dz / w); B[i + 3] = one;
    } }
  const tex = (d) => { const t = new THREE.Data3DTexture(d, X, Y, Z); t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  atmo.uStillC = { value: tex(A) }; atmo.uStillD = { value: tex(B) }; atmo.uStillK = { value: new Float32Array([1, 1, 1, 1]) };
}
stillLight();
const LIT = SMALL.flat().length;
Object.assign(atmo, { uLitP: { value: [...Array(LIT)].map(() => new THREE.Vector4()) }, uLitC: { value: [...Array(LIT)].map(() => new THREE.Vector3()) }, uLitA: { value: new Int32Array(5) }, uLitB: { value: new Int32Array(5) } });
function updateLights(t) {
  let n = 0; const P = atmo.uLitP.value, C = atmo.uLitC.value;
  SMALL.forEach((list, i) => {
    atmo.uLitA.value[i] = n;
    for (const [at, soft, col, lit] of list) {
      const k = lit(t); if (k < 0.02) continue; const c = typeof col === 'function' ? col() : col;
      if (at.isVector3) P[n].set(at.x, at.y, at.z, soft); else P[n].set(at[0], at[1], at[2], soft); C[n++].set(c[0] * k, c[1] * k, c[2] * k);
    }
    atmo.uLitB.value[i] = n;
  });
}
export const ATMO_PARS = /* glsl */ `
varying vec3 vAtmo;
uniform float uAT, uAlarm, uWaveR, uSunRoom, uDark;
uniform vec3 uWaveO, uWaveC, uYou, uYouC, uSpotD, uCoreP, uEyeP, uFire, uLampC[2];
uniform vec4 uLitP[${LIT}]; uniform vec3 uLitC[${LIT}]; uniform int uLitA[5], uLitB[5];
uniform highp sampler3D uStillC, uStillD; uniform float uStillK[4];
uniform vec4 uFlash, uSpotO, uHaunt, uLamp[2], uLampD[2]; uniform float uLampR[2];
const vec3 A_FOG[5] = vec3[5](vec3(0.0075, 0.0115, 0.0175), vec3(0.0105, 0.0075, 0.006), vec3(0.011, 0.0155, 0.021), vec3(0.0055, 0.0085, 0.009), vec3(0.013, 0.0035, 0.0035));
const vec3 A_MIST[5] = vec3[5](vec3(0.034, 0.048, 0.066), vec3(0.06, 0.026, 0.01), vec3(0.02, 0.028, 0.036), vec3(0.02, 0.028, 0.027), vec3(0.075, 0.01, 0.007));
const float A_MID[5] = float[5](${[0, 1, 2, 3, 4].map((i) => F(roomMid(i))).join(',')}), A_HALF[5] = float[5](${[0, 1, 2, 3, 4].map((i) => F(roomHalf(i))).join(',')});
int aRoom(float z) { return z > ${F(EDGES[1])} ? 0 : z > ${F(EDGES[2])} ? 1 : z > ${F(EDGES[3])} ? 2 : z > ${F(EDGES[4])} ? 3 : 4; }
float aRoomZ(int i) { return A_MID[i]; }
vec3 aPoint(vec3 p, vec3 n, vec3 o, vec3 c, float soft) { vec3 L = o - p; float d = dot(L, L); return c * max(0.0, dot(n, L) * inversesqrt(d) * 0.76 + 0.24) / (d + soft); }
/** how much of the shadow lamp reaches this point */
float aSun(vec3 p) {
  if (abs(float(aRoom(p.z)) - uSunRoom) > 0.5) return 0.0;
  if (uSpotO.w > 0.0) { vec3 L = p - uSpotO.xyz; return (1.0 - uDark * 0.94) * smoothstep(uSpotO.w, mix(uSpotO.w, 1.0, 0.22), dot(normalize(L), uSpotD)); }
  if (uSunRoom > 3.5 && uSpotO.w > -0.5) { vec3 L = p - uCoreP; return (1.0 - uDark * 0.94) * 190.0 / (dot(L, L) + 60.0); }
  return 1.0 - uDark * 0.94;
}
vec3 aLight(vec3 p, vec3 n) {
  int i = aRoom(p.z); float up = n.y * 0.5 + 0.5, rz = p.z - aRoomZ(i); vec3 c;
  if (i == 0) { // the cathedral: cold sky through the right-hand windows, and the moon's patches bouncing up off the floor
    c = mix(vec3(0.014, 0.019, 0.028), vec3(0.05, 0.074, 0.108), up);
    c += vec3(0.13, 0.19, 0.28) * max(0.0, n.x * 0.75 + 0.25) * exp(-(12.0 - p.x) * 0.11) * smoothstep(0.0, 6.0, p.y + 2.0);
    float rz0 = max(0.0, n.z * 0.8 + 0.2), ry0 = 1.0 + (p.y - 3.0) * (p.y - 3.0) * 0.0128; c += vec3(0.2, 0.28, 0.4) * rz0 * sqrt(rz0) / (ry0 * ry0) * (0.35 + 0.65 * step(abs(p.x), 11.9) * smoothstep(1.5, 8.0, abs(p.x)));
    c *= mix(0.3, 1.0, exp(-max(0.0, p.y - 3.5) * 0.14)); // the vault overhead is lost in the dark // the broken rose window, behind you
  } else if (i == 1) { // the fortress: furnace light from behind the bars and under the gratings
    c = mix(vec3(0.12, 0.045, 0.016), vec3(0.095, 0.1, 0.115), up);
    float fl = 0.9 + 0.1 * sin(uAT * 3.1 + p.z * 0.7) * sin(uAT * 1.7);
    vec2 a = vec2(13.6 - p.x, 1.6 - p.y), b = vec2(-13.6 - p.x, 1.6 - p.y); float da = dot(a, a), db = dot(b, b);
    c += vec3(1.0, 0.3, 0.075) * fl * (max(0.0, dot(n.xy, a) * inversesqrt(da) * 0.7 + 0.3) * 15.0 / (da + 7.0) + max(0.0, dot(n.xy, b) * inversesqrt(db) * 0.7 + 0.3) * 15.0 / (db + 7.0));
    vec3 fx = (p.x - vec3(${FIRE_X.map(F).join(',')})) * 0.36; float in_ = smoothstep(${F(FORT + 1.5)}, ${F(FORT - 1)}, p.z) * smoothstep(${F(FORT - 15.5)}, ${F(FORT - 13)}, p.z);
    if (in_ > 0.0) c += vec3(1.0, 0.32, 0.07) * in_ * dot(uFire * uFire, exp(-fx * fx)) * exp(-max(p.y, 0.0) * 0.28) * 1.9;
  } else if (i == 2) { // the abyss: nothing but the rim of the eclipse and the glow of the clouds far below
    c = mix(vec3(0.06, 0.075, 0.095), vec3(0.085, 0.112, 0.145), up);
    c += vec3(0.5, 0.64, 0.82) * max(0.0, dot(n, vec3(0.1, 0.34, -0.93)) * 0.8 + 0.2) * 0.62;
    c *= mix(0.35, 1.0, smoothstep(-9.0, -0.4, p.y));
    if (p.y < -0.9) { vec2 L = vec2(-p.x * 0.6, -6.4 - p.y); float d = dot(L, L); c += vec3(0.46, 0.27, 0.95) * max(0.0, dot(n.xy, L) * inversesqrt(d) * 0.7 + 0.3) * 4.2 / (d + 3.0) * smoothstep(-31.0, -28.5, p.z); } // lamps under the keel
  } else if (i == 3) { // the tomb: candles, and one cold hole in the roof
    c = mix(vec3(0.05, 0.06, 0.055), vec3(0.12, 0.155, 0.16), up);
    c += pow(max(0.0, dot(n, vec3(0.75, 0.6, 0.28))), 2.0) * vec3(0.2, 0.29, 0.32) * smoothstep(${F(EDGES[4] + 8)}, ${F(EDGES[4] + 3)}, p.z); // the sleeper's face: the rest of it is lit from below
  } else { // the Core: everything in here is lit by the thing you came for
    c = mix(vec3(0.075, 0.03, 0.03), vec3(0.11, 0.115, 0.15), up);
    if (p.z < ${F(EDGES[5] - 1)}) c += vec3(0.5, 0.56, 0.7) * pow(max(0.0, n.y * 0.8 + abs(n.x) * 0.35), 2.0); // what it is holding down
    c += vec3(0.16, 0.2, 0.27) * max(0.0, dot(n, vec3(0.0, 0.5, -0.86))) * (1.0 + uHaunt.w);
    c += vec3(1.0, 0.1, 0.04) * max(0.0, -n.y * 0.6 + 0.35) * exp(-max(p.y, 0.0) * 0.45) * 0.5;
  }
  if (i < 4) { vec3 q = (p - vec3(${V0.map(F).join(',')})) / vec3(${VS.map(F).join(',')}); c += texture(uStillC, q).rgb * (uStillK[i] * (0.24 + 0.76 * max(0.0, dot(n, texture(uStillD, q).xyz)))); }
  int last = uLitB[i]; if (i == 4 && p.z > ${F(EDGES[5] - 1)}) last -= 2; // the giant's own two lamps stay behind the bars
  for (int k = uLitA[i]; k < last; k++) c += aPoint(p, n, uLitP[k].xyz, uLitC[k], uLitP[k].w);
  // corners sink into shadow
  if (i != 2) { float ao = smoothstep(-0.8, 2.6, 12.0 - abs(p.x)) * smoothstep(-0.8, 2.2, A_HALF[i] - abs(rz)); c *= mix(1.0, 0.5 + 0.5 * ao, 1.0 - smoothstep(0.0, 4.0, p.y)); }
  // the alarm: the whole vault turns the colour of danger
  if (uAlarm > 0.004) c = mix(c, vec3(dot(c, vec3(0.4, 0.5, 0.3))) * vec3(1.9, 0.2, 0.14) + vec3(0.22, 0.012, 0.008), uAlarm * 0.46);
  if (uDark > 0.004) c = mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(0.1, 0.17, 0.24) + vec3(0.006, 0.01, 0.015), uDark * 0.96);
  for (int k = 0; k < 2; k++) if (uLamp[k].w > 0.0) { // a little light all round, and a hard pool of it wherever they are looking: what it touches, they see
    vec3 q = p - uLamp[k].xyz; float qd = length(q), in_ = smoothstep(uLampD[k].w - 0.012, uLampD[k].w + 0.03, dot(q / qd, uLampD[k].xyz)), far_ = max(0.0, 1.0 - qd / uLampR[k]);
    c += uLampC[k] * uLamp[k].w * (aPoint(p, n, uLamp[k].xyz, vec3(0.9), 1.0) + in_ * (0.25 + 0.75 * max(0.0, dot(n, -q / qd))) * (0.1 + 0.55 * far_) * step(0.001, far_)); }
  vec3 Y = uYou - p; float y2 = dot(Y, Y);
  c += uYouC * (1.0 + uDark * vec3(0.4, 1.0, 1.5)) * max(0.0, dot(n, Y) * inversesqrt(y2) * 0.5 + 0.5) * 1.5 / (1.0 + y2 * 0.42);
  if (uFlash.w > 0.0) { vec3 B = uFlash.xyz - p; c += vec3(uFlash.w) / (1.0 + dot(B, B) * 0.12); }
  return c;
}
vec3 aFog(vec3 col, vec3 p) {
  int i = aRoom(p.z); float d = distance(cameraPosition, p);
  vec3 far = A_FOG[i], mist = A_MIST[i];
  far = mix(far, vec3(0.03, 0.002, 0.002), uAlarm * 0.7); mist = mix(mist, vec3(0.11, 0.008, 0.005), uAlarm * 0.7);
  far *= 1.0 - uDark * 0.8; mist *= 1.0 - uDark * 0.8;
  if (i == 2) { float deep = smoothstep(-1.0, -17.0, p.y); col = mix(col, vec3(0.022, 0.03, 0.039), max(deep, 1.0 - exp(-d * d * 0.00022))); return col; }
  col = mix(col, far, 1.0 - exp(-d * d * (i == 3 ? 0.0012 : i == 4 ? 0.0005 : 0.0008)));
  float roll = 0.75 + 0.25 * sin(p.x * 0.5 + uAT * 0.35) * sin(p.z * 0.42 - uAT * 0.27); // ground mist, slowly rolling
  return col + mist * exp(-max(p.y, 0.0) * 0.9) * (1.0 - exp(-d * 0.055)) * roll;
}
/** the law wave: a bright shell with a soft wake */
vec3 aWave(vec3 p) {
  if (uWaveR < 0.0) return vec3(0.0);
  float d = distance(p, uWaveO) - uWaveR;
  return uWaveC * (exp(-d * d * 5.0) * 1.2 + step(d, 0.0) * exp(min(d, 0.0) * 0.7) * 0.16);
}
`;

const VERT = `#include <fog_vertex>
{ vec4 aw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  aw = instanceMatrix * aw;
#endif
  vAtmo = (modelMatrix * aw).xyz; }`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= aSun(vAtmo);');

/* While the camera slides in past a pillar, the pillar melts in fine grain, so you never see the inside of it or lose the thief.
   Crates and keepers (lens 2) don't push the camera, so they always melt when they come right up to it. */
const GRAIN = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))', CUTS = `uniform vec4 uCutA, uCutB; uniform vec2 uCutK;
void aCut(vec3 p) {
  bool a = dot(p, uCutA.xyz) > uCutA.w, b = dot(p, uCutB.xyz) > uCutB.w;
  if ((a || b) && ${GRAIN} < max(a ? uCutK.x : 0.0, b ? uCutK.y : 0.0)) discard;
}
`;
const SEE = `uniform vec4 uSeeC, uSeeT;
void aSee(vec3 p, float most, float lens) {
  if (uSeeC.w < 0.5) return;
  bool pass = uSeeC.w > 1.5; if (!pass && lens < 1.5) return; float k = 0.0;
  vec3 d = p - uSeeC.xyz, T = uSeeT.xyz - uSeeC.xyz; float L = dot(T, T), t = dot(d, T) / L;
  k = min(1.0, lens) * most * (1.0 - smoothstep(0.5, 0.95, length(d)));
  if (pass && t > 0.0 && t < 1.0 - 0.02 / sqrt(L) && p.y > uSeeT.w + 0.25) { float R = 0.9 * t + 0.4; k = max(k, most * (1.0 - smoothstep(R * 0.7, R, length(d - T * t)))); }
  if (k > 0.004 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < k * 1.01) discard;
}`;
/** call from a custom onBeforeCompile; plain materials get it automatically */
export function atmoPatch(sh, see = 1, lens = 1) {
  Object.assign(sh.uniforms, atmo);
  sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  aCut(vAtmo);').replace('void main() {', `${CUTS}void main() {`);
  if (see) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n  aSee(vAtmo, ${see.toFixed(2)}, ${lens.toFixed(1)});`).replace('void main() {', `${SEE}\nvoid main() {`);
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmo;').replace('#include <fog_vertex>', VERT);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\n${ATMO_PARS}`)
    .replace('#include <lights_fragment_begin>', LIGHTS)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    vec3 aN = normalize((vec4(normal, 0.0) * viewMatrix).xyz), aC = aLight(vAtmo, aN);
  #ifdef STANDARD
    reflectedLight.directDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * aC;
    // metal has no diffuse: give it a broad sheen from the same light instead
    vec3 aV = normalize(cameraPosition - vAtmo), aH = normalize(normalize(vec3(0.0, 7.2, aRoomZ(aRoom(vAtmo.z))) - vAtmo) + aV);
    float aS = pow(max(dot(aN, aH), 0.0), mix(60.0, 8.0, roughnessFactor));
    reflectedLight.directSpecular += mix(vec3(0.25), diffuseColor.rgb, metalnessFactor) * aC * (aS * 1.6 + 0.3 * metalnessFactor);
  #else
    reflectedLight.directDiffuse += diffuseColor.rgb * aC;
  #endif
  }`)
    .replace('#include <fog_fragment>', `gl_FragColor.rgb += aWave(vAtmo) * (0.12 + diffuseColor.rgb);
  gl_FragColor.rgb = aFog(gl_FragColor.rgb, vAtmo);`);
}
for (const M of [THREE.MeshStandardMaterial, THREE.MeshLambertMaterial]) M.prototype.onBeforeCompile = function (sh) { atmoPatch(sh); };
THREE.MeshBasicMaterial.prototype.onBeforeCompile = function (sh) { // flames and panes of light: only the cut
  for (const k of ['uCutA', 'uCutB', 'uCutK']) sh.uniforms[k] = atmo[k]; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmo;').replace('#include <fog_vertex>', VERT);
  sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  aCut(vAtmo);').replace('void main() {', `varying vec3 vAtmo; ${CUTS}void main() {`);
};

/* ---- the law wave ---- */
const wave = { t: 9, speed: 17, life: 1.7, k: 1 }, _base = new THREE.Color();
export function lawWave(origin, hex, strength = 1) {
  atmo.uWaveO.value.copy(origin); _base.set(hex); wave.t = 0; wave.k = strength;
}
export function updateAtmosphere(dt, t, playerPos, alarm) {
  atmo.uAT.value = t; updateLights(t); const fl = 1 + 0.1 * Math.sin(t * 10.3) * Math.sin(t * 7.3), K = atmo.uStillK.value; K[0] = fl * (1 - candles.out * 0.6); K[3] = fl * (1 - H.z * 0.45);
  wave.t += dt;
  const f = Math.max(0, 1 - wave.t / wave.life);
  atmo.uWaveR.value = f > 0 ? wave.t * wave.speed : -20;
  atmo.uWaveC.value.copy(_base).multiplyScalar(f > 0 ? f * f * 1.5 * wave.k : 0);
  atmo.uYou.value.copy(playerPos); atmo.uYou.value.y += 0.9;
  const a = alarm ? 0.6 + 0.3 * Math.sin(t * 5) : 0;
  atmo.uAlarm.value += (a - atmo.uAlarm.value) * Math.min(1, dt * 8);
}

/** what polished metal reflects: a dark hall, one cold skylight and a smear of fire low down */
export function buildEnvironment(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), junk = [];
  const add = (geo, hex, k, x, y, z) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); junk.push(m); };
  add(new THREE.SphereGeometry(20, 16, 10), 0x10131a, 1, 0, 0, 0);
  add(new THREE.PlaneGeometry(7, 4), 0xcfe0f2, 4, 0, 9, 0);
  add(new THREE.PlaneGeometry(2, 12), 0x8fa9c6, 2.2, 10, 3, 2);
  add(new THREE.PlaneGeometry(12, 1.2), 0xc06a3a, 1.6, 0, -3, -10);
  add(new THREE.PlaneGeometry(2, 9), 0x5f7590, 1.4, -10, 3, -3);
  const tex = pm.fromScene(s, 0.04).texture;
  pm.dispose(); junk.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
  return tex;
}
