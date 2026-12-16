import { HARD } from './layout.js';
import * as THREE from 'three';
import { NO_STONE, RAPIER_FLAGS } from './physics.js';
import { LAW, createLawUniforms, makeLawMaterial, LawObject } from './laws.js';
import { buildLamplighter, buildWarden, buildSentinel } from './characters.js';
import { CAST, castUniforms } from './cast.js';

const CYAN = new THREE.Color(0x2ee6ff), RED = new THREE.Color(0xff3b3b), DARK = new THREE.Color(0x15181d);
const FOOT = 0.8; // capsule centre -> sole
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;
const LUNGE = { wind: 0.3, go: 0.3, rest: 0.8, v: 9.5, reach: 2.4 }, CHARGE = { wind: 0.6, go: 1.3, v: 12, stun: 2.4 }, BEAM = 1.5;
const _H = new THREE.Vector3(), _v = new THREE.Vector3(), _f = new THREE.Vector3(), _c = new THREE.Vector3();

/**
 * A keeper. With waypoints it patrols, spots you (cone + line of sight), hunts and catches. Without, it is a sentinel.
 * What becomes of one depends on the law it loses:
 *   gravity   floats away screaming, and crashes when the law comes home
 *   solidity  turns to glass where it stands: the next hard knock breaks it
 *   sight     its lantern dies. Torn out by a blow, it swings blindly at whatever is near, other keepers included
 * `mode` is what it wants (patrol, investigate, follow, chase, block, revive); `act` is a move it is committed to
 * (lunge, charge, stun, blink, swing) and always shows before it lands.
 */
export class Guard {
  constructor({ scene, physics, pickables, lawObjects, name, pos, waypoints = [], baseYaw = 0, sweep = 0.6, color, ceilingY = 10 }) {
    const R = physics.R;
    this.physics = physics;
    this.name = name;
    this.start = new THREE.Vector3(pos.x, 0, pos.z);
    this.waypoints = waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.mobile = this.waypoints.length > 0;
    this.baseYaw = baseYaw; this.sweep = sweep;
    this.ceilingY = ceilingY;
    this.range = 11; this.half = 0.5;

    const uniforms = createLawUniforms();
    const kind = !this.mobile ? 'sentinel' : /warden/i.test(name) ? 'warden' : 'lamplighter', paint = castUniforms(kind === 'lamplighter' ? color : null);
    const body = makeLawMaterial({ map: CAST[kind].map }, uniforms, paint);
    this.model = { sentinel: buildSentinel, warden: buildWarden, lamplighter: buildLamplighter }[kind]({ body, paint });
    this.pivot = this.model.head;           // head group: world look direction = root yaw + head yaw
    this.eye = this.model.eye;
    this.eyeLocal = this.model.eyeLocal ?? 0;
    const coneLen = this.range;
    const g = new THREE.ConeGeometry(Math.tan(this.half) * coneLen, coneLen, 28, 1, true);
    g.translate(0, -coneLen / 2, 0); g.rotateX(Math.PI / 2);
    this.coneMat = new THREE.MeshBasicMaterial({ color: 0x2ee6ff, transparent: true, opacity: 0.16, fog: false, side: THREE.FrontSide, depthWrite: false, blending: THREE.AdditiveBlending });
    // fade the cone out as the camera gets close so it never smothers the screen
    this.coneMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCamDist, vAx; varying vec3 vNc, vPc;').replace('#include <project_vertex>', `#include <project_vertex>\nvCamDist = length(mvPosition.xyz); vPc = mvPosition.xyz; vNc = normalMatrix * normal; vAx = -position.z / ${coneLen.toFixed(1)};`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCamDist, vAx; varying vec3 vNc, vPc;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n// thick in the middle, feathered at its edges, hot at the eye: a beam in dusty air\ngl_FragColor.a *= smoothstep(2.0, 9.0, vCamDist) * pow(abs(dot(normalize(vPc), normalize(vNc))), 1.5) * (0.12 + 3.0 * pow(1.0 - vAx, 3.0)) * (1.0 - smoothstep(0.8, 1.0, vAx));');
    };
    this.cone = new THREE.Mesh(g, this.coneMat);
    this.cone.position.y = this.model.coneLocal ?? this.eyeLocal;
    this.pivot.add(this.cone);
    this.group = new THREE.Group();
    this.group.add(this.model.root);
    this.group.position.set(pos.x, 0, pos.z);
    scene.add(this.group);
    pickables.push(...this.model.bodyMeshes);
    this.lookYaw = baseYaw; this.stride = 0;

