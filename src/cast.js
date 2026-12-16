import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BONES } from './models.js';
import mothUrl from './cast/moth.glb?url';
import lampUrl from './cast/lamplighter.glb?url';
import wardenUrl from './cast/warden.glb?url';
import sentinelUrl from './cast/sentinel.glb?url';

/* The cast: four sculpted models. The three that walk arrive in a T-pose on a standard (Mixamo) skeleton. They are
   refitted here onto the game's own small skeleton (BONES), with their arms lowered, so every gait, flinch, crouch
   and fall in models.js drives them unchanged. */

const JOINT = { // their skeleton -> ours
  Hips: 'hips', Spine: 'spine', Spine1: 'chest', Spine2: 'chest', LeftShoulder: 'chest', RightShoulder: 'chest', Neck: 'chest', Head: 'head', HeadTop_End: 'head', headfront: 'head',
  LeftArm: 'armL', LeftForeArm: 'foreL', LeftHand: 'foreL', LeftHandMiddle4: 'foreL', RightArm: 'armR', RightForeArm: 'foreR', RightHand: 'foreR', RightHandMiddle4: 'foreR',
  LeftUpLeg: 'thighL', LeftLeg: 'shinL', LeftFoot: 'footL', LeftToeBase: 'footL', LeftToe_End: 'footL', RightUpLeg: 'thighR', RightLeg: 'shinR', RightFoot: 'footR', RightToeBase: 'footR', RightToe_End: 'footR',
};
const PIVOT = { hips: 'Hips', spine: 'Spine', chest: 'Spine1', head: 'Head', armL: 'LeftArm', foreL: 'LeftForeArm', armR: 'RightArm', foreR: 'RightForeArm', thighL: 'LeftUpLeg', shinL: 'LeftLeg', thighR: 'RightUpLeg', shinR: 'RightLeg', footL: 'LeftFoot', footR: 'RightFoot' };
const PARENT = { hips: 'root', spine: 'hips', chest: 'spine', head: 'chest', thighL: 'hips', shinL: 'thighL', thighR: 'hips', shinR: 'thighR', armL: 'chest', foreL: 'armL', armR: 'chest', foreR: 'armR', cape: 'chest', footL: 'shinL', footR: 'shinR' };

/** turn to face -z and scale to `height`, feet on the floor */
function stand(geo, height) {
  geo.computeBoundingBox(); const b = geo.boundingBox, s = height / (b.max.y - b.min.y);
  return new THREE.Matrix4().makeRotationY(Math.PI).scale(new THREE.Vector3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(0, -b.min.y, 0));
}

function refit(mesh, { height, armOut = 0.12, foreOut = armOut * 0.6, back = [0, 0.2, 0.16] }) {
  const F = stand(mesh.geometry, height), geo = mesh.geometry.applyMatrix4(F), names = mesh.skeleton.bones.map((b) => b.name.replace(/^mixamorig:?/, ''));
  const at = {}; mesh.skeleton.bones.forEach((b, i) => { at[names[i]] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(F); });
  const si = geo.attributes.skinIndex, out = new Uint8Array(si.count * 4), to = names.map((n) => Math.max(0, BONES.indexOf(JOINT[n])));
  for (let i = 0; i < out.length; i++) out[i] = to[si.array[i]];
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(out, 4));
  // T: where each joint is in the sculpt. D: where it hangs at rest, once Q has lowered the arm.
  const T = { root: new THREE.Vector3() }, D = { root: new THREE.Vector3() }, Q = {}, dir = new THREE.Vector3(), want = new THREE.Vector3();
  for (const [b, j] of Object.entries(PIVOT)) { T[b] = at[j]; D[b] = at[j].clone(); Q[b] = new THREE.Quaternion(); }
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? -1 : 1, hand = at[s === 'L' ? 'LeftHand' : 'RightHand'];
    Q['arm' + s].setFromUnitVectors(dir.subVectors(T['fore' + s], T['arm' + s]).normalize(), want.set(sx * Math.sin(armOut), -Math.cos(armOut), 0));
    Q['fore' + s].setFromUnitVectors(dir.subVectors(hand, T['fore' + s]).normalize(), want.set(sx * Math.sin(foreOut), -Math.cos(foreOut), 0));
    D['fore' + s].subVectors(T['fore' + s], T['arm' + s]).applyQuaternion(Q['arm' + s]).add(T['arm' + s]);
  }
  T.cape = D.cape = T.chest.clone().add(new THREE.Vector3(...back));
  const rest = { root: [null, 0, 0, 0] }, one = new THREE.Quaternion();
  for (const [b, p] of Object.entries(PARENT)) { const d = D[b].clone().sub(D[p]); rest[b] = [p, d.x, d.y, d.z]; }
  const inverses = BONES.map((b) => new THREE.Matrix4().makeRotationFromQuaternion(Q[b] ?? one).multiply(new THREE.Matrix4().makeTranslation(-T[b].x, -T[b].y, -T[b].z)));
  return { geo, rest, inverses, headY: D.head.y };
}

