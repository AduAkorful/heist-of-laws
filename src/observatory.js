import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* The floating observatory: a nebula sky all around, the vault's long walls opened into brass-ribbed
   windows, a glass ceiling you can walk on upside-down, distant floating spires, and one hanging law
   machine per room. Purely visual: colliders and layout are untouched. */

const SKY_R = 110;

const NOISE = /* glsl */ `
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 3.1; a *= 0.5; } return s; }
`;

/** the sky: violet-and-teal nebula above, a glowing cloud sea far below, stars, and a ringed planet */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform float uTime; varying vec3 vDir;
${NOISE}
void main() {
  vec3 d = normalize(vDir);
  float up = d.y;
  // base gradient: deep indigo overhead, violet at the horizon, ember-lit cloud sea below
  vec3 col = mix(vec3(0.05, 0.03, 0.12), vec3(0.012, 0.01, 0.04), smoothstep(0.0, 0.9, up));
  col = mix(col, vec3(0.16, 0.06, 0.2), exp(-abs(up) * 7.0) * 0.8);
  // nebula: two coloured layers of warped fbm
  vec3 q = d * 2.2 + vec3(0.0, 0.0, uTime * 0.004);
  float w = fbm(q + fbm(q * 1.7) * 1.4);
  float band = exp(-pow((d.y - 0.25 + d.x * 0.35) * 2.4, 2.0));
  col += vec3(0.42, 0.12, 0.55) * smoothstep(0.45, 0.9, w) * band * 0.9;
  col += vec3(0.05, 0.38, 0.5) * smoothstep(0.55, 0.95, fbm(q * 1.3 + 7.0)) * band * 0.6;
  col += vec3(0.9, 0.45, 0.2) * pow(smoothstep(0.6, 1.0, w), 3.0) * band * 0.5;
  // stars
  vec3 sp = d * 260.0; vec3 c = floor(sp); float s = h3(c);
  float star = step(0.985, s) * smoothstep(0.5, 0.0, length(fract(sp) - 0.5)) * (0.6 + 0.4 * sin(uTime * 2.0 + s * 90.0));
  col += vec3(1.0, 0.95, 0.9) * star * smoothstep(-0.1, 0.15, up) * 1.6;
  // the cloud sea far below, lit from beneath
  if (up < 0.0) {
    vec2 uv = d.xz / max(-up, 0.04);
    float cl = fbm(vec3(uv * 0.55, uTime * 0.01));
    vec3 sea = mix(vec3(0.08, 0.03, 0.12), vec3(0.75, 0.32, 0.42), smoothstep(0.35, 0.85, cl));
    col = mix(col, sea, smoothstep(0.0, -0.18, up) * 0.9);
  }
  // a ringed planet low in the sky
  vec3 pc = normalize(vec3(-0.55, 0.22, -0.8)); float pr = 0.16;
  float dd = acos(clamp(dot(d, pc), -1.0, 1.0));
  vec3 pu = normalize(cross(pc, vec3(0,1,0))), pv = cross(pu, pc);
  vec2 pl = vec2(dot(d - pc, pu), dot(d - pc, pv));
  float rl = length(vec2(pl.x, pl.y * 3.2 + pl.x * 0.9));
  float ring = smoothstep(0.02, 0.0, abs(rl - 0.27)) * 0.6 + smoothstep(0.012, 0.0, abs(rl - 0.31)) * 0.4;
  bool front = (pl.y * 3.2 + pl.x * 0.9) < 0.0;
  if (dd < pr) {
    float lit = clamp(dot(normalize(vec3(pl / pr, sqrt(max(0.0, 1.0 - dot(pl, pl) / (pr * pr))))), normalize(vec3(0.7, 0.5, 0.5))), 0.0, 1.0);
    vec3 pcol = mix(vec3(0.25, 0.1, 0.25), vec3(0.95, 0.72, 0.55), n3(vec3(pl.y * 40.0, 0.0, 1.0)) * 0.5 + 0.3);
    col = pcol * (0.08 + lit * 0.9);
    if (front) col += vec3(1.0, 0.8, 0.6) * ring * 0.8;
  } else {
    col += vec3(1.0, 0.8, 0.6) * ring * 0.8;
    col += vec3(0.8, 0.5, 0.7) * exp(-(dd - pr) * 22.0) * 0.35; // atmosphere halo
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

export function buildSky(scene) {
  const mat = skyMaterial();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), mat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  sky.onBeforeRender = (r, s, cam) => { sky.position.copy(cam.position); sky.updateMatrixWorld(); };
  scene.add(sky);
  return sky;
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const merge = (list) => mergeGeometries(list.map(nonIdx), false);

/**
 * Dress the vault. `hide` = shell meshes to make invisible (their colliders stay).
 * Returns { update(t) } for the animated machines and sky.
 */
export function buildObservatory(b, { X, H, Z0, Z5, dividers, vent, rooms, accents, hide = [] }) {
  const scene = b.scene;
  for (const m of hide) m.visible = false;
  const sky = buildSky(scene);

  const brass = new THREE.MeshStandardMaterial({ color: 0xc99a4a, metalness: 1, roughness: 0.32, envMapIntensity: 1.3 });
  const darkBrass = new THREE.MeshStandardMaterial({ color: 0x5a4024, metalness: 1, roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb6ff, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.2 });

  // --- the long walls become windows: mullions, transoms, arched heads and a glass skin ---
  const frame = [], heads = [];
  const L = Z0 - Z5, zm = (Z0 + Z5) / 2;
  for (const s of [-1, 1]) {
    const x = s * (X - 0.02);
    for (let z = Z0 - 1.5; z > Z5 + 0.5; z -= 1.5) {
      if (dividers.some((d) => Math.abs(d - z) < 0.6)) continue;
      const major = Math.abs(((Z0 - 3 - z) % 6 + 6) % 6) < 0.01; // pilasters already sit here
      if (!major) frame.push(box(0.07, H - 0.8, 0.07, x, (H - 0.8) / 2 + 0.4, z));
    }
    for (const y of [0.42, 3.2, 6.7]) frame.push(box(0.09, 0.08, L, x, y, zm));
    // arched heads between pilasters: a ring segment per 6 m bay
    for (let z = Z0 - 3; z > Z5 + 2; z -= 6) {
      const zc = z - 3;
      if (dividers.some((d) => Math.abs(d - zc) < 3.1)) continue;
      const arc = new THREE.TorusGeometry(2.85, 0.07, 6, 20, Math.PI).rotateY(Math.PI / 2).translate(x, 6.75, zc);
      heads.push(arc);
      for (let k = 1; k < 6; k++) { // radial glazing bars inside the arch
        const a = (k / 6) * Math.PI, r = 2.85;
        const g = box(0.04, r, 0.04, 0, r / 2, 0); g.rotateX(Math.PI / 2 - a); g.translate(x, 6.75, zc);
        heads.push(g);
      }
    }
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(L, H), glass);
    pane.rotation.y = s * Math.PI / 2; pane.position.set(s * (X + 0.03), H / 2, zm); pane.renderOrder = 3; scene.add(pane);
  }
  // --- the ceiling: a brass lattice holding glass, stars beyond ---
  const lat = [];
  for (let x = -X; x <= X + 0.01; x += 3) lat.push(box(0.12, 0.16, L, x, H - 0.08, zm));
  for (let z = Z0; z >= Z5; z -= 3) lat.push(box(2 * X, 0.16, 0.12, 0, H - 0.08, z));
  for (let z = Z0 - 9; z > Z5; z -= 18) { // a skylight rose in each room
    const r = new THREE.TorusGeometry(4.2, 0.1, 6, 40).rotateX(Math.PI / 2).translate(0, H - 0.1, z);
    lat.push(r, new THREE.TorusGeometry(2.4, 0.07, 6, 30).rotateX(Math.PI / 2).translate(0, H - 0.1, z));
  }
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, L), glass);
  roof.rotation.x = Math.PI / 2; roof.position.set(0, H - 0.01, zm); roof.renderOrder = 3; scene.add(roof);
  const add = (geo, mat, shadow = false) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  add(merge([...frame, ...heads, ...lat]), brass);

  // --- outside: the observatory's underside and distant floating spires ---
  const rock = new THREE.MeshStandardMaterial({ color: 0x2a2236, roughness: 0.9, flatShading: true });
  const spireGeo = [];
  const rnd = mulberry(7);
  const islands = [[-70, -8, -30, 9], [62, -14, -10, 7], [-48, -22, 40, 6], [80, 4, -70, 11], [-90, 10, -95, 13], [30, -30, 60, 8], [5, -18, -125, 10]];
  for (const [x, y, z, r] of islands) {
    const g = new THREE.ConeGeometry(r, r * 2.2, 7, 3); jitter(g, r * 0.18, rnd); g.rotateX(Math.PI); g.translate(x, y - r * 1.1, z); spireGeo.push(g);
    const top = new THREE.CylinderGeometry(r * 0.9, r, r * 0.4, 7); jitter(top, r * 0.08, rnd); top.translate(x, y + r * 0.2, z); spireGeo.push(top);
    for (let k = 0; k < 3; k++) {
      const h = r * (0.8 + rnd() * 1.6), ox = (rnd() - 0.5) * r, oz = (rnd() - 0.5) * r;
      spireGeo.push(new THREE.CylinderGeometry(r * 0.08, r * 0.14, h, 6).translate(x + ox, y + r * 0.4 + h / 2, z + oz));
      spireGeo.push(new THREE.ConeGeometry(r * 0.16, r * 0.5, 6).translate(x + ox, y + r * 0.4 + h + r * 0.25, z + oz));
    }
  }
  add(merge(spireGeo), rock);
  // window lights on the far spires
  const lights = [];
  for (const [x, y, z, r] of islands) for (let k = 0; k < 6; k++) lights.push(new THREE.SphereGeometry(r * 0.05, 4, 3).translate(x + (rnd() - 0.5) * r * 1.2, y + r * (0.5 + rnd() * 1.2), z + (rnd() - 0.5) * r * 1.2));
  add(merge(lights), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc777).multiplyScalar(2) }));
  // the vault's own hull below the floor line: a brass keel seen through the low windows
  add(merge([box(2 * X + 3, 2.5, L + 3, 0, -2.4, zm), new THREE.ConeGeometry(X * 0.9, 14, 8).rotateX(Math.PI).translate(0, -10, zm)]), darkBrass);

  // --- the bulkheads between rooms: brass-engraved star charts glowing faintly on both faces ---
  {
    const tex = starChartTexture();
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0xffc98a).multiplyScalar(0.85), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
    const parts = [];
    for (const z of dividers) {
      const [hx, w] = z === vent ? [6.8, 10.4] : [7.5, 9];
      for (const sx of [-1, 1]) for (const f of [-1, 1]) {
        const g = new THREE.PlaneGeometry(w - 0.6, w - 0.6);
        const uv = g.attributes.uv; if (sx < 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
        if (f < 0) g.rotateY(Math.PI);
        g.translate(sx * hx, H * 0.5 + 0.3, z + f * 0.43); parts.push(g);
      }
    }
    const m = new THREE.Mesh(merge(parts), mat); m.renderOrder = 2; scene.add(m);
  }

  // --- one law machine hanging in each room ---
  const machines = [];
  const glow = (c, k = 2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
  rooms.forEach((r, i) => {
    const zc = (r.z0 + r.z1) / 2, g = new THREE.Group(); g.position.set(0, 7.9, zc); scene.add(g);
    const col = accents[i];
    if (i === 0) { // Lantern Gallery: a great sight lens that sweeps its beam
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.13, 10, 40), brass);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(1.32, 40), new THREE.MeshStandardMaterial({ color: 0x9feaff, emissive: col, emissiveIntensity: 0.6, transparent: true, opacity: 0.35, metalness: 0.5, roughness: 0.05, side: THREE.DoubleSide }));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.35, 24), glow(col, 2.5)); iris.position.z = 0.02;
      const yoke = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.06, 6, 30, Math.PI), brass); yoke.rotation.z = Math.PI;
      const head = new THREE.Group(); head.add(ring, lens, iris); g.add(yoke, head);
      g.add(new THREE.Mesh(box(0.08, 0.7, 0.08, 0, 1.75, 0), brass));
      const lensMat = lens.material, irisCol = iris.material.color.clone();
      machines.push((t, d, kick) => { // sight stolen: the lens clouds over, the iris gutters and shrinks, the sweep falters
        const k = d[2], fl = k > 0 ? (Math.sin(t * 31) > 0.6 - k * 0.5 ? 0.25 : 1) : 1;
        head.rotation.y = Math.sin(t * 0.35 * (1 - k * 0.7)) * 0.9 + Math.sin(t * 17) * kick * 0.2; head.rotation.x = 0.35 + Math.sin(t * 0.21) * 0.15 + k * 0.5;
        iris.scale.setScalar((0.8 + Math.sin(t * 1.3) * 0.2) * (1 - k * 0.65));
        iris.material.color.copy(irisCol).multiplyScalar(fl * (1 - k * 0.95));
        lensMat.emissiveIntensity = 0.6 * (1 - k); lensMat.opacity = 0.35 + k * 0.45; lensMat.color.setHex(k > 0.5 ? 0x5a5c66 : 0x9feaff);
      });
    } else if (i === 1) { // Loom Hall: a solidity loom weaving light between two beams
      const beamA = new THREE.Mesh(box(9, 0.22, 0.22, 0, 1.4, 0), brass), beamB = new THREE.Mesh(box(9, 0.22, 0.22, 0, -0.8, 0), brass);
      g.add(beamA, beamB);
      const n = 26, thrMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.7), transparent: true, opacity: 0.9 });
      const threads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 1, 0.03).translate(0, -0.5, 0), thrMat, n); threads.frustumCulled = false; g.add(threads);
      const tx = Array.from({ length: n }, (_, j) => -4.3 + (j / (n - 1)) * 8.6), to = new THREE.Object3D();
      const shuttle = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), glow(col, 2.6)); g.add(shuttle);
      let st = 0;
      machines.push((t, d, kick, dt) => { // solidity stolen: the shuttle stalls, the threads go slack and come apart
        const k = d[1]; st += dt * 0.9 * (1 - k * 0.92);
        const sx = Math.sin(st) * 4.2; shuttle.position.set(sx + Math.sin(t * 40) * kick * 0.15, 0.3 - k * 0.9, 0); shuttle.rotation.y = t * 3 * (1 - k);
        for (let j = 0; j < n; j++) {
          const x = tx[j], loose = k * (0.5 + 0.5 * Math.sin(j * 2.3));
          const bz = Math.sin(t * (1.4 - k) + j * 0.6) * (0.18 + loose * 0.8) + (Math.abs(x - sx) < 0.6 ? 0.25 : 0);
          const by = -0.7 - loose * 1.8 + Math.sin(t * 0.8 + j) * loose * 0.3, dy = 1.3 - by; // snapped threads droop
          to.position.set(x, 1.3, 0); to.rotation.set(-Math.atan2(bz, dy), 0, Math.sin(t * 0.6 + j) * loose * 0.25);
          to.scale.set(1, Math.hypot(dy, bz), 1); to.updateMatrix(); threads.setMatrixAt(j, to.matrix);
        }
        threads.instanceMatrix.needsUpdate = true; thrMat.opacity = 0.9 - k * 0.4;
      });
    } else if (i === 2 || i === 4) { // Orrery Dome / Core Chamber: nested rings and planets on arms
      const big = i === 2 ? 1 : 1.35, rings = [];
      for (let k = 0; k < 3; k++) {
        const rg = new THREE.Group();
        const t = new THREE.Mesh(new THREE.TorusGeometry((1.1 + k * 0.75) * big, 0.05, 6, 48), brass); t.rotation.x = Math.PI / 2; rg.add(t);
        const p = new THREE.Mesh(new THREE.SphereGeometry((0.16 + k * 0.06) * big, 14, 10), k === 1 ? glow(col, 1.8) : new THREE.MeshStandardMaterial({ color: [0x9a6bd8, 0x6fd0e0, 0xe8b070][k], roughness: 0.5, metalness: 0.2 }));
        p.position.x = (1.1 + k * 0.75) * big; rg.add(p);
        rg.rotation.z = (k - 1) * 0.28; g.add(rg); rings.push(rg);
      }
      const sun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 * big, 2), glow(i === 4 ? 0xfff0c8 : col, 1.6)); g.add(sun);
      g.add(new THREE.Mesh(box(0.08, 2.1, 0.08, 0, 1.05, 0), brass));
      if (i === 4) g.position.y = 8.4;
      const ang = [0, 0, 0], li = i === 4 ? -1 : 0;
      machines.push((t, d, kick, dt) => { // gravity stolen: orbits lose their hold, rings tilt loose and drift apart, planets wander off
        const k = li < 0 ? Math.max(d[0], d[1], d[2]) : d[0];
        rings.forEach((rg, j) => {
          ang[j] += dt * (0.5 - j * 0.14) * (j % 2 ? -1 : 1) * (1 - k * 0.8);
          rg.rotation.y = ang[j]; rg.rotation.z = (j - 1) * 0.28 + k * Math.sin(t * 0.4 + j * 2) * 0.9; rg.rotation.x = k * Math.cos(t * 0.3 + j) * 0.6;
          rg.position.y = k * (j - 1) * 0.9 + Math.sin(t * 25) * kick * 0.06;
          rg.children[1].position.x = (1.1 + j * 0.75) * big * (1 + k * 0.5);
        });
        sun.rotation.y = t * 0.6; sun.scale.setScalar(1 + kick * 0.4 + k * Math.sin(t * 4) * 0.1);
      });
    } else { // Broken Wing: a shattered window, shards drifting out into the sky
      const shardMat = new THREE.MeshStandardMaterial({ color: 0xb6c8ff, metalness: 0.9, roughness: 0.05, transparent: true, opacity: 0.4, side: THREE.DoubleSide, emissive: col, emissiveIntensity: 0.15 });
      const r2 = mulberry(31), NS = 22, shards = [];
      const inst = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.4), shardMat, NS); inst.frustumCulled = false; scene.add(inst);
      for (let k = 0; k < NS; k++) shards.push({ base: new THREE.Vector3(X + 0.5 + r2() * 5, 1 + r2() * 7, zc + (r2() - 0.5) * 12), sc: 0.5 + r2() * 0.9, sp: 0.3 + r2(), ph: r2() * 6 });
      const o = new THREE.Object3D();
      // a torn brass frame where the window used to be
      const torn = [];
      for (let k = 0; k < 7; k++) { const gb = box(0.08, 1 + r2() * 2.5, 0.08, 0, 0, 0); gb.rotateX((r2() - 0.5) * 1.6).rotateZ((r2() - 0.5) * 0.8); gb.translate(X + 0.1 + r2() * 0.4, 2 + r2() * 5, zc + (r2() - 0.5) * 8); torn.push(gb); }
      add(merge(torn), brass);
      g.visible = false;
      machines.push((t, d) => { const k3 = Math.max(d[0], d[1], d[2]); shards.forEach((u, k) => { o.position.set(u.base.x + Math.sin(t * u.sp + u.ph) * 0.4 + k3 * 2.5 * u.sc, u.base.y + Math.sin(t * u.sp * 0.7 + u.ph) * (0.5 + k3), u.base.z); o.rotation.set(t * u.sp, t * u.sp * 0.6, 0); o.scale.setScalar(u.sc); o.updateMatrix(); inst.setMatrixAt(k, o.matrix); }); inst.instanceMatrix.needsUpdate = true; });
    }
  });

  const state = machines.map(() => ({ d: [0, 0, 0], prev: 0, kick: 0 }));
  return {
    sky,
    /** miss[room] = [gravity, solidity, sight] counts of laws currently stolen from that room */
    update(t, miss = []) {
      const dt = Math.min(0.05, Math.max(0, t - (this._t ?? t))); this._t = t;
      sky.material.uniforms.uTime.value = t;
      machines.forEach((m, i) => {
        const c = miss[i] || [0, 0, 0], s = state[i], tot = c[0] + c[1] + c[2];
        if (tot > s.prev) s.kick = 1; s.prev = tot; s.kick = Math.max(0, s.kick - dt * 2.5);
        for (let l = 0; l < 3; l++) s.d[l] += ((c[l] ? Math.min(1, 0.4 + c[l] * 0.3) : 0) - s.d[l]) * Math.min(1, dt * 2.2);
        m(t, s.d, s.kick, dt);
      });
    },
  };
}

