import * as THREE from 'three';
import { LAW_NAMES } from './laws.js';
import { MUT, makeStrain } from './mutations.js';

const MAX_HELD = 3;
const RANGE = 16;
export const HOME_TIME = 26; // seconds a stolen law stays in your hands before it slips home

/** Aim with the reticle, take / give back laws. (Day 2 grows this into the full carry/spend loop.) */
export class LawSystem {
  constructor(camera, world, player, hud) {
    this.sfx = null; this.fx = null; this.camera = camera; this.world = world; this.player = player; this.hud = hud;
    this.ray = new THREE.Raycaster();
    this.ray.far = 60;
    this.held = []; this.spent = [];
    this.selected = 0;      // which carried card F uses (index into held)
    this.pick = 0;          // which of the target's laws LMB takes (index into its present laws)
    this.strain = makeStrain();
    this.known = new Set(); // mutations discovered this run
    this.uses = 0; this.surges = 0;
    this.target = null;
    this.hitPoint = new THREE.Vector3();
    hud.slots(this.held, this.selected, new Set());
  }

  deny(msg) { this.hud.toast(msg); this.sfx?.deny(); }

  aim() {
    this.ray.setFromCamera({ x: 0, y: 0 }, this.camera);
    const hits = this.ray.intersectObjects(this.world.pickables, false);
    let obj = null;
    for (const h of hits) {
      if (h.object.visible === false) continue;
      // ghosted (solidity-less) lawful objects stay targetable; the room shell blocks the ray
      const lo = h.object.userData.lawObject;
      if (lo) { if (h.point.distanceTo(this.player.pos) <= RANGE) { obj = lo; this.hitPoint.copy(h.point); } }
      break;
    }
    if (this.target && this.target !== obj) this.target.hovered = false;
    this.target = obj;
    if (obj) obj.hovered = true;
    this.hud.setTarget(obj);
  }

  /** the target's laws you could take now, in the order Tab cycles them */
  takeable(t = this.target) { return t ? [2, 0, 1].filter((l) => t.hasLaw(l)) : []; }
  pickLaw() { const l = this.takeable(); return l.length ? l[this.pick % l.length] : -1; }

  take(law = this.pickLaw()) {
    const t = this.target;
    if (law < 0) return this.deny(t ? `${t.name} has nothing left to take` : 'Nothing in reach — aim at an object');
    if (!t) return this.deny('Nothing in reach — aim at an object');
    if (this.held.length >= MAX_HELD) return this.deny('Hands full — carry at most three laws');
    if (!t.hasLaw(law)) return this.deny(`${t.name} has no ${LAW_NAMES[law]} to take`);
    let pickpocket = false;
    if (t.guard && law === 2) { // sight is a pickpocket: from behind, or right up close
      const g = t.guard, dx = this.player.pos.x - g.group.position.x, dz = this.player.pos.z - g.group.position.z, d = Math.hypot(dx, dz);
      const facing = (-Math.sin(g.lookYaw) * dx - Math.cos(g.lookYaw) * dz) / Math.max(0.01, d);
      const inFront = facing > Math.cos(g.half + 0.25);
      if (d > 11) return this.deny(`Too far. Sneak closer to ${t.name}`);
      if (inFront && d > 4.5) return this.deny(`${t.name} is watching you. Get behind them, or right up close`);
      pickpocket = !inFront && !g.seeing;
    }
    t.take(law, this.hitPoint); this.fx?.burst(this.hitPoint, law, 30); this.fx?.stream(this.hitPoint, law); this.fx?.ribbon(this.hitPoint, this.fx.target, law); this.onSteal?.(t, law);
    this.sfx?.take(law); this.hud.pulse(law);
    const mut = this.strain.of(law, t), m = MUT[mut];
    this.held.push({ law, src: t, t: HOME_TIME, mut, left: m.charges || 1 });
    this.selected = this.held.length - 1; this.pick = 0;
    this.hud.toast(this.known.has(mut) ? `Took ${LAW_NAMES[law]} from ${t.name}: ${m.name}` : `Took ${LAW_NAMES[law]} from ${t.name}. It feels… ${m.hint}. Press F to find out`, 2600);
    if (pickpocket) this.onStyle?.('Pickpocket', 100);
    this.refresh(); this.hud.setTarget(null); this.hud.setTarget(t, this.pickLaw());
  }

  refresh() { this.selected = Math.min(this.selected, Math.max(0, this.held.length - 1)); this.hud.slots(this.held, this.selected, this.known); }

