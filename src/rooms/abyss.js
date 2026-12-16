import * as THREE from 'three';
import * as K from '../kit.js';
import { floorMaterial } from '../floor.js';
import { stage, tear } from './common.js';

const { V, TAU, box, cyl, merge, boxUV, rng } = K;
export const ECLIPSE = V(0.06, 0.27, -1).normalize();

/* Room 3. There is no room: the walls went over the edge long ago. What is left of the floor winds over a cloud sea under
   a black sun: four islands that hold, and between them a path that falls away behind whoever sets foot on it.
   Underneath hangs a keel of stone with a flat belly. Turn gravity over, and that is the straight way across. */
// islands that hold: x, z, width, depth
const ISLES = [[0, -6.9, 11, 5.8], [8.5, -20.4, 6.2, 6], [-7, -28.3, 9, 6.4], [2.5, -35.6, 11.4, 8.8]];
// the path: x, z, which stretch of it (0 to the resting island, 1 on to the keeper's). It falls in this order
const PATH = [[-3, -11.4, 0], [-6.2, -12.5, 0], [-8.4, -15.7, 0], [-7, -18.9, 0], [-3.4, -20.3, 0], [0.5, -20.8, 0], [3.7, -20.1, 0], [-3.2, -16, 0], [7.2, -25.1, 1], [4, -26.6, 1], [0.3, -26.2, 1], [-3.2, -27.5, 1]];
export const LEDGE = 3, REST3 = V(8.6, 1.2, -19.4), REST3B = V(-8.6, 1.2, -28.2);
const TILE = 1.45; // the stones are this much wider than they were drawn: enough to run on without watching your feet
/** the belly of the keel, where it begins and ends, and what hangs from it */
export const KEEL = { y: -4.2, half: 1.8, z0: -9.8, z1: -28.4 }, KEEL_RELIC = V(0, KEEL.y - 0.8, -20.5);

