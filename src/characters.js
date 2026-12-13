import * as THREE from 'three';
import { ni, tint, merge, rbox, cyl, sph, bind, ABS, makeRig } from './models.js';

/*
 * The cast. All four share the procedural skeleton + gait in models.js (makeRig), so the walk, sneak,
 * scan, grope, startle and flail poses work for every one of them. Front is -z, the head bone sits at 1.72.
 *
 *   The Moth      the thief: a lanky silhouette cut out of the night sky, porcelain mask, feathered
 *                 antennae, an over-long comet-tail scarf. Visibly mutates with every law it carries.
 *   Lamplighter   patrolling keeper: brass rods and an enamel vase body; its head is a glass lantern and
 *                 the flame inside is its eye. Steal its Sight and the flame goes out.
 *   Warden        heavy keeper: a brass bell-cage on stubby legs with an orrery turning inside. Steal its
 *                 Gravity and the orrery spins out of control.
 *   Lens          sentinel: a lighthouse tripod with one huge lens. Steal its Sight and the glass clouds.
 */

const BRASS = 0xc9a24a, IRON = 0x2b2620, PORCELAIN = 0xf1ebdf, NIGHT = 0x0c0b16, MAGENTA = 0xd6337f;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

/** a cylinder from point a to point b (model space) */
function rod(a, b, r0, r1 = r0, seg = 8) {
  _a.set(...a); _b.set(...b);
  const len = _a.distanceTo(_b), g = ni(cyl(r1, r0, len, seg));
  _q.setFromUnitVectors(_up, _b.clone().sub(_a).normalize());
  g.applyQuaternion(_q); g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
  return g;
}
/** a tube along points (model space) */
function tube(pts, r, seg = 12) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return ni(new THREE.TubeGeometry(c, seg, r, 5, false));
}

export function glassMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xd6ecff, emissive: 0x223844, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.24, depthWrite: false, envMapIntensity: 2.2 });
}

/* ================================== THE MOTH ================================== */

/** night-sky body: dark, with stars that stay fixed on screen (a hole cut in the night), a magenta rim,
 *  and two mutation looks: uGlass (crystal limbs) and uGlitch (unstable: jitter + flicker) */
