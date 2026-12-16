import * as THREE from 'three';
import { atmoPatch } from './atmosphere.js';
import { CAST, castPatch, castUniforms } from './cast.js';
import { makeRig } from './models.js';

/* The cast: the sculpted bodies from cast.js, given their materials, eyes and moods. All of them walk on the
   shared skeleton in models.js. */

const CRIMSON = 0x4e0a11, AMBER = 0xffb347;

/* ================================== THE MOTH ================================== */

/** the Moth's clothes: painted, with stars drifting through the dark cloth that stay fixed on screen (a hole cut in
 *  the night), and two mutation looks: uGlass (amber crystal) and uGlitch (unstable: jitter + flicker) */
function mothMaterial(map) {
  const u = { uTime: { value: 0 }, uGlass: { value: 0 }, uGlitch: { value: 0 } }, paint = castUniforms();
  const mat = new THREE.MeshStandardMaterial({ map, transparent: true });
  mat.onBeforeCompile = (sh) => {
    atmoPatch(sh, 0); castPatch(sh, paint);
    Object.assign(sh.uniforms, u);
    // the coat is near-black wool; only the mask and its gold stay bright
    sh.fragmentShader = sh.fragmentShader.replace('castRead(diffuseColor.rgb);', `castRead(diffuseColor.rgb);
  { float L = dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)), d = smoothstep(0.3, 0.12, L) * (1.0 - gGold);
    diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.8, 0.8, 0.82), vec3(L) * vec3(0.34, 0.35, 0.42), d); }`);
    const common = `#include <common>
uniform float uTime; uniform float uGlass; uniform float uGlitch;
float mhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', common).replace('#include <skinning_vertex>', `#include <skinning_vertex>
  if (uGlitch > 0.0) { float k = floor(uTime * 24.0); float band = step(0.82, mhash(vec2(k, floor(transformed.y * 9.0))));
    transformed.x += (mhash(vec2(k, transformed.y)) - 0.5) * 0.14 * band * uGlitch; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', common).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    float fres = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 3.0);
    vec3 dc = diffuseColor.rgb;
    float night = smoothstep(0.16, 0.06, dc.r + dc.g) * (1.0 - gGold); // only the dark cloth holds stars
    vec2 sp = gl_FragCoord.xy * 0.2 + vec2(uTime * 0.6, uTime * 0.25), cell = floor(sp), f = fract(sp) - 0.5;
    float h = mhash(cell); vec2 o = vec2(mhash(cell + 1.7), mhash(cell + 3.1)) - 0.5;
    float star = step(0.82, h) * smoothstep(0.15, 0.0, length(f - o * 0.6)) * (0.5 + 0.5 * sin(uTime * 3.0 + h * 40.0));
    totalEmissiveRadiance += night * star * mix(vec3(0.5, 0.6, 0.75), vec3(1.0, 0.8, 0.35), uGlass) * (0.9 + uGlass * 1.6);
    totalEmissiveRadiance += dc * 0.12 + mix(vec3(0.2, 0.26, 0.34), vec3(1.0, 0.62, 0.15), uGlass) * fres * (0.5 + uGlass * 1.1);
    diffuseColor.rgb = mix(dc, vec3(0.62, 0.4, 0.12), uGlass * 0.55);
    diffuseColor.a *= 1.0 - uGlass * 0.45 * (1.0 - fres);
    if (uGlitch > 0.0) totalEmissiveRadiance += vec3(1.0, 0.3, 0.9) * uGlitch * step(0.93, mhash(vec2(floor(uTime * 30.0), floor(gl_FragCoord.y * 0.1)))) * 2.0;
  }`);
  };
  mat.userData.u = u; mat.userData.fades = true; mat.customProgramCacheKey = () => 'moth-v4';
  return mat;
}

/** the over-long scarf: a verlet chain anchored at the neck, drawn as a tapering ribbon */
export class Scarf {
  constructor(scene, n = 15, seg = 0.12) {
    this.n = n; this.seg = seg;
    this.p = Array.from({ length: n }, () => new THREE.Vector3());
    this.q = Array.from({ length: n }, () => new THREE.Vector3());
    this.init = false;
    const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3), idx = [];
    const c0 = new THREE.Color(0x7c1019), c1 = new THREE.Color(0x2c060b), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.copy(c0).lerp(c1, i / (n - 1));
      for (let k = 0; k < 2; k++) col.set([c.r, c.g, c.b], (i * 2 + k) * 3);
      if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setIndex(idx);
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: CRIMSON, emissiveIntensity: 0.22, roughness: 0.85, side: THREE.DoubleSide, transparent: true });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.gravity = new THREE.Vector3(0, -9, 0);
    this._s = new THREE.Vector3(); this._d = new THREE.Vector3();
  }
  /** anchor: world point at the back of the neck; right: the body's right vector; lift 0..1 makes it float */
  update(dt, anchor, right, lift = 0, gdir = 1, tether = null) {
    const { p, q, n, seg } = this;
    if (!this.init) { for (let i = 0; i < n; i++) { p[i].copy(anchor).y -= i * seg; q[i].copy(p[i]); } this.init = true; }
    dt = Math.min(dt, 1 / 30);
    const g = this.gravity.set(0, -9 * gdir * (1 - lift * 1.25), 0), t = performance.now() * 0.001;
    for (let i = 1; i < n; i++) {
      const v = this._d.subVectors(p[i], q[i]).multiplyScalar(0.94);
      q[i].copy(p[i]);
      p[i].add(v).addScaledVector(g, dt * dt);
      const wk = dt * dt * 1.6 * (i / n); p[i].x += Math.sin(t * 2.1 + i * 0.7) * wk; p[i].z += Math.cos(t * 1.7 + i * 0.5) * wk; // a breath of wind
    }
    p[0].copy(anchor); q[0].copy(anchor);
    for (let it = 0; it < 3; it++) for (let i = 1; i < n; i++) {
      const d = this._d.subVectors(p[i], p[i - 1]), l = d.length() || 1e-5;
      p[i].copy(p[i - 1]).addScaledVector(d, seg / l);
    }
    if (tether) { // thrown: it runs from the hand to whatever it caught, snapping straight
      const { from, to, u } = tether;
      for (let i = 0; i < n; i++) { const k = i / (n - 1) * u, b = Math.sin(i / (n - 1) * Math.PI) * (1 - u) * 1.2; p[i].lerpVectors(from, to, k); p[i].y += Math.sin(i * 1.1 + t * 30) * b * 0.5; p[i].x += Math.cos(i * 0.9 + t * 26) * b * 0.4; q[i].copy(p[i]); }
    }
    const pos = this.geo.attributes.position.array;
    for (let i = 0; i < n; i++) {
      const w = tether ? 0.075 : 0.11 * (1 - i / n) + 0.04;
      const s = this._s.copy(right).multiplyScalar(w);
      pos.set([p[i].x - s.x, p[i].y - s.y, p[i].z - s.z, p[i].x + s.x, p[i].y + s.y, p[i].z + s.z], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  reset() { this.init = false; }
}

/** positions below are in metres from the head joint */
const FACE = { eyeX: 0.061, eyeY: 0.1, eyeZ: -0.168, brow: [0.055, 0.235, -0.1] };

export function buildMoth({ glowMat }) {
  const { geo, map, rest, inverses } = CAST.moth, bodyMat = mothMaterial(map);
  // the second body is the first one's outline, drawn only where something stands in front of it: you never lose the thief
  const seen = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.AdditiveBlending,
    vertexShader: `#include <common>
#include <skinning_pars_vertex>
varying vec3 vN, vE; void main() {
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
#include <skinning_vertex>
#include <project_vertex>
vN = normalMatrix * objectNormal; vE = -mvPosition.xyz; }`,
    fragmentShader: 'varying vec3 vN, vE; void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vE))); gl_FragColor = vec4(vec3(0.3, 0.55, 0.75) * (0.05 + pow(f, 2.2) * 0.9), 1.0); }' });
  const rig = makeRig([{ geo, mat: bodyMat }, { geo, mat: seen, shadow: false }], { rest, inverses }), { bone } = rig, head = bone.head; rig.skinned[1].renderOrder = -1; rig.skinned[1].receiveShadow = false;

  // lantern-eyes behind the mask, the extra sight-eyes and the gravity moons
  const eyeMat = new THREE.MeshBasicMaterial({ color: AMBER }), dot = new THREE.SphereGeometry(1, 12, 8);
  const eyes = [-1, 1].map((sx) => { const e = new THREE.Mesh(dot, eyeMat); e.position.set(sx * FACE.eyeX, FACE.eyeY, FACE.eyeZ); head.add(e); return e; });
  const sightMat = new THREE.MeshBasicMaterial({ color: 0x5ff4ff });
  const extra = [[-0.11, 0.09], [0.11, 0.09], [-0.035, 0.12], [0.035, 0.12], [-0.1, -0.06], [0.1, -0.06]].map(([x, y]) => {
    const e = new THREE.Mesh(dot, sightMat); e.position.set(x, FACE.eyeY + y, FACE.eyeZ - 0.01 + Math.abs(x) * 0.35); e.scale.setScalar(0.0001); head.add(e); return e;
  });
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xb98cff });
  const orbit = new THREE.Group(); orbit.position.y = 1.35; rig.root.add(orbit);
  const moons = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.045 + i * 0.012, 10, 8), moonMat); m.visible = false; orbit.add(m); return m; });

  const feelers = buildAntennae(glowMat);
  // the scarf's knot at the throat: what the long ribbon in Scarf hangs from
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 9).scale(1.25, 0.8, 0.8).rotateZ(0.25), new THREE.MeshStandardMaterial({ color: 0x6a0f18, emissive: CRIMSON, emissiveIntensity: 0.2, roughness: 0.85 }));
  knot.position.set(0.05, 0.25, 0.08); bone.chest.add(knot);
  feelers.forEach((a) => { a.position.set(Math.sign(a.scale.x) * FACE.brow[0], FACE.brow[1], FACE.brow[2]); head.add(a); });
  const meshes = []; rig.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  let t = 0, glass = 0, glitch = 0, sight = 0, blaze = 0, open = 0, flare = 0, held = 0;
  return Object.assign(rig, {
    head, eye: eyes[0], eyes, pendant: null, meshes, bodyMeshes: rig.skinned, bodyMat, kind: 'moth',
    /** visible mutation: state = { g, s, v } laws held of each kind, unstable (3 held), xray (Second sight on), open (airborne) */
    mutate(dt, st) {
      t += dt;
      const k = Math.min(1, dt * 5), n = st.g + st.s + st.v;
      if (n > held) flare = 1; // a law just came in: the feelers snap up
      held = n; flare = Math.max(0, flare - dt * 1.1);
      glass += ((st.s > 0 ? 1 : 0) - glass) * k; glitch += ((st.unstable ? 1 : 0) - glitch) * k;
      sight += ((st.v > 0 ? 1 : 0) - sight) * k; blaze += ((st.xray ? 1 : 0) - blaze) * k;
      const u = bodyMat.userData.u; u.uTime.value = t; u.uGlass.value = glass; u.uGlitch.value = glitch;
      extra.forEach((e, i) => e.scale.setScalar(0.017 * Math.max(0.001, sight * (0.8 + 0.3 * Math.sin(t * 4 + i)) * (i < 2 + st.v * 2 ? 1 : 0.001) + blaze * 0.6)));
      eyes.forEach((e) => e.scale.set(0.019, 0.013, 0.008).multiplyScalar(1 + blaze * 0.9));
      eyeMat.color.setHex(blaze > 0.5 ? 0xbffcff : AMBER).multiplyScalar(1.5);
      const burst = Math.min(1, flare * 1.6), want = Math.max(st.open || 0, burst);
      open += (want - open) * Math.min(1, dt * (burst > 0 ? 14 : 6));
      const lift = bone.head.rotation.x * 0.4;
      feelers.forEach((a, i) => { a.rotation.x = -lift + Math.sin(t * 2.1 + i * 1.3) * 0.07 - open * 0.15; a.rotation.z = Math.sin(t * 1.4 + i * 2.2) * 0.05 - Math.sign(a.scale.x) * burst * 0.25; });
      moons.forEach((m, i) => {
        m.visible = i < st.g;
        const a = t * (1.6 - i * 0.3) + i * 2.1, r = 0.62 + i * 0.09;
        m.position.set(Math.cos(a) * r, Math.sin(t * 1.3 + i) * 0.25 + i * 0.12, Math.sin(a) * r);
      });
    },
  });
}

/** a pair of feathered antennae, each its own group (hinged at the brow) so they can sway */
function buildAntennae(tipMat) {
  const pos = [], col = [], c0 = new THREE.Color(0x2a2018), c1 = new THREE.Color(0x8f8068), c = new THREE.Color();
  const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [0.07, 0.17, -0.02], [0.17, 0.32, 0.08], [0.3, 0.38, 0.26], [0.4, 0.33, 0.44]].map((p) => new THREE.Vector3(...p)));
  const tri = (a, b, d, ka, kb, kd) => { for (const [p, k] of [[a, ka], [b, kb], [d, kd]]) { pos.push(p.x, p.y, p.z); c.copy(c0).lerp(c1, k); col.push(c.r, c.g, c.b); } };
  const N = 22, back = new THREE.Vector3(0, 0, 1), t = new THREE.Vector3(), s = new THREE.Vector3(), V = (p, q, k) => p.clone().addScaledVector(q, k);
  for (let i = 0; i < N; i++) {
    const u = i / N, p = curve.getPoint(u), q = curve.getPoint((i + 1) / N); curve.getTangent(u, t); s.crossVectors(t, back).normalize();
    const w = 0.009 * (1 - u * 0.65); tri(V(p, s, w), V(p, s, -w), V(q, s, w * 0.9), 0.3, 0.3, 0.3); tri(V(p, s, -w), V(q, s, -w * 0.9), V(q, s, w * 0.9), 0.3, 0.3, 0.3);
    if (u < 0.14) continue;
    const len = 0.15 * Math.sin(Math.PI * Math.min(1, (u - 0.1) / 0.9) ** 0.8) + 0.015; // a comb of barbs, longest in the middle, swept toward the tip
    for (const side of [-1, 1]) { const mid = V(V(p, s, side * len * 0.55), t, len * 0.3), tip = V(V(p, s, side * len), t, len * 0.85); tri(V(p, t, -0.009), V(p, t, 0.011), mid, 0.35, 0.35, 0.7); tri(V(mid, t, -0.009), V(mid, t, 0.009), tip, 0.7, 0.7, 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x120d08, roughness: 0.6, side: THREE.DoubleSide, transparent: true }); mat.userData.fades = true;
  return [-1, 1].map((sx) => {
    const a = new THREE.Group(); a.scale.set(sx * 0.62, 0.62, 0.62); const m = new THREE.Mesh(g, mat); m.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), tipMat); tip.position.copy(curve.getPoint(1)); a.add(m, tip); return a;
  });
}

/* ================================== KEEPERS ================================== */

/** a keeper's body. `paint` = its castUniforms; paint.uEye is the colour of the light it sees by */
function keeper(kind, body, paint, eyeLocal) {
  const { geo, rest, inverses, headY } = CAST[kind], rig = makeRig([{ geo, mat: body }], { rest, inverses });
  // eyeLocal is measured from 1.72 m, where every keeper's sight is reckoned from; coneLocal from its own neck
  return Object.assign(rig, { head: rig.bone.head, eye: { material: { color: paint.uEye.value } }, meshes: rig.skinned, bodyMeshes: rig.skinned, eyeLocal, coneLocal: 1.72 + eyeLocal - headY, kind });
}

/** Lamplighter: the patrolling keeper, a watchman whose head is a street lantern */
export const buildLamplighter = ({ body, paint }) => keeper('lamplighter', body, paint, 0.23);

/** Warden: the heavy keeper, a walking bell of brass and violet enamel. Its visor is too thin a slit to read
 *  across a room as paint, so it gets a light of its own */
export function buildWarden({ body, paint }) {
  const rig = keeper('warden', body, paint, 0.08), glow = new THREE.MeshBasicMaterial(); glow.color = paint.uEye.value;
  const slit = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.03, 14, 1, true, Math.PI - 0.72, 1.44), glow);
  slit.position.set(0, rig.coneLocal, -0.004); rig.head.add(slit);
  rig.meshes = [...rig.skinned, slit]; return rig;
}

/** Sentinel: one enormous eye on a pillar. It never walks, only turns */
export function buildSentinel({ body, paint }) {
  const [low, top] = CAST.sentinel.parts, root = new THREE.Group(), head = new THREE.Group(); head.position.y = 1.72;
  const post = new THREE.Mesh(low, body), eyeball = new THREE.Mesh(top, body); eyeball.position.y = -1.72;
  post.castShadow = eyeball.castShadow = true; head.add(eyeball); root.add(post, head);
  const meshes = [post, eyeball];
  return { root, head, eye: { material: { color: paint.uEye.value } }, meshes, bodyMeshes: meshes, eyeLocal: 0.46, kind: 'sentinel' };
}
