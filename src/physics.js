import RAPIER from '@dimforge/rapier3d-compat';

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
    const hit = this.world.castRay(ray, maxToi, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, ignoreCollider);
    return hit ? hit.timeOfImpact ?? hit.toi : null;
  }
  /** Same but returns the collider hit (for line-of-sight checks). */
  castRayCollider(origin, dir, maxToi, ignoreCollider) {
    const ray = new RAPIER.Ray({ x: origin.x, y: origin.y, z: origin.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.world.castRay(ray, maxToi, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, ignoreCollider);
    return hit ? { collider: hit.collider, toi: hit.timeOfImpact ?? hit.toi } : null;
  }
}
