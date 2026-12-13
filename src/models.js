import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* All geometry is built from primitives and merged, so every object is 1-3 draw calls. */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export const ni = (g) => (g.index ? g.toNonIndexed() : g);
export function at(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  g = ni(g);
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  _m.compose(_p, _q, _s); g.applyMatrix4(_m); return g;
}
export function tint(g, hex) {
  const c = new THREE.Color(hex).convertSRGBToLinear(), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const merge = (list) => mergeGeometries(list, false);
export const rbox = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001));
export const cyl = (rt, rb, h, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);
export const sph = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);

/** world-scale box-projected UVs (per triangle, dominant axis) so textures never stretch on big faces */
export function boxUV(g, scale = 0.5) {
  g = ni(g);
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2);
    const ax = Math.abs(e1.x), ay = Math.abs(e1.y), az = Math.abs(e1.z);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      let u, w;
      if (ax >= ay && ax >= az) { u = v.z; w = v.y; } else if (ay >= az) { u = v.x; w = v.z; } else { u = v.x; w = v.y; }
      uv[(i + k) * 2] = u * scale; uv[(i + k) * 2 + 1] = w * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/* ----------------------------- lawful props: { materialKey: geometry } ----------------------------- */
export const PROPS = {
  crate([w, h, d]) {
    const parts = [rbox(w, h, d, 0.07)];
    for (const y of [-h * 0.3, h * 0.3]) parts.push(rbox(w + 0.06, 0.15, d + 0.06, 0.04).translate(0, y, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(rbox(0.13, h + 0.04, 0.13, 0.03).translate(sx * (w / 2), 0, sz * (d / 2)));
    return { brass: merge(parts.map(ni)) };
  },
  block([w, h, d]) {
    const body = merge([rbox(w, h, d, 0.12), rbox(w + 0.04, 0.12, d + 0.04, 0.03).translate(0, h * 0.28, 0), rbox(w + 0.04, 0.12, d + 0.04, 0.03).translate(0, -h * 0.28, 0)].map(ni));
    return { marble: body };
  },
  pillar([w, h, d]) {
    const y0 = -h / 2;
    const shaft = ni(cyl(w * 0.36, w * 0.4, h - 1.5, 14)).translate(0, 0, 0); shaft.computeVertexNormals();
    const parts = [
      rbox(w, 0.5, d, 0.05).translate(0, y0 + 0.25, 0), cyl(w * 0.46, w * 0.48, 0.22, 14).translate(0, y0 + 0.61, 0),
      shaft, cyl(w * 0.46, w * 0.42, 0.22, 14).translate(0, h / 2 - 0.61, 0), rbox(w, 0.5, d, 0.05).translate(0, h / 2 - 0.25, 0),
    ];
    return { marble: merge(parts.map(ni)) };
  },
  wallslab([w, h, d]) {
    return { marble: merge([rbox(w, h, d, 0.06), rbox(w + 0.12, 0.14, d + 0.12, 0.03).translate(0, h / 2, 0), rbox(w + 0.12, 0.14, d + 0.12, 0.03).translate(0, -h / 2 + 0.07, 0)].map(ni)) };
  },
  door([w, h, d]) {
    const z = d / 2 + 0.04, parts = [rbox(w, h, d, 0.08)];
    parts.push(rbox(w, 0.3, d + 0.16, 0.04).translate(0, h / 2 - 0.15, 0), rbox(w, 0.3, d + 0.16, 0.04).translate(0, -h / 2 + 0.15, 0));
    parts.push(rbox(0.3, h, d + 0.16, 0.04).translate(-w / 2 + 0.15, 0, 0), rbox(0.3, h, d + 0.16, 0.04).translate(w / 2 - 0.15, 0, 0));
    for (const sz of [-1, 1]) {
      parts.push(new THREE.TorusGeometry(1.35, 0.14, 8, 28).translate(0, 0, sz * z), cyl(0.3, 0.3, 0.3, 14).rotateX(Math.PI / 2).translate(0, 0, sz * (z + 0.08)));
      for (let i = 0; i < 6; i++) parts.push(rbox(0.12, 2.7, 0.12, 0.02).rotateZ((i / 6) * Math.PI).translate(0, 0, sz * z));
    }
    return { brass: merge(parts.map(ni)) };
  },
  gate([w, h, d]) {
    const parts = [rbox(w, h, d * 0.6, 0.05), rbox(w, 0.3, d + 0.2, 0.04).translate(0, h / 2 - 0.15, 0), rbox(w, 0.3, d + 0.2, 0.04).translate(0, -h / 2 + 0.15, 0)];
    for (let x = -w / 2 + 1; x < w / 2; x += 2) parts.push(rbox(0.32, h, d + 0.2, 0.05).translate(x, 0, 0));
    return { brass: merge(parts.map(ni)) };
  },
  panel([w, h, d]) {
    return { brass: merge([rbox(w, h, d, 0.1), rbox(w - 0.5, 0.05, d - 0.5, 0.02).translate(0, h / 2, 0)].map(ni)) };
  },
};

/* ----------------------------- humanoids ----------------------------- */
/**
 * Builds a figure with swinging limbs. Parts carry vertex colours so each limb is ONE mesh.
 * `materialFor(role)` supplies a material per role ('body' | 'glow').
 */
/* ----------------------------- skinned humanoids -----------------------------
 * Every figure is ONE SkinnedMesh (one draw call): primitive parts are merged, each rigidly bound to a bone.
 * Glow parts (eyes, visor, pendant, lantern) are small plain meshes parented to bones.
 * `materialFor(role)` supplies 'body' (vertex-coloured; skinning is automatic) and 'glow' materials.
 * Front is -z. The head bone sits at y 1.72 (guards turn it to look; their vision cone hangs off it).
 */
export const BONES = ['root', 'hips', 'spine', 'chest', 'head', 'thighL', 'shinL', 'thighR', 'shinR', 'armL', 'foreL', 'armR', 'foreR', 'cape'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const REST = { // [parent, x, y, z] (local offsets)
  root: [null, 0, 0, 0], hips: ['root', 0, 0.95, 0], spine: ['hips', 0, 0.2, 0], chest: ['spine', 0, 0.27, 0], head: ['chest', 0, 0.3, 0],
  thighL: ['hips', -0.11, -0.04, 0], shinL: ['thighL', 0, -0.43, 0], thighR: ['hips', 0.11, -0.04, 0], shinR: ['thighR', 0, -0.43, 0],
  armL: ['chest', -0.25, 0.16, 0], foreL: ['armL', 0, -0.29, 0], armR: ['chest', 0.25, 0.16, 0], foreR: ['armR', 0, -0.29, 0],
  cape: ['chest', 0, 0.17, 0.15],
};
// absolute rest position of each bone (for authoring parts in model space)
export const ABS = {};
for (const n of BONES) { const [p, x, y, z] = REST[n]; const o = p ? ABS[p] : [0, 0, 0]; ABS[n] = [o[0] + x, o[1] + y, o[2] + z]; }

export function bind(g, bone) {
  const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = B[bone]; sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

export function buildHumanoid({ kind = 'thief', coat, trim = 0xc89b3c, skin = 0xd8bf9f, dark = 0x17181e, accent = 0x9b5cff, materialFor }) {
  const guard = kind === 'guard';
  coat = coat ?? (guard ? 0x4f7fa8 : 0x5b6894);
  const cloth = guard ? coat : 0x5b6894, under = guard ? 0x2c2f3a : 0x434a68, leather = 0x7a4c2c;
  const parts = [];
  // part(geometry, bone, colour) — geometry authored in model space (rest pose)
  const P = (geo, bone, col) => parts.push(bind(tint(ni(geo), col), bone));
  const A = ABS;

  // --- legs: tapered thigh + shin, knee cap, boot ---
  for (const s of ['L', 'R']) {
    const th = A['thigh' + s], sh = A['shin' + s];
    P(cyl(0.1, 0.085, 0.44, 10).translate(th[0], th[1] - 0.21, 0), 'thigh' + s, guard ? under : cloth);
    P(cyl(0.08, 0.062, 0.4, 10).translate(sh[0], sh[1] - 0.2, 0), 'shin' + s, guard ? under : cloth);
    P(sph(0.07, 8, 6).scale(1, 0.8, 0.8).translate(sh[0], sh[1] + 0.01, -0.04), 'shin' + s, guard ? trim : under);
    const boot = guard ? rbox(0.17, 0.2, 0.32, 0.05) : rbox(0.14, 0.15, 0.28, 0.05);
    P(boot.translate(sh[0], sh[1] - 0.43, -0.05), 'shin' + s, guard ? dark : leather);
    if (guard) P(cyl(0.085, 0.085, 0.06, 10).translate(sh[0], sh[1] - 0.3, 0), 'shin' + s, trim); // boot cuff
  }
  // --- pelvis / belt ---
  const hp = A.hips;
  P(rbox(0.36, 0.2, 0.24, 0.06).translate(0, hp[1] - 0.02, 0), 'hips', guard ? coat : cloth);
  P(rbox(0.39, 0.07, 0.27, 0.025).translate(0, hp[1] + 0.07, 0), 'hips', guard ? dark : leather);
  P(rbox(0.07, 0.06, 0.03, 0.01).translate(0, hp[1] + 0.07, -0.14), 'hips', trim); // buckle
  if (guard) { // long coat skirt, split front
    for (const s of [-1, 1]) P(cyl(0.13, 0.2, 0.5, 8, 1).scale(1, 1, 1.1).translate(s * 0.1, hp[1] - 0.3, 0.02), 'hips', coat);
  } else { // loot satchel on the hip
    P(rbox(0.2, 0.2, 0.1, 0.04).translate(0.2, hp[1] - 0.04, 0.08), 'hips', leather);
    P(rbox(0.21, 0.05, 0.11, 0.02).translate(0.2, hp[1] + 0.04, 0.08), 'hips', trim);
  }
  // --- torso ---
  const sp = A.spine, ch = A.chest;
  P(cyl(0.17, 0.16, 0.26, 10).scale(1.1, 1, 0.75).translate(0, sp[1] + 0.12, 0), 'spine', guard ? coat : cloth);
  P(rbox(guard ? 0.5 : 0.44, 0.34, 0.27, 0.09).translate(0, ch[1] + 0.06, 0), 'chest', guard ? coat : cloth);
  if (guard) {
    P(rbox(0.06, 0.4, 0.02, 0.01).rotateZ(0.6).translate(0, ch[1] + 0.02, -0.145), 'chest', trim);   // sash
    for (const y of [-0.08, 0.02, 0.12]) P(sph(0.022, 6, 4).translate(-0.07, ch[1] + y, -0.14), 'chest', trim); // buttons
    for (const s of [-1, 1]) P(rbox(0.13, 0.045, 0.16, 0.02).translate(s * 0.25, ch[1] + 0.2, 0), 'chest', trim); // epaulettes
    P(cyl(0.1, 0.12, 0.12, 10).translate(0, ch[1] + 0.25, 0), 'chest', dark);     // high collar
  } else {
    P(rbox(0.3, 0.06, 0.29, 0.02).rotateZ(-0.7).translate(0, ch[1] + 0.03, 0), 'chest', leather); // strap
    P(cyl(0.15, 0.19, 0.12, 12).translate(0, ch[1] + 0.24, 0.01), 'chest', cloth);  // hood cowl
    P(new THREE.TorusGeometry(0.15, 0.045, 8, 18).rotateX(Math.PI / 2).translate(0, ch[1] + 0.2, -0.01), 'chest', accent); // scarf
  }
  // --- arms ---
  for (const s of ['L', 'R']) {
    const ar = A['arm' + s], fo = A['fore' + s];
    P(sph(guard ? 0.09 : 0.075, 10, 8).translate(ar[0], ar[1], 0), 'arm' + s, guard ? coat : cloth);
    P(cyl(0.07, 0.058, 0.29, 8).translate(ar[0], ar[1] - 0.14, 0), 'arm' + s, guard ? coat : cloth);
    P(cyl(0.05, 0.06, 0.26, 8).translate(fo[0], fo[1] - 0.13, 0), 'fore' + s, guard ? coat : cloth);
    P(cyl(0.064, 0.064, 0.07, 8).translate(fo[0], fo[1] - 0.24, 0), 'fore' + s, guard ? trim : under); // cuff
    P(rbox(0.08, 0.1, 0.09, 0.03).translate(fo[0], fo[1] - 0.32, 0), 'fore' + s, guard ? dark : under); // glove
  }
  if (guard) P(cyl(0.022, 0.022, 0.62, 8).rotateX(Math.PI / 2).translate(A.foreR[0], A.foreR[1] - 0.33, -0.18), 'foreR', dark); // baton
  // --- head ---
  const hd = A.head;
  P(sph(0.155, 14, 10).scale(1, 1.08, 1).translate(0, hd[1] + 0.02, 0), 'head', guard ? dark : skin);
  if (guard) { // tall custodian helmet with brass crest
    P(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(1, 1.35, 1.05).translate(0, hd[1] + 0.04, 0.01), 'head', coat);
    P(rbox(0.035, 0.1, 0.3, 0.015).translate(0, hd[1] + 0.27, 0.02), 'head', trim);
    P(cyl(0.215, 0.215, 0.04, 16).translate(0, hd[1] + 0.05, 0), 'head', trim); // brim band
  } else { // hood + mask
    P(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1, 1.15, 1.12).translate(0, hd[1] + 0.03, 0.03), 'head', cloth);
    P(cyl(0.05, 0.11, 0.2, 8).rotateX(-0.9).translate(0, hd[1] + 0.1, 0.2), 'head', cloth); // hood tip
    P(rbox(0.33, 0.1, 0.24, 0.04).translate(0, hd[1] + 0.0, -0.05), 'head', dark);    // mask band
  }
  // --- cape (thief only, its own bone so it trails) ---
  if (!guard) {
    const cp = A.cape;
    // a curved, flared cloth wrapped around the back (not a flat board), with a bright hem
    P(new THREE.CylinderGeometry(0.25, 0.36, 0.7, 12, 2, true, -1.2, 2.4).translate(0, cp[1] - 0.37, cp[2] - 0.16), 'cape', 0x3b2d5e);
    P(new THREE.CylinderGeometry(0.365, 0.37, 0.05, 12, 1, true, -1.2, 2.4).translate(0, cp[1] - 0.72, cp[2] - 0.16), 'cape', accent);
    P(new THREE.TorusGeometry(0.2, 0.025, 6, 14, Math.PI * 0.9).rotateX(Math.PI / 2).rotateY(Math.PI * 0.05).translate(0, cp[1] - 0.02, cp[2] - 0.15), 'cape', accent); // collar
  }

  const rig = makeRig([{ parts, mat: materialFor('body') }]);
  const { root, bone } = rig, mesh = rig.skinned[0];
  const head = bone.head;
  // glow bits
  const glow = materialFor('glow');
  const eye = guard
    ? new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.02), glow)    // visor slit
    : new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03), glow);     // mask eye slits
  eye.position.set(0, guard ? 0.0 : 0.02, guard ? -0.165 : -0.17); head.add(eye);
  let pendant = null;
  if (!guard) { pendant = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), glow); pendant.position.set(0, 0.0, -0.15); bone.chest.add(pendant); }
  else { const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), glow); lamp.position.set(0, 0.39, -0.12); head.add(lamp); }

  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  return Object.assign(rig, { head, eye, pendant, meshes, bodyMeshes: [mesh] });
}

