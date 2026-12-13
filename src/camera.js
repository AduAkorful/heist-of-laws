import * as THREE from 'three';

const _t = new THREE.Vector3();
const _d = new THREE.Vector3();

/** Over-the-shoulder third-person camera: orbit, shoulder offset, wall-collision pull-in, smoothing. */
export class ThirdPersonCamera {
  constructor(camera, physics) {
    this.camera = camera;
    this.physics = physics;
    this.yaw = Math.PI; // look toward -z... set by main
    this.pitch = 0.28;
    this.distance = 5.6;
    this.minDist = 3; this.maxDist = 9;
    this.current = camera.position.clone();
    this.shoulder = 0.7;
    this.sens = 0.0022;
    this.shake = 0; this.fov = camera.fov; this.baseFov = camera.fov; this.fovTarget = camera.fov; this.st = 0;
  }

  /** Unit forward direction on the ground plane the camera is facing. */
  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  update(dt, input, targetPos, ignoreCollider) {
    this.yaw -= input.dx * this.sens;
    this.pitch = THREE.MathUtils.clamp(this.pitch + input.dy * this.sens, -0.45, 1.15);
    const k = 1.8 * dt;
    if (input.down('ArrowLeft')) this.yaw += k;
    if (input.down('ArrowRight')) this.yaw -= k;
    if (input.down('ArrowUp')) this.pitch = Math.max(-0.45, this.pitch - k);
    if (input.down('ArrowDown')) this.pitch = Math.min(1.15, this.pitch + k);
    this.distance = THREE.MathUtils.clamp(this.distance + input.wheel * 0.5, this.minDist, this.maxDist);

    const fw = this.flipW || 0; // ceiling walk: look up at the thief from below
    const focus = _t.copy(targetPos).add(new THREE.Vector3(0, 1.55 - fw * 2.6, 0));
    const fwd = this.forward(new THREE.Vector3());
    const right = this.right(new THREE.Vector3());
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    // camera sits behind the focus point, raised by pitch, nudged to the right shoulder
    _d.copy(fwd).multiplyScalar(-cp).add(new THREE.Vector3(0, sp * (1 - 2 * fw) - fw * 0.25, 0)).normalize();
    const anchor = focus.clone().addScaledVector(right, this.shoulder);

    let dist = this.distance;
    const hit = this.physics.castRay(anchor, _d, dist + 0.3, ignoreCollider);
    if (hit !== null) dist = Math.max(0.7, hit - 0.3);

    const desired = anchor.clone().addScaledVector(_d, dist);
    const a = 1 - Math.exp(-dt * 18);
    this.current.lerp(desired, a);
    this.camera.position.copy(this.current);
    this.camera.lookAt(focus.addScaledVector(right, this.shoulder * 0.9));
    // trauma-style shake (decays fast) and a speed-driven field of view
    this.st += dt;
    if (this.shake > 0.001) {
      const q = this.shake * this.shake;
      this.camera.rotation.z += Math.sin(this.st * 37) * 0.035 * q;
      this.camera.rotateX(Math.sin(this.st * 29 + 1.3) * 0.03 * q);
      this.camera.rotateY(Math.sin(this.st * 23 + 2.1) * 0.03 * q);
      this.shake = Math.max(0, this.shake - dt * 1.6);
    }
    this.fovKick = (this.fovKick || 0) * Math.exp(-dt * 5); // punches from steals and discoveries spring back
    const f = this.fov + (this.fovTarget + this.fovKick - this.fov) * Math.min(1, dt * 4);
    if (Math.abs(f - this.camera.fov) > 0.01) { this.fov = f; this.camera.fov = f; this.camera.updateProjectionMatrix(); }
  }
}
