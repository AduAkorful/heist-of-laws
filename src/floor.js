import * as THREE from 'three';
import { atmoPatch } from './atmosphere.js';
import { roomMid, PEN, SLUICE } from './layout.js';
import { TEX } from './kit.js';

/* Floors that hold a reflection. The mirror is baked: at load each room is photographed once into a small cube map
   (the probe) and the floor looks its reflection up in that, corrected to the room's real box. One texture read per
   pixel instead of drawing the scene twice.
     stone  worn flagstones, polished where the wet lies
     iron   riveted plates with a dull oily shine
     water  black water that rings out from whoever wades in it
     glass  black volcanic glass, cracked, with fire in the cracks */

const PARS = `#include <common>
uniform samplerCube uProbe; uniform float uMirror, uZC; uniform vec3 uBox; uniform sampler2D uNR; uniform vec4 uRip[4];
vec2 fh2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
float fCrack(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), o = fh2(i + g); float d = length(g + o - f); if (d < a) { b = a; a = d; } else b = min(b, d); } return b - a; }
vec3 fMirror(vec3 V, vec3 N, float lod) {
  vec3 R = reflect(V, N); R.y = max(R.y, 0.02);
  vec3 bmax = vec3(uBox.x, uBox.y, uZC + uBox.z), bmin = vec3(-uBox.x, 0.0, uZC - uBox.z), tt = max((bmax - vAtmo) / R, (bmin - vAtmo) / R);
  return textureLod(uProbe, vAtmo + R * min(tt.x, min(tt.y, tt.z)) - vec3(0.0, 3.0, uZC), lod).rgb;
}`;
const BODY = {
  stone: `vec3 nr = texture2D(uNR, vMapUv).rgb; float wet = 1.0 - smoothstep(0.2, 0.75, nr.b); vec2 t = (nr.xy - 0.5) * mix(0.5, 0.06, wet);
    vec3 mir = fMirror(V, normalize(vec3(t.x, 1.0, t.y)), 3.2 - wet * 2.2);
    gl_FragColor.rgb = mix(gl_FragColor.rgb * (1.0 - wet * 0.35), mir, (0.06 + 0.94 * pow(1.0 - nv, 3.0)) * uMirror * (0.2 + 0.75 * wet));`,
  iron: `vec3 nr = texture2D(uNR, vMapUv).rgb; vec2 t = (nr.xy - 0.5) * 0.25; vec3 mir = fMirror(V, normalize(vec3(t.x, 1.0, t.y)), 2.4);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mir * vec3(1.0, 0.93, 0.86), (0.1 + 0.9 * pow(1.0 - nv, 2.6)) * uMirror * 0.62);`,
  water: `vec2 q = vAtmo.xz * 1.2 + vec2(uAT * 0.22, -uAT * 0.16);
    vec2 w = vec2(cos(q.x * 1.7 + sin(q.y * 1.3) * 1.4), cos(q.y * 3.1 + q.x * 0.7 + sin(q.x * 2.3))) * 0.012 + vec2(cos(q.x * 6.0 + q.y * 4.7), sin(q.y * 7.0 - q.x * 3.1)) * 0.006;
    for (int k = 0; k < 4; k++) if (uRip[k].w > 0.0) { vec2 o = vAtmo.xz - uRip[k].xy; float r = length(o), f = r - uRip[k].z * 2.6; w += o / max(r, 0.05) * cos(f * 8.0) * exp(-f * f * 1.6) * uRip[k].w * 0.16; }
    vec3 N = normalize(vec3(w.x, 1.0, w.y)), mir = fMirror(V, N, 0.8); float fr = 0.1 + 0.9 * pow(1.0 - max(dot(-V, N), 0.0), 3.0);
    float grate = step(abs(vAtmo.x - ${SLUICE[0].toFixed(1)}), 1.96) * step(abs(vAtmo.z - (${SLUICE[1].toFixed(1)})), 1.96); // you can see the sluice gate down there
    gl_FragColor.rgb = mix(vec3(0.0016, 0.003, 0.0032) + gl_FragColor.rgb * 0.05, mir * 1.15, fr * uMirror) + abs(w.x + w.y) * aLight(vAtmo, vec3(0.0, 1.0, 0.0)) * 0.14;
    gl_FragColor.a = 1.0 - grate * 0.62 * (1.0 - fr);`,
  glass: `float k = fCrack(vAtmo.xz * 0.34 + sin(vAtmo.zx * 1.3) * 0.07), heat = smoothstep(19.0, 2.0, length(vAtmo.xz - vec2(0.0, ${PEN.z.toFixed(1)}))) * (0.75 + 0.25 * sin(uAT * 2.4)) + uHaunt.w * 0.7;
    vec2 t = (fh2(floor(vAtmo.xz * 0.34)) - 0.5) * 0.03; vec3 mir = fMirror(V, normalize(vec3(t.x, 1.0, t.y)), 1.2);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mir, (0.08 + 0.92 * pow(1.0 - nv, 3.0)) * uMirror * 0.7);
    gl_FragColor.rgb += vec3(1.0, 0.07, 0.025) * (smoothstep(0.035, 0.0, k) * 1.5 + smoothstep(0.17, 0.0, k) * 0.13) * heat * (0.35 + uAlarm);`,
};
const LOOK = [
  { kind: 'stone', tex: 'flags', color: 0xb9c2cc, uv: 0.14, box: [12, 15, 9] },
  { kind: 'iron', tex: 'iron', color: 0xa8a29a, uv: 0.125, box: [13, 13, 18] },
  { kind: 'stone', tex: 'flags', color: 0xc2c8d0, uv: 0.14, box: [40, 40, 40] },
  { kind: 'water', tex: 'rock', color: 0x6a7470, uv: 0.15, box: [12, 11, 18] },
  { kind: 'glass', tex: 'rock', color: 0x3a3438, uv: 0.1, box: [12, 26, 12] },
];