/**
 * A skeleton (BONES / REST) shared by one or more SkinnedMeshes: `groups` = [{ parts, mat, shadow? }],
 * each group's parts merged into one mesh (one draw call). Returns { root, bone, skinned, animate, phase }.
 */
export function makeRig(groups) {
  const root = new THREE.Group();
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; const [, x, y, z] = REST[n]; b.position.set(x, y, z); return b; });
  BONES.forEach((n, i) => { const p = REST[n][0]; if (p) bones[B[p]].add(bones[i]); });
  const skinned = groups.map((g) => { const m = new THREE.SkinnedMesh(mergeGeometries(g.parts, false), g.mat); m.castShadow = g.shadow !== false; m.frustumCulled = false; root.add(m); return m; });
  skinned[0].add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const m of skinned) m.bind(skeleton, skinned[0].matrixWorld.clone());
  const bone = Object.fromEntries(BONES.map((n, i) => [n, bones[i]]));
  let t = 0;
  const api = {
    root, bone, bones: bone, skinned, torso: bone.chest,
    phase: 0,
    animate(dt, speed, airborne = false, o = {}) {
      t += dt;
      const crouch = o.crouch || 0, land = o.land || 0, alert = o.alert || 0, startle = o.startle || 0, scan = o.scan || 0;
      const a = airborne ? 0 : Math.min(1, speed / 2.6), r = airborne ? 0 : THREE.MathUtils.clamp((speed - 4.2) / 3, 0, 1);
      // stride length grows with speed (walk ~1.3 m, sprint ~2.2 m per cycle); crouched steps are short
      const strideLen = (1.25 + r * 0.95) * (1 - crouch * 0.35);
      this.phase += dt * speed * (Math.PI * 2) / strideLen;
      const ph = this.phase, s = Math.sin(ph), c2 = Math.cos(ph), k = (x) => Math.max(0, x);
      const swing = (0.42 + r * 0.38) * (1 - crouch * 0.3), idle = 1 - a;
      // legs: thigh swings; knee flexes on the back-swing and through the passing position
      const bendL = k(Math.sin(ph - 1.2)), bendR = k(Math.sin(ph + Math.PI - 1.2));
      bone.thighL.rotation.x = s * swing * a + crouch * 1.0; bone.thighR.rotation.x = -s * swing * a + crouch * 1.0;
      bone.shinL.rotation.x = -bendL * (0.7 + r * 0.9) * a - 0.06 * a - crouch * 1.6;
      bone.shinR.rotation.x = -bendR * (0.7 + r * 0.9) * a - 0.06 * a - crouch * 1.6;
      // arms counter-swing; sprinting pumps with bent elbows; crouched arms come forward for balance
      const pump = 0.4 + r * 0.55 + alert * 0.25;
      bone.armL.rotation.x = -s * pump * a + crouch * 0.45; bone.armR.rotation.x = s * pump * a + crouch * 0.45;
      bone.armL.rotation.z = -0.06 - 0.05 * idle - crouch * 0.12; bone.armR.rotation.z = 0.06 + 0.05 * idle + crouch * 0.12;
      bone.foreL.rotation.x = 0.15 + (0.2 + r * 1.0) * a + k(-s) * 0.3 * a + crouch * 0.5;
      bone.foreR.rotation.x = 0.15 + (0.2 + r * 1.0) * a + k(s) * 0.3 * a + crouch * 0.5;
      // body: lean into speed, twist with the stride, roll into turns, bob twice per stride
      bone.spine.rotation.x = -(0.05 * a + 0.24 * r + 0.12 * alert * a + 0.42 * crouch) + startle * 0.28;
      bone.spine.rotation.y = s * (0.07 + r * 0.06) * a;
      bone.spine.rotation.z = THREE.MathUtils.clamp(o.lean || 0, -0.3, 0.3);
      const bob = Math.abs(c2) * (0.04 + r * 0.05) * a;
      bone.hips.position.y = REST.hips[2] + bob - 0.03 * a - crouch * 0.27 - land * 0.13 + startle * 0.04;
      bone.hips.rotation.y = -s * 0.1 * a;                     // pelvis rotates against the shoulders
      bone.hips.rotation.z = c2 * 0.04 * a;
      if (land > 0) { bone.thighL.rotation.x += land * 0.6; bone.thighR.rotation.x += land * 0.6; bone.shinL.rotation.x -= land * 1.1; bone.shinR.rotation.x -= land * 1.1; bone.spine.rotation.x -= land * 0.25; }
      // idle: breathing and a slow weight shift
      bone.chest.rotation.x = Math.sin(t * 1.7) * 0.025 * idle;
      bone.chest.scale.setScalar(1 + Math.sin(t * 1.7) * 0.012 * idle);
      bone.hips.position.x = Math.sin(t * 0.45) * 0.025 * idle;
      // head steadies against the body motion (looks where it's going) and droops forward while searching
      bone.head.rotation.x = -bone.spine.rotation.x * 0.6 + scan * 0.18 - startle * 0.25;
      bone.head.rotation.z = -bone.spine.rotation.z * 0.7;
      if (scan > 0) { bone.armR.rotation.x = THREE.MathUtils.lerp(bone.armR.rotation.x, 2.0, scan); bone.foreR.rotation.x = THREE.MathUtils.lerp(bone.foreR.rotation.x, 1.9, scan); bone.armR.rotation.z = THREE.MathUtils.lerp(bone.armR.rotation.z, -0.35, scan); }
      if (o.grope > 0) { // blind: arms out in front, feeling the way, head tilted to listen
        const gr = o.grope, w = Math.sin(t * 2.2) * 0.12;
        bone.armL.rotation.x = THREE.MathUtils.lerp(bone.armL.rotation.x, 1.35 + w, gr); bone.armR.rotation.x = THREE.MathUtils.lerp(bone.armR.rotation.x, 1.25 - w, gr);
        bone.foreL.rotation.x = THREE.MathUtils.lerp(bone.foreL.rotation.x, 0.25, gr); bone.foreR.rotation.x = THREE.MathUtils.lerp(bone.foreR.rotation.x, 0.25, gr);
        bone.armL.rotation.z = THREE.MathUtils.lerp(bone.armL.rotation.z, -0.18, gr); bone.armR.rotation.z = THREE.MathUtils.lerp(bone.armR.rotation.z, 0.18, gr);
        bone.head.rotation.z += Math.sin(t * 0.9) * 0.2 * gr; bone.spine.rotation.x += 0.08 * gr;
      }
      if (startle > 0) { // flinch: arms jerk up and out
        bone.armL.rotation.x += startle * 1.1; bone.armR.rotation.x += startle * 1.1;
        bone.armL.rotation.z -= startle * 0.5; bone.armR.rotation.z += startle * 0.5;
        bone.foreL.rotation.x += startle * 0.8; bone.foreR.rotation.x += startle * 0.8;
      }
      if (airborne) { // rising: knees tucked, arms up; falling: legs reach down, arms out for balance
        const up = THREE.MathUtils.clamp((o.vy ?? 0) / 6, -1, 1);
        bone.thighL.rotation.x = 0.35 + up * 0.35; bone.thighR.rotation.x = 0.05 + up * 0.25;
        bone.shinL.rotation.x = -0.6 - up * 0.45; bone.shinR.rotation.x = -0.35 - up * 0.3;
        bone.armL.rotation.z = -0.7 - Math.sin(t * 9) * 0.2 * (1 - up) - up * 0.2; bone.armR.rotation.z = 0.7 + Math.sin(t * 9 + 1) * 0.2 * (1 - up) + up * 0.2;
        bone.armL.rotation.x = 0.3 + up * 0.6; bone.armR.rotation.x = 0.3 + up * 0.6;
        bone.spine.rotation.x = -0.08 + up * 0.08;
      }
      // cape trails behind with speed and flutters
      bone.cape.rotation.x = -bone.spine.rotation.x * 0.8 - (0.06 + Math.min(1, speed / 8) * 0.3 + (airborne ? 0.35 : 0)) - Math.sin(t * 7 + ph * 0.5) * 0.05 * (a + (airborne ? 1 : 0)) - crouch * 0.1;
      bone.cape.rotation.z = -bone.spine.rotation.z * 0.6 + Math.sin(t * 2.3) * 0.03;
    },
  };
  api.animate(0, 0);
  return api;
}

