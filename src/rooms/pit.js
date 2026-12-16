import * as THREE from 'three';
import * as K from '../kit.js';
import { CAST } from '../cast.js';
import { stage } from './common.js';
import { EDGES, PEN } from '../layout.js';
import { atmo, atmoPatch } from '../atmosphere.js';

const { V, TAU, box, cyl, merge, boxUV, rng } = K;
export const GS = 12.5, GG = 14, GIANT = V(0, -3.4, EDGES[5] - 9), ALTAR = 11.3, CORE = V(0, 13.5, EDGES[5] + 1.7);
const ring = (deg, r = 9.6) => [Math.sin(deg * Math.PI / 180) * r, PEN.z + Math.cos(deg * Math.PI / 180) * r];
/** the way up, round the wall: [angle from the door, height of its top, width, depth] */
export const LEDGES = [[-40, 2, 5.4, 3.6], [-80, 4, 5.4, 3.6], [-117, 6, 5.4, 3.8], [115, 8.4, 5.4, 3.8], [62, 10.2, 4.8, 3.4]];
/** and over, right under its face: two halves of a broken bridge [x, top, z, length] */
const SPANS = [[-3.7, 6.3, -90.3, 6], [3.7, 7.1, -90.5, 6]];
const SPAN_W = 3;
/** where you wake, the further up you have been */
export const RESTS5 = [0, 2, 3].map((i) => V(ring(LEDGES[i][0])[0], LEDGES[i][1] + 1.2, ring(LEDGES[i][0])[1])).concat(V(0, ALTAR + 1.2, CORE.z + 2.8));
export const REST5 = RESTS5[1];
export const RINGS5 = [V(0, 17, -92.6), V(4.2, 9.8, -84.4)];
/** its hands: how long it takes to fall, how far round it hurts, half of what you can stand on */
export const HAND = { aim: 1.5, lock: 0.55, drop: 0.2, down: 2.3, half: [1.6, 0.5, 2.5], mid: 0.35, set: -0.75, w: 2.15, l: 3.35, shock: 1.6 }; // w, l: half of what the open hand covers, across and along; set: where its palm sits from the middle of that; shock: how far past it the floor jumps
/** 1 on the edge of what the hand covers, less inside it: a square with round corners, fingers, thumb and all */
export const handAt = (x, z, grow = 0) => ((Math.abs(x) / (HAND.w + grow)) ** 4 + (Math.abs(z) / (HAND.l + grow)) ** 4) ** 0.25;
/** the same shape to draw on the floor; hole: how much of the middle is left out */
export function handMark(hole = 0) { const at = (k) => [...Array(48)].map((_, i) => { const a = i / 48 * TAU, c = Math.cos(a), n = Math.sin(a), r = k / handAt(c, n); return new THREE.Vector2(c * r, n * r); }), s = new THREE.Shape(at(1)); if (hole) s.holes.push(new THREE.Path(at(hole))); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); }

