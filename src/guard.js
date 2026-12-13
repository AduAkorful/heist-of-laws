import * as THREE from 'three';
import { LAW, createLawUniforms, makeLawMaterial, LawObject } from './laws.js';
import { buildLamplighter, buildWarden, buildLens } from './characters.js';

const CYAN = new THREE.Color(0x2ee6ff), RED = new THREE.Color(0xff3b3b), DARK = new THREE.Color(0x15181d);
const FOOT = 0.8; // capsule centre -> sole
const _H = new THREE.Vector3(), _v = new THREE.Vector3(), _f = new THREE.Vector3(), _c = new THREE.Vector3();

/**
 * A watcher. With waypoints it patrols, spots you (cone + line of sight), chases and catches.
 * Without waypoints it is a sweeping sentinel. Laws it carries:
 *   sight   taken -> blind: cone dies, cannot spot or catch
 *   gravity taken -> floats helplessly toward the ceiling until it is returned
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
    const trim = this.mobile ? 0xc9a24a : 0x9fb6c8;
    const bodyMat = makeLawMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.2 }, uniforms);
    const materialFor = (role) => (role === 'glow' ? new THREE.MeshBasicMaterial({ color: 0x4ff0ff }) : bodyMat);
    this.model = !this.mobile ? buildLens({ coat: color, materialFor })
      : /warden/i.test(name) ? buildWarden({ coat: color, materialFor })
      : buildLamplighter({ coat: color, materialFor });
    this.pivot = this.model.head;           // head group: world look direction = root yaw + head yaw
    this.eye = this.model.eye;
    this.eyeLocal = this.model.eyeLocal ?? 0;
    const coneLen = this.range;
    const g = new THREE.ConeGeometry(Math.tan(this.half) * coneLen, coneLen, 28, 1, true);
    g.translate(0, -coneLen / 2, 0); g.rotateX(Math.PI / 2);
    this.coneMat = new THREE.MeshBasicMaterial({ color: 0x2ee6ff, transparent: true, opacity: 0.16, side: THREE.FrontSide, depthWrite: false, blending: THREE.AdditiveBlending });
    // fade the cone out as the camera gets close so it never smothers the screen
    this.coneMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCamDist;').replace('#include <project_vertex>', '#include <project_vertex>\nvCamDist = length(mvPosition.xyz);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCamDist;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= smoothstep(2.5, 10.0, vCamDist);');
    };
    this.cone = new THREE.Mesh(g, this.coneMat);
    this.cone.position.y = this.eyeLocal;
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

    this.obj = new LawObject({ name, meshes: this.model.bodyMeshes, laws: [LAW.GRAVITY, LAW.SIGHT], uniforms });
    this.obj.worldCenter = (out = new THREE.Vector3()) => out.set(this.group.position.x, this.group.position.y + 1.2, this.group.position.z);
    this.obj.isGuard = true; this.obj.guard = this;
    lawObjects.push(this.obj);
    this.target = new THREE.Vector3(); this.lastKnown = new THREE.Vector3(); this.followPos = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.group.position.set(this.start.x, 0, this.start.z);
    this.offset = 0; this.fall = 0; this.ko = 0;
    this.wp = 0; this.mode = 'patrol';
    this.seen = 0; this.lost = 0; this.t = 0; this.vis = 1;
    this.facing = this.baseYaw; this.lookYaw = this.baseYaw;
    this.waitT = 0; this.arrived = false; this.hurry = false; this.followId = 0;
    this.spd = 0; this.startle = 0; this.pauseT = 0; this.seeing = false; this.dist = 99; this.mark = 0; this.stepPh = 0; this.suspicious = false; this.spotted = false; this.barkT = 0; this.barkText = ''; this.wasBlind = false; this.wasFloat = false; this.dazzle = 0;
    this.down = 0; this.downW = 0; this.peak = 0; if (this.model) { this.model.root.rotation.x = 0; this.model.root.position.y = 0; }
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

  setInvestigate(pos, hurry) {
    this.mode = 'investigate';
    this.target.set(pos.x, 0, pos.z);
    this.hurry = hurry; this.arrived = false; this.waitT = 0; this.goT = 0;
  }

  /** is there a point (world) inside the cone with a clear line of sight? */
  sees(point, extra = 0) {
    _H.set(this.group.position.x, this.offset + 1.72 + this.eyeLocal, this.group.position.z);
    _v.set(point.x - _H.x, point.y - _H.y, point.z - _H.z);
    const dist = _v.length();
    if (dist > this.range * 0.9 || dist < 0.01) return false;
    _v.divideScalar(dist);
    const yaw = this.lookYaw;
    _f.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    if (_f.dot(_v) < Math.cos(this.half + extra)) return false;
    const hit = this.physics.castRayCollider(_H, _v, dist, this.collider);
    return !hit || hit.toi >= dist - 1.0;
  }

  /** notice grey footprints and objects that are visibly wrong */
  scanClues(ctx) {
    let best = null;
    for (const d of ctx.trail.dots) {
      if (!d.alive || (best && d.id > best.id)) continue;
      if (this.sees(d.pos, 0.1)) best = d;
    }
    if (best) { this.mode = 'follow'; this.followId = best.id - 0.5; this.followPos.copy(best.pos); return; }
    for (const o of ctx.lawObjects) {
      if (o === this.obj || !o.isAnomalous() || ctx.time - o.lastInvestigated < 10) continue;
      const c = o.worldCenter(_c);
      if (this.sees(c)) { o.lastInvestigated = ctx.time; this.setInvestigate(c, false); return; }
    }
  }

  /** knocked flat (a fall from height, a crate on the head): lies there, then gets up angry */
  knockDown(secs, ctx, why) {
    if (this.down > 0 || this.ko > 0) return;
    this.down = secs; this.mode = 'patrol'; this.seen = 0; this.collider.setEnabled(false);
    this.bark(['Oof!', 'Ugh…', 'Owww…']); ctx.onKnock?.(this, why);
  }

  dropKO() {
    this.ko = 14; this.mode = 'patrol'; this.seen = 0;
    this.setVisible(false);
  }

  /** returns true if this guard caught the player this frame */
  update(dt, ctx) {
    const { player, alarm } = ctx;
    this.t += dt;
    if (this.ko > 0) { this.ko -= dt; if (this.ko <= 0) this.reset(); return false; }
    if (this.down > 0 || this.downW > 0.01) return this.updateDown(dt, ctx);
    if (this.dazzle > 0) this.dazzle -= dt;
    const obj = this.obj, blind = obj.blind || this.dazzle > 0, floating = !obj.has[LAW.GRAVITY];
    const p = this.group.position;
    this.barkT = Math.max(0, this.barkT - dt);
    if (blind && !this.wasBlind) this.bark(this.mobile ? ['My eyes!', 'I can\u2019t see!', 'Who turned out the light?'] : ['…?']);
    if (!blind && this.wasBlind) this.bark(['I can see again!', 'Ah, that\u2019s better.']);
    if (floating && !this.wasFloat) this.bark(['Whoa — put me down!', 'I\u2019m floating?!', 'Help!']);
    this.wasBlind = blind; this.wasFloat = floating;

    // vertical: floats up without gravity; falls through a hole in the floor if it has gravity
    let hole = false;
    if (this.mobile && !floating && this.offset <= 0.05) {
      hole = this.physics.castRayCollider({ x: p.x, y: this.offset + 0.6, z: p.z }, { x: 0, y: -1, z: 0 }, 0.9, this.collider) === null;
    }
    if (floating) { this.offset = Math.min(this.ceilingY - 2.3, this.offset + 1.6 * dt); this.fall = 0; this.peak = Math.max(this.peak, this.offset); }
    else if (hole || this.offset > 0 || this.offset < -0.05) { // once falling, commit to the drop
      if (this.offset < -0.05) hole = true;
      this.fall += 24 * dt;
      this.offset = hole ? this.offset - this.fall * dt : Math.max(0, this.offset - this.fall * dt);
    } else this.fall = 0;
    if (this.offset < -6) { this.dropKO(); ctx.onDrop?.(this); return false; }
    if (!floating && this.offset <= 0 && this.peak > 1.6) { this.peak = 0; this.knockDown(10, ctx, 'Gravity drop'); return false; }
    if (this.offset <= 0) this.peak = 0;
    // a heavy thing falling on the head
    if (this.mobile && !floating) for (const o of ctx.lawObjects) {
      if (!o.body || !o.body.isDynamic() || o.body.linvel().y > -3.2) continue;
      const t = o.body.translation();
      if (Math.hypot(t.x - p.x, t.z - p.z) < 0.95 && t.y > this.offset + 1.1 && t.y < this.offset + 2.9) {
        const v = o.body.linvel(); o.body.setLinvel({ x: v.x + (t.x - p.x) * 2, y: 3, z: v.z + (t.z - p.z) * 2 }, true);
        this.knockDown(12, ctx, 'Crate drop'); return false;
      }
    }
    const airborne = Math.abs(this.offset) > 0.05;

    // vision of the player
    let seeing = false;
    const range = this.range * (player.xray > 0 ? 1.45 : 1); // blazing eyes are seen from afar
    this.vis += ((blind ? 0 : 1) - this.vis) * Math.min(1, dt * 6);
    this.cone.visible = this.vis > 0.02;
    if (!blind && !(this.offset < -0.5) && !(player.power[2] > 0) && !ctx.filmNoDetect && !(ctx.grace > 0)) {
      _H.set(p.x, this.offset + 1.72 + this.eyeLocal, p.z);
      _v.set(player.pos.x - _H.x, player.pos.y + 0.2 - _H.y, player.pos.z - _H.z);
      const dist = _v.length();
      if (dist < range && dist > 0.01) {
        _v.divideScalar(dist);
        const yaw = this.lookYaw;
        _f.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        if (_f.dot(_v) > Math.cos(this.half)) {
          const hit = this.physics.castRayCollider(_H, _v, dist + 0.5, this.collider);
          seeing = !!hit && hit.collider.handle === player.collider.handle;
        }
      }
      this.dist = dist;
    }
    // awareness builds instead of snapping: fast up close, slow at the edge of the cone,
    // slower still if the thief is sneaking, faster if they are sprinting in plain view
    const near = THREE.MathUtils.clamp(1 - this.dist / range, 0, 1);
    const rate = (0.55 + 2.6 * near * near) * (player.sneaking ? 0.45 : 1) * (player.speed > 6 ? 1.35 : 1) * (this.mode === 'investigate' ? 1.25 : 1);
    this.seen = THREE.MathUtils.clamp(this.seen + (seeing ? dt * rate : -dt * (this.mode === 'chase' ? 0.6 : 0.45)), 0, 1);
    this.seeing = seeing;
    if (seeing) this.lastKnown.copy(player.pos);
    this.startle = Math.max(0, this.startle - dt);

    let caught = false, moved = 0;
    if (!this.mobile) {
      // a sentinel that glimpses you stops sweeping and locks its eye on you while it makes up its mind
      this.sweepT = (this.sweepT ?? 0) + (this.seen > 0.05 && !blind ? 0 : dt);
      const sweepYaw = this.baseYaw + Math.sin(this.sweepT * 0.55) * this.sweep;
      if (this.seen > 0.05 && !blind) {
        const want = Math.atan2(-(this.lastKnown.x - p.x), -(this.lastKnown.z - p.z));
        this.lookYaw += Math.atan2(Math.sin(want - this.lookYaw), Math.cos(want - this.lookYaw)) * Math.min(1, dt * 3);
      } else this.lookYaw += Math.atan2(Math.sin(sweepYaw - this.lookYaw), Math.cos(sweepYaw - this.lookYaw)) * Math.min(1, dt * 2.5);
      if (!blind && this.seen >= 1) { if (!this.spotted) ctx.onSpot?.(this); this.spotted = true; ctx.raiseAlarm(player.pos); }
      else if (this.seen < 0.5) this.spotted = false;
    } else if (airborne) {
      this.lookYaw = this.facing + Math.sin(this.t * 3) * 0.6; // flailing
      if (this.mode === 'chase') this.setInvestigate(this.lastKnown, true);
    } else {
      // --- state transitions ---
      if (blind) { if (this.mode !== 'patrol' && this.mode !== 'investigate') { this.mode = 'patrol'; this.wp = this.nearestWp(); this.waitT = 0; this.suspicious = false; } }
      else if (this.mode === 'chase') {
        this.lost = seeing ? 0 : this.lost + dt;
        if (seeing) ctx.raiseAlarm(player.pos);
        if (this.lost > 3) { this.setInvestigate(this.lastKnown, true); this.bark(['Where did they go?', 'Lost them…', 'Search the room!']); }
      } else if (this.seen >= 1) {
        this.mode = 'chase'; this.lost = 0; this.startle = 0.5; ctx.raiseAlarm(player.pos); ctx.onSpot?.(this);
        this.bark(['Thief!', 'Stop right there!', 'There you are!', 'Intruder!']);
      } else if (this.seen > 0.4 && seeing && (this.mode === 'patrol' || this.mode === 'follow' || (this.mode === 'investigate' && !this.hurry))) {
        // "huh?" - stop, turn toward the glimpse, then walk over to check it out
        if (this.mode !== 'investigate') { this.pauseT = 0.7; ctx.onSuspect?.(this); this.bark(['Hm?', 'Who\u2019s there?', 'What was that?', 'Hello?']); }
        this.setInvestigate(this.lastKnown, false); this.suspicious = true;
      } else if (alarm.t > 0 && alarm.room === this.room && (this.mode === 'patrol' || this.mode === 'follow')) {
        this.setInvestigate(alarm.pos, true);
      } else if (alarm.t > 0 && ctx.rooms && Math.abs(alarm.room - this.room) === 1 && this.mode === 'patrol' && ctx.time - (this.respondT ?? -99) > 15) {
        // next room over: come and guard the connecting doorway
        const r = ctx.rooms[this.room]; this.respondT = ctx.time;
        _c.set(0, 0, alarm.room < this.room ? r.z0 - 2 : r.z1 + 2); this.setInvestigate(_c, true);
      } else if (this.mode === 'patrol') this.scanClues(ctx);

      // --- movement ---
      let tx = p.x, tz = p.z, speed = 0, look = 0.45;
      switch (this.mode) {
        case 'chase': { const inv = player.power[2] > 0; tx = inv ? this.lastKnown.x : player.pos.x; tz = inv ? this.lastKnown.z : player.pos.z; speed = 5.0; look = 0; break; }
        case 'investigate':
          if (this.arrived) {
            this.waitT += dt; look = 1.2;
            if (this.waitT > 3.2) { this.mode = 'patrol'; this.wp = this.nearestWp(); this.waitT = 0; if (this.suspicious || this.hurry) this.bark(['Must\u2019ve been nothing.', 'Just shadows…', 'Hmph. Gone.']); this.suspicious = false; }
          } else {
            tx = this.target.x; tz = this.target.z; speed = blind ? 1.7 : this.hurry ? 3.8 : 3.2;
            this.goT += dt;  // unreachable targets (behind a wall / restored door): give up and look around
            if (Math.hypot(tx - p.x, tz - p.z) < 0.7 || this.goT > 7 || (this.goT > 1 && this.lastMoved < speed * dt * 0.2)) this.arrived = true;
          }
          break;
        case 'follow': {
          const d = ctx.trail.nextAfter(this.followId);
          if (!d) { this.setInvestigate(this.followPos, false); break; }
          tx = d.pos.x; tz = d.pos.z; speed = 3.0;
          if (Math.hypot(tx - p.x, tz - p.z) < 0.6) { this.followId = d.id; this.followPos.copy(d.pos); }
          break;
        }
        default: {
          const w = this.waypoints[this.wp];
          tx = w.x; tz = w.z; speed = blind ? 1.1 : 2.0;
          if (this.waitT > 0) { this.waitT -= dt; speed = 0; look = 0.9; } // pause at each post and look around
          else if (Math.hypot(tx - p.x, tz - p.z) < 0.5) { this.wp = (this.wp + 1) % this.waypoints.length; if (!blind) this.waitT = 1.6; }
        }
      }
      if (this.pauseT > 0) { this.pauseT -= dt; speed = 0; look = 0.15; }
      if (this.startle > 0) speed = 0;
      // accelerate and brake instead of snapping between speeds
      this.spd += (speed - this.spd) * (1 - Math.exp(-dt * (speed > this.spd ? 4 : 7)));
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if ((this.pauseT > 0 || this.startle > 0) && this.mode !== 'patrol') { // face the disturbance while frozen
        const fx = (this.mode === 'chase' ? player.pos.x : this.lastKnown.x) - p.x, fz = (this.mode === 'chase' ? player.pos.z : this.lastKnown.z) - p.z;
        const want = Math.atan2(-fx, -fz);
        this.facing += Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing)) * (1 - Math.exp(-dt * 7));
      }
      if (this.spd > 0.02 && d > 0.05) {
        const step = Math.min(this.spd * dt, d);
        const pc = player.collider;
        this.kcc.computeColliderMovement(this.collider, { x: dx / d * step, y: 0, z: dz / d * step }, this.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, (c) => c !== pc);
        const mv = this.kcc.computedMovement();
        p.x += mv.x; p.z += mv.z; moved = Math.hypot(mv.x, mv.z); this.lastMoved = moved;
        const want = Math.atan2(-dx, -dz);
        const a = Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing));
        this.facing += a * (1 - Math.exp(-dt * (this.mode === 'chase' ? 10 : 5)));
      }
      const scanning = (this.mode === 'investigate' && this.arrived) || (this.mode === 'patrol' && this.waitT > 0);
      const lookT = this.facing + Math.sin(this.t * (scanning ? 1.6 : 0.9)) * look;
      this.lookYaw += Math.atan2(Math.sin(lookT - this.lookYaw), Math.cos(lookT - this.lookYaw)) * Math.min(1, dt * 8);
      if (blind && !(player.power[1] > 0) && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 0.95 && Math.abs(player.pos.y - (this.offset + 0.8)) < 1.2) { caught = true; this.bark(['Got you!', 'Gotcha!']); }
      if (this.mode === 'chase' && !blind && !(player.power[2] > 0) && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < (player.pos.y - this.offset > 1.4 ? 1.3 : 1.15) && Math.abs(player.pos.y - (this.offset + 0.8)) < 2.1) caught = true;
    }
    // pose: body faces its heading, head looks where the cone points
    const bodyYaw = this.mobile ? this.facing : this.baseYaw;
    this.model.root.rotation.y = bodyYaw;
    this.pivot.rotation.y = this.lookYaw - bodyYaw;
    if (this.model.animate) {
      const v = dt > 0 ? moved / dt : 0;
      const searching = this.mobile && this.mode === 'investigate' && this.arrived && !blind;
      this.scanW = (this.scanW || 0) + ((searching ? 1 : 0) - (this.scanW || 0)) * Math.min(1, dt * 4);
      const alertW = this.mode === 'chase' || (this.mode === 'investigate' && this.hurry) ? 1 : 0;
      this.alertW = (this.alertW || 0) + (alertW - (this.alertW || 0)) * Math.min(1, dt * 4);
      this.gropeW = (this.gropeW || 0) + ((blind ? 1 : 0) - (this.gropeW || 0)) * Math.min(1, dt * 3);
      this.model.animate(dt, v, airborne, { alert: this.alertW, startle: Math.min(1, this.startle * 3), scan: this.scanW * (1 - this.gropeW), grope: this.gropeW, lean: 0, spin: floating ? 1 : 0 });
      // footsteps for the audio: one per half stride
      const ph = Math.floor(this.model.phase / Math.PI);
      if (ph !== this.stepPh && v > 0.5) ctx.onGuardStep?.(this, v);
      this.stepPh = ph;
    }
    else this.pivot.position.y = 1.72 + Math.sin(this.t * 1.5) * 0.05;
    this.syncBody();

    // clip the vision cone where the guard's gaze meets a wall, so light never bleeds through into the next room
    _H.set(p.x, this.offset + 1.72 + this.eyeLocal, p.z); _f.set(-Math.sin(this.lookYaw), 0, -Math.cos(this.lookYaw));
    const wallT = this.physics.castRay(_H, _f, this.range, this.collider);
    const targetLen = Math.max(0.12, Math.min(1, ((wallT ?? this.range) + 0.4) / this.range));
    this.coneLen = this.coneLen === undefined ? targetLen : this.coneLen + (targetLen - this.coneLen) * Math.min(1, dt * 12);
    this.cone.scale.setScalar(this.coneLen);

    // what the HUD shows over this guard's head: 2 '!' hunting you, 1 '?' suspicious, 0 nothing
    this.mark = this.ko > 0 || this.down > 0 ? 0 : blind ? (this.mode === 'investigate' && this.mobile ? 1 : 0) : (this.mode === 'chase' || (!this.mobile && this.seen >= 1)) ? 2 : (this.seen > 0.02 || (this.mode === 'investigate' && (this.suspicious || this.hurry))) ? 1 : 0;
    // visuals
    const alarmed = this.mode === 'chase' ? 1 : this.seen;
    this.eye.material.color.copy(blind ? DARK : CYAN).lerp(RED, blind ? 0 : alarmed);
    if (blind !== this._blindVis) { this._blindVis = blind; this.model.setBlind?.(blind); }
    this.coneMat.color.copy(CYAN).lerp(RED, alarmed);
    this.coneMat.opacity = (0.065 + 0.2 * alarmed) * this.vis;
    return caught;
  }

  /** a sound at `pos` reached this guard. Sighted guards turn and check it out; blind ones grope toward it. */
  hear(pos, ctx) {
    if (this.ko > 0 || this.down > 0 || this.mode === 'chase' || ctx.time - (this.heardT ?? -9) < 1.2) return;
    this.heardT = ctx.time;
    if (!this.mobile) { if (!this.obj.blind) { this.seen = Math.max(this.seen, 0.15); this.lastKnown.copy(pos); } return; }
    if (this.mode !== 'investigate') { this.pauseT = 0.45; ctx.onSuspect?.(this); }
    this.lastKnown.copy(pos); this.setInvestigate(pos, this.obj.blind); this.suspicious = true;
    this.bark(this.obj.blind ? ['Who\u2019s there?!', 'I hear you…', 'Show yourself!'] : ['What was that noise?', 'Footsteps?', 'Someone there?']);
  }

  bark(lines) { if (this.barkT > 0.6 && this.barkPri) return; this.barkText = lines[Math.floor(Math.random() * lines.length)]; this.barkT = 2.2; Guard.onBark?.(this, this.barkText); }

  updateDown(dt, ctx) {
    this.t += dt; this.barkT = Math.max(0, this.barkT - dt);
    if (this.down > 0) {
      this.down -= dt;
      if (this.down <= 0) { // back on its feet: furious and alert
        this.collider.setEnabled(true); this.seen = 0.45; this.setInvestigate(ctx.player.pos, true);
        this.bark(['Who did that?!', 'Right. That\u2019s it.', 'You\u2019ll pay for that!']);
      }
    }
    this.downW += ((this.down > 0 ? 1 : 0) - this.downW) * Math.min(1, dt * (this.down > 0 ? 7 : 3));
    if (this.downW < 0.01) this.downW = 0;
    this.offset = 0;
    this.model.root.rotation.order = 'YXZ';
    this.model.root.rotation.x = this.downW * Math.PI / 2 * 0.97;
    this.model.root.position.y = this.downW * 0.17;
    this.model.animate?.(dt, 0, false, { startle: this.downW * 0.6 });
    this.vis += (0 - this.vis) * Math.min(1, dt * 8); this.cone.visible = this.vis > 0.02;
    this.coneMat.opacity = 0.065 * this.vis;
    this.mark = 0; this.seeing = false;
    this.syncBody();
    return false;
  }

  nearestWp() {
    let best = 0, bd = Infinity;
    this.waypoints.forEach((w, i) => { const d = w.distanceToSquared(this.group.position); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  get alarmed() { return this.mode === 'chase' && this.ko <= 0 && !(this.down > 0) && !this.obj.blind && Math.abs(this.offset) <= 0.05; }
}

/** Shared alarm: raised when anyone is spotted; every sighted guard heads for the last known position. */
export const alarm = { t: 0, pos: new THREE.Vector3(), room: 0 };

/** Update all guards; returns { caught, alarmed }. */
export function updateGuards(guards, dt, ctx, hud) {
  ctx.alarm = alarm;
  if (!ctx.raiseAlarm) ctx.raiseAlarm = (pos) => { alarm.t = 14; alarm.pos.copy(pos); alarm.room = ctx.roomOf ? ctx.roomOf(pos.z) : 0; };
  for (const g of guards) if (g.room === undefined) g.room = ctx.roomOf ? ctx.roomOf(g.start.z) : 0;
  let caught = false, chasing = false;
  for (const g of guards) {
    if (g.update(dt, ctx)) caught = true;
    if (g.alarmed || (!g.mobile && g.seen >= 1)) chasing = true;
  }
  if (alarm.t > 0 && !chasing) alarm.t -= dt;
  hud.alert(chasing);
  hud.alarm(alarm.t > 0);
  return { caught, alarmed: alarm.t > 0 };
}
