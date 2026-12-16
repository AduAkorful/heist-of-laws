import * as THREE from 'three';
import * as K from '../kit.js';
import { CAST } from '../cast.js';
import { candles } from '../atmosphere.js';
import { stage, beams } from './common.js';
import { PROPS } from '../models.js';
import { CATH as O } from '../layout.js';
import { buildWatchman, STAND, S } from './watchman.js';

const { V, box, cyl, merge, boxUV, rng } = K;
const UP = V(0, 1, 0);
export const MOON = V(-0.8, -1, 0.22).normalize();

PROPS.bellchain = () => ({ brass: K.chain(V(0, -3, 0), V(0, 3, 0), 0.22) });
/** the first keeper, carved asleep on the lid of its own coffin */
const ASLEEP = (q) => { q.armL.rotation.set(0.1, 0, 0.1); q.armR.rotation.set(0.1, 0, -0.1); q.foreL.rotation.set(0.5, 0, 0.75); q.foreR.rotation.set(0.5, 0, -0.75); };
export const SHRINE = V(0, 0, 3.4 + O), REST1 = V(0, 1.2, 5.2 + O), CHEST = 1.0;
PROPS.tomblid = ([w, h, d]) => {
  const { body, head, neck } = K.figure(CAST.lamplighter, ASLEEP), g = merge([body, head.translate(neck.x, neck.y, neck.z)]); g.computeBoundingBox();
  const b = g.boundingBox, k = (w - 0.5) / (b.max.y - b.min.y); g.translate(0, -(b.min.y + b.max.y) / 2, 0).scale(k, k, k * 0.8).rotateX(Math.PI / 2).rotateY(Math.PI / 2); g.computeBoundingBox();
  const y = -h / 2; return { marble: merge([box(w, 0.16, d, 0, y + 0.08, 0), box(w - 0.22, 0.12, d - 0.22, 0, y + 0.2, 0), box(0.4, 0.14, 0.62, w / 2 - 0.42, y + 0.32, 0), g.translate(0, y + 0.2 - g.boundingBox.min.y, 0)]) };
};
/** where the bell hangs, and where the scarf can catch */
const BELL = V(-6.1, 6.9, 0.9 + O), RINGS = [V(-3.2, 7.4, 7 + O), V(3.6, 7.4, 4.3 + O), V(1.3, 7.6, 0.5 + O)], GATE_H = 3.7;

/* Room 1. A ruined cathedral by moonlight. Stone watchmen stand in the arcades; their lanterns have been dark for
   centuries, and they are never quite where you left them. The way on is shut by an iron gate, and the gate's
   counterweight is the great bell: drop the bell and the gate flies up. Or swing up and slip through the bars above. */
