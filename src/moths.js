import * as THREE from 'three';

/* The swarm. The thief's cloak is made of moths: they stream off it at speed, carry it through the air, and when it
   dashes they are all that is left of it. One instanced mesh of tiny flapping wings, moved on the CPU. */
const N = 260, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class Moths {
  constructor(scene) {
    // two wings (a fore and a hind pair each side) hinged along the body, which points down -z
    const w = (s) => [[0, 0, -0.35], [s * 1, 0, -0.75], [s * 0.85, 0, 0.1], [0, 0, 0.1], [0, 0, -0.1], [s * 0.85, 0, 0.1], [0, 0, 0.1], [s * 0.6, 0, 0.75], [0, 0, 0.45]];
    const v = [...w(-1), ...w(1)], g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v.flat(), 3));
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(N).map(() => Math.random()), 1); g.setAttribute('seed', this.seed);
    this.uT = { value: 0 };
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = this.uT;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed; uniform float uT; varying float vW;')
        .replace('#include <begin_vertex>', 'vec3 transformed = position; { float a = sin(uT * (26.0 + seed * 14.0) + seed * 40.0) * 1.0 + 0.25, r = abs(position.x); transformed.x = position.x * cos(a); transformed.y = r * sin(a); vW = r; }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vW;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.35 + 1.1 * vW * vW;'); // dark at the body, lit along the wing's edge
    };
    this.mesh = new THREE.InstancedMesh(g, mat, N); this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    for (let i = 0; i < N; i++) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); this.mesh.setColorAt(i, new THREE.Color(0.9, 0.62, 0.36)); }
    scene.add(this.mesh);
    this.a = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1, size: 0, home: 0, sp: 0 }));
    this.next = 0; this.trail = 0; this.warm = new THREE.Color(0.95, 0.66, 0.38); this.red = new THREE.Color(1.5, 0.24, 0.16);
  }

  emit(x, y, z, vx, vy, vz, life, size, home = 0, red = false) {
    const i = this.next; this.next = (i + 1) % N; const m = this.a[i];
    m.p.set(x, y, z); m.v.set(vx, vy, vz); m.t = 0; m.life = life; m.size = size; m.home = home; m.sp = Math.random() * 6.283;
    this.mesh.setColorAt(i, red ? this.red : this.warm); this.mesh.instanceColor.needsUpdate = true;
  }
  /** a burst of `n` out of a body standing at `p`, carried along by (vx, vy, vz) */
  burst(p, n, { vx = 0, vy = 0, vz = 0, spread = 4, life = 0.7, home = 0, size = 0.1, red = false } = {}) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, e = Math.random() * 2 - 1, s = spread * (0.35 + Math.random() * 0.65), c = Math.sqrt(1 - e * e);
      this.emit(p.x + Math.cos(a) * 0.25, p.y - 0.7 + Math.random() * 1.6, p.z + Math.sin(a) * 0.25, vx + Math.cos(a) * c * s, vy + e * s, vz + Math.sin(a) * c * s, life * (0.6 + Math.random() * 0.7), size * (0.6 + Math.random() * 0.7), home, red);
    }
  }
  /** moths peeling off the cloak: more of them the faster it goes */
  stream(dt, p, vel, rate) {
    this.trail += dt * rate;
    for (; this.trail > 1; this.trail--) {
      const a = Math.random() * 6.283, r = 0.28;
      this.emit(p.x + Math.cos(a) * r, p.y - 0.45 + Math.random() * 1.0, p.z + Math.sin(a) * r, vel.x * 0.45 + (Math.random() - 0.5) * 2, 0.4 + Math.random() * 1.4, vel.z * 0.45 + (Math.random() - 0.5) * 2, 0.45 + Math.random() * 0.5, 0.055 + Math.random() * 0.05);
    }
  }

  /** `at`: where the thief is now; moths with `home` fly back into it */
  update(dt, at) {
    this.uT.value = (this.uT.value + dt) % 1000; let any = false;
    for (let i = 0; i < N; i++) {
      const m = this.a[i]; if (m.size === 0) continue; any = true;
      m.t += dt; const u = m.t / m.life;
      if (u >= 1) { m.size = 0; this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); continue; }
      m.sp += dt * 11; m.v.x += Math.cos(m.sp) * 14 * dt; m.v.y += Math.sin(m.sp * 1.3) * 12 * dt; m.v.z += Math.sin(m.sp) * 14 * dt; // moths never fly straight
      if (m.home) { const k = m.home * Math.min(1, u * 2) * dt; _p.set(at.x - m.p.x, at.y + 0.1 - m.p.y, at.z - m.p.z); m.v.addScaledVector(_p, k * 90); m.v.multiplyScalar(Math.exp(-dt * 7)); }
      else m.v.multiplyScalar(Math.exp(-dt * 2.2));
      m.p.addScaledVector(m.v, dt);
      const s = m.size * Math.min(1, u * 9, (1 - u) * 3.5);
      _e.set(-Math.atan2(m.v.y, Math.hypot(m.v.x, m.v.z)) * -0.6, Math.atan2(-m.v.x, -m.v.z), Math.sin(m.sp) * 0.5, 'YXZ');
      this.mesh.setMatrixAt(i, _m.compose(m.p, _q.setFromEuler(_e), _s.setScalar(s)));
    }
    this.mesh.visible = any; if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
