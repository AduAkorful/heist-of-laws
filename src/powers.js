import * as THREE from 'three';
import { MUT } from './mutations.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3();

/** Carries out the thief's mutations. `o` holds the game systems it needs (see main.js). */
export class Powers {
  constructor(o) {
    Object.assign(this, o);
    this.panes = [];
    this.ghosts = [];
    this.flashes = [];
    this.pounding = false;
    const R = this.physics.R;
    // glass panes: a small pool of fixed colliders + meshes
    this.paneMat = new THREE.MeshStandardMaterial({ color: 0xbfe9ff, emissive: 0x2a6f8f, emissiveIntensity: 0.7, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false });
    this.paneEdge = new THREE.MeshBasicMaterial({ color: 0xffe7a8 });
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 1.8), this.paneMat));
      const e = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.03, 1.86), this.paneEdge); e.position.y = -0.04; e.scale.set(1, 1, 1); g.add(e);
      g.visible = false; this.scene.add(g);
      const body = this.physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
      const col = this.physics.world.createCollider(R.ColliderDesc.cuboid(0.9, 0.04, 0.9), body);
      col.setEnabled(false);
      this.panes.push({ g, body, col, t: 0 });
    }
    // blink afterimages
    this.ghostMat = new THREE.MeshBasicMaterial({ color: 0xffc247, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 1.0, 4, 10), this.ghostMat.clone());
      m.visible = false; this.scene.add(m); this.ghosts.push({ m, t: 1 });
    }
    // flare flashes
    this.flashLight = new THREE.PointLight(0xffffff, 0, 26, 2); this.scene.add(this.flashLight);
    this.flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }));
    this.scene.add(this.flashMesh); this.flashT = 1;
  }

  /** fire mutation `id`; returns true if it was used */
  fire(id) {
    const P = this.player, m = MUT[id];
    switch (id) {
      case 'pound':
        if (P.grounded) { P.vy = 7.5; P.grounded = false; }
        this.pounding = true; this.poundArm = 0.12;
        this.sfx.tone({ f: 260, f2: 90, dur: 0.35, vol: 0.12, type: 'sawtooth' });
        return true;
      case 'glide': P.glide = m.dur; return true;
      case 'flip': P.setFlip(m.dur); this.sfx.tone({ f: 180, f2: 620, dur: 0.6, vol: 0.12, type: 'triangle' }); return true;
      case 'moon': P.power[0] = Math.max(P.power[0], m.dur); return true;
      case 'phase': P.power[1] = Math.max(P.power[1], m.dur); return true;
      case 'unseen': P.power[2] = Math.max(P.power[2], m.dur); return true;
      case 'xray': P.xray = m.dur; this.xrayOn(true); return true;
      case 'blink': return this.blink();
      case 'glass': return this.glass();
      case 'flare': return this.flare();
    }
    return false;
  }

  blink() {
    const P = this.player;
    this.cam.forward(_d); _d.y = 0; _d.normalize();
    const from = _o.copy(P.pos);
    // stopped only by the vault's shell (unlawful walls), never by lawful ones
    const ray = new this.physics.R.Ray({ x: from.x, y: from.y + 0.2, z: from.z }, { x: _d.x, y: 0, z: _d.z });
    const hit = this.physics.world.castRay(ray, 4.6, true, this.physics.R.QueryFilterFlags.EXCLUDE_SENSORS | this.physics.R.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, P.collider, undefined, (c) => !P.phaseHandles.has(c.handle));
    let dist = hit ? Math.max(0, (hit.timeOfImpact ?? hit.toi) - 0.45) : 4.5;
    // don't end inside a lawful wall: step back until clear
    const to = new THREE.Vector3();
    for (; dist > 0.3; dist -= 0.25) {
      to.copy(from).addScaledVector(_d, dist);
      const save = P.pos.clone(); P.pos.copy(to);
      const stuck = P.phaseBoxes.some((b) => P.inside(b.collider));
      P.pos.copy(save);
      if (!stuck) break;
    }
    if (dist <= 0.3) { this.hud.toast('Nowhere to blink to'); return false; }
    this.ghost(from);
    P.teleport(to.setY(from.y)); P.vy = Math.max(P.vy, 0);
    this.cam.current.addScaledVector(_d, dist * 0.6);
    this.noise(from, 5.5); // the glitch crackles where you were
    this.sfx.noise({ dur: 0.25, vol: 0.14, hp: 900, lp: 9000, sweep: 400 }); this.sfx.tone({ f: 900, f2: 200, dur: 0.18, vol: 0.08, type: 'square' });
    this.fx.burst(from.clone().setY(from.y + 0.2), 1, 26); this.fx.burst(to.clone().setY(to.y + 0.2), 1, 16);
    return true;
  }

  ghost(at) {
    const g = this.ghosts.reduce((a, b) => (b.t > a.t ? b : a));
    g.t = 0; g.m.position.copy(at); g.m.visible = true;
  }

  glass() {
    const P = this.player;
    const p = this.panes.reduce((a, b) => (b.t < a.t ? b : a));
    this.cam.forward(_d); _d.y = 0; _d.normalize();
    const foot = P.pos.y - 0.8;
    if (P.grounded) _v.set(P.pos.x + _d.x * 1.5, foot + 1.15, P.pos.z + _d.z * 1.5); // a step up, ahead of you
    else { _v.set(P.pos.x + _d.x * 0.3, foot - 0.06, P.pos.z + _d.z * 0.3); P.vy = Math.max(P.vy, 0); } // under your feet
    p.t = 4; p.g.position.copy(_v); p.g.rotation.y = Math.atan2(_d.x, _d.z); p.g.visible = true; p.g.scale.setScalar(0.2);
    p.body.setTranslation(_v, true); p.body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.g.rotation.y), true);
    p.col.setEnabled(true);
    this.sfx.tone({ f: 1400, f2: 2100, dur: 0.25, vol: 0.07, type: 'sine' }); this.sfx.tone({ f: 2800, dur: 0.4, vol: 0.03 });
    return true;
  }

  flare() {
    const P = this.player, camera = this.camera;
    camera.getWorldDirection(_d);
    const hit = this.physics.castRay(camera.position, _d, 22, P.collider);
    const at = new THREE.Vector3().copy(camera.position).addScaledVector(_d, Math.max(2, (hit ?? 16) - 0.4));
    this.flashT = 0; this.flashMesh.position.copy(at); this.flashLight.position.copy(at);
    this.sfx.noise({ dur: 0.5, vol: 0.2, hp: 1500, lp: 12000, sweep: 2000 }); this.sfx.tone({ f: 1760, f2: 440, dur: 0.6, vol: 0.08 });
    let dazzled = 0;
    for (const g of this.world.guards) {
      if (g.ko > 0 || g.down > 0 || g.obj.blind) continue;
      const gp = g.group.position, d = Math.hypot(gp.x - at.x, gp.z - at.z);
      if (d > 16) continue;
      if (d < 9 && g.sees(at, 0.35)) { g.dazzle = 4.5; dazzled++; g.bark(['Aargh! My eyes!', 'Too bright!']); }
      else if (g.mobile) { g.setInvestigate(at, true); g.suspicious = true; g.bark(['What was that light?', 'Over there!']); }
    }
    if (dazzled) this.style(dazzled > 1 ? `Dazzle ×${dazzled}` : 'Dazzle', 150 * dazzled);
    this.noise(at, 12);
    return true;
  }

  /** second sight: guards are drawn on top of everything */
  xrayOn(on) {
    if (on && !this.xrayMeshes) {
      this.xrayMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
      this.xrayMeshes = [];
      for (const g of this.world.guards) for (const m of g.model.bodyMeshes) {
        let x;
        if (m.isSkinnedMesh) { x = new THREE.SkinnedMesh(m.geometry, this.xrayMat); x.bind(m.skeleton, m.bindMatrix); }
        else x = new THREE.Mesh(m.geometry, this.xrayMat);
        x.renderOrder = 10; x.frustumCulled = false; m.parent.add(x); x.position.copy(m.position); x.quaternion.copy(m.quaternion);
        this.xrayMeshes.push(x);
      }
    }
    this.xrayMeshes?.forEach((x) => (x.visible = on));
    for (const g of this.world.guards) { g.coneMat.depthTest = !on; }
  }

  update(dt) {
    const P = this.player;
    // ground-pound: slam on the way down, shockwave on landing
    if (this.pounding) {
      this.poundArm -= dt;
      if (!P.grounded && this.poundArm <= 0) P.vy = Math.min(P.vy, -28);
      if (P.grounded && this.poundArm <= 0) {
        this.pounding = false;
        this.noise(P.pos, 12); this.cam.shake = Math.max(this.cam.shake, 0.8);
        this.sfx.thud(); this.sfx.tone({ f: 55, f2: 30, dur: 0.6, vol: 0.35 });
        this.fx.burst(P.pos.clone().setY(P.pos.y - 0.6), 0, 40);
        let flat = 0;
        for (const g of this.world.guards) {
          const gp = g.group.position;
          if (g.mobile && g.ko <= 0 && !(g.down > 0) && Math.hypot(gp.x - P.pos.x, gp.z - P.pos.z) < 3.4 && Math.abs(g.offset - (P.pos.y - 0.8)) < 1.6) { g.knockDown(9, this.ctx, 'Ground-pound'); flat++; }
        }
        for (const o of this.world.lawObjects) {
          if (!o.body || !o.body.isDynamic()) continue;
          const t = o.body.translation(), d = Math.hypot(t.x - P.pos.x, t.z - P.pos.z);
          if (d < 4.5) { o.body.wakeUp(); o.body.applyImpulse({ x: (t.x - P.pos.x) / d * 10, y: 28 * (1 - d / 4.5) * o.body.mass() / 12, z: (t.z - P.pos.z) / d * 10 }, true); }
        }
      }
    }
    // glass panes: grow in, then shatter
    for (const p of this.panes) {
      if (p.t <= 0) continue;
      p.t -= dt;
      p.g.scale.setScalar(Math.min(1, p.g.scale.x + dt * 8));
      this.paneMat.opacity = 0.42;
      if (p.t < 0.6) p.g.position.y += Math.sin(p.t * 90) * 0.004; // trembles before it goes
      if (p.t <= 0) {
        p.g.visible = false; p.col.setEnabled(false); p.body.setTranslation({ x: 0, y: -50, z: 0 }, true);
        this.noise(p.g.position, 7); this.fx.burst(p.g.position, 1, 30);
        this.sfx.noise({ dur: 0.35, vol: 0.16, hp: 2500, lp: 12000 }); [2600, 3300, 4100].forEach((f, i) => this.sfx.tone({ f, dur: 0.15, vol: 0.03, delay: i * 0.03 }));
      }
    }
    for (const g of this.ghosts) {
      if (g.t >= 1) { g.m.visible = false; continue; }
      g.t = Math.min(1, g.t + dt * 0.6); g.m.material.opacity = (1 - g.t) * 0.55 * (0.7 + 0.3 * Math.sin(g.t * 80));
    }
    if (this.flashT < 1) {
      this.flashT = Math.min(1, this.flashT + dt * 1.8);
      const k = 1 - this.flashT;
      this.flashLight.intensity = 260 * k * k; this.flashMesh.material.opacity = k; this.flashMesh.scale.setScalar(1 + this.flashT * 3);
    } else { this.flashLight.intensity = 0; this.flashMesh.material.opacity = 0; }
    if (P.xray > 0) { P.xray -= dt; if (P.xray <= 0) this.xrayOn(false); }
  }

  reset() {
    this.pounding = false;
    for (const p of this.panes) { p.t = 0; p.g.visible = false; p.col.setEnabled(false); p.body.setTranslation({ x: 0, y: -50, z: 0 }, true); }
    if (this.player.xray > 0) { this.player.xray = 0; this.xrayOn(false); }
  }
}
