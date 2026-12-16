import * as THREE from 'three';
import * as K from '../kit.js';
import { CANDLES, atmoPatch } from '../atmosphere.js';
import { floorMaterial } from '../floor.js';
import { SLUICE } from '../layout.js';
import { stage, beams } from './common.js';

const { V, TAU, box, cyl, merge, boxUV, rng } = K;
export const WATER = 0.2, ROOF = V(-0.6, 10.7, -64.6), ROOF_DIR = V(0, -1, 0.04).normalize();
/** the tide: where it stands when you arrive, and how far it comes up */
export const TIDE = { low: 1.3, high: 3.9, rate: 0.078 };
/** the halfway shelf, the sluice in the floor and the tongue you walk up into the mouth on */
export const REST4 = V(-7.2, 4.3, -61.5), TONGUE = { half: 2.9, z0: -67.8, z1: -73, top: 2.95 };
/** what the scarf can catch: the old drowned thieves hung rings from the broken ribs */
const RINGS = [V(0, 7.5, -49.6), V(-1.4, 8.1, -56.4), V(-3, 8.3, -66), V(3.2, 8.3, -69.6), V(4.6, 8.2, -61.6)];
/** flat stones on the floor: once the water is gone, step on these and nothing hears you */
export const STONES = [[0.3, -47.2, 1], [-0.7, -49.5, 0.95], [0.6, -51.7, 1], [-0.4, -53.9, 1], [-1.6, -56.2, 1.05], [-2.6, -58.5, 1], [-3, -60.9, 1.05], [-2.1, -63.2, 1.1], [-0.6, -65.2, 1.05], [0.4, -67.2, 1]];

/* The shape of it, seen from above: a landing, a throat barely wider than your arms, then the belly, round as a drum and cut
   off flat where the face is. w is half the width at z, h the height of the roof */
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function hollow(z) {
  const throat = 3.4 + 1.6 * smooth(-46.4, -44.6, z), d = -66 - z, q = d / (d < 0 ? 12.2 : 24), belly = Math.abs(q) < 1 ? 12.4 * Math.sqrt(1 - q * q) : 0, w = Math.max(throat, belly);
  return { w, h: 9 + 3.2 * smooth(4, 9, w) };
}

const S = 8.6, FACE_Y = 8.6; // the face's scale and the height of its middle

/** the face's relief: brow, sockets, closed lids, nose, lips. Pure function, so the lids can be cut out of it */
const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
function relief(x, y) {
  const e = 1 - (x / 1.02) ** 2 - (y / (y > 0 ? 1.3 : 1.42)) ** 2, ax = Math.abs(x); let h = e > 0 ? Math.sqrt(e) * 0.85 : e * 1.6;
  h += 0.16 * bump(ax, y, 0.36, 0.42, 0.34, 0.09) - 0.26 * bump(ax, y, 0.38, 0.2, 0.2, 0.15) + 0.2 * bump(ax, y, 0.38, 0.17, 0.17, 0.11) - 0.07 * bump(ax, y, 0.38, 0.09 + (ax - 0.38) ** 2 * 1.6, 0.2, 0.018);
  h += 0.3 * bump(x, y, 0, -0.1, 0.1, 0.3) * (y > -0.3 ? 1 : 0.6) + 0.2 * bump(x, y, 0, -0.24, 0.14, 0.09) + 0.08 * bump(ax, y, 0.13, -0.27, 0.06, 0.06);
  return h + 0.07 * bump(ax, y, 0.56, -0.12, 0.2, 0.2) - 0.06 * bump(ax, y, 0.5, -0.5, 0.16, 0.2) + (K.fbm(x / 3 + 3, y / 3 + 3, 10, 4, 2) - 0.5) * 0.05;
}

/* Room 4. A drowned tomb inside the ribs of something enormous. You go down its throat and swing along its bones while the
   water climbs after you. The way out is the mouth of a buried giant, and it is only asleep: every splash carries to it. */