  /** give a carried law back to the aimed object: its own law first, else the selected card's */
  give(law) {
    const t = this.target;
    if (!t) return this.deny('Aim at an object to give it back');
    if (!this.held.length) return this.deny('You carry no laws');
    let i = law == null ? this.held.findIndex((h) => h.src === t) : this.held.findIndex((h) => h.law === law && h.src === t);
    if (i < 0) i = law == null ? (this.held[this.selected] && !t.hasLaw(this.held[this.selected].law) && t.base.includes(this.held[this.selected].law) ? this.selected : this.held.findIndex((h) => !t.hasLaw(h.law) && t.base.includes(h.law))) : this.held.findIndex((h) => h.law === law);
    if (i < 0) return this.deny(`${t.name} has nothing missing that you carry`);
    law = this.held[i].law;
    if (law === 1 && this.player.inside(t.collider)) return this.deny('Step out of it first');
    if (!t.give(law, this.hitPoint)) return this.deny(`${t.name} can't hold ${LAW_NAMES[law]}`);
    this.fx?.burst(this.hitPoint, law, 28);
    this.sfx?.give(law); this.hud.pulse(law);
    this.held.splice(i, 1);
    this.hud.toast(`Returned ${LAW_NAMES[law]} to ${t.name}`);
    this.refresh(); this.hud.setTarget(null); this.hud.setTarget(t, this.pickLaw());
  }

  /** Caught: every carried law flies back to where it was stolen from. */
  returnAll() {
    for (const h of this.held) h.src.give(h.law);
    this.held.length = 0;
    this.selected = 0; this.refresh();
    this.hud.setTarget(null);
  }

  /** respawn: every spent law grows back, so a room can never be left unsolvable */
  restoreSpent() { for (const s of this.spent) s.src.give(s.law); this.spent.length = 0; }

  /** held laws drift home: when the timer runs out the law flies back to where it was stolen */
  tick(dt) {
    let changed = false;
    for (let i = this.spent.length - 1; i >= 0; i--) {
      const s = this.spent[i]; s.t -= dt;
      if (s.t <= 0) { s.src.give(s.law); this.spent.splice(i, 1); this.hud.toast(`${s.src.name} recovered its ${LAW_NAMES[s.law]}`); }
    }
    for (let i = this.held.length - 1; i >= 0; i--) {
      const h = this.held[i];
      h.t -= dt;
      if (h.t <= 0 && h.law === 1 && this.player.inside(h.src.collider)) { h.t = 0.4; continue; } // never re-solidify around the thief
      if (h.t <= 0) {
        h.src.give(h.law);
        this.held.splice(i, 1);
        this.hud.toast(`${LAW_NAMES[h.law]} slipped home to ${h.src.name}`);
        this.sfx?.slip();
        changed = true;
      }
    }
    this.hudT = (this.hudT || 0) + dt;
    if (changed || (this.hudT > 0.12 && this.held.length)) { this.hudT = 0; this.refresh(); }
  }

  /** F: use the selected card's mutation. Carry three laws and it may surge into something else. */
  use(idx = this.selected) {
    const card = this.held[idx];
    if (!card) return this.deny('You carry no laws. Steal one first');
    let mut = card.mut, surge = false;
    if (this.held.length >= 3 && Math.random() < (this.surgeChance ?? 0.25)) {
      const others = Object.keys(MUT).filter((k) => k !== mut);
      mut = others[Math.floor(Math.random() * others.length)]; surge = true; this.surges++;
    }
    if (!this.onUse?.(mut)) return this.deny(`${MUT[mut].name}: nothing happens here`);
    this.uses++;
    const m = MUT[mut], first = !this.known.has(mut);
    this.known.add(mut);
    if (surge) this.hud.surge(m, first); else if (first) this.hud.discover(m);
    if (surge || first) this.onDiscover?.(m, surge);
    else this.hud.toast(m.name, 1200);
    this.sfx?.spend(m.law); this.hud.pulse(m.law); this.fx?.aura(this.player.pos, m.law);
    card.left--;
    if (card.left <= 0) { // used up: the law flies home
      card.src.give(card.law); this.held.splice(idx, 1);
      if (MUT[card.mut].charges) this.hud.toast(`${MUT[card.mut].name} spent. ${LAW_NAMES[card.law]} flew home to ${card.src.name}`, 2000);
    }
    this.spentCount = (this.spentCount || 0) + 1;
    this.refresh(); this.hud.setTarget(null); if (this.target) this.hud.setTarget(this.target, this.pickLaw());
    return true;
  }
  spend() { return this.use(); }

  update(input) {
    if (input.hit('KeyF')) this.use();
    for (let i = 0; i < 3; i++) {
      if (input.hit('Digit' + (i + 1)) && i < this.held.length) { this.selected = i; this.refresh(); }
    }
    const before = this.target;
    this.aim();
    if (this.target !== before) this.pick = 0;
    if (input.hit('Tab')) this.pick++;
    if (this.target) this.hud.setTarget(this.target, this.pickLaw());
    if (input.hit('Mouse0') || input.hit('KeyE')) this.take();
    if (input.hit('Mouse2') || input.hit('KeyQ')) this.give();
  }
}
