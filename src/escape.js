import * as THREE from 'three';
import { LAW } from './laws.js';

/* The finale. Lifting the Law Core breaks every gravity in the vault at once: crates and keepers drift
   up, the Moth floats, the back wall blows out into the sky, and a moth-sailed skiff waits in the void.
   Fly to it before the observatory comes apart. */

export const ESCAPE_TIME = 25;

export class Escape {
  constructor({ scene, physics, world, player, hud, sfx, cam }) {
    Object.assign(this, { scene, physics, world, player, hud, sfx, cam });
    this.active = false; this.t = 0; this.taken = [];
    const { X = 12, H = 10, Z5 = -76 } = world.dims || {};
    this.X = X; this.H = H; this.Z5 = Z5;
    this.skiff = buildSkiff(); this.skiff.position.set(0, 4.6, Z5 - 13); scene.add(this.skiff); // always moored out there: it shows through the glass before the wall goes
    this.goal = this.skiff.position.clone();
    // the blown-out wall: chunks that tumble away into the sky
    const N = 46;
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x6a6090, roughness: 0.8 }), N);
    this.debris.visible = false; this.debris.frustumCulled = false; scene.add(this.debris);
    this.chunks = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1 }));
    this._o = new THREE.Object3D();
    // a beacon line from the skiff's lantern so the goal reads at a glance
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.5, 30, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc777).multiplyScalar(1.5), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 15; this.skiff.add(beam);
    // the collapse front: a wall of grey static that sweeps down the vault and unmakes whatever it passes
    this.front = new THREE.Mesh(new THREE.PlaneGeometry(X * 2 + 30, 40, 1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
        void main(){
          vec2 p = vUv * vec2(54.0, 40.0);
          float veil = n2(p * 0.35 + vec2(0.0, uTime * 0.8)) * 0.6 + n2(p * 1.1 - vec2(uTime * 0.5, 0.0)) * 0.4;
          float grain = h(floor(p * 14.0) + floor(uTime * 30.0));
          float glitch = step(0.94, h(vec2(floor(uTime * 12.0), floor(vUv.y * 70.0)))) * 0.6;
          float scan = pow(0.5 + 0.5 * sin(vUv.y * 220.0 - uTime * 14.0), 8.0) * 0.25;
          vec3 c = mix(vec3(0.16, 0.14, 0.22), vec3(0.9, 0.88, 1.0), veil * 0.55 + grain * 0.18 + glitch + scan);
          float edge = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
          gl_FragColor = vec4(c, (0.42 + veil * 0.3 + glitch * 0.3) * edge);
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
      return { p: new THREE.Vector3(Math.cos(a) * 9, 4.5 + Math.sin(a) * 4.5, Z5 - 4 - (i / NR) * 8), taken: false, ph: i };
    });
    this.onRelic = null;
  }

  start() {
    if (this.active) return;
    this.active = true; this.t = ESCAPE_TIME;
    const { world, player, physics } = this;
    // every gravity in the vault fails
    this.taken = [];
    for (const o of world.lawObjects) if (o.has[LAW.GRAVITY] && o.take(LAW.GRAVITY)) this.taken.push(o);
    player.zeroG = true; player.vy = Math.max(player.vy, 1.5);
    // the back wall goes
    const w = world.backWall;
    if (w) { w.visible = false; if (w.userData.collider) { physics.world.removeCollider(w.userData.collider, false); w.userData.collider = null; } }
    this.debris.visible = true; this.front.visible = true; this.relics.visible = true;
    this.frontZ = this.world.rooms?.[4]?.z0 ?? this.Z5 + 18;
    for (const r of this.relicPts) r.taken = false;
    this.chunks.forEach((c, i) => {
      c.p.set((Math.random() - 0.5) * this.X * 2, Math.random() * this.H, this.Z5 - 0.5);
      c.v.set((Math.random() - 0.5) * 3, (Math.random() - 0.3) * 3, -4 - Math.random() * 9);
      c.r.set(Math.random() * 6, Math.random() * 6, 0); c.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3);
      c.s = 0.4 + Math.random() * 1.4 * (i % 5 === 0 ? 2 : 1);
    });
    this.cam.shake = 1.2;
    this.sfx.thud(); this.sfx.stinger?.();
    this.hud.banner('THE CORE IS YOURS', 'Gravity has failed. Fly to the skiff before the collapse reaches you! W flies where you look.', 4200);
    this.hud.countdown?.(this.t);
  }

  /** returns 'won' when the Moth reaches the skiff, 'lost' if the observatory comes apart first */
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
      o.position.copy(c.p); o.rotation.copy(c.r); o.scale.set(c.s, c.s * 0.6, c.s * 0.8); o.updateMatrix(); this.debris.setMatrixAt(i, o.matrix);
    });
    this.debris.instanceMatrix.needsUpdate = true;
    // the front speeds up as the clock runs down and reaches the skiff when it hits zero
    const u = 1 - Math.max(0, this.t) / ESCAPE_TIME, z0 = this.world.rooms?.[4]?.z0 ?? this.Z5 + 18;
    this.frontZ = z0 + (this.goal.z + 2 - z0) * (u * u * 0.6 + u * 0.4);
    this.front.position.set(0, 4, this.frontZ); this.front.material.uniforms.uTime.value = time;
    const p = this.player.pos;
    this.relicPts.forEach((r, i) => {
      if (!r.taken && (r.p.z > this.frontZ)) r.taken = true; // eaten by the front
      if (!r.taken && p.distanceTo(r.p) < 1.4) { r.taken = true; this.onRelic?.(r.p); }
      o.position.copy(r.p); o.position.y += Math.sin(time * 2 + r.ph) * 0.2; o.rotation.set(0, time * 2 + r.ph, 0);
      o.scale.setScalar(r.taken ? 0 : 1); o.updateMatrix(); this.relics.setMatrixAt(i, o.matrix);
    });
    this.relics.instanceMatrix.needsUpdate = true;
    if (this.frontZ - p.z < 6 && ((time * 4) | 0) !== (((time - dt) * 4) | 0)) this.cam.shake = Math.max(this.cam.shake, 0.25); // it's right behind you
    if (p.distanceTo(this.skiff.position) < 3.2) return 'won';
    if (p.z > this.frontZ) return 'lost';
    if (this.t <= 0) return 'lost';
    return null;
  }

  /** put the vault back together (respawn during or after a failed escape) */
  reset() {
    if (!this.active && !this.taken.length) return;
    this.active = false;
    for (const o of this.taken) o.give(LAW.GRAVITY);
    this.taken = [];
    this.player.zeroG = false;
    const w = this.world.backWall;
    if (w) {
      w.visible = true;
      if (!w.userData.collider) {
        const R = this.physics.R, g = w.geometry.parameters;
        w.userData.collider = this.physics.world.createCollider(R.ColliderDesc.cuboid(g.width / 2, g.height / 2, g.depth / 2).setTranslation(w.position.x, w.position.y, w.position.z));
      }
    }
    this.debris.visible = false; this.front.visible = false; this.relics.visible = false;
    this.hud.countdown?.(null);
  }
}

/** a little brass sky-skiff with a moth-wing sail and a lantern at the prow */
function buildSkiff() {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xc99a4a, metalness: 1, roughness: 0.3 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2030, roughness: 0.7 });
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
  const sailMat = new THREE.MeshStandardMaterial({ color: 0x1c1436, emissive: 0x2c1250, emissiveIntensity: 0.8, side: THREE.DoubleSide, roughness: 0.6 });
  const hemMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0xff8ad0).multiplyScalar(1.6) });
  const spotA = new THREE.MeshBasicMaterial({ color: 0xf2ead8, side: THREE.DoubleSide }), spotB = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4aa8).multiplyScalar(1.5), side: THREE.DoubleSide });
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
  const light = new THREE.PointLight(0xffc777, 14, 18, 2); light.position.set(0, 1.5, 2.5); g.add(light);
  g.rotation.y = Math.PI; // prow faces the vault
  return g;
}
