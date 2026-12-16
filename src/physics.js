import { Z_TOP } from './layout.js';
import RAPIER from '@dimforge/rapier3d-compat';

/* Drawn stone (src/solids.js) is solid for the thief and the camera only: it has a collision group of its own, which every other query leaves out. */
export const STONE = 0x00040008, NO_STONE = 0xfffffffb, ONLY_STONE = 0xffff0004;
export const RAPIER_FLAGS = RAPIER.QueryFilterFlags;

export class Physics {
  static async create() {
    await RAPIER.init();
    return new Physics();
  }
  constructor() {
    this.R = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });
    this.world.timestep = 1 / 60;
    this.synced = []; // {mesh, body}
  }
  /** blocks of drawn stone: six numbers each, see src/solids.js */
  addStone(list) {
    const parts = new Map(), k = 0.1, NONE = { x: 0, y: 0, z: 0, w: 1 }; // one joined shape per stretch of the vault: loose blocks by the thousand slow every step
    for (let i = 0; i < list.length; i += 6) {
      const [x, y, z, w, h, d] = list.subarray(i, i + 6), at = Math.floor(z / 45), p = parts.get(at) || [[], [], []]; parts.set(at, p);
      p[0].push(new RAPIER.Cuboid(w * k, h * k, d * k)); p[1].push({ x: -12 + x * 0.2 + w * k, y: y * 0.2 + h * k, z: Z_TOP - z * 0.2 - d * k }); p[2].push(NONE);
    }
    for (const p of parts.values()) this.world.createCollider(RAPIER.ColliderDesc.compound(...p).setCollisionGroups(STONE));
  }
  /** is the thief (a little slimmer than life) standing inside drawn stone? */
  inStone(p) {
    this._slim ??= new RAPIER.Capsule(0.4, 0.31);
    return !!this.world.intersectionWithShape(p, { x: 0, y: 0, z: 0, w: 1 }, this._slim, undefined, ONLY_STONE, undefined, undefined, (c) => c.collisionGroups() === STONE); // the group filter alone also lets ungrouped things in
  }
  /** the shortest way along the floor out of the stone at p: a unit direction, or null */
  wayOut(p) {
    const q = { x: 0, y: p.y, z: 0 };
    for (let r = 0.15; r < 1.8; r += 0.15) for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6; q.x = p.x + Math.cos(a) * r; q.z = p.z + Math.sin(a) * r;
      if (Math.abs(q.x) < 11.6 && !this.inStone(q)) return { x: Math.cos(a), z: Math.sin(a) };
    }
    return null;
  }
  /** how many of eight ways along the floor are shut within arm's reach */
  shut(p, ignore) {
    let n = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (this.castWall(p, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 0.95, ignore, undefined, true)) n++; }
    return n;
  }
  step(dt) {
    this.world.timestep = dt;
    this.world.step();
    for (const { mesh, body } of this.synced) {
      const t = body.translation(), r = body.rotation();
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
  /** Distance to first solid hit along dir, or null. Sensors (solidity-less things) are ignored. */
  castRay(origin, dir, maxToi, ignoreCollider) {
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRay(ray, maxToi, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, NO_STONE, ignoreCollider);
    return hit ? hit.timeOfImpact ?? hit.toi : null;
  }
  /** Same but returns the collider hit (for line-of-sight checks). */
  castRayCollider(origin, dir, maxToi, ignoreCollider, stone = false) {
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRay(ray, maxToi, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, stone ? undefined : NO_STONE, ignoreCollider);
    return hit ? { collider: hit.collider, toi: hit.timeOfImpact ?? hit.toi } : null;
  }
  /** the surface along `dir`: { toi, normal, collider }. Only things that stay put: loose crates are skipped */
  castWall(origin, dir, maxToi, ignoreCollider, pred, stone = false) {
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z }), F = RAPIER.QueryFilterFlags;
    const hit = this.world.castRayAndGetNormal(ray, maxToi, true, F.EXCLUDE_SENSORS | F.EXCLUDE_DYNAMIC, stone ? undefined : NO_STONE, ignoreCollider, undefined, pred);
    return hit ? { toi: hit.timeOfImpact ?? hit.toi, normal: hit.normal, collider: hit.collider } : null;
  }
}
