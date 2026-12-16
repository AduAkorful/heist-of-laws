import * as THREE from 'three';
import { SOLIDS } from './solids.js';
const _C = new THREE.Vector3(), _col = new THREE.Color();
import { LAW, createLawUniforms, makeLawMaterial, LawObject } from './laws.js';
import { Guard } from './guard.js';
import { getTextures, tiled } from './textures.js';
import { PROPS, boxUV } from './models.js';
import { atmo } from './atmosphere.js';
import { floorMaterial } from './floor.js';
import { buildSky } from './sky.js';
import * as K from './kit.js';
import { EDGES, CATH, FORT, PEN, SLUICE, roomAtZ } from './layout.js';
import { buildCathedral, MOON, SHRINE } from './rooms/cathedral.js';
import { buildFortress, EYE, SPOT_HALF } from './rooms/fortress.js';
import { buildAbyss, KEEL_RELIC } from './rooms/abyss.js';
import { buildTomb, ROOF, ROOF_DIR } from './rooms/tomb.js';
import { buildPit, ALTAR, CORE, LEDGES } from './rooms/pit.js';

const H = 10; // room height (ceiling)
export const COAT = { red: 0x4a1216, blue: 0x1c2a3c }; // keepers' coats

/** Shared construction helpers for every layout. */
function createBuilder(scene, physics) {
  const R = physics.R, world = physics.world;
  const lawObjects = [], pickables = [], guards = [];

  // panelled stone: colour comes from the room's own light, so the stone itself stays neutral
  const shellMat = (rx, ry, tint = 0xffffff) => {
    const { map, normalMap } = tiled(getTextures().wall, rx, ry);
    return new THREE.MeshLambertMaterial({ map, normalMap, color: tint });
  };

  /** a solid piece of the vault. mat = null: something to stand on or bump into that the room's own scenery draws */
  function shellBox(x, y, z, sx, sy, sz, mat, turn = 0) {
    const geo = new THREE.BoxGeometry(sx, sy, sz); if (mat?.userData.uv) boxUV(geo, mat.userData.uv);
    const mesh = new THREE.Mesh(geo, mat || undefined);
    mesh.position.set(x, y, z); mesh.rotation.y = turn;
    mesh.receiveShadow = true;
    if (mat) scene.add(mesh); else mesh.updateMatrixWorld();
    pickables.push(mesh);
    mesh.userData.collider = world.createCollider(R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }));
    return mesh;
  }

  function lawBox({ name, pos, size, color, laws, dynamic, density = 12, rough = 0.55, metal = 0.0, kind = null }) {
    const uniforms = createLawUniforms();
    const meshes = [];
    const root = new THREE.Group();
    if (kind && PROPS[kind]) {
      const parts = PROPS[kind](size);
      for (const key of Object.keys(parts)) {
        const iron = key === 'brass', t = iron ? 'iron' : 'ashlar';
        const mat = makeLawMaterial({ map: K.TEX[t], normalMap: K.TEX[t + '-n'], color: iron ? (kind === 'crate' ? 0x9a8f80 : kind === 'gate' ? 0x4a4540 : 0x7d756b) : 0x78808a, roughness: iron ? 0.62 : 0.95, metalness: iron ? 0.3 : 0 }, uniforms);
        const m = new THREE.Mesh(boxUV(parts[key], iron ? (kind === 'crate' ? 0.7 : 0.3) : 0.3), mat);
        m.castShadow = m.receiveShadow = true; root.add(m); meshes.push(m);
      }
    } else {
      const m = new THREE.Mesh(new THREE.BoxGeometry(...size), makeLawMaterial({ color, roughness: rough, metalness: metal }, uniforms));
      m.castShadow = m.receiveShadow = true; root.add(m); meshes.push(m);
    }
    root.position.set(...pos);
    scene.add(root); meshes.forEach((m) => pickables.push(m));
    const mesh = root;
    const bd = dynamic ? R.RigidBodyDesc.dynamic() : R.RigidBodyDesc.fixed();
    bd.setTranslation(...pos);
    if (dynamic) bd.setCanSleep(true).setLinearDamping(0.05).setAngularDamping(0.5);
    const body = world.createRigidBody(bd);
    const cd = R.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setDensity(density).setFriction(0.8).setRestitution(0.05);
    if (dynamic) cd.setCollisionGroups(0x0002fffe);
    const collider = world.createCollider(cd, body);
    if (dynamic) physics.synced.push({ mesh, body });
    const home = dynamic ? { p: { x: pos[0], y: pos[1], z: pos[2] } } : null;
    const obj = new LawObject({ name, meshes, body, collider, laws, uniforms });
    obj.home = home;
    lawObjects.push(obj);
    return obj;
  }

  const crate = (x, z, y = 0.6) => lawBox({ name: 'Iron crate', pos: [x, y, z], size: [1.2, 1.2, 1.2], color: 0xc89b3c, laws: [LAW.GRAVITY], dynamic: true, metal: 0.35, rough: 0.45, kind: 'crate' });
  const pillar = (x, z) => lawBox({ name: 'Stone pillar', pos: [x, 3, z], size: [1.4, 6, 1.4], color: 0xe6dfcf, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.3, kind: 'pillar' });
  const block = (x, z) => lawBox({ name: 'Stone block', pos: [x, 0.9, z], size: [1.8, 1.8, 1.8], color: 0xe6dfcf, laws: [LAW.GRAVITY, LAW.SOLIDITY], dynamic: true, density: 20, rough: 0.3, kind: 'block' });
  const guard = (cfg) => { const g = new Guard({ scene, physics, pickables, lawObjects, ceilingY: H, ...cfg }); guards.push(g); return g; };

  function lights() { // the rooms light themselves (atmosphere.js); this one lamp throws the shadows of whichever room you are in
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.05;
    scene.add(sun, sun.target);
    return sun;
  }

  return { R, world, scene, lawObjects, pickables, guards, shellMat, shellBox, lawBox, crate, pillar, block, guard, lights };
}

