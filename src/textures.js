import * as THREE from 'three';

/* Procedural, seamlessly tiling PBR textures (albedo / normal / roughness), generated at load.
   No image files: nothing to download, nothing to license. */

function lattice(seed) {
  const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  return p;
}
function makeNoise(seed) {
  const p = lattice(seed);
  const h = (x, y) => p[(p[x & 255] + y) & 255] / 255;
  const n2 = (x, y, P) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % P) + P) % P, x1 = (x0 + 1) % P, y0 = ((yi % P) + P) % P, y1 = (y0 + 1) % P;
    const a = h(x0, y0), b = h(x1, y0), c = h(x0, y1), d = h(x1, y1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  // tileable fBm over the unit square; base lattice period P
  return (u, v, P = 4, oct = 4) => {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { s += amp * n2(u * P * f, v * P * f, P * f); norm += amp; amp *= 0.5; f *= 2; }
    return s / norm;
  };
}

function toCanvas(data, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
  return c;
}
function normalFrom(height, size, strength) {
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const xl = height[y * size + ((x - 1 + size) % size)], xr = height[y * size + ((x + 1) % size)];
    const yu = height[((y - 1 + size) % size) * size + x], yd = height[((y + 1) % size) * size + x];
    let nx = (xl - xr) * strength, ny = (yu - yd) * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * size + x) * 4;
    out[i] = (nx * 0.5 + 0.5) * 255; out[i + 1] = (ny * 0.5 + 0.5) * 255; out[i + 2] = (nz * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  return out;
}

function pack(size, albedo, height, rough, normalStrength, renderOpts = {}) {
  const A = new THREE.CanvasTexture(toCanvas(albedo, size));
  A.colorSpace = THREE.SRGBColorSpace;
  const N = new THREE.CanvasTexture(toCanvas(normalFrom(height, size, normalStrength), size));
  const rd = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) { rd[i * 4] = 0; rd[i * 4 + 1] = rough[i] * 255; rd[i * 4 + 2] = renderOpts.metal ? renderOpts.metal * 255 : 0; rd[i * 4 + 3] = 255; }
  const R = new THREE.CanvasTexture(toCanvas(rd, size));
  for (const t of [A, N, R]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
  return { map: A, normalMap: N, roughnessMap: R };
}

const lerp = (a, b, t) => a + (b - a) * t;

/** polished marble; `tiles` > 1 lays it out as a tiled floor with grout */
function marble({ size = 512, seed = 1, base = [0.78, 0.8, 0.84], vein = [0.22, 0.24, 0.3], tiles = 1, veinAmt = 0.75, rough = 0.28, bump = 5 }) {
  const N = makeNoise(seed), W = makeNoise(seed + 77);
  const albedo = new Uint8ClampedArray(size * size * 4), height = new Float32Array(size * size), r = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    let tu = u, tv = v, tint = 1, grout = 0;
    if (tiles > 1) {
      const tx = Math.floor(u * tiles), ty = Math.floor(v * tiles);
      const id = tx * 7 + ty * 13; tint = 0.9 + ((Math.sin(id * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.2;
      const fu = (u * tiles) % 1, fv = (v * tiles) % 1;
      const e = Math.min(fu, 1 - fu, fv, 1 - fv);
      grout = 1 - Math.min(1, e / 0.018);          // 1 on the grout line
      tu = (u * tiles + id * 0.37) / tiles; tv = (v * tiles + id * 0.19) / tiles;
    }
    const warp = W(tu, tv, 3, 3);
    const s = Math.sin(Math.PI * 2 * (2 * tu + tv) + 7 * warp);
    const vn = Math.pow(1 - Math.abs(s), 6);
    const vn2 = Math.pow(1 - Math.abs(Math.sin(Math.PI * 2 * (tu - 2 * tv) + 5 * N(tu, tv, 4, 3))), 14) * 0.5;
    const cloud = N(tu, tv, 4, 5);
    const vv = Math.min(1, (vn + vn2) * veinAmt);
    let k = lerp(0.82 + cloud * 0.3, 1, 0) * tint;
    for (let c = 0; c < 3; c++) {
      let col = lerp(base[c] * k, vein[c], vv);
      col = lerp(col, col * 0.25, grout);
      albedo[i * 4 + c] = Math.min(1, col) * 255;
    }
    albedo[i * 4 + 3] = 255;
    height[i] = (cloud * 0.25 - vv * 0.12 - grout * 0.6) * bump;
    r[i] = Math.min(1, rough + cloud * 0.18 + grout * 0.5);
  }
  return pack(size, albedo, height, r, 2.2);
}

/** panelled dark stone wall: one tile = one panel */
function stoneWall({ size = 512, seed = 5, base = [0.15, 0.17, 0.21] }) {
  const N = makeNoise(seed), F = makeNoise(seed + 9);
  const albedo = new Uint8ClampedArray(size * size * 4), height = new Float32Array(size * size), r = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const e = Math.min(u, 1 - u, v, 1 - v);
    const groove = 1 - Math.min(1, e / 0.012);                  // panel seam
    const inset = Math.max(0, 1 - Math.abs(e - 0.075) / 0.012);   // inset frame line
    const raised = e > 0.075 ? 1 : 0;
    const cloud = N(u, v, 5, 5), fine = F(u, v, 24, 2);
    const k = 0.85 + cloud * 0.35 + (fine - 0.5) * 0.12;
    for (let c = 0; c < 3; c++) albedo[i * 4 + c] = Math.min(1, base[c] * k * (1 - groove * 0.7 + inset * 0.25) * (0.94 + raised * 0.08)) * 255;
    albedo[i * 4 + 3] = 255;
    height[i] = (raised * 0.18 + cloud * 0.1 + (fine - 0.5) * 0.05 - groove * 0.5) * 6;
    r[i] = 0.55 + cloud * 0.25;
  }
  return pack(size, albedo, height, r, 2.4);
}

/** hammered brass / gold */
function brass({ size = 512, seed = 11, base = [0.92, 0.7, 0.34] }) {
  const N = makeNoise(seed), F = makeNoise(seed + 3);
  const albedo = new Uint8ClampedArray(size * size * 4), height = new Float32Array(size * size), r = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = y * size + x;
    const dent = F(u, v, 14, 3), cloud = N(u, v, 3, 4), brush = N(u * 0.2, v, 40, 2);
    const k = 0.86 + cloud * 0.18 + (dent - 0.5) * 0.1 + (brush - 0.5) * 0.1;
    for (let c = 0; c < 3; c++) albedo[i * 4 + c] = Math.min(1, base[c] * k) * 255;
    albedo[i * 4 + 3] = 255;
    height[i] = (dent - 0.5) * 0.9 + (brush - 0.5) * 0.5;
    r[i] = 0.32 + cloud * 0.16 + (dent - 0.5) * 0.08;
  }
  return pack(size, albedo, height, r, 1.4, { metal: 1 });
}

