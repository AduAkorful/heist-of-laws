import * as THREE from 'three';
import * as K from '../kit.js';
import { CAST } from '../cast.js';
import { makeRig } from '../models.js';

/* A stone watchman that has woken up: eight metres of rock on real joints. Everything it does is heavy. Feet are
   planted and stay planted, the weight rolls over each one, and whatever it starts it has to finish.
     wake   its head snaps round, it unfolds its arms and steps down off the plinth
     walk   long strides; the arms come up as it gets closer
     slam   one fist goes up, hangs there, and comes down where you were
   A pose is a list of joint angles; everything is a blend from the last one. */
export const S = 3.35, TALL = 0.75;
const { lerp, clamp, smoothstep } = THREE.MathUtils, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/** how it has stood for centuries */
export const STAND = (q) => { q.spine.rotation.x = -0.1; q.armL.rotation.x = q.armR.rotation.x = 0.12; q.armL.rotation.z = 0.1; q.armR.rotation.z = -0.1; q.foreL.rotation.x = q.foreR.rotation.x = 0.22; };

export function buildWatchman(mat) {
  const rig = makeRig([{ geo: K.boxUV(CAST.lamplighter.geo.clone(), 0.3 * S), mat }], CAST.lamplighter), { root, bone: b } = rig, R = CAST.lamplighter.rest, skin = rig.skinned[0];
  skin.receiveShadow = true; skin.raycast = () => {}; root.scale.setScalar(S); root.visible = false;
  const L1 = Math.hypot(R.shinL[2], R.shinL[3]), L2 = Math.hypot(R.footL[2], R.footL[3]), hipY = R.hips[2], sock = R.thighL[2], ankle = hipY + sock - L1 - L2;
  /** puts a foot `f` metres ahead of the hip and `h` off the floor when the hips have sunk by `sink` (all in model units) */
  const leg = (s, f, h, sink, toe) => {
    const y = hipY + sock - sink - ankle - h, D = clamp(Math.hypot(f, y), 0.3, L1 + L2 - 1e-3), A = Math.atan2(f, y), k = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), n = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
    b['thigh' + s].rotation.x = A + k; b['shin' + s].rotation.x = -n; b['foot' + s].rotation.x = n - A - k + toe;
  };
  const head = new THREE.Vector3(), fist = new THREE.Vector3(), to = new THREE.Vector3(), A1 = Math.hypot(...R.foreL.slice(1)), A2 = 0.36;

  /** w: the watchman's state (threats.js moves it). near 0..1: how close you are. jolt: the shake left over from the last footfall */
  function pose(w, t) {
    const near = w.near, up = w.mode === 'wake' ? ease((w.t - 0.5) / 0.7) : 1, slam = w.mode === 'slam' ? w.t : -1, STEP = w.step / S;
    // --- legs: each foot is on the floor for 62% of its cycle and the body travels over it ---
    const c = w.ph / 2, duty = 0.62, reach = 2 * STEP * duty, foot = (s, o) => {
      const u = ((c + o) % 1 + 1) % 1; if (u < duty) return [reach * (0.5 - u / duty), 0, -Math.max(0, u / duty - 0.75) * 1.1];
      const v = (u - duty) / (1 - duty); return [lerp(-reach / 2, reach / 2, ease(v)), Math.sin(Math.PI * v ** 0.8) * (0.13 + STEP * 0.1), lerp(-0.28, 0.22, v)]; };
    const g = w.gait, a = foot('L', 0), d = foot('R', 0.5), roll = Math.sin(c * Math.PI * 2);
    let sink = g * (0.035 + 0.05 * (0.5 + 0.5 * Math.cos(c * Math.PI * 4))) + w.jolt * 0.05, lean = lerp(-0.1, -0.2 - near * 0.16, up), twist = roll * 0.16 * g, rollZ = -roll * 0.075 * g;
    let aL = lerp(0.12, 0.18 - roll * 0.34 * g, up), aR = lerp(0.12, 0.18 + roll * 0.34 * g, up), fL = lerp(0.22, 0.5, up), fR = fL, zL = lerp(0.1, -0.06, up), zR = -zL, split = 0, shift = 0, hitting = 0;
    const k = near * up; aL = lerp(aL, 1.5 + roll * 0.12, k); aR = lerp(aR, 1.22 - roll * 0.12, k); fL = lerp(fL, 0.35, k); fR = lerp(fR, 0.75, k); zL = lerp(zL, -0.24, k); zR = lerp(zR, 0.2, k);
    if (w.mode === 'wake') { const e = ease((w.t - 0.5) / 0.45) * (1 - ease((w.t - 1.35) / 0.5)); sink += e * 0.16; split = e * 0.2; lean -= e * 0.2; }
    if (slam >= 0) { // wind up, hang, come down, stay down, get up
      const A = ease(slam / 0.4), B = clamp((slam - SLAM.lock) / (SLAM.hit - SLAM.lock), 0, 1) ** 2, C = 1 - ease((slam - SLAM.up) / (SLAM.end - SLAM.up)), w1 = A * C, side = w.hand;
      const ax = lerp(lerp(side > 0 ? aR : aL, 3.0, A), 0.95, B), fx = lerp(lerp(0.5, 0.75, A), 0.05, B); split = lerp(0.1, 0.34, B) * w1; shift = lerp(-0.06, 0.26, B) * w1; hitting = B * w1;
      lean = lerp(lean, lerp(0.18, -1.22, B), w1); twist = lerp(twist, side * lerp(-0.42, 0.34, B), w1); sink = lerp(sink, lerp(0.03, 0.6, B), w1); rollZ *= 1 - w1;
      if (side > 0) { aR = lerp(aR, ax, C); fR = lerp(fR, fx, C); zR = lerp(zR, 0.05, w1); aL = lerp(aL, lerp(0.7, -0.5, B), w1); } else { aL = lerp(aL, ax, C); fL = lerp(fL, fx, C); zL = lerp(zL, -0.05, w1); aR = lerp(aR, lerp(0.7, -0.5, B), w1); }
    }
    const still = 1 - g, sp = split * (w.hand > 0 ? -1 : 1); leg('L', a[0] * g - sp - shift, a[1] * g, sink, a[2] * g); leg('R', d[0] * g + sp - shift, d[1] * g, sink, d[2] * g);
    const q = w.strain * 0.012, j = (n) => Math.sin(t * 47 + n * 2.1) * q + Math.sin(t * 31 + n) * w.jolt * 0.02; // straining against being looked at
    b.hips.position.y = hipY - sink; b.hips.position.x = -roll * 0.05 * g; b.hips.position.z = R.hips[3] - shift; b.hips.rotation.set(0, twist * 0.5, rollZ * 0.5);
    b.spine.rotation.set(lean * 0.6 + j(1), -twist * 0.6, -rollZ + j(2)); b.chest.rotation.set(lean * 0.4 + j(3), -twist * 0.9, -rollZ * 0.6);
    b.armL.rotation.set(aL + j(4), 0, zL); b.armR.rotation.set(aR + j(5), 0, zR); b.foreL.rotation.x = fL; b.foreR.rotation.x = fR;
    b.head.rotation.set(clamp(-lean * 0.85 - 0.3 + still * 0.05, -0.5, 0.6), clamp(w.look, -1.25, 1.25) + twist * 0.5, w.tilt + rollZ * 0.5, 'YXZ');
    root.position.set(w.x, w.y, w.z); root.rotation.y = w.base; root.updateMatrixWorld(true);
    if (hitting > 0) { // the arm is aimed so that the fist really lands on the spot
      const n = w.hand > 0 ? 'R' : 'L', arm = b['arm' + n], fore = b['fore' + n]; b.chest.worldToLocal(to.set(w.ax, 0.45, w.az)).sub(arm.position);
      const D = Math.min(to.length(), A1 + A2 - 1e-3), al = Math.acos(clamp((A1 * A1 + D * D - A2 * A2) / (2 * A1 * D), -1, 1)), be = Math.PI - Math.acos(clamp((A1 * A1 + A2 * A2 - D * D) / (2 * A1 * A2), -1, 1));
      arm.rotation.x = lerp(arm.rotation.x, Math.atan2(-to.z, -to.y) - al, hitting); arm.rotation.z = lerp(arm.rotation.z, Math.asin(clamp(to.x / to.length(), -0.7, 0.7)), hitting); fore.rotation.x = lerp(fore.rotation.x, be, hitting); root.updateMatrixWorld(true);
    }
    b.head.getWorldPosition(head); b[w.hand > 0 ? 'foreR' : 'foreL'].localToWorld(fist.set(0, -0.36, 0));
  }
  return { root, pose, head, fist, bone: b };
}
/** when, in seconds, a slam stops following you, lands, starts to rise and is over; how far ahead and how wide it lands */
export const SLAM = { lock: 0.46, hit: 0.64, up: 1.05, end: 1.75, ahead: 2.9, wide: 1.75 };
