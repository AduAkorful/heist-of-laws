import * as THREE from 'three';
const _C = new THREE.Vector3(), _RED = new THREE.Color(0xff2430), _HEMI = new THREE.Color(0xb8b4ff);
import { LAW, createLawUniforms, makeLawMaterial, LawObject } from './laws.js';
import { Guard } from './guard.js';
import { getTextures, tiled } from './textures.js';
import { PROPS, boxUV } from './models.js';
import { buildDecor } from './decor.js';
import { buildObservatory } from './observatory.js';

const H = 10; // room height (ceiling)

/** Shared construction helpers for every layout. */
function createBuilder(scene, physics) {
  const R = physics.R, world = physics.world;
  const lawObjects = [], pickables = [], guards = [];
  const TX = getTextures();

  // tinted => polished marble floor; untinted => panelled stone wall
  const shellMat = (rx, ry, tint = 0xffffff) => {
    const floor = tint !== 0xffffff;
    const t = tiled(floor ? TX.floor : TX.wall, rx, ry);
    return new THREE.MeshStandardMaterial({ ...t, color: tint, roughness: 1, metalness: floor ? 0.0 : 0.05, normalScale: new THREE.Vector2(1, 1), envMapIntensity: floor ? 1.0 : 0.5 });
  };

  function shellBox(x, y, z, sx, sy, sz, mat) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true; mesh.castShadow = true;
    scene.add(mesh); pickables.push(mesh);
    mesh.userData.collider = world.createCollider(R.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(x, y, z));
    return mesh;
  }

  function lawBox({ name, pos, size, color, laws, dynamic, density = 12, rough = 0.55, metal = 0.0, kind = null }) {
    const uniforms = createLawUniforms();
    const meshes = [];
    const root = new THREE.Group();
    if (kind && PROPS[kind]) {
      const parts = PROPS[kind](size);
      for (const key of Object.keys(parts)) {
        const tex = key === 'brass' ? TX.brass : TX.marble;
        const t = tiled(tex, 1, 1);
        const small = kind === 'crate';   // crates are close to the camera: polished, brighter brass so they read as metal, not wood
        const mat = makeLawMaterial({ ...t, color: key === 'brass' ? (small ? 0xf4c766 : 0xe0b25a) : 0xf0ebe0, roughness: key === 'brass' ? (small ? 0.8 : 1.4) : 1, metalness: key === 'brass' ? 1 : 0, envMapIntensity: small && key === 'brass' ? 1.8 : 1.0 }, uniforms);
        const m = new THREE.Mesh(boxUV(parts[key], key === 'brass' ? 0.6 : 0.35), mat);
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

  const crate = (x, z, y = 0.6) => lawBox({ name: 'Brass crate', pos: [x, y, z], size: [1.2, 1.2, 1.2], color: 0xc89b3c, laws: [LAW.GRAVITY], dynamic: true, metal: 0.35, rough: 0.45, kind: 'crate' });
  const pillar = (x, z) => lawBox({ name: 'Marble pillar', pos: [x, 3, z], size: [1.4, 6, 1.4], color: 0xe6dfcf, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.3, kind: 'pillar' });
  const block = (x, z) => lawBox({ name: 'Marble block', pos: [x, 0.9, z], size: [1.8, 1.8, 1.8], color: 0xe6dfcf, laws: [LAW.GRAVITY, LAW.SOLIDITY], dynamic: true, density: 20, rough: 0.3, kind: 'block' });
  const guard = (cfg) => { const g = new Guard({ scene, physics, pickables, lawObjects, ceilingY: H, ...cfg }); guards.push(g); return g; };

  function lights(points = []) {
    const hemi = new THREE.HemisphereLight(0xb8b4ff, 0x40283a, 1.15); scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xd8dcff, 2.0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -18; sc.right = 18; sc.top = 18; sc.bottom = -18; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    // a fixed pool of 3 point lights re-assigned to the lamps nearest the player: constant light count
    // (no shader recompiles) and half the per-pixel lighting cost of one light per lamp
    const pool = [];
    for (let k = 0; k < Math.min(3, points.length); k++) { const l = new THREE.PointLight(0xffffff, 0, 22, 2); scene.add(l); pool.push(l); }
    sun.userData.pool = pool; sun.userData.lamps = points; sun.userData.hemi = hemi;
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
  b.guard({ name: 'Vault guard', pos: { x: 12, z: 6 }, waypoints: [[12, 6], [12, -10], [-1.5, -10], [-1.5, 6]], color: 0x8a4a4a });
  b.guard({ name: 'Night guard', pos: { x: -2, z: -12 }, waypoints: [[-2, -12], [-12, -12], [-12, -4], [-4, -4]], color: 0x6b5a8a });
  const sun = b.lights([[-10.5, 7, -10.5, 0xffc27a, 35]]);
  const spawn = new THREE.Vector3(-9, 1.2, 11);
  return { sun, spawn, rooms: [], exit: null };
}

/* ------------------------------------------------------------------------------------------- */
/* The vault: three rooms, one law each                                                          */
/* ------------------------------------------------------------------------------------------- */
function buildVault(b) {
  const X = 12; // half width
  const tints = [0xc4d4ff, 0xffe8c8, 0xe0d0ff, 0xc8f0e0, 0xffd0d8]; // faint cyan / gold / violet / green / rose greys
  const Z0 = 14, Z1 = -4, Z2 = -22, Z3 = -40, Z4 = -58, Z5 = -76;
  const scene = b.scene;
  const dark = new THREE.MeshStandardMaterial({ color: 0x121317, roughness: 1 });

  // outer shell
  const side = b.shellMat(9, H / 4), cap = b.shellMat(6, H / 4);
  const NIGHTSTONE = 0x8c7fb8; cap.color.setHex(NIGHTSTONE);
  const zm = (Z0 + Z5) / 2, zl = Z0 - Z5 + 2;
  const hide = [b.shellBox(-X - 0.5, H / 2, zm, 1, H, zl, side), b.shellBox(X + 0.5, H / 2, zm, 1, H, zl, side)];
  b.shellBox(0, H / 2, Z0 + 0.5, 2 * X + 2, H, 1, cap);
  const backWall = b.shellBox(0, H / 2, Z5 - 0.5, 2 * X + 2, H, 1, cap);
  hide.push(b.shellBox(0, H + 0.5, zm, 2 * X + 2, 1, zl, b.shellMat(6, 22)));

  // dividers with a 6m doorway (x -3..3), lintel above
  for (const z of [Z1, Z2, Z4]) {
    const w = b.shellMat(4, H / 4); w.color.setHex(NIGHTSTONE);
    b.shellBox(-7.5, H / 2, z, 9, H, 0.8, w);
    b.shellBox(7.5, H / 2, z, 9, H, 0.8, w);
    b.shellBox(0, 8, z, 6, 4, 0.8, w);
  }
  // Room 3 -> 4: a vent hole (x -1.6..1.6, y 3..5.2) in the divider
  {
    const w = b.shellMat(4, H / 4); w.color.setHex(NIGHTSTONE);
    b.shellBox(-6.8, H / 2, Z3, 10.4, H, 0.8, w);
    b.shellBox(6.8, H / 2, Z3, 10.4, H, 0.8, w);
    b.shellBox(0, 7.6, Z3, 3.2, 4.8, 0.8, w);
    b.shellBox(0, 1.5, Z3, 3.2, 3, 0.8, w);
    const glow = new THREE.MeshStandardMaterial({ color: 0x0b0c10, emissive: 0x2ee6ff, emissiveIntensity: 1.2 });
    for (const [x, y, sx, sy] of [[0, 5.3, 3.5, 0.14], [-1.7, 4.1, 0.14, 2.4], [1.7, 4.1, 0.14, 2.4]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.95), glow); m.position.set(x, y, Z3); scene.add(m);
    }
  }

  /** floor with a square hole (trapdoor panel + pit) centred at zc, across z range za..zb (za > zb) */
  function holeFloor(za, zb, zc, tint) {
    const f = b.shellMat(5, 9, tint), mid = (za + zb) / 2, depth = za - zb;
    b.shellBox(-7, -0.5, mid, 10, 1, depth, f);
    b.shellBox(7, -0.5, mid, 10, 1, depth, f);
    b.shellBox(0, -0.5, (zb + zc - 2) / 2, 4, 1, zc - 2 - zb, b.shellMat(2, 4, tint));
    b.shellBox(0, -0.5, (za + zc + 2) / 2, 4, 1, za - zc - 2, b.shellMat(2, 3, tint));
    b.shellBox(0, -9.5, mid, 2 * X, 1, depth, dark);
    b.lawBox({ name: 'Floor panel', pos: [0, -0.5, zc], size: [4, 1, 4], color: 0xb4ab94, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.6 });
  }
  const flat = (za, zb, tint) => b.shellBox(0, -0.5, (za + zb) / 2, 2 * X, 1, za - zb, b.shellMat(12, 9, tint));

  // --- Room 1: SIGHT — guards watch the doorway ---
  flat(Z0, Z1, tints[0]);
  b.pillar(-6, 6); b.pillar(6, 6);
  b.lawBox({ name: 'Marble wall', pos: [0, 2, 3.5], size: [4, 4, 0.6], color: 0xd9cfae, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.35, kind: 'wallslab' });
  b.crate(-9, 10); b.crate(9, 10); b.crate(-8.5, 10, 1.85);
  b.guard({ name: 'Sentinel', pos: { x: -11.2, z: 1.5 }, baseYaw: -Math.PI / 2, sweep: 0.85, color: 0x4f7fa8 });
  b.guard({ name: 'Gate guard', pos: { x: -8, z: -0.8 }, waypoints: [[-8, -0.8], [8, -0.8]], color: 0x8a4a4a });

  // --- Room 2: SOLIDITY — a sealed vault door and a trapdoor ---
  holeFloor(Z1, Z2, -12, tints[1]);
  b.lawBox({ name: 'Vault door', pos: [0, 3, Z2], size: [6, 6, 0.8], color: 0xd8b25a, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.35, metal: 0.4, kind: 'door' });
  b.pillar(-5, -8.5); b.pillar(5, -16.5);
  b.block(7, -7);
  b.guard({ name: 'Vault guard', pos: { x: -8, z: -12 }, waypoints: [[-8, -12], [8, -12]], color: 0x8a4a4a });
  b.guard({ name: 'Night guard', pos: { x: 9, z: -10 }, waypoints: [[9, -10], [9, -19], [-9, -19], [-9, -10]], color: 0x6b5a8a });

  // --- Room 3: GRAVITY — float a crate up to the vent ---
  const ledgeTop = 3.0;
  flat(Z2, Z3, tints[2]);
  b.shellBox(0, ledgeTop - 0.3, -37, 24, 0.6, 6, b.shellMat(12, 3, tints[2]));
  b.crate(0, -33.0);                 // right beside the ledge edge: take its gravity, ride it up
  b.crate(-8, -28); b.crate(7, -29); b.block(-5, -26);
  b.pillar(5, -33.5);
  b.guard({ name: 'Vent guard', pos: { x: 9, z: -26 }, waypoints: [[9, -26], [-9, -26]], color: 0x6b5a8a });

  // --- Room 4: COMBINATION — sentinel + warden over a trapdoor + a sealed door ---
  holeFloor(Z3, Z4, -52, tints[3]);
  b.shellBox(0, ledgeTop - 0.3, -42.7, 8, 0.6, 4.6, b.shellMat(4, 2, tints[3])); // landing ledge inside the vent
  b.lawBox({ name: 'Vault door', pos: [0, 3, Z4], size: [6, 6, 0.8], color: 0xd8b25a, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.35, metal: 0.4, kind: 'door' });
  b.pillar(-6, -47); b.pillar(6, -56);
  b.crate(-9, -45); b.crate(9, -47); b.block(8, -44);
  b.guard({ name: 'Door sentinel', pos: { x: -11.2, z: -55.5 }, baseYaw: -Math.PI / 2, sweep: 0.9, color: 0x4f7fa8 });
  b.guard({ name: 'Warden', pos: { x: -8, z: -52 }, waypoints: [[-8, -52], [8, -52]], color: 0x8a4a4a });

  // --- Room 5: ALL THREE — the Law Core on a raised platform behind a sealed gate ---
  holeFloor(Z4, Z5, -64, tints[4]);
  b.shellBox(0, ledgeTop - 0.3, -73, 24, 0.6, 6, b.shellMat(12, 3, tints[4]));
  b.lawBox({ name: 'Core gate', pos: [0, 6.5, -71.6], size: [24, 7, 0.7], color: 0xd8b25a, laws: [LAW.SOLIDITY], dynamic: false, rough: 0.35, metal: 0.4, kind: 'gate' });
  b.shellBox(0, 3.5, -74.6, 1.6, 1, 1.6, new THREE.MeshStandardMaterial({ color: 0x2a2c34, roughness: 0.4, metalness: 0.6 }));
  b.crate(0, -69.0);                 // beside the platform edge
  b.crate(-8, -62); b.crate(8, -60); b.block(-9, -67);
  b.pillar(-6, -61); b.pillar(6, -67);
  b.guard({ name: 'Core sentinel', pos: { x: 11.2, z: -66 }, baseYaw: Math.PI / 2, sweep: 0.9, color: 0x4f7fa8 });
  b.guard({ name: 'Core warden', pos: { x: -8, z: -64 }, waypoints: [[-8, -64], [8, -64]], color: 0x6b5a8a });

  // the Law Core: three coloured motes orbiting a bright heart
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 5.2, -74.6);
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cf, emissiveIntensity: 2.2, roughness: 0.3 }));
  coreGroup.add(heart);
  const motes = [0x9b5cff, 0xffc233, 0x2ee6ff].map((c, i) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.2) }));
    m.userData.phase = (i / 3) * Math.PI * 2; coreGroup.add(m); return m;
  });
  scene.add(coreGroup);
  const core = { group: coreGroup, heart, motes, pos: coreGroup.position.clone() };

  // relics: collectables worth haul points
  const relics = [];
  const relicMat = new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xffb830, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.5 });
  const relicGeo = new THREE.OctahedronGeometry(0.3);
  for (const [x, y, z] of [
    [-10, 1.2, 12], [10, 1.2, -2.5], [0, 1.2, 12],
    [11, 1.2, -18], [-11, 1.2, -6], [0, 1.4, -20.5],
    [-9, 4.2, -37], [9, 4.2, -37], [10, 1.2, -36],
    [0, 4.2, -43], [10.5, 1.2, -50], [-10.5, 1.2, -56],
    [-8, 4.2, -74], [8, 4.2, -74], [10.5, 1.2, -62], [-10.5, 1.2, -70],
  ]) {
    const m = new THREE.Object3D(); m.position.set(x, y, z); // a transform only: drawn through one instanced mesh
    relics.push({ mesh: m, base: y, taken: false, phase: Math.random() * 6 });
  }
  const relicInst = new THREE.InstancedMesh(relicGeo, relicMat, relics.length); relicInst.frustumCulled = false; scene.add(relicInst);
  relics.sync = () => { relics.forEach((r, i) => { r.mesh.scale.setScalar(r.mesh.visible ? 1 : 0); r.mesh.updateMatrix(); relicInst.setMatrixAt(i, r.mesh.matrix); }); relicInst.instanceMatrix.needsUpdate = true; };
  relics.sync();

  // ceiling lamps and glowing doorway frames, tinted per room
  const accents = [0x2ee6ff, 0xffc233, 0xb48cff, 0x6ff0b0, 0xff8aa0];
  const lampGeo = new THREE.BoxGeometry(5, 0.12, 1.2);
  [5, -13, -31, -49, -67].forEach((z, i) => {
    const m = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(accents[i]).multiplyScalar(1.05) }));
    m.position.set(0, 9.94, z); // the hanging machines replace the old ceiling light boxes
  });
  [[Z1, 0], [Z2, 1], [Z4, 3]].forEach(([z, ai]) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accents[ai + 1] ?? accents[ai]).multiplyScalar(1.05) });
    for (const [x, y, sx, sy] of [[-3.02, 3, 0.1, 6], [3.02, 3, 0.1, 6], [0, 6.02, 6.14, 0.1]]) {
      for (const f of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.06), mat); m.position.set(x, y, z + f * 0.55); scene.add(m); }
    }
  });

  const obs = buildObservatory(b, { X, H, Z0, Z5, dividers: [Z1, Z2, Z3, Z4], vent: Z3, accents, hide, rooms: [Z0, Z1, Z2, Z3, Z4].map((z0, i) => ({ z0, z1: [Z1, Z2, Z3, Z4, Z5][i] })) });
  buildDecor(b, { X, H, Z0, Z5, dividers: [Z1, Z2, Z3, Z4], doorways: [Z1, Z2, Z4], accents, rooms: [Z0, Z1, Z2, Z3, Z4].map((z0, i) => ({ z0, z1: [Z1, Z2, Z3, Z4, Z5][i], lampZ: [5, -13, -31, -49, -67][i] })) });
  const sun = b.lights([
    [0, 6.2, 5, 0x9fd8ff, 28], [0, 6.2, -13, 0xffd27a, 28], [0, 6.2, -31, 0xb99cff, 28],
    [0, 6.2, -49, 0x9fe8c0, 28], [0, 6.2, -61, 0xffa8b0, 22], [0, 6, -74.5, 0xfff2cf, 16],
  ]);
  const rooms = [
    { name: 'The Lantern Gallery · Sight', hint: 'Guards see with light. Take their sight and they walk blind.', z0: Z0, z1: Z1, spawn: new THREE.Vector3(0, 1.2, 9) },
    { name: 'The Loom Hall · Solidity', hint: 'Take the door’s solidity. Take the floor’s under a guard.', z0: Z1, z1: Z2, spawn: new THREE.Vector3(0, 1.2, -5) },
    { name: 'The Orrery Dome · Gravity', hint: 'Lift a crate’s gravity, ride it up, jump to the vent.', z0: Z2, z1: Z3, spawn: new THREE.Vector3(0, 1.2, -24) },
    { name: 'The Broken Wing · All at once', hint: 'Watch the carry limit: three laws at once, and they slip home.', z0: Z3, z1: Z4, spawn: new THREE.Vector3(0, 3.8, -42.5) },
    { name: 'The Core Chamber', hint: 'Sight, gravity and solidity. The Core is on the platform.', z0: Z4, z1: Z5, spawn: new THREE.Vector3(0, 1.2, -60) },
  ];
  return { sun, spawn: rooms[0].spawn.clone(), rooms, exit: null, relics, core, obs, backWall, X, H, Z5 };
}

