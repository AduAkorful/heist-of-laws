import * as THREE from 'three';

/* The first five seconds. One unbroken shot: a dead statue wakes and finds you, the camera falls away past the bell and
   the gate, and lands behind the thief as the moths become them. It says the two things the room is about, and Space
   cuts it short. Nothing else runs meanwhile, so it costs nobody any time or safety. */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { clamp, lerp, smoothstep, smootherstep } = THREE.MathUtils;
const WAKE = 0.65, EYES = 1.35, FALL = 2.25, GATHER = 3.0, FORM = 3.85, LONG = 5.1;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q1 = new THREE.Quaternion(), _a = V(), _b = V(), UP = V(0, 1, 0);

export class Intro {
  constructor({ player, cam, sfx, fx, moths, hud, stage }) {
    Object.assign(this, { player, cam, sfx, fx, moths, hud, stage }); this.on = false; this.t = 0;
    this.still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  }
  begin() {
    const C = this.stage; if (this.still || !C) return; this.on = true; this.t = 0; this.done = {}; this.w = C.watchers[0]; const h = this.w.head;
    this.path = [V(h.x + 3.9, h.y - 0.9, h.z + 1.9), V(h.x + 3.0, h.y - 0.35, h.z + 1.5), V(h.x + 6.4, 4.6, h.z + 4.4)];
    this.hud.film(true);
  }
  once(k, at) { return this.t >= at && !this.done[k] && (this.done[k] = true); }
  update(dt, skip) {
    const { w, sfx, fx, player: P } = this, C = this.stage; this.t += dt; if (skip && this.t > 0.4 && this.t < LONG - 0.5) { this.cut = this.t < FALL; this.t = LONG - 0.5; } const t = this.t;
    // it has been looking at the floor for centuries. It lifts its head, then the lantern catches
    const up = smootherstep(t, WAKE, EYES + 0.25), gone = 1 - smootherstep(t, 3.4, 4.4), to = Math.atan2(-(this.path[0].x - w.x), -(this.path[0].z - w.z)); let turn = to - w.base; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    w.yaw = w.base + lerp(-0.35, turn, up) * gone; w.nod = lerp(-0.62, -0.02, up) * gone - 0.3 * (1 - gone);
    const lit = clamp((t - EYES) / 0.12, 0, 1), flick = t < EYES + 0.5 ? (Math.sin(t * 71) > -0.2 ? 1 : 0.25) : 1; w.lit = lit * flick * gone; w.red = lit * gone;
    if (this.once('grind', WAKE)) { sfx.grind(0.4); fx.dust(_a.copy(w.head).setY(w.head.y + 0.35), 16, 1.1, 0.5); }
    if (this.once('eyes', EYES)) { sfx.wake(); this.cam.shake = 0.5; this.hud.line('They move when you <b>look away</b>'); fx.dust(_a.copy(w.head), 12, 1.6, 0.5); }
    if (this.once('fall', FALL)) sfx.wind(1.6);
    if (this.once('bell', FALL + 0.45)) this.hud.line('The <b>bell</b> opens the gate. Steal what holds it up');
    if (t > GATHER && t < FORM) { this.more = (this.more || 0) + dt * 190; for (; this.more > 1; this.more--) { const a = Math.random() * 6.283, r = 2 + Math.random() * 2.6; this.moths.emit(P.pos.x + Math.cos(a) * r, 0.4 + Math.random() * 3.4, P.pos.z + Math.sin(a) * r, -Math.sin(a) * 5, 0, Math.cos(a) * 5, 0.95, 0.1 + Math.random() * 0.07, 1); } }
    if (this.once('form', FORM)) { sfx.form(); this.moths.burst(P.pos, 40, { spread: 4, life: 0.8, vy: 1.2 }); }
    C.sync(0, t); this.moths.update(dt, P.pos); fx.update(dt);
    if (t < LONG) return; this.on = false; w.yaw = w.base; w.nod = -0.3; w.lit = w.red = 0; C.sync(0); this.cam.near = 1; this.hud.film(false);
  }
  /** after the usual camera has had its say: it is where the shot ends */
  shot(C) {
    const t = this.t, w = this.w, P = this.player.pos, [a, b, c] = this.path; this.cam.near = smoothstep(t, FORM - 0.05, FORM + 0.3);
    const u = smootherstep(t, FALL, LONG - 0.15), push = smoothstep(t, 0, FALL), end = _b.copy(C.position); _q1.copy(C.quaternion);
    // two bends of one curve, from the face to the thief's shoulder
    const p0 = _a.lerpVectors(a, b, push), k = 1 - u; C.position.set(0, 0, 0).addScaledVector(p0, k * k * k).addScaledVector(b, 3 * k * k * u).addScaledVector(c, 3 * k * u * u).addScaledVector(end, u * u * u);
    const bell = this.stage.bell.position, s1 = smootherstep(t, FALL + 0.05, FALL + 1.0), s2 = smootherstep(t, FALL + 1.0, LONG - 0.2);
    const at = _a.set(w.head.x, w.head.y + 0.55, w.head.z).lerp(bell, s1).lerp(V(P.x, P.y + 0.6, P.z - 3), s2);
    C.quaternion.setFromRotationMatrix(_m.lookAt(C.position, at, UP)).slerp(_q1, smootherstep(t, LONG - 1.3, LONG));
    C.fov = lerp(38 - push * 3, this.cam.fov, smootherstep(t, FALL, LONG - 0.4)); C.updateProjectionMatrix();
  }
}
