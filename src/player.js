import * as THREE from 'three';
import { buildMoth, Scarf } from './characters.js';

const HALF = 0.45, RAD = 0.35, FOOT = HALF + RAD; // capsule: centre -> sole = 0.8
const SLIDE = 0.75, MANTLE = 0.3, LEDGE_MIN = 0.4, LEDGE_MAX = 1.25; // ledges up to 1.25 m above the feet: crates yes, the 3 m ledges no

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
    this.carry = new THREE.Vector3();
    this.facing = 0;
    this.speed = 0;
    this.noclipUntil = 0;
    this.power = [0, 0, 0];            // seconds left of spent laws: [gravity, solidity, sight]
    this.slideT = 0; this.slideDir = new THREE.Vector3(); this.sliding = false; this.mantle = null; this.events = [];
    this._mv = new THREE.Vector3(); this._pp = new THREE.Vector3(); this._lo = new THREE.Vector3();
    this.flip = 0; this.flipW = 0; this.glide = 0; this.xray = 0; this.liftT = 0; // mutation states (powers.js)
    this.phaseHandles = new Set();     // collider handles of lawful walls/doors/pillars we may slip through
    this.phaseBoxes = [];
    this.phasePred = (c) => !this.phaseHandles.has(c.handle);

    // --- thief (merged, vertex-coloured limbs; animated) ---
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0x9b5cff });
    this.rig = buildMoth({ glowMat: this.glowMat }); // body materials are transparent up-front so going ghostly only changes opacity
    this.rig.skinned.forEach((m) => { m.castShadow = true; });
    this.scarf = new Scarf(scene, 13, 0.11);
    this._anchor = new THREE.Vector3(); this._right = new THREE.Vector3();
    const g = this.rig.root;
    this.model = g;
    this.visual = new THREE.Group();
    this.visual.add(g);
    scene.add(this.visual);
    this.sync();
  }

  sync() {
    this.visual.position.set(this.pos.x, this.pos.y - FOOT + this.flipW * FOOT * 2, this.pos.z);
    this.visual.rotation.y = this.facing;
    this.visual.rotation.z = this.flipW * Math.PI;
  }

  resetPowers() { this.glide = 0; this.xray = 0; if (this.flip > 0) { this.flip = 0; this.kcc.setUp({ x: 0, y: 1, z: 0 }); } this.flipW = 0; }

  /** ceiling walk: gravity points up for `secs` */
  setFlip(secs) { this.flip = secs; this.kcc.setUp({ x: 0, y: -1, z: 0 }); this.vy = 0; this.grounded = false; }

  teleport(v) {
    this.pos.copy(v); this.vy = 0; this.vel.set(0, 0, 0); this.mantle = null; this.slideT = 0; this._pp?.copy(v);
    this.body.setTranslation(v, true); this.body.setNextKinematicTranslation(v);
    this.scarf?.reset();
    this.sync();
  }

  /** is there a ledge just ahead, low enough to vault onto, with room to stand on top? returns a mantle plan */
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
      if (!o.collider || !o.base.includes(1) || o.name === 'Floor panel') continue;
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

  update(dt, input, cam) {
    const R = this.physics.R;
    const f = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const r = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const wish = new THREE.Vector3().addScaledVector(cam.forward(), f).addScaledVector(cam.right(), r);
    const moving = wish.lengthSq() > 0;
    if (moving) wish.normalize();
    // hold C to sneak: slow, low, quiet, and much harder to spot
    const sprintHeld = input.down('ShiftLeft') || input.down('ShiftRight');
    // C while sprinting: a long, low slide (jump out of it to keep the speed)
    this.slideCool = Math.max(0, (this.slideCool || 0) - dt);
    if (input.hit('KeyC') && !this.zeroG && this.grounded && sprintHeld && this.speed > 6 && this.slideT <= 0 && this.slideCool <= 0 && this.flip <= 0) {
      this.slideT = SLIDE; this.slideDir.set(this.vel.x, 0, this.vel.z).normalize(); this.events.push('slide');
    }
    if (this.slideT > 0) { this.slideT -= dt; if (this.slideT <= 0 || !this.grounded) { this.slideT = 0; this.slideCool = 0.35; } }
    const sliding = this.slideT > 0;
    this.sliding = sliding;
    const sneak = input.down('KeyC') && this.grounded && !sliding && !this.zeroG;
    this.crouch = (this.crouch || 0) + ((sneak || sliding ? 1 : 0) - (this.crouch || 0)) * Math.min(1, dt * 10);
    this.sneaking = this.crouch > 0.5;
    const sprint = (input.down('ShiftLeft') || input.down('ShiftRight')) && !sneak;
    const top = this.zeroG ? (sprint ? 9 : 6.5) : sneak ? 2.5 : sprint ? 8.2 : 5.2;
    const air = this.grounded ? 1 : this.zeroG ? 0.5 : this.glide > 0 ? 0.8 : 0.3;
    const k = 1 - Math.exp(-dt * (moving ? 14 : 18) * air);
    if (sliding) { // momentum along the slide, a little steering
      const sp = 5 + 7.5 * (this.slideT / SLIDE);
      if (moving) { this.slideDir.lerp(wish, Math.min(1, dt * 2.2)); this.slideDir.y = 0; this.slideDir.normalize(); }
      this.vel.x = this.slideDir.x * sp; this.vel.z = this.slideDir.z * sp;
    } else {
      this.vel.x += (wish.x * top - this.vel.x) * k;
      this.vel.z += (wish.z * top - this.vel.z) * k;
    }

    this.coyote = this.grounded ? 0.12 : this.coyote - dt;
    if (this.zeroG) { // no gravity at all: Space rises, C sinks, everything drifts
      const look = f > 0 ? THREE.MathUtils.clamp(-(cam.pitch - 0.25) * 1.8, -1, 1) : 0; // W flies where you look
      const th = THREE.MathUtils.clamp((input.down('Space') ? 1 : 0) - (input.down('KeyC') ? 1 : 0) + look, -1, 1);
      this.vy = THREE.MathUtils.clamp((this.vy + th * 15 * dt) * Math.exp(-dt * 1.6), -7, 7);
    } else {
    if (input.hit('Space') && this.coyote > 0 && sliding) { this.slideT = 0; this.slideCool = 0.35; } // slide-jump keeps the speed
    if (input.hit('Space') && this.coyote > 0) { this.vy = this.power[0] > 0 ? 13.5 : 8.6; this.coyote = 0; this.grounded = false; }
    this.vy = this.grounded ? Math.max(this.vy, 0) : Math.max(this.vy - (this.power[0] > 0 ? 9 : 24) * dt, this.power[0] > 0 ? -9 : -40);
    }
    // glide: hold Space while falling; catch: sprinting while light lifts you off your feet
    if (this.glide > 0) {
      this.glide -= dt;
      if (!this.grounded && input.down('Space') && this.vy < 0) this.vy = Math.max(this.vy, -1.3);
      this.liftT -= dt;
      if (this.grounded && sprint && this.liftT <= 0) { this.vy = 5.5; this.grounded = false; this.liftT = 1.1; }
    }
    // ceiling walk ends: gravity snaps back
    if (this.flip > 0) { this.flip -= dt; if (this.flip <= 0) { this.kcc.setUp({ x: 0, y: 1, z: 0 }); this.vy = 0; this.grounded = false; } }
    this.flipW += ((this.flip > 0 ? 1 : 0) - this.flipW) * Math.min(1, dt * 7);
    const gs = this.flip > 0 ? -1 : 1;

    // ledge mantle: airborne and pushing into an edge whose top is within reach -> vault up onto it
    this.mantleCool = Math.max(0, (this.mantleCool || 0) - dt);
    if (!this.mantle && !this.zeroG && moving && !this.grounded && gs > 0 && this.mantleCool <= 0 && this.power[1] <= 0) {
      const m = this.findLedge(wish);
      if (m) { this.mantle = m; this.events.push('mantle'); }
    }
    move: {
    if (this.mantle) {
      const m = this.mantle; m.t += dt / MANTLE;
      const u = Math.min(1, m.t), up = Math.min(1, u / 0.6), fw = Math.max(0, (u - 0.45) / 0.55);
      const ease = (x) => 1 - (1 - x) * (1 - x);
      this.pos.set(m.from.x + (m.to.x - m.from.x) * ease(fw), m.from.y + (m.to.y - m.from.y) * ease(up), m.from.z + (m.to.z - m.from.z) * ease(fw));
      this.body.setNextKinematicTranslation(this.pos);
      this.vy = 0; this.vel.set(m.dir.x * 2.5, 0, m.dir.z * 2.5); this.grounded = false; this.carry.set(0, 0, 0);
      if (u >= 1) { this.mantle = null; this.mantleCool = 0.25; this.grounded = true; this.coyote = 0.12; }
      break move;
    }
    const desired = {
      x: this.vel.x * dt + this.carry.x * dt,
      y: this.vy * dt * gs + this.carry.y * dt,
      z: this.vel.z * dt + this.carry.z * dt,
    };
    for (let i = 0; i < 3; i++) if (this.power[i] > 0) this.power[i] -= dt;
    if (this.power[1] <= 0 && this.wasPhasing && this.phaseBoxes.length) { // a phase that runs out mid-wall lasts until we are clear
      for (const b of this.phaseBoxes) {   // only while actually overlapping, so merely touching a wall can never start a phase
        const t = b.collider.translation(), h = b.half;
        if (Math.abs(this.pos.x - t.x) < h.x + RAD - 0.01 && Math.abs(this.pos.y - t.y) < h.y + FOOT - 0.02 && Math.abs(this.pos.z - t.z) < h.z + RAD - 0.01) { this.power[1] = 0.05; break; }
      }
    }
    const phasing = this.power[1] > 0;
    this.wasPhasing = phasing;
    this.kcc.computeColliderMovement(this.collider, desired, R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, phasing ? this.phasePred : undefined);
    const mv = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();

    // what are we standing on? inherit its velocity (floating crates carry the player).
    // what are we shoving? nudge dynamic bodies along our heading, heavier ones slower.
    this.carry.set(0, 0, 0);
    let carrier = null;
    if (this.grounded && gs > 0) {
      const hit = this.physics.castRayCollider({ x: this.pos.x, y: this.pos.y - FOOT + 0.15, z: this.pos.z }, { x: 0, y: -1, z: 0 }, 0.6, this.collider);
      const gb = hit && hit.collider.parent();
      if (gb && gb.isDynamic()) { const v = gb.linvel(); this.carry.set(v.x, v.y, v.z); carrier = gb; }
    }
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
    const headRoom = (this.ceilingY ?? 10) - (this.pos.y + FOOT);
    if (carrier && headRoom < 0.5 && this.carry.y > 0) { // rider pinned against the ceiling: hold the carrier still
      const v = carrier.linvel(); carrier.setLinvel({ x: v.x, y: 0, z: v.z }, true); this.carry.y = 0;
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
    if (this.speed > 0.4) {
      const target = Math.atan2(-this.vel.x, -this.vel.z);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      turn = d * (1 - Math.exp(-dt * 12));
      this.facing += turn;
    }
    const leanT = dt > 0 ? THREE.MathUtils.clamp(turn / dt * 0.07 * Math.min(1, this.speed / 5), -0.3, 0.3) : 0;
    this.lean = (this.lean || 0) + (leanT - (this.lean || 0)) * Math.min(1, dt * 8);
    if (!this._wasGrounded && this.grounded) this.land = Math.max(this.land || 0, Math.min(1, Math.max(0, -(this._preVy ?? 0) - 3) / 12));
    this._wasGrounded = this.grounded; this._preVy = this.vy + 0;
    this.land = Math.max(0, (this.land || 0) - dt * 3.2);
    // fell out of the world -> respawn
    if (this.zeroG ? Math.abs(this.pos.y) > 60 : this.pos.y < -15 || this.pos.y > 11) this.teleport(this.spawn || new THREE.Vector3(-9, 1.2, 11));

    this.sync();
    const ghost = this.power[1] > 0 || this.power[2] > 0;
    if (ghost !== this._ghost) { this._ghost = ghost; this.rig.meshes.forEach((m) => { if (m.material.vertexColors) m.material.opacity = ghost ? 0.38 : 1; }); }
    const mt = this.mantle ? this.mantle.t : -1;
    this.rig.animate(dt, sliding ? 0 : this.speed, !this.grounded && !this.mantle, { crouch: mt >= 0 ? 0.9 - mt * 0.6 : this.crouch, land: mt >= 0 ? 0.5 : this.land, lean: sliding ? this.lean * 2 : this.lean, vy: this.vy, alert: this.speed > 6 ? 0.5 : 0 });
    if (sliding) this.model.rotation.x = 0.32; // lean back into the slide
    else this.model.rotation.x = -Math.min(0.06, this.speed * 0.007);
    // the scarf hangs from the back of the neck
    this.visual.updateMatrixWorld(true);
    this.rig.bones.chest.localToWorld(this._anchor.set(0, 0.2, 0.09));
    this._right.set(Math.cos(this.facing), 0, -Math.sin(this.facing));
    this.scarf.update(dt, this._anchor, this._right, this.scarfLift || 0, this.flip > 0 ? -1 : 1);
    this.scarf.mat.opacity = this._ghost ? 0.38 : 1;
  }
}
