import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getTextures, tiled } from './textures.js';
import { PALETTE } from './atmosphere.js';
import { boxUV } from './models.js';

/* Purely decorative architecture for the vault. Everything is merged by material so the
   whole layer costs ~10 draw calls. Pilasters get colliders so the thief can't walk into them. */

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

export function buildDecor(b, { X, H, Z0, Z5, dividers, doorways = dividers, rooms, accents }) {
  const scene = b.scene, TX = getTextures();
  const brassParts = [], marbleParts = [], bulbParts = [];

  // baseboards + crown moulding along both long walls
  const L = Z0 - Z5, zm = (Z0 + Z5) / 2;
  for (const s of [-1, 1]) {
    brassParts.push(box(0.12, 0.34, L, s * (X - 0.06), 0.17, zm), box(0.1, 0.06, L, s * (X - 0.12), 0.36, zm));
    brassParts.push(box(0.3, 0.22, L, s * (X - 0.15), H - 0.42, zm), box(0.18, 0.1, L, s * (X - 0.09), H - 0.62, zm));
  }
  // marble pilasters (with brass capitals) every 6 m, sconces between them
  for (let z = Z0 - 3; z > Z5 + 1; z -= 6) {
    if (dividers.some((d) => Math.abs(d - z) < 1.2)) continue;
    for (const s of [-1, 1]) {
      const x = s * (X - 0.16);
      marbleParts.push(box(0.32, H - 1.2, 0.8, x, (H - 1.2) / 2 + 0.34, z));
      brassParts.push(box(0.42, 0.3, 0.95, s * (X - 0.21), H - 0.95, z), box(0.42, 0.25, 0.95, s * (X - 0.21), 0.47, z));
      b.world.createCollider(b.R.ColliderDesc.cuboid(0.2, H / 2, 0.45).setTranslation(s * (X - 0.2), H / 2, z));
      // sconce halfway to the next pilaster
      const zs = z - 3;
      if (zs > Z5 + 1 && !dividers.some((d) => Math.abs(d - zs) < 1.5)) {
        brassParts.push(box(0.1, 0.5, 0.18, s * (X - 0.05), 4.4, zs), box(0.36, 0.06, 0.06, s * (X - 0.2), 4.5, zs), box(0.16, 0.06, 0.16, s * (X - 0.38), 4.55, zs));
        bulbParts.push(new THREE.SphereGeometry(0.11, 10, 8).translate(s * (X - 0.38), 4.7, zs));
      }
    }
  }
  // doorway architraves on both faces of each divider
  for (const z of dividers) {
    for (const f of [-1, 1]) {
      const zz = z + f * 0.45;
      if (doorways.includes(z)) brassParts.push(box(0.5, 6.3, 0.14, -3.25, 3.15, zz), box(0.5, 6.3, 0.14, 3.25, 3.15, zz), box(7, 0.5, 0.14, 0, 6.25, zz));
      else brassParts.push(box(0.35, 2.6, 0.14, -1.9, 4.1, zz), box(0.35, 2.6, 0.14, 1.9, 4.1, zz), box(4.15, 0.35, 0.14, 0, 5.45, zz), box(4.15, 0.35, 0.14, 0, 2.85, zz));
      for (const s of [-1, 1]) brassParts.push(box(X - 3, 0.3, 0.12, s * (X + 3) / 2, 0.15, zz)); // skirting either side of the opening
    }
  }

  const prep = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  const brassMat = new THREE.MeshStandardMaterial({ ...tiled(TX.brass, 1, 1), color: 0xd8aa52, metalness: 1, roughness: 1, envMapIntensity: 1.2 });
  const marbleMat = new THREE.MeshStandardMaterial({ ...tiled(TX.marble, 1, 1), color: 0x6c6484, roughness: 1, envMapIntensity: 0.9 });
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = shadow; scene.add(m); return m; };
  add(boxUV(prep(brassParts), 0.6), brassMat, false);
  add(boxUV(prep(marbleParts), 0.35), marbleMat, false);
  add(prep(bulbParts), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(2.2) }), false);

  // volumetric-looking light shafts under each ceiling lamp (additive, fades to the floor and near the camera)
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `attribute vec3 tint; varying vec3 vTint; varying float vY; varying float vCam; varying float vFacing;
      void main(){ vTint = tint; vY = uv.y; vec4 mv = modelViewMatrix * vec4(position,1.0); vCam = -mv.z;
        vec3 n = normalize(normalMatrix * normal); vFacing = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vTint; varying float vY; varying float vCam; varying float vFacing;
      void main(){ float a = pow(vY, 1.8) * 0.2 * smoothstep(1.5, 9.0, vCam) * vFacing * vFacing;
        gl_FragColor = vec4(vTint * a, 1.0); }`,
  });
  const shafts = [];
  rooms.forEach((r, i) => {
    const g = new THREE.CylinderGeometry(1.1, 4.2, 8.2, 32, 1, true).translate(0, 4.1, r.lampZ);
    const c = new THREE.Color(PALETTE[i].key).lerp(new THREE.Color(0xffffff), 0.12), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { a[k * 3] = c.r; a[k * 3 + 1] = c.g; a[k * 3 + 2] = c.b; }
    g.setAttribute('tint', new THREE.BufferAttribute(a, 3));
    shafts.push(g.index ? g.toNonIndexed() : g);
  });
  const shaftMesh = new THREE.Mesh(mergeGeometries(shafts, false), shaftMat);
  shaftMesh.renderOrder = 4; shaftMesh.frustumCulled = false; scene.add(shaftMesh);
}
