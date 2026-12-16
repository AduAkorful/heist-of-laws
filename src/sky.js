import * as THREE from 'three';
import { atmo } from './atmosphere.js';
import { EDGES } from './layout.js';

/* The sky is expensive to compute (layered, warped noise), so it is painted once into a cube map at load and
   only looked up after that. Because it is drawn after the solid geometry, hidden sky costs nothing. */

const NOISE = /* glsl */ `
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * n3(p); p = p * 2.03 + 3.1; a *= 0.5; } return s; }
`;

const PAINT = `varying vec3 vDir;
${NOISE}
// a black sun over a sea of cloud, seen through torn storm
void main() {
  vec3 v = normalize(vDir), E = normalize(vec3(0.06, 0.27, -1.0)); float a = acos(clamp(dot(v, E), -1.0, 1.0)), R = 0.195;
  vec3 X = normalize(cross(E, vec3(0.0, 1.0, 0.0))), Y = cross(X, E); float th = atan(dot(v, Y), dot(v, X));
  float cl = fbm(v * vec3(3.0, 7.0, 3.0) + 3.0), sw = fbm(vec3(v.x * 4.0, v.y * 9.0 + cl * 2.5, v.z * 4.0));
  vec3 c = mix(vec3(0.004, 0.006, 0.009), vec3(0.05, 0.065, 0.085), smoothstep(0.38, 0.75, sw) * (0.35 + 0.65 * smoothstep(0.9, 0.0, a)));
  float ray = 0.55 + 0.45 * fbm(vec3(cos(th) * 3.5, sin(th) * 3.5, 1.0)), o = a - R;
  float cor = exp(-max(o, 0.0) * (17.0 - ray * 11.0)) * 0.5 + exp(-abs(o) * 150.0) * 2.4 + exp(-max(o, 0.0) * 3.2) * 0.06;
  c += vec3(0.78, 0.88, 1.0) * cor * step(0.0, o + 0.006) * (0.55 + 0.45 * smoothstep(0.7, 0.35, sw - exp(-max(o, 0.0) * 20.0) * 0.5));
  if (o < -0.004) c = vec3(0.0012, 0.0014, 0.002);
  float low = smoothstep(0.02, -0.22, v.y), k = fbm(vec3(v.xz / max(-v.y, 0.06) * 0.6, 1.0)); // the cloud sea, far below
  c = mix(c, vec3(0.045, 0.058, 0.072) * (0.2 + cl * 0.5 + smoothstep(0.35, 0.75, k) * 1.2), low * 0.88);
  gl_FragColor = vec4(clamp(c, 0.0, 12.0), 1.0);
}`;

export function bakeSky(renderer, size = 1024) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const s = new THREE.Scene();
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: PAINT }));
  s.add(m);
  new THREE.CubeCamera(0.1, 5, rt).update(renderer, s);
  m.geometry.dispose(); m.material.dispose();
  return rt.texture;
}

export function buildSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSky: { value: null }, uTime: { value: 0 }, uSeeC: atmo.uSeeC, uCutA: atmo.uCutA, uCutB: atmo.uCutB, uCutK: atmo.uCutK, uCutY: atmo.uCutY },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`,
    // from behind a wall only what shows through the room is sky; round the edges of the cut it is dark
    fragmentShader: `uniform samplerCube uSky; uniform vec4 uSeeC, uCutA, uCutB; uniform vec2 uCutK; uniform float uCutY; varying vec3 vDir;
      float away(vec4 c, float k) { float s = dot(c.xyz, vDir); if (dot(c.xyz, c.xyz) < 0.5) return 0.0; if (s > -1e-4) return min(1.0, k);
        vec3 q = uSeeC.xyz + vDir * ((c.w - dot(c.xyz, uSeeC.xyz)) / s); return q.z < ${(EDGES[2] - 1.2).toFixed(1)} && q.z > ${(EDGES[3] + 1.2).toFixed(1)} ? 0.0 : min(1.0, k) * max(step(q.y, uCutY), max(step(q.z, ${(EDGES[4] + 1).toFixed(1)}), max(step(12.0, abs(q.x)), step(${EDGES[0].toFixed(1)}, q.z)))); }
      void main() { gl_FragColor = vec4(textureCube(uSky, vDir).rgb * (1.0 - 0.96 * max(away(uCutA, uCutK.x), away(uCutB, uCutK.y))), 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), mat);
  sky.frustumCulled = false; sky.renderOrder = 100; // last of the opaque objects: walls already in front reject it for free
  scene.add(sky); return sky;
}