const cache = {};
export function getTextures() {
  if (cache.ready) return cache;
  const t0 = performance.now();
  cache.floor = marble({ seed: 3, tiles: 2, base: [0.2, 0.19, 0.3], vein: [0.78, 0.66, 0.5], veinAmt: 0.45, rough: 0.12 });
  cache.marble = marble({ seed: 21, base: [0.9, 0.88, 0.83], vein: [0.62, 0.6, 0.57], veinAmt: 0.3, rough: 0.2, bump: 3 });
  cache.wall = stoneWall({ seed: 5 });
  cache.brass = brass({});
  cache.ready = true;
  console.log(`[heist] textures ${(performance.now() - t0).toFixed(0)} ms`);
  return cache;
}

/** clone with its own repeat; textures share the same image data so it costs nothing extra */
export function tiled(t, rx, ry) {
  const o = {};
  for (const k of Object.keys(t)) { const c = t[k].clone(); c.repeat.set(rx, ry); c.needsUpdate = true; o[k] = c; }
  return o;
}

/** emissive glyph / label textures for wall murals */
export function glyphTexture(kind, color = '#ffffff', size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); g.clearRect(0, 0, size, size);
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = size * 0.045; g.lineCap = g.lineJoin = 'round';
  const m = size / 2;
  g.shadowColor = color; g.shadowBlur = size * 0.06;
  if (kind === 'sight') {            // an eye
    g.beginPath(); g.moveTo(size * 0.12, m); g.quadraticCurveTo(m, size * 0.12, size * 0.88, m); g.quadraticCurveTo(m, size * 0.88, size * 0.12, m); g.stroke();
    g.beginPath(); g.arc(m, m, size * 0.15, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(m, m, size * 0.06, 0, Math.PI * 2); g.fill();
  } else if (kind === 'solidity') {  // a cube
    g.beginPath(); g.moveTo(m, size * 0.14); g.lineTo(size * 0.84, size * 0.32); g.lineTo(size * 0.84, size * 0.68); g.lineTo(m, size * 0.86); g.lineTo(size * 0.16, size * 0.68); g.lineTo(size * 0.16, size * 0.32); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(size * 0.16, size * 0.32); g.lineTo(m, size * 0.5); g.lineTo(size * 0.84, size * 0.32); g.moveTo(m, size * 0.5); g.lineTo(m, size * 0.86); g.stroke();
  } else if (kind === 'gravity') {   // falling arrow with a ground line
    g.beginPath(); g.moveTo(m, size * 0.12); g.lineTo(m, size * 0.7); g.stroke();
    g.beginPath(); g.moveTo(size * 0.3, size * 0.5); g.lineTo(m, size * 0.72); g.lineTo(size * 0.7, size * 0.5); g.stroke();
    g.beginPath(); g.moveTo(size * 0.18, size * 0.86); g.lineTo(size * 0.82, size * 0.86); g.stroke();
  } else if (kind === 'core') {      // three rings
    for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(m, m, size * 0.38, size * 0.14, (i * Math.PI) / 3, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.arc(m, m, size * 0.07, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
