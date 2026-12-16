import { KEEL } from './rooms/abyss.js';
import * as THREE from 'three';
import { POWERS } from './mutations.js';
import { atmo } from './atmosphere.js';
import { buildMoth } from './characters.js';

const V3 = THREE.Vector3, _v = new V3(), _d = new V3(), _f = new V3(), _r = new V3(), clamp = THREE.MathUtils.clamp, UP = { x: 0, y: -1, z: 0 };
const HOLE_R = 9, WALK = 5.4;

/** Carries out what stolen laws do. `o` holds the game systems it needs (see main.js). */
export class Powers {
  constructor(o) {
    Object.assign(this, o);
    this.t = {}; for (const k in POWERS) this.t[k] = 0; // seconds left of each
    this.ahead = { pos: new V3(), slippery: true, speed: 0 }; this.host = null; this.pull = new V3(); this.let = false;
    const glow = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    // the black hole: nothing at all, with light going round it
    const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128);
    for (let i = 0; i < 900; i++) { const r = 44 + Math.random() ** 1.8 * 80, a = Math.random() * 6.3, w = 0.15 + Math.random() * 0.9; x.strokeStyle = `rgba(255,255,255,${(0.34 * (1 - (r - 44) / 84)).toFixed(3)})`; x.lineWidth = 0.6 + Math.random() * 1.8; x.beginPath(); x.arc(0, 0, r, a, a + w); x.stroke(); }
    const swirl = new THREE.CanvasTexture(c), disc = (s, hex, k) => { const m = glow(hex, k); m.map = swirl; return new THREE.Mesh(new THREE.PlaneGeometry(s, s), m); };
    this.hole = new THREE.Group(); this.holeIn = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16), new THREE.MeshBasicMaterial({ color: 0, fog: false }));
    this.discs = [disc(4.2, 0xa06bff, 2.2), disc(3.2, 0xffc860, 2.6), disc(2.35, 0xffffff, 3)]; this.discs.forEach((d, i) => { d.renderOrder = 4 + i; this.hole.add(d); }); this.hole.add(this.holeIn);
    this.hole.visible = false; this.scene.add(this.hole);
    // the double: the same figure, made of light
    this.twin = buildMoth({ glowMat: new THREE.MeshBasicMaterial({ color: 0xb98cff }) }); this.decoy = { t: 0, pos: new V3(), vel: new V3(), speed: 0, slippery: false, room: 0 };
    this.twinG = new THREE.Group(); this.twinG.add(this.twin.root); this.twinG.visible = false; this.scene.add(this.twinG); this.twin.meshes.forEach((m) => { if (m.material.userData.fades) m.material.opacity = 0.8; });
    this.ctx.decoy = this.decoy; this.sum = { flip: 0, dark: 0, still: 0 };
  }
  get frozen() { return this.t.still > 0; }
  /** for the bars on screen */
  list() { return Object.keys(POWERS).map((k) => ({ name: POWERS[k].name, law: POWERS[k].laws[0], v: k === 'flip' ? this.player.flip : this.t[k] })); }

  /** returns '' if it worked, otherwise why not */
  fire(id) {
    const P = this.player, secs = POWERS[id].secs, ctx = this.ctx;
    if (P.zeroG) return 'Laws mean nothing out here';
    if (this.host) return 'One body at a time';
    if (id === 'flip') { if (P.mantle) P.mantle = null; P.resetMoves(); P.setFlip(secs); this.under(P); this.t.flip = secs; this.lift(true); this.sfx.take(0); this.sfx.rumble(); this.cam.shake = Math.max(this.cam.shake, 0.5); }
    else if (id === 'possess') { const g = this.aimed(); if (!g) return 'Look at a keeper to possess it'; if (!g.mobile) return 'A sentinel is bolted down. Pick one with legs'; this.enter(g, secs); }
    else if (id === 'dark') { this.t.dark = secs; P.power[2] = secs; this.sfx.snap(); this.sfx.plunge(); this.glowThrough(true); for (const g of this.world.guards) if (g.room === ctx.roomOf(P.pos.z)) { g.seen = 0; if (g.mode === 'chase' || g.mode === 'block') g.go('patrol'); } }
    else if (id === 'hole') { this.open(); this.t.hole = secs; }
    else if (id === 'still') { this.t.still = secs; this.freeze(true); this.sfx.lens(); this.sfx.crack(); P.push.set(0, 0, 0); }
    else if (id === 'decoy') this.send(secs);
    ctx.powerRoom = ctx.roomOf(P.pos.z); return '';
  }

  /* ---- gravity: the room turns over ---- */
  /** out over the abyss, off the edge: the turn swings you in under the stone, feet to its belly */
  under(P) {
    const p = P.pos; if (this.ctx.roomOf(p.z) !== 2 || p.y > -0.6 || p.y < -18) return;
    const wide = p.z > KEEL.z0 - 0.4, z = Math.min(Math.max(p.z, KEEL.z1 + 0.8), -4.9), w = wide ? 4.8 : KEEL.half - 0.7, x = Math.max(-w, Math.min(w, p.x)), to = new V3(x, KEEL.y - 0.84, z), far = p.distanceTo(to); if (far > 13) return;
    const dir = P.vel.clone().setY(0); if (dir.length() < 1) dir.set(0, 0, -1); dir.normalize(); P.mantle = { t: 0, from: p.clone(), to, dir, v: 5, secs: 0.25 + far * 0.03 };
  }
  lift(on) { // crates go with it
    const room = this.ctx.roomOf(this.player.pos.z);
    for (const o of this.world.lawObjects) { if (!o.body?.isDynamic()) continue; if (on && this.ctx.roomOf(o.body.translation().z) === room) { o.body.wakeUp(); o.body.setGravityScale(-1, true); o.body.setLinearDamping(0.05); o.upended = true; } else if (!on && o.upended) { o.upended = false; o.applyPhysics(); o.body.wakeUp(); } }
  }

  /* ---- solidity: wear a keeper ---- */
  aimed() {
    const t = this.laws?.target; if (t?.guard && t.guard.ko <= 0) return t.guard;
    this.camera.getWorldDirection(_d); let best = null, bk = 0.9;
    for (const g of this.world.guards) {
      if (g.ko > 0 || !g.mobile) continue; _v.copy(g.group.position).setY(g.offset + 1.3).sub(this.camera.position); const r = _v.length(), k = _v.divideScalar(r).dot(_d); if (k < bk || r > 20 || g.group.position.distanceTo(this.player.pos) > 16) continue;
      const s = this.laws?.cam?.skip(_v) ?? 0, h = this.physics.castRayCollider(this.camera.position.clone().addScaledVector(_v, s), _v, r - s, this.player.collider, true); if (h && h.toi < r - s - 0.8 && h.collider.handle !== g.collider.handle) continue; bk = k; best = g;
    }
    return best;
  }
  enter(g, secs) {
    const P = this.player; this.moths.burst(P.pos, 70, { vx: (g.group.position.x - P.pos.x) * 2.2, vz: (g.group.position.z - P.pos.z) * 2.2, vy: 1, spread: 3, life: 0.7, size: 0.12 });
    if (P.flip > 0) { P.resetPowers(); this.t.flip = 0; this.lift(false); } P.resetMoves(); P.vel.set(0, 0, 0); P.vy = 0; P.flow = 0;
    if (g.glass) this.laws.restore(g.obj, 1);
    g.down = 0; g.downW = 0; g.collider.setEnabled(true); g.act = null; g.dazzle = 0; g.rage = 0; g.tumble = 0; g.pop = 0; g.push.set(0, 0, 0); g.seen = 0; g.mode = 'patrol'; g.mark = 0; g.puppet = true; g.specialCool = g.lungeCool = 0; g.model.root.rotation.set(0, 0, 0); g.model.root.position.y = 0; g.model.root.scale.setScalar(1);
    this.host = P.host = g; this.t.possess = secs; this.safe = (this.safe || new V3()).copy(P.pos); P.visual.visible = false; P.scarf.mesh.visible = false; P.collider.setEnabled(false);
    this.sfx.dash(); this.sfx.form(); g.bark(['Hrk—!', 'What— no—', 'Get OUT of my—']);
  }
  leave(thrown = false) {
    const g = this.host, P = this.player; if (!g) return; this.let = true; this.host = P.host = null; this.t.possess = 0; g.puppet = false; g.act = null; g.model.root.scale.setScalar(1);
    P.visual.visible = true; P.scarf.mesh.visible = true; P.collider.setEnabled(true); const at = _v.copy(thrown ? this.safe : g.group.position); if (!thrown) at.y = g.offset + 0.85;
    if (!thrown) for (const a of [0, 0.8, -0.8, 1.6, -1.6, 3.1]) { const yaw = this.cam.yaw + a, d = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) }, w = this.physics.castRayCollider(at, d, 1.7, g.collider, true), fl = this.physics.castRay({ x: at.x + d.x * 1.2, y: at.y, z: at.z + d.z * 1.2 }, UP, 3, g.collider); if (!w && fl != null) { at.x += d.x * 1.2; at.z += d.z * 1.2; break; } }
    P.teleport(at.clone()); P.vy = thrown ? 0 : 6; if (!thrown) { P.vel.set(-Math.sin(this.cam.yaw) * 6, 0, -Math.cos(this.cam.yaw) * 6); P.flipT = 0.5; }
    g.room = this.ctx.roomOf(g.group.position.z); if (g.ko <= 0) { g.wp = g.nearestWp(); g.knockDown(6, this.ctx, 'Left it on the floor'); }
    this.ctx.grace = Math.max(this.ctx.grace || 0, 1); this.sfx.form(); this.moths.burst(P.pos, 50, { spread: 4, life: 0.8, vy: 2 });
  }
  /** one step inside somebody else */
  drive(dt, input) {
    const g = this.host, P = this.player, ctx = this.ctx, p = g.group.position, cam = this.cam;
    if (input.hit('KeyF') || input.hit('Space') || this.t.possess <= 0 || g.down > 0) return this.leave();
    g.t += dt; g.specialCool = Math.max(0, g.specialCool - dt); g.barkT = Math.max(0, g.barkT - dt); cam.forward(_f); cam.right(_r);
    const f = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0), r = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0); _v.set(0, 0, 0).addScaledVector(_f, f).addScaledVector(_r, r); const go = _v.lengthSq() > 0; if (go) _v.normalize();
    this.ahead.pos.set(p.x + _f.x * 6, g.offset + 0.8, p.z + _f.z * 6);
    if (!g.act && g.offset <= 0.05) {
      if (input.hit('Mouse0')) g.commit('swing');
      else if ((input.hit('ShiftLeft') || input.hit('ShiftRight')) && g.specialCool <= 0) { g.facing = cam.yaw; if (g.kind === 'warden') { g.commit('charge'); g.actT = 0.35; ctx.onChargeWind(g); } else { g.commit('lunge'); g.actT = 0.2; g.specialCool = 1.2; ctx.onWind(g); } }
    }
    let moved = 0;
    if (g.act) { const a = g.act; [moved] = g.acting(dt, ctx, this.ahead); if (a === 'charge' && g.act !== 'charge') g.specialCool = 1.5; if (g.act === 'stun' && g.actT > 0.8) g.act = null; }
    else { g.spd += ((go ? WALK : 0) - g.spd) * (1 - Math.exp(-dt * 8)); if (go) this.way = { x: _v.x, z: _v.z }; if (g.spd > 0.05 && this.way) { moved = g.shove(this.way.x * g.spd * dt, this.way.z * g.spd * dt, ctx); if (go) g.face(p.x + _v.x, p.z + _v.z, dt, 11); } }
    g.lookYaw += Math.atan2(Math.sin(cam.yaw - g.lookYaw), Math.cos(cam.yaw - g.lookYaw)) * Math.min(1, dt * 9);
    if (g.offset <= 0.05 && g.offset > -0.05) this.safe.set(p.x - _v.x, 0.85, p.z - _v.z);
    g.vis += (0.5 - g.vis) * Math.min(1, dt * 5); g.cone.visible = true; g.show(dt, ctx, moved, false, false, false); g.mark = 0;
    if (g.hang(dt, ctx, false, false) || g.ko > 0) return this.leave(true);
    P.pos.set(p.x, g.offset + 0.82, p.z); P._pp.copy(P.pos); P.speed = moved / Math.max(dt, 1e-4); P.vel.set(0, 0, 0); P.vy = 0; P.grounded = true; P.sneaking = false; P.events.length = 0; P.facing = g.facing;
    P.body.setTranslation(P.pos, true); P.body.setNextKinematicTranslation(P.pos); P.sync();
  }

  /* ---- sight: lights out, and every keeper glows through the dark ---- */
  glowThrough(on) {
    if (on && !this.shine) {
      this.shine = []; const mat = new THREE.MeshBasicMaterial({ color: 0x2aa8c8, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      for (const g of this.world.guards) for (const m of g.model.bodyMeshes) {
        let x; if (m.isSkinnedMesh) { x = new THREE.SkinnedMesh(m.geometry, mat); x.bind(m.skeleton, m.bindMatrix); } else x = new THREE.Mesh(m.geometry, mat);
        x.raycast = () => {}; x.renderOrder = 10; x.frustumCulled = false; x.position.copy(m.position); x.quaternion.copy(m.quaternion); x.scale.copy(m.scale); m.parent.add(x); this.shine.push(x);
      }
    }
    this.shine?.forEach((x) => (x.visible = on));
  }

  /* ---- gravity + solidity ---- */
  open() {
    this.camera.getWorldDirection(_d); const P = this.player, from = _v.copy(P.pos); from.y += 0.5; const h = this.physics.castRayCollider(from, _d, 12, P.collider, true);
    const at = this.hole.position.copy(from).addScaledVector(_d, clamp((h ? h.toi : 12) - 0.9, 0, 9)); if (at.distanceTo(P.pos) < 2.6) at.copy(P.pos).y += 3.2;
    // Keep a close cast overhead, including on the Giant's upper ledges.
    at.y = clamp(at.y, P.pos.y + 0.7, P.top - 1);
    this.hole.visible = true;
    this.hole.scale.setScalar(0.01);
    this.eaten = this.tug = 0;
    this.sfx.roar(0.7); this.sfx.rumble(); this.fx.burst(at, 0, 40);
  }
  suck(dt) {
    const at = this.hole.position, left = this.t.hole, age = POWERS.hole.secs - left, k = Math.min(1, age * 2.2) * (left < 0.35 ? Math.max(0.01, left / 0.35) : 1), P = this.player, ctx = this.ctx;
    this.hole.scale.setScalar(Math.max(0.01, k * (1 + Math.sin(age * 9) * 0.04))); this.hole.quaternion.copy(this.camera.quaternion); const close = clamp((this.camera.position.distanceTo(at) - 1.5) / 4, 0.08, 1); this.discs.forEach((d, i) => { d.rotation.z -= dt * (2 + i * 1.7); d.material.opacity = close * 0.8; });
    if ((this.tug -= dt) <= 0) { this.tug = 0.45; this.post.ripple(at, -0.022); this.cam.shake = Math.max(this.cam.shake, 0.22); }
    for (let i = 0; i < 2; i++) { const a = Math.random() * 6.283, e = Math.random() * 2 - 1, r = 2.5 + Math.random() * 4, x = Math.cos(a) * r, y = e * r * 0.6, z = Math.sin(a) * r; this.fx.emit({ x: at.x + x, y: at.y + y, z: at.z + z }, Math.random() < 0.6 ? 0 : 1, -x * 1.9 - z * 1.1, -y * 2.2, -z * 1.9 + x * 1.1, 0.16, 0.6, 0); }
    for (const g of this.world.guards) {
      if (g.ko > 0) continue; const p = g.group.position, dx = at.x - p.x, dz = at.z - p.z, d = Math.hypot(dx, dz, Math.max(0, Math.abs(at.y - g.offset - 1.2) - 2.5)); if (d > HOLE_R) continue;
      if (!g.mobile) { g.dazzle = Math.max(g.dazzle, 0.5); continue; }
      const s = (3 + (1 - d / HOLE_R) * 10) * k; g.act = null; g.seen = 0; g.push.set(dx / (d || 1) * s, 0, dz / (d || 1) * s); if (g.barkT <= 0) g.bark(['It’s PULLING me!', 'No no no no—', 'Hold on to something!']);
      if (d < 0.95) { this.eaten++; _v.copy(p).setY(g.offset + 1.2); this.fx.burst(_v, 0, 40); this.fx.burst(_v, 1, 20); g.dropKO(20); this.sfx.slam(1); this.cam.shake = 1; this.style(this.eaten > 1 ? `Swallowed ×${this.eaten}` : 'Swallowed whole', 350); }
    }
    for (const o of this.world.lawObjects) { if (!o.body?.isDynamic()) continue; const c = o.body.translation(), x = at.x - c.x, y = at.y - c.y, z = at.z - c.z, d = Math.hypot(x, y, z); if (d > HOLE_R || d < 0.01) continue; o.body.wakeUp(); const v = o.body.linvel(), s = 9, m = 1 - Math.exp(-dt * 4), w = d > 2 ? 1 : -0.4; o.body.setLinvel({ x: v.x + ((x / d * w - z / d * 0.8) * s - v.x) * m, y: v.y + (y / d * w * s - v.y) * m, z: v.z + ((z / d * w + x / d * 0.8) * s - v.z) * m }, true); }
    const x = at.x - P.pos.x, z = at.z - P.pos.z, d = Math.hypot(x, z, at.y - P.pos.y); if (!this.host && d < HOLE_R && d > 0.6) { const s = (1 - d / HOLE_R) * 5 * k; this.pull.set(x / d * s, 0, z / d * s); }
    const T = ctx.threats; if (T && ctx.powerRoom === 0 && at.z > -4) T.stun = Math.max(T.stun, 0.4);
  }
  close() {
    const at = this.hole.position; this.hole.visible = false; this.tug = this.eaten = 0; this.fx.burst(at, 1, 60); this.fx.burst(at, 0, 50); this.sfx.slam(1.1); this.sfx.shatter(); this.cam.shake = 1; this.post.ripple(at, 0.06); this.noise(_v.copy(at).setY(0.8), 12);
    for (const o of this.world.lawObjects) { if (!o.body?.isDynamic()) continue; const c = o.body.translation(), x = c.x - at.x, y = c.y - at.y, z = c.z - at.z, d = Math.hypot(x, y, z) || 1; if (d < 5) o.body.setLinvel({ x: x / d * 8, y: Math.max(1, y / d * 8), z: z / d * 8 }, true); }
  }

  /* ---- solidity + sight ---- */
  freeze(on) {
    for (const o of this.world.lawObjects) { if (!o.body?.isDynamic()) continue;
      if (on) { const v = o.body.linvel(); o.was = { x: v.x, y: v.y, z: v.z }; o.body.setLinvel({ x: 0, y: 0, z: 0 }, true); o.body.setAngvel({ x: 0, y: 0, z: 0 }, true); o.body.setGravityScale(0, true); o.body.setLinearDamping(60); o.body.setAngularDamping(60); }
      else if (o.was) { o.body.setAngularDamping(0.5); o.body.setLinearDamping(0.05); o.body.setGravityScale(1, true); o.applyPhysics(); o.body.wakeUp(); o.body.setLinvel(o.was, true); o.was = null; } }
  }

  /* ---- gravity + sight ---- */
  send(secs) {
    const D = this.decoy, P = this.player; this.cam.forward(_d); D.pos.copy(P.pos); const h = this.physics.castRay(P.pos, UP, 12, P.collider); if (h != null) D.pos.y = P.pos.y - h + 0.8; D.vel.copy(_d).multiplyScalar(6.4); D.t = this.t.decoy = secs; D.speed = 6.4; this.twinG.visible = true; this.ctx.grace = Math.max(this.ctx.grace || 0, 0.6);
    this.sfx.form(); this.sfx.wings(); this.moths.burst(D.pos, 60, { vx: D.vel.x, vz: D.vel.z, spread: 3.5, life: 0.8 }); for (const g of this.world.guards) if (g.mode === 'chase') g.lastKnown.copy(D.pos);
  }
  twinRun(dt) {
    const D = this.decoy, p = D.pos, open = (a) => { const l = Math.hypot(D.vel.x, D.vel.z), c = Math.cos(a), s = Math.sin(a), x = (D.vel.x * c + D.vel.z * s) / l, z = (D.vel.z * c - D.vel.x * s) / l; if (this.physics.castRayCollider(p, { x, y: 0, z }, 1.5, this.player.collider, true)) return 0; const f = this.physics.castRay({ x: p.x + x * 0.9, y: p.y, z: p.z + z * 0.9 }, UP, 2, this.player.collider); return f != null && Math.abs(f - 0.8) < 0.5 ? [x * l, z * l] : 0; };
    let way = 0; for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) if ((way = open(a * (this.side || 1)))) { if (a > 1) this.side = -(this.side || 1); break; }
    if (way) { D.vel.x = way[0]; D.vel.z = way[1]; p.x += way[0] * dt; p.z += way[1] * dt; } else D.vel.applyAxisAngle(UP, 2 * dt);
    this.twinG.position.set(p.x, p.y - 0.8, p.z); const want = Math.atan2(-D.vel.x, -D.vel.z), dy = want - this.twinG.rotation.y; this.twinG.rotation.y += Math.atan2(Math.sin(dy), Math.cos(dy)) * Math.min(1, dt * 12);
    this.twin.animate(dt, way ? 6.4 : 0, false, { sweep: 0.6 }); this.twin.mutate(dt, { g: 2, s: 1, v: 1, unstable: false, xray: false, open: 0.4 });
    if (Math.random() < dt * 14) this.moths.burst(p, 1, { spread: 1.5, life: 0.6 });
  }
  /** the double is touched, or its time is up */
  vanish() { const D = this.decoy; if (D.t <= 0 && !this.twinG.visible) return; D.t = this.t.decoy = 0; this.twinG.visible = false; this.moths.burst(D.pos, 80, { spread: 5, life: 1, vy: 1.5 }); this.sfx.dash(); }

  update(dt) {
    const P = this.player, t = this.t, ctx = this.ctx; this.pull.set(0, 0, 0); if (t.dark > 0) P.power[2] = t.dark;
    for (const k in t) if (t[k] > 0 && k !== 'flip' && k !== 'possess') { t[k] = Math.max(0, t[k] - dt); if (t[k] === 0) { if (k === 'dark') this.glowThrough(false); else if (k === 'hole') this.close(); else if (k === 'still') { this.freeze(false); this.sfx.snap(); this.cam.shake = Math.max(this.cam.shake, 0.5); } else if (k === 'decoy') this.vanish(); } }
    if (t.possess > 0) t.possess = Math.max(0, t.possess - dt);
    if (t.flip > 0 && P.flip <= 0) { t.flip = 0; this.lift(false); this.sfx.rumble(); this.cam.shake = Math.max(this.cam.shake, 0.4); }
    if (t.hole > 0) this.suck(dt);
    if (t.decoy > 0) { this.decoy.t = t.decoy; this.twinRun(dt); }
    ctx.flip = P.flip; ctx.dark = t.dark; if (t.dark > 0 || t.flip > 0) { const r = ctx.roomOf(P.pos.z); if (r !== ctx.powerRoom) ctx.powerRoom = r; } // the dark goes where you go
    atmo.uDark.value += ((t.dark > 0 ? 1 : 0) - atmo.uDark.value) * Math.min(1, dt * (t.dark > 0 ? 9 : 3));
  }

  reset() {
    if (this.host) { const g = this.host; this.host = this.player.host = null; g.puppet = false; this.player.visual.visible = true; this.player.scarf.mesh.visible = true; this.player.collider.setEnabled(true); }
    if (this.t.still > 0) this.freeze(false); this.lift(false); this.glowThrough(false); this.hole.visible = false; this.pull.set(0, 0, 0); this.tug = this.eaten = 0; this.twinG.visible = false; this.decoy.t = 0; for (const k in this.t) this.t[k] = 0;
    this.ctx.flip = this.ctx.dark = 0; atmo.uDark.value = 0;
  }
}