/** the sentinel doesn't walk: it is cut at the neck so its eye can turn */
function behead(mesh, height, neck) {
  const geo = mesh.geometry.applyMatrix4(stand(mesh.geometry, height)), p = geo.attributes.position, ix = geo.index.array, top = [], low = [];
  for (let i = 0; i < ix.length; i += 3) ((p.getY(ix[i]) + p.getY(ix[i + 1]) + p.getY(ix[i + 2])) / 3 > neck ? top : low).push(ix[i], ix[i + 1], ix[i + 2]);
  return [low, top].map((list) => {
    const id = new Map(), index = list.map((v) => { if (!id.has(v)) id.set(v, id.size); return id.get(v); }), g = new THREE.BufferGeometry(), from = [...id.keys()];
    for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(from.flatMap((v) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(v, k)))), a.itemSize));
    g.setIndex(index); return g;
  });
}

export const CAST = {};
export async function loadCast() {
  const loader = new GLTFLoader();
  const load = async (url) => { const { scene } = await loader.loadAsync(url); let mesh; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.isMesh) mesh = o; }); mesh.material.map.anisotropy = 4; return { mesh, map: mesh.material.map }; };
  const [moth, lamp, warden, sentinel] = await Promise.all([mothUrl, lampUrl, wardenUrl, sentinelUrl].map(load));
  CAST.moth = { map: moth.map, ...refit(moth.mesh, { height: 2.0, armOut: 0.2, foreOut: 0.1, back: [0, 0.3, 0.17] }) };
  CAST.lamplighter = { map: lamp.map, ...refit(lamp.mesh, { height: 2.44, armOut: 0.2 }) };
  CAST.warden = { map: warden.map, ...refit(warden.mesh, { height: 1.9, armOut: 0.62, foreOut: 0.3 }) };
  CAST.sentinel = { map: sentinel.map, parts: behead(sentinel.mesh, 2.9, 1.64) };
}

/* Their paint is one picture each; the shader reads materials out of the colours:
   brass-coloured paint becomes metal, and pure cyan paint is the light they see by, recoloured live (uEye). */
export const CAST_PARS = /* glsl */ `
uniform vec3 uEye; uniform vec4 uCoat;
float gGold, gKey;
void castRead(inout vec3 c) {
  gKey = smoothstep(0.2, 0.45, min(c.g, c.b) - c.r);
  float r = max(c.r, 0.004);
  gGold = smoothstep(0.22, 0.4, c.g / r) * smoothstep(0.55, 0.3, c.b / r) * smoothstep(0.03, 0.09, r) * (1.0 - gKey);
  float red = smoothstep(0.3, 0.14, c.g / r) * smoothstep(0.02, 0.05, r) * uCoat.a; // dyed cloth: each watchman may wear another colour
  c = mix(c, uCoat.rgb * r * 3.2, red);
}`;
export function castPatch(sh, u) {
  Object.assign(sh.uniforms, u);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + CAST_PARS)
    .replace('#include <map_fragment>', '#include <map_fragment>\ncastRead(diffuseColor.rgb); float lampLum = max(diffuseColor.g, diffuseColor.b);')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.74, 0.34, gGold);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gGold * 0.6;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.16 * (1.0 - gKey) + uEye * gKey * lampLum * 1.7;\ndiffuseColor.rgb *= 1.0 - gKey * 0.9;');
}
export const castUniforms = (coat) => ({ uEye: { value: new THREE.Color(0x4ff0ff) }, uCoat: { value: coat ? new THREE.Vector4(...new THREE.Color(coat).toArray(), 1) : new THREE.Vector4(0, 0, 0, 0) } });
