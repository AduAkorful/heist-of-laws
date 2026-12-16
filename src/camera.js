import * as THREE from 'three';
import { STONE } from './physics.js';

const V = () => new THREE.Vector3(), { clamp, smoothstep, lerp } = THREE.MathUtils;
const _t = V(), _f = V(), _r = V(), _a = V(), _c = V(), _p = V();
const _o = V(), soft = (rate, dt) => 1 - Math.exp(-dt * rate), NONE = { x: 0, y: 0, z: 0, w: 1 };
const UP = -1.3, LOW = -0.32;              // how far up you can look, and how low the arm itself may swing: past that only the lens tips up
const SKIN = 0.14, PROBE = 0.1;            // how far the lens stays off a surface; the same for the feeler at the shoulder
const ROOM = 2.6; // however tight it gets it never comes nearer than this: walls in between are cut away instead
const FEEL = [[0.2, 0.75], [-0.2, 0.75], [0.42, 0.4], [-0.42, 0.4]]; // feelers to either side: [turn, how much they count]

/* Over-the-shoulder camera on an arm. The mouse turns it and nothing else tilts or swings it, so the thief keeps the same
   place in the picture. When stone is in the way the arm gets shorter, and eases out again once there is room. Feelers to
   either side see a corner or a pillar coming, so it starts in before it has to. */
export class ThirdPersonCamera {
  constructor(camera, physics) {
    this.camera = camera; this.physics = physics;
    this.yaw = Math.PI; this.pitch = 0.2;
    this.distance = 5.2; this.minDist = 3; this.maxDist = 8; this.shoulder = 0.6; this.sens = 0.0022;
    this.focus = V(); this.fresh = true; // focus: the point we follow; fresh: jump straight to it next frame
    this.shake = 0; this.knock = 0; this.kt = 0; this.still = matchMedia('(prefers-reduced-motion:reduce)').matches; this.fov = camera.fov; this.baseFov = camera.fov; this.fovTarget = camera.fov; this.st = 0; this.idle = 0;
    this.arm = this.distance; this.side = this.shoulder; this.up = 0; this.hold = 0; this.through = 0; // through: 1 while it is still sliding in past something
    this.near = 1; // 1 = the thief is drawn in full, 0 = too close to draw
    const ball = (r) => new physics.R.Ball(r); this.ball = ball(SKIN); this.small = ball(PROBE); this.dot = ball(0.02);
    this.cuts = [0, 1].map(() => ({ n: V(), d: 1, k: 0, on: false })); this.seen = new Set(); this.flat = (c) => { const e = c.shape.halfExtents; return !!e && fixed(c) && c.collisionGroups() !== STONE && (e.y <= Math.min(e.x, e.z) && Math.min(e.x, e.z) > 0.7 || Math.min(e.x, e.y, e.z) > 1); }; // floors, ledges, the roof, solid rock: those it does stop at
    this.open = new Set(); this.openZ = -1e9; // walls the lens may stand behind: they are cut away from there
    const fixed = (c) => { if (this.out(c)) return false; const b = c.parent(); return !b || b.isFixed(); }; // crates, keepers and the thief never push it about
    this.still = fixed; this.shell = (c) => { const e = c.shape.halfExtents; if (!e || this.out(c) || c.parent() || c.collisionGroups() === STONE) return false; const big = Math.max(e.x, e.y, e.z); return big > 2.9 && e.x + e.y + e.z - big - Math.min(e.x, e.y, e.z) > 1.9; }; // the walls, floors and roof themselves
  }

  /** in the round room the lens may back out through the wall itself, and past the rocks on it */
  out(c) {
    if (!(this.focus.z < this.openZ)) return false; if (this.open.has(c.handle) || c.collisionGroups() === STONE) return true;
    const e = c.shape.halfExtents, t = c.translation(); return !(e && (t.y < 0.2 || t.y > 20 || e.z < 0.6 && e.x > 2.5 && e.y > 2.5)); // floor, roof and the two flat walls stay walls; the ledges melt
  }