/* ------------------------------------------------------------------------------------------- */
/* The original single grey test room (?room=test)                                               */
/* ------------------------------------------------------------------------------------------- */
function buildTestRoom(b) {
  const W = 30, D = 30;
  b.shellBox(0, -0.5, 0, W, 1, D, b.shellMat(W / 2, D / 2));
  const wx = b.shellMat(W / 4, H / 4), wz = b.shellMat(D / 4, H / 4);
  b.shellBox(0, H / 2, -D / 2 - 0.5, W + 2, H, 1, wx);
  b.shellBox(0, H / 2, D / 2 + 0.5, W + 2, H, 1, wx);
  b.shellBox(-W / 2 - 0.5, H / 2, 0, 1, H, D, wz);
  b.shellBox(W / 2 + 0.5, H / 2, 0, 1, H, D, wz);
  b.shellBox(0, H + 0.5, 0, W + 2, 1, D + 2, b.shellMat(W / 2, D / 2));

  b.crate(-9, -2); b.crate(-3.2, -7); b.crate(-3.2, -7, 1.85);
  b.block(4, 3);
  b.lawBox({ name: 'Vault wall', pos: [4, 2.5, -2], size: [9, 5, 0.7], color: 0xd9cfae, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.35 });
  b.pillar(-8.5, 6);
  b.shellBox(-10.5, 3.3, -10.5, 8, 0.6, 8, b.shellMat(4, 4));
  b.guard({ name: 'Sentinel', pos: { x: 11, z: 11 }, baseYaw: 0.95, sweep: 0.6, color: 0x4f7fa8 });
  b.guard({ name: 'Vault guard', pos: { x: 12, z: 6 }, waypoints: [[12, 6], [12, -10], [-1.5, -10], [-1.5, 6]], color: COAT.red });
  b.guard({ name: 'Night guard', pos: { x: -2, z: -12 }, waypoints: [[-2, -12], [-12, -12], [-12, -4], [-4, -4]], color: COAT.blue });
  const sun = b.lights();
  const spawn = new THREE.Vector3(-9, 1.2, 11);
  return { sun, spawn, rooms: [], exit: null };
}

