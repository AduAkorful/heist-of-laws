import * as THREE from 'three';
import * as K from '../kit.js';

/** one room's scenery: everything goes in a group, so a room you can't see into costs nothing */
export function stage(scene) {
  const group = new THREE.Group(); scene.add(group);
  /** cast: does it throw a shadow from the room's lamp? off unless it matters: every caster is drawn twice */
  const put = (geo, mat, { cast = false, at = null } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = !mat.isMeshBasicMaterial; if (at) m.position.set(...at); group.add(m); return m;
  };
  return { group, put };
}

/** beams of light leaving a set of openings, drawn as one mesh */
export function beams(rings, dir, len, color, k) {
  const pos = [], nor = [], a = []; let m;
  for (const r of rings) { m = K.shaft(r, dir, len, color, k); for (const [n, l] of [['position', pos], ['normal', nor], ['a', a]]) l.push(...m.geometry.attributes[n].array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 1));
  return new THREE.Mesh(g, m.material);
}

/** a cone of light that can be aimed: apex at the origin, pointing down -z */
export function beamCone(half, len, color, k) {
  const g = new THREE.ConeGeometry(len * Math.tan(half), len, 40, 1, true).translate(0, -len / 2, 0).rotateX(Math.PI / 2);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, k: { value: k } },
    vertexShader: `varying float t; varying vec3 n, w; void main() { t = -position.z / ${len.toFixed(2)}; n = normalize(mat3(modelMatrix) * normal); vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }`,
    fragmentShader: 'uniform vec3 c; uniform float k; varying float t; varying vec3 n, w; void main() { vec3 e = cameraPosition - w; float d = length(e), f = abs(dot(e / d, normalize(n))); gl_FragColor = vec4(c * k * pow(1.0 - t * 0.8, 1.4) * pow(f, 1.6) * smoothstep(0.5, 4.0, d), 1.0); }' }));
}

/** the jagged edge of something broken: raise or lower the top vertices of a geometry by noise */
export function tear(g, above, amp, f = 0.4, seed = 4) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > above) p.setY(i, above + (K.fbm(p.getX(i) * f * 0.1 + 5, p.getZ(i) * f * 0.1 + 5, 8, 3, seed) - 0.5) * amp);
  g.computeVertexNormals(); return g;
}