export function buildCathedral(b, { X, Z0, Z1 }) {
  const { group, put } = stage(b.scene), R = rng(5), bays = [11 + O, 5 + O, O - 1], mid = (Z0 + Z1) / 2, L = Z0 - Z1;
  const ash = K.matte('ashlar', 0xd2d8de), cut = K.matte('ashlar', 0xd2d8de, { side: THREE.DoubleSide }), rock = K.matte('rock', 0xb6bcc4);
  const turn = (g, s = 1) => g.rotateY(-Math.PI / 2 * s);

  // --- the two arcades, with lancet windows above them and the aisles behind ---
  const shell = [], right = [];
  for (const s of [-1, 1]) {
    const list = s > 0 ? right : shell, holes = [];
    for (const z of bays) holes.push(K.archHole(2.15, 5.1, 0, z), ...[-1.05, 1.05].map((o) => K.archHole(0.72, 15.2, 10.6, z + o)));
    list.push(turn(K.wall(Z1 - 0.4, Z0 + 0.4, 25, holes, 0.9)).translate(s * (X + 0.45), 0, 0));
    for (const z of bays) {
      list.push(turn(K.archBand(2.15, 5.1, 0.3, 1.3), -1).translate(s * (X + 0.4), 0, z), box(1.1, 0.28, 5.8, s * (X + 0.2), 9.7, z));
      for (const o of [-1.05, 1.05]) list.push(turn(K.archBand(0.72, 15.2, 0.13, 1.2, 10.6), -1).translate(s * (X + 0.45), 0, z + o));
    }
    for (const z of [Z0 - 0.2, 8 + O, 2 + O, Z1 + 0.2]) shell.push(K.pier(10.2, 0.46).translate(s * (X - 0.55), 0, z));
    const low = bays.map((z) => K.archHole(0.95, 5.4, 1.9, z));
    shell.push(turn(K.wall(Z1 - 0.4, Z0 + 0.4, 9, low, 0.4)).translate(s * 16.2, 0, 0), box(4, 0.4, L + 0.8, s * 14.4, 8.9, mid));
    for (const z of [Z0, 8 + O, 2 + O, Z1]) shell.push(box(3.4, 9, 0.7, s * 14.5, 4.5, z));
  }
  // --- the vault, one bay fallen in ---
  for (const z of bays) {
    if (z !== 5 + O) shell.push(K.groin(X, 3, 10.2, 1.06, 20).translate(0, 0, z));
    shell.push(K.rib(X, 3, 10.2, 1.06, 1).translate(0, 0, z), K.rib(X, 3, 10.2, 1.06, -1).translate(0, 0, z), K.rib(X, 3, 10.2, 1.06, 0).translate(0, 0, z - 3));
  }
  // --- far wall: the way on, under a great broken window ---
  const end = [K.archHole(3, 3.1), K.archHole(3.1, 15, 9.4)];
  shell.push(K.wall(-X - 1, X + 1, 26, end, 0.4).translate(0, 0, Z1 + 0.2), K.archBand(3, 3.1, 0.5, 1.1).translate(0, 0, Z1 + 0.1), K.archBand(3.1, 15, 0.35, 1, 9.4).translate(0, 0, Z1 + 0.2));
  for (const x of [-1.05, 1.05]) shell.push(box(0.15, 8.6, 0.26, x, 13.7, Z1 + 0.3)); for (const y of [11.4, 14.2]) shell.push(box(6, 0.13, 0.22, 0, y, Z1 + 0.3));
  // --- the wall behind you: barred doors under a shattered rose window ---
  const rose = new THREE.Path().absarc(0, 8.2, 3.6, 0, K.TAU), front = [];
  front.push(K.wall(-X - 1, X + 1, 26, [rose, K.archHole(2, 2)], 0.6).translate(0, 0, Z0 + 0.1), new THREE.TorusGeometry(3.7, 0.3, 8, 40).translate(0, 8.2, Z0 - 0.2), new THREE.TorusGeometry(1.2, 0.14, 6, 24).translate(0, 8.2, Z0 - 0.1), K.archBand(2, 2, 0.4, 1.1).translate(0, 0, Z0 - 0.2));
  for (let i = 0; i < 12; i++) if (i % 5 !== 3) front.push(box(0.13, 2.5, 0.2, 0, 2.4, 0).rotateZ(i / 12 * K.TAU).translate(0, 8.2, Z0 - 0.05), new THREE.TorusGeometry(0.5, 0.08, 5, 14).translate(0, 3.05, 0).rotateZ((i + 0.5) / 12 * K.TAU).translate(0, 8.2, Z0 - 0.05));
  shell.push(...front, box(4.4, 4.6, 0.3, 0, 2.2, Z0 + 0.5));
  put(boxUV(merge(shell), 0.16), cut); put(boxUV(merge(right), 0.16), cut, { cast: true });
  // cold sky beyond the openings
  const sky = (w, h, x, y, z, ry, k) => put(new THREE.PlaneGeometry(w, h).rotateY(ry).translate(x, y, z), K.glow(0x8fb0d0, k));
  sky(7, 11, 0, 14, Z1 - 0.02, 0, 0.16); sky(9, 9, 0, 8.2, Z0 + 0.7, Math.PI, 0.5); for (const s of [-1, 1]) { sky(L + 1, 9, s * 16.6, 4.6, mid, -s * Math.PI / 2, 0.085); sky(L + 1, 10, s * (X + 2.2), 14, mid, -s * Math.PI / 2, s > 0 ? 0.3 : 0.07); }

  // --- fallen stone ---
  put(boxUV(merge([K.rubble(1, 20, [3, 5], 0.4, R).translate(-10.2, 0, 8 + O), K.rubble(1, 16, [2.4, 4], 0.42, R).translate(10.6, 0, 1.6 + O), K.rubble(1, 12, [2.4, 3], 0.36, R).translate(-10.6, 0, O - 3), K.rubble(1, 70, [22, 17], 0.09, R).translate(0, 0, mid)]), 0.4), ash);

  // --- the first keeper's shrine, under the bay that fell in: four pillars and a broken canopy over a stone coffin ---
  const C = SHRINE, oct = (r, h, y) => cyl(r, r + 0.12, h, 8).rotateY(Math.PI / 8).translate(C.x, y + h / 2, C.z), cx = 2.05, cz = 1.5, tomb = [oct(3.3, 0.13, 0), oct(2.85, 0.13, 0.13)], broken = [];
  const flames = [];
  const cut2 = (g, gone) => { g = g.index ? g.toNonIndexed() : g; const P = g.attributes.position.array, keep = []; for (let i = 0; i < P.length; i += 9) if (!gone((P[i] + P[i + 3] + P[i + 6]) / 3, (P[i + 1] + P[i + 4] + P[i + 7]) / 3)) for (let k = 0; k < 9; k++) keep.push(P[i + k]); const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); o.computeVertexNormals(); return o; };
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { // the far right one has snapped
    const x = C.x + sx * cx, z = C.z + sz * cz, h = sx > 0 && sz < 0 ? 1.7 : 3.3;
    tomb.push(box(0.62, 0.34, 0.62, x, 0.42, z), cyl(0.2, 0.22, h, 8).translate(x, 0.26 + h / 2, z)); b.shellBox(x, (h + 0.26) / 2, z, 0.44, h + 0.26, 0.44, null); if (h > 3) tomb.push(cyl(0.34, 0.22, 0.3, 8).translate(x, 3.45, z), box(0.66, 0.16, 0.66, x, 3.66, z), new THREE.ConeGeometry(0.2, 1.1, 4).rotateY(Math.PI / 4).translate(x, 5.35, z), box(0.34, 1.2, 0.34, x, 4.25, z));
    else tomb.push(new THREE.DodecahedronGeometry(0.27, 0).translate(x, 0.26 + h, z));
  }
  const span = (w, d) => K.archBand(w - 0.2, 3.7, 0.26, d, 3.7);
  tomb.push(span(cx, 0.34).translate(C.x, 0, C.z + cz), turn(span(cz, 0.34)).translate(C.x - cx, 0, C.z));
  broken.push(cut2(span(cx, 0.34), (x, y) => x > -0.35 + (y - 5) * 0.4).translate(C.x, 0, C.z - cz), cut2(span(cz, 0.34), (x, y) => x < -0.1 - (y - 5) * 0.5).rotateY(Math.PI / 2).translate(C.x + cx, 0, C.z));
  { // gables and their crosses over the two arches that still stand
    const top = K.archTop(cx - 0.2, 3.7) + 0.2; tomb.push(box(0.16, 0.9, 0.16, C.x, top + 0.45, C.z + cz), box(0.56, 0.15, 0.15, C.x, top + 0.58, C.z + cz));
  }
  // the coffin: open at the top once its lid is nothing but a shape
  const cw = 2.9, cd = 1.35, by = 0.26; for (const [x, z, w, d] of [[0, cd / 2 - 0.1, cw, 0.2], [0, 0.1 - cd / 2, cw, 0.2], [cw / 2 - 0.1, 0, 0.2, cd], [0.1 - cw / 2, 0, 0.2, cd]]) { tomb.push(box(w, CHEST - by, d, C.x + x, (CHEST + by) / 2, C.z + z)); b.shellBox(C.x + x, CHEST / 2, C.z + z, w, CHEST, d, null); }
  tomb.push(box(cw + 0.24, 0.14, cd + 0.24, C.x, by + 0.07, C.z)); for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) tomb.push(K.archBand(0.17, 0.5, 0.06, 0.1).translate(C.x + i * 0.54, 0.32, C.z + s * (cd / 2 + 0.02)));
  broken.push(K.rubble(1, 26, [2.6, 2.2], 0.3, R).translate(C.x + 2.5, 0.1, C.z - 1.9), cyl(0.2, 0.2, 1.3, 8).rotateZ(1.45).rotateY(0.6).translate(C.x + 3.0, 0.33, C.z - 0.7));
  put(boxUV(merge(tomb), 0.3), ash, { cast: true }); put(boxUV(merge(broken), 0.3), cut, { cast: true });
  b.shellBox(C.x, 0.06, C.z, 5.9, 0.12, 5.9, null); b.shellBox(C.x, 0.13, C.z, 5.0, 0.26, 5.0, null);
  b.lawBox({ name: 'Keeper\u2019s tomb', pos: [C.x, CHEST + 0.26, C.z], size: [cw + 0.2, 0.52, cd + 0.2], laws: [1], dynamic: false, kind: 'tomblid' });
  { // candles somebody still lights
    const wax = [], fire = []; for (const [x, z, n] of [[-2.35, 2.3, 7], [2.35, 2.35, 6], [-1.9, 0, 4], [1.9, 0.1, 4], [-2.5, -1.7, 5]]) for (let i = 0; i < n; i++) { const a = R() * K.TAU, r = 0.34 * Math.sqrt(R()), h = 0.14 + R() * 0.34, px = C.x + x + Math.cos(a) * r, pz = C.z + z + Math.sin(a) * r, y = Math.max(Math.abs(x), Math.abs(z)) < 2.45 ? 0.26 : 0.13; wax.push(cyl(0.045, 0.06, h, 7).translate(px, y + h / 2, pz)); fire.push(new THREE.SphereGeometry(0.032, 6, 5).scale(1, 2.1, 1).translate(px, y + h + 0.07, pz)); }
    put(merge(wax), new THREE.MeshLambertMaterial({ color: 0xd8c8a8, emissive: 0x4a2408 })); flames.push(put(merge(fire), K.glow(0xffb45a, 4))); for (const [x, z] of [[-2.35, 2.3], [2.35, 2.35], [-1.9, 0], [1.9, 0.1]]) { const h = K.halo(C.x + x, 0.6, C.z + z, 1.9, 0xffa040, 0.4); group.add(h); flames.push(h); }
  }
  // --- arches from the arcade out to the two great pillars ---
  for (const s of [-1, 1]) put(boxUV(merge([K.archBand(2.2, 6, 0.42, 0.8, 6).translate(s * 8.75, 0, 8 + O)]), 0.25), cut, { cast: true });

  // --- the watchers ---
  const { body, head, neck } = K.figure(CAST.lamplighter, STAND), stone = K.matte('rock', 0xe2e8f0);
  const list = []; for (const [x, z] of [[9.3, 4.2 + O], [9.3, O - 2.1], [13.5, 11 + O]]) for (const s of [-1, 1]) { const a = s * (x > 12 ? Math.PI / 2 : 2.1 - (z < O ? 0 : 0.35)); list.push({ s, z, x: s * x, yaw: a, base: a }); if (x < 12) list.at(-1).mesh = b.shellBox(s * x, 3.3, z, 1.9, 6.6, 1.9, null); }
  const bodies = K.instance(boxUV(body.scale(S, S, S), 0.3), stone, list.map((o) => ({ p: [o.x, 0.75, o.z], r: [0, o.yaw, 0] }))); bodies.castShadow = false; bodies.frustumCulled = false; group.add(bodies);
  const piles = new THREE.InstancedMesh(boxUV(K.rubble(1, 26, [2.2, 2.2], 0.42, R), 0.4), ash, list.length); piles.frustumCulled = false; group.add(piles);
  const flesh = stone.clone(); for (const w of list) if (w.mesh) { w.rig = buildWatchman(flesh); group.add(w.rig.root); } // the ones that can wake
  // the four panes of its lantern, just proud of the stone glass
  const panes = merge([0, 1, 2, 3].map((i) => { const g = new THREE.PlaneGeometry(0.2, 0.2).rotateY(Math.PI), q = g.attributes.position; for (let k = 0; k < 4; k++) { const t = q.getY(k) > 0 ? 1 : 0; q.setXYZ(k, q.getX(k) * (0.8 + t * 0.35), 0.06 + t * 0.2, -(0.145 + t * 0.052)); } return g.rotateY(i * Math.PI / 2); })).scale(S, S, S);
  const heads = new THREE.InstancedMesh(boxUV(head.scale(S, S, S), 0.3), stone, list.length), eyes = new THREE.InstancedMesh(panes, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), list.length);
  heads.frustumCulled = eyes.frustumCulled = false; group.add(heads, eyes);
  put(boxUV(merge(list.map((o) => merge([box(2.5, 0.45, 2.5, o.x, 0.22, o.z), box(2.1, 0.35, 2.1, o.x, 0.6, o.z)]))), 0.3), ash);
  const o3 = new THREE.Object3D(), off = V(0, 0, 0), dark = new THREE.Color(0x05070a), cold = new THREE.Color(0.5, 1.5, 1.8), red = new THREE.Color(2.6, 0.12, 0.05), c = new THREE.Color();
  const still = (w) => { w.y = 0.75; w.up = w.dead = false; w.red = w.lit = 0; w.mode = 'stand'; w.t = w.ph = w.gait = w.near = w.jolt = w.strain = w.look = w.tilt = 0; w.step = 2.4; w.hand = 1; w.drive = 0; w.pile = 0; };
  list.forEach((w) => { w.home = [w.x, w.z, w.base]; still(w); w.nod = -0.3; w.pos = V(w.x, 0, w.z); w.head = V(w.x, 0.75 + neck.y * S + 0.6, w.z); });
  const sync = (alarm, t = 0) => {
    let nb = 0, np = 0; // only the copies that are there get drawn
    list.forEach((w, i) => {
      const live = !!w.rig && w.mode !== 'stand' && !w.dead; w.pos.set(w.x, 0, w.z); if (w.rig) w.rig.root.visible = live;
      o3.rotation.set(0, w.base, 0); o3.position.set(w.x, w.dead ? 0 : w.y, w.z); o3.scale.set(1, 1, 1); if (w.dead) o3.scale.y = w.pile; o3.updateMatrix(); if (w.dead) piles.setMatrixAt(np++, o3.matrix); else if (!live) bodies.setMatrixAt(nb++, o3.matrix);
      if (live) { w.rig.pose(w, t); w.head.copy(w.rig.head); w.rig.bone.head.matrixWorld.decompose(o3.position, o3.quaternion, o3.scale); o3.scale.setScalar(0); }
      else { off.copy(neck).multiplyScalar(S).applyAxisAngle(UP, w.base); w.head.set(w.x + off.x, w.y + off.y, w.z + off.z); o3.position.copy(w.head); o3.rotation.set(w.nod, w.yaw, 0, 'YXZ'); o3.scale.setScalar(w.dead ? 0 : 1); }
      o3.updateMatrix(); heads.setMatrixAt(i, o3.matrix); if (live) o3.scale.setScalar(1);
      o3.updateMatrix(); eyes.setMatrixAt(i, o3.matrix); eyes.setColorAt(i, c.copy(dark).lerp(cold, w.lit).lerp(red, w.lit * Math.max(alarm, w.red)));
    });
    bodies.count = nb; piles.count = np; piles.visible = np > 0;
    bodies.instanceMatrix.needsUpdate = piles.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = eyes.instanceMatrix.needsUpdate = eyes.instanceColor.needsUpdate = true;
  };
  sync(0);

  // --- the great bell, and the gate it holds down ---
  const iron = K.matte('iron', 0xb09a80), bell = new THREE.Group(), prof = [[0.12, 2.5], [0.5, 2.42], [0.72, 2.15], [0.8, 1.5], [0.95, 0.85], [1.25, 0.35], [1.55, 0.05], [1.6, -0.08], [1.46, -0.1], [1.1, 0.35], [0.84, 0.9], [0.66, 1.6], [0.5, 2.1]].map(([x, y]) => new THREE.Vector2(x, y - 1.2));
  const bm = new THREE.Mesh(boxUV(merge([new THREE.LatheGeometry(prof, 36), new THREE.TorusGeometry(0.28, 0.09, 8, 18).translate(0, 1.5, 0), new THREE.TorusGeometry(1.12, 0.05, 6, 36).rotateX(Math.PI / 2).translate(0, -0.62, 0), new THREE.SphereGeometry(0.24, 12, 8).translate(0, -1.2, 0), K.cyl(0.05, 0.05, 1.9, 8).translate(0, -0.3, 0)]), 0.5), K.matte('iron', 0xc49a5c, { side: THREE.DoubleSide }));
  bm.castShadow = true; bell.add(bm); group.add(bell);
  const chain = b.lawBox({ name: 'Bell chain', pos: [BELL.x, BELL.y + 4.6, BELL.z], size: [0.6, 6, 0.6], laws: [1], dynamic: false, kind: 'bellchain' });
  chain.near = 7.5; // from the candles it is out of reach: you have to walk in under the statues' eyes
  const hit = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8)); hit.userData.lawObject = chain; hit.userData.wide = 0.16; b.pickables.push(hit); // aim anywhere on the bell
  const bellBox = b.shellBox(BELL.x, BELL.y, BELL.z, 2.3, 2.5, 2.3, null);
  const gateBars = []; for (let x = -2.8; x <= 2.81; x += 0.56) gateBars.push(box(0.12, GATE_H, 0.12, x, GATE_H / 2, 0), new THREE.ConeGeometry(0.1, 0.3, 4).rotateX(Math.PI).translate(x, 0.02, 0)); for (const y of [0.5, 1.6, 2.7, GATE_H - 0.06]) gateBars.push(box(6, 0.13, 0.09, 0, y, 0.04));
  const gate = put(boxUV(merge(gateBars), 0.5), iron, { cast: true }), gateBox = b.shellBox(0, GATE_H / 2, Z1, 6, GATE_H, 0.3, null); gate.position.z = Z1 + 0.28;
  // above the gate: old bars, wide enough for a moth
  const top = []; for (let x = -2.8; x <= 2.81; x += 0.7) top.push(K.cyl(0.045, 0.045, 6.2 - GATE_H, 6).translate(x, (GATE_H + 6.2) / 2, Z1 - 0.1)); top.push(box(6, 0.09, 0.09, 0, 5, Z1 - 0.1)); put(boxUV(merge(top), 0.5), iron);
  const topBox = b.shellBox(0, (GATE_H + 6) / 2, Z1, 6, 6 - GATE_H, 0.2, null);
  put(boxUV(merge([K.chain(V(BELL.x, 15.2, BELL.z), V(-1.6, 12, Z1 + 0.6), 0.2, 0.35), K.chain(V(-1.6, 12, Z1 + 0.6), V(-1.6, 6, Z1 + 0.5), 0.2)]), 0.5), iron);
  // --- rings of dead candles on long chains: something to swing from ---
  const lamp = [], glow = []; for (const h of RINGS) { lamp.push(new THREE.TorusGeometry(0.95, 0.07, 6, 28).rotateX(Math.PI / 2).translate(h.x, h.y, h.z), new THREE.TorusGeometry(0.3, 0.05, 6, 16).translate(h.x, h.y - 0.1, h.z), K.chain(V(h.x, h.y + 1.1, h.z), V(h.x, 17, h.z), 0.2)); for (let i = 0; i < 6; i++) { const a = i / 6 * K.TAU, x = h.x + Math.cos(a) * 0.95, z = h.z + Math.sin(a) * 0.95; lamp.push(K.cyl(0.07, 0.08, 0.26, 7).translate(x, h.y + 0.16, z)); if (i % 2) lamp.push(K.cyl(0.02, 0.02, 1.5, 5).rotateZ(0.7).rotateY(-a).translate((h.x + x) / 2, h.y + 0.6, (h.z + z) / 2)); glow.push(new THREE.SphereGeometry(0.06, 6, 5).scale(1, 1.9, 1).translate(x, h.y + 0.38, z)); } }
  put(boxUV(merge(lamp), 0.5), iron); put(merge(glow), K.glow(0xffb45a, 3.2)); for (const h of RINGS) group.add(K.halo(h.x, h.y + 0.3, h.z, 4.2, 0xffa850, 0.3));

  const edge = new THREE.Mesh(box(5.8, 0.075, 0.1, 0, 0.08, 0.1), K.glow(0xffbc49, 3));
  gate.add(edge);
  const fall = { get canSlide() { return gate.position.y >= 0.75; },
    get canStand() { return gate.position.y >= 1.66; },
    flash: 0, t: -1, v: 0, y: BELL.y, lift: 0, landed: false };
  const setClearance = (low, z) => {
    // Keep a finished slide clear until the capsule exits the moving bars.
    const passing = low || (Math.abs(z - Z1) < 0.52 && gateBox.position.y > GATE_H / 2 + gate.position.y + 0.5);
    const y = GATE_H / 2 + gate.position.y + (passing && fall.canSlide && !fall.canStand ? 1.2 : 0);
    if (gateBox.position.y === y) return;
    gateBox.position.y = y;
    gateBox.updateMatrixWorld();
    gateBox.userData.collider.setTranslation(gateBox.position);
  };
  const place = (low = false, z = Infinity) => { bell.position.set(BELL.x, fall.y, BELL.z); hit.position.copy(bell.position); if (fall.t >= 0) hit.position.y = -60; hit.updateMatrixWorld(); bellBox.position.copy(bell.position); bellBox.updateMatrixWorld(); bellBox.userData.collider.setTranslation(bell.position);
    const ready = fall.canSlide;
    gate.position.y = fall.lift * GATE_H * 0.98;
    if (!ready && fall.canSlide) fall.flash = 0.55;
    edge.visible = fall.flash > 0;
    edge.scale.x = Math.min(1, fall.flash * 4);
    setClearance(low, z);
  };
  const bellAt = V(BELL.x, 0, BELL.z); place();
  /** puts everything back where it has stood for centuries */
  const reset = () => { for (const w of list) { [w.x, w.z, w.base] = w.home; w.yaw = w.base; still(w); w.mesh?.userData.collider.setEnabled(true); move(w); } fall.t = -1; fall.v = 0; fall.y = BELL.y; fall.lift = fall.flash = 0; fall.landed = false; bell.rotation.set(0, 0, 0); place(); sync(0); };
  const move = (w) => { if (!w.mesh) return; w.mesh.position.set(w.x, w.dead ? -40 : 3.3, w.z); w.mesh.updateMatrixWorld(); w.mesh.userData.collider.setTranslation(w.mesh.position); };
  /** the bell comes down when its chain is no longer solid. true on the frame it hits the floor */
  const drop = (dt, low, z) => {
    if (fall.t < 0) { if (chain.has[1]) return false; fall.t = 0; }
    fall.t += dt;
    fall.flash = Math.max(0, fall.flash - dt);
    let hitFloor = false;
    if (!fall.landed) { fall.v += 26 * dt; fall.y -= fall.v * dt; if (fall.y <= 1.3) { fall.y = 1.3; fall.landed = hitFloor = true; } }
    else { const k = Math.exp(-(fall.t - 0.6) * 2.4); bell.rotation.set(Math.sin(fall.t * 13) * 0.07 * k, 0, 0.06 + Math.cos(fall.t * 11) * 0.07 * k); }
    if (fall.landed) fall.lift = Math.min(1, fall.lift + dt / (fall.canSlide ? 6.5 : 5));
    place(low, z); return hitFloor;
  };

  // --- moonlight you can see ---
  const rings = []; for (const z of bays) for (const o of [-1.05, 1.05]) rings.push([V(X - 0.1, 10.6, z + o - 0.7), ...K.archPts(0.72, 15.2, 6).map(([a, y]) => V(X - 0.1, y, z + o + a)), V(X - 0.1, 10.6, z + o + 0.7)]);
  const shafts = beams(rings, MOON, 20, 0x8fb4d8, 0.12); group.add(shafts, K.halo(0, 8.2, Z0 - 0.6, 11, 0x7d9ab8, 0.22));
  return { group, watchers: list, sync, sky: null, update() {}, hooks: RINGS.map((pos) => ({ pos })), bars: [topBox.userData.collider], bell, gate, bellAt, setClearance, drop, move, reset, fall, snuff(on) { candles.out = on ? 1 : 0; for (const f of flames) f.visible = !on; }, chain, moving: [bell, piles, ...list.filter((w) => w.rig).map((w) => w.rig.root)] };
}