export function buildTomb(b, { X, Z3, Z4 }) {
  const { group, put } = stage(b.scene), R = rng(21), mid = (Z3 + Z4) / 2, L = Z3 - Z4;
  const rock = K.matte('rock', 0xa89a86, { side: THREE.DoubleSide }), bone = K.matte('bone', 0xd2bf9c), stoneM = K.matte('rock', 0xbcae98);

  // --- the cave ---
  const skin = (a, z) => 1 - (K.fbm(a / TAU + 2, z / 60 + 2, 14, 4, 3) - 0.5) * 0.26;
  const zs = []; for (let z = Z3 - 0.2; z > Z4 + 0.2; z -= z < -52.8 && z > -58.5 ? 0.3 : z < -44 && z > -47.5 ? 0.5 : 1) zs.push(z); zs.push(Z4 + 0.2);
  const cave = new THREE.CylinderGeometry(1, 1, 1, 56, zs.length - 1, true, -1.75, 3.5).rotateX(-Math.PI / 2), cp = cave.attributes.position;
  { const row = 57; for (let i = 0; i < cp.count; i++) { const z = zs[zs.length - 1 - Math.floor(i / row)] ?? zs[0], { w, h } = hollow(z), x = cp.getX(i), y = cp.getY(i), k = skin(Math.atan2(y, x), z); cp.setXYZ(i, x * w * k, y * h * k, z); } }
  cave.computeVertexNormals(); put(boxUV(cave, 0.13), rock);
  // what stops you: upright stone along the curve, stepping in as the roof closes over
  for (let z = Z3 - 0.8; z > Z4; z -= 0.8) for (const [y0, y1] of [[0, 4], [4, 7], [7, 10]]) for (const s of [-1, 1]) {
    const { w, h } = hollow(z), m = Math.min((y0 + y1) / 2 / h, 0.93), x = Math.min(11.6, w * Math.sqrt(1 - m * m) * skin(s > 0 ? Math.asin(m) : Math.PI - Math.asin(m), z) - 0.1);
    b.shellBox(s * (x + 12.4) / 2, (y0 + y1) / 2, z, 12.4 - x, y1 - y0, 0.82, null);
  }
  // the wall you came through, with the vent high in it
  const vent = new THREE.Path(); vent.moveTo(-1.6, 3); vent.lineTo(-1.6, 5.2); vent.lineTo(1.6, 5.2); vent.lineTo(1.6, 3); vent.closePath();
  put(boxUV(merge([K.wall(-X - 2, X + 2, 14, [vent], 0.3).translate(0, 0, Z3 - 0.25), box(8, 0.6, 4.6, 0, 2.7, -42.7), ...[-3.2, 3.2].map((x) => cyl(0.5, 0.8, 2.6, 7).translate(x, 1.2, -44.2))]), 0.2), stoneM, { cast: true });

  // --- ribs and spine: they follow the hollow, so you can see where it opens ---
  const ribs = [], rib = (z, s, reach = 1) => {
    const { w, h } = hollow(z), tight = w < 5.5, o = tight ? 0.1 : 0, r = tight ? 0.3 : 0.5;
    const at = [V(s * (0.8 + o) * w, -0.5, z + 1.2), V(s * (0.9 + o * 0.5) * w, h * 0.26, z + 0.5), V(s * (0.82 + o * 0.5) * w, h * 0.6, z), V(s * 0.49 * w, h * 0.86, z - 0.4), V(s * 0.05 * w, h * 0.94, z - 0.8)];
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(reach < 1 ? at.slice(0, 4) : at), 26, r, 8), c = g.parameters.path, p = g.attributes.position;
    for (let i = 0; i <= 26; i++) { const t = i / 26, q = c.getPointAt(t), k = reach < 1 ? 1.1 - t * 0.9 : 0.32 + Math.sin(t * Math.PI * 0.9 + 0.35) * 0.7; for (let j = 0; j <= 8; j++) { const n = i * 9 + j; p.setXYZ(n, q.x + (p.getX(n) - q.x) * k, q.y + (p.getY(n) - q.y) * k, q.z + (p.getZ(n) - q.z) * k * 1.5); } }
    g.computeVertexNormals(); ribs.push(g);
  };
  for (const z of [-46.8, -49.2, -51.6, -54.4, -57.4, -60.6, -63.8, -67, -70.2, -73.2]) {
    const { h } = hollow(z), k = h < 10 ? 0.6 : 1, y = h * 0.95; rib(z, -1, z === -63.8 ? 0.8 : 1); rib(z, 1, z === -60.6 ? 0.8 : 1); // two of them are broken off short
    ribs.push(cyl(0.95, 1.05, 1.7, 10).rotateX(Math.PI / 2).scale(k, 0.8 * k, 1).translate(0, y, z - 0.8), cyl(1.25, 1.25, 0.4, 10).rotateX(Math.PI / 2).scale(k, k, 1).translate(0, y, z - 1.8), cyl(0.12, 0.42, 1.6 * k, 7).rotateX(Math.PI + 0.35).translate(0, y - 1.1 * k, z - 0.6), box(3.6 * k, 0.5 * k, 0.6, 0, y + 0.1, z - 0.8));
  }
  put(boxUV(merge(ribs), 0.35), bone);
  const iron = K.matte('iron', 0x8b8378), ring = [], spark = [];
  for (const h of RINGS) { ring.push(new THREE.TorusGeometry(0.6, 0.1, 6, 24).translate(h.x, h.y, h.z), K.chain(V(h.x * 0.8, hollow(h.z).h * 0.96, h.z), V(h.x, h.y + 0.6, h.z), 0.22)); for (const s of [-1, 1]) { const x = h.x + s * 0.6; ring.push(cyl(0.07, 0.1, 0.12, 6).translate(x, h.y + 0.1, h.z)); spark.push(new THREE.SphereGeometry(0.05, 5, 4).scale(1, 2, 1).translate(x, h.y + 0.26, h.z)); } group.add(K.halo(h.x, h.y + 0.2, h.z, 2.6, 0xff9a50, 0.26)); }
  put(merge(ring), iron); put(merge(spark), K.glow(0xffc88a, 3));

  // --- the shelf halfway, the shelf with the treasure, the sluice ---
  const piers = []; for (const [x, z, w, d] of [[-8.6, -61.5, 6, 4], [9, -66.4, 5.4, 3.6]]) {
    b.shellBox(x, 1.55, z, w, 3.1, d, null); const L = []; // courses of rough blocks, each a little out of true
    for (let k = 0; k < 4; k++) { const n = 3, y = 0.36 + k * 0.76; for (let i = 0; i < n; i++) L.push(box(w / n - 0.05, 0.72, d - 0.12 + R() * 0.2, x - w / 2 + (i + 0.5) * w / n, y, z + (R() - 0.5) * 0.12)); }
    L.push(box(w + 0.16, 0.22, d + 0.16, x, 3, z)); piers.push(...L);
  }
  put(boxUV(merge(piers), 0.25), stoneM, { cast: true });
  const [qx, qz] = SLUICE, frame = []; for (const [a, c] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) frame.push(box(0.28, 4.8, 0.28, qx + a * 2.2, 2.2, qz + c * 2.2), K.chain(V(qx + a * 2.2, 4.6, qz + c * 2.2), V(qx + a * 1.4, 10.6, qz + c * 1.4), 0.2));
  for (const s of [-1, 1]) frame.push(box(4.68, 0.24, 0.24, qx, 4.5, qz + s * 2.2), box(0.24, 0.24, 4.68, qx + s * 2.2, 4.5, qz));
  put(boxUV(merge(frame), 0.5), iron); group.add(K.halo(qx, 3.6, qz, 7, 0xffb54a, 0.42), K.halo(qx, 8.4, qz, 5, 0xffb54a, 0.3));
  put(merge([new THREE.TorusGeometry(1.15, 0.12, 8, 30), box(2.2, 0.12, 0.12, 0, 0, 0), box(0.12, 2.2, 0.12, 0, 0, 0)]).translate(qx, 5.9, qz + 2.2), K.glow(0xffc060, 2.4)); // a lit wheel over it, seen from anywhere in the room
  put(merge([new THREE.OctahedronGeometry(0.2).translate(-10.6, 4.9, -60.3), new THREE.OctahedronGeometry(0.12).translate(-10.5, 4.45, -60.2)]), K.glow(0x9ff0ff, 2.6)); put(boxUV(merge([cyl(0.08, 0.14, 1.4, 8).translate(-10.6, 3.8, -60.3), cyl(0.34, 0.42, 0.2, 8).translate(-10.6, 3.2, -60.3)]), 0.4), iron); group.add(K.halo(-10.6, 4.8, -60.3, 3.2, 0x66d8ee, 0.5)); // the cold lamp: rest here

  // --- its tongue, lolling out of the mouth and down under the water: the way in ---
  const T = TONGUE, end = Z4 - 0.4, hull = []; for (const s of [-1, 1]) hull.push(s * T.half, 0, T.z0, s * T.half, T.top, T.z1, s * T.half, T.top, end, s * T.half, -0.3, end, s * T.half, -0.3, T.z0);
  b.world.createCollider(b.R.ColliderDesc.convexHull(new Float32Array(hull)));
  const tg = new THREE.PlaneGeometry(2, 1, 14, 40), tp = tg.attributes.position;
  for (let i = 0; i < tp.count; i++) { const u = tp.getX(i), v = 0.5 - tp.getY(i), z = T.z0 + 0.5 + (end - T.z0 - 0.5) * v, y = z > T.z1 ? T.top * (T.z0 - z) / (T.z0 - T.z1) : T.top, w = T.half * (0.62 + 0.38 * smooth(0, 0.22, v)), e = Math.abs(u);
    tp.setXYZ(i, u * w, y - 0.02 - Math.max(0, e - 0.8) ** 2 * 60 * 0.45 - 0.07 * Math.exp(-((u / 0.07) ** 2)) + (K.fbm(u + 3, v * 4 + 3, 12, 3, 5) - 0.5) * 0.07, z); }
  tg.computeVertexNormals(); const side = []; for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(-T.z0 - 1, -0.3); sh.lineTo(-T.z1, T.top - 1); sh.lineTo(-end, T.top - 1); sh.lineTo(-end, -0.3); sh.closePath(); side.push(new THREE.ShapeGeometry(sh).rotateY(Math.PI / 2).translate(s * (T.half - 0.04), 0, 0)); }
  const tongue = [put(boxUV(tg, 0.3), K.matte('rock', 0x9a6a58, { side: THREE.DoubleSide })), put(boxUV(merge(side), 0.25), K.matte('rock', 0x7c5348, { side: THREE.DoubleSide }))];

  // --- stone eyes crowd the walls. all closed. for now ---
  const lid = boxUV(merge([new THREE.SphereGeometry(0.5, 10, 5, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1.25, 0.72, 0.5), new THREE.TorusGeometry(0.62, 0.085, 4, 16).scale(1.15, 0.72, 1)]), 0.5), N = 190, o = new THREE.Object3D();
  const eyes = new THREE.InstancedMesh(lid, stoneM, N); eyes.frustumCulled = false; group.add(eyes);
  const slit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 8, 5).scale(1.1, 0.34, 0.36), new THREE.MeshBasicMaterial({ color: 0x000000 }), N); slit.frustumCulled = false; group.add(slit);
  for (let i = 0; i < N; i++) {
    const s = R() < 0.5 ? -1 : 1, z = Z3 - 1.5 - R() * (L - 4), a = 0.12 + R() * 0.95, A = s > 0 ? a : Math.PI - a, k = skin(A, z) * 0.985, { w: rx, h: ry } = hollow(z);
    o.position.set(Math.cos(A) * rx * k, Math.sin(A) * ry * k, z); o.lookAt(0, 1.5, z); o.rotateZ((R() - 0.5) * 0.5); o.scale.setScalar((0.5 + R() * 0.8) * (rx < 5.5 ? 0.6 : 1)); o.updateMatrix(); eyes.setMatrixAt(i, o.matrix);
    o.translateZ(0.12 * o.scale.x); o.updateMatrix(); slit.setMatrixAt(i, o.matrix);
  }
  slit.visible = false;

  // --- roots ---
  const roots = []; for (let i = 0; i < 14; i++) { const s = i % 2 ? 1 : -1, z = -57 - R() * (Z4 * -1 - 60), w = hollow(z).w, x1 = s * (w * 0.5 + R() * 2); roots.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * w * 0.95, 6 + R() * 4, z), V(s * w * 0.87, 2.6, z + (R() - 0.5) * 3), V(s * w * 0.76, 0.25, z + (R() - 0.5) * 3), V((s * w * 0.7 + x1) / 2, 0.1, z + (R() - 0.5) * 4), V(x1, -0.2, z + (R() - 0.5) * 4)]), 22, 0.13 + R() * 0.2, 5)); }
  put(boxUV(merge(roots), 0.6), K.matte('rock', 0x3a2c22));

  // --- the face: the door is its mouth ---
  const n = 96, fg = new THREE.PlaneGeometry(2.8, 3.1, n, n), fp = fg.attributes.position;
  for (let i = 0; i < fp.count; i++) fp.setZ(i, relief(fp.getX(i), fp.getY(i)));
  const at = (x, y) => V(x * S, y * S + FACE_Y, Z4 + 0.1 + Math.max(0, relief(x, y)) * S * 0.36);
  for (let i = 0; i < fp.count; i++) { // the jaw is wrenched open round the doorway: whatever would block it is pulled aside
    let x = fp.getX(i) * S, y = fp.getY(i) * S + FACE_Y, z = Z4 + 0.1 + Math.max(-0.2, fp.getZ(i)) * S * 0.36; fp.setXYZ(i, x, y, z);
  }
  const keep = [], ix = fg.index.array; for (let i = 0; i < ix.length; i += 3) { let cx = 0, cy = 0; for (let k = 0; k < 3; k++) { cx += fp.getX(ix[i + k]) / 3; cy += fp.getY(ix[i + k]) / 3; } if (!(Math.abs(cx) < 3.15 && cy < 6.15) && cy > -0.5) keep.push(ix[i], ix[i + 1], ix[i + 2]); }
  fg.setIndex(keep); fg.computeVertexNormals();
  const skinM = K.matte('rock', 0xd6c4a6, { side: THREE.DoubleSide }); put(boxUV(fg, 0.12), skinM);
  // the seams of its closed lids, and the furrow between its brows
  const seam = []; for (const s of [-1, 1]) for (const [dy, r, w] of [[0.1, 0.13, 0.22], [0.31, 0.07, 0.2]]) { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 6 - 1, x = s * 0.38 + u * w; pts.push(at(x, dy + (dy < 0.2 ? u * u * 0.05 : -u * u * 0.06)).add(V(0, 0, 0.05))); } seam.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, r, 5)); }
  const lids = put(merge(seam), new THREE.MeshBasicMaterial({ color: 0x030201 }));
  // lips and broken teeth round the opening
  const mouth = []; const lip = new THREE.CatmullRomCurve3([V(-3.7, -0.4, 0), V(-3.75, 3, 0.35), V(-3.3, 6, 0.7), V(-1.5, 6.6, 1.1), V(0, 6.45, 1.2), V(1.5, 6.6, 1.1), V(3.3, 6, 0.7), V(3.75, 3, 0.35), V(3.7, -0.4, 0)]);
  mouth.push(new THREE.TubeGeometry(lip, 44, 0.55, 8).translate(0, 0, Z4 + 1.5)); put(boxUV(merge(mouth), 0.3), skinM);
  const teeth = []; for (let i = 0; i < 8; i++) { const x = -2.6 + i * 0.745; if (i === 5) continue; teeth.push(new THREE.CylinderGeometry(0.3, 0.16, 0.7 + R() * 0.45, 6).translate(x, 5.75, Z4 + 1.7)); } put(boxUV(merge(teeth), 0.5), bone);
  put(boxUV(merge([K.wall(-X - 2, X + 2, 14, [(() => { const p = new THREE.Path(); p.moveTo(-3, 0); p.lineTo(-3, 6); p.lineTo(3, 6); p.lineTo(3, 0); p.closePath(); return p; })()], 0.3).translate(0, 0, Z4 + 0.2), ...[-1, 1].map((s) => K.rubble(1, 16, [6, 2.4], 1, R).translate(s * 8.2, 0, Z4 + 2))]), 0.2), stoneM);
  // its eyes: balls behind lids that really lift
  const ball = new THREE.MeshBasicMaterial({ color: 0x000000 }), open = { value: 0 }, gaze = { value: new THREE.Vector2() };
  ball.onBeforeCompile = (sh) => { sh.uniforms.uOpen = open; sh.uniforms.uGaze = gaze; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform float uOpen; uniform vec2 uGaze;').replace('#include <dithering_fragment>', `float lid = abs(vP.y) - uOpen * 0.62 * sqrt(max(0.0, 1.0 - vP.x * vP.x * 1.15)); if (lid > 0.0 || vP.z < 0.0) discard;
      float r = length(vP.xy - uGaze); vec3 w = vec3(0.8, 0.86, 0.92) * (0.9 + 0.5 * uOpen); float ray = 0.7 + 0.3 * sin(atan(vP.y - uGaze.y, vP.x - uGaze.x) * 22.0);
      gl_FragColor = vec4(mix(mix(w, vec3(1.0, 0.16, 0.05) * 2.2 * ray, smoothstep(0.4, 0.36, r)), vec3(0.0), smoothstep(0.17, 0.14, r)) * smoothstep(0.0, -0.12, lid), 1.0);`); };
  const balls = [-1, 1].map((s) => { const p = at(s * 0.38, 0.17); const m = put(new THREE.SphereGeometry(1.5, 22, 14).scale(1, 0.8, 0.4), ball, { at: [p.x, p.y, p.z + 0.18] }); m.visible = false; return m; });

  // --- bones, rubble and stepping stones ---
  const st = STONES.map(([x, z, r]) => new THREE.CylinderGeometry(r * 0.92, r, 0.5, 7).rotateY(R() * 3).translate(x, WATER - 0.13, z)); put(boxUV(merge(st), 0.3), stoneM);
  const sk = []; for (const [x, z, y0] of [[-9.4, -70.4, 0.24], [9.6, -72.6, 0.24], [10, -67.2, 3.2], [2.6, -43.2, 3.1]]) { for (let i = 0; i < 14; i++) { const a = R() * TAU, r = R() * 1.1; sk.push({ p: [x + Math.cos(a) * r, y0 + (1.1 - r) * 0.55 * R(), z + Math.sin(a) * r], r: [(R() - 0.5) * 0.7, R() * TAU, (R() - 0.5) * 0.7], s: 1.4 }); } }
  for (const m of [K.instance(boxUV(K.skull(), 2), bone, sk), K.instance(K.sockets(), new THREE.MeshBasicMaterial({ color: 0x050302 }), sk)]) { m.castShadow = false; group.add(m); }
  // --- candles on shelves of stone at the water's edge ---
  const wax = [], fire = [], shelf = []; CANDLES.forEach(([x, y0, z, foot]) => { if (foot) shelf.push(cyl(0.75, foot > 2 ? 1.25 : 0.4, foot, 7).translate(x, y0 - foot / 2, z)); for (let i = 0; i < 9; i++) { const a = R() * TAU, r = R() ** 0.7 * 0.6, h = 0.18 + R() * 0.55 * (1.1 - r), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, w = 0.05 + R() * 0.05; wax.push(cyl(w, w * 1.25, h, 6).translate(px, y0 + h / 2, pz)); fire.push(new THREE.SphereGeometry(0.035, 5, 4).scale(1, 2.3, 1).translate(px, y0 + h + 0.09, pz)); } group.add(K.halo(x, y0 + 0.6, z, 3.4, 0xff9a50, 0.22)); });
  put(boxUV(merge(shelf), 0.4), stoneM); put(merge(wax), new THREE.MeshLambertMaterial({ color: 0xb9a27c, emissive: 0x5a2c0c, emissiveIntensity: 0.5 })); put(merge(fire), K.glow(0xffc88a, 3));
  // --- the hole in the roof ---
  const hole = [...Array(12)].map((_, i) => { const a = i / 12 * TAU, q = 1.3 + R() * 0.5; return V(ROOF.x + Math.cos(a) * q, ROOF.y, ROOF.z + Math.sin(a) * q); });
  group.add(beams([hole], ROOF_DIR, 11, 0xa8cfd6, 0.09)); put(new THREE.SphereGeometry(1.5, 12, 6).scale(1, 0.1, 1), K.glow(0xbfe4ea, 0.7), { at: [ROOF.x, ROOF.y + 0.1, ROOF.z] });

  // --- the water ---
  const wm = floorMaterial(3), water = put(new THREE.PlaneGeometry(27, L, 1, 1).rotateX(-Math.PI / 2).translate(0, WATER, mid), wm); water.renderOrder = -1;
  const black = new THREE.Color(0), glowC = new THREE.Color(2.2, 2.1, 1.7);
  return {
    group, hooks: RINGS.map((pos) => ({ pos })), moving: tongue,
    /** how high the water stands */
    flood(y) { water.position.y = y - WATER; },
    /** open = 0 asleep .. 1 wide awake, looking at p */
    wake(v, p) {
      const on = v > 0.02; balls.forEach((m) => { m.visible = on; }); slit.visible = v > 0.45; lids.visible = v < 0.3; open.value = v;
      if (p) gaze.value.set(THREE.MathUtils.clamp(p.x / 14, -0.4, 0.4), -0.32 * v);
      slit.material.color.copy(black).lerp(glowC, Math.max(0, v - 0.45) * 1.8);
    },
    update() {},
  };
}