  /** Unit forward direction on the ground plane the camera is facing. */
  forward(out = V()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = V()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  /** how far a ball can travel from o along d before it touches something (max if nothing) */
  reach(shape, o, d, max, pred = this.still) {
    if (max < 0.01) return Math.max(0, max);
    const hit = this.physics.world.castShape(o, NONE, d, shape, 0, max, false, this.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.ignore, undefined, pred);
    const t = hit ? Math.max(0, hit.time_of_impact ?? hit.toi) : max;
    return t < 0.02 && shape === this.ball ? Math.max(0, this.reach(this.dot, o, d, max + SKIN, pred) - SKIN) : t; // brushing a corner already: go by the middle of the lens
  }

  update(dt, input, target, ignore) {
    this.ignore = ignore;
    const on = (k) => (input.down(k) ? 1 : 0), mouse = input.dx || input.dy, gain = this.sens * (this.pad ? 1.5 : 1); this.yaw -= input.dx * gain; this.pitch += input.dy * gain * (this.flipW > 0.5 ? -1 : 1); /* on the ceiling the tilt is mirrored; the hand must not be */
    /* Many laptops switch the touchpad off while a key is down, so nobody there can run and look around at once. If the
       pointer never stirs while the thief is running, we take it that it can't: then the view steers with the thief. */
    if (on('KeyW') || on('KeyA') || on('KeyS') || on('KeyD')) { this.held = (this.held || 0) + dt; if (mouse && this.held > 0.6) { this.pad = false; this.still4 = 0; } else if ((this.still4 = (this.still4 || 0) + dt) > (this.sure ? 12 : 2.5)) this.pad = true; if (mouse && this.held > 0.6) this.sure = true; } else this.held = 0;
    const kx = on('ArrowLeft') - on('ArrowRight'), ky = on('ArrowDown') - on('ArrowUp'); this.kx = lerp(this.kx || 0, kx * 2.8, soft(kx ? 9 : 16, dt)); this.ky = lerp(this.ky || 0, ky * 1.9, soft(ky ? 9 : 16, dt)); this.yaw += this.kx * dt; this.pitch += this.ky * dt * (this.flipW > 0.5 ? -1 : 1);
    const goal = this.goalAt && on('KeyV') ? this.goalAt : null; // hold to look at what comes next
    if (goal) { const c = this.camera.position, dx = goal.x - c.x, dy = goal.y - c.y, dz = goal.z - c.z, a = Math.atan2(-dx, -dz) - this.yaw; this.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * soft(8, dt); this.pitch += (clamp(-Math.atan2(dy, Math.hypot(dx, dz)), UP, 0.9) - this.pitch) * soft(8, dt); }
    const moved = mouse || kx || ky || goal;
    this.distance = clamp(this.distance + input.wheel * 0.5, this.minDist, this.maxDist);
    // with a mouse the view is yours alone; without one it comes round behind the thief as you run and turn
    this.idle = moved || this.fresh ? 0 : this.idle + dt; const go = this.vel ? Math.hypot(this.vel.x, this.vel.z) : 0;
    let spin = 0;
    if (this.pad && this.idle > 0.25 && go > 2) {
      const a = Math.atan2(-this.vel.x, -this.vel.z) - this.yaw, d = Math.atan2(Math.sin(a), Math.cos(a)), ease = clamp((this.idle - 0.25) / 0.4, 0, 1);
      if (Math.abs(d) < 2.3) spin = clamp(d, -1.1, 1.1) * ease * 1.7; if (this.idle > 2.5) this.pitch += (0.16 - this.pitch) * soft(0.8, dt);
    }
    if (this.homing && !moved && this.idle > 0.8) { const c = this.camera.position, g = this.homing, dx = g.x - c.x, dz = g.z - c.z, h = Math.hypot(dx, dz); if (h > 7) { const a = Math.atan2(-dx, -dz) - this.yaw; spin = clamp(Math.atan2(Math.sin(a), Math.cos(a)) * 1.6, -1.6, 1.6); this.pitch += (clamp(-Math.atan2(g.y - c.y, h), -0.5, 0.5) + 0.1 - this.pitch) * soft(1.6, dt); } } // in the last flight a still hand lets the view come round to the boat
    this.spin = moved || this.fresh ? 0 : lerp(this.spin || 0, spin, soft(5, dt)); this.yaw += this.spin * dt; // gathers speed and loses it, and lets go at once for the mouse
    this.pitch = clamp(this.pitch, UP, 1.15);

    // what we look at follows the thief: at once along the floor, softly up and down so that a hop doesn't throw the view
    const at = this.focus, jump = this.fresh || at.distanceToSquared(target) > 400;
    if (jump) at.copy(target);
    else { const gap = target.y - at.y; at.x += (target.x - at.x) * soft(20, dt); at.z += (target.z - at.z) * soft(20, dt); at.y += gap * soft(this.steady ? 9 : this.drift ? 12 : 2.5 + 14 * clamp((Math.abs(gap) - 0.6) / 0.9, 0, 1) + 22 * (this.tight || 0), dt); } // close in there is no room to lag
    const fw = this.flipW || 0, fwd = this.forward(_f), right = this.right(_r), C = this.camera, free = this.drift && this.free;
    this.pull = lerp(this.pull || 0, this.pullTarget || 0, soft(4, dt)); // it hangs back as you speed up
    const swing = free ? this.pitch : Math.max(LOW, this.pitch), tipped = clamp((swing - this.pitch) / 0.6, 0, 1); // looking up it also comes in closer, over the shoulder
    const want = lerp(this.distance + this.pull, 2.9, tipped * (1 - fw)), look = this.pitch * (1 - 2 * fw) - fw * 0.25, orbit = swing * (1 - 2 * fw) - fw * 0.25, tight = (1 - smoothstep(this.arm, 0.6, 2.4)) * (1 - fw), flat = Math.cos(orbit);
    const back = _c.set(-fwd.x * flat, Math.sin(orbit), -fwd.z * flat);

    this.tight = tight;

    // from the thief up to the shoulder, then out along the arm: each leg stops at the first thing it meets
    // short of room it looks over the top of the shoulder, close in and a touch further down
    const rise = (1.2 - (this.crouch || 0) * 0.35 + tight * 0.2) * (1 - fw) - fw, lift = _t.set(0, Math.sign(rise), 0);
    const top = this.reach(this.small, at, lift, Math.abs(rise)); this.up = jump ? top : Math.min(top, lerp(this.up, top, soft(12, dt)));
    const p = _a.copy(at).addScaledVector(lift, this.up), out = this.shoulder * (1 - tight * 0.65), room = this.reach(this.small, p, right, out + 0.15) - 0.15;
    const sideTo = Math.min(out, Math.max(0, room)); this.side = jump ? sideTo : Math.min(Math.max(0, room + 0.1), lerp(this.side, sideTo, soft(10, dt)));
    p.addScaledVector(right, this.side);
    let arm = want;
    if (!free) {
      const safe = this.reach(this.ball, p, back, want), least = fw > 0.5 ? 0 : Math.min(want, ROOM); let wall = safe < want ? this.reach(this.ball, p, back, want, this.shell) : want, ease = safe;
      const through = safe < least ? Math.min(least, this.reach(this.ball, p, back, least, this.flat)) : 0; wall = Math.max(wall, through);
      for (const [a, k] of FEEL) {
        const c = Math.cos(a), s = Math.sin(a), d = _p.set(back.x * c + back.z * s, back.y, back.z * c - back.x * s);
        ease = Math.min(ease, lerp(want, this.reach(this.small, p, d, want), k));
      }
      ease = Math.max(ease, Math.min(safe, ROOM), through); // feelers alone never bring it right up to the thief
      if (jump) this.arm = Math.max(safe, through);
      else if (ease < this.arm) { this.arm -= Math.min((this.arm - ease) * soft(safe < this.arm ? 16 : 7, dt), 22 * dt); this.hold = 0.12; this.grow = 0; }
      else if ((this.hold -= dt) <= 0) { this.grow = Math.min(1, (this.grow || 0) + dt * 1.8); this.arm = lerp(this.arm, ease, soft(3.4 * this.grow, dt)); } // gathers speed on the way out
      if (this.arm > wall) this.arm = jump ? wall : Math.max(wall, this.arm - Math.max(16, (this.arm - wall) * 14) * dt); // out of solid rock quickly, but not in one jump
      this.through = this.arm > safe + 0.04 || at.z < this.openZ ? 1 : 0; arm = this.arm;
    } else { this.arm = lerp(this.arm, want, soft(4, dt)); arm = this.arm; this.through = 0; }
    C.position.copy(p).addScaledVector(back, arm); this.slice(dt, p, back, free ? 0 : arm, jump);
    // only in a tight spot does it look further down than the mouse says, and only enough to keep the thief's head in the picture
    const gap = Math.hypot(C.position.x - at.x, C.position.z - at.z), drop = Math.atan2(C.position.y - target.y - 0.72, Math.max(0.15, gap)), low = Math.max(0, drop - THREE.MathUtils.degToRad(C.fov / 2) * 0.35 - look);
    const dip = Math.min(low, 0.85) * (1 - smoothstep(this.arm, 1.5, 4.6)) * (1 - fw) * smoothstep(this.pitch, -0.35, 0); this.dip = jump ? dip : lerp(this.dip || 0, dip, soft(30, dt)); // eased, so it tips down instead of nodding
    C.rotation.set(-look - this.dip, this.yaw, 0, 'YXZ');
    this.roll = lerp(this.roll || 0, this.rollTarget || 0, soft(6, dt)); C.rotateZ(this.roll); // tips a little with a wall run or a swing
    _o.subVectors(at, C.position); this.near = smoothstep(Math.hypot(_o.x, _o.z, Math.max(0, Math.abs(_o.y) - 0.8)), 0.35, 0.7); this.fresh = false;

    // a short, small shake and a speed-driven field of view
    this.st += dt;
    if (this.shake > 0.001) {
      const q = Math.min(1, this.shake) ** 2 * 0.018; C.rotateZ(Math.sin(this.st * 31) * q); C.rotateX(Math.sin(this.st * 27 + 1.3) * q); C.rotateY(Math.sin(this.st * 21 + 2.1) * q);
      this.shake = Math.max(0, Math.min(1.2, this.shake) - dt * 2.2);
    }
    if (this.knock > 0.004) { this.kt += dt; const q = this.knock * Math.exp(-this.kt * 5); C.rotateX(-Math.sin(this.kt * 24) * q * 0.045); C.rotateZ(Math.sin(this.kt * 17) * q * 0.02); if (this.kt > 1.2) this.knock = 0; } // the floor jumps
    this.fovKick = clamp(this.fovKick || 0, -6, 9) * Math.exp(-dt * 5); // punches from steals and discoveries spring back
    const f = this.fov + (this.fovTarget + this.fovKick - this.fov) * Math.min(1, dt * 7);
    if (Math.abs(f - C.fov) > 0.01) { this.fov = f; C.fov = f; C.updateProjectionMatrix(); }
  }

  /** the walls between the shoulder and the lens: everything on the lens's side of them is left out of the picture */
  slice(dt, p, back, arm, jump) {
    const C = this.camera.position, found = [], ray = this._ray ??= new this.physics.R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }); this.seen.clear();
    if (arm > 0.1) for (let i = 0; i < 5 && found.length < 2; i++) {
      Object.assign(ray.origin, { x: p.x, y: p.y, z: p.z }); Object.assign(ray.dir, { x: back.x, y: back.y, z: back.z });
      const h = this.physics.world.castRayAndGetNormal(ray, arm + 0.6, true, this.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, this.ignore, undefined, (c) => !this.seen.has(c.handle) && this.shell(c) && !this.flat(c)); if (!h) break;
      this.seen.add(h.collider.handle); const n = V().set(-h.normal.x, 0, -h.normal.z); if (n.lengthSq() < 0.5) continue; n.normalize();
      const t = h.timeOfImpact ?? h.toi, face = n.dot(_o.copy(p).addScaledVector(back, t)), d = Math.max(Math.min(face - 0.05, n.dot(this.focus) + 0.35), face - 0.5); /* what hangs on it goes too, but never anything beside the thief */ if (n.dot(C) > d && !found.some((f) => f.n.dot(n) > 0.98)) found.push({ n, d });
    }
    for (const c of this.cuts) c.on = false;
    for (const f of found) { // keep each wall in the slot it already has
      const c = this.cuts.find((c) => c.k > 0 && !c.on && c.n.dot(f.n) > 0.98 && Math.abs(c.d - f.d) < 0.6) ?? this.cuts.find((c) => !c.on && c.k <= 0) ?? this.cuts.find((c) => !c.on); if (!c) continue;
      if (!(c.k > 0)) c.k = jump || f.n.dot(C) - f.d < 0.35 ? 1 : 0.01; c.n.copy(f.n); c.d = f.d; c.on = true; // sliding back into a wall it is gone at once; swung in behind one, it fades
    }
    for (const c of this.cuts) { if (c.on) c.k = Math.min(1, c.k + dt * 9); else if (c.k > 0 && (c.k -= dt * 9) <= 0 || jump || c.n.dot(C) < c.d) c.k = 0; }
  }
  /** how far along d (from the lens) the picture starts: past whatever walls it is standing behind */
  skip(d) { let t = 0; const C = this.camera.position; for (const c of this.cuts) { if (c.k < 0.5) continue; const s = c.n.dot(d), q = c.d - c.n.dot(C); if (q < 0 && s < -0.01) t = Math.max(t, q / s); } return t; }

  /** tell the materials what to melt this frame: only what it is sliding past */
  /** something enormous has landed: one heavy jolt, on top of the shaking */
  jolt(k) { if (this.still || (this.knock * Math.exp(-this.kt * 5) > k)) return; this.knock = k; this.kt = 0; }
  clear(u, feet) {
    const p = this.camera.position, t = this.focus;
    this.cuts.forEach((c, i) => { const v = (i ? u.uCutB : u.uCutA).value; if (c.k > 0 && !this.off && c.n.dot(p) > c.d) v.set(c.n.x, c.n.y, c.n.z, c.d); else v.set(0, 0, 0, 1); u.uCutK.value[i ? 'y' : 'x'] = c.k >= 1 ? 2 : c.k; });
    u.uSeeC.value.set(p.x, p.y, p.z, this.off ? 0 : 1 + this.through); u.uSeeT.value.set(t.x, t.y + 0.15, t.z, feet);
  }
}