/** a hand of stone, palm down, fingers along +z */
function handGeo(s, r) {
  const L = [], knob = (w, h, d, x, y, z, rx = 0, ry = 0) => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = V(p.getX(i), p.getY(i), p.getZ(i)), k = 1 / Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)), m = 0.55 + 0.45 * k; q.multiplyScalar(m); p.setXYZ(i, q.x, q.y, q.z); } g.scale(w / 2, h / 2, d / 2).rotateX(rx).rotateY(ry).translate(x, y, z); L.push(g); };
  knob(2.9, 1.15, 2.7, 0, 0, -0.4); knob(1.9, 1.25, 1.6, 0, 0.1, -1.7);
  for (let f = 0; f < 4; f++) { const x = (f - 1.5) * 0.72, a = (f - 1.5) * 0.13, len = [1.15, 1.35, 1.3, 1.0][f]; let z = 0.75, y = 0.12, X = x; knob(0.74, 0.86, 0.7, x, 0.22, 0.7); for (let j = 0; j < 3; j++) { const l = len * (1 - j * 0.16), rx = [0.02, 0.22, 0.5][j]; knob(0.62 - j * 0.08, 0.62 - j * 0.09, l * 1.12, X + Math.sin(a) * l / 2, y - Math.sin(rx) * l / 2, z + Math.cos(a) * l / 2, rx, a); X += Math.sin(a) * l; z += Math.cos(a) * l * Math.cos(rx); y -= Math.sin(rx) * l; } knob(0.2, 0.2, 0.75, X + Math.sin(a) * 0.2, y - 0.12, z + 0.2, 0.55, a); }
  for (let j = 0, X = s * 1.35, z = -0.6; j < 2; j++) { knob(0.72 - j * 0.14, 0.7 - j * 0.12, 1.25, X + s * 0.35, -0.08 - j * 0.1, z + 0.45, 0.15, s * 0.65); X += s * 0.62; z += 0.85; }
  return merge(L);
}
/** one length of arm, from the origin up y, one metre long: stretched to fit */
function boneGeo(a, b, r) { const g = new THREE.CylinderGeometry(b, a, 1, 9, 8).translate(0, 0.5, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.42 * Math.sin(Math.min(1, y * 1.25) * Math.PI) ** 2 * (0.75 + 0.25 * Math.sin(i * 2.1)) + (r() - 0.5) * 0.3; p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k); } const o = g.toNonIndexed(), u = o.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 1.4, u.getY(i) * 1.6); o.computeVertexNormals(); return o; }

/* Room 5. A shaft of black glass over fire, and at the far side of it the thing the vault was built to hold. The Core is
   the nail in its chest, high up behind bars. Its hands have already torn loose: you climb while they come down. */