    this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, FOOT, pos.z));
    this.collider = physics.world.createCollider(R.ColliderDesc.capsule(0.45, 0.35).setCollisionGroups(0x0001fffd), this.body);
    this.kcc = physics.world.createCharacterController(0.02);
    this.kcc.setUp({ x: 0, y: 1, z: 0 });

    this.obj = new LawObject({ name, meshes: this.model.bodyMeshes, laws: [LAW.GRAVITY, LAW.SOLIDITY, LAW.SIGHT], uniforms });
    this.obj.worldCenter = (out = new THREE.Vector3()) => out.set(this.group.position.x, this.group.position.y + 1.2, this.group.position.z);
    this.obj.isGuard = true; this.obj.guard = this;
    lawObjects.push(this.obj);
    this.target = new THREE.Vector3(); this.lastKnown = new THREE.Vector3(); this.followPos = new THREE.Vector3(); this.push = new THREE.Vector3(); this.way = { x: 0, z: 0 }; this.dir = new THREE.Vector3(); this.heard = new THREE.Vector3(); this.kind = kind;
    this.reset();
  }

  reset() {
    this.group.position.set(this.start.x, 0, this.start.z); this.room = this.home ?? this.room;
    this.offset = 0; this.fall = 0; this.ko = 0;
    this.wp = 0; this.mode = 'patrol'; this.modeT = 0; this.act = null; this.actT = 0; this.puppet = false; this.rage = 0; this.swingT = 0;
    this.seen = 0; this.lost = 0; this.t = 0; this.vis = 1; this.beam = 0;
    this.facing = this.baseYaw; this.lookYaw = this.baseYaw;
    this.waitT = 0; this.arrived = false; this.hurry = false; this.followId = 0; this.mate = null; this.workT = 0;
    this.spd = 0; this.startle = 0; this.pauseT = 0; this.seeing = false; this.dist = 99; this.mark = 0; this.stepPh = 0; this.suspicious = false; this.spotted = false; this.barkT = 0; this.barkText = ''; this.wasBlind = false; this.wasFloat = false; this.wasGlass = false; this.dazzle = 0;
    this.lungeCool = 0; this.specialCool = 1.5; this.navT = 0; this.noWay = false; this.stuckT = 0; this.stuckX = this.start.x; this.stuckZ = this.start.z;
    this.down = 0; this.downW = 0; this.peak = 0; this.tumble = 0; this.pop = 0; this.push.set(0, 0, 0); this.model.root.rotation.x = 0; this.model.root.position.y = 0; this.model.root.scale.setScalar(1);
    this.setVisible(true);
    this.syncBody();
  }

  setVisible(v) {
    this.group.visible = v;
    this.model.meshes.forEach((m) => (m.visible = v));
    this.collider.setEnabled(v);
  }
  syncBody() {
    this.group.position.y = this.offset;
    this.body.setNextKinematicTranslation({ x: this.group.position.x, y: this.offset + FOOT, z: this.group.position.z });
  }

  get glass() { return !this.obj.has[LAW.SOLIDITY]; }
  /** on its feet and its own master */
  get able() { return this.ko <= 0 && !(this.down > 0) && !this.glass && !this.puppet && Math.abs(this.offset) <= 0.05; }
  get alarmed() { return this.mode === 'chase' && this.able && !this.obj.blind; }

  go(mode) { if (mode !== this.mode) { this.mode = mode; this.modeT = 0; this.navT = 0; this.stuckT = 0; } }
  /** drop everything and stand in the way out */
  shut(secs) { if (!this.mobile || this.ko > 0) return; this.hold = secs; this.go('block'); this.bark(['Nobody leaves!', 'Seal it!', 'Shut the way out!']); }
  commit(act) { this.act = act; this.actT = 0; this.hitNear = 9; this.done = false; }
  setInvestigate(pos, hurry) {
    this.go('investigate');
    this.target.set(pos.x, 0, pos.z);
    this.hurry = hurry; this.arrived = false; this.waitT = 0; this.goT = 0; this.navT = 0;
  }

  /** the first thing between the eye and a point `dist` along _v. Drawn columns hide you; the one it is mounted on doesn't blind it */
  ray(dist) {
    const hit = this.physics.castRayCollider(_H, _v, dist, this.collider, true);
    return hit && hit.toi < 0.6 ? this.physics.castRayCollider(_H, _v, dist, this.collider) : hit;
  }
  /** is there a point (world) inside the cone with a clear line of sight? */
  sees(point, extra = 0, slack = 1, range = this.range * 0.9) {
    _H.set(this.group.position.x, this.offset + 1.72 + this.eyeLocal, this.group.position.z);
    _v.set(point.x - _H.x, point.y - _H.y, point.z - _H.z);
    const dist = this.lastDist = _v.length();
    if (dist > range || dist < 0.01) return false;
    _v.divideScalar(dist);
    _f.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
    if (_f.dot(_v) < Math.cos(this.half + extra)) return false;
    const hit = this.ray(dist);
    return !hit || hit.toi >= dist - slack;
  }

  /** notice grey footprints and objects that are visibly wrong */
  scanClues(ctx) {
    if ((this.clueT = (this.clueT ?? Math.random() * 0.2) - ctx.dt) > 0) return; this.clueT = 0.2;
    let best = null;
    for (const d of ctx.trail.dots) {
      if (!d.alive || (best && d.id > best.id)) continue;
      if (this.sees(d.pos, 0.1)) best = d;
    }
    if (best) { this.go('follow'); this.followId = best.id - 0.5; this.followPos.copy(best.pos); return; }
    for (const o of ctx.lawObjects) {
      if (o === this.obj || o.isGuard || !o.isAnomalous() || ctx.time - o.lastInvestigated < 10) continue;
      const c = o.worldCenter(_c);
      if (this.sees(c)) { o.lastInvestigated = ctx.time; this.setInvestigate(c, false); return; }
    }
  }

  /** knocked flat: lies there, then gets up angry, unless another keeper has it up first */
  knockDown(secs, ctx, why) {
    if (this.down > 0 || this.ko > 0) return;
    if (this.glass) return this.shatter(ctx);
    this.down = secs; this.go('patrol'); this.act = null; this.rage = 0; this.seen = 0; this.collider.setEnabled(false);
    this.bark(['Oof!', 'Ugh…', 'Owww…']); ctx.onKnock?.(this, why);
  }

  /** struck at speed: what happens next depends on the law the blow tore out (-1: none) */
  strike(dx, dz, law, ctx, why) {
    this.push.set(dx * 7, 0, dz * 7); this.hitT = ctx.time; this.go('patrol'); this.act = null; this.seen = 0; this.startle = 0;
    if (law === LAW.GRAVITY) { this.pop = 8; this.tumble = 0.01; ctx.onKnock?.(this, why); this.bark(['WAAAH!', 'Put me dowwwn!', 'Not agaaain!']); }
    else if (law === LAW.SOLIDITY) { this.push.multiplyScalar(0.35); ctx.onKnock?.(this, why); }
    else if (law === LAW.SIGHT) { this.rage = 8; this.swingT = 0.7; ctx.onKnock?.(this, why); this.bark(['WHERE ARE YOU?!', 'I’ll get you!', 'Come here!!']); }
    else this.knockDown(6.5, ctx, why);
  }

  /** glass meets something harder */
  shatter(ctx) {
    if (this.ko > 0) return;
    this.down = this.downW = 0; this.act = null; this.ko = 18; this.go('patrol'); this.seen = 0; this.mark = 0; this.barkT = 0; this.setVisible(false); ctx.onShatter?.(this);
  }
  dropKO(secs = 14) {
    this.ko = secs; this.go('patrol'); this.act = null; this.seen = 0; this.mark = 0; this.setVisible(false);
  }

  /* ---------------------------------------------------------------- moving ---------------------------------------------------------------- */
  /** slide the body by (x, z) metres. Returns how far it got */
  shove(x, z, ctx, stone = false) {
    const p = this.group.position, pc = ctx.player.collider;
    this.kcc.computeColliderMovement(this.collider, { x, y: 0, z }, RAPIER_FLAGS.EXCLUDE_SENSORS, stone ? undefined : NO_STONE, (c) => c !== pc);
    const mv = this.kcc.computedMovement();
    if (this.offset <= 0.05 && Math.hypot(mv.x, mv.z) > 1e-5 && this.room === 2) { // nobody follows you over the edge
      const ground = (gx, gz) => this.physics.castRayCollider({ x: gx, y: 0.5, z: gz }, { x: 0, y: -1, z: 0 }, 1, this.collider);
      const ahead = (vx, vz) => { const q = Math.hypot(vx, vz); return q < 1e-5 || ground(p.x + vx / q * 0.55, p.z + vz / q * 0.55); };
      if (!ahead(mv.x, mv.z)) { if (Math.abs(mv.x) > 1e-4 && ahead(mv.x, 0)) mv.z = 0; else if (Math.abs(mv.z) > 1e-4 && ahead(0, mv.z)) mv.x = 0; else mv.x = mv.z = 0; }
    }
    p.x = clamp(p.x + mv.x, -11.6, 11.6); p.z += mv.z; return Math.hypot(mv.x, mv.z);
  }
  face(x, z, dt, rate) { const p = this.group.position; this.facing += turn(Math.atan2(-(x - p.x), -(z - p.z)) - this.facing) * (1 - Math.exp(-dt * rate)); }
  /** walk toward (x, z), round whatever is in the way. Returns metres covered */
  walk(x, z, speed, dt, ctx) {
    const p = this.group.position, w = this.way, nav = ctx.nav;
    if ((this.navT -= dt) <= 0 || Math.hypot(w.x - p.x, w.z - p.z) < 0.35) { this.navT = 0.22 + Math.random() * 0.1; this.noWay = nav ? !nav.next(p.x, p.z, x, z, w) : (w.x = x, w.z = z, false); }
    if (this.noWay) speed = 0;
    this.spd += (speed - this.spd) * (1 - Math.exp(-dt * (speed > this.spd ? 5 : 8))); // speeds up and brakes instead of snapping
    const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz); let got = 0;
    if (this.spd > 0.02 && d > 0.05) { const s = Math.min(this.spd * dt, d); got = this.shove(dx / d * s, dz / d * s, ctx); this.face(w.x, w.z, dt, this.mode === 'chase' ? 10 : 6); }
    // pushing against something and getting nowhere?
    if (speed > 0.5) { this.stuckT += dt; if (this.stuckT > 1.4) { if (Math.hypot(p.x - this.stuckX, p.z - this.stuckZ) < 0.5) this.noWay = true; this.stuckT = 0; this.stuckX = p.x; this.stuckZ = p.z; } }
    else if (!this.noWay) { this.stuckT = 0; this.stuckX = p.x; this.stuckZ = p.z; }
    return got;
  }
  /** up without weight, down with it. Returns true if that was the end of it */
  hang(dt, ctx, floating, flipped) {
    const p = this.group.position; let hole = false;
    if (this.mobile && !floating && this.offset <= 0.05) hole = this.physics.castRayCollider({ x: p.x, y: this.offset + 0.6, z: p.z }, { x: 0, y: -1, z: 0 }, 0.9, this.collider) === null;
    if (floating && this.mobile) { this.fall = flipped ? Math.min(12, this.fall + 20 * dt) : 0; this.offset = Math.min(this.ceilingY - 2.3, this.offset + (1.6 + (this.pop || 0) + this.fall) * dt); this.peak = Math.max(this.peak, this.offset); }
    else if (hole || this.offset > 0 || this.offset < -0.05) { // once falling, commit to the drop
      if (this.offset < -0.05) hole = true; if (this.wasFloat) this.fall = 0;
      this.fall += 24 * dt; this.offset = hole ? this.offset - this.fall * dt : Math.max(0, this.offset - this.fall * dt);
    } else this.fall = 0;
    if (this.offset < -6) { this.dropKO(); ctx.onDrop?.(this); return true; }
    if (!floating && this.offset <= 0 && this.peak > 1.6) { // down it comes, on whoever is standing there
      this.peak = 0; this.offset = 0; ctx.onCrash?.(this);
      for (const g of ctx.guards) if (g !== this && g.ko <= 0 && g.mobile && Math.abs(g.offset) < 1 && Math.hypot(g.group.position.x - p.x, g.group.position.z - p.z) < 1.5) g.knockDown(9, ctx, 'Two for one');
      this.knockDown(10, ctx, 'Gravity drop'); return true;
    }
    if (this.offset <= 0) this.peak = 0;
    if (this.mobile && !floating) for (const o of ctx.lawObjects) { // a heavy thing falling on the head
      if (!o.body || !o.body.isDynamic() || o.body.linvel().y > -3.2) continue;
      const t = o.body.translation();
      if (Math.hypot(t.x - p.x, t.z - p.z) < 0.95 && t.y > this.offset + 1.1 && t.y < this.offset + 2.9) {
        const v = o.body.linvel(); o.body.setLinvel({ x: v.x + (t.x - p.x) * 2, y: 3, z: v.z + (t.z - p.z) * 2 }, true);
        this.knockDown(12, ctx, 'Crate drop'); return true;
      }
    }
    return false;
  }

  /* --------------------------------------------------------------- committed moves --------------------------------------------------------------- */
  /** a swing of the lantern in a full circle: flattens whoever is near. Returns true if that was the thief */
  swing(ctx, reach = 1.9, quiet = false) {
    const p = this.group.position; if (!quiet) ctx.onSwing?.(this);
    for (const g of ctx.guards) if (g !== this && g.ko <= 0 && !(g.down > 0) && g.mobile && Math.abs(g.offset - this.offset) < 1.5 && Math.hypot(g.group.position.x - p.x, g.group.position.z - p.z) < reach) { const q = g.group.position, d = Math.hypot(q.x - p.x, q.z - p.z) || 1; g.push.set((q.x - p.x) / d * 6, 0, (q.z - p.z) / d * 6); g.knockDown(8, ctx, this.puppet ? 'Inside job' : 'Friendly fire'); }
    return !this.puppet && this.near(ctx.player.pos) < reach - 0.3;
  }
  near(q) { const p = this.group.position; return Math.abs(q.y - 0.8 - this.offset) < 1.75 ? Math.hypot(q.x - p.x, q.z - p.z) : 9; }

  /** carry on with the move it is committed to. Returns [metres moved, caught] */
  acting(dt, ctx, prey) {
    const p = this.group.position, a = this.act, q = prey.pos, pl = ctx.player; let moved = 0, caught = false; this.actT += dt; const t = this.actT, d = this.near(q);
    if (a === 'lunge') {
      if (t < LUNGE.wind) { this.face(q.x, q.z, dt, 9); moved = this.shove(-Math.sin(this.facing) * 2.6 * dt, -Math.cos(this.facing) * 2.6 * dt, ctx); this.dir.set(-Math.sin(this.facing), 0, -Math.cos(this.facing)); }
      else if (t < LUNGE.wind + LUNGE.go) { if (!this.done) { this.done = true; ctx.onLunge?.(this); } moved = this.shove(this.dir.x * LUNGE.v * dt, this.dir.z * LUNGE.v * dt, ctx); this.hitNear = Math.min(this.hitNear, d); if (d < 1.1 && !prey.slippery) caught = true; if (this.puppet) this.swing(ctx, 1.6, true); }
      else if (t - dt < LUNGE.wind + LUNGE.go) { if (this.hitNear < 2 && prey === pl) ctx.onNearMiss?.(this, 'Near miss'); this.bark(['Whoa—!', 'Hold still!', 'Slippery thing!']); }
      else if (t > LUNGE.wind + LUNGE.go + LUNGE.rest) { this.act = null; this.lungeCool = 0.5; }
    } else if (a === 'charge') { // a warden with its head down: it can't turn, and it can't stop
      if (t < CHARGE.wind) { this.face(q.x, q.z, dt, 7); this.dir.set(-Math.sin(this.facing), 0, -Math.cos(this.facing)); }
      else {
        if (!this.done) { this.done = true; ctx.onCharge?.(this); }
        const s = CHARGE.v * dt; moved = this.shove(this.dir.x * s, this.dir.z * s, ctx); this.hitNear = Math.min(this.hitNear, d); if (d < 1.15 && !prey.slippery) caught = true;
        for (const o of ctx.lawObjects) { // cover doesn't last
          if (!o.body || !o.body.isDynamic()) continue; const c = o.body.translation(), x = c.x - p.x, z = c.z - p.z, l = Math.hypot(x, z) || 1;
          if (l < 1.75 && Math.abs(c.y - this.offset - 0.9) < 1.6 && x * this.dir.x + z * this.dir.z > 0 && o.body.linvel().y < 4) { o.body.wakeUp(); o.body.setLinvel({ x: this.dir.x * 9 + x / l * 5, y: 6.5, z: this.dir.z * 9 + z / l * 5 }, true); o.body.setAngvel({ x: 4, y: 2, z: 3 }, true); ctx.onSmash?.(o); }
        }
        for (const g of ctx.guards) if (g !== this && g.ko <= 0 && !(g.down > 0) && g.mobile && this.near(g.group.position.clone().setY(g.offset + 0.8)) < 1.35) { g.push.copy(this.dir).multiplyScalar(8); g.knockDown(8, ctx, 'Trampled'); }
        const wall = moved < s * 0.35 && t > CHARGE.wind + 0.05;
        if (wall || t > CHARGE.wind + CHARGE.go) { if (this.hitNear < 2.2 && prey === pl && !caught) ctx.onNearMiss?.(this, 'Sidestepped the charge'); if (wall) { this.commit('stun'); ctx.onSlamWall?.(this); this.bark(['…ow.', 'Who put that there?']); } else this.act = null; this.specialCool = 4.5; }
      }
    } else if (a === 'stun') { if (t > CHARGE.stun) this.act = null; }
    else if (a === 'blink') { // out through one light, in through another
      const k = t < 0.5 ? t / 0.5 : Math.max(0, 1 - (t - 0.5) / 0.4), s = Math.max(0.04, 1 - k * k); this.model.root.scale.set(s, 1 + k * 0.5, s);
      if (t >= 0.5 && !this.done) { this.done = true; _c.copy(p).setY(1.2); p.x = this.to.x; p.z = this.to.z; this.face(q.x, q.z, 1, 99); this.lookYaw = this.facing; ctx.onBlink?.(this, _c); }
      if (t > 0.9) { this.act = null; this.model.root.scale.setScalar(1); this.specialCool = 7; this.bark(['Behind you.', 'Every flame is a door.', 'Here!']); }
    } else if (a === 'swing') { if (t > 0.22 && !this.done) { this.done = true; caught = this.swing(ctx) && !pl.slippery; } if (t > 0.5) this.act = null; }
    this.spd = Math.min(this.spd, moved / Math.max(dt, 1e-4)); return [moved, caught];
  }
  /** a flame near the thief for a lamplighter to step out of */
  flame(ctx, q) {
    let best = null, bd = 99; for (const [x, z] of ctx.lights?.[this.room] || []) { const d = Math.hypot(x - q.x, z - q.z), me = Math.hypot(x - this.group.position.x, z - this.group.position.z); if (d < 4.2 || d > 9 || me < 4 || d >= bd) continue; const c = ctx.nav.near(x, z, 2); if (c < 0) continue; bd = d; best = { x: ctx.nav.x(c), z: ctx.nav.z(c) }; }
    return best;
  }

  /* ------------------------------------------------------------------- the mind ------------------------------------------------------------------- */
  /** returns true if this guard caught the player this frame */
  update(dt, ctx) {
    const { player, alarm } = ctx;
    this.t += dt; this.modeT += dt; this.lungeCool = Math.max(0, this.lungeCool - dt); this.specialCool = Math.max(0, this.specialCool - dt);
    if (this.ko > 0) { this.ko -= dt; if (this.ko <= 0) this.reset(); return false; }
    if (this.puppet) return false; // somebody else is driving (powers.js)
    if (this.down > 0 || this.downW > 0.01) return this.updateDown(dt, ctx);
    if (this.dazzle > 0) this.dazzle -= dt;
    const obj = this.obj, dark = ctx.dark > 0 && ctx.powerRoom === this.room, blind = obj.blind || this.dazzle > 0 || dark, flipped = ctx.flip > 0 && ctx.powerRoom === this.room && this.mobile, floating = !obj.has[LAW.GRAVITY] || flipped, p = this.group.position;
    this.barkT = Math.max(0, this.barkT - dt); if (!obj.blind) this.rage = 0; else this.rage = Math.max(0, this.rage - dt);
    if (flipped && !this.tumble) { this.tumble = 0.01; this.act = null; }

    if (this.push.lengthSq() > 0.05) { this.shove(this.push.x * dt, this.push.z * dt, ctx); this.push.multiplyScalar(Math.exp(-dt * 3)); } // still sliding from the blow
    if (this.glass) return this.updateGlass(dt, ctx, floating, flipped);
    if (this.wasGlass) { this.wasGlass = false; this.setInvestigate(player.pos, true); this.seen = 0.3; this.bark(['What did you DO to me?', 'I could hear everything.', 'Never. Again.']); }

    if (blind && !this.wasBlind && !this.rage) this.bark(dark ? ['Who turned out the light?', 'The lamps!', 'Nobody move!'] : this.mobile ? ['My eyes!', 'I can’t see!'] : ['…?']);
    if (!blind && this.wasBlind) this.bark(['I can see again!', 'Ah, that’s better.']);
    if (floating && !this.wasFloat && !(this.pop > 1)) this.bark(['Whoa — put me down!', 'I’m floating?!', 'Help!']);
    if (this.tumble) { // head over heels while it has no weight
      this.pop = (this.pop || 0) * Math.exp(-dt * 2.2); this.tumble += dt * (1.2 + this.pop * 0.9); if (!floating && this.offset <= 0.3) this.tumble = 0;
      this.model.root.rotation.order = 'YXZ'; this.model.root.rotation.x = this.tumble; this.model.root.position.y = this.tumble ? 1 - Math.cos(this.tumble) : 0;
      if (floating && (this.screamT = (this.screamT || 0) - dt) <= 0) { this.screamT = 2.6 + Math.random(); this.bark(['AAAAAH!', 'Too high! TOO HIGH!', 'Somebody grab my leg!', 'I’m going to be sick!']); }
    }
    const gone = this.hang(dt, ctx, floating, flipped); this.wasBlind = blind; this.wasFloat = floating; if (gone) return false;
    const airborne = Math.abs(this.offset) > 0.05;

    // --- what it sees: the thief, or the thief's double ---
    const prey = ctx.decoy?.t > 0 && ctx.powerRoom === this.room ? ctx.decoy : player, q = prey.pos, hidden = prey === player && (player.power[2] > 0 || !!player.host || ctx.filmNoDetect || ctx.grace > 0);
    this.vis += ((blind ? 0 : 1) - this.vis) * Math.min(1, dt * 6);
    this.cone.visible = this.vis > 0.02;
    let seeing = false;
    if (!blind && this.offset >= -0.5 && !hidden && !(this.room === 3 && ctx.tide > 1.8)) { // under the water it sees nothing
      _c.set(q.x, q.y + 0.2, q.z); seeing = this.sees(_c, this.mode === 'chase' ? 0.35 : 0, 0.75, this.range * (this.mode === 'chase' ? 1.3 : 1)); this.dist = this.lastDist; } // once it has you it doesn't lose you by a hair
    // awareness builds instead of snapping: fast up close, slow at the edge of the cone,
    // slower still if the thief is sneaking, faster if they are sprinting in plain view
    const near = clamp(1 - this.dist / this.range, 0, 1);
    const rate = (0.55 + 2.6 * near * near) * (player.sneaking ? 0.45 : 1) * (player.speed > 6 ? 1.35 : 1) * (this.mode === 'investigate' ? 1.25 : 1) * (prey !== player ? 2 : 1) * HARD[this.room];
    this.seen = clamp(this.seen + (seeing ? dt * rate : -dt * (this.mode === 'chase' ? 0.6 : 0.45)), 0, 1);
    this.seeing = seeing; this.unseen = seeing ? 0 : (this.unseen || 0) + dt;
    if (seeing || (this.mode === 'chase' && this.unseen < 0.5 && !hidden && !blind)) this.lastKnown.copy(q); // a hunch, for half a second, about which way you went
    this.startle = Math.max(0, this.startle - dt);

    let caught = false, moved = 0, look = 0.45;
    if (!this.mobile) {
      // a sentinel that glimpses you stops sweeping and turns on you; once sure, its gaze narrows to a burning line.
      // It can only turn so fast: outrun it, get behind something, or be no one at all when it fires
      const sure = this.seen >= 1 && !blind; this.sweepT = (this.sweepT ?? 0) + (this.seen > 0.05 && !blind ? 0 : dt);
      if (this.seen > 0.05 && !blind) { const a = turn(Math.atan2(-(this.lastKnown.x - p.x), -(this.lastKnown.z - p.z)) - this.lookYaw); this.lookYaw += clamp(a * Math.min(1, dt * 4), -dt * 1.5, dt * 1.5); }
      else this.lookYaw += turn(this.baseYaw + Math.sin(this.sweepT * 0.55) * this.sweep - this.lookYaw) * Math.min(1, dt * 2.5);
      if (sure) { if (!this.spotted) ctx.onSpot?.(this); this.spotted = true; ctx.raiseAlarm(q); } else if (this.seen < 0.5) this.spotted = false;
      const b = this.beam; this.beam = sure && seeing && this.specialCool <= 0 ? Math.min(1, b + dt / BEAM) : Math.max(0, b - dt * 1.4);
      if (b < 0.02 && this.beam > 0.02 && this.beam > b) ctx.onBeamCharge?.(this);
      if (this.beam >= 1) { this.beam = 0; this.specialCool = 2.2; if (prey === player) ctx.onBeam?.(this, _f.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw)), player.slippery); }
      this.model.root.position.y += (((blind ? 0 : 0.28 + Math.sin(this.t * 1.3) * 0.1)) - this.model.root.position.y) * Math.min(1, dt * 3);
    } else if (airborne) {
      this.act = null; this.lookYaw = this.facing + Math.sin(this.t * 3) * 0.6; // flailing
      if (this.mode !== 'patrol' && this.mode !== 'investigate') this.setInvestigate(this.lastKnown, true);
    } else if (this.act) {
      [moved, caught] = this.acting(dt, ctx, prey); look = 0;
      if (blind && this.act !== 'swing' && this.act !== 'stun') { this.act = null; this.model.root.scale.setScalar(1); }
      this.lookYaw += turn(this.facing - this.lookYaw) * Math.min(1, dt * 10);
    } else {
      if (blind) this.sightless(prey); else this.decide(dt, ctx, prey, seeing, alarm);
      // --- movement ---
      let tx = p.x, tz = p.z, speed = 0;
      if (this.rage > 0) { // swinging at whatever makes a noise, friend or not
        look = 1.1; let best = 7, to = null; for (const g of ctx.guards) if (g !== this && g.mobile && g.ko <= 0 && !(g.down > 0) && Math.abs(g.offset) < 0.5) { const d = Math.hypot(g.group.position.x - p.x, g.group.position.z - p.z); if (d < best) { best = d; to = g.group.position; } }
        const d = this.near(q); if (d < (prey.speed > 3 ? 8 : 2.5) && d < best + 1 && prey === player && !player.slippery) { to = q; best = d; }
        if (to) this.heard.copy(to); else if (this.modeT > 1.6) { this.modeT = 0; this.heard.set(clamp(p.x + (Math.random() - 0.5) * 9, -10, 10), 0, p.z + (Math.random() - 0.5) * 7); }
        tx = this.heard.x; tz = this.heard.z; speed = 4.4; if ((this.swingT -= dt) <= 0 && best < 2.4) { this.swingT = 1.15; this.commit('swing'); this.bark(['Take THAT!', 'Hyah!', 'Got— no.']); }
      } else switch (this.mode) {
        case 'chase': {
          tx = this.lastKnown.x; tz = this.lastKnown.z; speed = 4.6 + 1.9 * HARD[this.room]; look = seeing ? 0 : 0.6; const d = this.near(q), flat = Math.hypot(q.x - p.x, q.z - p.z);
          if (Math.hypot(tx - p.x, tz - p.z) < 0.7) speed = 0;
          if (this.startle > 0) break;
          if (seeing && d < LUNGE.reach && this.lungeCool <= 0) { this.commit('lunge'); ctx.onWind?.(this); }
          else if (this.specialCool > 0) break;
          else if (this.kind === 'warden' && seeing && d > 3.2 && d < 9.5 && (!ctx.nav || ctx.nav.straight(p.x, p.z, q.x, q.z))) { this.commit('charge'); ctx.onChargeWind?.(this); this.bark(['RAAAH!', 'Out of my way!', 'I’ll flatten you!']); }
          else if (this.kind === 'lamplighter' && !hidden && (flat > 7 || this.unseen > 1.2) && this.lost < 2.6) { this.to = this.flame(ctx, this.lastKnown); if (this.to) { this.commit('blink'); ctx.onBlinkOut?.(this, this.to); } else this.specialCool = 1; }
          break;
        }
        case 'block': { // the other one is on your heels, so this one shuts the way out
          const r = ctx.rooms[this.room]; tx = 0; tz = r.z1 + 2.3; speed = 6; if (Math.hypot(tx - p.x, tz - p.z) < 0.8) { speed = 0; this.hold > 0 ? this.face(q.x, q.z, dt, 5) : this.face(alarm.pos.x, alarm.pos.z, dt, 5); look = 0.5; } break;
        }
        case 'revive': {
          const m = this.mate, g = m.group.position, d = Math.hypot(g.x - p.x, g.z - p.z); tx = g.x; tz = g.z; speed = 4.2;
          if (d < 1.5) { speed = 0; look = 0; this.face(g.x, g.z, dt, 8); this.workT += dt; if (this.workT > 1.8) { if (m.glass) ctx.restore?.(m.obj, LAW.SOLIDITY); m.down = Math.min(m.down, 0.05); ctx.onRevive?.(m); this.bark(['On your feet!', 'Up you get.', 'That’s better.']); this.go('patrol'); this.wp = this.nearestWp(); } }
          break;
        }
        case 'investigate':
          if (this.arrived) {
            this.waitT += dt; look = 1.2;
            if (this.waitT > 3.2) { this.go('patrol'); this.wp = this.nearestWp(); this.waitT = 0; if (this.suspicious || this.hurry) this.bark(['Must’ve been nothing.', 'Just shadows…', 'Hmph. Gone.']); this.suspicious = false; }
          } else {
            tx = this.target.x; tz = this.target.z; speed = blind ? 1.7 : this.hurry ? 4.6 : 3.2; this.goT += dt; // behind a wall, or a door that shut again: give up and look around
            if (Math.hypot(tx - p.x, tz - p.z) < 0.8 || this.goT > 8 || (this.goT > 0.5 && this.noWay)) this.arrived = true;
          }
          break;
        case 'follow': {
          const d = ctx.trail.nextAfter(this.followId);
          if (!d || (this.modeT > 1 && this.noWay)) { this.setInvestigate(this.followPos, false); break; }
          tx = d.pos.x; tz = d.pos.z; speed = 3.4;
          if (Math.hypot(tx - p.x, tz - p.z) < 0.7) { this.followId = d.id; this.followPos.copy(d.pos); this.navT = 0; }
          break;
        }
        default: {
          const w = this.waypoints[this.wp]; tx = w.x; tz = w.z; speed = blind ? 1.1 : 2.1;
          if (this.waitT > 0) { this.waitT -= dt; speed = 0; look = 0.9; } // pause at each post and look around
          else if (Math.hypot(tx - p.x, tz - p.z) < 0.6 || (this.modeT > 1 && this.noWay)) { this.wp = (this.wp + 1) % this.waypoints.length; this.navT = 0; if (!blind) this.waitT = 1.6; }
        }
      }
      if (this.pauseT > 0) { this.pauseT -= dt; speed = 0; look = 0.15; }
      if (this.startle > 0) speed = 0;
      if ((this.pauseT > 0 || this.startle > 0) && this.mode !== 'patrol') this.face(this.lastKnown.x, this.lastKnown.z, dt, 7); // face the disturbance while frozen
      if (!this.act) moved = this.walk(tx, tz, speed, dt, ctx);
      if (speed === 0 && this.mode === 'chase' && seeing) this.face(q.x, q.z, dt, 9);
      const scanning = (this.mode === 'investigate' && this.arrived) || (this.mode === 'patrol' && this.waitT > 0);
      const lookT = seeing && this.mode === 'chase' ? Math.atan2(-(q.x - p.x), -(q.z - p.z)) : this.facing + Math.sin(this.t * (scanning ? 1.6 : 0.9)) * look;
      this.lookYaw += turn(lookT - this.lookYaw) * Math.min(1, dt * 8);
      if (blind && !this.rage && !(player.power[1] > 0) && prey === player && this.near(player.pos) < 0.95) { caught = true; if (!player.host && !(ctx.grace > 0)) this.bark(['Got you!', 'Gotcha!']); }
    }
    this.show(dt, ctx, moved, airborne, blind, floating);
    // what the HUD shows over this guard's head: 2 '!' hunting you, 1 '?' suspicious, 0 nothing
    this.mark = this.ko > 0 || this.down > 0 ? 0 : blind ? (this.rage > 0 ? 2 : this.mode === 'investigate' && this.mobile ? 1 : 0) : (this.mode === 'chase' || this.mode === 'block' || (!this.mobile && this.seen >= 1)) ? 2 : (this.seen > 0.02 || (this.mode === 'investigate' && (this.suspicious || this.hurry))) ? 1 : 0;
    if (caught && prey !== player) { ctx.onFooled?.(this); return false; }
    return caught && !player.slippery && !player.host; // slippery: nothing to get hold of
  }

  /** can't see a thing, but isn't raging about it: back to the round, feeling its way */
  sightless() { if (this.mode !== 'patrol' && this.mode !== 'investigate') { this.go('patrol'); this.wp = this.nearestWp(); this.waitT = 0; this.suspicious = false; } }

  /** change its mind, or not */
  decide(dt, ctx, prey, seeing, alarm) {
    this.hold = Math.max(0, (this.hold || 0) - dt); const q = prey.pos, hunting = () => ctx.guards.some((g) => g !== this && g.room === this.room && g.alarmed);
    if (this.mode === 'chase') {
      this.lost = seeing ? 0 : this.lost + dt * (this.noWay ? 2 : 1);
      if (seeing) ctx.raiseAlarm(q);
      if (this.hold > 0 && this.lost > 0.8) return this.go('block');
      if (this.lost > 3) { this.setInvestigate(this.lastKnown, true); this.bark(['Where did they go?', 'Lost them…', 'Search the room!']); }
      else if (this.modeT > 1.2 && ctx.lead && ctx.lead !== this && ctx.lead.room === this.room && ctx.lead.alarmed && Math.hypot(q.x - this.group.position.x, q.z - this.group.position.z) > 7.5) this.go('block');
      return;
    }
    if (this.mode === 'block') {
      if (seeing && this.modeT > 0.5 && this.near(q) < (this.hold > 0 ? 4.6 : 6)) { this.go('chase'); this.lost = 0; this.bark(['This way’s shut!', 'Nowhere to go!']); }
      else if (!(this.hold > 0) && (alarm.t <= 0 || (this.modeT > 1.5 && !hunting()))) this.setInvestigate(alarm.pos, true);
      return;
    }
    if (this.seen >= 1) {
      this.go('chase'); this.lost = 0; this.startle = 0.45; this.lungeCool = Math.max(this.lungeCool, 0.6); ctx.raiseAlarm(q); ctx.onSpot?.(this);
      return this.bark(['Thief!', 'Stop right there!', 'There you are!', 'Intruder!']);
    }
    if (this.mode === 'revive') { if (!(this.mate.down > 0.1 || (this.mate.glass && this.mate.ko <= 0)) || this.modeT > 9 || (this.modeT > 1 && this.noWay)) { this.go('patrol'); this.wp = this.nearestWp(); } return; }
    if (alarm.t > 0 && alarm.room === this.room && hunting()) { this.go('block'); return this.bark(['I’ll cut them off!', 'Cover the door!']); }
    const idle = this.mode === 'patrol' || this.mode === 'follow';
    if (this.seen > 0.4 && seeing && (idle || !this.hurry)) { // "huh?": stop, turn toward the glimpse, then walk over to check it out
      if (this.mode !== 'investigate') { this.pauseT = 0.7; ctx.onSuspect?.(this); this.bark(['Hm?', 'Who’s there?', 'What was that?', 'Hello?']); }
      if (this.mode !== 'investigate' || this.modeT > 0.4) { this.setInvestigate(this.lastKnown, false); this.modeT = 0; } this.suspicious = true; return;
    }
    if ((this.mateT = (this.mateT || 0) - dt) <= 0 && (idle || this.arrived)) { // a friend on the floor?
      this.mateT = 0.6; const m = ctx.guards.find((g) => g !== this && g.mobile && g.room === this.room && g.ko <= 0 && (g.down > 2.5 || (g.glass && Math.abs(g.offset) < 0.5)) && g.group.position.distanceTo(this.group.position) < 13);
      if (m) { this.mate = m; this.workT = 0; this.go('revive'); return this.bark(['Hold on, I’m coming!', 'What happened to you?!', 'Man down!']); }
    }
    if (!idle) return;
    if (alarm.t > 0 && alarm.room === this.room) this.setInvestigate(alarm.pos, true);
    else if (alarm.t > 0 && ctx.rooms && Math.abs(alarm.room - this.room) === 1 && this.mode === 'patrol' && ctx.time - (this.respondT ?? -99) > 15) {
      // next room over: come and guard the connecting doorway
      const r = ctx.rooms[this.room]; this.respondT = ctx.time;
      _c.set(0, 0, alarm.room < this.room ? r.z0 - 2 : r.z1 + 2); this.setInvestigate(_c, true);
    } else if (this.mode === 'patrol') this.scanClues(ctx);
  }

  /** pose, steps, light */
  show(dt, ctx, moved, airborne, blind, floating) {
    const p = this.group.position, bodyYaw = this.mobile ? this.facing : this.baseYaw, a = this.act, t = this.actT, root = this.model.root;
    const spin = a === 'swing' ? Math.min(1, t / 0.42) * Math.PI * 2 : 0, wound = (a === 'lunge' && t < LUNGE.wind) || (a === 'charge' && t < CHARGE.wind), flying = (a === 'lunge' && t >= LUNGE.wind && t < LUNGE.wind + LUNGE.go) || (a === 'charge' && t >= CHARGE.wind), spent = a === 'stun' || (a === 'lunge' && t >= LUNGE.wind + LUNGE.go);
    root.rotation.y = bodyYaw + spin; // the body faces its heading, the head looks where the cone points
    this.pivot.rotation.y = clamp(turn(this.lookYaw - bodyYaw), this.mobile ? -1.5 : -9, this.mobile ? 1.5 : 9);
    const ez = (k, to, r) => (this[k] = (this[k] || 0) + (to - (this[k] || 0)) * Math.min(1, dt * r));
    if (this.mobile && !this.tumble) { root.rotation.order = 'YXZ'; root.rotation.x = ez('tilt', flying ? -0.5 : wound ? 0.16 : a === 'stun' ? Math.sin(t * 5) * 0.14 : 0, 14); root.rotation.z = a === 'stun' ? Math.cos(t * 4) * 0.12 : 0; }
    if (this.model.animate) {
      const v = dt > 0 ? moved / dt : 0, working = this.mode === 'revive' && this.workT > 0;
      ez('scanW', this.mobile && this.mode === 'investigate' && this.arrived && !blind ? 1 : 0, 4);
      ez('alertW', this.mode === 'chase' || this.mode === 'block' || (this.mode === 'investigate' && this.hurry) ? 1 : 0, 4);
      ez('gropeW', blind && !this.rage ? 1 : a === 'stun' ? 0.5 : 0, 3); ez('lungeW', (flying && a === 'lunge') || a === 'swing' ? 0.6 : 0, 16); ez('bendW', wound ? 0.9 : working ? 1 : spent ? 0.6 : 0, 10);
      this.model.animate(dt, v, airborne, { alert: this.alertW, startle: Math.min(1, this.startle * 3), scan: this.scanW * (1 - this.gropeW), grope: this.gropeW, lean: 0, spin: floating ? 1 : 0, dive: this.lungeW, crouch: this.bendW });
      const ph = Math.floor(this.model.phase / Math.PI - 0.5); // footsteps for the audio: one per half stride
      if (ph !== this.stepPh && v > 0.5) ctx.onGuardStep?.(this, v);
      this.stepPh = ph;
    } else this.pivot.position.y = 1.72 + Math.sin(this.t * 1.5) * 0.05;
    this.syncBody();
    // clip the vision cone where the guard's gaze meets a wall, so light never bleeds through into the next room
    _H.set(p.x, this.offset + 1.72 + this.eyeLocal, p.z); _f.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
    const wallT = this.physics.castRay(_H, _f, this.range, this.collider);
    const targetLen = Math.max(0.12, Math.min(1, ((wallT ?? this.range) + 0.4) / this.range));
    this.coneLen = this.coneLen === undefined ? targetLen : this.coneLen + (targetLen - this.coneLen) * Math.min(1, dt * 12);
    const b = this.beam, thin = this.coneLen * (1 - b * 0.82); this.cone.scale.set(thin, thin, this.coneLen);
    const alarmed = this.mode === 'chase' || this.mode === 'block' ? 1 : this.seen;
    this.eye.material.color.copy(blind ? DARK : CYAN).lerp(RED, blind ? (this.rage > 0 ? 0.6 : 0) : alarmed);
    this.coneMat.color.copy(CYAN).lerp(RED, alarmed);
    this.coneMat.opacity = (0.075 + 0.2 * alarmed + b * b * 0.8) * this.vis;
  }

  /** a sound at `pos` reached this guard. Sighted guards turn and check it out; blind ones grope toward it. */
  hear(pos, ctx) {
    if (!this.able || this.mode === 'chase' || this.mode === 'block' || this.act || ctx.time - (this.heardT ?? -9) < 1.2) return;
    this.heardT = ctx.time; if (this.rage > 0) { this.heard.copy(pos); this.modeT = 0; return; }
    if (!this.mobile) { if (!this.obj.blind) { this.seen = Math.max(this.seen, 0.15); this.lastKnown.copy(pos); } return; }
    if (this.mode !== 'investigate') { this.pauseT = 0.45; ctx.onSuspect?.(this); }
    this.lastKnown.copy(pos); this.setInvestigate(pos, this.obj.blind); this.suspicious = true;
    this.bark(this.obj.blind ? ['Who’s there?!', 'I hear you…', 'Show yourself!'] : ['What was that noise?', 'Footsteps?', 'Someone there?']);
  }

  bark(lines) { this.barkText = lines[Math.floor(Math.random() * lines.length)]; this.barkT = 2.2; Guard.onBark?.(this, this.barkText); }

  /** solid glass: no move, no word, and one good knock from being nothing at all */
  updateGlass(dt, ctx, floating, flipped) {
    if (!this.wasGlass) { this.wasGlass = true; this.act = null; this.model.root.scale.setScalar(1); this.seen = 0; this.barkT = 0; this.mode = 'patrol'; }
    this.vis += (0 - this.vis) * Math.min(1, dt * 8); this.cone.visible = this.vis > 0.02; this.coneMat.opacity = 0.075 * this.vis; this.eye.material.color.copy(DARK);
    this.mark = 0; this.seeing = false; this.beam = 0; this.hang(dt, ctx, floating, flipped); this.wasFloat = floating; if (this.ko <= 0) this.syncBody(); return false;
  }

  updateDown(dt, ctx) {
    this.barkT = Math.max(0, this.barkT - dt);
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) { // back on its feet: furious and alert
        this.down = 0; this.collider.setEnabled(true); this.seen = 0.45; if (this.hold > 0) this.go('block'); else this.setInvestigate(ctx.player.pos, true);
        this.bark(['Who did that?!', 'Right. That’s it.', 'You’ll pay for that!']);
      }
    }
    this.downW += ((this.down > 0 ? 1 : 0) - this.downW) * Math.min(1, dt * (this.down > 0 ? 7 : 3));
    if (this.downW < 0.01) this.downW = 0;
    this.offset = 0; this.fall = 0; this.peak = 0; this.tumble = 0; this.model.root.scale.setScalar(1); this.model.root.rotation.z = 0;
    if (this.push.lengthSq() > 0.05) { const p = this.group.position, l = this.push.length(), w = this.physics.castRay({ x: p.x, y: 0.5, z: p.z }, { x: this.push.x / l, y: 0, z: this.push.z / l }, l * dt + 0.5, this.collider), ground = this.physics.castRay({ x: p.x + this.push.x / l * 0.6, y: 0.5, z: p.z + this.push.z / l * 0.6 }, { x: 0, y: -1, z: 0 }, 1, this.collider); if (w == null && ground != null) { p.x += this.push.x * dt; p.z += this.push.z * dt; } this.push.multiplyScalar(Math.exp(-dt * 4)); }
    this.model.root.rotation.order = 'YXZ';
    this.model.root.rotation.x = this.downW * Math.PI / 2 * 0.97;
    this.model.root.position.y = this.downW * 0.17;
    this.model.animate?.(dt, 0, false, { startle: this.downW * 0.6 });
    this.vis += (0 - this.vis) * Math.min(1, dt * 8); this.cone.visible = this.vis > 0.02;
    this.coneMat.opacity = 0.075 * this.vis;
    this.mark = 0; this.seeing = false;
    this.syncBody();
    return false;
  }

  nearestWp() {
    let best = 0, bd = Infinity;
    this.waypoints.forEach((w, i) => { const d = w.distanceToSquared(this.group.position); if (d < bd) { bd = d; best = i; } });
    return best;
  }
}

