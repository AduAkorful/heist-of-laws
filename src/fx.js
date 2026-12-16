import * as THREE from 'three';
import { LAW_HEX } from './laws.js';

/** One pooled particle system: additive round sprites, per-particle colour/size/life. Zero allocations at runtime. */
const N = 420;
export class Fx {
  constructor(scene) {
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3); this.size = new Float32Array(N);
    this.base = new Float32Array(N); this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.grav = new Float32Array(N); this.home = new Uint8Array(N); this.target = new THREE.Vector3();
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), vertexColors: true, size: 0.3, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('uniform float size;', 'attribute float size;').replace('gl_PointSize = size;', 'gl_PointSize = size;');
    };
    this.pts = new THREE.Points(g, mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5;
    scene.add(this.pts);
    this.geo = g;
    this.colors = LAW_HEX.map((h) => new THREE.Color(h)); this.stone = this.colors.push(new THREE.Color(0.045, 0.055, 0.07)) - 1;
  }

  emit(p, law, vx, vy, vz, size, life, grav) {
    const i = this.next; this.next = (this.next + 1) % N;
    const c = this.colors[law];
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = c.r * 0.8; this.col[i * 3 + 1] = c.g * 0.8; this.col[i * 3 + 2] = c.b * 0.8;
    this.base[i] = size; this.size[i] = size; this.life[i] = this.max[i] = life; this.grav[i] = grav; this.home[i] = 0;
    return i;
  }

  /** a law is ripped out of something: sparks fly outward, then home in on the thief */
  burst(p, law, n = 46) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, e = Math.random() * 2 - 0.6, s = 1.5 + Math.random() * 4.5;
      const up = law === 0 ? 2 + Math.random() * 3 : law === 1 ? -1 : 0.5;     // gravity drifts up, solidity falls as shards
      this.emit(p, law, Math.cos(a) * s, e * s * 0.5 + up, Math.sin(a) * s, 0.12 + Math.random() * (law === 1 ? 0.3 : 0.2), 0.6 + Math.random() * 0.9, law === 1 ? -9 : law === 0 ? 1.5 : 0);
    }
  }
  /** stone dust thrown out low along the floor (out > 0), or trickling down off something (out = 0) */
  dust(p, n = 12, out = 3, wide = 0.5) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = out * (0.5 + Math.random() * 0.8), q = { x: p.x + Math.cos(a) * wide * Math.random(), y: p.y, z: p.z + Math.sin(a) * wide * Math.random() };
      if (out && k % 3 === 0) this.emit(q, 1, Math.cos(a) * s, 1 + Math.random() * 3.4, Math.sin(a) * s, 0.06, 0.5 + Math.random() * 0.4, -11); // a chip
      else this.emit(q, this.stone, Math.cos(a) * s, out ? 0.3 + Math.random() : -0.6, Math.sin(a) * s, out ? 1.6 + Math.random() * 1.6 : 0.16, out ? 0.7 + Math.random() * 0.7 : 1, out ? 0 : -5);
    }
  }
  /** the stolen law streams into the thief as a ribbon of motes */
  stream(p, law, n = 26) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = 1 + Math.random() * 2;
      const i = this.emit(p, law, Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s, 0.14 + Math.random() * 0.1, 0.9 + k * 0.025, 0);
      this.home[i] = 1;
    }
  }
  /** a bright arc of light thrown from the robbed thing to the thief: dense motes along a curve, then homing in */
  ribbon(from, to, law, n = 48) {
    const mx = (from.x + to.x) / 2, my = Math.max(from.y, to.y) + 1.2 + from.distanceTo(to) * 0.15, mz = (from.z + to.z) / 2;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1), a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      const p = { x: a * from.x + b * mx + c * to.x, y: a * from.y + b * my + c * to.y, z: a * from.z + b * mz + c * to.z };
      const i = this.emit(p, law, 0, 0, 0, 0.22 - u * 0.08, 0.35 + u * 0.25, 0);
      this.col[i * 3] *= 1.6; this.col[i * 3 + 1] *= 1.6; this.col[i * 3 + 2] *= 1.6;
      this.home[i] = 1;
    }
  }
  /** a ring of light around the thief when a law is spent */
  aura(p, law) {
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * 6.283;
      this.emit({ x: p.x + Math.cos(a) * 0.6, y: p.y - 0.7, z: p.z + Math.sin(a) * 0.6 }, law, Math.cos(a) * 1.2, 3 + Math.random() * 2, Math.sin(a) * 1.2, 0.2, 0.9, -1);
    }
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      any = true;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      if (this.home[i]) {   // spring toward the thief's chest; vanish on arrival
        const dx = this.target.x - this.pos[i * 3], dy = this.target.y - this.pos[i * 3 + 1], dz = this.target.z - this.pos[i * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz, age = this.max[i] - this.life[i];
        if (d2 < 0.12 && age > 0.15) { this.life[i] = 0; this.size[i] = 0; continue; }
        const k = Math.min(1, age * 1.8) * 60;
        this.vel[i * 3] += dx * k * dt; this.vel[i * 3 + 1] += dy * k * dt; this.vel[i * 3 + 2] += dz * k * dt;
        const damp = Math.exp(-dt * 5); this.vel[i * 3] *= damp; this.vel[i * 3 + 1] *= damp; this.vel[i * 3 + 2] *= damp;
      }
      const d = Math.exp(-dt * 1.6);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] *= d; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.max[i]);
      this.size[i] = this.base[i] * Math.min(1, f * 2.5);
    }
    if (any) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.size.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; }
  }
}
