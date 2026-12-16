import * as THREE from 'three';
import { LAW_NAMES } from './laws.js';
import { POWERS, powerOf } from './mutations.js';

const MAX_HELD = 3;
const RANGE = 16, NEAR = 0.07; // how far you can reach, and by how much you may miss (radians)
const _s = new THREE.Sphere(), _d = new THREE.Vector3();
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
    this.known = new Set(); // powers used at least once
    this.target = null;
    this.hitPoint = new THREE.Vector3();
    hud.slots(this.held, this.selected);
  }

  deny(msg) { this.hud.toast(msg); this.sfx?.deny(); }

  aim() {
    this.ray.setFromCamera({ x: 0, y: 0 }, this.camera);
    this.ray.near = this.cam?.skip(this.ray.ray.direction) ?? 0;
    const hits = this.ray.intersectObjects(this.world.pickables, false);
    let obj = null;
    for (const h of hits) {
      if (h.object.visible === false) continue;
      // ghosted (solidity-less) lawful objects stay targetable; the room shell blocks the ray
      const lo = h.object.userData.lawObject;
      if (lo) { if (h.point.distanceTo(this.player.pos) <= RANGE) { obj = lo; this.hitPoint.copy(h.point); } }
      break;
    }
    obj ??= this.near();
    if (this.target && this.target !== obj) this.target.hovered = false;
    this.target = obj;
    if (obj) obj.hovered = true;
    this.hud.setTarget(obj);
  }

  /** a near miss still counts: whatever is closest to the middle of the view, if it is worth a click and nothing is in the way */
  near() {
    const o = this.ray.ray.origin, d = this.ray.ray.direction, list = [];
    for (const m of this.world.pickables) {
      const lo = m.userData.lawObject; if (!lo || !m.visible || !(this.held.length || this.takeable(lo).length)) continue;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); _s.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
      _d.subVectors(_s.center, o); const far = _d.length(); if (far < 0.3 || _s.center.distanceTo(this.player.pos) > RANGE) continue;
      const off = Math.acos(Math.min(1, _d.dot(d) / far)), over = off - Math.atan(_s.radius * 0.6 / far), keep = lo === this.target ? 1.35 : 1; // what you have hold of doesn't flicker away
      if (off < 1 && over < (m.userData.wide || NEAR) * keep) list.push({ lo, at: _s.center.clone(), score: Math.max(0, over) + off * 0.2 - (keep > 1 ? 0.02 : 0) });
    }
    list.sort((a, b) => a.score - b.score);
    for (const c of list.slice(0, 2)) {
      this.ray.set(o, _d.subVectors(c.at, o).normalize()); this.ray.near = this.cam?.skip(_d) ?? 0; const h = this.ray.intersectObjects(this.world.pickables, false).find((h) => h.object.visible);
      if (h?.object.userData.lawObject === c.lo && h.point.distanceTo(this.player.pos) <= RANGE) { this.hitPoint.copy(h.point); return c.lo; }
    }
    return null;
  }

  /** the target's laws you could take now, in the order Tab cycles them */
  takeable(t = this.target) { return t ? [2, 0, 1].filter((l) => t.hasLaw(l)) : []; }
  pickLaw() { const l = this.takeable(); return l.length ? l[this.pick % l.length] : -1; }

  take(law = this.pickLaw()) {
    const t = this.target;
    if (law < 0) return this.deny(t ? `${t.name} has nothing left to take` : 'Nothing in reach — aim at an object');
    if (!t) return this.deny('Nothing in reach — aim at an object');
    if (!t.hasLaw(law)) return this.deny(`${t.name} has no ${LAW_NAMES[law]} to take`);
    const shut = law === 1 && t.shut?.(); if (shut) return this.deny(shut);
    let pickpocket = false;
    if (t.guard && law > 0) { // sight and solidity are pickpocketed: from behind, or right up close
      const g = t.guard, dx = this.player.pos.x - g.group.position.x, dz = this.player.pos.z - g.group.position.z, d = Math.hypot(dx, dz);
      const facing = (-Math.sin(g.lookYaw) * dx - Math.cos(g.lookYaw) * dz) / Math.max(0.01, d);
      const inFront = facing > Math.cos(g.half + 0.25);
      if (d > 11) return this.deny(`Too far. Sneak closer to ${t.name}`);
      if (inFront && d > 4.5) return this.deny(`${t.name} is watching you. Get behind them, or right up close`);
      pickpocket = !inFront && !g.seeing;
    }
    if (this.held.length >= MAX_HELD) { // hands full: the one nearest to slipping home goes, never one that holds the way open or that the thief stands inside
      const old = this.held.filter((h) => !h.src.shut && !(h.law === 1 && this.player.inside(h.src.collider))).sort((x, y) => x.t - y.t)[0];
      if (!old) return this.deny('Hands full. Use one first: F');
      this.held.splice(this.held.indexOf(old), 1); old.src.give(old.law); this.sfx?.slip();
    }
    t.take(law, this.hitPoint); this.fx?.burst(this.hitPoint, law, 30); this.fx?.stream(this.hitPoint, law); this.fx?.ribbon(this.hitPoint, this.fx.target, law); this.onSteal?.(t, law);
    this.sfx?.take(law); this.hud.pulse(law);
    this.hold(law, t); this.hud.toast(`Took ${LAW_NAMES[law]} from ${t.name}. F: ${POWERS[powerOf(law)].verb}`, 2200);
    if (pickpocket) this.onStyle?.('Pickpocket', 100);
    this.refresh(); this.hud.setTarget(null); this.hud.setTarget(t, this.pickLaw());
  }

  /** torn out of a keeper by hitting it: no aiming, no asking. returns the law, or -1 if there was nothing to take or no hand free */
  rip(g, prefer) {
    const t = g.obj, law = [prefer, 2, 0, 1].find((l) => t.hasLaw(l)); if (law === undefined || this.held.length >= MAX_HELD) return -1;
    const at = t.worldCenter(this.hitPoint); t.take(law, at); this.fx?.burst(at, law, 46); this.fx?.stream(at, law); this.fx?.ribbon(at, this.fx.target, law); this.onSteal?.(t, law);
    this.sfx?.take(law); this.hud.pulse(law); this.hold(law, t);
    this.hud.toast(`Tore the ${LAW_NAMES[law]} out of ${t.name}. F: ${POWERS[powerOf(law)].verb}`, 2200); this.refresh();
    return law;
  }

  hold(law, src) { const duration = HOME_TIME * (this.stay ?? 1); this.held.push({ law, src, duration, t: duration }); this.selected = this.held.length - 1; this.pick = 0; }
  refresh() { this.selected = Math.min(this.selected, Math.max(0, this.held.length - 1)); this.hud.slots(this.held, this.selected); }
  /** the card the selected one would fuse with: the next one of another law */
  partner() { const h = this.held, n = h.length, s = this.selected; for (let i = 1; i < n; i++) if (h[(s + i) % n].law !== h[s].law) return (s + i) % n; return -1; }
  /** somebody took a law back out of your hands (or off the ground it was spent on) */
  restore(obj, law) { for (const list of [this.held, this.spent]) { const i = list.findIndex((h) => h.src === obj && h.law === law); if (i >= 0) list.splice(i, 1); } obj.give(law); this.refresh(); }
  /** tear yourself loose: the law closest to slipping home anyway is the price. Returns it, or -1 */
  lose() { if (!this.held.length) return -1; const h = this.held.reduce((a, b) => (b.t < a.t ? b : a)); this.restore(h.src, h.law); this.hud.pulse(h.law); this.sfx?.slip(); return h.law; }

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

  /** F: spend the selected law. G: spend two different ones together. Either way they fly home */
  use(fuse = false) {
    const a = this.held[this.selected]; if (!a) return this.deny('You carry no laws. Steal one first');
    const b = fuse ? this.held[this.partner()] : null; if (fuse && !b) return this.deny(this.held.length > 1 ? 'Those are the same law. Steal a different one to fuse' : 'It takes two different laws to fuse');
    const cards = b ? [a, b] : [a], id = powerOf(a.law, b?.law), m = POWERS[id];
    if (cards.some((c) => c.law === 1 && this.player.inside(c.src.collider))) return this.deny('Step out of it first');
    const why = this.onUse?.(id); if (why) return this.deny(why);
    for (const c of cards) { if (!c.src.has[c.law]) c.src.give(c.law); const i = this.held.indexOf(c); if (i >= 0) this.held.splice(i, 1); this.hud.pulse(c.law); this.fx?.aura(this.player.pos, c.law); this.sfx?.spend(c.law); }
    if (!this.known.has(id)) { this.known.add(id); this.hud.discover(m); this.onDiscover?.(m); } else this.hud.toast(m.name, 1200);
    this.refresh(); this.hud.setTarget(null); if (this.target) this.hud.setTarget(this.target, this.pickLaw());
    return true;
  }

  update(input) {
    if (this.locked?.()) { if (this.target) { this.target.hovered = false; this.target = null; this.hud.setTarget(null); } return; }
    if (input.hit('KeyF')) this.use(); else if (input.hit('KeyG')) this.use(true);
    for (let i = 0; i < 3; i++) {
      if (input.hit('Digit' + (i + 1)) && i < this.held.length) { this.selected = i; this.refresh(); }
    }
    const before = this.target;
    this.aim();
    if (this.target !== before) this.pick = 0;
    if (input.hit('Tab')) this.pick++;
    if (this.target) this.hud.setTarget(this.target, this.pickLaw());
    if (input.hit('Mouse0') || input.hit('Enter')) this.take();
    if (input.hit('KeyQ')) this.give();
  }
}