/** Shared alarm: raised when anyone is spotted; every sighted guard in the room answers it. */
export const alarm = { t: 0, pos: new THREE.Vector3(), room: 0 };

/** Update all guards; returns { caught: the guard that has you or null, alarmed }. */
export function updateGuards(guards, dt, ctx, hud) {
  ctx.alarm = alarm; ctx.guards = guards; ctx.dt = dt;
  if (!ctx.raiseAlarm) ctx.raiseAlarm = (pos) => { alarm.t = 14; alarm.pos.copy(pos); alarm.room = ctx.roomOf ? ctx.roomOf(pos.z) : 0; };
  for (const g of guards) if (g.home === undefined) g.home = g.room = ctx.roomOf ? ctx.roomOf(g.start.z) : 0;
  ctx.nav?.update(dt, ctx.roomOf ? ctx.roomOf(ctx.player.pos.z) : 0);
  // who leads the hunt: the nearest, but it takes a clear two metres to be relieved of it
  const far = (g) => Math.hypot(g.group.position.x - ctx.player.pos.x, g.group.position.z - ctx.player.pos.z); if (ctx.lead && !ctx.lead.alarmed) ctx.lead = null;
  for (const g of guards) if (g.alarmed && (!ctx.lead || far(g) < far(ctx.lead) - 2)) ctx.lead = g;
  let caught = null, chasing = false;
  for (const g of guards) {
    if (g.update(dt, ctx)) caught = g;
    if (g.alarmed || (!g.mobile && g.seen >= 1)) chasing = true;
  }
  if (alarm.t > 0 && !chasing) alarm.t -= dt;
  hud.alert(chasing);
  hud.alarm(alarm.t > 0);
  return { caught, alarmed: alarm.t > 0 };
}
