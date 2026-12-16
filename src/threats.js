import * as THREE from 'three';
import { atmo } from './atmosphere.js';
import { ripple } from './floor.js';
import { REST3, REST3B, KEEL } from './rooms/abyss.js'; import { EYE, SPOT_HALF, RAIL, REST, bendAt, fireAt } from './rooms/fortress.js';
import { CATH, FORT, PEN, EDGES, SLUICE, FIRE_X, HARD } from './layout.js';
import { STONES, TIDE, WATER, REST4 } from './rooms/tomb.js';
import { SHRINE, REST1 } from './rooms/cathedral.js'; import { SLAM, TALL } from './rooms/watchman.js'; import { HAND, handAt, handMark, REST5, RESTS5, ALTAR } from './rooms/pit.js';

/* The vault itself wants you out. Every room has one danger of its own on top of its keepers, and each can be read and
   beaten: it always warns before it bites.
     cathedral  the statues walk when you aren't looking. Watch them, outrun them, or bring the bell down on them
     fortress   the great eye rides its rail and burns what it finds. Hide behind iron, or lead it onto the door; then the fires
     abyss      cracked slabs give way a second after you step on them, and the wind shoves
     tomb       the water climbs, and what lives in it has hands; splashing wakes the buried face, and it breathes you in
     giant      its hands come down where you stand. Dodge, then ride one up; or let it smash its own cage. Higher up the roof falls too */