/** a tall lantern-sentinel: faceted tapering column, hovering head with a big eye and fins */
export function buildSentinel({ coat, trim, dark = 0x15161b, materialFor }) {
  const root = new THREE.Group();
  const bodyMat = materialFor('body');
  const mk = (geo, mat = bodyMat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; };
  const g = [
    tint(ni(cyl(0.55, 0.62, 0.3, 8)).translate(0, 0.15, 0), dark),
    tint(ni(cyl(0.3, 0.5, 1.5, 8)).translate(0, 1.05, 0), coat),
    tint(ni(cyl(0.34, 0.3, 0.18, 8)).translate(0, 1.88, 0), trim),
    tint(ni(cyl(0.34, 0.34, 0.1, 8)).translate(0, 0.62, 0), trim),
  ];
  const body = mk(merge(g.map(ni)));
  const head = new THREE.Group(); head.position.y = 1.72;
  const hg = [
    tint(at(sph(0.36, 16, 12), 0, 0.46, 0), coat),
    tint(at(rbox(0.04, 0.5, 0.34, 0.01), -0.37, 0.5, 0.05, 0, 0, 0.25), trim), tint(at(rbox(0.04, 0.5, 0.34, 0.01), 0.37, 0.5, 0.05, 0, 0, -0.25), trim),
    tint(at(cyl(0.02, 0.02, 0.3, 6), 0, 0.97, 0), trim), tint(at(sph(0.05), 0, 1.13, 0), trim),
  ];
  head.add(mk(merge(hg.map(ni))));
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), materialFor('glow'));
  eye.position.set(0, 0.46, -0.3); head.add(eye);
  // the cone pivots from the eye height; main code uses head.position.y-based offsets, so keep pivot at eye level
  root.add(body, head);
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  return { root, head, eye, meshes, bodyMeshes: meshes.filter((m) => m.material === bodyMat), eyeY: 1.72 + 0.46 };
}
