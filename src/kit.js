import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxUV, makeRig, BONES } from './models.js';
export { boxUV };

/* The mason's kit: the textures and the parts (arches, vaults, piers, gears, chains, cages, rubble, figures) that
   every room in src/rooms is put together from. */

export const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ni = (g) => (g.index ? g.toNonIndexed() : g);
export const merge = (l) => mergeGeometries(l.map((g) => { g = ni(g); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }), false);
export const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const cyl = (a, b, h, n = 16) => new THREE.CylinderGeometry(a, b, h, n);
/* ---- textures: baked once from noise into small files (src/tex), normal maps beside them ---- */
const H2 = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const n2 = (x, y, P, s) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), w = (k) => ((k % P) + P) % P; const q = (i, j) => H2(w(xi + i), w(yi + j), s); return (q(0, 0) * (1 - a) + q(1, 0) * a) * (1 - b) + (q(0, 1) * (1 - a) + q(1, 1) * a) * b; };
export const fbm = (u, v, P, o, s) => { let t = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { t += a * n2(u * P, v * P, P, s + i); n += a; a *= 0.5; P *= 2; } return t / n; };
const FILES = import.meta.glob('./tex/*.webp', { eager: true, query: '?url', import: 'default' });
export const TEX = {};
export async function loadKit() {
  const L = new THREE.TextureLoader();
  await Promise.all(Object.entries(FILES).map(async ([f, url]) => {
    const name = f.slice(6, -5), t = await L.loadAsync(url); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (!name.endsWith('-n')) t.colorSpace = THREE.SRGBColorSpace; TEX[name] = t;
  }));
}
/** matte stone, rock, bone or iron in the given tint */
export const matte = (kind, color = 0xffffff, o = {}) => new THREE.MeshLambertMaterial({ map: TEX[kind], normalMap: TEX[kind + '-n'], color, ...o });
/* ---- architecture ---- */
/** pointed-arch outline from left springer over the top to the right one: half width w, springing height s */
export function archPts(w, s, n = 14, sharp = 1.35) { const R = w * sharp, cx = R - w, top = Math.acos(cx / R), L = [], out = []; for (let i = 0; i <= n; i++) { const a = (i / n) * top; L.push([cx - R * Math.cos(a), s + R * Math.sin(a)]); } out.push(...L); for (let i = n - 1; i >= 0; i--) out.push([-L[i][0], L[i][1]]); return out; }
export const archTop = (w, s, sharp = 1.35) => s + Math.sqrt((w * sharp) ** 2 - (w * sharp - w) ** 2);
export function archHole(w, s, y0 = 0, x = 0, sharp) { const p = new THREE.Path(); p.moveTo(x - w, y0); for (const [a, b] of archPts(w, s, 14, sharp)) p.lineTo(x + a, b); p.lineTo(x + w, y0); p.closePath(); return p; }
export function archBand(w, s, t, d, y0 = 0, sharp) { const sh = new THREE.Shape(); sh.moveTo(-w - t, y0); for (const [a, b] of archPts(w + t, s, 14, sharp)) sh.lineTo(a, b); sh.lineTo(w + t, y0); sh.lineTo(w, y0); for (const [a, b] of archPts(w, s, 14, sharp).reverse()) sh.lineTo(a, b); sh.lineTo(-w, y0); sh.closePath(); return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 1 }).translate(0, 0, -d / 2); }
export function wall(x0, x1, h, holes, d = 0.8) { const s = new THREE.Shape([[x0, 0], [x1, 0], [x1, h], [x0, h]].map((p) => new THREE.Vector2(...p))); s.holes.push(...holes); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -d / 2); }
/** groined pointed vault over one bay */
export function groin(w, l, s, sharp = 1.35, n = 26) { const g = new THREE.PlaneGeometry(w * 2, l * 2, n, n).rotateX(Math.PI / 2), p = g.attributes.position, top = archTop(w, s, sharp) - s, f = (t, hw) => { const R = sharp, c = R - 1, a = Math.min(1, Math.abs(t) / hw); return Math.sqrt(Math.max(0, R * R - (a + c) ** 2)) / Math.sqrt(R * R - c * c); }; for (let i = 0; i < p.count; i++) p.setY(i, s + top * Math.max(f(p.getX(i), w), f(p.getZ(i), l))); g.computeVertexNormals(); return g; }
export function rib(w, l, s, sharp, dia = 0) { const top = archTop(w, s, sharp) - s, pts = []; for (let i = 0; i <= 24; i++) { const t = i / 12 - 1, R = sharp, c = R - 1, y = Math.sqrt(Math.max(0, R * R - (Math.abs(t) + c) ** 2)) / Math.sqrt(R * R - c * c); pts.push(V(t * w, s + y * top - 0.06, t * l * dia)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.17, 6); }
export function pier(h, r = 0.6) { const L = [cyl(r * 0.8, r * 0.8, h, 14).translate(0, h / 2, 0), cyl(r * 1.5, r * 1.75, 0.5, 8).translate(0, 0.25, 0), cyl(r * 1.25, r * 1.45, 0.35, 8).translate(0, 0.67, 0), cyl(r * 1.6, r * 1.05, 0.6, 8).translate(0, h - 0.3, 0)]; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; L.push(cyl(r * 0.2, r * 0.2, h - 1.2, 7).translate(Math.cos(a) * r * 0.92, h / 2 + 0.1, Math.sin(a) * r * 0.92)); } return merge(L); }
export function gear(R, n, d, spokes = 6, hub = 0.22) { const s = new THREE.Shape(), q = (r, a) => [Math.cos(a) * r, Math.sin(a) * r]; for (let i = 0; i < n; i++) { const a = i / n * TAU, w = TAU / n; for (const [r, o] of [[R * 0.88, 0], [R * 0.88, 0.28], [R, 0.38], [R, 0.7], [R * 0.88, 0.8]]) { const p = q(r, a + w * o); i || o ? s.lineTo(...p) : s.moveTo(...p); } } s.closePath(); for (let i = 0; i < spokes; i++) { const h = new THREE.Path(), a0 = (i + 0.14) / spokes * TAU, a1 = (i + 0.86) / spokes * TAU, r0 = R * (hub + 0.1), r1 = R * 0.7; h.moveTo(...q(r0, a0 + 0.12)); h.absarc(0, 0, r1, a0, a1, false); h.lineTo(...q(r0, a1 - 0.12)); h.closePath(); s.holes.push(h); } return merge([new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: R * 0.012, bevelThickness: R * 0.012, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -d / 2), cyl(R * hub, R * hub, d * 1.7, 16).rotateX(Math.PI / 2), cyl(R * hub * 0.45, R * hub * 0.45, d * 2.4, 10).rotateX(Math.PI / 2), new THREE.TorusGeometry(R * 0.78, R * 0.035, 6, 48).translate(0, 0, d / 2)]); }
export function chain(a, b, s = 0.16, sag = 0) { const L = [], n = Math.max(2, Math.round(a.distanceTo(b) / (s * 1.55))), p = (t) => a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0)), q = new THREE.Quaternion(), up = V(0, 1, 0), m = new THREE.Matrix4(); for (let i = 0; i < n; i++) { const c = p((i + 0.5) / n), d = p((i + 1) / n).sub(p(i / n)).normalize(), g = new THREE.TorusGeometry(s * 0.5, s * 0.14, 5, 9).scale(0.75, 1.25, 1); q.setFromUnitVectors(up, d); m.makeRotationFromQuaternion(q).setPosition(c); L.push(ni(g.rotateY(i % 2 ? Math.PI / 2 : 0).applyMatrix4(m))); } return merge(L); }
export function cage(r = 0.9, h = 2.2) { const L = []; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; L.push(cyl(0.035, 0.035, h, 6).translate(Math.cos(a) * r, h / 2, Math.sin(a) * r)); const c = new THREE.QuadraticBezierCurve3(V(Math.cos(a) * r, h, Math.sin(a) * r), V(Math.cos(a) * r * 0.9, h + r * 0.75, Math.sin(a) * r * 0.9), V(0, h + r * 0.95, 0)); L.push(new THREE.TubeGeometry(c, 8, 0.035, 5)); } for (const y of [0.03, h * 0.5, h]) L.push(new THREE.TorusGeometry(r, 0.06, 6, 28).rotateX(Math.PI / 2).translate(0, y, 0)); L.push(cyl(r, r, 0.08, 20)); return merge(L); }
export function rubble(R, n, spread, size, r, y0 = 0) { const L = []; for (let i = 0; i < n; i++) { const s = size * (0.3 + r() ** 2 * 1.2), g = new THREE.DodecahedronGeometry(s, 0), p = g.attributes.position, k = [0.7 + r() * 0.6, 0.5 + r() * 0.5, 0.7 + r() * 0.6]; g.scale(...k).rotateY(r() * 6).rotateX(r()).translate((r() - 0.5) * spread[0], y0 + s * 0.3, (r() - 0.5) * spread[1]); L.push(g); } return merge(L); }
export function skull() { const c = new THREE.SphereGeometry(0.13, 10, 8).scale(0.85, 0.95, 1.1).translate(0, 0.05, -0.02), j = box(0.13, 0.11, 0.1, 0, -0.07, 0.085); return merge([c, j]); }
export const sockets = () => merge([-1, 1].map((s) => new THREE.SphereGeometry(0.036, 7, 6).translate(s * 0.047, 0.015, 0.108)).concat([box(0.02, 0.035, 0.02, 0, -0.03, 0.13)]));
export function instance(geo, mat, list) { const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(); list.forEach((t, i) => { o.position.set(...t.p); o.rotation.set(...(t.r || [0, 0, 0])); o.scale.setScalar(t.s ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }
/** one of the cast, frozen in a pose, as plain geometry */
export function pose(cast, fn) {
  const rig = makeRig([{ geo: cast.geo, mat: new THREE.MeshBasicMaterial() }], { rest: cast.rest, inverses: cast.inverses }), mesh = rig.skinned[0]; fn(rig.bone);
  rig.root.updateMatrixWorld(true); mesh.skeleton.update();
  const g = cast.geo.clone(), p = g.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); mesh.applyBoneTransform(i, v); p.setXYZ(i, v.x, v.y, v.z); }
  g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.computeVertexNormals();
  g.userData = { joint: (n) => rig.bone[n].getWorldPosition(V(0, 0, 0)) }; return g;
}
/** the same, cut at the neck: { body, head (around its own pivot), neck } */
export function figure(cast, fn, without = []) { // without: limbs to leave off
  const g = pose(cast, fn), neck = g.userData.joint('head'), H = BONES.indexOf('head'), si = cast.geo.attributes.skinIndex, sw = cast.geo.attributes.skinWeight, ix = g.index?.array ?? [...Array(si.count).keys()], top = [], low = [];
  const isHead = (i) => { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === H) w += sw.getComponent(i, k); return w > 0.5; };
  const off = new Set(without.map((n) => BONES.indexOf(n))), gone = (i) => { let w = 0; for (let k = 0; k < 4; k++) if (off.has(si.getComponent(i, k))) w += sw.getComponent(i, k); return w > 0.5; };
  for (let i = 0; i < ix.length; i += 3) if (!(off.size && gone(ix[i]) && gone(ix[i + 1]) && gone(ix[i + 2]))) ((+isHead(ix[i]) + +isHead(ix[i + 1]) + +isHead(ix[i + 2])) > 1 ? top : low).push(ix[i], ix[i + 1], ix[i + 2]);
  const part = (l) => { const c = g.clone(); c.setIndex(l); return ni(c); };
  return { body: part(low), head: part(top).translate(-neck.x, -neck.y, -neck.z), neck };
}
/* ---- light you can see ---- */
export function shaft(outline, dir, len, color, k) { // a prism of light leaving an opening: outline = closed ring of points
  const n = outline.length, pos = [], a = []; for (let i = 0; i < n; i++) { const p = outline[i], q = outline[(i + 1) % n], P = p.clone().addScaledVector(dir, len), Q = q.clone().addScaledVector(dir, len); for (const [v, t] of [[p, 1], [P, 0], [q, 1], [q, 1], [P, 0], [Q, 0]]) { pos.push(v.x, v.y, v.z); a.push(t); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(a, 1)); g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color).multiplyScalar(k) } }, vertexShader: 'attribute float a; varying float vA; varying vec3 vP, vN; void main(){ vA=a; vP=(modelMatrix*vec4(position,1.)).xyz; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }', fragmentShader: 'uniform vec3 c; varying float vA; varying vec3 vP, vN; void main(){ vec3 v=normalize(cameraPosition-vP); float f=pow(abs(dot(v,normalize(vN))),1.5); float n=.75+.25*sin(vP.x*1.3+vP.y*2.1+vP.z*1.7); gl_FragColor=vec4(c*vA*vA*f*n,1.); }' }));
}
const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = rng(3); for (let i = 0; i < 60; i++) { const x = 128 + (r() - 0.5) * 130, y = 128 + (r() - 0.5) * 90, s = 20 + r() * 50, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(255,255,255,.09)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); } const t = new THREE.CanvasTexture(c); return t; })();
export function mist(list, color, op) { const g = new THREE.Group(); for (const [x, y, z, s, sy = 0.4] of list) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color, opacity: op, transparent: true, depthWrite: false })); m.position.set(x, y, z); m.scale.set(s, s * sy, 1); g.add(m); } return g; }
export const glow = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), fog: false });
export function halo(x, y, z, s, color, op = 1) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.25, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, opacity: op, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.position.set(x, y, z); m.scale.setScalar(s); return m; }