/* ------------------------------------------------------------------------------------------- */
/* The vault: five rooms. Here is everything that matters to the rules (what you can stand on, steal from and be      */
/* caught by); what each place looks like lives in src/rooms.                                                           */
/* ------------------------------------------------------------------------------------------- */
function buildVault(b) {
  const X = 12; // half width
  const [Z0, Z1, Z2, Z3, Z4, Z5] = EDGES, C = CATH;
  const scene = b.scene, solid = (x, y, z, sx, sy, sz) => b.shellBox(x, y, z, sx, sy, sz, null);

  // --- outer walls (none in the third room: there is only the drop) ---
  for (const s of [-1, 1]) for (const [za, zb] of [[Z0 + 1, Z2 - 0.4], [Z3 + 0.4, Z5 - 1]]) solid(s * (X + 0.5), H / 2, (za + zb) / 2, 1, H, za - zb);
  solid(0, H / 2, Z0 + 0.5, 2 * X + 2, H, 1); solid(0, H + 0.5, (Z0 + 1 + Z4) / 2, 2 * X + 2, 1, Z0 - Z4 + 1);
  const backWall = solid(0, PEN.h / 2, Z5 - 0.5, 2 * X + 2, PEN.h, 1);
  // dividers with a 6 m doorway (x -3..3), lintel above
  for (const z of [Z1, Z2, Z4]) { solid(-7.5, H / 2, z, 9, H, 0.8); solid(7.5, H / 2, z, 9, H, 0.8); solid(0, 8, z, 6, 4, 0.8); }
  // room 3 -> 4: a vent (x -1.6..1.6, y 3..5.2)
  solid(-6.8, H / 2, Z3 - 0.3, 10.4, H, 1.5); solid(6.8, H / 2, Z3 - 0.3, 10.4, H, 1.5); solid(0, 7.6, Z3 - 0.3, 3.2, 4.8, 1.5); solid(0, 1.5, Z3 - 0.3, 3.2, 3, 1.5); // as thick as it looks, so the camera stays out of the stone

  // the scenery
  const A = { X, Z0, Z1, Z2, Z3, Z4, Z5 }, stages = [buildCathedral(b, A), buildFortress(b, A), buildAbyss(b, A), buildTomb(b, A), buildPit(b, A)];

  /** floor with a square hole (trapdoor panel + pit) centred at zc, across z range za..zb (za > zb) */
  function holeFloor(za, zb, zc, room, glow, wet = false, xc = 0) {
    const f = wet ? null : floorMaterial(room), mid = (za + zb) / 2, depth = za - zb, g = stages[room].group;
    for (const m of [b.shellBox((xc - 14) / 2, -0.5, mid, 10 + xc, 1, depth, f), b.shellBox((xc + 14) / 2, -0.5, mid, 10 - xc, 1, depth, f), b.shellBox(xc, -0.5, (zb + zc - 2) / 2, 4, 1, zc - 2 - zb, f), b.shellBox(xc, -0.5, (za + zc + 2) / 2, 4, 1, za - zc - 2, f)]) if (f) g.add(m);
    solid(0, -9.5, mid, 2 * X, 1, depth);
    const pit = new THREE.Mesh(boxUV(new THREE.BoxGeometry(4.02, 9, 4.02).translate(xc, -5.4, zc), 0.2), K.matte('rock', 0x8a8480, { side: THREE.BackSide }));
    const fire = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(xc, -8.8, zc), K.glow(glow, 1)); g.add(pit, fire);
    const p = b.lawBox({ name: wet ? 'Sluice' : 'Floor panel', pos: [xc, -0.5, zc], size: [4, 1, 4], laws: [LAW.SOLIDITY], dynamic: false, kind: 'panel' });
    return p;
  }
  const door = (z) => b.lawBox({ name: 'Vault door', pos: [0, 3, z], size: [6, 6, 0.8], laws: [LAW.SOLIDITY], dynamic: false, kind: 'door' });

  // --- Room 1: SIGHT. Keepers watch the doorway, and the statues listen ---
  stages[0].group.add(b.shellBox(0, -0.5, (Z0 + Z1) / 2, 2 * X + 9, 1, Z0 - Z1, floorMaterial(0)));
  b.pillar(-6, 8 + C); b.pillar(6, 8 + C);
  b.crate(-9, 10 + C); b.crate(9, 10 + C); b.crate(-8.5, 10 + C, 1.85);
  b.guard({ name: 'Sentinel', pos: { x: -11.2, z: 0.4 + C }, baseYaw: -0.85, sweep: 0.5, color: 0x4f7fa8 });
  b.guard({ name: 'Gate guard', pos: { x: -8, z: C - 0.8 }, waypoints: [[-8, C - 0.8], [8, C - 0.8]], color: COAT.red });

  // --- Room 2: SOLIDITY. A sealed door, a trapdoor over the furnace, and the searchlight ---
  // --- (the way through is folded, see rooms/fortress.js: a quiet bend, the eye's, the fires', and the door's)
  const F = FORT; holeFloor(Z1, Z2, F - 17, 1, 0xff5a18);
  door(Z2);
  b.pillar(8.6, F + 10.6); b.pillar(-9.4, F - 18.6);
  b.crate(-4.2, F + 10.4); b.block(9.6, F - 3.6);
  b.guard({ name: 'Vault guard', pos: { x: -8, z: F - 17 }, waypoints: [[-8, F - 17], [2.6, F - 18.4]], color: COAT.red });
  b.guard({ name: 'Night guard', pos: { x: 9, z: F - 5.5 }, waypoints: [[9.6, F - 5.8], [9.6, F - 13.2]], color: COAT.blue });

  // --- Room 3: GRAVITY. Float a crate up to the vent, over nothing at all (the slabs are in rooms/abyss.js) ---
  const ledgeTop = 3.0;
  b.crate(0, -33.0);                 // right beside the ledge edge: take its gravity, ride it up
  b.crate(6.6, -32.7); b.pillar(3.5, -32.5);
  b.crate(4.2, -6.6); b.block(-4.4, -5.9); b.crate(9.6, -21.4); // something light at the start, and where you rest
  b.guard({ name: 'Vent guard', pos: { x: -9.6, z: -26.9 }, waypoints: [[-9.8, -26.8], [-6.9, -29.2]], color: COAT.blue });

  // --- Room 4: COMBINATION. A drowned floor, a sluice, and a door in a sleeping face ---
  const sluice = holeFloor(Z3, Z4, SLUICE[1], 3, 0x060b0c, true, SLUICE[0]);
  for (const s of [-1, 1]) solid(s * 7.4, 8.5, -49.4, 9.2, 3, 8.4); // the rock over the throat
  solid(0, ledgeTop - 0.3, -42.7, 8, 0.6, 4.6); // landing ledge inside the vent
  door(Z4);
  b.pillar(-5.4, -57.6); b.pillar(6, -56.8);
  b.crate(-1.1, -48); b.crate(2.6, -57.4); b.crate(-5.2, -67.4); b.block(8.6, -70); // iron or not, the old chests float
  b.guard({ name: 'Door sentinel', pos: { x: 9.6, z: -73 }, baseYaw: Math.PI / 2, sweep: 0.9, color: 0x4f7fa8 });
  b.guard({ name: 'Warden', pos: { x: -4.8, z: -71 }, waypoints: [[-4.8, -71], [-4.4, -65.6], [4.4, -65.2], [4.8, -71]], color: COAT.red });

  // --- Room 5: ALL THREE. The Law Core, behind bars, in front of the thing it holds ---
  holeFloor(Z4, Z5, -84, 4, 0xff2410);
  const bars = [0, ALTAR + 3.5, PEN.z - 8.3];
  const gate = b.lawBox({ name: 'Core gate', pos: bars, size: [16, 7, 0.7], laws: [LAW.SOLIDITY], dynamic: false, kind: 'gate' });
  { // you can look through the bars but aim at them anywhere
    const m = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 0.7)); m.position.set(...bars); m.updateMatrixWorld(); m.userData.lawObject = gate; b.pickables.push(m);
  }
  b.crate(2.6, PEN.z - 5.7);            // right under the edge of the altar: the slow way up
  b.crate(6.2, -80.6); b.crate(-3.6, -87); b.block(6.6, -89.6);
  b.pillar(4.2, -87.4); b.pillar(-4.2, -93);
  b.guard({ name: 'Core sentinel', ceilingY: PEN.h, pos: { x: 9.8, z: -84.6 }, baseYaw: Math.PI / 2, sweep: 0.9, color: 0x4f7fa8 });
  b.guard({ name: 'Core warden', ceilingY: PEN.h, pos: { x: -7, z: -84 }, waypoints: [[-7, -84], [7.4, -84]], color: COAT.blue });

  // the Law Core: a red-hot heart with three sparks caught round it
  const coreGroup = new THREE.Group();
  coreGroup.position.copy(CORE);
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 0), K.glow(0xff3a1c, 5.5)), shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: 0x160404, wireframe: true, fog: false }));
  heart.add(shell); const coreHalo = K.halo(0, 0, 0, 6, 0xff3418, 0.55); coreGroup.add(heart, coreHalo);
  const motes = [0xff8a5a, 0xffd0b0, 0xff5a30].map((c, i) => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), K.glow(c, 2.4));
    m.userData.phase = (i / 3) * Math.PI * 2; coreGroup.add(m); return m;
  });
  scene.add(coreGroup);
  const core = { group: coreGroup, halo: coreHalo, heart, motes, pos: coreGroup.position.clone() };

  // relics: collectables worth haul points
  const relics = [], SHELF = [Math.sin(LEDGES[4][0] * Math.PI / 180) * 10.2, LEDGES[4][1] + 1.2, PEN.z + Math.cos(LEDGES[4][0] * Math.PI / 180) * 10.2];
  const relicMat = new THREE.MeshStandardMaterial({ color: 0xffc85a, emissive: 0xff9a28, emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.5 });
  const relicGeo = new THREE.OctahedronGeometry(0.3);
  for (const [x, y, z] of [
    [-10, 1.2, 12 + C], [11.2, 1.2, 1 + C], [SHRINE.x, 0.72, SHRINE.z],
    [-10.4, 1.2, F + 6.4], [10.8, 1.2, F - 1.6], [-10.6, 1.2, F - 11.2],
    [KEEL_RELIC.x, KEEL_RELIC.y, KEEL_RELIC.z], [9, 4.2, -37], [-3.2, 1.2, -16],
    [0, 4.2, -43], [9.6, 4.3, -67], [-8.8, 1.2, -71.6],
    [-6, ALTAR + 1.2, -98.4], [...SHELF], [8.8, 1.2, -92.6], [-9, 1.2, -90.4],
  ]) {
    const m = new THREE.Object3D(); m.position.set(x, y, z); // a transform only: drawn through one instanced mesh
    relics.push({ mesh: m, base: y, taken: false, phase: Math.random() * 6 });
  }
  relics[2].under = b.lawObjects.find((o) => /tomb/.test(o.name)); // sealed in with the first keeper
  const relicInst = new THREE.InstancedMesh(relicGeo, relicMat, relics.length); relicInst.frustumCulled = false; scene.add(relicInst);
  relics.sync = () => { relics.forEach((r, i) => { r.mesh.scale.setScalar(r.mesh.visible && !r.far ? 1 : 0); r.mesh.updateMatrix(); relicInst.setMatrixAt(i, r.mesh.matrix); }); relicInst.instanceMatrix.needsUpdate = true; };
  relics.sync();

  const sky = buildSky(scene), sun = b.lights(), V = K.V;
  // what the one shadow lamp is in each room: where it hangs, where it points, how much of the floor it has to cover
  const aim = (to, dir, back) => ({ to, from: to.clone().addScaledVector(dir, -back) });
  const lamps = [
    { ...aim(V(1, 0, 5 + C), MOON, 26), half: 15, color: 0xb4cfee, k: 9 },
    { from: EYE, to: V(0, 0, F - 12), half: 3.6, color: 0xe6f0ff, k: 5, w: Math.cos(SPOT_HALF) },
    { ...aim(V(0, 0, -21), V(-0.12, -0.52, 1).normalize(), 40), half: 21, color: 0xc4d6ea, k: 2.1 },
    { ...aim(V(ROOF.x, 0, ROOF.z + 0.5), ROOF_DIR, 26), half: 4, color: 0xbfe0e6, k: 4.5, w: Math.cos(0.115) },
    { from: V(0, 24, -103), to: V(0, 0, -86.5), half: 15, color: 0xff4626, k: 3 },
  ];
  const rooms = [
    { name: 'The Watching Cathedral', hint: 'Steal the bell chain’s Solidity. Statues move when you look away.', z0: Z0, z1: Z1, spawn: new THREE.Vector3(0, 1.2, 9 + C) },
    { name: 'The Iron Fortress · Solidity', hint: 'The eye rides its rail and looks into each bend in turn. Wait behind iron, then run. Its light burns flesh, and it melts doors just as well.', z0: Z1, z1: Z2, spawn: new THREE.Vector3(3.4, 1.2, F + 9.6) },
    { name: 'The Abyss · Gravity', hint: 'The path falls away behind you: don’t stop. Or steal gravity, step off the edge, and run along the underside.', z0: Z2, z1: Z3, spawn: new THREE.Vector3(0, 1.2, -6.4) },
    { name: 'The Drowned Tomb · All at once', hint: 'The water is rising, and the way out keeps its jaws shut. Swing from ring to ring to the lit wheel and steal the sluice under it.', z0: Z3, z1: Z4, spawn: new THREE.Vector3(0, 3.8, -44) },
    { name: 'The Chained Giant', hint: 'The Core is up there, in its chest. Climb round the wall. When the red ring closes, don’t be in it. When a hand is down, jump on.', z0: Z4, z1: Z5, spawn: new THREE.Vector3(0, 1.2, -78.2) },
  ];
  { const hit = new THREE.Mesh(new THREE.BoxGeometry(4.8, 7.4, 4.8)); hit.position.set(SLUICE[0], 3.2, SLUICE[1]); hit.updateMatrixWorld(); hit.userData.lawObject = sluice; hit.userData.wide = 0.12; b.pickables.push(hit); } // aim anywhere on the frame
  return { sun, sky, lamps, stages, spawn: rooms[0].spawn.clone(), rooms, exit: null, sluice, relics, core, backWall, X, H, Z5 };
}