const mats = [];
/** ripples on the water: x, z, age, strength */
export const ripples = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 9, 0));
let nextRip = 0;
export function ripple(x, z, k = 1) { ripples[nextRip].set(x, z, 0, k); nextRip = (nextRip + 1) % 4; }
export function updateRipples(dt) { for (const r of ripples) { r.z += dt; r.w = Math.max(0, r.w - dt * 0.55); } }

export function floorMaterial(room) {
  if (mats[room]) return mats[room];
  const L = LOOK[room], u = { uNR: { value: TEX[L.tex + '-n'] }, uProbe: { value: null }, uMirror: { value: 0 }, uZC: { value: roomMid(room) }, uBox: { value: new THREE.Vector3(...L.box) }, uRip: { value: ripples } };
  const m = new THREE.MeshLambertMaterial({ color: L.color, map: TEX[L.tex], normalMap: L.kind === 'water' ? null : L.kind === 'stone' ? null : TEX[L.tex + '-n'], transparent: L.kind === 'water' });
  m.userData = { u, uv: L.uv };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', PARS)
      // the flagstones' normal map keeps its gloss in the blue channel, so it is unpacked by hand
      .replace('#include <normal_fragment_maps>', L.kind === 'stone' ? `{ vec3 nr = texture2D(uNR, vMapUv).rgb; vec2 t = (nr.xy - 0.5) * 1.5; vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz; if (wn.y > 0.9) normal = normalize((viewMatrix * vec4(normalize(vec3(t.x, 1.0, -t.y)), 0.0)).xyz); }` : '#include <normal_fragment_maps>')
      .replace('#include <fog_fragment>', `{ vec3 V = normalize(vAtmo - cameraPosition), wN = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz); float nv = max(dot(-V, wN), 0.0);
  if (wN.y > 0.9) { ${BODY[L.kind]} } }
#include <fog_fragment>`);
    atmoPatch(sh, L.kind === 'water' ? 0 : 1, 0);
  };
  m.customProgramCacheKey = () => 'floor-v2-' + L.kind;
  mats[room] = m; return m;
}

/** photograph every room once, with everything that moves hidden */
export function bakeProbe(renderer, scene, hidden, i, before) {
  const m = mats[i]; if (!m || m.userData.u.uMirror.value) return;
  const was = hidden.map((o) => o.visible); hidden.forEach((o) => { o.visible = false; });
  before?.();
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cc = new THREE.CubeCamera(0.1, 150, rt); cc.position.set(0, 3, m.userData.u.uZC.value);
  cc.update(renderer, scene);
  rt.texture.userData = { target: rt };
  m.userData.u.uProbe.value = rt.texture; m.userData.u.uMirror.value = 1;
  hidden.forEach((o, k) => { o.visible = was[k]; });
}
