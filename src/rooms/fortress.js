import * as THREE from 'three';
import * as K from '../kit.js';
import { atmo } from '../atmosphere.js';
import { FIRE_X, FORT as F } from '../layout.js';
import { stage, beamCone } from './common.js';

const { V, TAU, box, cyl, merge, boxUV, rng } = K;
/** where the eye hangs right now (it rides a rail), and how wide its light is */
export const EYE = V(0, 8.9, F - 16), SPOT_HALF = 0.125;

/* The hall is folded: three walls, each with its gap on the other side, so the way through is four long bends.
   A wall runs from `a` on the outer wall to `b`, its free end. Both are [x, z]. */
export const FOLDS = [{ a: [-12.4, F + 9.6], b: [5.4, F + 4.6] }, { a: [12.4, F + 0.6], b: [-5.4, F - 4.4] }, { a: [-12.4, F - 8.4], b: [5.4, F - 13.4] }];
// Guide the player through the open side, beyond the diagonal wall's plane.
export const CORNERS = FOLDS.map(({ b: [x, z] }) => V(x + Math.sign(x) * 1.5, 1.3, z - 1.2));
export const FOLD_H = 6.2;
/** z of fold i (carried on past its free end) at this x */
export const foldZ = (i, x) => { const { a, b } = FOLDS[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
/** which bend a point is in: 0 the way in, 1 the eye, 2 the fires, 3 the door */
export const bendAt = (x, z) => (z > foldZ(0, x) ? 0 : z > foldZ(1, x) ? 1 : z > foldZ(2, x) ? 2 : 3);
/** how far along its rail the eye can go and still look into each bend */
export const RAIL = [[-1, 3], [-1, 3], [-10, -5], [-18, -13.6]].map((r) => r.map((z) => z + F));
/** standing iron to hide behind: x, z, turn */
export const SHIELDS = [[3.9, 0.3, 1.25], [-4.6, 2.2, -1.2], [-1.1, -5.0, 1.1], [3.4, -9.4, 1.35], [-5.2, -15.6, -0.9], [5.6, -18.2, 0.8]].map(([x, z, th]) => [x, z + F, th]);
/** the corner the eye can't see into */
export const REST = V(-10.4, 1.2, F - 6);

/** the fires under the gratings: 0 cold .. 0.35 about to .. 1 burning. They go off one after another, but not in step with a runner: there is one good moment to start */
export const fireAt = (k, t) => { const u = (((t - k * 1.3) % 3.9) + 3.9) % 3.9; return u < 0.9 ? 0.35 * u / 0.9 * (0.75 + 0.25 * Math.sin(t * 40)) : u < 2.1 ? 1 : u < 2.5 ? 1 - (u - 2.1) / 0.4 : 0; };

/* Room 2. An iron fortress that is still running. Furnaces burn behind the bars and under the gratings, and one great
   eye goes up and down the hall on its rail, looking into each bend in turn. */
export function buildFortress(b, { X, Z1, Z2 }) {
  const { group, put } = stage(b.scene), R = rng(7), L = Z1 - Z2, mid = (Z1 + Z2) / 2, BAYS = 6, pitch = L / BAYS, bays = [...Array(BAYS)].map((_, i) => Z1 - pitch * (i + 0.5));
  const iron = K.matte('iron', 0xa8a6a4), conc = K.matte('rock', 0xb9bbc0), rust = K.matte('iron', 0xb98a6c), dark = new THREE.MeshLambertMaterial({ color: 0x1a1816 });
  const sheen = new THREE.MeshBasicMaterial({ map: K.halo(0, 0, 0, 1, 0xffffff).material.map,
    color: 0x75dfff, opacity: 0.45, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  for (const corner of CORNERS) {
    put(new THREE.PlaneGeometry(3, 5).rotateX(-Math.PI / 2), sheen, { at: [corner.x, 0.035, corner.z + 1] });
  }
  const ribs = [...Array(BAYS + 1)].map((_, i) => Z1 - pitch * i + (i === 0 ? -0.5 : i === BAYS ? 0.5 : 0));

  // --- leaning buttresses with the machine rooms between them ---
  const slabs = [], bars = [], gears = [], arm = [];
  for (const s of [-1, 1]) {
    for (const z of ribs) {
      const g = box(3.6, 17, 1.7, 0, 8.5, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getX(i) * s < 0 && p.getY(i) > 8) p.setX(i, p.getX(i) - s * 3);
      slabs.push(g.translate(s * (X + 1.7), 0, z));
    }
    slabs.push(box(1, 17, L + 1, s * 17, 8.5, mid), box(4, 2.6, L + 1, s * 13.4, 15, mid), box(3, 1, L + 0.6, s * (X + 1.6), 0.5, mid));
    for (const z of bays) {
      for (let k = -2; k <= 2.01; k += 0.8) bars.push(cyl(0.07, 0.07, 13, 7).translate(s * (X + 0.25), 7.2, z + k));
      for (const y of [2, 6.2, 10.6]) bars.push(box(0.16, 0.22, 4.4, s * (X + 0.25), y, z));
    }
    for (const [x, y, r] of [[9.3, 12.2, 0.3], [9.3, 13, 0.2]]) { bars.push(cyl(r, r, L + 0.4, 10).rotateX(Math.PI / 2).translate(s * x, y, mid)); for (let z = Z2 + 2; z < Z1; z += 4.2) bars.push(cyl(r * 1.35, r * 1.35, 0.3, 10).rotateX(Math.PI / 2).translate(s * x, y, z)); }
  }
  for (const z of ribs.slice(0, -1)) slabs.push(box(26, 1.7, 1.4, 0, 14.6, z));
  slabs.push(box(34, 1, L + 1, 0, 17, mid));
  const door = () => { const p = new THREE.Path(); p.moveTo(-3, 0); p.lineTo(-3, 6); p.lineTo(3, 6); p.lineTo(3, 0); p.closePath(); return p; };
  slabs.push(K.wall(-X - 1, X + 1, 17, [door()], 0.78).translate(0, 0, Z2), K.wall(-X - 1, X + 1, 17, [door()], 0.3).translate(0, 0, Z1 - 0.25));

  // --- the folds: battered stone, plated with iron, each ending in a riveted drum with a warning lamp ---
  const warnAt = [];
  for (const { a, b: e } of FOLDS) {
    const dx = e[0] - a[0], dz = e[1] - a[1], len = Math.hypot(dx, dz), th = Math.atan2(-dz, dx), cx = (a[0] + e[0]) / 2, cz = (a[1] + e[1]) / 2, at = (g) => g.rotateY(th).translate(cx, 0, cz);
    const core = box(len, FOLD_H, 1.0, 0, FOLD_H / 2, 0), p = core.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 1) p.setZ(i, p.getZ(i) * 1.25); slabs.push(at(core));
    b.shellBox(cx, FOLD_H / 2, cz, len, FOLD_H, 1.46, null, th);
    arm.push(at(box(len + 0.4, 0.4, 1.5, 0, FOLD_H + 0.02, 0)));
    for (let u = -len / 2 + 1.5; u < len / 2 - 1; u += 2.9) for (const s of [-1, 1]) {
      const low = R() < 0.3; arm.push(at(box(2.6, low ? 1.9 : 2.5, 0.08, u, low ? 1.15 : 1.45, s * 0.66).rotateZ((R() - 0.5) * 0.015)), at(box(2.6, 2.2, 0.08, u, 4.3, s * 0.6)), at(box(0.26, FOLD_H, 0.2, u - 1.45, FOLD_H / 2, s * 0.64)));
      for (const y of [0.5, 2.4, 3.4, 5.2]) for (const q of [-1.1, 1.1]) arm.push(at(new THREE.OctahedronGeometry(0.07).translate(u + q, y, s * (y > 3 ? 0.66 : 0.72))));
    }
    const drum = [cyl(0.82, 0.95, FOLD_H + 0.7, 18).translate(0, (FOLD_H + 0.7) / 2, 0)]; for (const y of [0.3, 2.2, 4.2, FOLD_H + 0.3]) drum.push(cyl(1.02, 1.02, 0.24, 18).translate(0, y, 0));
    arm.push(...drum.map((g) => g.translate(e[0], 0, e[1]))); b.shellBox(e[0], FOLD_H / 2, e[1], 1.4, FOLD_H + 0.7, 1.4, null, th); warnAt.push([e[0], FOLD_H + 1.0, e[1]]);
  }
  // --- shields: leaning plates somebody dragged out to hide behind. They were not the first ---
  for (const [x, z, th] of SHIELDS) {
    const at = (g) => g.rotateY(th).translate(x, 0, z); arm.push(at(box(2.7, 3.1, 0.22, 0, 1.55, 0)), at(box(2.9, 0.2, 0.4, 0, 3.1, 0)), at(box(2.9, 0.25, 0.5, 0, 0.13, 0))); for (const s of [-1, 1]) arm.push(at(box(0.24, 3.2, 0.42, s * 1.3, 1.6, 0)), at(box(0.16, 2.2, 0.16, s * 0.9, 1, 0.45).rotateX(0))); arm.push(at(box(2.0, 0.14, 0.14, 0, 1.9, 0.45)));
    b.shellBox(x, 1.58, z, 2.9, 3.16, 0.6, null, th);
  }
  // --- the corner by the second bend that the eye can't see into ---
  { const th = 1.42, at = (g) => g.rotateY(th).translate(-8.5, 0, F - 6.5), w = 4.2; slabs.push(at(box(w, 3.6, 0.6, 0, 1.8, 0))); arm.push(at(box(w + 0.3, 0.3, 0.9, 0, 3.6, 0)), at(box(0.4, 3.8, 0.9, w / 2, 1.9, 0)), at(box(0.4, 3.8, 0.9, -w / 2, 1.9, 0))); b.shellBox(-8.5, 1.85, F - 6.5, w + 0.3, 3.7, 0.75, null, th); }
  put(boxUV(merge(slabs), 0.15), conc, { cast: true });
  // the door's armour
  for (const s of [-1, 1]) arm.push(box(0.5, 6.4, 1.2, s * 3.25, 3.2, Z2 + 0.1)); arm.push(box(7, 0.5, 1.2, 0, 6.28, Z2 + 0.1)); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) arm.push(new THREE.SphereGeometry(0.09, 6, 4).translate(s * 3.25, 0.5 + i * 0.92, Z2 + 0.72));
  put(boxUV(merge(arm), 0.3), iron, { cast: true });

  // --- machinery: gears turning behind the bars (one instanced mesh, two sizes) ---
  for (const [r, n, list] of [[3, 20, [[6, 0]]], [1.5, 12, [[2, 1.5], [10, -1]]]]) {
    const geo = boxUV(K.gear(r, n, 0.5, 6), 0.3), all = [];
    for (const s of [-1, 1]) bays.forEach((z, i) => list.forEach(([y, dz], k) => all.push({ x: s * (r > 2 ? 14.6 : 14), y, z: z + dz * (i % 2 ? -1 : 1), s, ph: i * 1.3 + k })));
    const m = new THREE.InstancedMesh(geo, rust, all.length); m.frustumCulled = false; group.add(m); gears.push({ m, all, sp: r > 2 ? 0.16 : -0.32 });
  }
  const o = new THREE.Object3D(); let tick = 0;
  const turn = (t) => { for (const { m, all, sp } of gears) { all.forEach((g, i) => { o.position.set(g.x, g.y, g.z); o.rotation.set(0, Math.PI / 2, 0); o.rotateZ(g.ph + t * sp * g.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; } };
  turn(0);

  // --- what they did with the last thieves; and rings on chains, for whoever can throw a scarf that high ---
  const ch = bars, hung = [[-7.5, 11.6, 5.6], [8.6, 9.2, 6.4], [-9.4, 4.4, 6.6], [10, -5.6, 6.8], [-8.6, -14.6, 6.2], [8.8, -19.2, 6.6]].map(([x, z, y]) => [x, z + F, y]), rings = [V(5.4, 7.7, 1.4), V(-5.4, 7.7, 1.0), V(-5.2, 7.7, -7.2), V(3.4, 7.7, -8.6), V(8.8, 7.7, -15.4), V(-4.2, 7.7, -18.4)]; for (const r of rings) r.z += F;
  for (const [x, z, y] of hung) ch.push(K.chain(V(x, 14, z), V(x, y + 2.6, z), 0.26), K.cage(0.8, 1.9).translate(x, y, z));
  for (const h of rings) ch.push(new THREE.TorusGeometry(0.62, 0.09, 6, 24).translate(h.x, h.y, h.z), K.chain(V(h.x, 14.2, h.z), V(h.x, h.y + 0.6, h.z), 0.24));
  for (let i = 0; i < 12; i++) { const x = (i % 2 ? 1 : -1) * (2.4 + R() * 7), z = Z1 - 1.5 - R() * (L - 3); ch.push(K.chain(V(x, 14.2, z), V(x, 9 + R() * 3.5, z), 0.22)); }
  // the rail, hung from the beams
  for (const s of [-1, 1]) ch.push(box(0.2, 0.34, 25, s * 0.55, 12.1, F - 8)); for (const z of ribs) if (z < F + 4.6) ch.push(box(0.16, 2, 0.16, 0.55, 13.1, z), box(0.16, 2, 0.16, -0.55, 13.1, z), box(1.3, 0.14, 0.2, 0, 12.3, z));
  put(merge(ch), dark);
  put(boxUV(merge(hung.map(([x, z, y]) => K.skull().scale(1.5, 1.5, 1.5).rotateY(R() * 6).translate(x + 0.2, y + 0.2, z))), 2), K.matte('bone'));

  // --- furnace light ---
  for (const s of [-1, 1]) { put(new THREE.PlaneGeometry(L, 15).rotateY(-s * Math.PI / 2).translate(s * 16.4, 7.5, mid), K.glow(0xff4c12, 0.11)); for (const z of bays) group.add(K.halo(s * 15.4, 2.2, z, 8, 0xff5a1c, 0.16)); }
  const warn = K.glow(0xff2010, 2), lamps = warnAt.map((p) => new THREE.SphereGeometry(0.2, 10, 8).translate(...p)); for (const s of [-1, 1]) for (const z of ribs.slice(1, -1)) lamps.push(new THREE.SphereGeometry(0.13, 8, 6).translate(s * (X - 0.15), 3.6, z)); put(merge(lamps), warn);
  // the resting corner has the one lamp in here that isn't red
  put(merge([new THREE.OctahedronGeometry(0.2).translate(-11.4, 2.5, F - 7.7), new THREE.OctahedronGeometry(0.13).translate(-11.5, 2.0, F - 7.5)]), K.glow(0x9ff0ff, 2.6)); group.add(K.halo(-11.4, 2.4, F - 7.6, 3.6, 0x66d8ee, 0.5));

  // --- the fires: three gratings right across the third bend ---
  const grate = [], pos = [], uv = [], band = [], quad = (x0, z0, x1, z1, h, k) => { for (const [x, y, z, u, v] of [[x0, 0, z0, 0, 0], [x1, 0, z1, 1, 0], [x1, h, z1, 1, 1], [x0, 0, z0, 0, 0], [x1, h, z1, 1, 1], [x0, h, z0, 0, 1]]) { pos.push(x, y, z); uv.push(u * Math.hypot(x1 - x0, z1 - z0), v); band.push(k); } }, beds = [];
  FIRE_X.forEach((x, k) => {
    const z0 = foldZ(1, x) - 0.75, z1 = foldZ(2, x) + 0.75, l = z0 - z1, c = (z0 + z1) / 2;
    for (const s of [-1, 1]) grate.push(box(0.16, 0.1, l, x + s * 1.06, 0.04, c)); for (let z = z1 + 0.2; z < z0; z += 0.42) grate.push(box(2.1, 0.07, 0.13, x, 0.035, z)); grate.push(box(0.1, 0.08, l, x, 0.04, c));
    const bed = put(new THREE.PlaneGeometry(2.1, l).rotateX(-Math.PI / 2).translate(x, 0.012, c), K.glow(0xff5a18, 1)); bed.receiveShadow = false; beds.push(bed.material);
    for (const q of [-0.75, 0, 0.75]) quad(x + q, z0, x + q, z1, 3.1, k); for (let z = z1 + 0.5; z < z0; z += 1.3) quad(x - 1, z, x + 1, z + 0.3, 2.7, k);
  });
  put(merge(grate), dark);
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setAttribute('band', new THREE.Float32BufferAttribute(band, 1));
  const flames = new THREE.Mesh(fg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, uniforms: { uFire: atmo.uFire, t: atmo.uAT },
    vertexShader: 'attribute float band; uniform vec3 uFire; varying vec2 q; varying float h; void main() { q = uv; h = band < 0.5 ? uFire.x : band < 1.5 ? uFire.y : uFire.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float t; varying vec2 q; varying float h;
float r(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(r(i), r(i + vec2(1.0, 0.0)), f.x), mix(r(i + vec2(0.0, 1.0)), r(i + 1.0), f.x), f.y); }
void main() { if (h < 0.36) discard; float k = (h - 0.36) / 0.64, f = n(vec2(q.x * 1.7, q.y * 2.6 - t * 5.0)) * 0.65 + n(vec2(q.x * 4.1 + 7.0, q.y * 5.0 - t * 8.5)) * 0.35, a = smoothstep(0.0, 0.32, f * 1.25 * k - q.y * 0.82 + 0.1);
  gl_FragColor = vec4(mix(vec3(1.5, 0.22, 0.03), vec3(2.2, 1.15, 0.32), smoothstep(0.35, 0.95, a * (1.15 - q.y))) * a * 0.27, 1.0); }` })); flames.frustumCulled = false; flames.visible = false; group.add(flames);

  // --- the eye, on its carriage ---
  const car = new THREE.Group(), ball = new THREE.Group(); group.add(car); car.add(ball);
  const rig = [box(1.9, 0.5, 1.5, 0, 3.2, 0), box(0.5, 1.7, 0.5, 0, 2.3, 0), box(3.9, 0.36, 0.5, 0, 1.75, 0)]; for (const s of [-1, 1]) { rig.push(box(0.3, 2.1, 0.5, s * 1.85, 0.85, 0), cyl(0.28, 0.28, 0.5, 12).rotateZ(Math.PI / 2).translate(s * 1.75, 0, 0)); for (const z of [-0.5, 0.5]) rig.push(cyl(0.24, 0.24, 0.16, 12).rotateZ(Math.PI / 2).translate(s * 0.55, 3.55, z)); }
  const hull = new THREE.Mesh(boxUV(merge(rig), 0.4), iron); car.add(hull);
  const ring = [new THREE.TorusGeometry(1.45, 0.26, 8, 36), new THREE.TorusGeometry(1.12, 0.12, 6, 36).translate(0, 0, 0.2), new THREE.SphereGeometry(1.5, 22, 10, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2)];
  for (let i = 0; i < 14; i++) ring.push(cyl(0.08, 0.08, 0.36, 6).rotateX(Math.PI / 2).translate(Math.cos(i / 14 * TAU) * 1.45, Math.sin(i / 14 * TAU) * 1.45, 0.28));
  ball.add(new THREE.Mesh(boxUV(merge(ring), 0.4), iron));
  const blades = []; for (let i = 0; i < 10; i++) blades.push(box(0.68, 0.82, 0.05, 0.2, 0.73, 0).rotateY(0.25).rotateZ(i / 10 * TAU));
  const iris = new THREE.Mesh(merge(blades), new THREE.MeshLambertMaterial({ color: 0x77736c, side: THREE.DoubleSide })); iris.position.z = 0.12;
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); pupil.position.z = 0.2; ball.add(iris, pupil);
  const flare = K.halo(0, 0, 0.9, 3.6, 0xffffff, 0.3), beam = beamCone(SPOT_HALF, 26, 0xd8e8ff, 0.2); beam.frustumCulled = false; ball.add(flare); group.add(beam);
  const white = new THREE.Color(0xdcebff), red = new THREE.Color(0xff2a14), c = new THREE.Color(), to = V(0, 0, 0);
  return {
    group, moving: [car, beam, flames], hooks: rings.map((pos) => ({ pos })),
    /** aim the light: dir = unit vector, a = 0 searching .. 1 found, on = 0 dark .. 1 lit, hot = burning */
    look(dir, a, on = 1, hot = 0) {
      car.position.copy(EYE); beam.position.copy(EYE); atmo.uEyeP.value.copy(EYE);
      beam.lookAt(EYE.x - dir.x, EYE.y - dir.y, EYE.z - dir.z); ball.lookAt(to.copy(EYE).add(dir)); c.copy(white).lerp(red, a);
      beam.material.uniforms.c.value.copy(c); beam.material.uniforms.k.value = on * (0.2 + a * 0.22 + hot * 0.5);
      pupil.material.color.copy(c).multiplyScalar(0.05 + on * (4.5 + hot * 4)); flare.material.color.copy(c); flare.material.opacity = (0.3 + hot * 0.3) * on; iris.scale.setScalar(1 + a * 0.16);
    },
    update(t) {
      if (++tick % 2) turn(t); warn.color.setRGB(2.4 + Math.sin(t * 2.2) * 1.6, 0.16, 0.06); let any = false;
      for (let k = 0; k < 3; k++) { const h = fireAt(k, t); atmo.uFire.value.setComponent(k, h); beds[k].color.setRGB(0.1 + h * 2.0, 0.02 + h * h * 0.6, 0.006 + h * h * 0.2); any ||= h > 0.36; }
      flames.visible = any;
    },
  };
}
