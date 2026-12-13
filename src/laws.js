import * as THREE from 'three';

export const LAW = { GRAVITY: 0, SOLIDITY: 1, SIGHT: 2 };
export const LAW_NAMES = ['gravity', 'solidity', 'sight'];
export const LAW_HEX = [0x9b5cff, 0xffc233, 0x2ee6ff]; // violet, gold, cyan
export const LAW_CSS = ['#9b5cff', '#ffc233', '#2ee6ff'];

const _c = new THREE.Vector3(), _r = new THREE.Vector3();
const SPREAD_SPEED = 13; // metres/second the grey front travels across an object

/** Uniforms shared by every mesh of one lawful object. */
export function createLawUniforms() {
  return {
    uOrigin: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
    uRadius: { value: [0, 0, 0] },
    uHas: { value: new THREE.Vector3(1, 1, 1) },
    uHover: { value: 0 },
    uLawCol: { value: LAW_HEX.map((h) => new THREE.Color(h).convertSRGBToLinear()) },
  };
}

/**
 * MeshStandardMaterial patched with the "grey-out": a sphere of grey spreads from the point a
 * law was taken, edged with that law's colour. Law colours also rim-light an object while it
 * still holds the law. Solidity-less surfaces additionally dither away (ghosted).
 */
export function makeLawMaterial(params, uniforms) {
  const mat = new THREE.MeshStandardMaterial(params);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGreyPos;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvGreyPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'); // after skinning: grey follows animated limbs
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vGreyPos;
uniform vec3 uOrigin[3];
uniform float uRadius[3];
uniform vec3 uHas;
uniform float uHover;
uniform vec3 uLawCol[3];`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
{
  float greyAmt = 0.0;
  float ghost = 0.0;
  vec3 ringCol = vec3(0.0);
  vec3 rimCol = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float d = distance(vGreyPos, uOrigin[i]);
    float r = uRadius[i];
    float m = 1.0 - smoothstep(r - 0.7, r, d);
    greyAmt = max(greyAmt, m);
    if (i == 1) ghost = m;
    ringCol += uLawCol[i] * (m * (1.0 - m) * 4.0);
    rimCol += uLawCol[i] * uHas[i] * (1.0 - m);
  }
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (n < ghost * 0.62) discard;
  float luma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 grey = vec3(luma * 0.8 + 0.06);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, grey, greyAmt * 0.96);
  float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
  gl_FragColor.rgb += rimCol * fres * (0.55 + uHover * 1.6) + ringCol * 1.8;
}`
      );
  };
  mat.customProgramCacheKey = () => 'lawmat-v1';
  return mat;
}

/**
 * Anything in the world that carries laws. Owns the grey-out animation and applies each
 * missing law to physics:
 *   gravity  taken -> weightless, drifts upward
 *   solidity taken -> becomes a sensor (things pass through; a dynamic body falls through the floor)
 *   sight    taken -> `blind` flag, read by guards/sentinels
 */
export class LawObject {
  constructor({ name, meshes, body = null, collider = null, laws, uniforms, center }) {
    this.name = name;
    this.meshes = meshes;
    this.body = body;
    this.collider = collider;
    this.uniforms = uniforms;
    this.has = [false, false, false];
    this.base = laws; // which laws it was born with
    laws.forEach((l) => (this.has[l] = true));
    this.target = [0, 0, 0]; // 1 = grey front expanding
    this.originOffset = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.center = center || new THREE.Vector3();
    this.hover = 0;
    this.hovered = false;
    this.blind = false;
    this.lastInvestigated = -99;
    this.onChange = null;
    for (const m of meshes) m.userData.lawObject = this;
    this.sync();
  }

  hasLaw(l) { return this.has[l]; }

  /** something is visibly wrong with it (a law is missing) — guards notice */
  isAnomalous() { return this.base.some((l) => !this.has[l]); }

  take(law, originWorld) {
    if (!this.has[law]) return false;
    this.has[law] = false;
    this.originOffset[law].copy(originWorld || this.worldCenter()).sub(this.worldCenter());
    this.target[law] = 1;
    this.applyPhysics();
    this.sync();
    return true;
  }

  give(law, originWorld) {
    if (this.has[law] || !this.base.includes(law)) return false;
    this.has[law] = true;
    if (originWorld) this.originOffset[law].copy(originWorld).sub(this.worldCenter());
    this.target[law] = 0;
    this.applyPhysics();
    this.sync();
    return true;
  }

  worldCenter(out = new THREE.Vector3()) {
    if (this.body) { const t = this.body.translation(); return out.set(t.x, t.y, t.z); }
    return this.meshes[0].getWorldPosition(out);
  }

  applyPhysics() {
    const [g, s, sight] = this.has;
    const born = (l) => this.base.includes(l);
    if (this.body && this.body.isDynamic() && born(LAW.GRAVITY)) {
      this.body.setGravityScale(g ? 1 : -0.16, true);
      this.body.setLinearDamping(g ? 0.05 : 1.4);
      this.body.setAngularDamping(g ? 0.5 : 0.9);
      this.body.lockRotations(!g, true); // a floating object rises level, so it can carry a rider
      if (!g) { this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.body.applyImpulse({ x: 0, y: 0.3 * this.body.mass(), z: 0 }, true); }
    }
    if (this.collider && born(LAW.SOLIDITY)) {
      this.collider.setSensor(!s);
      for (const m of this.meshes) m.castShadow = s; // a ghost casts no shadow
      if (this.body) this.body.wakeUp();
    }
    this.blind = born(LAW.SIGHT) && !sight;
  }

  sync() {
    this.uniforms.uHas.value.set(this.has[0] ? 1 : 0, this.has[1] ? 1 : 0, this.has[2] ? 1 : 0);
  }

  /** Largest distance from `origin` to the object's extents, so the grey front finishes. */
  maxReach(i) {
    const o = this.uniforms.uOrigin.value[i];
    let far = 0;
    for (const m of this.meshes) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const c = m.getWorldPosition(_r);
      far = Math.max(far, c.distanceTo(o) + m.geometry.boundingSphere.radius * m.scale.length() + 1);
    }
    return far;
  }

  update(dt) {
    const rad = this.uniforms.uRadius.value;
    const c = this.worldCenter(_c);
    for (let i = 0; i < 3; i++) this.uniforms.uOrigin.value[i].copy(c).add(this.originOffset[i]);
    for (let i = 0; i < 3; i++) {
      const goal = this.target[i] ? this.maxReach(i) + 1.0 : 0;
      const step = SPREAD_SPEED * dt;
      if (rad[i] < goal) rad[i] = Math.min(goal, rad[i] + step);
      else if (rad[i] > goal) rad[i] = Math.max(goal, rad[i] - step);
    }
    this.hover += ((this.hovered ? 1 : 0) - this.hover) * Math.min(1, dt * 12);
    this.uniforms.uHover.value = this.hover;
  }
}