export function buildWorld(scene, physics, layout = 'vault') {
  const b = createBuilder(scene, physics);
  const level = layout === 'test' ? buildTestRoom(b) : buildVault(b);
  // what belongs to which room, so only the rooms you can see into are drawn
  const roomAt = roomAtZ, owned = level.rooms.map(() => []);
  if (owned.length) {
    for (const o of b.lawObjects) if (!o.isGuard) owned[roomAt(o.worldCenter(_C).z - (Math.abs(o.worldCenter(_C).z - EDGES[2]) < 0.1 || Math.abs(o.worldCenter(_C).z - EDGES[4]) < 0.1 ? -0.5 : 0))].push(o.meshes[0].parent);
    for (const g of b.guards) owned[g.room ?? roomAt(g.group.position.z)].push(g.model.root);
    level.stages.forEach((s, i) => owned[i].push(s.group)); owned[4].push(level.core.group);
  }
  if (layout !== 'test' && !/[?&]nosolids/.test(location.search)) physics.addStone(SOLIDS);
  const ventGlow = level.stages?.[2].vent;
  let seenFrom = '', lit = 0, fade = 1, lastT = 0;
  const sun = level.sun, sc = sun.shadow.camera;
  const setLamp = (i) => { const L = level.lamps[i]; lit = i; atmo.uSunRoom.value = i; sun.color.setHex(L.color); sc.left = sc.bottom = -L.half; sc.right = sc.top = L.half; sc.updateProjectionMatrix(); aimLamp(L); };
  const aimLamp = (L) => {
    sun.position.copy(L.from); sun.target.position.copy(L.to); sun.target.updateMatrixWorld();
    atmo.uSpotO.value.set(L.from.x, L.from.y, L.from.z, L.w ?? 0); atmo.uSpotD.value.copy(L.to).sub(L.from).normalize();
  };
  if (level.lamps) setLamp(0);
  return {
    sun: level.sun, sky: level.sky, lawObjects: b.lawObjects, pickables: b.pickables, guards: b.guards, stages: level.stages, lamps: level.lamps,
    spawn: level.spawn, rooms: level.rooms, backWall: level.backWall, dims: { X: level.X, H: level.H, Z5: level.Z5 }, exit: level.exit, relics: level.relics || [], core: level.core || null, sluice: level.sluice, ROOM: { h: H },
    /** things that move or vanish: hidden while the floor reflections are photographed */
    movables: [...b.lawObjects.filter((o) => !o.isGuard && !/door|gate/i.test(o.name)).map((o) => o.meshes[0].parent), ...b.guards.map((g) => g.group), ...(level.core ? [level.core.group] : []), ...(level.stages ? [...level.stages[2].loose.map((l) => l.g), ...level.stages[2].doomed.map((l) => l.g), ...level.stages[0].moving, ...level.stages[1].moving, ...level.stages[4].moving] : [])],
    /** hide the contents of rooms the camera can't see into (all = draw everything) */
    cull(z, all = false, pz = z) {
      if (!owned.length) return;
      const at = roomAt(THREE.MathUtils.clamp(z, EDGES[5] + 0.1, EDGES[0] - 0.1)), open = all || z < -38.8 || pz < -40.4 || z > EDGES[2], key = `${all ? 9 : at}${open}`; // over the abyss the tomb stays hidden until you are at its mouth
      if (key === seenFrom) return; seenFrom = key;
      owned.forEach((list, i) => { const v = all || (Math.abs(i - at) <= 1 && (i !== 3 || open)); for (const o of list) o.visible = v; });
      for (const r of level.relics) { const i = roomAt(r.mesh.position.z); r.far = !all && (Math.abs(i - at) > 1 || (i === 3 && !open)); }
      if (ventGlow) { const out = at < 3 && (z > EDGES[2] || !open); ventGlow.visible = out; for (const r of level.stages[2].rings) r.visible = out; }
    },
    get lit() { return lit; },
    /** photograph the floors with only their own room standing */
    solo(i) { owned.forEach((list, k) => { for (const o of list) o.visible = k === i; }); seenFrom = ''; if (level.lamps) setLamp(i); },
    /** one thing that went over the edge comes back to where it stood */
    sendHome(o) {
      o.body.setTranslation(o.home.p, true); o.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      o.body.setLinvel({ x: 0, y: 0, z: 0 }, true); o.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    },
    /** put every crate/block back where it started (respawn) */
    resetDynamic() { for (const o of b.lawObjects) if (o.home && o.body) this.sendHome(o); },
    update(pos, alarm = 0, t = 0) {
      if (!level.lamps) { sun.position.copy(pos).add(_C.set(7, 19, 5)); sun.target.position.copy(pos); sun.target.updateMatrixWorld(); return; }
      const dt = THREE.MathUtils.clamp(t - lastT, 0, 0.05), room = roomAt(THREE.MathUtils.clamp(pos.z, EDGES[5] + 0.1, EDGES[0] - 0.1)); lastT = t;
      // the lamp dies in the room you left and comes up in the one you entered
      fade = THREE.MathUtils.clamp(fade + (room === lit ? dt * 3 : -dt * 5), 0, 1); if (fade <= 0 && room !== lit) setLamp(room);
      const L = level.lamps[lit]; aimLamp(L); sun.intensity = L.k * fade * (L.on ?? 1);
      for (let i = Math.max(0, room - 1); i <= Math.min(4, room + 1); i++) level.stages[i].update(t, dt);
      if (level.sky) level.sky.material.uniforms.uTime.value = t;
      // anything that goes over the edge is put back, so nobody can throw away the only way up
      for (const o of b.lawObjects) if (o.home && o.body && o.body.translation().y < -14) this.sendHome(o);
    },
  };
}