export function buildAbyss(b, { X, Z2, Z3 }) {
  const { group, put } = stage(b.scene), R = rng(11), mid = (Z2 + Z3) / 2, stone = floorMaterial(2);
  const ash = K.matte('ashlar', 0xb9c0ca, { side: THREE.DoubleSide }), rock = K.matte('rock', 0xa4abb5), iron = K.matte('iron', 0xa39c94), dark = new THREE.MeshLambertMaterial({ color: 0x1d1c1c });

  // --- the islands ---
  const slabs = [], under = [], loose = [], carved = [];
  const spike = (x, z, r, h, top) => new THREE.ConeGeometry(r, h, 7, 2).rotateX(Math.PI).rotateY(R() * 3).translate(x, top - h / 2, z);
  ISLES.forEach(([x, z, w, d], k) => {
    b.shellBox(x, k ? -0.5 : KEEL.y / 2, z, w, k ? 1 : -KEEL.y, d, null); slabs.push(box(w - 0.1, 0.8, d - 0.1, x, -0.4, z));
    for (let i = 0; i < (w + d) * 1.5; i++) { // the broken rim
      const u = R() * 2 - 1, side = R() < w / (w + d), s = R() < 0.5 ? -1 : 1, px = side ? u * w / 2 : s * w / 2, pz = side ? s * d / 2 : u * d / 2; if (z + pz > Z2 - 0.8) continue;
      under.push(new THREE.DodecahedronGeometry(0.35 + R() * 0.45, 0).scale(1, 0.7, 1).rotateY(R() * 6).translate(x + px * 0.97, -0.62 - R() * 0.5, z + pz * 0.97));
    }
    if (!k) { // the first is thick, and flat underneath: the same arcade again, upside down
      under.push(box(w - 0.5, 2.4, d - 0.5, x, -1.9, z)); carved.push(box(w - 0.1, 1.1, d - 0.1, x, KEEL.y + 0.55, z)); return;
    }
    for (let i = 0; i < w * d / 4; i++) { const u = R() - 0.5, v = R() - 0.5, c = 1 - Math.max(Math.abs(u), Math.abs(v)) * 1.6; under.push(spike(x + u * w * 0.8, z + v * d * 0.8, 1.1 + R() * 0.8, 2 + c * 7 + R() * 2, -0.7)); }
  });
  // --- the path between them ---
  let way = 0;
  PATH.forEach(([x, z, leg], i) => {
    const was = PATH[i - 1], side = i === 7; if (!side) way = was && was[2] === leg && i !== 8 ? way + Math.hypot(x - was[0], z - was[1]) : 0;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.set(TILE, 1, TILE); group.add(g);
    const tile = [box(2.95, 0.5, 2.95, 0, -0.27, 0).rotateY((R() - 0.5) * 0.07), box(2.2, 0.5, 2.2, 0, -0.6, 0).rotateY(0.3)];
    const top = new THREE.Mesh(boxUV(merge(tile), stone.userData.uv), stone), tooth = new THREE.Mesh(boxUV(merge([spike(0, 0, 1.3, 1.6 + R() * 1.6, -0.7), spike(0.6, -0.5, 0.8, 2 + R(), -0.6), spike(-0.6, 0.5, 0.7, 1.4 + R(), -0.6)]), 0.25), rock); top.receiveShadow = top.castShadow = true; g.add(top, tooth);
    const bits = boxUV(merge([...Array(7)].map(() => new THREE.DodecahedronGeometry(0.08 + R() * 0.12, 0).translate((R() - 0.5) * 2.5, 0.03, (R() - 0.5) * 2.5))), 0.6); g.add(new THREE.Mesh(bits, rock));
    loose.push({ g, home: V(x, -(i % 3) * 0.012, z), mesh: b.shellBox(x, -0.35, z, 3 * TILE, 0.7, 3 * TILE, null), t: -1, v: 0, leg, s: side ? 16 : way, spin: V(R() - 0.5, 0, R() - 0.5).multiplyScalar(2.4) });
  });
  // --- the keel: too steep to stand on from above, level underneath ---
  {
    const { y, half, z0, z1 } = KEEL, l = z0 - z1, m = (z0 + z1) / 2, RC = b.R, top = -0.78;
    const hull = []; for (const z of [z0, z1]) hull.push(-half, y, z, half, y, z, -half, y + 0.25, z, half, y + 0.25, z, 0, top, z);
    b.world.createCollider(RC.ColliderDesc.convexHull(new Float32Array(hull)));
    const sh = new THREE.Shape(); sh.moveTo(-half, y); sh.lineTo(half, y); sh.lineTo(half, y + 0.25); sh.lineTo(0, top); sh.lineTo(-half, y + 0.25); sh.closePath();
    carved.push(new THREE.ExtrudeGeometry(sh, { depth: l, bevelEnabled: false }).translate(0, 0, z1));
    for (let z = z0 - 0.6; z > z1; z -= 2.05) for (const s of [-1, 1]) carved.push(box(0.3, 3.4, 0.5, 0, 0, 0).rotateZ(s * 0.48).translate(s * 0.98, y + 1.85, z)); // ribs, like a ship's
    for (const s of [-1, 1]) carved.push(box(0.16, 0.26, l, s * (half - 0.08), y + 0.02, m));
  }
  put(boxUV(merge(carved), 0.2), ash);
  // lamps along the belly: the only sign from above that there is anything down there
  const lamps = [], glowAt = []; for (let z = -5; z > KEEL.z1; z -= 2.9) for (const s of [-1, 1]) { const x = s * (z > KEEL.z0 ? 5 : KEEL.half - 0.02); lamps.push(new THREE.OctahedronGeometry(0.15).scale(1, 1.6, 1).translate(x, KEEL.y - 0.1, z)); if (s > 0) glowAt.push(z); }
  const violet = K.glow(0xa676ff, 2.2); put(merge(lamps), violet);
  // where the keel stops: a thread of light straight up past the edge of the last island
  const lift = put(new THREE.CylinderGeometry(0.9, 0.9, 13, 18, 1, true).translate(0, 2.2, -30.0), new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: 'varying vec3 n, w; varying float h; void main() { n = normal; h = uv.y; w = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: 'varying vec3 n, w; varying float h; void main() { vec3 e = cameraPosition - w; float f = abs(dot(normalize(e.xz), normalize(n.xz))); gl_FragColor = vec4(vec3(0.3, 0.18, 0.62) * 0.16 * pow(f, 3.0) * smoothstep(0.0, 0.2, h) * smoothstep(1.0, 0.35, h), 1.0); }' }));

  // --- the gallery above: only its middle still holds, with a stump on the right ---
  for (const [a, c] of [[-3.2, 5.5], [7.3, 10.8]]) { b.shellBox((a + c) / 2, LEDGE - 0.3, -37, c - a, 0.6, 6, null); slabs.push(box(c - a, 0.6, 6, (a + c) / 2, LEDGE - 0.3, -37)); under.push(box(c - a - 0.3, 1.2, 5.6, (a + c) / 2, LEDGE - 1.2, -37)); }
  for (const [x, w, h, z, d] of [[-2, 2.6, 1.5, -33.2, 1.6], [2.2, 2.2, 1.5, -33.2, 1.6]]) { b.shellBox(x, h / 2, z, w, h, d, null); slabs.push(box(w, h, d, x, h / 2, z)); } // two broken steps up to it: from the ground you would only hit your head on its lip
  under.push(spike(9, -37.4, 2, 6, LEDGE - 1.6));
  put(boxUV(merge(slabs), stone.userData.uv), stone, { cast: true }); put(boxUV(merge(under), 0.25), rock);
  // the one steady lamp: rest here
  put(merge([new THREE.OctahedronGeometry(0.22).translate(11, 2.1, -18), new THREE.OctahedronGeometry(0.13).translate(11.1, 1.6, -17.8)]), K.glow(0x9ff0ff, 2.6)); put(boxUV(merge([cyl(0.09, 0.16, 1.5, 8).translate(11, 0.75, -18), cyl(0.4, 0.5, 0.25, 8).translate(11, 0.12, -18)]), 0.4), iron); group.add(K.halo(11, 2, -18, 3.4, 0x66d8ee, 0.5));

  // --- the two great facades the platform hangs between ---
  // the far one is gone, all but the gatehouse with the vent in it: the black sun stands over the way out
  const gate = () => { // a doorway with no wall left round it
    const L = [box(1.5, 3.6, 1.5, -2.35, 4.6, Z3), box(1.5, 3.2, 1.5, 2.35, 4.4, Z3), box(5.6, 0.75, 1.7, 0, 5.6, Z3), box(3.2, 3, 1.4, 0, 1.5, Z3)];
    for (const x of [-5, -3.7, 3.8, 5]) L.push(box(1.25, 0.5 + R() * 0.9, 0.9, x, LEDGE + 0.3, Z3 + 0.2).rotateY(0));
    for (let i = 0; i < 6; i++) L.push(box(0.5 + R() * 0.5, 0.3 + R() * 0.5, 0.8, -2.6 + i * 1.05, 6.05, Z3 + (R() - 0.5) * 0.5));
    for (let i = 0; i < 5; i++) L.push(new THREE.ConeGeometry(1.5, 7 + R() * 7, 6, 2).rotateX(Math.PI).translate(-4.6 + i * 2.3, LEDGE - 4, Z3));
    return merge(L);
  };
  const face = (z, holes, s) => {
    const L = [K.wall(-40, 40, 46, holes, 0.78).translate(0, -20, z)];
    for (const x of [-34, -24, -13.4, 13.4, 24, 34]) { const h = 16 + R() * 6; L.push(tear(new THREE.BoxGeometry(2.4, h + 21, 1.8, 3, 1, 2).translate(x, h - (h + 21) / 2, z + s * 0.9), h - 0.5, 4)); }
    for (const y of [-6, 11.5, 22]) L.push(box(80, 0.6, 1.6, 0, y, z + s * 0.6));
    for (const x of [-29, -18.6, 18.6, 29]) L.push(K.archBand(2.6, 17, 0.4, 1, 0).translate(x, 0, z + s * 0.5), box(5, 17, 0.3, x, 8.5, z + s * 0.36));
    for (let i = 0; i < 8; i++) L.push(new THREE.ConeGeometry(2.5 + R() * 3, 12 + R() * 14, 6, 2).rotateX(Math.PI).translate(-36 + i * 10.3, -25, z + s * 0.6));
    return merge(L);
  };
  const rect = (w, y0, y1) => { const p = new THREE.Path(); p.moveTo(-w, y0 + 20); p.lineTo(-w, y1 + 20); p.lineTo(w, y1 + 20); p.lineTo(w, y0 + 20); p.closePath(); return p; };
  put(boxUV(merge([face(Z2 - 0.05, [rect(3, 0, 6)], -1), K.archBand(3.1, 3.4, 0.55, 1).translate(0, 0, Z2 - 0.4)]), 0.14), ash);
  put(boxUV(gate(), 0.14), ash);
  // candlelight from the tomb beyond the vent: the one warm thing out here
  const vent = put(new THREE.PlaneGeometry(3.2, 2.2).translate(0, 4.1, Z3 + 0.02), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.36, 0.1).multiplyScalar(0.2), fog: false })); group.add(K.halo(0, 4.1, Z3 + 0.8, 5, 0xff8a3c, 0.3));

  // --- broken columns and torn ribs of the dome that stood here ---
  const col = [];
  for (const [x, z, h] of [[-14.6, -23, 12], [14.2, -26, 5], [-14, -34.5, 4], [13.6, -33, 12.4], [13.8, -10.5, 12.2]]) {
    col.push(tear(K.pier(h + 0.6, 0.85), h - 0.6, 1.6).translate(x, 0, z), box(3, 1.1, 3, x, -0.55, z), new THREE.ConeGeometry(2, 9, 6, 2).rotateX(Math.PI).translate(x, -5.4, z));
    if (h < 9) continue;
    const pts = new THREE.CatmullRomCurve3([V(x, h - 0.6, z), V(x * 0.92, h + 3.4, z - 0.4), V(x * 0.68, h + 6.2, z - 1), V(x * 0.36, h + 7.8, z - 1.5)]).getPoints(11);
    for (let i = 0; i < 10; i++) { if (i === 7) continue; const a = pts[i], c = pts[i + 1], far = i > 7; col.push(box(1.2, a.distanceTo(c) * (far ? 0.8 : 1.04), 1.4).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), c.clone().sub(a).normalize())).translate((a.x + c.x) / 2 + (far ? -x * 0.05 : 0), (a.y + c.y) / 2 + (far ? 0.6 : 0), (a.z + c.z) / 2)); }
  }
  put(boxUV(merge(col), 0.22), ash, { cast: true });

  // two more that go when the path under them goes
  const doomed = [[-12.9, -18.4, 11, 0, 15, -1.25], [11.8, -29.6, 12, 1, 7, 1.2]].map(([x, z, h, leg, at, dir]) => {
    const g = new THREE.Group(); g.position.set(x, -0.6, z); group.add(g); const m = new THREE.Mesh(boxUV(merge([tear(K.pier(h, 0.85), h - 0.8, 1.6), box(2.6, 1, 2.6, 0, 0.1, 0), spike(0, 0, 1.7, 7, -0.3)]), 0.22), ash); g.add(m); return { g, home: g.position.clone(), leg, s: at, dir, t: -1 };
  });

  // --- stone adrift: near pieces turn slowly, far ones stand still ---
  const fly = []; for (let i = 0; i < 80; i++) { const s = R() < 0.5 ? -1 : 1; fly.push(new THREE.DodecahedronGeometry(0.2 + R() ** 3 * 2.2, 0).scale(1, 0.6 + R() * 0.8, 0.8 + R() * 0.5).rotateY(R() * 6).rotateX(R() * 6).translate(s * (15 + R() * 20), -9 + R() * 22, Z2 - 2 - R() * 32)); }
  const drift = [put(boxUV(merge(fly.slice(0, 40)), 0.3), rock), put(boxUV(merge(fly.slice(40)), 0.3), rock)];

  // --- the orrery's rings, still hanging from their chains ---
  const rings = [[9.5, 0.3, 1.15, 0.35], [7.2, 0.24, 0.5, -0.5], [5, 0.2, 1.35, -0.2]].map(([rad, t, rx, rz]) => { const L = [new THREE.TorusGeometry(rad, t, 6, 72)]; for (let i = 0; i < 36; i++) L.push(box(t * 0.8, t * 3.4, t * 2.6, 0, rad, 0).rotateZ(i / 36 * TAU)); return put(boxUV(merge(L), 0.3).rotateX(rx).rotateZ(rz), iron, { at: [1.5, 13.5, -47] }); });
  put(merge([K.chain(V(-14, 12, -23), V(-8.5, 17, -31), 0.4, 0.9), K.chain(V(13.4, 12.6, -33), V(8.5, 18, -32), 0.4, 1)]), dark);

  // --- clouds far below ---
  const clouds = K.mist([...Array(9)].map((_, i) => { const a = i / 9 * TAU; return [Math.cos(a) * 17, -13 - R() * 4, mid + Math.sin(a) * 17, 32 + R() * 12, 0.3]; }), 0x56677a, 0.26); group.add(clouds);
  clouds.children.forEach((m) => { m.userData.x = m.position.x; });

  return {
    group, loose, doomed, vent, rings, lift,
    update(t) {
      rings.forEach((m, i) => { m.rotation.y = t * [0.05, -0.08, 0.12][i]; });
      drift.forEach((m, i) => { m.position.y = Math.sin(t * 0.3 + i * 2) * 0.6; });
      clouds.children.forEach((m, i) => { m.position.x = m.userData.x + Math.sin(t * 0.07 + i) * 4; });
    },
  };
}
