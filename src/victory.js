import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { KEEPSAKES } from './keepsakes.js';

/* A room cleared. The world holds its breath, the view swings round to the thief, what they carried out rises over a lifted
   hand, and then it drops to the belt and the run goes on. Nothing can touch you, and the clock does not run. */
const LONG = 4.5, SHOWN = 0.85, BELT = 3.1, SWING = 1.25, LEGS = 24, { clamp, smootherstep, lerp } = THREE.MathUtils;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _e = new THREE.Euler();
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Victory {
  constructor({ scene, player, cam, sfx, fx, moths, hud, shock }) {
    Object.assign(this, { scene, player, cam, sfx, fx, moths, hud, shock }); this.on = false; this.queue = []; this.t = 0; this.w = 0;
    this.still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    // the same shape as its icon, cut out of metal
    const read = new SVGLoader();
    this.prizes = KEEPSAKES.map((k) => {
      const shapes = read.parse(k.icon).paths.flatMap((p) => SVGLoader.createShapes(p));
      const g = new THREE.ExtrudeGeometry(shapes, { depth: 2.4, bevelThickness: 0.9, bevelSize: 0.55, bevelSegments: 3, curveSegments: 10 });
      g.center().scale(0.021, -0.021, 0.021); const ix = g.index, p = g.attributes.position; if (!ix) for (let i = 0; i < p.count; i += 3) for (const a of Object.values(g.attributes)) for (let c = 0; c < a.itemSize; c++) { const v = a.getComponent(i, c); a.setComponent(i, c, a.getComponent(i + 1, c)); a.setComponent(i + 1, c, v); } // flipped upright, so wind it back
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: k.color, metalness: 0.25, roughness: 0.32, emissive: k.color, emissiveIntensity: 0.22 })); m.visible = false; m.castShadow = false; scene.add(m); return m;
    });
    player.charms.forEach((c, i) => { c.geometry = this.prizes[i].geometry; c.material = this.prizes[i].material; c.scale.setScalar(0.34); }); // worn small on the belt
  }
  /** i: which keepsake; done: what to do when it is over */
  add(i, done) { this.queue.push({ i, done, wait: 0 }); }
  /** call every step; starts the next one as soon as the thief has firm ground under them */
  ready(dt, ok) { const n = this.queue[0]; if (!n) return false; n.wait += dt; if (ok && n.wait > 0.35) this.begin(this.queue.shift()); return this.on; }
  begin(n) {
    const P = this.player, c = this.cam, k = KEEPSAKES[n.i]; Object.assign(this, { law: [1, 1, 0, 2][n.i], on: true, t: 0, now: n, k, shown: false, belted: false, hurry: false });
    P.vel.set(0, 0, 0); P.vy = 0; this.face = P.facing; this.base = P.visual.position.y; c.ignore = P.collider;
    // stand where there is the most room, and as near to face on as that allows
    let best = -1; _a.copy(P.pos); _a.y += 0.5;
    for (const d of [0.35, -0.35, 0.9, -0.9, 1.6, -1.6, 2.4, -2.4]) { const a = this.face + Math.PI + d, r = c.reach(c.small, _a, _b.set(Math.sin(a), 0, Math.cos(a)), 3.8) - Math.abs(d) * 0.12; if (r > best + 0.1) { best = r; this.angle = a; } }
    this.room = clamp(best - 0.1, 1.3, 3.6); this.way = null; this.hud.prize(true); this.sfx.form(); this.moths.burst(P.pos, 70, { spread: 5, life: 1.3, vy: 1.5 });
  }
  /** one step of it; skip: the player has seen enough */
  update(dt, skip) {
    const P = this.player, R = P.rig, prize = this.prizes[this.now.i]; this.t += dt; if (skip && this.t > 0.3) this.hurry = true; if (this.hurry && this.t >= SWING && this.t < BELT) this.t = BELT; const t = this.t; // never cuts into the swing
    const inn = smootherstep(t, 0, SWING), out = 1 - smootherstep(t, LONG - SWING, LONG); this.w = clamp(inn * out, 0, 1);
    // the thief turns to the light, lifts off the floor, and raises a hand
    const yaw = this.angle + Math.PI, up = this.w; R.animate(dt, 0, false, {}); R.mutate(dt, { g: 0, s: 0, v: 0, unstable: false, xray: false, open: this.w });
    P.visual.position.y = this.base + up * (0.2 + Math.sin(t * 2.2) * 0.035); P.visual.rotation.y = this.face + turn(yaw - this.face) * up; P.model.rotation.set(0, 0, 0); P.model.position.set(0, 0, 0);
    const B = R.bone, hold = up * (1 - smootherstep(t, BELT - 0.25, BELT + 0.3)), to = (b, ax, v) => { B[b].rotation[ax] = lerp(B[b].rotation[ax], v, hold); };
    to('armR', 'x', 2.5); to('armR', 'z', 0.25); to('foreR', 'x', 0.35); to('armL', 'x', -0.25); to('armL', 'z', -0.5); to('head', 'x', 0.16);
    P.visual.updateMatrixWorld(true); B.chest.localToWorld(P._anchor.set(0, 0.2, 0.09)); P._right.set(Math.cos(P.visual.rotation.y), 0, -Math.sin(P.visual.rotation.y)); P.scarf.update(dt, P._anchor, P._right, 0.7 * up, 1, null);
    if (!this.shown && t >= SHOWN) { this.shown = true; prize.visible = true; this.hud.keepsake(this.k); this.sfx.relic(); this.sfx.flow(4); }
    if (this.shown && !this.belted) {
      const s = smootherstep(t, SHOWN, SHOWN + 0.5), f = smootherstep(t, BELT - 0.1, BELT + 0.35); B.foreR.localToWorld(_a.set(0, -0.3, -0.04)); _a.y += 0.3 * s + Math.sin(t * 2.6) * 0.025;
      if (s > 0 && !this.lit) { this.lit = true; this.shock(_a, this.law, 0.6); this.fx.burst(_a, this.law, 50); }
      P.charms[this.now.i].getWorldPosition(_b); prize.position.lerpVectors(_a, _b, f); prize.scale.setScalar(Math.max(0.001, s * (1 + 0.25 * Math.sin(Math.PI * s)) * lerp(1, 0.25, f))); prize.rotation.set(0, this.angle + (1 - s) * 5 + Math.sin(t * 1.5) * 0.5, 0);
      if (f >= 1) { this.belted = true; prize.visible = false; P.charms[this.now.i].visible = true; this.fx.burst(_b, this.law, 24); this.sfx.style(); this.hud.discEl.classList.remove('on'); }
    }
    this.fx.update(dt); this.moths.update(dt, P.pos);
    if (t < LONG) return; this.on = false; this.w = 0; this.lit = false; this.cam.near = 1; this.hud.prize(false); this.now.done?.();
  }
  /** plan the swing before it starts: which way round has more room, and how far out the lens can be at every point of it,
      rounded off so that it glides past a pillar instead of snapping to it */
  plan(a0, r0, h0) {
    const P = this.player.pos, o = _a.set(P.x, P.y + 0.5, P.z).clone(), short = turn(this.angle - a0), long = short - Math.sign(short || 1) * Math.PI * 2, n = LEGS; let pick = null;
    for (const by of [short, long]) {
      const raw = [], d = []; let lost = Math.abs(by) * 0.8;
      for (let j = 0; j <= n; j++) {
        const u = j / n, a = a0 + by * u, r = lerp(r0, this.room, u), y = lerp(h0, 0.5, u) - 0.5, l = Math.hypot(r, y), free = j ? this.cam.reach(this.cam.small, o, _b.set(Math.sin(a) * r / l, y / l, Math.cos(a) * r / l), l) : l;
        raw.push(Math.max(0.7, Math.min(l, free))); lost += (l - raw[j]) / n * 3;
      }
      const span = (j) => Math.min(4, j, n - j), low = raw.map((_, j) => Math.min(...raw.slice(j - span(j), j + span(j) + 1)));
      for (let j = 0; j <= n; j++) { const k = low.slice(j - span(j), j + span(j) + 1); d.push(k.reduce((x, y) => x + y) / k.length); }
      if (!pick || lost < pick.lost) pick = { by, d, lost };
    }
    return pick;
  }
  /** after the usual camera has had its say */
  shot(C) {
    this.cam.near = 1; if (this.still) return; const P = this.player.pos, w = this.w, dx = C.position.x - P.x, dz = C.position.z - P.z, h = C.position.y - P.y, a0 = Math.atan2(dx, dz), r0 = Math.hypot(dx, dz);
    _e.setFromQuaternion(C.quaternion, 'YXZ'); const ty = P.y + 0.62, yaw0 = turn(_e.y - a0), pitch0 = _e.x - Math.atan2(ty - C.position.y, r0), W = this.way ??= this.plan(a0, r0, h);
    const at = w * LEGS, j = Math.min(LEGS - 1, Math.floor(at)), f = at - j, D = W.d, g = (k) => D[clamp(k, 0, LEGS)], m0 = (D[j + 1] - g(j - 1)) / 2, m1 = (g(j + 2) - D[j]) / 2, f2 = f * f, f3 = f2 * f;
    const l = (2 * f3 - 3 * f2 + 1) * D[j] + (f3 - 2 * f2 + f) * m0 + (3 * f2 - 2 * f3) * D[j + 1] + (f3 - f2) * m1 + (Math.hypot(r0, h - 0.5) - D[0]) * (1 - w);
    const a = a0 + W.by * w, r = lerp(r0, this.room, w), y = lerp(h, 0.5, w) - 0.5, k = l / Math.hypot(r, y); C.position.set(P.x + Math.sin(a) * r * k, P.y + 0.5 + y * k, P.z + Math.cos(a) * r * k);
    // always on the thief; by the end they stand to the left, with the words to the right
    C.rotation.set(Math.atan2(ty - C.position.y, r * k) + lerp(pitch0, Math.atan(0.34 / (r * k)), w), a + lerp(yaw0, -0.197, w), 0, 'YXZ'); C.fov = lerp(this.cam.fov, 50, w); C.updateProjectionMatrix();
  }
}
