import * as THREE from 'three';

const LIFE = 14, SPACING = 0.8, MAX = 90;

/** Faint grey footprints left by anyone carrying a law. Guards that see them follow them to you. */
export class Trail {
  constructor(scene) {
    this.nextId = 1;
    this.last = null;
    const geo = new THREE.CircleGeometry(0.2, 10); geo.rotateX(-Math.PI / 2);
    this.dots = [];
    for (let i = 0; i < MAX; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xa4a9b2, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.renderOrder = 2;
      scene.add(mesh);
      this.dots.push({ mesh, alive: false, age: 0, id: 0, pos: new THREE.Vector3() });
    }
  }
  clear() { for (const d of this.dots) { d.alive = false; d.mesh.visible = false; } this.last = null; }
  update(dt, player, carrying) {
    for (const d of this.dots) {
      if (!d.alive) continue;
      d.age += dt;
      if (d.age > LIFE) { d.alive = false; d.mesh.visible = false; continue; }
      d.mesh.material.opacity = 0.55 * (1 - d.age / LIFE);
    }
    if (carrying && player.grounded && (!this.last || this.last.distanceTo(player.pos) > SPACING)) {
      let d = this.dots.find((x) => !x.alive);
      if (!d) d = this.dots.reduce((a, c) => (c.id < a.id ? c : a));
      d.alive = true; d.age = 0; d.id = this.nextId++;
      d.pos.set(player.pos.x, 0.03, player.pos.z);
      d.mesh.position.copy(d.pos); d.mesh.visible = true;
      this.last = player.pos.clone();
    }
  }
  /** oldest live dot newer than `id` (the next step toward whoever dropped them) */
  nextAfter(id) {
    let best = null;
    for (const d of this.dots) if (d.alive && d.id > id && (!best || d.id < best.id)) best = d;
    return best;
  }
}
