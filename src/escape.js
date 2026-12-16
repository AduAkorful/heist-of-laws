import * as THREE from 'three';
import { LAW } from './laws.js';
import { halo } from './kit.js';

/* The finale. Lifting the Law Core breaks every gravity in the vault at once: crates and keepers drift
   up, the Moth floats, the back wall blows out into the sky, and a moth-sailed skiff waits in the void.
   Fly to it before the vault comes apart. */

export const ESCAPE_TIME = 30;
const FAR = 124, ROCKS = 96; // how far out the skiff waits, and how much of the vault is drifting in the way

export class Escape {
  constructor({ scene, physics, world, player, hud, sfx, cam }) {
    Object.assign(this, { scene, physics, world, player, hud, sfx, cam });
    this.active = false; this.t = 0; this.taken = [];
    const { X = 12, H = 10, Z5 = -76 } = world.dims || {};
    this.X = X; this.H = H; this.Z5 = Z5;
    this.skiff = buildSkiff(); this.skiff.position.set(5, 13, Z5 - FAR); this.skiff.scale.setScalar(1.7); this.skiff.visible = false; scene.add(this.skiff); // moored out there, behind the giant
    this.goal = this.skiff.position.clone();
    // the blown-out wall: chunks that tumble away into the sky
    const N = 46;
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1c181b, roughness: 0.9 }), N);
    this.debris.visible = false; this.debris.frustumCulled = false; scene.add(this.debris);
    this.chunks = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1 }));
    this._o = new THREE.Object3D();
    // the wreck of the vault, drifting between here and the skiff. Hitting it costs you the second you don't have
    this.field = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x5a5258, flatShading: true }), ROCKS);
    this.field.visible = false; this.field.frustumCulled = false; scene.add(this.field);
    this.rocks = Array.from({ length: ROCKS }, (_, i) => {
      const u = (i + 0.5) / ROCKS, a = i * 2.39996, big = i % 10 === 5, r = big ? 1.1 : 1.5 + 10 * Math.sqrt((i * 0.618) % 1), s = big ? 3.1 : 0.7 + ((i * 0.37) % 1) ** 2 * 2.3; // the big ones lie right across the straight way out: you have to pick a side
      return { p: new THREE.Vector3(5 * u + Math.cos(a) * r, 4 + 9 * u + Math.sin(a) * r * 0.8, Z5 - 16 - u * (FAR - 28)), s, ph: i * 1.7, cool: 0 };
    });
    // a beacon line from the skiff's lantern so the goal reads at a glance
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.45, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc777).multiplyScalar(1.5), transparent: true, opacity: 0.35, fog: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 35; this.skiff.add(beam); this.beam = beam;
    this.skiff.add(this.glow = halo(0, 2, 0, 15, 0xffb050, 0.75)); // it has to be the brightest thing out there
    // the collapse front: a wall of grey static that sweeps down the vault and unmakes whatever it passes
    this.front = new THREE.Mesh(new THREE.PlaneGeometry(150, 100, 1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying float vDist; void main(){ vUv = uv; vec4 m = modelViewMatrix * vec4(position,1.0); vDist = abs(cameraPosition.z - (modelMatrix * vec4(position,1.0)).z); gl_Position = projectionMatrix * m; }',
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){
          // a wall of black storm, torn open in places onto fire
          vec2 p = vUv * vec2(34.0, 24.0); p += vec2(n2(p * 0.6 + uTime * 0.4), n2(p * 0.6 - uTime * 0.5 + 9.0)) * 2.2;
          float n = n2(p + vec2(0.0, -uTime * 1.3)) * 0.55 + n2(p * 2.3 + vec2(uTime * 0.8, -uTime * 2.0)) * 0.3 + n2(p * 5.1 - uTime * 2.2) * 0.15;
          float gone = smoothstep(0.3, 0.5, n), crack = exp(-abs(n - 0.4) * 34.0), bolt = step(0.86, h(vec2(floor(uTime * 7.0), 3.0))) * exp(-abs(n - 0.55) * 60.0);
          vec3 c = vec3(0.01, 0.007, 0.009) + vec3(0.06, 0.035, 0.04) * smoothstep(0.45, 0.8, n) + vec3(1.0, 0.13, 0.03) * crack * 1.9 + vec3(1.0, 0.75, 0.65) * bolt * 2.5;
          float edge = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
          float near = smoothstep(0.5, 9.0, vDist); // when it catches the camera you can still see the Moth through it
          gl_FragColor = vec4(c, clamp(gone * 0.9 + crack * 0.6 + 0.1, 0.0, 0.97) * edge * mix(0.28, 1.0, near));
          #include <colorspace_fragment>
        }`,
    }));
    this.front.visible = false; this.front.renderOrder = 6; scene.add(this.front);
    this.frontZ = 0;
    // void relics: gold drifting along the way out, worth the detour if you dare
    const NR = 8;
    this.relics = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.34), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc040).multiplyScalar(2.2) }), NR);
    this.relics.visible = false; this.relics.frustumCulled = false; scene.add(this.relics);
    this.relicPts = Array.from({ length: NR }, (_, i) => {
      const a = (i / NR + 1 / 16) * Math.PI * 2; // never on the straight line to the skiff
      return { p: new THREE.Vector3(5 * (i / NR) + Math.cos(a * 3) * 5.5, 5 + 8 * (i / NR) + Math.sin(a * 3) * 4, Z5 - 14 - (i / NR) * (FAR - 24)), taken: false, ph: i };
    });
    this.onRelic = null;
  }

  start() {
    if (this.active) return;
    this.active = true; this.t = ESCAPE_TIME; this.player.guide = this.skiff.position; this.cam.homing = this.skiff.position;
    const { world, player, physics } = this;
    // every gravity in the vault fails
    this.taken = [];
    for (const o of world.lawObjects) if (o.has[LAW.GRAVITY] && o.take(LAW.GRAVITY)) this.taken.push(o);
    player.zeroG = true; player.vy = Math.max(player.vy, 1.5);
    // the back wall goes
    const w = world.backWall;
    if (w) { w.visible = false; if (w.userData.collider) { physics.world.removeCollider(w.userData.collider, false); w.userData.collider = null; } }
    this.debris.visible = this.field.visible = this.front.visible = this.relics.visible = true; this.near = 0; this.lunge = 0; this.nextLunge = 5.5;
    this.frontZ = this.world.rooms?.[4]?.z0 ?? this.Z5 + 18;
    for (const r of this.relicPts) r.taken = false;
    this.chunks.forEach((c, i) => {
      c.p.set((Math.random() - 0.5) * this.X * 2, Math.random() * this.H, this.Z5 - 0.5);
      c.v.set((Math.random() - 0.5) * 3, (Math.random() - 0.3) * 3, -4 - Math.random() * 9);
      c.r.set(Math.random() * 6, Math.random() * 6, 0); c.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3);
      c.s = 0.4 + Math.random() * 1.4 * (i % 5 === 0 ? 2 : 1);
    });
    this.skiff.visible = true; this.stage?.free(true); this.since = 0;
    this.cam.shake = 1.4;
    this.sfx.roar?.(1); this.sfx.blow(1.1, 0.35); this.cam.jolt(1.2); for (let i = 0; i < 5; i++) setTimeout(() => this.active && this.sfx.snap?.(), 150 + i * 190);
    this.hud.flight(true, this.tries || 0);
    this.hud.countdown?.(this.t);
  }

  /** returns 'won' when the Moth reaches the skiff, 'lost' if the vault comes apart first */
  update(dt, time) {
    // the skiff bobs at its mooring even before the wall goes
    this.skiff.position.y = this.goal.y + Math.sin(time * 0.9) * 0.25; this.skiff.rotation.z = Math.sin(time * 0.7) * 0.06;
    if (!this.active) return null;
    this.t -= dt;
    this.hud.countdown?.(Math.max(0, this.t));
    if (this.t < 10 && ((this.t * 2) | 0) !== (((this.t + dt) * 2) | 0)) { this.cam.shake = Math.max(this.cam.shake, 0.3); this.sfx.thud(); }
    const o = this._o;
    this.chunks.forEach((c, i) => {
      c.p.addScaledVector(c.v, dt); c.v.multiplyScalar(Math.exp(-dt * 0.15));
      c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
      const e = this.cam.camera.position, q = Math.min(1, Math.max(0, (Math.hypot(c.p.x - e.x, c.p.y - e.y, c.p.z - e.z) - c.s - 1.5) / 5)), cs = c.s * q; // never a block right in front of the lens
      o.position.copy(c.p); o.rotation.copy(c.r); o.scale.set(cs, cs * 0.6, cs * 0.8); o.updateMatrix(); this.debris.setMatrixAt(i, o.matrix);
    });
    this.debris.instanceMatrix.needsUpdate = true;
    // it breaks out, then it hunts: never far behind, never quite as fast as a Moth flying flat out, until it lunges
    const gap = this.frontZ - this.player.pos.z; this.since += dt;
    if (this.since > 2.3) {
      if (this.since > this.nextLunge) { this.nextLunge = this.since + 4.6; this.lunge = 1.5; this.sfx.roar?.(1.1); this.cam.shake = Math.max(this.cam.shake, 0.9); }
      this.lunge = Math.max(0, this.lunge - dt);
      const want = (this.lunge > 0 ? 5.5 : 11) + Math.min(4, this.tries || 0), base = (this.t < 7 ? 8 : 7.4) * (1 - 0.07 * Math.min(4, this.tries || 0)); // a little slower each time it has had you
      this.frontZ -= THREE.MathUtils.clamp(base + (gap - want) * (this.lunge > 0 ? 1.4 : 0.8), 3.6, 19) * dt;
    }
    this.near = THREE.MathUtils.clamp(1.25 - gap / 20, 0.35, 1);
    this.front.position.set(0, 4, this.frontZ); this.front.material.uniforms.uTime.value = time;
    const p = this.player.pos;
    this.rocks.forEach((r, i) => {
      const y = r.p.y + Math.sin(time * 0.5 + r.ph) * 0.8, dx = p.x - r.p.x, dy = p.y - y, dz = p.z - r.p.z, d = Math.hypot(dx, dy, dz), min = r.s * 0.95 + 0.55; r.cool -= dt;
      if (d < min) { // you bounce off, and lose your speed
        const nx = d ? dx / d : 0, ny = d ? dy / d : 0, nz = d ? dz / d : 1;
        p.x += nx * (min - d); p.y += ny * (min - d); p.z += nz * (min - d); this.player.knock?.(nx, ny, nz);
        const side = Math.hypot(nx, ny) || 1; p.x += (nx / side || 1) * 5 * dt; p.y += (ny / side) * 5 * dt; // and roll round it instead of sticking
        if (r.cool <= 0) { r.cool = 0.6; this.frontZ -= 0.8; /* it gains on every mistake */ this.cam.shake = Math.max(this.cam.shake, 0.8); this.sfx.shatter?.(); this.onHit?.(p); }
      }
      o.position.set(r.p.x, y, r.p.z); o.rotation.set(time * 0.2 + r.ph, time * 0.13 + r.ph * 2, 0); const s = r.s * (dz < -0.6 && Math.hypot(dx, dy) < 4.5 + r.s ? THREE.MathUtils.clamp(1.4 + dz * 0.6, 0, 1) : 1); // nothing gets between you and the camera
      o.scale.set(s, s * 0.8, s); o.updateMatrix(); this.field.setMatrixAt(i, o.matrix);
    });
    this.field.instanceMatrix.needsUpdate = true;
    if (this.stage?.chase(this.since, time, this.frontZ, p, dt)) { this.cam.shake = 1.5; this.sfx.roar?.(1.2); this.sfx.shatter?.(); this.hud.toast('BEHIND YOU', 1600); }
    this.relicPts.forEach((r, i) => {
      if (!r.taken && (r.p.z > this.frontZ)) r.taken = true; // eaten by the front
      if (!r.taken && p.distanceTo(r.p) < 1.4) { r.taken = true; this.onRelic?.(r.p); }
      o.position.copy(r.p); o.position.y += Math.sin(time * 2 + r.ph) * 0.2; o.rotation.set(0, time * 2 + r.ph, 0);
      o.scale.setScalar(r.taken ? 0 : 1); o.updateMatrix(); this.relics.setMatrixAt(i, o.matrix);
    });
    this.relics.instanceMatrix.needsUpdate = true;
    if (this.frontZ - p.z < 6 && ((time * 4) | 0) !== (((time - dt) * 4) | 0)) this.cam.shake = Math.max(this.cam.shake, 0.25); // it's right behind you
    this.hud.distance(this.frontZ - p.z);
    const off = p.distanceTo(this.skiff.position); this.beam.material.opacity = 0.35 * THREE.MathUtils.smoothstep(off, 18, 60); this.glow.material.opacity = 0.2 + 0.55 * THREE.MathUtils.smoothstep(off, 6, 40);
    if (off < 5.6) return 'won';
    if (p.z > this.frontZ || this.t <= 0) { this.tries = (this.tries || 0) + 1; return 'lost'; }
    return null;
  }

  /** put the vault back together (respawn during or after a failed escape) */
  reset() {
    if (!this.active && !this.taken.length) return;
    this.active = false;
    for (const o of this.taken) o.give(LAW.GRAVITY);
    this.taken = [];
    this.player.zeroG = false; this.player.guide = null; this.cam.homing = null;
    const w = this.world.backWall;
    if (w) {
      w.visible = true;
      if (!w.userData.collider) {
        const R = this.physics.R, g = w.geometry.parameters;
        w.userData.collider = this.physics.world.createCollider(R.ColliderDesc.cuboid(g.width / 2, g.height / 2, g.depth / 2).setTranslation(w.position.x, w.position.y, w.position.z));
      }
    }
    this.debris.visible = this.field.visible = this.front.visible = this.relics.visible = false; this.near = 0; this.skiff.visible = false; this.stage?.free(false);
    this.hud.flight(false);
  }
}

/** a little brass sky-skiff with a moth-wing sail and a lantern at the prow */
function buildSkiff() {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0x8a7350, metalness: 0.8, roughness: 0.45 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x2a2220, emissive: 0x6a3814, emissiveIntensity: 0.8, roughness: 0.7 });
  const hull = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1.3, 0.7, 3.2);
  g.add(new THREE.Mesh(hull, wood));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 6, 32).rotateX(Math.PI / 2).scale(1.3, 1, 3.2), brass); g.add(rim);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8).translate(0, 2.1, 0.2), brass); g.add(mast);
  // moth-wing sails: the Moth's own swallow-tailed wing shape, scaled up, with eyespots and a glowing hem
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(0.18, 0.12, 0.5, 0.08, 0.6, -0.1);
  sh.bezierCurveTo(0.62, -0.25, 0.42, -0.3, 0.34, -0.33);
  sh.bezierCurveTo(0.42, -0.5, 0.3, -0.72, 0.16, -0.78);
  sh.bezierCurveTo(0.1, -0.6, 0.03, -0.4, 0, -0.3);
  sh.lineTo(0, 0);
  const wingGeo = new THREE.ShapeGeometry(sh, 16).scale(4.4, 4.4, 1);
  const hemGeo = new THREE.BufferGeometry().setFromPoints(sh.getPoints(40).map((p) => new THREE.Vector3(p.x * 4.4, p.y * 4.4, 0.01)));
  const sailMat = new THREE.MeshStandardMaterial({ color: 0x8a1a20, emissive: 0xa02818, emissiveIntensity: 0.9, side: THREE.DoubleSide, roughness: 0.6 });
  const hemMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0xd8b070).multiplyScalar(1.2) });
  const spotA = new THREE.MeshBasicMaterial({ color: 0xb9a888, side: THREE.DoubleSide }), spotB = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x14080a), side: THREE.DoubleSide });
  for (const sx of [-1, 1]) {
    const w = new THREE.Group();
    w.add(new THREE.Mesh(wingGeo, sailMat), new THREE.Line(hemGeo, hemMat));
    for (const [x, y, r] of [[0.38, -0.12, 0.07], [0.19, -0.55, 0.035]]) {
      const a = new THREE.Mesh(new THREE.CircleGeometry(r * 4.4, 20), spotA); a.position.set(x * 4.4, y * 4.4, 0.02);
      const b2 = new THREE.Mesh(new THREE.CircleGeometry(r * 2.6, 20), spotB); b2.position.set(x * 4.4, y * 4.4, 0.03);
      w.add(a, b2);
    }
    w.scale.x = sx; w.position.set(0, 3.9, 0.2); w.rotation.y = sx * 0.25; g.add(w);
  }
  const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd08a).multiplyScalar(3) }));
  lamp.position.set(0, 0.7, 3.0); g.add(lamp);
  g.rotation.y = Math.PI; // prow faces the vault
  return g;
}
