import { charms } from './keepsakes.js';
import * as THREE from 'three';
import { NO_STONE } from './physics.js';
import { buildMoth, Scarf } from './characters.js';

const HALF = 0.45, RAD = 0.35, FOOT = HALF + RAD; // capsule: centre -> sole = 0.8
/* the moves: every one of them feeds `flow`, and flow is speed */
const RUN = 7.4, FLOW_STEP = 0.75, FLOW_MAX = 5, FLOW_HOLD = 2.6;
const DASH = 0.19, DASH_V = 25, DASH_CD = 1.25, DASHES = 2;
const WALL_T = 1.35, CLIMB_T = 0.42, HOOK_R = 15, REEL = 11;
const clamp = THREE.MathUtils.clamp, ang = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const SLIDE = 0.8, MANTLE = 0.26, LEDGE_MIN = 0.4, LEDGE_MAX = 1.25; // ledges up to 1.25 m above the feet: crates yes, the 3 m ledges no
const STAND = 0.85, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // how far off a wall the thief likes to stand

const _g = new THREE.Vector3(), _w = new THREE.Vector3();
export class Player {
  constructor(physics, scene, spawn) {
    const R = physics.R, world = physics.world;
    this.physics = physics;
    this.pos = spawn.clone();
    this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z));
    this.collider = world.createCollider(R.ColliderDesc.capsule(HALF, RAD).setFriction(0).setCollisionGroups(0x0001fffd) /* skips dynamic bodies in the solver; the controller still sees them */, this.body);
    const kcc = world.createCharacterController(0.02);
    kcc.setUp({ x: 0, y: 1, z: 0 });
    kcc.setSlideEnabled(true);
    kcc.setMaxSlopeClimbAngle(52 * Math.PI / 180);
    kcc.setMinSlopeSlideAngle(60 * Math.PI / 180);
    kcc.enableAutostep(0.35, 0.2, false);
    kcc.enableSnapToGround(0.25);
    kcc.setApplyImpulsesToDynamicBodies(false); // we push manually: sideways only, never pressing down on what we stand on
    this.kcc = kcc;
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.grounded = false;
    this.coyote = 0;
    this.carry = new THREE.Vector3(); this.push = new THREE.Vector3(); this.lift = 0; this.water = -99; this.swim = false; this.swimV = 0; // water: where its surface stands. push: wind; lift: how far the drawn feet stand above the water (dry stones)
    this.facing = 0;
    this.speed = 0;
    this.noclipUntil = 0;
    this.power = [0, 0, 0];            // seconds left of spent laws: [gravity, solidity, sight]
    this.slideT = 0; this.slideDir = new THREE.Vector3(); this.sliding = false; this.mantle = null; this.events = [];
    this._mv = new THREE.Vector3(); this._pp = new THREE.Vector3(); this._lo = new THREE.Vector3();
    this.flip = 0; this.flipW = 0; this.glide = 0; this.xray = 0; this.liftT = 0; // powers.js
    this.phaseHandles = new Set();     // collider handles of lawful walls/doors/pillars we may slip through
    this.phaseBoxes = [];
    this.phasePred = (c) => !this.phaseHandles.has(c.handle);
    this.swarmHandles = new Set();     // keepers, statues and bars: a cloud of moths goes straight through them
    this.swarmPred = (c) => !this.swarmHandles.has(c.handle) && !(this.power[1] > 0 && this.phaseHandles.has(c.handle));
    this.wallPred = (c) => !this.swarmHandles.has(c.handle);
    this.hooks = []; this.hookAim = null; // places the scarf can catch: { pos, on }
    this.resetMoves();

    // --- thief (merged, vertex-coloured limbs; animated) ---
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0x9b5cff });
    this.rig = buildMoth({ glowMat: this.glowMat }); // body materials are transparent up-front so going ghostly only changes opacity
    this.rig.skinned.forEach((m) => { m.castShadow = true; });
    this.scarf = new Scarf(scene, 13, 0.11);
    this._anchor = new THREE.Vector3(); this._right = new THREE.Vector3();
    this.charms = charms(this.rig.bone.hips);
    const g = this.rig.root;
    this.model = g;
    this.visual = new THREE.Group();
    this.visual.add(g);
    scene.add(this.visual);
    this.sync();
  }

  sync() {
    this.visual.position.set(this.pos.x, this.pos.y - FOOT + this.flipW * FOOT * 2 + this.lift, this.pos.z);
    this.visual.rotation.y = this.facing;
    this.visual.rotation.z = this.flipW * Math.PI;
  }

  resetMoves() {
    this.maxDash ??= DASHES; this.maxAir ??= 1; // keepsakes raise these
    this.flow = 0; this.flowT = 0; this.lastLink = ''; this.dashT = 0; this.dashes = this.maxDash; this.dashDir ??= new THREE.Vector3();
    this.back = 0; if (this.open) { this.open.ok = false; this.open.t = 0; }
    this.airJumps = this.maxAir; this.wall = null; this.wallCool = 0; this.climbed = false; this.lastWall ??= new THREE.Vector3(); this.lastWall.set(0, 0, 0);
    this.swing = null; this.swingCool = 0; this.dive = false; this.flipT = 0; this.roll = 0; this.slideT = 0;
  }
  /** one move linked into the next: different moves build flow, repeating one only keeps it alive */
  link(name) {
    if (name !== this.lastLink && this.flow < FLOW_MAX) { this.flow = Math.min(FLOW_MAX, Math.floor(this.flow + 0.001) + 1); this.events.push('flow'); }
    this.lastLink = name; this.flowT = FLOW_HOLD;
  }
  /** nothing can lay a hand on you in the middle of these */
  get slippery() { return this.dashT > 0 || this.slideT > 0 || this.dive || !!this.swing; }
  /** the best thing to throw the scarf at: near the middle of the view, in reach, above you, nothing in between */
  pickHook(cam) {
    let best = null, bs = 0.72; const cd = this._cd ??= new THREE.Vector3(), d = this._hd ??= new THREE.Vector3(), eye = cam.camera.position; cam.camera.getWorldDirection(cd);
    for (const h of this.hooks) {
      if (h.on === false) continue;
      const r = h.pos.distanceTo(this.pos); if (r > HOOK_R || r < 1.6 || h.pos.y < this.pos.y + 0.9) continue;
      const k = d.subVectors(h.pos, eye).normalize().dot(cd) - r * 0.006; if (k <= bs) continue;
      const w = this.physics.castWall(this.pos, d.subVectors(h.pos, this.pos).divideScalar(r), r - 0.6, this.collider, this.wallPred); if (w) continue;
      bs = k; best = h;
    }
    return best;
  }
  /** a wall worth running on: beside you, or straight ahead (then you run up it) */
  findWall(hx, hz) {
    const P = this.physics, o = this._lo.set(this.pos.x, this.pos.y + 0.15, this.pos.z); let best = null;
    for (const [c, s, reach] of [[1, 0, 0.45], [0.7, 0.71, 0.6], [0.7, -0.71, 0.6], [0, 1, 0.65], [0, -1, 0.65]]) {
      const w = P.castWall(o, { x: hx * c - hz * s, y: 0, z: hz * c + hx * s }, RAD + reach, this.collider, this.wallPred, true);
      if (w && Math.abs(w.normal.y) < 0.2 && (!best || w.toi < best.toi)) best = w;
    }
    return best;
  }

  /** how high this room goes */
  get top() { return this.tall && this.pos.z < this.tall[0] ? this.tall[1] : this.ceilingY ?? 10; }
  resetPowers() { this.glide = 0; this.xray = 0; if (this.flip > 0) { this.flip = 0; this.kcc.setUp({ x: 0, y: 1, z: 0 }); } this.flipW = 0; }

  /** ceiling walk: gravity points up for `secs` */
  setFlip(secs) { this.flip = secs; this.kcc.setUp({ x: 0, y: -1, z: 0 }); this.vy = 0; this.grounded = false; }

  teleport(v) {
    this.pos.copy(v); this.vy = 0; this.vel.set(0, 0, 0); this.mantle = null; this.resetMoves(); this._pp?.copy(v);
    this.body.setTranslation(v, true); this.body.setNextKinematicTranslation(v);
    this.scarf?.reset();
    this.sync();
  }

  /** is there a ledge just ahead, low enough to vault onto, with room to stand on top? returns a mantle plan */
  /** bounced off something in flight: lose the way you had, and spin off it */
  knock(x, y, z) { const v = this.vel.x * x + this.vel.z * z; if (v < 0) { this.vel.x -= x * v * 1.5; this.vel.z -= z * v * 1.5; } this.vel.x *= 0.6; this.vel.z *= 0.6; this.vy = this.vy * 0.4 + y * 3; }

  findLedge(wish) {
    const P = this.physics, me = this.collider, feet = this.pos.y - FOOT, o = this._lo;
    const dir = { x: wish.x, y: 0, z: wish.z };
    // look down from above, just past the capsule's front
    const reach = RAD + 0.35, topY = feet + LEDGE_MAX + 0.4;
    o.set(this.pos.x + dir.x * reach, topY, this.pos.z + dir.z * reach);
    const d = P.castRay(o, { x: 0, y: -1, z: 0 }, LEDGE_MAX + 0.4 - LEDGE_MIN + 0.05, me);
    if (d == null || d < 0.02) return null; // nothing there, or the probe started inside something
    const top = topY - d, h = top - feet;
    if (h < LEDGE_MIN || h > LEDGE_MAX) return null;
    // it must be an edge we are facing: a wall face just below the top, close in front
    o.set(this.pos.x, top - 0.12, this.pos.z);
    const wd = P.castRay(o, dir, reach + 0.1, me);
    if (wd == null) return null;
    // and clear above: the space our body will occupy on top
    o.set(this.pos.x, top + FOOT * 2 + 0.05, this.pos.z);
    if (P.castRay(o, dir, wd + RAD + 0.45, me) != null) return null;
    o.set(this.pos.x, top + 0.15, this.pos.z);
    if (P.castRay(o, dir, wd + RAD + 0.45, me) != null) return null;
    const ahead = wd + RAD + 0.12;
    o.set(this.pos.x + dir.x * ahead, top + FOOT * 2 + 0.05, this.pos.z + dir.z * ahead);
    const d2 = P.castRay(o, { x: 0, y: -1, z: 0 }, FOOT * 2 + 0.3, me);
    if (d2 == null || Math.abs(o.y - d2 - top) > 0.15) return null; // the top must continue far enough to stand on
    return {
      t: 0, dir: new THREE.Vector3(dir.x, 0, dir.z),
      from: this.pos.clone(), to: new THREE.Vector3(this.pos.x + dir.x * ahead, top + FOOT + 0.03, this.pos.z + dir.z * ahead),
    };
  }

  /** lawful solid things (walls, doors, pillars, crates) the thief can pass through while Solidity is spent */
  setPhaseable(objs) {
    this.phaseBoxes = []; this.phaseHandles.clear();
    for (const o of objs) {
      if (!o.collider || !o.base.includes(1) || /panel|sluice/i.test(o.name)) continue;
      this.phaseHandles.add(o.collider.handle);
      this.phaseBoxes.push({ collider: o.collider, half: o.collider.halfExtents() });
    }
  }

  /** is the thief's capsule inside this (cuboid) collider? */
  inside(collider) {
    if (!collider || !collider.halfExtents) return false;
    const t = collider.translation(), h = collider.halfExtents();
    return Math.abs(this.pos.x - t.x) < h.x + 0.36 && Math.abs(this.pos.y - t.y) < h.y + 0.82 && Math.abs(this.pos.z - t.z) < h.z + 0.36;
  }

  /** is a keeper, statue or set of bars where we would come back together? */
  overlapping() { for (const c of this.swarm || []) if (c.isEnabled() && !c.isSensor()) { const t = c.translation(), h = c.halfExtents?.(), r = h ? 0 : c.radius?.() ?? 0.35; if (Math.abs(this.pos.x - t.x) < (h ? h.x : r) + RAD && Math.abs(this.pos.z - t.z) < (h ? h.z : r) + RAD && Math.abs(this.pos.y - t.y) < (h ? h.y : 0.8) + FOOT) return true; } return false; }
  setSwarm(list) { this.swarm = list; this.swarmHandles.clear(); for (const c of list) this.swarmHandles.add(c.handle); }

  update(dt, input, cam) {
    const R = this.physics.R;
    const f = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const r = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const wish = new THREE.Vector3().addScaledVector(cam.forward(), f).addScaledVector(cam.right(), r);
    const moving = wish.lengthSq() > 0;
    if (moving) wish.normalize();
    const gd = this.zeroG ? this.guide : null; let pull = 0; // flying out: the boat draws you in, so nobody sails straight past it
    if (gd) {
      _g.subVectors(gd, this.pos); const far = _g.length() || 1, steer = r || input.down('Space') || input.down('KeyC'); this.own = steer ? 0.45 : Math.max(0, (this.own || 0) - dt);
      _g.divideScalar(far); if (f >= 0) pull = far < 24 ? 0.55 + 0.4 * (1 - far / 24) : f > 0 ? 0.6 : 0; if (this.own > 0) pull *= far < 24 ? 0.6 : 0.2;
      if (pull) { wish.lerp(_w.set(_g.x, 0, _g.z), pull); if (wish.lengthSq() > 1) wish.normalize(); }
    }
    const Z = this.zeroG, hs = Math.hypot(this.vel.x, this.vel.z), free = !Z && this.flip <= 0; // free: the right way up, with weight
    const tapC = input.hit('KeyC'), tapDash = input.hit('ShiftLeft') || input.hit('ShiftRight'), hookHeld = input.down('Mouse2') || input.down('KeyE'), tapHook = input.hit('Mouse2') || input.hit('KeyE');
    const fx = hs > 1 ? this.vel.x / hs : -Math.sin(this.facing), fz = hs > 1 ? this.vel.z / hs : -Math.cos(this.facing); // the way we are going
    this.jumpWant = input.hit('Space') ? 0.13 : (this.jumpWant || 0) - dt;
    for (const k of ['slideCool', 'wallCool', 'swingCool', 'flipT']) this[k] = Math.max(0, (this[k] || 0) - dt);
    if (this.dashes < this.maxDash) this.dashes = Math.min(this.maxDash, this.dashes + dt / DASH_CD);
    // flow drains when the chain stops
    this.flowT -= dt * (hs < 3.5 && !this.swing && !this.mantle ? 2.5 : 1); if (this.flowT <= 0) { this.flow = Math.max(0, this.flow - dt * 2.2); if (this.flow === 0) this.lastLink = ''; }

    // ---- moth dash: come apart, cross the gap as a swarm, come together again
    if (tapDash && !Z && this.dashes >= 1 && this.dashT <= 0 && !this.mantle) {
      this.dashes -= 1; this.dashT = DASH; this.dashKeep = Math.max(hs, RUN + 1); this.dashHits = new Set();
      if (moving) this.dashDir.copy(wish); else this.dashDir.set(-Math.sin(this.facing), 0, -Math.cos(this.facing));
      this.swing = this.wall = null; this.dive = false; this.slideT = 0; this.facing = Math.atan2(-this.dashDir.x, -this.dashDir.z); this.link('dash'); this.events.push('dash');
    }
    // ---- slide: C on the run. Dive: C in the air
    if (tapC && free && this.dashT <= 0 && !this.mantle) {
      if (this.grounded && hs > 4.6 && this.slideT <= 0 && this.slideCool <= 0) { this.slideT = SLIDE; this.slideV = Math.max(10.5, hs + 2); this.slideDir.set(fx, 0, fz); this.link('slide'); this.events.push('slide'); }
      else if (!this.grounded && this.coyote <= 0 && !this.dive) {
        const dx = moving ? wish.x : fx, dz = moving ? wish.z : fz, v = Math.max(14, hs + 3);
        this.dive = true; this.swing = this.wall = null; this.vel.set(dx * v, 0, dz * v); this.vy = Math.min(this.vy, -2.5); this.link('dive'); this.events.push('dive');
      }
    }
    if (this.slideT > 0) { this.slideT -= dt; if (this.slideT <= 0 || !this.grounded) { this.slideT = 0; this.slideCool = 0.25; } }
    const sliding = this.slideT > 0;
    this.sliding = sliding;
    const sneak = input.down('KeyC') && this.grounded && !sliding && !Z && this.dashT <= 0;
    this.crouch = (this.crouch || 0) + ((sneak || sliding ? 1 : 0) - (this.crouch || 0)) * Math.min(1, dt * 10);
    this.sneaking = this.crouch > 0.5;
    const quick = input.down('ShiftLeft') || input.down('ShiftRight');
    const top = Z ? (quick ? 9.5 : 7.5) : this.swim ? 4.4 : (sneak ? 2.7 : RUN + this.flow * FLOW_STEP) * (this.grounded ? 1 - 0.42 * clamp((this.water - this.pos.y + FOOT - 0.25) / 0.9, 0, 1) : 1);
    // on the ground: quick to answer, a beat longer to reach full speed, feet planted hard to stop. Speed you earned from a
    // move bleeds away slowly. In the air you can still steer, but letting go keeps your momentum
    const fast = this.vel.x * wish.x + this.vel.z * wish.z > 5, over = fast && hs > top && !sneak;
    const rate = Z ? (moving ? 7 : 9) : over ? (this.grounded ? 1.5 : 0.7) : this.grounded ? (moving ? (fast ? 8 : 14) : 12) : moving ? (this.glide > 0 ? 11 : 5) : 1.2;
    const k = 1 - Math.exp(-dt * rate);
    if (this.dive) { if (moving) { this.vel.x += (wish.x * hs - this.vel.x) * dt * 1.6; this.vel.z += (wish.z * hs - this.vel.z) * dt * 1.6; } }
    else if (sliding) { // momentum along the slide, a little steering
      const u = this.slideT / SLIDE, sp = 5.5 + (this.slideV - 5.5) * Math.min(1, u * 1.5);
      if (moving) { this.slideDir.lerp(wish, Math.min(1, dt * 2.6)); this.slideDir.y = 0; this.slideDir.normalize(); }
      this.vel.x = this.slideDir.x * sp; this.vel.z = this.slideDir.z * sp;
    } else if (over && !Z) { // turn the speed, don't throw it away
      const v = hs + (top - hs) * k, t = 1 - Math.exp(-dt * (this.grounded ? 9 : 3)), x = fx + (wish.x - fx) * t, z = fz + (wish.z - fz) * t, l = Math.hypot(x, z) || 1;
      this.vel.x = x / l * v; this.vel.z = z / l * v;
    } else {
      this.vel.x += (wish.x * top - this.vel.x) * k;
      this.vel.z += (wish.z * top - this.vel.z) * k;
    }

    // ---- scarf swing: hold to hang, let go to fly
    this.hookAim = Z || this.swing || this.swingCool > 0 ? null : this.pickHook(cam);
    if (tapHook && this.hookAim && free && !this.mantle) {
      const h = this.hookAim, r = h.pos.distanceTo(this.pos), below = this.physics.castRay({ x: h.pos.x, y: h.pos.y - 1.2, z: h.pos.z }, { x: 0, y: -1, z: 0 }, 14, this.collider);
      const floor = Math.max(this.water - 0.5, below == null ? h.pos.y - 8 : h.pos.y - 1.2 - below), nx = (h.pos.x - this.pos.x) / r, nz = (h.pos.z - this.pos.z) / r;
      this.swing = { h, rope: r, len: clamp(Math.min(r * 0.92, h.pos.y - floor - 1.7), 2, 9), t: 0 };
      this.dive = false; this.wall = null; this.slideT = 0; this.dashT = 0; this.grounded = false; this.coyote = 0;
      this.vel.x += nx * 5.5; this.vel.z += nz * 5.5; this.vy = Math.max(this.vy, 5); this.link('swing'); this.events.push('hook'); h.grab?.();
    }
    this.coyote = this.grounded ? 0.18 : this.coyote - dt;
    if (this.grounded) { this.airJumps = this.maxAir; this.climbed = false; this.lastWall.set(0, 0, 0); }
    const light = this.power[0] > 0;
    if (Z) { // no gravity at all: Space rises, C sinks, everything drifts
      const look = (f > 0 ? clamp(-(cam.pitch - 0.15) * 1.8, -1, 1) : 0) * (1 - pull) + (gd ? clamp((gd.y - this.pos.y) * 0.35 - this.vy * 0.1, -1, 1) * pull : 0); // W flies where you look, and leans towards the boat
      const th = clamp((input.down('Space') ? 1 : 0) - (input.down('KeyC') ? 1 : 0) + look, -1, 1);
      this.vy = clamp((this.vy + th * 15 * dt) * Math.exp(-dt * 1.6), -7, 7);
    } else if (this.dashT > 0) {
      this.dashT -= dt; const through = this.dashT <= 0 && this.dashOver < 0.14 && this.overlapping(); // never re-form inside somebody
      if (through) { this.dashOver += dt; this.dashT = 0.001; } else if (this.dashT > 0) this.dashOver = 0;
      this.vel.set(this.dashDir.x * DASH_V, 0, this.dashDir.z * DASH_V); this.vy = 0;
      if (this.dashT <= 0) { const v = Math.min(this.dashKeep + 1.5, 14); this.vel.set(this.dashDir.x * v, 0, this.dashDir.z * v); this.vy = this.grounded ? 0 : 1.2; this.dashT = 0; this.events.push('form'); }
    } else if (this.swing) {
      const w = this.swing, h = w.h.pos; w.t += dt;
      this.vy -= 21 * dt; if (moving) { this.vel.x += wish.x * 11 * dt; this.vel.z += wish.z * 11 * dt; }
      w.rope += clamp(w.len - w.rope, -REEL * dt, REEL * dt);
      let x = this.pos.x + this.vel.x * dt - h.x, y = this.pos.y + 0.5 + this.vy * dt - h.y, z = this.pos.z + this.vel.z * dt - h.z; const l = Math.hypot(x, y, z) || 1;
      if (l > w.rope) { // taut: whatever speed pointed outward is turned along the arc
        x /= l; y /= l; z /= l; const out = this.vel.x * x + this.vy * y + this.vel.z * z; if (out > 0) { this.vel.x -= x * out; this.vy -= y * out; this.vel.z -= z * out; }
        const pull = Math.min((l - w.rope) / dt, 16) * 0.55; this.vel.x -= x * pull * 0.35; this.vy -= y * pull * 0.35; this.vel.z -= z * pull * 0.35; w.fix = [-x * (l - w.rope), -y * (l - w.rope), -z * (l - w.rope)];
      } else w.fix = null;
      const v = Math.hypot(this.vel.x, this.vy, this.vel.z); if (v > 17) { const q = 17 / v; this.vel.x *= q; this.vy *= q; this.vel.z *= q; }
      const jumpOff = this.jumpWant > 0 && w.t > 0.08;
      if (jumpOff || !hookHeld || (this.pos.y > h.y - 0.6 && w.t > 0.2) || (this.grounded && w.t > 0.5) || w.h.on === false) {
        this.swing = null; this.swingCool = 0.12; this.vel.x *= 1.12; this.vel.z *= 1.12; this.vy = Math.max(this.vy * 1.05, 0) + (jumpOff ? 6.4 : 5); this.jumpWant = 0; this.airJumps = this.maxAir; this.climbed = false; this.lastWall.set(0, 0, 0); this.flipT = 0.5; this.flowT = FLOW_HOLD; this.events.push('fling');
      }
    } else {
      // ---- walls: run along them, run up them, kick off them
      if (free && !this.grounded && !this.mantle && !this.dive && this.power[1] <= 0) {
        if (!this.wall && this.wallCool <= 0 && moving && this.vy < 5.5 && hs > 3) {
          const dx = this.vel.x / hs, dz = this.vel.z / hs, w = this.findWall(dx, dz);
          if (w) {
            const n = w.normal, into = -(dx * n.x + dz * n.z), again = this.lastWall.x * n.x + this.lastWall.z * n.z > 0.7, head = wish.x * n.x + wish.z * n.z < -0.82 && into > 0.8;
            if (head && !this.climbed && !again) { this.climbed = true; this.wall = { n: new THREE.Vector3(n.x, 0, n.z), up: true, t: 0, v: 0, vy: 8 }; this.link('climb'); this.events.push('climb'); }
            else if (!head && into > -0.1 && !again) {
              const tx = -n.z, tz = n.x, sg = Math.sign(dx * tx + dz * tz) || 1;
              if ((wish.x * tx + wish.z * tz) * sg > 0.25) { this.wall = { n: new THREE.Vector3(n.x, 0, n.z), up: false, t: 0, side: sg, v: Math.max(hs, RUN + this.flow * FLOW_STEP + 0.8), vy: clamp(this.vy * 0.6, 2.4, 4.6) }; this.link('wall'); this.events.push('wall'); }
            }
          }
        }
        if (this.wall) {
          const w = this.wall, n = w.n, hit = this.physics.castWall(this._lo.set(this.pos.x, this.pos.y + 0.1, this.pos.z), { x: -n.x, y: 0, z: -n.z }, RAD + (w.round > 0 ? 1.7 : 0.75), this.collider, this.wallPred, true); w.t += dt; w.round = Math.max(0, (w.round || 0) - dt);
          if (hit && Math.abs(hit.normal.y) < 0.2) n.set(hit.normal.x, 0, hit.normal.z).normalize();
          const tx = -n.z * (w.side || 0), tz = n.x * (w.side || 0), kick = this.jumpWant > 0 && w.t > 0.05;
          if (kick) {
            const out = w.up ? 7.5 : 6.6, along = w.up ? 0 : w.v * 0.92; this.vel.set(tx * along + n.x * out, 0, tz * along + n.z * out); this.vy = 8.6; this.lastWall.copy(n); this.wall = null; this.wallCool = 0.16; this.jumpWant = 0; this.airJumps = this.maxAir; this.climbed = false; this.flipT = 0.5; this.link('kick'); this.events.push('kick');
          } else if (!hit || w.t > (w.up ? CLIMB_T : WALL_T) || !moving || (!w.up && wish.x * tx + wish.z * tz < -0.15)) { this.lastWall.copy(n); if (!w.up) this.vel.set(tx * w.v, 0, tz * w.v); this.vy = Math.min(w.vy, 3); this.wall = null; this.wallCool = 0.2; }
          else { w.vy -= (w.up ? 9 : 6.2) * dt; this.vy = w.vy; const hug = w.round > 0 ? -7 : hit.toi > RAD + 0.5 ? 5 : hit.toi > RAD + 0.12 ? 1.5 : 0; /* pressing into the stone would stop us rising */ this.vel.set(tx * w.v - n.x * hug, 0, tz * w.v - n.z * hug); this.rising = false; }
        }
      } else if (this.wall) { this.wall = null; this.wallCool = 0.15; }

      if (!this.wall) {
        // a jump pressed a moment before landing still counts; letting go early cuts the hop short; once more in mid-air, on wings
        const jump = this.jumpWant > 0 && !this.mantle && !this.dive && (this.coyote > 0 ? 1 : this.airJumps > 0 && input.hit('Space') && free ? 2 : 0);
        if (jump && sliding) { this.slideT = 0; this.slideCool = 0.25; } // slide-jump keeps the speed
        if (jump) {
          this.vy = light ? 13.5 : jump === 2 ? 8.2 : 8.9; this.coyote = 0; this.jumpWant = 0; this.grounded = false; this.rising = true;
          if (jump === 2) { this.airJumps--; this.flipT = 0.5; this.rising = false; if (moving) { const v = Math.max(hs, RUN * 0.9), t = 0.6; this.vel.x += (wish.x * v - this.vel.x) * t; this.vel.z += (wish.z * v - this.vel.z) * t; } this.link('wings'); this.events.push('wings'); }
        }
        if (this.vy <= 0 || light) this.rising = false;
        if (this.rising && !input.down('Space')) { this.rising = false; this.vy *= 0.62; }
        this.vy = this.grounded ? Math.max(this.vy, 0) : Math.max(this.vy - (light ? 9 : this.dive ? 34 : this.vy < 0 ? 26 : 23) * dt, light ? -9 : -40); // hang a little, then drop with weight
      }
    }
    // glide: hold Space while falling; catch: sprinting while light lifts you off your feet
    if (this.glide > 0) {
      this.glide -= dt;
      if (!this.grounded && input.down('Space') && this.vy < 0) this.vy = Math.max(this.vy, -1.3);
      this.liftT -= dt;
      if (this.grounded && hs > 6 && this.liftT <= 0) { this.vy = 5.5; this.grounded = false; this.liftT = 1.1; }
    }
    // ceiling walk ends: gravity snaps back
    if (this.flip > 0) { this.flip = Math.max(0, this.flip - dt); if (this.flip <= 0) { this.kcc.setUp({ x: 0, y: 1, z: 0 }); this.vy = 0; this.grounded = false; } }
    this.flipW += ((this.flip > 0 ? 1 : 0) - this.flipW) * Math.min(1, dt * 7);
    const gs = this.flip > 0 ? -1 : 1;
    { // deep water: it holds you up, slows you down, and you can still kick off out of it
      const deep = this.water - (this.pos.y - FOOT), was = this.swim;
      this.swim = deep > (was ? 0.95 : 1.05) && !this.swing && !this.mantle && !Z && gs > 0 && this.dashT <= 0 && this.vy < 4;
      if (this.swim) {
        if (!was) { this.swimV = Math.max(this.vy * 0.45, -5); this.events.push('plunge'); }
        this.swimV += ((deep - 1.12) * 5 - this.swimV) * (1 - Math.exp(-dt * 6)); this.vy = this.swimV; this.dive = false; this.slideT = 0; this.wall = null; this.coyote = 0.12; this.airJumps = this.maxAir;
      }
    }

    // ledge mantle: airborne and pushing into an edge whose top is within reach -> vault up onto it
    this.mantleCool = Math.max(0, (this.mantleCool || 0) - dt);
    if (!this.mantle && !this.zeroG && moving && !this.grounded && gs > 0 && this.mantleCool <= 0 && this.power[1] <= 0 && this.dashT <= 0 && !this.swing && !this.dive) {
      const m = this.findLedge(wish);
      if (m) { m.v = Math.max(3, hs * 0.85); this.mantle = m; this.wall = null; this.link('mantle'); this.events.push('mantle'); }
    }
    move: {
    if (this.mantle) {
      const m = this.mantle; m.t += dt / (m.secs || MANTLE);
      const u = Math.min(1, m.t), up = Math.min(1, u / 0.6), fw = Math.max(0, (u - 0.45) / 0.55);
      const ease = (x) => 1 - (1 - x) * (1 - x);
      this.pos.set(m.from.x + (m.to.x - m.from.x) * ease(fw), m.from.y + (m.to.y - m.from.y) * ease(up), m.from.z + (m.to.z - m.from.z) * ease(fw));
      this.body.setNextKinematicTranslation(this.pos);
      this.vy = 0; this.vel.set(m.dir.x * m.v, 0, m.dir.z * m.v); this.grounded = false; this.carry.set(0, 0, 0);
      if (u >= 1) { this.mantle = null; this.mantleCool = 0.25; this.grounded = true; this.coyote = 0.12; }
      break move;
    }
    // back off a wall you are not leaning into: it leaves the camera room behind you
    const off = this._off ??= new THREE.Vector3(); let ox = 0, oz = 0;
    if (free && !this.wall && !this.swing && !this.mantle && this.dashT <= 0 && this.slideT <= 0 && this.power[1] <= 0 && gs > 0) {
      for (const [x, z] of SIDES) {
        if (wish.x * x + wish.z * z > 0.3) continue;
        const w = this.physics.castWall(this._lo.set(this.pos.x, this.pos.y + 0.3, this.pos.z), { x, y: 0, z }, STAND, this.collider, this.wallPred, true);
        if (w && w.toi > 0.05 && (!this.grounded || this.physics.castRay({ x: this.pos.x - x * 0.6, y: this.pos.y, z: this.pos.z - z * 0.6 }, { x: 0, y: -1, z: 0 }, FOOT + 0.5, this.collider) != null)) { const k = Math.min(1, (STAND - w.toi) * 4); ox -= x * k; oz -= z * k; }
      }
    }
    off.lerp(this._mv.set(ox * 1.7, 0, oz * 1.7), Math.min(1, dt * 8));
    const desired = {
      x: (this.vel.x + this.carry.x + this.push.x + off.x) * dt,
      y: this.vy * dt * gs + this.carry.y * dt,
      z: (this.vel.z + this.carry.z + this.push.z + off.z) * dt,
    };
    if (this.swing?.fix) { desired.x += this.swing.fix[0]; desired.y += this.swing.fix[1]; desired.z += this.swing.fix[2]; }
    for (let i = 0; i < 3; i++) if (this.power[i] > 0) this.power[i] -= dt;
    if (this.power[1] <= 0 && this.wasPhasing && this.phaseBoxes.length) { // a phase that runs out mid-wall lasts until we are clear
      for (const b of this.phaseBoxes) {   // only while actually overlapping, so merely touching a wall can never start a phase
        const t = b.collider.translation(), h = b.half;
        if (Math.abs(this.pos.x - t.x) < h.x + RAD - 0.01 && Math.abs(this.pos.y - t.y) < h.y + FOOT - 0.02 && Math.abs(this.pos.z - t.z) < h.z + RAD - 0.01) { this.power[1] = 0.05; break; }
      }
    }
    const phasing = this.power[1] > 0;
    this.wasPhasing = phasing;
    // carved stone is solid; whoever still ends up inside it (a phase, a vault) is slid out the shortest way
    const loose = this.back || this.physics.inStone(this.pos), way = loose && !this.back && !phasing ? this.physics.wayOut(this.pos) : null;
    // boxed into a nook with no way out: back to the last open spot
    const open = this.open ??= { at: new THREE.Vector3(), from: new THREE.Vector3(), t: 0, ok: false, next: 0 };
    if (open.from.distanceToSquared(this.pos) > 0.6) { open.from.copy(this.pos); open.t = 0; } else if (moving) open.t += dt;
    if ((open.next -= dt) <= 0) { open.next = 0.4; if (this.grounded && !loose && this.physics.shut(this.pos, this.collider) < 5) { open.at.copy(this.pos); open.ok = true; } }
    if (open.t > 1.1 && !this.back && open.ok && free) { open.t = 0; if (this.physics.shut(this.pos, this.collider) >= 7) this.back = 1.2; }
    if (this.back) {
      const x = open.at.x - this.pos.x, y = open.at.y - this.pos.y, z = open.at.z - this.pos.z, l = Math.hypot(x, y, z), s = Math.min(l, 11 * dt) / (l || 1);
      this.back = l < 0.25 || this.back <= dt ? 0 : this.back - dt; desired.x = x * s; desired.y = y * s; desired.z = z * s; this.vy = 0;
    }
    if (way) { desired.x = way.x * 9 * dt; desired.z = way.z * 9 * dt; }
    this.gateClearance?.(this.sliding || this.dashT > 0, this.pos.z);
    this.kcc.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS, loose ? NO_STONE : undefined, this.dashT > 0 ? this.swarmPred : phasing ? this.phasePred : undefined);
    const mv = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();

    // what are we standing on? inherit its velocity (floating crates carry the player).
    // what are we shoving? nudge dynamic bodies along our heading, heavier ones slower.
    this.carry.set(0, 0, 0);
    let carrier = null; this.onHand = null;
    if (this.grounded && gs > 0) {
      const hit = this.physics.castRayCollider({ x: this.pos.x, y: this.pos.y - FOOT + 0.15, z: this.pos.z }, { x: 0, y: -1, z: 0 }, 0.6, this.collider);
      const gb = hit && hit.collider.parent();
      if (gb && gb.isDynamic()) { const v = gb.linvel(); this.carry.set(v.x, v.y, v.z); carrier = gb; }
      else if (gb?.userData?.vel) this.carry.copy(gb.userData.vel); // a hand that lifts you
      this.onHand = gb?.userData?.vel ? gb : null;
    }
    if (this.wall && !this.wall.up && !loose && mv.x * desired.x + mv.z * desired.z < 0.5 * (desired.x * desired.x + desired.z * desired.z)) this.wall.round = 0.14; // a column in the way of a wall run: step out round it
    const n = this.kcc.numComputedCollisions();
    for (let i = 0; i < n; i++) {
      const c = this.kcc.computedCollision(i);
      if (!c || !c.collider || !moving) continue;
      const b = c.collider.parent();
      if (!b || !b.isDynamic() || b === carrier || Math.abs(c.normal1.y) > 0.5) continue;
      const f = Math.min(1, 28 / b.mass());
      const v = b.linvel();
      b.setLinvel({ x: v.x + (wish.x * top * 0.85 * f - v.x) * 0.5, y: v.y, z: v.z + (wish.z * top * 0.85 * f - v.z) * 0.5 }, true);
    }
    const headRoom = this.top - (this.pos.y + FOOT);
    if (carrier && headRoom < 0.5 && this.carry.y > 0) { // rider pinned against the ceiling: hold the carrier still
      const v = carrier.linvel(); carrier.setLinvel({ x: v.x, y: 0, z: v.z }, true); this.carry.y = 0;
    }
    if (this.swing || this.dashT > 0) { // a wall in the way takes the speed that ran into it
      const bx = desired.x * mv.x > 0 ? Math.min(1, Math.abs(mv.x / desired.x) + 0.02) : Math.abs(desired.x) < 1e-4 ? 1 : 0, bz = desired.z * mv.z > 0 ? Math.min(1, Math.abs(mv.z / desired.z) + 0.02) : Math.abs(desired.z) < 1e-4 ? 1 : 0;
      if (this.swing) { if (bx < 0.6) this.vel.x *= -0.2; if (bz < 0.6) this.vel.z *= -0.2; }
    }
    if (this.grounded && this.dive) { // out of the dive straight into a slide
      this.dive = false; this.slideT = SLIDE * 0.85; this.slideV = Math.max(11, Math.hypot(this.vel.x, this.vel.z)); this.slideDir.set(this.vel.x, 0, this.vel.z).normalize(); this.roll = 0.34; this.events.push('roll');
    }
    if (this.grounded && this.vy < 0) this.vy = 0;
    if (this.vy > 0 && (gs > 0 ? mv.y < desired.y - 1e-4 : mv.y > desired.y + 1e-4) && !this.grounded) this.vy = Math.min(this.vy, 0); // bonk head

    this.pos.set(this.pos.x + mv.x, this.pos.y + mv.y, this.pos.z + mv.z);
    this.body.setNextKinematicTranslation(this.pos);
    } // move
    const mv = this._mv.set(this.pos.x - this._pp.x, this.pos.y - this._pp.y, this.pos.z - this._pp.z); this._pp.copy(this.pos);

    // gait speed is what we actually covered, so walking into a wall doesn't run on the spot
    const realSpeed = dt > 0 ? Math.hypot(mv.x, mv.z) / dt : 0;
    this.speed = Math.min(Math.hypot(this.vel.x, this.vel.z), realSpeed + 0.3);
    let turn = 0;
    if (this.speed > 0.4 || this.wall) {
      const target = this.wall?.up ? Math.atan2(this.wall.n.x, this.wall.n.z) : Math.atan2(-this.vel.x, -this.vel.z);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      turn = d * (1 - Math.exp(-dt * (this.grounded ? 15 : 8)));
      this.facing += turn;
    }
    const leanT = dt > 0 ? THREE.MathUtils.clamp(turn / dt * 0.07 * Math.min(1, this.speed / 5), -0.3, 0.3) : 0;
    this.lean = (this.lean || 0) + (leanT - (this.lean || 0)) * Math.min(1, dt * 8);
    // how hard we are pushing off or braking, along the way we face: the body leans into it
    const along = -(this.vel.x * Math.sin(this.facing) + this.vel.z * Math.cos(this.facing)), push = dt > 0 ? THREE.MathUtils.clamp((along - (this._along ?? 0)) / dt * 0.006, -0.22, 0.2) : 0;
    this._along = along; this.drive = (this.drive || 0) + (push - (this.drive || 0)) * (1 - Math.exp(-dt * 11));
    if (!this._wasGrounded && this.grounded) this.land = Math.max(this.land || 0, Math.min(1, Math.max(0, -(this._preVy ?? 0) - 3) / 12));
    this._wasGrounded = this.grounded; this._preVy = this.vy + 0;
    this.land = Math.max(0, (this.land || 0) - dt * 3.2);
    // fell out of the world -> respawn
    if (this.zeroG ? Math.abs(this.pos.y) > 60 : this.pos.y < -24 || this.pos.y > this.top + 2) this.teleport(this.spawn || new THREE.Vector3(-9, 1.2, 11));

    this.sync();
    const ghost = this.power[1] > 0 || this.power[2] > 0;
    this._ghost = ghost;
    const mt = this.mantle ? this.mantle.t : -1, w = this.wall, ez = (k, to, r) => (this[k] = (this[k] || 0) + (to - (this[k] || 0)) * (1 - Math.exp(-dt * r)));
    const sweep = ez('_sweep', !sliding && !this.sneaking ? clamp((this.speed - 5.5) / 3.5, 0, 1) : 0, 7), div = ez('_dv', this.dive ? 1 : 0, 16), hang = ez('_hang', this.swing ? 1 : 0, 14);
    const inAir = !this.grounded && !this.mantle && !w;
    this.rig.animate(dt, sliding ? 0 : w ? Math.max(this.speed, w.up ? 7 : 0) : this.speed, inAir, { crouch: mt >= 0 ? 0.9 - mt * 0.6 : this.crouch, land: mt >= 0 ? 0.4 : this.land, lean: this.lean * 0.6, vy: this.vy, alert: 0, drive: this.drive, slide: sliding, sweep, dive: div, hang, tuck: this.flipT > 0 || this.roll > 0 ? 1 : 0 });
    // the whole figure: banks into turns from the feet up, leans off a wall, hangs from the scarf, turns over in the air
    const M = this.model, side = w && !w.up ? Math.sign(-Math.cos(this.facing) * w.n.x + Math.sin(this.facing) * w.n.z) || 1 : 0; // which hand the wall is on
    ez('_bank', side * 0.5, 13); const low = -0.13 * clamp((this.speed - 3.4) / 3.6, 0, 1) - sweep * 0.1 - this.flow * 0.02;
    let tilt = sliding ? 0.12 : w?.up ? 0.5 : this.grounded || w ? low : -0.03; if (this.dive) tilt = -1.25; else if (this.swim) tilt = -0.95 * Math.min(1, this.speed / 3); else if (this.swing) { const a = this.swing.h.pos, dx = a.x - this.pos.x, dz = a.z - this.pos.z, dy = Math.max(0.5, a.y - this.pos.y); tilt = clamp(Math.atan2(dx * Math.sin(this.facing) + dz * Math.cos(this.facing), dy), -1, 1); }
    this.tilt = (this.tilt || 0) + (tilt - (this.tilt || 0)) * (1 - Math.exp(-dt * (this.dive ? 15 : 9)));
    this.roll = Math.max(0, this.roll - dt);
    const turnover = this.roll > 0 ? -(1 - this.roll / 0.34) * Math.PI * 2 : this.flipT > 0 && !this.swing ? -(1 - (this.flipT / 0.5) ** 1.6) * Math.PI * 2 : 0;
    M.rotation.set(this.tilt + turnover, 0, this.lean * 0.7 + this._bank);
    const mid = this.roll > 0 ? 0.5 : 0.95, piv = turnover || this.dive || this.swing ? 1 : 0; ez('_piv', piv, 20); // turn about the waist, not the soles
    const th = this.tilt + turnover; M.position.set(0, (mid - mid * Math.cos(th)) * this._piv, -mid * Math.sin(th) * this._piv);
    // nothing but moths while it dashes
    // the scarf hangs from the back of the neck
    this.visual.updateMatrixWorld(true);
    this.rig.bones.chest.localToWorld(this._anchor.set(0, 0.2, 0.09));
    this._right.set(Math.cos(this.facing), 0, -Math.sin(this.facing));
    if (this.swing) this.rig.bones.foreR.localToWorld((this._hand ??= new THREE.Vector3()).set(0, -0.3, -0.04));
    this.scarf.update(dt, this._anchor, this._right, this.scarfLift || 0, this.flip > 0 ? -1 : 1, this.swing && { to: this.swing.h.pos, from: this._hand, u: Math.min(1, this.swing.t / 0.11) });
  }
  /** near: 1 = drawn in full, 0 = the camera is too close to draw the thief at all */
  fade(near) {
    const o = (this._ghost ? 0.38 : 1) * near, gone = this.dashT > 0 || near < 0.06; if (gone !== this._gone) { this._gone = gone; this.rig.root.visible = !gone; }
    if (o !== this._op) { this._op = o; this.rig.meshes.forEach((m) => { if (m.material.userData.fades) m.material.opacity = o; }); this.scarf.mat.opacity = o; }
  }
}