const V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp, _a = new V3(), _b = new V3(), _c2 = new V3(), _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere();
const BLOCKS = [[-6, 8 + CATH, 1], [6, 8 + CATH, 1], [0, 3.4 + CATH, 2.7]]; // what a statue has to walk round
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Threats {
  constructor(o) {
    Object.assign(this, o); // player, world, ctx, sfx, hud, cam, camera, fx, scene, physics, makeNoise
    this.stages = this.world.stages; this.gate = this.world.lawObjects.find((o) => o.name === 'Core gate'); this.lit = [0, 0, 0]; this.spot = new V3(0, 0, FORT + 1); this.dir = new V3(0, -1, 0); this.level = 0;
    // falling shards and the marks that say where they will land
    const g = new THREE.ConeGeometry(0.5, 2.6, 5).rotateX(Math.PI), gm = new THREE.MeshLambertMaterial({ color: 0x3a363e, flatShading: true });
    this.shards = [...Array(5)].map(() => {
      const m = new THREE.Mesh(g, gm), r = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.12), transparent: true, opacity: 0, depthWrite: false, fog: false }));
      const d = new THREE.Mesh(new THREE.CircleGeometry(1, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2810, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.visible = r.visible = d.visible = false; m.frustumCulled = false; r.renderOrder = d.renderOrder = 3; this.scene.add(m, r, d); return { m, r, d, t: -1, y: 0 };
    });
    this.marks = [...Array(4)].map((_, _i) => { const m = new THREE.Mesh(_i === 3 ? handMark(0.93) : new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.1), transparent: true, opacity: 0, depthWrite: false, fog: false })); m.visible = false; m.frustumCulled = false; m.renderOrder = 3; this.scene.add(m); return m; });
    this.palm = new THREE.Mesh(handMark(), new THREE.MeshBasicMaterial({ color: 0xff2810, transparent: true, opacity: 0, depthWrite: false, fog: false })); this.palm.visible = false; this.palm.frustumCulled = false; this.palm.renderOrder = 3; this.scene.add(this.palm);
    this.reset();
  }

  reset() {
    const bell = this.bellChain ??= this.world.lawObjects.find((o) => o.name === 'Bell chain'); if (bell) bell.shut = () => Math.hypot(this.player.pos.x - this.stages[0].bell.position.x, this.player.pos.z - this.stages[0].bell.position.z) > bell.near ? 'Too far. Get closer to the bell' : '';
    this.siege = 0; this.vdoor ??= this.world.lawObjects.find((o) => /door/i.test(o.name) && Math.abs(o.worldCenter(_b).z - EDGES[2]) < 1); if (this.vdoor) this.vdoor.shut = () => this.pull(); for (const g of this.world.guards) g.hold = 0; for (const w of this.stages[0].watchers) w.post = 0;
    this.found = 0; this.hunt = 0; this.cook = 0; this.burnt = 0; this.safe = 0; this.sated = 0; this.linger = 0; this.stay = 0; this.at = 3; this.way = 0; this.railV = 0; this.melting = null; this.rested = this.player.spawn?.distanceTo(REST) < 0.1; this.draw = 0; this.wake = 0; this.awake = 0; this.loose = 0; this.stage = 0; this.quake = 4; this.gust = 5; this.wind = 0; this.windDir = 1; this.stirred = 0; this.kill = null; this.level = 0;
    this.vigil = 0; this.roused = this.tolled = false; this.since = 0; this.rested1 = this.player.spawn?.distanceTo(REST1) < 0.1; this.stages[0].snuff(false); this.stun = 0; for (const w of this.stages[0].watchers) { w.hunt = false; w.see = 0; w.st = 0; w.stare = 0; w.rest = 0; w.crk = false; }
    if (!(this.player.spawn?.z < EDGES[1])) this.stages[0].reset();
    for (const l of this.stages[2].loose) { this.mend(l); l.spared = false; l.stood = 0; } for (const c of this.stages[2].doomed) this.stand(c); this.front = [-1, -1]; this.rested3b = this.player.spawn?.distanceTo(REST3B) < 0.1; this.rested3 = this.rested3b || this.player.spawn?.distanceTo(REST3) < 0.1;
    for (const s of this.shards) { s.t = -1; s.m.visible = s.r.visible = s.d.visible = false; }
    this.player.push.set(0, 0, 0); this.red = 0;
    this.tideY = TIDE.low; this.rising = false; this.breath = 0; this.stroke = 0; this.rested4 = this.player.spawn?.distanceTo(REST4) < 0.1; this.ctx.tide = this.tideY; this.player.water = -99; this.stages[3].flood(this.tideY);
    this.rise = RESTS5.findIndex((r) => this.player.spawn?.distanceTo(r) < 0.1); this.rested5 = this.rise > 0; this.fist = 2; this.blows = 0; this.looked = 0; this.barred = false; for (const h of this.stages[4].hands) { h.mode = 'rest'; h.t = 0; h.vel.set(0, 0, 0); h.pos.copy(h.home); h.tilt = 0.9; this.grip(h, false); this.stages[4].poseHand(h); } this.palm.visible = this.marks[3].visible = false;
  }
  grip(h, on) { if (h.col.isEnabled() !== on) h.col.setEnabled(on); }
  mend(l) { l.t = -1; l.v = 0; l.g.visible = true; l.g.position.copy(l.home); l.g.rotation.set(0, 0, 0); l.mesh.userData.collider.setEnabled(true); }

  stand(c) { c.t = -1; c.g.visible = true; c.g.position.copy(c.home); c.g.rotation.set(0, 0, 0); }

  /** something made a sound */
  noise(pos, radius) {
    const i = this.ctx.roomOf(pos.z); if (this.ctx.grace > 0) return;
    if (i === 0) {
if (radius > 7) this.roused = true; // a crash wakes them early
    } else if (i === 1) { this.draw = 3.2; this.drawn = (this.drawn || new V3()).set(pos.x, 0, pos.z); }
    else if (i === 3) this.splash(Math.min(0.3, Math.max(0, radius - 5) * 0.04));
  }
  splash(k) { if (this.awake <= 0) { this.wake = Math.min(1, this.wake + k); this.calm = 1.2; } }
  /** a foot came down: in the tomb that is a splash, unless it landed on a dry stone */
  step(pos, speed, sneaking, size = 1) { // size: longer strides come down harder
    if (this.ctx.roomOf(pos.z) !== 3 || pos.y - 0.8 > this.tideY - 0.1) return false;
    if (this.dry(pos)) return false;
    ripple(pos.x, pos.z, sneaking ? 0.35 : speed > 6.5 ? 1.1 : 0.75); this.splash((sneaking ? 0.004 : speed > 6.5 ? 0.062 : 0.038) * size); this.sfx.splash(sneaking ? 0.25 : speed > 6.5 ? 1 : 0.6); return true;
  }
  dry(p) { return this.tideY < 0.4 && STONES.some(([x, z, r]) => (p.x - x) ** 2 + (p.z - z) ** 2 < (r * 0.98) ** 2); }
  alarm(p) { this.ctx.raiseAlarm(p); this.level = 1; }
  clear(from, to) { // can it see the Moth from there?
    _a.copy(to).sub(from); const d = _a.length(); _a.divideScalar(d); const h = this.physics.castRayCollider(from, _a, d + 0.3); return !h || h.collider.handle === this.player.collider.handle;
  }

  update(dt, t, room, alarmed) {
    const { player, stages, sfx, hud, cam, ctx } = this, p = player.pos, hidden = player.power[2] > 0 || !!player.host || ctx.decoy?.t > 0 || ctx.grace > 0 || ctx.filmNoDetect;
    this.burnt = Math.max(0, this.burnt - dt); this.safe = Math.max(0, this.safe - dt);
    this.level = 0; this.kill = null; player.push.set(0, 0, 0); const H = atmo.uHaunt.value; this.red += ((alarmed ? 1 : 0) - this.red) * Math.min(1, dt * 4);

    if (room <= 1) this.statues(dt, t, room, hidden, alarmed);
    if (room >= 0 && room <= 2) this.searchlight(dt, t, room, hidden, alarmed);
    if (room === 2) this.abyss(dt, t);
    this.tide(dt, t, room); if (room === 4 && this.was === 3 && this.awake > 0.9) ctx.onEscape?.('Down its throat'); this.was = room;
    if (room === 3 || this.awake > 0 || this.wake > 0) this.face(dt, t, room === 3, hidden);
    if (room >= 3) this.giant(dt, t, room === 4);
  }

  /* They never move while you are looking. The moment you aren't, they come. One at first, then more, then faster. */
  statues(dt, t, room, hidden, alarmed) {
    const { player, sfx, hud, cam, ctx } = this, C = this.stages[0], p = player.pos, walkers = C.watchers.filter((w) => w.mesh);
    _m.copy(this.camera.projectionMatrix); _m.elements[0] *= 1.3; _f.setFromProjectionMatrix(_m.multiply(this.camera.matrixWorldInverse)); /* at the very edge of the picture doesn't count as looking */ let glow = 0, near = 99;
    const here = room === 0; if (here && !(ctx.grace > 0) && !ctx.filmNoDetect && (this.vigil > 0 || p.z < 6.8 + CATH || this.roused) && !this.lit1(p)) this.vigil += dt; this.stun = Math.max(0, (this.stun || 0) - dt);
    const want = this.vigil > 0 ? this.tolled ? Math.min(walkers.length, 1 + Math.floor((this.since += dt) / 7)) : Math.min(2, 1 + Math.floor(this.vigil / 14) + (alarmed ? 1 : 0)) : 0; // two at most, until the bell
    if (here && !this.rested1 && !this.tolled && player.grounded && this.lit1(p)) { this.rested1 = true; this.ctx.checkpoint(REST1); sfx.flow(3); hud.toast('They will not cross the candles. You will wake here', 3000); }
    let up = walkers.filter((w) => w.hunt || w.dead).length;
    if (here && up < want) { // the next one wakes: whichever is nearest and out of sight
      let best = null, bd = 99; for (const w of walkers) { if (w.hunt || w.dead) continue; const d = Math.hypot(w.x - p.x, w.z - p.z) + (this.watched(w) ? 12 : 0) + (!this.tolled && Math.hypot(w.x - p.x, w.z - p.z) < 8 ? 20 : 0); /* never the one at your elbow */ if (d < bd) { bd = d; best = w; } }
      if (best) { best.hunt = true; best.mode = 'wake'; best.t = 0; best.see = 0; best.look = angle(best.yaw - best.base); sfx.grind(0.3); if (!this.told) { this.told = true; hud.tip('statue', 'Stone on stone, behind you. They move when you <b>look away</b>. Look at them, or keep moving.', 7); } }
    }
    for (const w of C.watchers) {
      if (w.dead) { w.pile = Math.min(1, w.pile + dt * 4); continue; }
      const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), to = Math.atan2(-dx, -dz), seen = this.watched(w);
      w.lit += ((w.hunt ? 1 : 0) - w.lit) * Math.min(1, dt * 2.2);
      if (!w.hunt) { w.red = 0; if (here && !seen) w.yaw += clamp(angle(w.base + clamp(angle(to - w.base), -1.15, 1.15) - w.yaw), -dt * 2.4, dt * 2.4); continue; }
      near = Math.min(near, d); this.walk(w, dt, { d, dx, dz, to, seen, go: here && !hidden && (this.stun <= 0 || w.post && this.stun < 3), alarmed, walkers, C });
      glow = Math.max(glow, w.lit);
    }
    if (here && near < 9) this.level = Math.max(this.level, (1 - near / 9) * 0.6);
    if (C.chain.has[1]) this.falls = false; else if (!this.falls) { this.falls = true; if (!this.tolled) { sfx.hush(0.6); sfx.wind(0.6); } } // for half a second there is only the air it falls through
    if (C.drop(dt, player.sliding || player.dashT > 0, p.z)) { // the bell lands
      const at = C.bellAt; sfx.bell(); sfx.shatter(); sfx.rumble(); cam.shake = 1; this.stun = 3.5; this.tolled = true; this.since = -4; sfx.blow(1.15, 1.1); C.snuff(true); /* the toll stuns them, blows out what was holding them off, and wakes the rest one by one */ ctx.onBell?.(at); let n = 0;
      for (const w of walkers) if (!w.dead && Math.hypot(w.x - at.x, w.z - at.z) < 5) { w.dead = true; w.hunt = false; w.pile = 0.15; C.move(w); this.fx.dust(_b.set(w.x, 1, w.z), 34, 5, 1.4); this.fx.dust(_b.setY(4), 20, 3, 1.4); n++; }
      this.bar(walkers); if (n) ctx.onCrush?.(n);
      if (Math.hypot(p.x - at.x, p.z - at.z) < 1.9 && p.y < 3) this.kill = 'CRUSHED';
    }
    atmo.uHaunt.value.x = glow * 0.75; C.sync(this.red, t);
    for (const w of C.watchers) { if (!w.rig) continue; const m = this.marks[walkers.indexOf(w)], on = w.mode === 'slam' && w.t < SLAM.hit && !w.dead; m.visible = on; if (on) { const k = w.t / SLAM.hit; m.position.set(w.ax, 0.07, w.az); m.scale.setScalar(SLAM.wide * (1.5 - 0.5 * k)); m.material.opacity = 0.15 + 0.75 * k; } }
  }

  /** the bell has rung: the two nearest the gate come down and stand in front of it, and so does the keeper on that beat */
  bar(walkers) {
    const near = walkers.filter((w) => !w.dead).sort((a, b) => Math.hypot(a.x, a.z - EDGES[1]) - Math.hypot(b.x, b.z - EDGES[1])).slice(0, 2).sort((a, b) => a.x - b.x);
    for (const [i, w] of near.entries()) { w.post = (near.length < 2 ? Math.sign(w.x) : i ? 1 : -1) * 2.3; w.posted = 0; if (!w.hunt) { w.hunt = true; w.mode = 'wake'; w.t = 0.4; w.see = 0; } }
    this.ctx.grace = Math.min(this.ctx.grace || 0, 0.6); this.ctx.raiseAlarm(this.player.pos); for (const g of this.world.guards) if (g.room === 0) g.shut(11);
  }
  /* One watchman, awake. `drive` is how freely it moves: all of it while you look away, none while you stare; but it never
     stops dead. It finishes the weight shift it is in, and if you stare too long it starts to strain against you. */
  walk(w, dt, { d, dx, dz, to, seen, go, alarmed, walkers, C }) {
    if (w.post && (w.posted = (w.posted || 0) + dt) > 11) w.post = 0; // nobody came: it goes looking
    const held = !!w.post; if (held) seen = false; // with the bell gone it no longer cares who is looking
    const { player, sfx, cam, ctx, fx } = this, p = player.pos, pan = () => { const r = cam.right(_a); return -(dx * r.x + dz * r.z) / Math.max(1, d); }, loud = clamp(1.25 - d / 15, 0, 1);
    w.t += dt * (held && w.mode === 'slam' ? 0.5 : 1); w.jolt = Math.max(0, w.jolt - dt * 3.2); w.stare = seen && go ? (w.stare || 0) + dt : 0;
    const want = !go && !(held && this.stun < 3) ? 0 : !seen ? 1 : w.stare > 1.8 ? (alarmed ? 0.34 : 0.15) : 0; w.drive += (want - w.drive) * (1 - Math.exp(-dt * (want > w.drive ? 5 : 11)));
    w.strain += ((seen && go ? Math.min(1, w.stare * 0.7) : 0) - w.strain) * Math.min(1, dt * 6); if (w.strain > 0.4 && Math.random() < dt * 9) fx.dust(_b.set(w.x, 5.6, w.z), 1, 0, 1.1);
    w.look += clamp(angle(to - w.base - w.look), -dt * (w.mode === 'wake' ? 7 : 3.4), dt * (w.mode === 'wake' ? 7 : 3.4)); w.look = clamp(w.look, -1.25, 1.25); // its head is always on you, even when the rest can't move
    w.tilt += ((seen ? Math.sin(w.home[0] * 3 + w.home[1]) * 0.22 : 0) - w.tilt) * Math.min(1, dt * 1.6);

    if (w.mode === 'wake') { // seen or not, it gets down: this is the one thing it always shows you
      if (!w.crk) { w.crk = true; sfx.crack(); fx.dust(_b.set(w.x, 6.6, w.z), 14, 1.4, 1); }
      const k = clamp((w.t - 1.05) / 0.5, 0, 1); if (w.t > 0.5) w.base += clamp(angle(to - w.base), -dt * 1.9, dt * 1.9);
      if (k > 0 && k < 1) { const s = 3.4 * dt; w.x -= Math.sin(w.base) * s; w.z -= Math.cos(w.base) * s; w.up = true; C.move(w); } w.y = TALL * (1 - k * k);
      if (k >= 1) { w.mode = 'walk'; w.t = 0; w.rest = held ? 0.2 : this.tolled ? 1.2 : 2; /* you get a moment to see it coming */ w.crk = false; w.ph = 0.31; w.st = 0; this.foot(w, Math.max(0.5, loud) * 1.3, pan()); }
    } else if (w.mode === 'slam') {
      if (w.t < (held ? 0.32 : SLAM.lock)) { w.base += clamp(angle(to - w.base), -dt * 3.6, dt * 3.6); const r = clamp(d, 2, SLAM.ahead); w.ax = w.x - Math.sin(w.base) * r; w.az = w.z - Math.cos(w.base) * r; }
      w.see = clamp(w.t / SLAM.hit, 0, 1) * (w.t < SLAM.up ? 1 : 0); this.level = Math.max(this.level, 0.6 + w.see * 0.4); w.gait = Math.max(0, w.gait - dt * 4);
      if (!w.hit && w.t >= SLAM.hit) { // the fist comes down
        w.hit = true; w.jolt = 1; const a = Math.hypot(p.x - w.ax, p.z - w.az); _b.set(w.ax, 0.2, w.az); fx.dust(_b, 34, 6, 0.8); ctx.onSlam?.(_b, a); sfx.slam ? sfx.slam(Math.max(0.4, loud), pan()) : (sfx.thud(), sfx.crack()); cam.shake = Math.max(cam.shake, 0.9 * clamp(1.4 - a / 9, 0.2, 1));
        if (a < SLAM.wide + 0.25 && p.y < 5.6 && !(player.power[1] > 0)) { if (player.dashT > 0) ctx.onEscape?.('Through its fingers'); else { this.kill = 'CRUSHED'; cam.shake = 1; } } else if (a < SLAM.wide + 1.7 && p.y < 3.4) this.shock(p.x - w.ax, p.z - w.az, p.y - 0.8, 'The blow threw you');
      }
      if (w.t >= SLAM.end) { w.mode = 'walk'; w.t = 0; w.see = 0; w.rest = held ? 1.9 : 0.8; }
    } else {
      w.see = Math.max(0, w.see - dt * 3); w.rest = Math.max(0, (w.rest || 0) - dt);
      const top = held ? 6 : Math.min(6.4, 2.6 + this.vigil * 0.07 + (alarmed ? 0.8 : 0)) * (0.6 + 0.4 * HARD[0]), px = held ? w.post - w.x : dx, pz = held ? CATH - 1.7 - w.z : dz, pd = Math.hypot(px, pz) || 1, far = held ? pd > 0.4 : d > 2.5, g = w.drive * (far ? 1 : 0); w.step = 2.1 + top * 0.2; w.gait += ((far || seen ? 1 : 0.4) - w.gait) * Math.min(1, dt * 3 * w.drive);
      w.near += (clamp((8 - d) / 4.5, 0, 1) - w.near) * Math.min(1, dt * 3 * w.drive); w.base += clamp(angle((held && far ? Math.atan2(-px, -pz) : to) - w.base), -dt * (held ? 4 : 2.8), dt * (held ? 4 : 2.8)) * w.drive;
      // the weight goes over slowly, then falls onto the next foot
      const u = w.ph % 1, dp = top / w.step * (0.5 + 1.0 * Math.sin(Math.PI * clamp(u * 1.05, 0, 1)) ** 2) * g * dt; w.ph += dp;
      if (dp > 0) {
        let vx = px / pd, vz = pz / pd;
        for (const o of walkers) if (o !== w && !o.dead) { const ox = w.x - o.x, oz = w.z - o.z, q = Math.hypot(ox, oz); if (q < 3 && q > 0.01) { vx += ox / q * (3 - q) * 0.9; vz += oz / q * (3 - q) * 0.9; } }
        for (const [x, z, r] of BLOCKS) { const ox = w.x - x, oz = w.z - z, q = Math.hypot(ox, oz), e = r + 1.2; if (q < e) { const s = Math.sign(ox * dz - oz * dx) || 1, f = (e - q) * 1.6; vx += ox / q * f - oz / q * s * f; vz += oz / q * f + ox / q * s * f; } }
        const q1 = Math.hypot(w.x - SHRINE.x, w.z - SHRINE.z); if (!this.tolled && q1 < 5) { const ox = (w.x - SHRINE.x) / q1, oz = (w.z - SHRINE.z) / q1, inn = Math.min(0, vx * ox + vz * oz) - (4.6 - q1) * 0.5; vx -= ox * inn; vz -= oz * inn; } // round the candles, never in among them
        const l = Math.max(1, Math.hypot(vx, vz)), s = dp * w.step; w.x = clamp(w.x + vx / l * s, -10.6, 10.6); w.z = clamp(w.z + vz / l * s, CATH - 2.6, CATH + 7.4); C.move(w);
      }
      if (Math.floor(w.ph) !== w.st) { w.st = Math.floor(w.ph); this.foot(w, loud, pan()); }
      if (seen && w.seen0 === false && w.gait > 0.5) { sfx.scrape?.(loud, pan()); w.jolt = 0.6; } w.seen0 = seen; // caught moving
      if (go && !seen && w.rest <= 0 && !(held && walkers.some((o) => o !== w && o.post && (o.mode === 'slam' || o.rest > 1.2))) /* at the gate they take turns: after one blow there is a gap */ && d < (held ? (far ? 2.6 : 5) : 4.3) && p.y < 5.2 && !this.lit1(p)) { w.mode = 'slam'; w.t = 0; w.hit = false; w.hand = Math.sign(angle(to - w.base)) < 0 ? 1 : -1; sfx.windup ? sfx.windup(Math.max(0.5, loud), pan()) : sfx.grind(0.35); }
    }
    w.red = Math.max(w.see, w.red - dt * 2);
  }
  /** are you in among the first keeper's candles, and are they still burning? */
  lit1(p) { return !this.tolled && Math.hypot(p.x - SHRINE.x, p.z - SHRINE.z) < 3.1; }
  foot(w, v, pan) {
    w.jolt = Math.min(1, w.jolt + 0.7); const s = (Math.floor(w.ph) % 2 ? 1 : -1) * 0.5; _b.set(w.x + Math.cos(w.base) * s - Math.sin(w.base) * w.step * 0.6, 0.15, w.z - Math.sin(w.base) * s - Math.cos(w.base) * w.step * 0.6); this.fx.dust(_b, 8, 2.6, 0.4);
    if (v > 0) { this.sfx.stoneStep(v, pan); this.cam.shake = Math.max(this.cam.shake, 0.3 * v * v); }
  }
  /** can you see any of it from where the camera is? */
  watched(w) {
    if (!_f.intersectsSphere(_s.set(_a.set(w.x, 3.4, w.z), 2.2))) return false;
    for (const y of [5.2, 2.2]) { _a.set(w.x, y, w.z).sub(this.camera.position); const d = _a.length(); if (d < 2) return true; _a.divideScalar(d); const s = this.cam.skip(_a), h = this.physics.castRayCollider(_c2.copy(this.camera.position).addScaledVector(_a, s), _a, d - s, this.player.collider); if (!h || h.toi > d - s - 1.8) return true; }
    return false;
  }

  /* The eye rides its rail from bend to bend and rakes each one with its light. In the light you have about a second: then
     it burns. Burning, it can be outrun, hidden from, and led: onto a keeper, or onto the door you can't open. */
  searchlight(dt, t, room, hidden, alarmed) {
    const { player, sfx, hud, cam, ctx, fx } = this, p = player.pos, S = this.spot, F = this.stages[1], H = atmo.uHaunt.value, here = room === 1, bend = here ? bendAt(p.x, p.z) : -1;
    _b.set(p.x, p.y, p.z); _a.copy(_b).sub(EYE).normalize();
    this.sated = Math.max(0, this.sated - dt); const lit = here && !hidden && this.sated <= 0 && _a.dot(this.dir) > Math.cos(SPOT_HALF * 0.96) && this.clear(EYE, _b);
    const was = this.found; this.found = clamp(this.found + (lit ? dt * HARD[1] * (player.sneaking ? 0.7 : 1.15) : -dt * 0.55), 0, 1);
    if (lit && was < 0.02) { sfx.lens(); hud.tip('spot', 'The <b>eye</b> has you. Get behind iron before its light turns red.', 6); }
    if (this.found >= 1 && this.hunt <= 0) { this.hunt = 4.5; this.cook = 0; sfx.roar(0.5); sfx.windup(1); cam.shake = Math.max(cam.shake, 0.8); hud.toast('Its light is burning. Run!', 1800); if (bend > 1) this.ctx.raiseAlarm(p); hud.tip('lead', 'It <b>burns whatever it follows you over</b>: keepers, pillars, the great door.', 8); }
    const hot = this.hunt > 0 ? Math.min(1, (4.5 - this.hunt) * 2.2) : 0; 
    this.draw = Math.max(0, this.draw - dt);

    // the carriage: a few seconds over each bend, more often the one you are in
    const chase = here && !hidden && this.sated <= 0 && bend > 0 && (lit || this.hunt > 0); this.stay -= dt;
    if (this.stay <= 0) { const to = here && bend > 0 && this.at !== bend ? bend : 1 + (this.at + (Math.random() < 0.5 ? 0 : 1)) % 3; this.at = bend <= 0 && here ? 1 : to; this.stay = this.at === bend ? (bend === 3 ? 15 : 10) : 5; this.way = Math.random() * 6; }
    if (chase) { this.at = bend; this.stay = Math.max(this.stay, 2.5); }
    const [lo, hi] = RAIL[this.at], want = chase ? clamp(p.z + (bend === 3 ? 6.4 : 0), lo, hi) : (lo + hi) / 2 + Math.sin(t * 0.5) * (hi - lo) / 2, v = clamp((want - EYE.z) * 1.6, -5.5, 5.5);
    this.railV += (v - this.railV) * Math.min(1, dt * 3); EYE.z += this.railV * dt; this.creak = (this.creak || 0) - dt * Math.abs(this.railV); if (here && this.creak < 0) { this.creak = 5; const q = Math.abs(EYE.z - p.z); sfx.scrape(clamp(0.5 - q / 40, 0, 0.4), 0); }

    // where it looks: a slow sweep of the bend; a noise; or you, if you stand about in the open
    const open = here && !hidden && this.sated <= 0 && bend > 0 && bend === this.at && EYE.z > lo - 1 && EYE.z < hi + 1 && (lit || this.clear(EYE, p)); this.linger = clamp(this.linger + (open ? dt : -dt * 1.5), 0, 5);
    const u = t * 0.62 + this.way, sx = Math.sin(u) * 8.8, k = chase || this.linger > 1.6 / HARD[1] ? p : this.draw > 0 && bend === this.at ? this.drawn : _b.set(sx, 0, EYE.z + Math.sin(u * 1.7) * (this.at === 3 ? 3.6 : 2.6) - sx * (this.at === 2 || this.at === 0 ? 0.1 : this.at === 3 ? 0.12 : 0.05) - (this.at === 3 ? 2 : 0));
    const sp = chase ? (this.hunt > 0 ? 4.9 : 3.8) * (0.5 + 0.5 * HARD[1]) : 7.5, dx = k.x - S.x, dz = k.z - S.z, d = Math.hypot(dx, dz), st = Math.min(d, sp * dt + (chase ? 0 : Math.abs(this.railV) * dt)); if (d > 1e-3) { S.x += dx / d * st; S.z += dz / d * st; } S.x = clamp(S.x, -11.4, 11.4); S.z = clamp(S.z, FORT - 21.6, FORT + 9);
    this.dir.copy(S).sub(EYE).normalize(); this.world.lamps[1].to.copy(S);

    if (this.siege > 0 && here) { // the great door, coming apart: until it goes, everything in here is after you
      if (this.sated > 1) this.sated = 1; if (this.sated <= 0 && this.hunt < 0.6) { this.hunt = 0.6; this.found = 1; } this.level = Math.max(this.level, 0.7);
      if (bend === 3) { const was = this.siege; this.siege -= dt; if (was > 0.55 && this.siege <= 0.55) sfx.hush(0.55); cam.shake = Math.max(cam.shake, 0.22); if ((this.groan = (this.groan || 0) - dt) < 0) { this.groan = 1.1; sfx.crack(); fx.dust(_b.set((Math.random() - 0.5) * 5, 2 + Math.random() * 3, EDGES[2] + 0.6), 10, 2.4, 1); } }
      if (this.siege <= 0) { this.burst(_b.set(0, 2.6, EDGES[2] + 0.5)); hud.toast('It is open. Go!', 1800); }
    }
    if (this.hunt > 0) {
      this.hunt -= dt; if (lit && this.hunt < 1.2 && bend > 0) this.hunt = 1.2;
      if (hot >= 1) {
        this.cook = lit ? this.cook + dt : Math.max(0, this.cook - dt * 2); if (this.cook > 0.4 / HARD[1]) { this.cook = 0; this.scorch(p.x - S.x, p.z - S.z, 'The eye burned you'); this.hunt = 0.01; this.sated = 2.5; }
        this.smoke = (this.smoke || 0) - dt; if (this.smoke < 0) { this.smoke = 0.05; fx.dust(_b.set(S.x, 0.15, S.z), 2, 1.4, 0.9); }
        for (const g of this.world.guards) if (g.room === 1 && g.mobile && g.ko <= 0 && !(g.down > 0) && Math.hypot(g.group.position.x - S.x, g.group.position.z - S.z) < 1.5) { g.knockDown(8, ctx, 'Burned by their own eye'); fx.burst(_b.copy(g.group.position).setY(1.2), 1, 40); }
        this.melt(dt);
      }
      if (this.hunt <= 0) { this.found = this.sated > 0 ? 0 : 0.3; this.cook = 0; }
    }
    const a = Math.max(this.found, this.hunt > 0 ? 1 : 0); F.look(this.dir, a, 1, hot); this.lampC = (this.lampC || new THREE.Color()).setRGB(1 + hot * 1.2, 1 - a * 0.72, 1 - a * 0.8);
    if (here) { this.world.sun.color.copy(this.lampC); this.level = Math.max(this.level, this.hunt > 0 && lit ? 1 : this.found); H.y += (a - H.y) * Math.min(1, dt * 6); this.fires(t); if (this.burnt > 0) this.level = Math.max(this.level, 0.55); } else H.y *= 1 - Math.min(1, dt * 2);
    // the corner it can't see into: from here on you come back here
    if (here && !this.rested && bend === 2 && p.x < -4.6 && p.z < FORT - 3.6 && p.y < 2.5) { this.rested = true; this.burnt = 0; this.ctx.checkpoint(REST); sfx.flow(3); hud.toast('Out of its sight. You will wake here', 2600); }
  }
  /** the great door: whoever pulls at its law has to live until it lets go */
  pull() {
    if (this.ctx.roomOf(this.player.pos.z) !== 1) return ''; if (this.siege > 0) return 'The door is tearing loose. Keep moving!'; this.siege = 6; this.groan = 0; this.sfx.roar(0.6); this.sfx.windup(1); this.cam.shake = 1; this.found = 1; this.hunt = 5;
    this.ctx.raiseAlarm(this.player.pos); for (const g of this.world.guards) if (g.room === 1 && g.mobile) { if (g.group.position.z < FORT - 12) g.shut(8); else g.setInvestigate(this.player.pos, true); }
    this.hud.tip('siege', 'The door needs <b>six seconds</b> to come apart, and now everyone knows. Keep moving, or lead the burning light onto the door: that is quicker.', 7); return 'The door is tearing loose. Stay alive!';
  }
  burst(at) { const d = this.vdoor; this.siege = 0; if (!d?.has[1]) return; d.take(1, at); this.ctx.spent.push({ src: d, law: 1, t: 1e9 }); this.sfx.shatter(); this.sfx.blow(1.1, 0.5); this.fx.burst(at, 1, 70); this.cam.shake = 1; this.hunt = Math.min(this.hunt, 0.01); this.sated = 3; this.linger = 0; this.ctx.onMelt?.(at, true); }
  /** what the burning light rests on gives way: iron and stone forget they are solid */
  melt(dt) {
    const D = this.dir, far = this.physics.castRayCollider(EYE, D, 30, this.player.collider), hit = far?.collider.handle; let on = null;
    for (const o of this.world.lawObjects) { if (o.isGuard || !o.collider || !o.has[1] || !o.base.includes(1) || /panel/i.test(o.name)) continue; if (o.collider.handle === hit) { on = o; break; } }
    const z = EDGES[2] + 0.4, k = (z - EYE.z) / D.z; if (!on && D.z < -0.2 && Math.abs(EYE.x + D.x * k) < 3.2 && EYE.y + D.y * k > -2.4 && this.spot.z < z + 3.2) on = this.door ??= this.world.lawObjects.find((o) => /door/i.test(o.name) && Math.abs(o.worldCenter(_b).z - EDGES[2]) < 1);
    if (on && !on.has[1]) on = null;
    if (on !== this.melting) { this.melting = on; this.heat = 0; } if (!on) return;
    this.heat += dt; this.fx.dust(_b.copy(EYE).addScaledVector(D, far?.toi ?? k), 2, 2, 0.8);
    const door = /door/i.test(on.name); if (this.heat < (door ? 0.28 : 0.55)) return; _b.copy(EYE).addScaledVector(D, far?.toi ?? k); on.take(1, _b); this.ctx.spent.push({ src: on, law: 1, t: door ? 1e9 : 9 }); this.melting = null;
    this.sfx.shatter(); this.sfx.blow(door ? 1.1 : 0.6, door ? 0.5 : 0); this.fx.burst(_b, 1, 70); this.cam.shake = 1; if (door) { this.siege = 0; this.hunt = 0.01; this.sated = 4; this.linger = 0; } this.ctx.onMelt?.(_b, door);
  }
  /** burned: once throws you clear, twice before it cools is the end of you */
  scorch(dx, dz, why, end = 'BURNED', v = 10) {
    if (this.safe > 0) return; const P = this.player; if (this.burnt > 0) { this.kill = end; return; }
    this.burnt = 6; this.safe = 1.1; const l = Math.hypot(dx, dz) || 1; P.resetMoves(); P.vel.set(dx / l * v, 0, dz / l * v); P.vy = 5.5; P.grounded = false; P.flow = 0;
    this.sfx.hit(); this.cam.shake = 1; this.fx.burst(P.pos, 1, 60); this.ctx.onScorch?.(); this.hud.toast(`${why}. Once more and you are ${end === 'BURNED' ? 'ash' : 'dust'}`, 2400);
  }
  /** stone came down right beside you. Off the ground, or as moths, it passes under you; otherwise it hurts */
  shock(dx, dz, feet, why) {
    if (this.player.dashT > 0 || !this.player.grounded && feet > 0.45) { this.ctx.onEscape?.('Over the blow'); return; }
    this.scorch(dx, dz, why, 'CRUSHED', 6.5);
  }
  /** the gratings: dark, glowing, then a wall of flame. A cloud of moths goes through it */
  fires(t) {
    const { player, hud, sfx, ctx } = this, p = player.pos, feet = p.y - 0.8;
    for (let k = 0; k < 3; k++) {
      const h = fireAt(k, t), on = h > 0.9, x = FIRE_X[k], near = bendAt(p.x, p.z) === 2; if (on && !this.lit[k] && near) { const d = Math.abs(p.x - x); sfx.play('roar', { v: clamp(0.5 - d / 26, 0, 0.45), pan: 0, rate: 1.7 }); } this.lit[k] = on;
      if (near && Math.abs(p.x - x) < 4) hud.tip('fire', 'When a grating <b>glows</b>, it is about to blow. Go right behind the flames, or burst through as moths.', 8);
      if (!on) continue;
      if (near && Math.abs(p.x - x) < 1.2 && feet < 2.1 && player.dashT <= 0 && !player.host && !(ctx.grace > 0)) this.scorch(p.x < x ? -1 : 1, 0, 'The fire caught you');
      for (const g of this.world.guards) { const q = g.group.position; if (g.room === 1 && g.mobile && g.ko <= 0 && !(g.down > 0) && Math.abs(q.x - x) < 1 && bendAt(q.x, q.z) === 2) { g.knockDown(8, ctx, 'Walked into the fire'); this.fx.burst(_b.copy(q).setY(1.2), 1, 40); } }
    }
  }

  /* The first foot on the path starts it falling, from the far end, and the fall comes after you faster than a walk. What
     has gone grows back once you are off it, so there is always another try. */
  abyss(dt, t) {
    const { player, sfx, hud, cam, world, fx } = this, p = player.pos, feet = p.y - 0.8, S = this.stages[2], F = this.front;
    const on = (l, x, z, y) => Math.abs(x - l.home.x) < 2.35 && Math.abs(z - l.home.z) < 2.35 && y > -0.3 && y < 0.35;
    const snap = (l) => { if (l.t >= 0) return; l.t = 0; sfx.crack(); fx.dust(_b.copy(l.home), 8, 2.4, 1.2); if (Math.hypot(p.x - l.home.x, p.z - l.home.z) < 6) cam.shake = Math.max(cam.shake, 0.28); };
    for (let k = 0; k < 2; k++) {
      if (F[k] < 0) continue; const all = S.loose.filter((l) => l.leg === k), end = Math.max(...all.map((l) => l.s));
      let you = null; for (const l of all) if (l.t < 1 && Math.hypot(p.x - l.home.x, p.z - l.home.z) < 2.4) you = l;
      F[k] += dt * (you && you.s - F[k] > 9 ? 9 : 5.4) * HARD[2]; // it never falls far behind
      for (const l of all) if (l.s < F[k] && l.t < 0 && !l.spared) { snap(l); l.spared = true; }
      for (const c of S.doomed) if (c.leg === k && c.t < 0 && F[k] > c.s) { c.t = 0; sfx.crack(); sfx.rumble(); }
      if (F[k] < end + 4) this.level = Math.max(this.level, you ? clamp(1 - (you.s - F[k]) / 8, 0.35, 0.95) : 0);
      else if (all.every((l) => l.t < 0)) { F[k] = -1; for (const l of all) l.spared = false; for (const c of S.doomed) if (c.leg === k) this.stand(c); }
    }
    for (const l of S.loose) {
      if (l.t < 0) {
        if (player.grounded && player.flip <= 0 && on(l, p.x, p.z, feet)) {
          if (F[l.leg] < 0) { F[l.leg] = Math.max(0, l.s - 2.5); hud.tip('slab', 'The path is <b>falling</b> behind you. Don’t stop!', 4); sfx.rumble(); if (l.s < 3) snap(l); }
          l.stood = (l.stood || 0) + dt; if (l.stood > 0.9 / HARD[2]) snap(l);
        } else l.stood = 0;
        if (world.guards.some((g) => g.mobile && g.room === 2 && g.offset < 0.05 && on(l, g.group.position.x, g.group.position.z, g.offset))) snap(l);
        continue;
      }
      l.t += dt;
      if (l.t < 0.85) { const s = Math.min(1, l.t * 1.6) * 0.06; l.g.position.set(l.home.x + Math.sin(t * 61) * s, -l.t * 0.1, l.home.z + Math.cos(t * 53) * s); l.g.rotation.z = Math.sin(t * 43) * s * 0.4; }
      else if (l.t < 4) { if (l.v === 0) { l.mesh.userData.collider.setEnabled(false); sfx.thud(); fx.dust(_b.copy(l.home), 14, 3, 1.4); } l.v += 20 * dt; l.g.position.y -= l.v * dt; l.g.rotation.x += dt * l.spin.x; l.g.rotation.z += dt * l.spin.z; if (l.g.position.y < -60) l.g.visible = false; }
      else if (Math.abs(p.x - l.home.x) > 2.5 || Math.abs(p.z - l.home.z) > 2.5 || p.y > 3) { l.g.visible = true; l.g.rotation.set(0, 0, 0); const y = -9 * (1 - Math.min(1, (l.t - 4) / 1.4)) ** 2; l.g.position.set(l.home.x, y, l.home.z); if (l.t > 5.4) { this.mend(l); l.stood = 0; } }
      else l.t = 4;
    }
    for (const c of S.doomed) { // a column leans, goes over across the way you came, and takes itself down
      if (c.t < 0 || !c.g.visible) continue; c.t += dt; const k = Math.min(1.9, 0.02 * c.t + 0.42 * c.t * c.t); c.g.rotation.z = c.dir * k; if (c.t > 1.5) c.g.position.y -= (c.t - 1.5) * 24 * dt; if (c.g.position.y < -60) c.g.visible = false;
      if (c.t > 1.4 && !c.hit) { c.hit = true; cam.shake = Math.max(cam.shake, 0.6); sfx.thud(); } if (c.t < 0.1) c.hit = false;
    }
    if (!this.rested3 && player.grounded && Math.abs(p.x - 8.5) < 3 && Math.abs(p.z + 20.4) < 2.9 && feet > -0.3) { this.rested3 = true; this.ctx.checkpoint(REST3); sfx.flow(3); hud.toast('Solid ground. You will wake here', 2600); }
    if (!this.rested3b && player.grounded && Math.abs(p.x + 8.2) < 3.1 && Math.abs(p.z + 28) < 2.6 && feet > -0.3) { this.rested3b = true; this.ctx.checkpoint(REST3B); sfx.flow(3); hud.toast('Solid ground. You will wake here', 2600); }
    // the keel's back is steep and slick: nobody walks along it
    if (player.flip <= 0 && !player.mantle && Math.abs(p.x) < KEEL.half + 0.4 && p.z < KEEL.z0 && p.z > KEEL.z1 - 0.4 && feet < -0.45 && feet > KEEL.y) { player.push.x = (p.x < 0 ? -1 : 1) * 13; this.slick = 0.3; }
    else if (this.slick > 0) { this.slick -= dt; if (this.slick <= 0) player.push.x = 0; }
    if (player.grounded && player.flip <= 0 && feet < -1.2 && feet > -6) { if ((this.sunk = (this.sunk || 0) + dt) > 0.7) { this.sunk = 0; this.ctx.sunk = true; } } else this.sunk = 0; // a ledge under the island with no way back up
    if (player.flip <= 0 && !player.swing && feet < -2.4) { player.airJumps = 0; player.wallCool = 0.3; } // below the path there is nothing to climb: only a ring, or gravity
    // there is no ceiling out here, only sky: whoever falls up is let go at the top, and comes down again
    if (player.flip > 0 && p.y > 7.6) { player.flip = 0.001; if (!this.skied) { this.skied = true; hud.tip('sky', 'Nothing up there to stand on. Gravity lets go, and you come down.', 5); } }
    if (player.flip <= 0 && p.z < -4.5 && p.z > -9.5 && this.ctx.held?.some((h) => h.law === 0)) hud.tip('keel', 'Step off the edge, <b>then</b> turn gravity over. There is a floor on the other side.', 7);
    // the wind: you hear it coming, then it shoves. Sneaking braces you
    if (this.rested3) this.gust -= dt; if (this.gust < 0 && this.wind <= 0) { this.wind = 2.4; this.gust = 8 + Math.random() * 4; this.windDir = Math.random() < 0.5 ? -1 : 1; sfx.wind(2.4, this.windDir * -0.6); hud.tip('wind', 'The <b>wind</b> is rising. Hold <b>C</b> to brace.', 5); }
    if (this.wind > 0) { this.wind -= dt; const k = this.wind > 1.6 ? 0 : Math.sin(clamp(this.wind / 1.6, 0, 1) * Math.PI); player.push.x = this.windDir * k * Math.min(1, HARD[2] * 1.4) * (player.sneaking ? 0.25 : player.grounded ? 1.7 : 1.1); this.level = Math.max(this.level, k * 0.35); }
    this.windNow = this.wind > 0 && this.wind < 1.7 ? this.windDir : 0;
  }

  /* The water starts to climb when you leave the landing, and it doesn't stop until something lets it out: the sluice in the
     floor, or the mouth. You can swim, for a few breaths. */
  tide(dt, t, room) {
    const { player, sfx, hud, cam, world, fx } = this, p = player.pos, here = room === 3, T = this.stages[3]; if (room < 2) { player.water = -99; return; }
    const door = this.mouth ??= world.lawObjects.find((o) => /door/i.test(o.name) && Math.abs(o.worldCenter(_b).z - EDGES[4]) < 1), out = !world.sluice.has[1] || !door.has[1] || room === 4;
    if (here && !this.rising && !(this.ctx.grace > 0) && (p.z < -45.2 || p.y < 2)) { this.rising = true; sfx.rumble(); sfx.plunge(); cam.shake = Math.max(cam.shake, 0.4); hud.tip('tide', 'The water is <b>rising</b>. Swing from ring to ring: hold <b>RMB</b>.', 6); }
    if (out && this.rising && here && !this.drains) { sfx.rumble(); sfx.plunge(); cam.shake = Math.max(cam.shake, 0.6); hud.toast('The water is going down', 2200); }
    this.drains = out; world.sluice.shut = () => (Math.hypot(p.x - SLUICE[0], p.z - SLUICE[1]) > 10 ? 'Too far. Get closer to the lit wheel' : '');
    if (here && !world.sluice.has[1] && door.has[1]) { if (!this.loose) { this.loose = 0.001; this.woke = false; this.wake = Math.max(this.wake, 0.75); this.calm = 1.5; cam.shake = 1; sfx.roar(0.8); hud.toast('It felt that. Get back and hold on!', 2600); this.ctx.raiseAlarm(p); } const was = this.loose; this.loose += dt; if (was < 1 && this.loose >= 1 && !(this.awake > 0)) sfx.hush(0.6); if (this.loose > 1.6 && !this.woke) { this.woke = true; if (!(this.awake > 0)) this.wake = 1; } } else this.loose = 0;
    door.shut = () => (this.loose > 10 || (this.awake > 0 && !this.loose) ? '' : this.loose ? 'The jaws are still letting go. Stay alive!' : 'Its jaws are clenched while the water is up. Open the sluice'); // the room has to be beaten, not outrun
    if (out) this.tideY = Math.max(WATER, this.tideY - dt * (room === 4 ? 4 : 1.5)); else if (this.rising) this.tideY = Math.min(TIDE.high, this.tideY + dt * (this.tideY < TIDE.low ? 0.3 : TIDE.rate * HARD[3]));
    const y = this.tideY + (this.tideY > 1 ? Math.sin(t * 1.1) * 0.04 : 0); T.flood(y); this.ctx.tide = y; player.water = here && p.y > -1 ? y : -99; // not for whoever fell past the end of the abyss, under the floor
    for (const o of world.lawObjects) { // iron chests full of air: they ride the water
      if (!o.home || !o.body || !o.has[0] || !/crate/i.test(o.name) || o.home.p.z > EDGES[3] || o.home.p.z < EDGES[4]) continue;
      const q = o.body.translation(), up = y - 0.22 - q.y; if (up < -0.1 || q.z < EDGES[4] || q.z > EDGES[3]) continue;
      const v = o.body.linvel(); o.body.wakeUp(); o.body.setLinvel({ x: v.x * (1 - dt * 1.2), y: v.y + (clamp(up * 4, -2, 2.6) - v.y) * Math.min(1, dt * 8) + 9.8 * dt, z: v.z * (1 - dt * 1.2) }, true);
    }
    if (!here) { this.breath = 0; return; }
    if (!world.sluice.has[1]) { const [x, z] = [SLUICE[0] - p.x, SLUICE[1] - p.z], d = Math.hypot(x, z); if (this.tideY > 0.5 && p.y < this.tideY + 0.6 && d > 0.3 && d < 7) { player.push.x += x / d * (7 - d) * 0.7; player.push.z += z / d * (7 - d) * 0.7; } }
    if (player.swim && y > 0.9 && !(this.ctx.grace > 0)) {
      this.breath += dt; this.stroke -= dt; this.level = Math.max(this.level, clamp(this.breath / 4.5, 0.2, 1)); hud.tip('swim', 'Get out of the water. <b>Something in it has hands.</b> Jump!', 5);
      if (this.stroke < 0) { this.stroke = 0.5; ripple(p.x, p.z, 1); this.splash(0.035); sfx.splash(0.5); if (this.breath > 2.4) { cam.shake = Math.max(cam.shake, 0.3); } }
      if (this.breath > 5) { this.kill = 'DROWNED'; sfx.plunge(); fx.dust(_b.copy(p), 20, 3, 1); }
    } else this.breath = Math.max(0, this.breath - dt * 2.5);
    if (!this.rested4 && player.grounded && Math.abs(p.x + 8) < 3.4 && Math.abs(p.z + 61.5) < 2.3 && p.y > 3.5) { this.rested4 = true; this.ctx.checkpoint(REST4); sfx.flow(3); hud.toast('High ground. You will wake here', 2600); }
    if (this.rested4 && world.sluice.has[1]) hud.tip('sluice', 'There is a <b>sluice</b> under the iron frame. <b>Click</b> it: the water drains and the jaws let go.', 7);
  }

  face(dt, t, here, hidden) {
    const { player, sfx, hud, cam } = this, p = player.pos, T = this.stages[3], H = atmo.uHaunt.value;
    if (this.awake > 0) {
      this.awake -= dt; const up = this.awake > 0.8 ? Math.min(1, (7.4 - this.awake) * 2.2) : this.awake / 0.8; H.z = Math.max(0, up);
      if (here && !hidden && this.awake > 1 && this.awake < 6.6 && this.clear(_b.set(0, 10, EDGES[4] + 4.4), p)) { this.level = 1; this.ctx.raiseAlarm(p); }
      if (here && this.awake > 0.9 && this.awake < 6.8) { // it breathes in, and everything goes with the air
        const x = -p.x, z = EDGES[4] - p.z, d = Math.hypot(x, z) || 1, k = clamp(1.3 - d / 28, 0.25, 1) * 5.6 * (player.dashT > 0 ? 0 : player.swing || player.sneaking ? 0.35 : 1);
        player.push.x += x / d * k * 0.7; player.push.z += z / d * k; hud.tip('inhale', 'It is <b>breathing in</b>. Hold on to a ring, or go in as a <b>swarm</b>: <b>Shift</b>, straight down its throat.', 7);
        if ((this.gasp = (this.gasp || 0) - dt) < 0) { this.gasp = 0.12; this.fx.dust(_b.set(p.x + (Math.random() - 0.5) * 8, p.y + Math.random() * 2, p.z - 2 - Math.random() * 6), 1, 2, 0.6); }
        if (this.mouth?.has[1] && Math.abs(p.x) < 3 && p.y < 6.4 && p.z < EDGES[4] + 0.95 && player.dashT <= 0 && player.power[1] <= 0) { this.kill = 'SWALLOWED'; cam.shake = 1; }
      }
      if (this.awake <= 0) { H.z = 0; this.wake = 0; this.stage = 0; }
    } else {
      this.calm = (this.calm || 0) - dt; if (this.calm < 0) this.wake = Math.max(0, this.wake - dt * 0.14); if (hidden && this.wake > 0.9) this.wake = 0.9;
      const s = this.wake > 0.75 ? 2 : this.wake > 0.42 ? 1 : 0; if (s > this.stage) { sfx.grind(0.2 + s * 0.12); cam.shake = Math.max(cam.shake, 0.25 * s + 0.1); if (s === 1) hud.tip('face', 'The face <b>hears the water</b>. Every splash wakes it.', 6); else hud.toast('It is waking…', 1500); } this.stage = s;
      H.z = this.wake > 0.42 ? (this.wake - 0.42) * 0.28 * (0.7 + 0.3 * Math.sin(t * 9)) : 0; this.level = Math.max(this.level, this.wake > 0.42 ? this.wake * 0.85 : 0);
      if (this.wake >= 1) { this.awake = 7.4; sfx.roar(1); sfx.play('roar', { v: 0.45, rate: 0.6, vary: 0.02, wet: 1, gap: 0 }); sfx.blow(1, 0.9); this.ctx.onFace?.(); cam.shake = 1; hud.toast('IT IS AWAKE', 2200); this.alarm(p); }
    }
    T.wake(H.z, p);
    const c = this.mouth?.collider, open = this.awake > 0.9 && this.awake < 7; // jaws apart: a cloud of moths goes straight down
    if (c && open !== this.agape) { this.agape = open; player.setSwarm(open ? [...player.swarm, c] : player.swarm.filter((x) => x !== c)); }
  }

  giant(dt, t, here) {
    const { player, sfx, hud, cam } = this, p = player.pos, P = this.stages[4], H = atmo.uHaunt.value;
    if (this.escaping()) { this.level = this.escape.near; this.palm.visible = this.marks[3].visible = false; for (const h of P.hands) { this.grip(h, false); h.mode = 'rest'; } return; }
    const { ctx, world } = this, up = clamp((p.y - 0.8) / ALTAR, 0, 1), safe = p.z > EDGES[4] - 4 || this.sheltered(p);
    const want = here ? 0.25 + up * 0.45 : 0; this.stirred += ((this.jolt > 0 ? 1 : want) - this.stirred) * Math.min(1, dt * (this.jolt > 0 ? 5 : 0.9)); this.jolt = Math.max(0, (this.jolt || 0) - dt);
    P.stir(this.stirred, t, p.x); H.w = this.stirred * 0.5;
    if (here && this.looked < 1.6 && !this.rested5) { if (!this.looked) sfx.roar?.(0.6); this.looked += dt; if (cam.idle > 0.8) cam.pitch += (-0.3 - cam.pitch) * Math.min(1, dt * 2.2); } // the first thing you do in here is look up
    if (here && player.grounded) for (let k = RESTS5.length - 1; k > this.rise; k--) { const r = RESTS5[k]; if (Math.hypot(p.x - r.x, p.z - r.z) > 2.7 || Math.abs(p.y - r.y) > 1.2) continue; this.rise = k; if (k) this.rested5 = true; this.ctx.checkpoint(r); sfx.flow(3); hud.toast(k === 1 ? 'It cannot reach you here. You will wake here' : 'You will wake here', 2600); break; }
    if (here && player.dashT > 0 && p.y > ALTAR && p.z < EDGES[5] + 6.2 && p.z > EDGES[5] + 3.9 && !this.barred && this.gate.has[1]) { this.barred = true; hud.toast('A law holds these bars. Steal it, or make the giant break them', 3400); }
    const busy = P.hands.some((h) => h.mode !== 'rest') || this.shards.some((q) => q.t >= 0);
    if (here && !busy && !(ctx.grace > 0)) {
      if (!safe) this.fist -= dt; else this.fist = Math.max(this.fist, 0.9);
      if (this.fist < 0) {
        this.blows++; this.fist = (3.2 - up * 1.3) / HARD[4];
        if (this.rested5 && this.blows % 3 === 0) { // now and then it only shakes itself, and the roof comes down
          this.jolt = 1.2; cam.shake = Math.max(cam.shake, 0.75); sfx.rumble(); hud.tip('quake', 'The roof is coming down. Get out of the red rings!', 5);
          [[0.5, 0], [1.2, 1.4], [0, 3]].forEach(([k, w], n) => this.drop(p.x + player.vel.x * k + (Math.random() - 0.5) * w, p.z + player.vel.z * k + (Math.random() - 0.5) * w, p.y, n * 0.25));
        } else { const h = P.hands[(Math.abs(p.x) > 1.5 ? p.x > 0 : this.blows % 2) ? 1 : 0]; h.mode = 'aim'; h.t = 0; h.len = HAND.aim * (this.blows === 1 ? 1.35 : (1 - up * 0.22) / HARD[4]); h.at = (h.at || new V3()).copy(p); this.jolt = 1; sfx.rumble(); hud.tip('hand', 'Its <b>hand</b> follows you, then strikes. Get out of the ring, then jump onto the hand: it will lift you.', 7); }
      }
    }
    for (const h of P.hands) this.hand(dt, h, p, P);
    this.fall(dt, p);
  }
  /** the ledge with the cold lamp */
  sheltered(p) { return Math.hypot(p.x - REST5.x, p.z - REST5.z) < 2.7 && p.y > REST5.y - 1.2 && p.y < REST5.y + 3; }
  /** the stone under a point of the arena, as seen from height y */
  under(x, z, y) { return Math.max(0, y + 0.3 - (this.physics.castRay({ x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }, 30, this.player.collider) ?? y + 0.3)); }
  hand(dt, h, p, P) {
    const { player, sfx, cam, ctx, fx, world } = this, was = _b.copy(h.pos), ring = this.marks[3], palm = this.palm; h.t += dt; h.vel.set(0, 0, 0);
    const go = (x, y, z, k, tilt) => { const e = 1 - Math.exp(-dt * k); h.pos.x += (x - h.pos.x) * e; h.pos.y += (y - h.pos.y) * e; h.pos.z += (z - h.pos.z) * e; h.tilt += (tilt - h.tilt) * e; };
    if (h.mode === 'rest') { go(h.home.x, h.home.y + Math.sin(ctx.time * 0.8 + h.s) * 0.5, h.home.z, 1.6, 0.9 + Math.sin(ctx.time * 1.1 + h.s * 2) * 0.06); }
    else if (h.mode === 'aim') {
      const left = h.len - h.t;
      if (left > HAND.lock) { // it follows, a little ahead of you, and never through the wall
        let x = p.x + clamp(player.vel.x * 0.22, -2, 2), z = p.z + clamp(player.vel.z * 0.22, -2, 2); const dx = x, dz = z - PEN.z, r = Math.hypot(dx, dz), m = PEN.r - 1.5; if (r > m) { x = dx / r * m; z = PEN.z + dz / r * m; }
        h.at.x += (x - h.at.x) * Math.min(1, dt * 9); h.at.z = clamp(h.at.z + (z - h.at.z) * Math.min(1, dt * 9), PEN.z - 9.6, EDGES[4] - 3.4); h.at.y = this.under(h.at.x, h.at.z, p.y);
      }
      go(h.at.x, h.at.y + 7.5 + (left < HAND.lock ? 1.6 : 0), h.at.z + HAND.set, 5.5, left < HAND.lock ? -0.35 : -0.12);
      const u = clamp(h.t / h.len, 0, 1); ring.visible = palm.visible = true; ring.position.set(h.at.x, h.at.y + 0.07, h.at.z); palm.position.set(h.at.x, h.at.y + 0.06, h.at.z); ring.scale.setScalar(1); palm.scale.setScalar(Math.max(0.01, u)); ring.material.opacity = left < HAND.lock ? 1 : 0.35 + 0.4 * u; palm.material.opacity = 0.14 + 0.34 * u; this.level = Math.max(this.level, 0.5 + u * 0.5);
      if (h.t >= h.len) { h.mode = 'drop'; h.t = 0; h.from = h.pos.y; }
    } else if (h.mode === 'drop') {
      const u = Math.min(1, h.t / HAND.drop); h.pos.set(h.at.x, h.from + (h.at.y + 0.5 - h.from) * u * u, h.at.z + HAND.set); h.tilt *= 1 - u; this.level = 1;
      if (u >= 1) this.smash(h, p, P);
    } else if (h.mode === 'down') {
      h.tilt = 0; h.pos.y = h.at.y + 0.5; if (!h.col.isEnabled() && !this.inside(h, p)) this.grip(h, true);
      const fade = clamp(1 - h.t * 2.5, 0, 1); palm.material.opacity = 0.4 * fade; ring.material.opacity = fade; if (fade <= 0) ring.visible = palm.visible = false;
      if (h.t > HAND.down - (player.onHand === h.body ? 0.9 : 0)) { h.mode = 'lift'; h.t = 0; h.ride = 0; h.top = Math.min(ALTAR + 0.6, h.at.y + 7.2); sfx.rumble(); }
    } else if (h.mode === 'lift') { // up it goes, with whoever is on it
      const on = player.onHand === h.body; if (on && !h.ride) { h.ride = 1; ctx.onRide?.(); }
      if (on) this.level = Math.max(this.level, 0.35);
      const v = h.ride ? 4.2 : 6.5, ease = Math.min(1, h.t * 1.6); if (h.pos.y < h.top) h.pos.y = Math.min(h.top, h.pos.y + v * ease * dt);
      const tx = h.s * 4.6, tz = PEN.z - 4.6, d = Math.hypot(tx - h.pos.x, tz - h.pos.z), s = Math.min(d, (h.ride ? 3.4 : 5) * ease * clamp((h.pos.y - h.at.y - 1.5) / 2, 0, 1) * dt) / (d || 1); h.pos.x += (tx - h.pos.x) * s; h.pos.z += (tz - h.pos.z) * s;
      if (h.pos.y >= h.top && d < 0.1) h.wait = (h.wait || 0) + dt; else h.wait = 0;
      if (h.wait > (h.ride ? 1.6 : 0.1) || (!h.ride && h.t > 1.6)) { h.mode = 'rest'; h.t = 0; h.wait = 0; this.grip(h, false); if (h.ride && on) player.vy = Math.max(player.vy, 5); }
    }
    if (h.mode === 'lift' || h.mode === 'down') { h.vel.copy(h.pos).sub(was).divideScalar(Math.max(dt, 1e-4)); h.body.setTranslation(h.pos, true); }
    P.poseHand(h);
  }
  inside(h, p) { const [x, y, z] = HAND.half; return Math.abs(p.x - h.pos.x) < x + 0.4 && Math.abs(p.z - h.pos.z - HAND.mid) < z + 0.4 && p.y - 0.8 < h.pos.y + y - 0.05 && p.y + 0.8 > h.pos.y - y; }
  smash(h, p, P) {
    const { player, sfx, cam, ctx, fx, world } = this; h.mode = 'down'; h.t = 0; h.tilt = 0; const dx = p.x - h.at.x, dz = p.z - h.at.z, near = Math.hypot(dx, dz), k = clamp(1.25 - near / 14, 0.25, 1), feet = p.y - 0.8 - h.at.y;
    cam.shake = Math.max(cam.shake, k); sfx.slam(k); sfx.shatter(); sfx.blow(k * 0.95); _a.set(h.at.x, h.at.y + 0.2, h.at.z); fx.dust?.(_a, 56, 9, 1.6); ctx.onHand?.(_a, k); fx.burst(_a, 2, 26);
    // whatever it covers, it crushes, from as high up as it fell. Only a cloud of moths, or no body at all, gets away with it
    if (!(ctx.grace > 0) && !(player.power[1] > 0) && feet > -1.2) {
      if (handAt(dx, dz, 0.25) < 1 && feet < 6) { if (player.dashT > 0) ctx.onEscape?.('Through its fingers'); else { this.kill = 'CRUSHED'; cam.shake = 1; } }
      else if (handAt(dx, dz, HAND.shock) < 1 && feet < 4) this.shock(dx, dz, feet, 'The blow threw you');
    }
    for (const g of world.guards) if (g.mobile && g.ko <= 0 && Math.abs(g.offset - h.at.y) < 2 && handAt(g.group.position.x - h.at.x, g.group.position.z - h.at.z, 0.5) < 1) g.knockDown(10, ctx, 'It swatted a keeper');
    for (const o of world.lawObjects) { if (!o.body?.isDynamic?.()) continue; const c = o.body.translation(), x = c.x - h.at.x, z = c.z - h.at.z, l = Math.hypot(x, z) || 1; if (l < 4 && Math.abs(c.y - h.at.y) < 2) { o.body.wakeUp(); o.body.setLinvel({ x: x / l * 6, y: 3.5, z: z / l * 6 }, true); } }
    const gate = this.gate; // its own cage, under its own hand
    if (gate.has[1] && h.at.y > ALTAR - 1 && Math.abs(h.at.z - (PEN.z - 8.3)) < 3) { gate.take(1, _a); ctx.spent.push({ src: gate, law: 1, t: 1e9 }); ctx.onCage?.(_a); }
  }
  drop(x, z, y, wait = 0) {
    const s = this.shards.find((q) => q.t < 0); if (!s) return; const dz = z - PEN.z, r = Math.hypot(x, dz), m = PEN.r - 1.2; if (r > m) { x *= m / r; z = PEN.z + dz * m / r; }
    s.t = 1.2 + wait; s.len = s.t; s.y = this.under(x, z, y); s.x = x; s.z = z; s.hit = false; s.r.position.set(x, s.y + 0.05, z); s.d.position.set(x, s.y + 0.04, z); s.m.position.set(x, 40, z); s.r.visible = s.d.visible = s.m.visible = true;
  }
  fall(dt, p) {
    for (const s of this.shards) {
      if (s.t < 0) continue; s.t -= dt; const u = 1 - clamp(s.t / s.len, 0, 1);
      if (!s.hit) {
        s.r.scale.setScalar(1.25); s.d.scale.setScalar(1.25 * u); s.r.material.opacity = Math.min(1, u * 5); s.d.material.opacity = 0.16 + u * 0.3; s.m.position.y = s.y + 1.1 + Math.max(0, s.t) * 26; s.m.rotation.y += dt * 4; this.level = Math.max(this.level, 0.5);
        if (s.t <= 0.02) { s.hit = true; s.t = 1.1; s.len = 99; this.sfx.shatter(); this.cam.shake = Math.max(this.cam.shake, 0.55); this.fx.burst(_b.set(s.x, s.y + 0.4, s.z), 2, 18); this.makeNoise(_b, 5); s.m.position.y = s.y + 0.8; s.m.rotation.z = 0.2;
          if (Math.hypot(p.x - s.x, p.z - s.z) < 1.5 && this.player.dashT <= 0 && Math.abs(p.y - 0.8 - s.y) < 2.2 && !(this.player.power[1] > 0)) this.kill = 'CRUSHED'; }
      } else { s.r.material.opacity = s.d.material.opacity = Math.max(0, s.t - 0.7); s.m.position.y -= dt * 0.25; if (s.t <= 0.05) { s.t = -1; s.m.visible = s.r.visible = s.d.visible = false; s.m.rotation.z = 0; } }
    }
  }
  escaping() { return this.escape?.active; }
}

/** the two keepers nearest the Moth light the stone around them */
const LIGHT = new THREE.Color(0.32, 1.5, 1.7), HOT = new THREE.Color(3.4, 0.3, 0.16);
export function lanterns(guards, p) {
  let a = null, b = null, da = 400, db = 400;
  for (const g of guards) { if (g.ko > 0) continue; const q = g.group.position, d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < da) { b = a; db = da; a = g; da = d; } else if (d < db) { b = g; db = d; } }
  [a, b].forEach((g, i) => {
    const L = atmo.uLamp.value[i]; if (!g) { L.w = 0; return; }
    const q = g.group.position, y = g.lookYaw; L.set(q.x - Math.sin(y) * 0.45, g.offset + 1.72 + g.eyeLocal, q.z - Math.cos(y) * 0.45, g.vis * clamp((400 - (i ? db : da)) / 120, 0, 1));
    atmo.uLampD.value[i].set(-Math.sin(y), 0, -Math.cos(y), Math.cos(g.half)); atmo.uLampR.value[i] = g.range * (g.coneLen ?? 1);
    atmo.uLampC.value[i].copy(LIGHT).lerp(HOT, g.mode === 'chase' ? 1 : g.seen * 0.8);
  });
}
