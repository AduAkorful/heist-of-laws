import * as THREE from 'three';

/* The whole post chain in as few, small passes as possible (integrated GPUs are bandwidth-bound):
   scene (packed 32-bit HDR, no MSAA) -> 5-level tent bloom starting at quarter size -> one final pass that
   does edge AA, bloom, ripple, grade, tonemap, vignette and grain together. */

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const hdr = (w, h, depth = false) => {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: depth, generateMipmaps: false });
  return rt;
};
const mat = (uniforms, fs, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const LEVELS = 5;

export class Post {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(tri, null); this.quad.frustumCulled = false;
    this.q = new THREE.Scene(); this.q.add(this.quad);
    this.bloom = true;
    this.down = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `
      uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
      void main(){
        vec3 a = texture2D(t, vUv + px * vec2(-1.0, -1.0)).rgb, b = texture2D(t, vUv + px * vec2(1.0, -1.0)).rgb;
        vec3 c = texture2D(t, vUv + px * vec2(-1.0, 1.0)).rgb, d = texture2D(t, vUv + px).rgb;
        if (first > 0.5) { // soft threshold, weighted so single hot pixels don't sparkle
          vec4 w = vec4(1.0) / (1.0 + vec4(max(a.r, max(a.g, a.b)), max(b.r, max(b.g, b.b)), max(c.r, max(c.g, c.b)), max(d.r, max(d.g, d.b))));
          vec3 s = (a * w.x + b * w.y + c * w.z + d * w.w) / dot(w, vec4(1.0));
          float l = max(s.r, max(s.g, s.b)); gl_FragColor = vec4(min(s * smoothstep(0.55, 1.5, l), vec3(8.0)), 1.0);
        } else gl_FragColor = vec4((a + b + c + d) * 0.25, 1.0);
      }`);
    this.up = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `
      uniform sampler2D t; uniform vec2 px; uniform float k; varying vec2 vUv;
      void main(){
        vec3 s = texture2D(t, vUv + px * vec2(-1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(1.0, 0.0)).rgb + texture2D(t, vUv + px * vec2(0.0, -1.0)).rgb + texture2D(t, vUv + px * vec2(0.0, 1.0)).rgb;
        gl_FragColor = vec4(s * 0.25 * k, 1.0);
      }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.final = mat({
      t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, uTime: { value: 0 }, uSat: { value: 1 }, uAb: { value: 0.002 }, uBloom: { value: 0.75 },
      uExp: { value: 1.15 }, uRip: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uAsp: { value: 1.7 }, uDanger: { value: 0 }, uDk: { value: 0 }, uStill: { value: 0 },
    }, `
      uniform sampler2D t, b; uniform vec2 px; uniform float uTime, uSat, uAb, uBloom, uExp, uAsp, uDanger, uDk, uStill; uniform vec4 uRip; varying vec2 vUv;
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float lum(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main(){
        vec2 uv = vUv;
        if (uRip.w > 0.0) { // a stolen law tugs the picture itself
          vec2 q = (vUv - uRip.xy) * vec2(uAsp, 1.0); float d = length(q), e = d - uRip.z;
          uv -= (q / max(d, 1e-3)) * exp(-e * e * 90.0) * uRip.w / vec2(uAsp, 1.0);
        }
        vec2 c0 = uv - 0.5; float r2 = dot(c0, c0);
        // compact FXAA
        vec3 m = texture2D(t, uv).rgb;
        float lM = lum(m), nw = lum(texture2D(t, uv + px * vec2(-1.0, -1.0)).rgb), ne = lum(texture2D(t, uv + px * vec2(1.0, -1.0)).rgb), sw = lum(texture2D(t, uv + px * vec2(-1.0, 1.0)).rgb), se = lum(texture2D(t, uv + px).rgb);
        float lo = min(lM, min(min(nw, ne), min(sw, se))), hi = max(lM, max(max(nw, ne), max(sw, se)));
        vec3 col = m;
        if (hi - lo > max(0.02, hi * 0.1)) {
          vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
          float rd = max((nw + ne + sw + se) * 0.03, 0.008);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + rd), -6.0, 6.0) * px;
          vec3 A = 0.5 * (texture2D(t, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(t, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
          vec3 B = A * 0.5 + 0.25 * (texture2D(t, uv - dir * 0.5).rgb + texture2D(t, uv + dir * 0.5).rgb);
          float lB = lum(B); col = (lB < lo || lB > hi) ? A : B;
        }
        float ab = uAb * r2 * 6.0;
        col.r = mix(col.r, texture2D(t, uv + c0 * ab).r, 0.8); col.b = mix(col.b, texture2D(t, uv - c0 * ab).b, 0.8);
        col += texture2D(b, uv).rgb * uBloom;
        col *= uExp * (1.0 - 0.62 * smoothstep(0.1, 0.55, r2));
        col = aces(col);
        if (uDk > 0.001) { float q = dot(col, vec3(0.3, 0.55, 0.15)), keep = smoothstep(0.08, 0.35, col.b - col.r); col = mix(col, vec3(0.38, 0.6, 0.78) * q * 0.9, uDk * (1.0 - keep)); } // lights out: only what the thief can feel
        if (uStill > 0.001) { float q = dot(col, vec3(0.3, 0.55, 0.15)); col = mix(col, mix(vec3(q) * vec3(0.8, 0.94, 1.12), vec3(0.75, 0.9, 1.0), smoothstep(0.12, 0.5, r2) * 0.22), uStill * 0.92); } // a held breath
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(l), col, uSat * 1.12);
        col = mix(col, col * vec3(1.15, 0.8, 0.82), uDanger * 0.5);
        col = mix(col * 12.92, 1.055 * pow(max(col, vec3(0.0)), vec3(0.41667)) - 0.055, step(0.0031308, col));
        col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.018;
        gl_FragColor = vec4(col, 1.0);
      }`);
    this.rip = { t: 9, k: 0 };
    this._v = new THREE.Vector3(); this._o = new THREE.Vector3();
  }
  setSize(w, h) {
    this.main?.dispose(); this.mips?.forEach((m) => m.dispose());
    this.main = hdr(w, h, true);
    this.mips = [];
    for (let i = 0, a = w >> 1, b = h >> 1; i < LEVELS; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(hdr(a, b)); }
    this.w = w; this.h = h;
    this.final.uniforms.px.value.set(1 / w, 1 / h); this.final.uniforms.uAsp.value = w / h;
  }
  /** a lens-like ripple spreading on screen from a world position */
  ripple(p, k = 0.03) { this._o.copy(p); this.rip.t = 0; this.rip.k = k; }
  pass(m, target, clear = false) {
    this.quad.material = m; this.renderer.setRenderTarget(target);
    const ac = this.renderer.autoClear; this.renderer.autoClear = clear; this.renderer.render(this.q, this.cam); this.renderer.autoClear = ac;
  }
  render(dt = 1 / 60) {
    const r = this.renderer, u = this.final.uniforms;
    const shadowAuto = r.shadowMap.autoUpdate;
    if (this.thrift && (this.odd = !this.odd)) r.shadowMap.autoUpdate = false; // a slow machine redraws the shadows every other frame
    r.setRenderTarget(this.main); r.render(this.scene, this.camera);
    r.shadowMap.autoUpdate = false;
    if (this.bloom) {
      const d = this.down.uniforms, p = this.up.uniforms;
      let src = this.main, sw = this.w, sh = this.h;
      this.mips.forEach((m, i) => { d.t.value = src.texture; d.px.value.set(1 / sw, 1 / sh); d.first.value = i ? 0 : 1; this.pass(this.down, m); src = m; sw = m.width; sh = m.height; });
      for (let i = LEVELS - 1; i > 0; i--) { const s = this.mips[i]; p.t.value = s.texture; p.px.value.set(1 / s.width, 1 / s.height); p.k.value = 0.85; this.pass(this.up, this.mips[i - 1]); }
    }
    this.rip.t += dt;
    const f = Math.max(0, 1 - this.rip.t / 0.7), v = this._v.copy(this._o).project(this.camera);
    u.uRip.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, this.rip.t * 1.5, f > 0 && v.z < 1 ? this.rip.k * f : 0);
    u.t.value = this.main.texture; u.b.value = this.mips[0].texture; u.uBloom.value = this.bloom ? 0.42 * (this.glow ?? 1) : 0;
    this.pass(this.final, null);
    r.shadowMap.autoUpdate = shadowAuto;
  }
}
