import { RAPIER_FLAGS } from './physics.js';
import { EDGES, Z_TOP, DEPTH } from './layout.js';

/* Where a keeper can walk: one-metre squares over the whole vault, with the drawn columns counted as solid. A few squares
   are looked at again every step, so a risen gate or a vanished door opens the way within a second. */
const X0 = -12, Z0 = Z_TOP, W = 24, D = DEPTH, N = W * D, FAR = 32000;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], AROUND = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Nav {
  constructor(physics) {
    this.physics = physics; this.open = new Uint8Array(N); this.queue = new Int16Array(N); this.at = 0; this.ready = false; this.clock = 0;
    this.fields = Array.from({ length: 8 }, () => ({ to: -1, t: -9, d: new Int16Array(N) }));
    this.body = new physics.R.Capsule(0.4, 0.4); this.NONE = { x: 0, y: 0, z: 0, w: 1 };
  }
  cell(x, z) { const i = Math.floor(x - X0), k = Math.floor(Z0 - z); return i < 0 || k < 0 || i >= W || k >= D ? -1 : k * W + i; }
  x(c) { return X0 + (c % W) + 0.5; }
  z(c) { return Z0 - Math.floor(c / W) - 0.5; }
  free(x, z) { const c = this.cell(x, z); return c >= 0 && this.open[c] === 1; }

  look(c) {
    const p = { x: this.x(c), y: 0.9, z: this.z(c) }, F = RAPIER_FLAGS;
    const still = (k) => !k.isSensor() && (!k.parent() || k.parent().isFixed());
    const shut = this.physics.world.intersectionWithShape(p, this.NONE, this.body, F.EXCLUDE_SENSORS | F.EXCLUDE_DYNAMIC | F.EXCLUDE_KINEMATIC, undefined, undefined, undefined, still);
    this.open[c] = !shut && this.physics.castRay({ x: p.x, y: 0.5, z: p.z }, { x: 0, y: -1, z: 0 }, 1) != null ? 1 : 0;
  }
  update(dt, room) {
    this.clock += dt;
    if (!this.ready) { this.ready = true; for (let c = 0; c < N; c++) this.look(c); return; }
    const r = Math.max(0, Math.min(4, room)), n = W * (EDGES[r] - EDGES[r + 1]), base = W * (Z0 - EDGES[r]);
    for (let i = 0; i < (n > 600 ? 16 : 8); i++) { this.at = (this.at + 7) % n; this.look(base + this.at); } // 7 shares no factor with the room, so every square gets its turn
  }
  /** the open square nearest to a point */
  near(x, z, reach = 4) {
    const c = this.cell(Math.max(X0 + 0.5, Math.min(-X0 - 0.5, x)), z); if (c < 0) return -1; if (this.open[c]) return c;
    const i = c % W, k = (c - i) / W; let best = -1, bd = 1e9;
    for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
      const u = i + a, v = k + b; if (u < 0 || v < 0 || u >= W || v >= D || !this.open[v * W + u]) continue;
      const d = (X0 + u + 0.5 - x) ** 2 + (Z0 - v - 0.5 - z) ** 2; if (d < bd) { bd = d; best = v * W + u; }
    }
    return best;
  }
  /** steps from everywhere to one square; kept for half a second, so several keepers share one */
  field(to) {
    let f = this.fields.find((q) => q.to === to && this.clock - q.t < 0.5); if (f) return f.d;
    f = this.fields.reduce((a, b) => (b.t < a.t ? b : a)); f.to = to; f.t = this.clock; const d = f.d.fill(FAR), Q = this.queue; let h = 0, e = 0; Q[e++] = to; d[to] = 0;
    while (h < e) { const c = Q[h++], i = c % W; for (const [a, b] of SIDES) { if (i + a < 0 || i + a >= W) continue; const n = c + a + b * W; if (n < 0 || n >= N || !this.open[n] || d[n] !== FAR) continue; d[n] = d[c] + 1; Q[e++] = n; } }
    return d;
  }
  /** can you walk there in a straight line? */
  straight(x, z, tx, tz) {
    const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz), n = Math.ceil(l / 0.4);
    for (let i = 1; i <= n; i++) if (!this.free(x + dx * i / n, z + dz * i / n)) return false;
    return true;
  }
  /** where to head next on the way to (tx, tz). Writes out.x, out.z; false if there is no way */
  next(x, z, tx, tz, out) {
    out.x = tx; out.z = tz; if (!this.ready || this.straight(x, z, tx, tz)) return true;
    const to = this.near(tx, tz), from = this.near(x, z); if (to < 0 || from < 0) return false;
    const d = this.field(to); if (d[from] === FAR) return false;
    let c = from;
    for (let s = 0; s < 5 && d[c] > 0; s++) {
      const i = c % W; let best = c;
      for (const [a, b] of AROUND) {
        if (i + a < 0 || i + a >= W) continue; const n = c + a + b * W; if (n < 0 || n >= N || d[n] >= d[best]) continue;
        if (a && b && (!this.open[c + a] || !this.open[c + b * W])) continue; best = n;
      }
      if (best === c || (s > 0 && !this.straight(x, z, this.x(best), this.z(best)))) break; c = best;
    }
    if (c === to) return true; out.x = this.x(c); out.z = this.z(c); return true;
  }
}