export function buildPit(b, { X, Z4, Z5 }) {
  const { group, put } = stage(b.scene), R = rng(33), T = PEN.h, CZ = PEN.z, solid = (...a) => b.shellBox(...a);
  /* The lens may stand outside the round wall, or there would be no room for it whenever your back is against the stone.
     From out there, whatever of the shaft is nearer than the thief is cut away. */
  const CUT = `#include <clipping_planes_fragment>
  { vec3 T = uSeeT.xyz - uSeeC.xyz; float L = length(T); if (length(uSeeC.xz - vec2(0.0, ${PEN.z.toFixed(1)})) > ${(PEN.r - 0.7).toFixed(1)} && uSeeC.z < ${(Z4 - 0.5).toFixed(1)} && dot(vAtmo - uSeeC.xyz, T / L) < L - 0.45) discard; }`, open = [];
  const cut = (m) => { m.onBeforeCompile = (sh) => { atmoPatch(sh, 1); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', CUT); }; m.customProgramCacheKey = () => 'pitcut'; return m; };
  const glass = new THREE.MeshLambertMaterial({ color: 0x4a464e, flatShading: true, side: THREE.DoubleSide }), dark = new THREE.MeshLambertMaterial({ color: 0x2a2624 }), rock = K.matte('rock', 0xa79fa2), slab = K.matte('rock', 0xd8cfcc);
  const cutLine = (m) => { m.onBeforeCompile = (sh) => { sh.uniforms.uSeeC = atmo.uSeeC; sh.uniforms.uSeeT = atmo.uSeeT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmo;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvAtmo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmo; uniform vec4 uSeeC, uSeeT;').replace('#include <clipping_planes_fragment>', CUT); }; m.customProgramCacheKey = () => 'pitline'; return m; };
  cut(glass);
  const gl = (l) => { const g = merge(l); g.computeVertexNormals(); return g; };
  // --- what you can't walk through: a ring of panels, and a pier either side of the opening ---
  for (const s of [-1, 1]) { for (let a = 26; a < 136; a += 18) { const [x, z] = ring(s * a, PEN.r + 0.5); open.push(solid(x, T / 2 - 1, z, 3.95, T + 2, 1, null, s * a * Math.PI / 180).userData.collider.handle); } solid(s * 10.5, T / 2, (Z5 - 0.5 + CZ - 8.3) / 2, 5, T, CZ - 8.3 - Z5 + 0.5); }
  solid(0, (10 + T) / 2, Z4, 2 * X + 2, T - 10, 0.8); solid(0, T + 0.5, (Z4 + Z5) / 2, 2 * X + 2, 1, Z4 - Z5 + 2);
  // --- the shaft: faceted glass all the way up ---
  const sheet = (w, h, nx, ny, amp) => { const g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + (R() - 0.5) * w / nx * 0.8, p.getY(i) + (R() - 0.5) * h / ny * 0.5, -R() * amp); return g.toNonIndexed(); };
  const near = [], far = [];
  for (const s of [-1, 1]) {
    const g = new THREE.PlaneGeometry(1, 1, 13, 10), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const e = Math.abs(p.getX(i)) > 0.49, a = s * (12 + (p.getX(i) + 0.5) * 124 + (e ? 0 : (R() - 0.5) * 6)), [x, z] = ring(a, PEN.r - 0.1 + R() * 1.1); p.setXYZ(i, x, (p.getY(i) + 0.5) * (T + 2) - 0.6 + (e ? 0 : (R() - 0.5) * 1.6), z); }
    near.push(g.toNonIndexed());
    near.push(sheet(5, T + 2, 3, 9, 0.7).translate(s * 10.5, T / 2, CZ - 8.2), sheet(6, T + 2, 3, 9, 0.7).rotateY(-s * Math.PI / 2).translate(s * 7.9, T / 2, CZ - 11));
    far.push(sheet(20, 46, 8, 9, 3).rotateY(-s * Math.PI / 2).translate(s * (X + 3), 5, Z5 - 10));
    for (let i = 0; i < 7; i++) { const h = 2.5 + R() * 5, [x, z] = ring(s * (28 + i * 17 + R() * 6), 11.5); near.push(new THREE.ConeGeometry(0.45 + R() * 0.5, h, 5).rotateY(R() * 6).rotateZ(s * R() * 0.12).translate(x, h / 2 - 0.4, z)); }
    for (let i = 0; i < 6; i++) { const h = 4 + R() * 7, [x, z] = ring(s * (15 + i * 24 + R() * 8), 6 + R() * 5); near.push(new THREE.ConeGeometry(0.5 + R() * 0.9, h, 5).rotateX(Math.PI).rotateY(R() * 6).translate(x, T + 0.3 - h / 2, z)); }
  }
  near.push(sheet(28, 30, 9, 9, 1.8).rotateX(Math.PI / 2).translate(0, T + 0.4, CZ)); put(gl(near), glass);
  // fire behind the glass: thin cracks running up the wall
  const vein = []; for (let i = 0; i < 7; i++) { let a = (i < 4 ? 1 : -1) * (34 + (i % 4) * 28 + R() * 8), y = 0; const w = 0.025 + R() * 0.03, top = 7 + R() * 12; while (y < top) { const h = 0.7 + R() * 1.3, a2 = a + (R() - 0.5) * 9, k = w * (1 - y / top * 0.8), [x, z] = ring(a, PEN.r - 0.16), [x2, z2] = ring(a2, PEN.r - 0.16), g = new THREE.BufferGeometry(), tx = Math.cos(a * Math.PI / 180) * k, tz = -Math.sin(a * Math.PI / 180) * k; g.setAttribute('position', new THREE.Float32BufferAttribute([x - tx, y, z - tz, x + tx, y, z + tz, x2 + tx, y + h, z2 + tz, x - tx, y, z - tz, x2 + tx, y + h, z2 + tz, x2 - tx, y + h, z2 - tz], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(18), 3)); vein.push(g); a = a2; y += h; } }
  const veinM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.1, 0.035), side: THREE.DoubleSide, fog: false }); put(merge(vein), cutLine(veinM));
  const beyond = new THREE.Group(); group.add(beyond); // everything past the back wall: the pit it stands in
  const back = [sheet(44, 60, 12, 12, 4).translate(0, 8, Z5 - 24), sheet(34, 28, 8, 6, 3).rotateX(Math.PI / 2).translate(0, T + 3, Z5 - 11)];
  const pit = new THREE.Mesh(gl(far), glass), shut = new THREE.Mesh(gl(back), new THREE.MeshLambertMaterial({ color: 0x0c090b, flatShading: true, side: THREE.DoubleSide })); beyond.add(shut, pit);
  const doorway = new THREE.Path(); doorway.moveTo(-3, 0); doorway.lineTo(-3, 6); doorway.lineTo(3, 6); doorway.lineTo(3, 0); doorway.closePath();
  put(boxUV(merge([K.wall(-X - 1, X + 1, T + 1, [doorway], 0.3).translate(0, 0, Z4 - 0.25), box(0.6, 6.4, 0.6, -3.3, 3.2, Z4 - 0.5), box(0.6, 6.4, 0.6, 3.3, 3.2, Z4 - 0.5), box(7.2, 0.6, 0.6, 0, 6.3, Z4 - 0.5)]), 0.2), rock);

  // --- the way up: ledges broken out of the wall, a bridge in two halves, the altar ---
  const rough = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d, Math.ceil(w / 0.8), 1, Math.ceil(d / 0.8)), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), e = Math.abs(Math.abs(p.getX(i)) - w / 2) < 0.01 || Math.abs(Math.abs(p.getZ(i)) - d / 2) < 0.01, j = H(p.getX(i), p.getZ(i), w); if (e) { p.setX(i, p.getX(i) * (1 + (j - 0.6) * 0.1)); p.setZ(i, p.getZ(i) * (1 + (H(p.getZ(i), p.getX(i), d) - 0.6) * 0.14)); } if (y < 0) p.setY(i, y - j * 0.5); } return g; };
  const H = (x, y, s) => { const v = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + s) * 43758.5453; return v - Math.floor(v); };
  const steps = [], hang = [], lit = [];
  for (const [a, y, w, d] of LEDGES) {
    const [x, z] = ring(a, 11.5 - d / 2), q = a * Math.PI / 180; solid(x, y - 0.35, z, w, 0.7, d, null, q);
    steps.push(rough(w, 0.7, d).rotateY(q).translate(x, y - 0.35, z)); for (let i = 0; i < 3; i++) { const h = 1.2 + R() * 1.6, [cx, cz] = ring(a + (i - 1) * 8, 10.6); steps.push(new THREE.ConeGeometry(0.75, h, 5).rotateX(Math.PI).rotateY(R() * 6).translate(cx, y - 0.6 - h / 2, cz)); }
    const [ex, ez] = ring(a, 11.5 - d); lit.push(box(w * 0.82, 0.035, 0.05).rotateY(q).translate(ex, y + 0.012, ez));
  }
  for (const [x, y, z, l] of SPANS) { solid(x, y - 0.3, z, l, 0.6, SPAN_W); steps.push(rough(l, 0.6, SPAN_W).translate(x, y - 0.3, z)); for (const e of [-1, 1]) hang.push(K.chain(V(x + e * l * 0.32, y, z), V(x + e * l * 0.32, T, z + e), 0.24)); lit.push(box(l * 0.9, 0.03, 0.04, x, y + 0.012, z + SPAN_W / 2 - 0.05)); }
  solid(0, ALTAR - 0.4, (CZ - 6.5 + Z5) / 2, 16, 0.8, CZ - 6.5 - Z5);
  steps.push(rough(16.6, 0.8, CZ - 6.5 - Z5).translate(0, ALTAR - 0.4, (CZ - 6.5 + Z5) / 2)); for (let i = 0; i < 10; i++) { const h = 1.5 + R() * 3; steps.push(new THREE.ConeGeometry(0.9, h, 5).rotateX(Math.PI).rotateY(R() * 6).translate(-7.2 + i * 1.6, ALTAR - 0.8 - h / 2, CZ - 7.6 - R() * 2)); }
  for (let i = 0; i < 3; i++) steps.push(new THREE.CylinderGeometry(2 - i * 0.45, 2.2 - i * 0.45, 0.16, 8).translate(CORE.x, ALTAR + 0.08 + i * 0.16, CORE.z)); steps.push(new THREE.CylinderGeometry(0.5, 0.95, 0.7, 8).translate(CORE.x, ALTAR + 0.8, CORE.z)); solid(CORE.x, ALTAR + 0.5, CORE.z, 1.6, 1, 1.6);
  lit.push(box(15, 0.035, 0.06, 0, ALTAR + 0.012, CZ - 6.45));
  put(boxUV(merge(steps), 0.2), slab, { cast: true }); put(merge(lit), K.glow(0xff4a22, 1.5));
  for (const h of RINGS5) { hang.push(new THREE.TorusGeometry(0.6, 0.1, 6, 24).translate(h.x, h.y, h.z), K.chain(V(h.x, T, h.z), V(h.x, h.y + 0.6, h.z), 0.22)); group.add(K.halo(h.x, h.y, h.z, 2.6, 0xff7a40, 0.3)); }
  // the cold lamp over the one place it can't reach
  const [lx, lz] = ring(-117, 11.1); hang.push(K.cage(0.22, 0.4).translate(lx, 8.8, lz)); put(new THREE.SphereGeometry(0.13, 8, 6).translate(lx, 9, lz), K.glow(0x7fe6ff, 2.5)); group.add(K.halo(lx, 9, lz, 2.4, 0x6fdcff, 0.4));
  put(merge(hang), dark);

  // --- the giant ---
  const stone = K.matte('rock', 0xe6dcdc), sit = (b2) => { b2.spine.rotation.x = -0.2; b2.chest.rotation.x = -0.1; };
  const fig = K.figure(CAST.moth, sit, ['armL', 'foreL', 'armR', 'foreR']), giant = new THREE.Group(); giant.position.copy(GIANT); giant.rotation.y = Math.PI; beyond.add(giant);
  const body = new THREE.Mesh(boxUV(fig.body.scale(GG, GG, GG), 0.13), stone), skull = new THREE.Group(), face = new THREE.Mesh(boxUV(fig.head.scale(GG, GG, GG), 0.13), stone);
  skull.position.copy(fig.neck).multiplyScalar(GG); skull.rotation.x = 0.12; skull.add(face); giant.add(body, skull); const plug = new THREE.MeshBasicMaterial({ color: 0x060304, fog: false }), throat = (n, S) => new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9).scale(S * 0.1, S * 0.15, S * 0.085).translate(n.x * S, (n.y - 0.07) * S, n.z * S), plug); giant.add(throat(fig.neck, GG));
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }), sockets = (S) => merge([-1, 1].map((s) => new THREE.SphereGeometry(0.034, 10, 7).scale(1.35, 0.6, 0.7).rotateZ(-s * 0.18).translate(s * 0.062, 0.135, -0.158))).scale(S, S, S);
  const eyes = new THREE.Mesh(sockets(GG), eyeM); skull.add(eyes);
  const held = [], taut = [], CY = fig.neck.y * GG + GIANT.y; // still chained by the neck and the ribs
  for (const s of [-1, 1]) { held.push(K.chain(V(s * 1.6, CY - 0.6, GIANT.z + 2), V(s * 14, T, Z5 - 3), 1, 0.6), K.chain(V(s * 3, CY - 5, GIANT.z + 2.4), V(s * 14.5, 12, Z5 - 2), 0.9, 0.9), K.chain(V(s * 3, CY - 8, GIANT.z + 2.4), V(s * 14.5, 3, Z5 - 3), 0.9, 0.8)); taut.push(K.chain(V(s * 0.8, CORE.y, CORE.z), V(s * 8, CORE.y - 1.2, CORE.z + 0.6), 0.28, 0.4), K.chain(V(s * 0.8, CORE.y, CORE.z), V(s * 8, CORE.y + 5, CORE.z + 0.6), 0.28, 0.3)); }
  const chains = new THREE.Mesh(merge(held), dark); beyond.add(chains); const links = put(merge(taut), dark);
  const fire = K.halo(0, 4, Z5 - 4, 26, 0xff2a1a, 0.1); beyond.add(fire);

  // --- its arms: torn free, far longer than they should be ---
  const arms = new THREE.Group(); b.scene.add(arms); const fore = boneGeo(0.72, 1.15, R), upper = boneGeo(1.15, 1.5, R), joint = boxUV(new THREE.IcosahedronGeometry(1.35, 1), 0.3), UP = V(0, 1, 0), _d = V(0, 0, 0), _e = V(0, 0, 0), _w = V(0, 0, 0), _q = new THREE.Quaternion();
  const span = (m, from, to) => { _d.subVectors(to, from); const l = _d.length(); m.position.copy(from); m.quaternion.setFromUnitVectors(UP, _d.divideScalar(l)); m.scale.set(1, l, 1); };
  const hands = [-1, 1].map((s) => {
    const g = new THREE.Group(), m = new THREE.Mesh(boxUV(handGeo(s, R), 0.3), stone), cuff = new THREE.Mesh(merge([new THREE.TorusGeometry(1.05, 0.26, 7, 14).translate(0, 0.35, -2.6), K.chain(V(s * 0.9, -0.2, -2.7), V(s * 1.5, -3.4, -2.9), 0.42)]), dark), f = new THREE.Mesh(fore, stone), u = new THREE.Mesh(upper, stone), el = new THREE.Mesh(joint, stone), sh = new THREE.Mesh(joint, stone);
    sh.scale.setScalar(1.35); for (const k of [m, f, u, el, sh, cuff]) { k.frustumCulled = false; k.receiveShadow = true; } m.castShadow = f.castShadow = true; g.add(m, cuff); arms.add(g, f, u, el, sh);
    const R0 = b.R, vel = V(0, 0, 0), bd = b.world.createRigidBody(R0.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -60, 0)), col = b.world.createCollider(R0.ColliderDesc.cuboid(...HAND.half).setTranslation(0, 0, HAND.mid), bd); bd.userData = { vel }; col.setEnabled(false);
    const shoulder = V(s * 4.6, CY - 2.6, GIANT.z + 0.4), home = V(s * 6.2, 17.5, Z5 - 3.4);
    return { s, g, f, u, el, sh, body: bd, col, vel, shoulder, home, pos: home.clone(), tilt: 0.9, mode: 'rest', t: 0 };
  });
    /** put a hand where the danger code says it is, and the arm after it */
  function poseHand(h) {
    h.g.position.copy(h.pos); h.g.rotation.set(h.tilt, h.s * -0.12 + (h.pos.x - h.shoulder.x) * 0.02, 0);
    _w.set(0, 0.35, -2.5).applyEuler(h.g.rotation).add(h.pos); const d = _w.distanceTo(h.shoulder);
    _e.lerpVectors(_w, h.shoulder, 0.5); _e.y += Math.max(1.5, d * 0.2); _e.x += h.s * Math.max(1.2, 5 - d * 0.12); h.el.position.copy(_e); h.sh.position.copy(h.shoulder); span(h.f, _w, _e); span(h.u, _e, h.shoulder);
  }
  hands.forEach(poseHand);

  // --- the one that gets out: reaching, seen only in the escape ---
  const grab = (b2) => { b2.spine.rotation.x = -0.5; b2.chest.rotation.x = -0.25; b2.armL.rotation.x = 1.75; b2.armR.rotation.x = 1.45; b2.armL.rotation.z = -0.3; b2.armR.rotation.z = 0.35; b2.foreL.rotation.x = 0.35; b2.foreR.rotation.x = 0.6; };
  const hunt = new THREE.Group(), hf = K.figure(CAST.moth, grab), hb = new THREE.Mesh(boxUV(hf.body.scale(GS, GS, GS), 0.13), stone), hh = new THREE.Group();
  hh.position.copy(hf.neck).multiplyScalar(GS); hh.add(new THREE.Mesh(boxUV(hf.head.scale(GS, GS, GS), 0.13), stone), new THREE.Mesh(sockets(GS), K.glow(0xff3a14, 5))); hh.rotation.x = 0.25; hunt.add(hb, hh, throat(hf.neck, GS)); hunt.visible = false; b.scene.add(hunt);

  // --- embers ---
  const em = new THREE.BufferGeometry(), N = 220, ep = new Float32Array(N * 3); for (let i = 0; i < N; i++) ep.set([(R() - 0.5) * 24, R() * 24, Z4 - R() * 28], i * 3); em.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  const emb = new THREE.Points(em, new THREE.PointsMaterial({ color: new THREE.Color(2.4, 0.5, 0.2), size: 0.06, transparent: true, opacity: 0.85, depthWrite: false })); emb.frustumCulled = false; group.add(emb);
  const cold = new THREE.Color(0x000000), hot = new THREE.Color(6, 1.1, 0.4);
  return {
    open, group, giant, hunt, beyond, hh, hands, poseHand, moving: [arms], hooks: RINGS5.map((pos) => ({ pos })),
    /** a = 0 dead stone .. 1 awake; x: what it is looking at */
    stir(a, t, x = 0) { eyeM.color.copy(cold).lerp(hot, a * a); skull.rotation.x = 0.12 + a * 0.3 + Math.sin(t * 0.7) * 0.02; skull.rotation.y = THREE.MathUtils.clamp(x * 0.05, -0.45, 0.45) * a; veinM.color.setRGB(0.6 + a * 1.3, 0.05 + a * 0.14, 0.02 + a * 0.03); giant.position.x = GIANT.x + (a > 0.3 ? Math.sin(t * 23) * 0.05 * a : 0); giant.position.y = GIANT.y + Math.sin(t * 0.9) * 0.14; },
    free(v) { chains.visible = links.visible = shut.visible = fire.visible = !v; giant.visible = arms.visible = true; hunt.visible = false; giant.position.copy(GIANT); arms.position.y = 0; },
    /** the escape: s seconds after the Core came loose, with the storm at z. Returns true on the frame it breaks through behind you */
    chase(s, t, z, p, dt) {
      if (s < 2.3) { const d = Math.max(0, s - 1.1); eyeM.color.copy(hot).multiplyScalar(1.5); skull.rotation.x = 0.12 + Math.min(1, s * 2.5) * 0.3; skull.rotation.y = 0; giant.position.y = GIANT.y - d * d * 30; arms.position.y = -d * d * 30; return false; } // it looks at you; then it is gone
      const first = !hunt.visible; hunt.visible = true; giant.visible = arms.visible = false;
      const u = Math.min(1, (s - 2.3) / 1.1), up = 1 - (1 - u) ** 3, reach = Math.sin(t * 2.1) * 1.6;
      hunt.position.set(THREE.MathUtils.damp(hunt.position.x, p.x * 0.7, 1.4, dt), -34 + up * 22.5 + Math.sin(t * 1.3) * 0.5 + p.y * 0.25, z + 9.5 - reach); hunt.rotation.set(-0.12 - 0.06 * Math.sin(t * 2.1), THREE.MathUtils.clamp((hunt.position.x - p.x) * 0.05, -0.3, 0.3), Math.sin(t * 1.05) * 0.05);
      hh.rotation.y = THREE.MathUtils.clamp((hunt.position.x - p.x) * 0.06, -0.5, 0.5); return first;
    },
    update(t, dt = 0.016) { for (let i = 0; i < N; i++) { ep[i * 3 + 1] += dt * (0.5 + (i % 7) * 0.12); ep[i * 3] += Math.sin(t + i) * dt * 0.2; if (ep[i * 3 + 1] > 24) ep[i * 3 + 1] = 0; } em.attributes.position.needsUpdate = true; },
  };
}
