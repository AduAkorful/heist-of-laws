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
  gate([w, h, d]) { // a portcullis: bars you can see through
    const parts = [];
    for (let x = -w / 2 + 0.5; x < w / 2; x += 1.53) parts.push(rbox(0.17, h, 0.2, 0.03).translate(x, 0, 0), new THREE.ConeGeometry(0.13, 0.35, 4).rotateX(Math.PI).translate(x, -h / 2 + 0.16, 0));
    for (let y = -h / 2 + 0.9; y < h / 2; y += 2.4) parts.push(rbox(w, 0.16, d * 0.42, 0.03).translate(0, y, 0));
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
export const BONES = ['root', 'hips', 'spine', 'chest', 'head', 'thighL', 'shinL', 'thighR', 'shinR', 'armL', 'foreL', 'armR', 'foreR', 'cape', 'footL', 'footR'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const REST = { // [parent, x, y, z] (local offsets)
  root: [null, 0, 0, 0], hips: ['root', 0, 0.95, 0], spine: ['hips', 0, 0.2, 0], chest: ['spine', 0, 0.27, 0], head: ['chest', 0, 0.3, 0],
  thighL: ['hips', -0.11, -0.04, 0], shinL: ['thighL', 0, -0.43, 0], thighR: ['hips', 0.11, -0.04, 0], shinR: ['thighR', 0, -0.43, 0],
  armL: ['chest', -0.25, 0.16, 0], foreL: ['armL', 0, -0.29, 0], armR: ['chest', 0.25, 0.16, 0], foreR: ['armR', 0, -0.29, 0],
  cape: ['chest', 0, 0.17, 0.15], footL: ['shinL', 0, -0.4, 0], footR: ['shinR', 0, -0.4, 0],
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

// aiming at a figure tests one body-sized box: testing every skinned triangle cost 2 ms a frame, and this is kinder to aim at
const BODY = new THREE.Box3(new THREE.Vector3(-0.45, 0, -0.4), new THREE.Vector3(0.45, 2.15, 0.4)), _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _hit = new THREE.Vector3();
function bodyRay(root, object, rc, hits) {
  _ray.copy(rc.ray).applyMatrix4(_inv.copy(root.matrixWorld).invert());
  if (!_ray.intersectBox(BODY, _hit)) return;
  const point = _hit.clone().applyMatrix4(root.matrixWorld), distance = rc.ray.origin.distanceTo(point);
  if (distance >= rc.near && distance <= rc.far) hits.push({ distance, point, object });
}

/**
 * A skeleton (BONES / REST) shared by one or more SkinnedMeshes: `groups` = [{ parts, mat, shadow? }],
 * each group's parts merged into one mesh (one draw call), or `geo` ready-made. `fit` = { rest, inverses } puts the
 * same skeleton on a body of other proportions (cast.js). Returns { root, bone, skinned, animate, phase }.
 */
export function makeRig(groups, fit = null) {
  const rest = fit?.rest ?? REST;
  const root = new THREE.Group();
  const bones = BONES.map((n) => { const b = new THREE.Bone(); b.name = n; const [, x, y, z] = rest[n]; b.position.set(x, y, z); return b; });
  BONES.forEach((n, i) => { const p = rest[n][0]; if (p) bones[B[p]].add(bones[i]); });
  const skinned = groups.map((g) => { const m = new THREE.SkinnedMesh(g.geo ?? mergeGeometries(g.parts, false), g.mat); m.castShadow = g.shadow !== false; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.6); root.add(m); return m; }); // a fixed sphere: cheap to test, roomy enough for any pose
  skinned.forEach((m, i) => { m.raycast = i ? () => {} : (rc, hits) => bodyRay(root, m, rc, hits); });
  skinned[0].add(bones[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones, fit?.inverses.map((m) => m.clone()));
  for (const m of skinned) m.bind(skeleton, skinned[0].matrixWorld.clone());
  const bone = Object.fromEntries(BONES.map((n, i) => [n, bones[i]]));
  let t = 0, go = 0, run = 0, air = 0, skid = 0;
  // legs are solved backwards from where each foot should be, so a planted foot stays planted
  const V2 = ([, , y, z]) => [Math.hypot(y, z), Math.atan2(-z, -y)], [L1, A1] = V2(rest.shinL), [L2, A2] = V2(rest.footL), LEG = L1 + L2;
  const hipY = rest.hips[2] + rest.thighL[2], ankle = hipY + rest.shinL[2] + rest.footL[2], restF = -(rest.thighL[3] + rest.shinL[3] + rest.footL[3]), size = LEG / 0.84;
  const ease = (x) => x * x * (3 - 2 * x), mix = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, lerpTo = (rate, dt) => 1 - Math.exp(-dt * rate);
  const foot = { f: 0, h: 0, p: 0 };
  /** where a foot is at `c` (0..1) of its stride: f ahead of the hip, h off the floor, p toes up. On the floor for the first `duty` */
  function stepAt(c, reach, duty, r) {
    const front = reach * 0.45, back = front - reach;
    if (c < duty) { const u = c / duty, off = ease(clamp((u - 0.55) / 0.45, 0, 1)); foot.f = front - reach * u; foot.h = off * (0.09 + r * 0.05); foot.p = -off * (0.5 + r * 0.25) + (1 - Math.min(1, u * 6)) * 0.14; return; }
    const u = (c - duty) / (1 - duty), m = -reach * (0.5 + r * 0.4), u2 = u * u, u3 = u2 * u; // leaves and lands already moving with the floor
    foot.f = back * (2 * u3 - 3 * u2 + 1) + front * (3 * u2 - 2 * u3) + m * (u3 - 2 * u2 + u) + m * 0.5 * (u3 - u2);
    foot.h = (0.09 + r * 0.05) * (1 - u) ** 3 + (0.13 + r * 0.27) * Math.sin(Math.PI * u ** 0.85);
    foot.p = mix(-(0.5 + r * 0.25), 0.14, ease(u)) - Math.sin(Math.PI * u) * r * 0.5;
  }
  function leg(S, hy, w, up) { // w: how much the air pose has taken over; up: rising or falling
    const f = foot.f + restF + rest.thighL[3], d = hy - ankle - foot.h, D = clamp(Math.hypot(f, d), Math.abs(L1 - L2) + 0.05, LEG - 0.004);
    const al = Math.atan2(f, d), be = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), kn = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
    const left = S === 'L', th = al + be - A1, sh = al + be - kn - A2 - th;
    const T = mix(th, left ? 0.5 + up * 0.4 : 0.12 + up * 0.12, w), H = mix(sh, left ? -0.85 - up * 0.45 : -0.6 - up * 0.25, w);
    bone['thigh' + S].rotation.x = T; bone['shin' + S].rotation.x = H; bone['foot' + S].rotation.x = mix(foot.p - T - H, -0.35 - up * 0.25, w);
  }
  const api = {
    root, bone, bones: bone, skinned, torso: bone.chest,
    phase: 0,
    animate(dt, speed, airborne = false, o = {}) {
      t += dt;
      // everything eases from pose to pose: nothing snaps when you start, stop, jump or land
      air += ((airborne ? 1 : 0) - air) * lerpTo(airborne ? 13 : 17, dt); if (dt === 0) air = airborne ? 1 : 0;
      go += (Math.min(1, speed / 1.1) - go) * lerpTo(14, dt); run += (clamp((speed - 3.4) / 3.6, 0, 1) - run) * lerpTo(10, dt);
      skid += ((o.slide ? 1 : 0) - skid) * lerpTo(12, dt);
      const crouch = (o.crouch || 0) * (1 - skid), land = (o.land || 0) * (1 - air), alert = o.alert || 0, startle = o.startle || 0, scan = o.scan || 0, drive = o.drive || 0;
      const a = go * (1 - air) * (1 - skid), r = run, up = clamp((o.vy ?? 0) / 6, -1, 1);
      // longer strides, not faster legs, as speed grows; feet stay down for less of each one
      const stride = (0.75 + 0.36 * speed) * size, duty = Math.min(0.6, 0.98 * LEG / stride);
      this.phase += dt * speed * (airborne ? 0.25 : 1) * (Math.PI * 2) / stride; this.stride = stride;
      const ph = this.phase, s = Math.sin(ph), k = (x) => Math.max(0, x), idle = (1 - a) * (1 - air);
      const cyc = ph / (Math.PI * 2) - 0.25, mid = Math.cos((cyc * 2 - duty) * Math.PI * 2); // mid: 1 with a foot straight below, -1 between
      const bob = mix(0.022, -0.04, r) * mid * a;
      const drop = (0.035 + 0.06 * r) * a * size + crouch * 0.27 + land * 0.22 + skid * 0.5 + 0.012 * idle;
      bone.hips.position.y = rest.hips[2] + bob - drop + startle * 0.04;
      for (const S of ['L', 'R']) {
        const c = cyc + (S === 'L' ? 0 : 0.5); stepAt(c - Math.floor(c), stride * duty, duty, r);
        const still = S === 'L' ? 0.05 : -0.05; // at rest one foot stands a little ahead
        foot.f = mix(mix(still, foot.f, go), S === 'L' ? 0.72 : 0.28, skid); foot.h = mix(foot.h * go, S === 'L' ? 0.02 : 0.1, skid); foot.p = mix(foot.p * go, 0.5, skid);
        leg(S, hipY + bob - drop + startle * 0.04, air, up);
      }
      // arms counter-swing; sprinting pumps with bent elbows; crouched arms come forward for balance
      const pump = 0.34 + r * 0.5 + alert * 0.25;
      const set = (0.1 + r * 0.22) * a; // elbows ride behind the ribs
      bone.armL.rotation.x = -s * pump * a + crouch * 0.45 - set; bone.armR.rotation.x = s * pump * a + crouch * 0.45 - set;
      bone.armL.rotation.z = -0.06 - 0.05 * idle - crouch * 0.12; bone.armR.rotation.z = 0.06 + 0.05 * idle + crouch * 0.12;
      bone.foreL.rotation.x = 0.15 + (0.25 + r * 1.2) * a + k(-s) * 0.45 * a + crouch * 0.5;
      bone.foreR.rotation.x = 0.15 + (0.25 + r * 1.2) * a + k(s) * 0.45 * a + crouch * 0.5;
      // body: lean into speed and into every push-off, sit back to brake, twist with the stride, roll into turns
      bone.spine.rotation.x = -(0.05 * a + 0.32 * r * a + 0.12 * alert * a + 0.42 * crouch + 0.25 * land + drive) + startle * 0.28 + skid * 0.3;
      bone.spine.rotation.y = s * (0.08 + r * 0.1) * a;
      bone.spine.rotation.z = clamp(o.lean || 0, -0.3, 0.3);
      bone.hips.rotation.y = -s * 0.1 * a;                     // pelvis rotates against the shoulders
      bone.hips.rotation.z = Math.cos(ph) * 0.03 * a;
      if (skid > 0.01) { bone.armR.rotation.x = mix(bone.armR.rotation.x, -0.9, skid); bone.armR.rotation.z = mix(bone.armR.rotation.z, 0.5, skid); bone.armL.rotation.x = mix(bone.armL.rotation.x, 0.7, skid); bone.armL.rotation.z = mix(bone.armL.rotation.z, -0.4, skid); }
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
      if (air > 0.001) { // rising: knees tucked, arms up; falling: legs reach down, arms out for balance
        const B = (b, ax, v) => { bone[b].rotation[ax] = mix(bone[b].rotation[ax], v, air); }, w = Math.sin(t * 9) * 0.14 * k(-up);
        B('armL', 'z', -0.7 - w - up * 0.15); B('armR', 'z', 0.7 + w + up * 0.15); B('armL', 'x', 0.3 + up * 0.6); B('armR', 'x', 0.1 + up * 0.35);
        B('foreL', 'x', 0.45); B('foreR', 'x', 0.45); B('spine', 'x', -0.12 + up * 0.06 - drive * 0.5);
      }
      const P = (b, ax, v, k) => { bone[b].rotation[ax] = mix(bone[b].rotation[ax], v, k); };
      if (o.sweep > 0.01) { // flat out: low, arms thrown back like folded wings
        const w = o.sweep * a, f = Math.sin(t * 11) * 0.05;
        P('armL', 'x', -1.05 + s * 0.12 + f, w); P('armR', 'x', -1.05 - s * 0.12 - f, w); P('armL', 'z', -0.5, w); P('armR', 'z', 0.5, w); P('foreL', 'x', 0.2, w); P('foreR', 'x', 0.2, w); bone.spine.rotation.x -= 0.16 * w; bone.head.rotation.x += 0.16 * w;
      }
      if (o.tuck) for (const S of ['L', 'R']) { bone['thigh' + S].rotation.x = mix(bone['thigh' + S].rotation.x, 1.5, 0.8); bone['shin' + S].rotation.x = mix(bone['shin' + S].rotation.x, -1.9, 0.8); P('arm' + S, 'x', 1.0, 0.7); P('fore' + S, 'x', 1.5, 0.7); }
      if (o.dive > 0.01) { // an arrow: hands first, legs streaming
        const k2 = o.dive; P('armL', 'x', 2.75, k2); P('armR', 'x', 2.75, k2); P('armL', 'z', -0.12, k2); P('armR', 'z', 0.12, k2); P('foreL', 'x', 0.15, k2); P('foreR', 'x', 0.15, k2); P('spine', 'x', 0.1, k2); P('head', 'x', 0.5, k2);
        for (const S of ['L', 'R']) { P('thigh' + S, 'x', S === 'L' ? -0.1 : 0.12, k2); P('shin' + S, 'x', -0.25, k2); P('foot' + S, 'x', -0.7, k2); }
      }
      if (o.hang > 0.01) { // hung by one hand, legs trailing the swing
        const h = o.hang, sw = Math.sin(t * 3) * 0.08; P('armR', 'x', 2.95, h); P('armR', 'z', 0.1, h); P('foreR', 'x', 0.1, h); P('armL', 'x', -0.35, h); P('armL', 'z', -0.75, h); P('thighL', 'x', 0.75 + sw, h); P('shinL', 'x', -1.15, h); P('thighR', 'x', 0.05 - sw, h); P('shinR', 'x', -0.4, h);
      }
      // cape trails behind with speed and flutters
      bone.cape.rotation.x = -bone.spine.rotation.x * 0.8 - (0.06 + Math.min(1, speed / 8) * 0.3 + air * 0.35) - Math.sin(t * 7 + ph * 0.5) * 0.05 * (a + air) - crouch * 0.1;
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