function jitter(g, amt, rnd) {
  const p = g.attributes.position;
  const hs = (x, y, z, k) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 11.3) * 43758.5453; return v - Math.floor(v) - 0.5; };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + hs(x, y, z, 1) * amt, y + hs(x, y, z, 2) * amt, z + hs(x, y, z, 3) * amt); }
  g.computeVertexNormals();
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** an engraved celestial chart: concentric rings, a degree scale, a zodiac band and constellations */
function starChartTexture(size = 1024) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), m = size / 2, rnd = mulberry(99);
  x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
  const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(m, m, r, 0, Math.PI * 2); x.stroke(); };
  ring(m * 0.96, 6, 0.9); ring(m * 0.92, 2, 0.7); ring(m * 0.78, 2, 0.6); ring(m * 0.5, 1.5, 0.45); ring(m * 0.2, 2, 0.6);
  for (let i = 0; i < 360; i += 2) { // degree ticks
    const a = (i / 180) * Math.PI, l = i % 30 === 0 ? 0.08 : i % 10 === 0 ? 0.045 : 0.025;
    x.globalAlpha = 0.8; x.lineWidth = i % 30 === 0 ? 3 : 1.5; x.beginPath();
    x.moveTo(m + Math.cos(a) * m * 0.92, m + Math.sin(a) * m * 0.92); x.lineTo(m + Math.cos(a) * m * (0.92 - l), m + Math.sin(a) * m * (0.92 - l)); x.stroke();
  }
  for (let i = 0; i < 12; i++) { // zodiac spokes and little sigils
    const a = (i / 6) * Math.PI; x.globalAlpha = 0.35; x.lineWidth = 1.5; x.beginPath();
    x.moveTo(m + Math.cos(a) * m * 0.2, m + Math.sin(a) * m * 0.2); x.lineTo(m + Math.cos(a) * m * 0.78, m + Math.sin(a) * m * 0.78); x.stroke();
    const sa = a + Math.PI / 12, sr = m * 0.85; x.globalAlpha = 0.8; x.lineWidth = 2.5; x.beginPath();
    x.arc(m + Math.cos(sa) * sr, m + Math.sin(sa) * sr, m * 0.025, 0, Math.PI * (1 + (i % 3) * 0.5)); x.stroke();
  }
  // tilted ecliptic
  x.save(); x.translate(m, m); x.rotate(0.4); x.scale(1, 0.42); x.globalAlpha = 0.5; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, m * 0.7, 0, Math.PI * 2); x.restore(); x.stroke();
  // constellations: small clusters of stars joined by lines
  for (let k = 0; k < 9; k++) {
    const a = rnd() * Math.PI * 2, r = m * (0.25 + rnd() * 0.48), cx = m + Math.cos(a) * r, cy = m + Math.sin(a) * r, pts = [];
    for (let j = 0; j < 4 + Math.floor(rnd() * 4); j++) pts.push([cx + (rnd() - 0.5) * m * 0.26, cy + (rnd() - 0.5) * m * 0.26]);
    x.globalAlpha = 0.45; x.lineWidth = 1.5; x.beginPath(); pts.forEach(([px, py], j) => (j ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke();
    x.globalAlpha = 1; for (const [px, py] of pts) { x.beginPath(); x.arc(px, py, 2 + rnd() * 4, 0, Math.PI * 2); x.fill(); }
  }
  for (let k = 0; k < 220; k++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * m * 0.9; x.globalAlpha = 0.3 + rnd() * 0.5; x.beginPath(); x.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, 0.8 + rnd() * 1.6, 0, Math.PI * 2); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