function nightMaterial() {
  const u = { uTime: { value: 0 }, uGlass: { value: 0 }, uGlitch: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.1, envMapIntensity: 0.6, transparent: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    const common = `#include <common>
uniform float uTime; uniform float uGlass; uniform float uGlitch;
float mhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float mnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mhash(i), mhash(i + vec2(1, 0)), f.x), mix(mhash(i + vec2(0, 1)), mhash(i + vec2(1, 1)), f.x), f.y); }`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', common).replace('#include <skinning_vertex>', `#include <skinning_vertex>
  if (uGlitch > 0.0) { float k = floor(uTime * 24.0); float band = step(0.82, mhash(vec2(k, floor(transformed.y * 9.0))));
    transformed.x += (mhash(vec2(k, transformed.y)) - 0.5) * 0.14 * band * uGlitch; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', common).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 V = normalize(vViewPosition), N = normalize(normal);
    float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.5);
    float night = step(diffuseColor.r + diffuseColor.g + diffuseColor.b, 0.35); // only the dark cloth holds stars
    vec2 sp = gl_FragCoord.xy * 0.22 + vec2(uTime * 0.6, uTime * 0.25);
    vec2 cell = floor(sp), f = fract(sp) - 0.5;
    float h = mhash(cell);
    vec2 o = vec2(mhash(cell + 1.7), mhash(cell + 3.1)) - 0.5;
    float star = step(0.72, h) * smoothstep(0.16, 0.0, length(f - o * 0.6)) * (0.55 + 0.45 * sin(uTime * 3.0 + h * 40.0));
    vec2 sp2 = gl_FragCoord.xy * 0.012 + vec2(uTime * 0.15, 0.0);
    float neb = smoothstep(0.45, 0.95, mnoise(sp2) * 0.6 + mnoise(sp2 * 2.3) * 0.4);
    vec3 starCol = mix(vec3(1.0, 0.92, 1.0), vec3(1.0, 0.8, 0.35), uGlass);
    vec3 rim = mix(vec3(0.55, 0.16, 0.5), vec3(1.0, 0.62, 0.15), uGlass);
    totalEmissiveRadiance += night * (starCol * star * 3.0 + vec3(0.25, 0.07, 0.38) * neb * 0.6);
    totalEmissiveRadiance += rim * fres * (0.55 + uGlass * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.38, 0.12), uGlass * night * 0.5);
    diffuseColor.a *= 1.0 - uGlass * 0.45 * (1.0 - fres);
    if (uGlitch > 0.0) totalEmissiveRadiance += vec3(1.0, 0.3, 0.9) * uGlitch * step(0.93, mhash(vec2(floor(uTime * 30.0), floor(gl_FragCoord.y * 0.1)))) * 2.0;
  }`);
  };
  mat.userData.u = u;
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
    const c0 = new THREE.Color(MAGENTA).convertSRGBToLinear(), c1 = new THREE.Color(0x6b2cff).convertSRGBToLinear(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.copy(c0).lerp(c1, i / (n - 1));
      for (let k = 0; k < 2; k++) col.set([c.r, c.g, c.b], (i * 2 + k) * 3);
      if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geo.setIndex(idx);
    this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x7a1050, emissiveIntensity: 0.9, roughness: 0.6, side: THREE.DoubleSide, transparent: true });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.gravity = new THREE.Vector3(0, -9, 0);
    this._s = new THREE.Vector3(); this._d = new THREE.Vector3();
  }
  /** anchor: world point at the back of the neck; right: the body's right vector; lift 0..1 makes it float */
  update(dt, anchor, right, lift = 0, gdir = 1) {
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
    const pos = this.geo.attributes.position.array;
    for (let i = 0; i < n; i++) {
      const w = 0.11 * (1 - i / n) + 0.04;
      const s = this._s.copy(right).multiplyScalar(w);
      pos.set([p[i].x - s.x, p[i].y - s.y, p[i].z - s.z, p[i].x + s.x, p[i].y + s.y, p[i].z + s.z], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
  reset() { this.init = false; }
}

export function buildMoth({ glowMat }) {
  const A = ABS, night = [], trim = [];
  const N = (geo, bone, col = NIGHT) => night.push(bind(tint(ni(geo), col), bone));
  const T = (geo, bone, col) => trim.push(bind(tint(ni(geo), col), bone));
  // legs: long, thin, tapering to pointed slippers
  for (const s of ['L', 'R']) {
    const th = A['thigh' + s], sh = A['shin' + s];
    N(cyl(0.1, 0.07, 0.45, 10).translate(th[0], th[1] - 0.22, 0), 'thigh' + s);
    N(cyl(0.075, 0.038, 0.43, 10).translate(sh[0], sh[1] - 0.21, 0), 'shin' + s);
    N(cyl(0.0, 0.05, 0.27, 8).rotateX(-Math.PI / 2).scale(0.8, 0.55, 1).translate(sh[0], 0.05, -0.08), 'shin' + s);
    T(new THREE.TorusGeometry(0.036, 0.01, 5, 12).rotateX(Math.PI / 2).translate(sh[0], 0.1, -0.01), 'shin' + s, BRASS); // ankle ring
  }
  // hips + belt
  N(rbox(0.25, 0.2, 0.17, 0.07).translate(0, A.hips[1] + 0.0, 0), 'hips');
  T(new THREE.TorusGeometry(0.125, 0.016, 6, 18).rotateX(Math.PI / 2).scale(1, 1, 0.72).translate(0, A.hips[1] + 0.08, 0), 'hips', MAGENTA);
  T(sph(0.026, 8, 6).translate(0.06, A.hips[1] + 0.08, -0.09), 'hips', BRASS);
  // a ragged night-cloth tunic hem: hangs from the hips, jagged moth-wing edge
  {
    const g = new THREE.CylinderGeometry(0.15, 0.25, 0.36, 18, 2, true), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const y = pa.getY(i);
      if (y < -0.17) { const a = Math.atan2(pa.getZ(i), pa.getX(i)); pa.setY(i, y - 0.08 * Math.abs(Math.sin(a * 4.5))); }
    }
    g.computeVertexNormals();
    N(g.scale(1, 1, 0.78).translate(0, A.hips[1] - 0.1, 0), 'hips');
  }
  // torso: narrow waist, wide hunched shoulders
  N(cyl(0.125, 0.115, 0.34, 10).scale(1, 1, 0.72).translate(0, A.spine[1] + 0.03, 0), 'spine');
  N(cyl(0.21, 0.12, 0.36, 12).scale(1, 1, 0.62).translate(0, A.chest[1] + 0.06, 0.01), 'chest');
  N(cyl(0.045, 0.06, 0.12, 8).translate(0, A.chest[1] + 0.26, 0.01), 'chest'); // neck
  // arms: long and thin, hands end in pointed fingers
  for (const s of ['L', 'R']) {
    const ar = A['arm' + s], fo = A['fore' + s];
    N(sph(0.085, 10, 8).translate(ar[0], ar[1], 0), 'arm' + s);
    N(cyl(0.066, 0.05, 0.3, 8).translate(ar[0], ar[1] - 0.15, 0), 'arm' + s);
    N(cyl(0.052, 0.07, 0.28, 8).translate(fo[0], fo[1] - 0.14, 0), 'fore' + s); // flared sleeve
    for (const dx of [-0.018, 0, 0.018]) N(cyl(0.0, 0.016, 0.15, 5).rotateX(Math.PI).translate(fo[0] + dx, fo[1] - 0.35, -0.01), 'fore' + s);
    T(new THREE.TorusGeometry(0.036, 0.009, 5, 12).rotateX(Math.PI / 2).translate(fo[0], fo[1] - 0.26, 0), 'fore' + s, BRASS); // bracelet
  }
  // head: a night-cloth hood with a swept-back point, and the porcelain mask
  const hy = A.head[1];
  N(sph(0.152, 14, 10).scale(0.9, 1.16, 1.02).translate(0, hy + 0.05, 0.01), 'head');
  T(new THREE.SphereGeometry(0.158, 18, 12, Math.PI * 1.12, Math.PI * 0.76, Math.PI * 0.16, Math.PI * 0.66).scale(0.9, 1.22, 0.82).translate(0, hy + 0.045, -0.012), 'head', PORCELAIN);
  for (const sx of [-1, 1]) N(sph(0.031, 10, 8).scale(1.35, 0.8, 0.5).rotateZ(sx * -0.35).translate(sx * 0.056, hy + 0.08, -0.137), 'head'); // eye sockets
  T(new THREE.TorusGeometry(0.052, 0.0065, 4, 14, Math.PI * 0.72).rotateZ(Math.PI * 1.14 - 0.18).translate(0.008, hy + 0.012, -0.136), 'head', 0x24182e); // sly smile
  T(sph(0.012, 6, 5).translate(0.052, hy + 0.026, -0.138), 'head', 0x24182e); // smile dimple
  // antennae: feathered brass, swept back
  for (const sx of [-1, 1]) {
    const pts = [[sx * 0.045, hy + 0.17, -0.07], [sx * 0.1, hy + 0.31, -0.03], [sx * 0.19, hy + 0.38, 0.08], [sx * 0.25, hy + 0.33, 0.2]];
    T(tube(pts, 0.007, 10), 'head', BRASS);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    for (let i = 2; i < 9; i++) {
      const u = i / 9, p = curve.getPoint(u), tg = curve.getTangent(u), len = 0.07 * Math.sin(u * Math.PI) + 0.02;
      for (const side of [-1, 1]) {
        const g = ni(rbox(0.006, len, 0.022, 0.002)).translate(0, len / 2, 0);
        g.applyQuaternion(_q.setFromUnitVectors(_up, new THREE.Vector3(side * 0.9, 0.35, 0).add(tg.clone().multiplyScalar(0.6)).normalize()));
        g.translate(p.x, p.y, p.z); T(g, 'head', 0xe7c97a);
      }
    }
  }
  // a moth's fluffy ruff around the neck and shoulders, and the knot of the scarf
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 0.15 + (i % 2) * 0.025;
    T(sph(0.07 - (i % 2) * 0.012, 8, 6).scale(1, 0.8, 1).translate(Math.cos(a) * r, A.chest[1] + 0.2 - (i % 2) * 0.03, Math.sin(a) * r * 0.75), 'chest', i % 2 ? 0xd9cdb8 : 0xece3d2);
  }
  T(sph(0.05, 8, 6).translate(0, A.chest[1] + 0.21, 0.15), 'chest', MAGENTA);
  for (const sx of [-1, 1]) N(sph(0.085, 10, 8).scale(1.15, 0.85, 1).translate(sx * 0.2, A.chest[1] + 0.16, 0.01), 'chest'); // shoulder pads

  const bodyMat = nightMaterial();
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.4, transparent: true });
  const rig = makeRig([{ parts: night, mat: bodyMat }, { parts: trim, mat: trimMat }]);
  const { bone } = rig, head = bone.head;

  // lantern-eyes, antenna tips, extra sight-eyes and the gravity moons
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe9b0 });
  const eyes = [-1, 1].map((sx) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), eyeMat); e.position.set(sx * 0.056, 0.08, -0.15); head.add(e); return e; });
  const tips = [-1, 1].map((sx) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), glowMat); e.position.set(sx * 0.25, 0.33, 0.2); head.add(e); return e; });
  const sightMat = new THREE.MeshBasicMaterial({ color: 0x5ff4ff });
  const extra = [[-0.1, 0.15], [0.1, 0.15], [-0.03, 0.17], [0.03, 0.17], [-0.11, 0.02], [0.11, 0.02]].map(([x, y]) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), sightMat); e.position.set(x, y, -0.138 + Math.abs(x) * 0.3); e.scale.setScalar(0.001); head.add(e); return e;
  });
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xb98cff });
  const orbit = new THREE.Group(); orbit.position.y = 1.35; rig.root.add(orbit);
  const moons = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.045 + i * 0.012, 10, 8), moonMat); m.visible = false; orbit.add(m); return m; });

  const wings = buildWings(bodyMat, trimMat);
  wings.forEach((w) => bone.cape.add(w));
  const meshes = []; rig.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  let t = 0, glass = 0, glitch = 0, sight = 0, blaze = 0, open = 0;
  return Object.assign(rig, {
    head, eye: eyes[0], eyes, pendant: null, meshes, bodyMeshes: rig.skinned, bodyMat, trimMat, kind: 'moth',
    /** visible mutation: state = { g, s, v } laws held of each kind, unstable (3 held), xray (Second sight on) */
    mutate(dt, st) {
      t += dt;
      const k = Math.min(1, dt * 5);
      glass += ((st.s > 0 ? 1 : 0) - glass) * k; glitch += ((st.unstable ? 1 : 0) - glitch) * k;
      sight += ((st.v > 0 ? 1 : 0) - sight) * k; blaze += ((st.xray ? 1 : 0) - blaze) * k;
      const u = bodyMat.userData.u; u.uTime.value = t; u.uGlass.value = glass; u.uGlitch.value = glitch;
      extra.forEach((e, i) => e.scale.setScalar(Math.max(0.001, sight * (0.8 + 0.3 * Math.sin(t * 4 + i)) * (i < 2 + st.v * 2 ? 1 : 0.001) + blaze * 0.6)));
      eyes.forEach((e) => e.scale.setScalar(1 + blaze * 0.9));
      eyeMat.color.setHex(blaze > 0.5 ? 0xbffcff : 0xffe9b0);
      open += ((st.open || 0) - open) * Math.min(1, dt * 6);
      wings.forEach((w, i) => {
        const sx = i ? 1 : -1, flap = Math.sin(t * 9) * 0.12 * open;
        w.rotation.set(0.2 - open * 0.2, -sx * (0.6 - open * 0.6 + flap), sx * (-0.1 + open * 0.4));
      });
      moons.forEach((m, i) => {
        m.visible = i < st.g;
        const a = t * (1.6 - i * 0.3) + i * 2.1, r = 0.42 + i * 0.09;
        m.position.set(Math.cos(a) * r, Math.sin(t * 1.3 + i) * 0.25 + i * 0.12, Math.sin(a) * r);
      });
    },
  });
}

/** a pair of moth wings (forewing + hindwing in one shape) with eyespots; hinge at the shoulder blades */
function buildWings(bodyMat, trimMat) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(0.18, 0.12, 0.5, 0.08, 0.6, -0.1);   // leading edge out to the tip
  sh.bezierCurveTo(0.62, -0.25, 0.42, -0.3, 0.34, -0.33); // forewing trailing edge
  sh.bezierCurveTo(0.42, -0.5, 0.3, -0.72, 0.16, -0.78);  // hindwing lobe, swallow-tail
  sh.bezierCurveTo(0.1, -0.6, 0.03, -0.4, 0, -0.3);
  sh.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false, curveSegments: 10 });
  geo.translate(0, 0, -0.006);
  tint(geo, NIGHT);
  const spot = merge([
    tint(ni(new THREE.CircleGeometry(0.07, 18)).translate(0.38, -0.12, 0.008), PORCELAIN),
    tint(ni(new THREE.CircleGeometry(0.042, 16)).translate(0.38, -0.12, 0.009), MAGENTA),
    tint(ni(new THREE.CircleGeometry(0.018, 10)).translate(0.385, -0.115, 0.01), 0x0c0b16),
    tint(ni(new THREE.CircleGeometry(0.035, 12)).translate(0.19, -0.55, 0.008), PORCELAIN),
    tint(ni(new THREE.CircleGeometry(0.02, 10)).translate(0.19, -0.55, 0.009), BRASS),
  ]);
  return [-1, 1].map((sx) => {
    const g = new THREE.Group();
    const w = new THREE.Mesh(geo, bodyMat), sp = new THREE.Mesh(spot, trimMat);
    w.castShadow = true; g.add(w, sp);
    if (sx < 0) g.scale.x = -1;
    g.position.set(sx * 0.05, -0.02, -0.02);
    return g;
  });
}

/* ================================== KEEPERS ================================== */

function keeperParts() {
  const parts = [];
  return { parts, P: (geo, bone, col) => parts.push(bind(tint(ni(geo), col), bone)) };
}

/** Lamplighter: the patrolling keeper. eye = the flame in its lantern head. */
export function buildLamplighter({ coat, materialFor }) {
  const A = ABS, { parts, P } = keeperParts(), enamel = coat;
  for (const s of ['L', 'R']) {
    const th = A['thigh' + s], sh = A['shin' + s], x = th[0];
    P(rod([x, th[1], 0], [x, sh[1], 0], 0.034, 0.03), 'thigh' + s, IRON);
    P(rod([x, sh[1], 0], [x, 0.08, 0], 0.03, 0.026), 'shin' + s, IRON);
    P(sph(0.058, 10, 8).translate(x, sh[1], 0), 'shin' + s, BRASS);
    P(sph(0.06, 10, 8).translate(x, th[1], 0), 'thigh' + s, BRASS);
    P(rbox(0.15, 0.06, 0.3, 0.025).translate(x, 0.03, -0.05), 'shin' + s, BRASS);
    P(sph(0.04, 8, 6).translate(x, 0.08, 0), 'shin' + s, IRON);
  }
  P(cyl(0.15, 0.17, 0.11, 14).translate(0, A.hips[1], 0), 'hips', BRASS);
  for (const sx of [-1, 1]) P(rbox(0.11, 0.42, 0.025, 0.01).rotateX(0.18).translate(sx * 0.08, A.hips[1] - 0.2, 0.15), 'hips', enamel); // coat tails
  const prof = [[0.12, 0], [0.15, 0.08], [0.21, 0.28], [0.27, 0.47], [0.25, 0.55], [0.12, 0.62], [0.06, 0.66]].map(([r, y]) => new THREE.Vector2(r, y));
  P(new THREE.LatheGeometry(prof, 14).scale(1, 1, 0.8).translate(0, A.hips[1] + 0.06, 0), 'chest', enamel);
  P(new THREE.TorusGeometry(0.165, 0.016, 6, 18).rotateX(Math.PI / 2).scale(1, 0.8, 1).translate(0, A.hips[1] + 0.2, 0), 'spine', BRASS);
  P(new THREE.TorusGeometry(0.262, 0.018, 6, 20).rotateX(Math.PI / 2).scale(1, 0.8, 1).translate(0, A.hips[1] + 0.52, 0), 'chest', BRASS);
  P(cyl(0.035, 0.03, 0.4, 6).rotateZ(0.9).translate(0, A.chest[1] + 0.03, -0.2), 'chest', BRASS); // sash rod
  for (const s of ['L', 'R']) {
    const ar = A['arm' + s], fo = A['fore' + s], x = ar[0] * 1.08;
    P(sph(0.07, 10, 8).translate(x, ar[1], 0), 'arm' + s, BRASS);
    P(rod([x, ar[1], 0], [x, fo[1], 0], 0.028), 'arm' + s, IRON);
    P(sph(0.045, 8, 6).translate(x, fo[1], 0), 'fore' + s, BRASS);
    P(rod([x, fo[1], 0], [x, fo[1] - 0.27, 0], 0.025), 'fore' + s, IRON);
    P(rbox(0.065, 0.08, 0.065, 0.02).translate(x, fo[1] - 0.31, 0), 'fore' + s, BRASS);
    for (const dz of [-0.025, 0.025]) P(cyl(0.0, 0.014, 0.09, 5).rotateX(Math.PI).translate(x, fo[1] - 0.39, dz), 'fore' + s, IRON);
  }
  const hy = A.head[1];
  P(cyl(0.03, 0.03, 0.1, 6).translate(0, hy - 0.03, 0), 'head', IRON);
  P(cyl(0.14, 0.17, 0.07, 14).translate(0, hy + 0.04, 0), 'head', BRASS);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; P(cyl(0.013, 0.013, 0.34, 5).translate(Math.cos(a) * 0.135, hy + 0.24, Math.sin(a) * 0.135), 'head', BRASS); }
  P(cyl(0.025, 0.17, 0.15, 14).translate(0, hy + 0.48, 0), 'head', BRASS);
  P(new THREE.TorusGeometry(0.038, 0.011, 5, 10).translate(0, hy + 0.6, 0), 'head', BRASS);

  const body = materialFor('body');
  const rig = makeRig([{ parts, mat: body }]);
  const head = rig.bone.head;
  const glassM = glassMaterial();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.34, 14, 1, true), glassM); glass.position.y = 0.24; glass.renderOrder = 3; head.add(glass);
  const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), materialFor('glow')); eye.scale.set(1.0, 2.0, 1.0); eye.position.y = 0.23; head.add(eye);
  const meshes = []; rig.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const base = rig.animate.bind(rig); let t = 0;
  rig.animate = (dt, speed, air, o = {}) => { base(dt, speed, air, o); t += dt; eye.rotation.y = t * 2; eye.scale.y = 2.0 + Math.sin(t * 13) * 0.18; };
  return Object.assign(rig, { head, eye, meshes, bodyMeshes: rig.skinned, eyeLocal: 0.23, kind: 'lamplighter' });
}

/** Warden: the heavy keeper. A brass bell-cage with an orrery inside. */
export function buildWarden({ coat, materialFor }) {
  const A = ABS, { parts, P } = keeperParts(), enamel = coat;
  for (const s of ['L', 'R']) {
    const th = A['thigh' + s], sh = A['shin' + s], x = th[0] * 1.3;
    P(cyl(0.075, 0.065, 0.44, 10).translate(x, th[1] - 0.22, 0), 'thigh' + s, IRON);
    P(cyl(0.068, 0.085, 0.42, 10).translate(x, sh[1] - 0.21, 0), 'shin' + s, IRON);
    P(rbox(0.21, 0.1, 0.34, 0.04).translate(x, 0.05, -0.05), 'shin' + s, BRASS);
    P(sph(0.075, 10, 8).translate(x, sh[1], -0.02), 'shin' + s, BRASS);
  }
  // the bell cage: ribs from the shoulders flaring out to a wide hem
  const RIBS = 10, top = 1.5, hem = 0.72;
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    P(tube([[ca * 0.2, top, sa * 0.2], [ca * 0.33, 1.12, sa * 0.33], [ca * 0.46, hem, sa * 0.46]], 0.018, 6), 'spine', BRASS);
  }
  P(new THREE.TorusGeometry(0.47, 0.04, 6, 26).rotateX(Math.PI / 2).translate(0, hem, 0), 'spine', BRASS);
  P(new THREE.TorusGeometry(0.335, 0.022, 6, 22).rotateX(Math.PI / 2).translate(0, 1.12, 0), 'spine', BRASS);
  P(new THREE.SphereGeometry(0.25, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, top - 0.02, 0), 'chest', enamel);
  P(new THREE.TorusGeometry(0.24, 0.03, 6, 20).rotateX(Math.PI / 2).translate(0, top, 0), 'chest', BRASS);
  for (const s of ['L', 'R']) {
    const ar = A['arm' + s], fo = A['fore' + s], x = ar[0] * 1.15;
    P(sph(0.1, 10, 8).translate(x, ar[1], 0), 'arm' + s, BRASS);
    P(cyl(0.06, 0.05, 0.29, 8).translate(x, ar[1] - 0.15, 0), 'arm' + s, enamel);
    P(cyl(0.07, 0.085, 0.26, 8).translate(x, fo[1] - 0.13, 0), 'fore' + s, BRASS);
    P(rbox(0.13, 0.13, 0.13, 0.04).translate(x, fo[1] - 0.32, 0), 'fore' + s, IRON);
  }
  const hy = A.head[1];
  P(cyl(0.05, 0.06, 0.12, 8).translate(0, hy - 0.06, 0), 'head', IRON);
  P(sph(0.15, 14, 10).scale(1, 0.9, 1).translate(0, hy + 0.07, 0), 'head', BRASS);
  P(rbox(0.2, 0.06, 0.06, 0.02).translate(0, hy + 0.08, -0.12), 'head', IRON); // visor band
  P(cyl(0.012, 0.012, 0.2, 5).translate(0, hy + 0.27, 0), 'head', BRASS);

  const body = materialFor('body');
  const rig = makeRig([{ parts, mat: body }]);
  const head = rig.bone.head;
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.02), materialFor('glow')); eye.position.set(0, 0.08, -0.152); head.add(eye);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eye.material); lamp.position.y = 0.38; head.add(lamp);
  // the orrery, turning inside the cage
  const orb = new THREE.Group(); orb.position.y = 1.05 - 1.15; rig.bone.spine.add(orb);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xb98cff });
  orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), coreMat));
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xe0b85a, metalness: 0.9, roughness: 0.3 });
  const rings = [0.2, 0.29].map((r, i) => {
    const g = new THREE.Group(); g.rotation.x = 0.4 + i * 0.5; g.rotation.z = i * 0.7;
    g.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 5, 32), ringMat));
    const pl = new THREE.Mesh(new THREE.SphereGeometry(0.028 + i * 0.01, 8, 6), i ? new THREE.MeshBasicMaterial({ color: 0x5ff4ff }) : coreMat); pl.position.x = r; g.add(pl);
    orb.add(g); return g;
  });
  const meshes = []; rig.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const base = rig.animate.bind(rig); let spin = 0;
  rig.animate = (dt, speed, air, o = {}) => {
    base(dt, speed, air, o);
    spin += ((o.spin ? 9 : 1) - spin) * Math.min(1, dt * 2);
    rings[0].rotation.y += dt * 1.3 * spin; rings[1].rotation.y -= dt * 0.8 * spin;
    rings[0].rotation.x += dt * 0.2 * (spin - 1); orb.rotation.y += dt * 0.3 * spin;
  };
  return Object.assign(rig, { head, eye, meshes, bodyMeshes: rig.skinned, eyeLocal: 0.08, kind: 'warden' });
}

/** Lens: the sentinel. A lighthouse tripod; its head is one huge lens. */
export function buildLens({ coat, materialFor }) {
  const root = new THREE.Group(), body = materialFor('body');
  const g = [];
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5; g.push(tint(rod([Math.cos(a) * 0.72, 0.02, Math.sin(a) * 0.72], [0, 1.15, 0], 0.035, 0.05), IRON), tint(ni(sph(0.07, 8, 6)).translate(Math.cos(a) * 0.72, 0.04, Math.sin(a) * 0.72), BRASS)); }
  g.push(tint(ni(cyl(0.09, 0.14, 0.9, 12)).translate(0, 1.2, 0), coat));
  g.push(tint(ni(new THREE.TorusGeometry(0.16, 0.035, 6, 18)).rotateX(Math.PI / 2).translate(0, 1.15, 0), BRASS));
  g.push(tint(ni(cyl(0.2, 0.16, 0.1, 14)).translate(0, 1.66, 0), BRASS));
  const bodyMesh = new THREE.Mesh(merge(g.map(ni)), body); bodyMesh.castShadow = true;
  const head = new THREE.Group(); head.position.y = 1.72;
  const hg = [
    tint(ni(new THREE.TorusGeometry(0.38, 0.075, 10, 32)).translate(0, 0.46, -0.06), BRASS),
    tint(ni(new THREE.CylinderGeometry(0.42, 0.36, 0.22, 24, 1, true)).rotateX(Math.PI / 2).translate(0, 0.46, 0.06), coat),
    tint(ni(sph(0.33, 16, 10)).scale(1, 1, 0.6).translate(0, 0.46, 0.2), coat),
    tint(ni(cyl(0.02, 0.02, 0.35, 6)).translate(0, 0.98, 0.1), BRASS), tint(ni(sph(0.05, 8, 6)).translate(0, 1.16, 0.1), BRASS),
  ];
  for (const sx of [-1, 1]) hg.push(tint(ni(rbox(0.04, 0.46, 0.3, 0.01)).rotateZ(sx * -0.22).translate(sx * 0.43, 0.48, 0.12), BRASS));
  const headMesh = new THREE.Mesh(merge(hg.map(ni)), body); headMesh.castShadow = true; head.add(headMesh);
  const glassM = glassMaterial(); glassM.opacity = 0.3;
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 28).rotateX(Math.PI / 2), glassM); glass.position.set(0, 0.46, -0.07); glass.renderOrder = 3; head.add(glass);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10), materialFor('glow')); eye.scale.z = 0.35; eye.position.set(0, 0.46, -0.03); head.add(eye);
  root.add(bodyMesh, head);
  const meshes = [bodyMesh, headMesh];
  return {
    root, head, eye, meshes, bodyMeshes: meshes, eyeY: 1.72 + 0.46, eyeLocal: 0.46, kind: 'lens',
    /** robbed of Sight: the lens clouds over */
    setBlind(b) { glassM.opacity = b ? 0.85 : 0.3; glassM.color.setHex(b ? 0x8a8f98 : 0xd6ecff); glassM.roughness = b ? 0.9 : 0.04; },
  };
}
