import * as THREE from 'three';

/* Merged models arrive as loose triangles: every corner is stored, and processed, about four times over, and
   again in the shadow pass. Welding identical corners into an index cuts that by the same factor and looks
   exactly the same. Done once at load, in place, for anything big enough to matter. */
export function weld(geo) {
  if (geo.index || geo.isInstancedBufferGeometry || Object.keys(geo.morphAttributes).length) return false;
  const attrs = Object.entries(geo.attributes), n = geo.attributes.position.count;
  if (attrs.some(([, a]) => a.isInterleavedBufferAttribute || a.count !== n)) return false;
  const size = 1 << Math.ceil(Math.log2(n * 2)), table = new Int32Array(size).fill(-1), index = new Uint32Array(n), from = new Uint32Array(n);
  // compare on a fixed grid so rounding noise doesn't keep two equal corners apart
  const cols = attrs.map(([name, a]) => { const q = new Int32Array(a.array.length), k = name === 'normal' ? 500 : /skinIndex/.test(name) ? 1 : 1e4; for (let i = 0; i < q.length; i++) q[i] = Math.round(a.array[i] * k); return [q, a.itemSize]; });
  let count = 0;
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const [q, s] of cols) for (let k = i * s, e = k + s; k < e; k++) h = Math.imul(h ^ q[k], 16777619) ^ (h >>> 15);
    let slot = h & (size - 1), v;
    find: while ((v = table[slot]) >= 0) {
      const j = from[v]; let same = true;
      for (const [q, s] of cols) { for (let k = 0; k < s; k++) if (q[i * s + k] !== q[j * s + k]) { same = false; break; } if (!same) break; }
      if (same) break find;
      slot = (slot + 1) & (size - 1);
    }
    if (v < 0) { v = count++; table[slot] = v; from[v] = i; }
    index[i] = v;
  }
  if (count > n * 0.8) return false; // flat-shaded: nothing to share
  for (const [name, a] of attrs) {
    const s = a.itemSize, out = new a.array.constructor(count * s);
    for (let v = 0; v < count; v++) for (let k = 0; k < s; k++) out[v * s + k] = a.array[from[v] * s + k];
    geo.setAttribute(name, new a.constructor(out, s, a.normalized));
  }
  geo.setIndex(new THREE.BufferAttribute(count < 65536 ? new Uint16Array(index) : index, 1));
  return true;
}

/** one pass over the finished scene: weld every big mesh, and draw see-through double-sided surfaces once.
    (three.js draws those twice by default and re-resolves the material's shader both times, every frame.) */
export function optimizeScene(scene) {
  // the big shells go after everything that stands in front of them, so what is hidden is never painted
  scene.traverse((o) => {
    const m = [o.material].flat()[0], g = o.geometry; if (!o.isMesh || !m || m.transparent || o.renderOrder || o.isSkinnedMesh) return;
    if (!g.boundingSphere) g.computeBoundingSphere(); const r = g.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z); if (r > 5) o.renderOrder = m.isMeshBasicMaterial ? 3 : r > 9 ? 2 : 1;
  });
  const seen = new Set();
  scene.traverse((o) => {
    const g = o.geometry;
    if (o.isMesh && g?.attributes.position && !seen.has(g)) { seen.add(g); if (g.attributes.position.count > 240) weld(g); }
    for (const m of [o.material].flat()) if (m?.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true;
  });
}