export function buildWorld(scene, physics, layout = 'vault') {
  const b = createBuilder(scene, physics);
  const level = layout === 'test' ? buildTestRoom(b) : buildVault(b);
  const off = new THREE.Vector3(9, 18, 7);
  return {
    lawObjects: b.lawObjects, pickables: b.pickables, guards: b.guards,
    spawn: level.spawn, rooms: level.rooms, backWall: level.backWall, dims: { X: level.X, H: level.H, Z5: level.Z5 }, exit: level.exit, relics: level.relics || [], core: level.core || null, ROOM: { h: H },
    /** put every crate/block back where it started (respawn) */
    resetDynamic() {
      for (const o of b.lawObjects) {
        if (!o.home || !o.body) continue;
        o.body.setTranslation(o.home.p, true); o.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        o.body.setLinvel({ x: 0, y: 0, z: 0 }, true); o.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
    },
    update(pos, alarm = 0, t = 0) { // keep the shadow frustum on the player; alarm 0..1 floods the lamps red
      if (level.obs) { // which laws are missing from each room right now: the room's machine reacts
        const miss = level.rooms.map(() => [0, 0, 0]);
        for (const o of b.lawObjects) {
          if (!o.isAnomalous()) continue;
          const z = o.worldCenter(_C).z + 0.5, ri = level.rooms.findIndex((r) => z <= r.z0 && z > r.z1);
          if (ri >= 0) for (const l of o.base) if (!o.has[l]) miss[ri][l]++;
        }
        level.obs.update(t, miss);
      }
      level.sun.position.copy(pos).add(off);
      level.sun.target.position.copy(pos);
      level.sun.target.updateMatrixWorld();
      const { pool, lamps } = level.sun.userData;
      if (pool && pool.length) {
        const near = lamps.map((p) => [p, Math.hypot(p[0] - pos.x, p[2] - pos.z)]).sort((a, b) => a[1] - b[1]);
        const pulse = alarm > 0 ? 0.55 + 0.45 * Math.sin(t * 7.5) : 0;
        pool.forEach((l, k) => {
          const [p] = near[k];
          l.position.set(p[0], p[1], p[2]); l.color.setHex(p[3]);
          const flicker = 1 + Math.sin(t * 11 + k * 3.1) * 0.025 + Math.sin(t * 23.7 + k) * 0.02; // lamps breathe a little
          if (alarm > 0) l.color.lerp(_RED, Math.min(1, alarm) * (0.55 + 0.35 * pulse));
          l.intensity = p[4] * flicker * (1 + alarm * pulse * 0.35);
        });
        const hemi = level.sun.userData.hemi;
        if (hemi) { hemi.color.copy(_HEMI).lerp(_RED, alarm * 0.15 * (0.5 + pulse * 0.5)); }
      }
    },
  };
}
