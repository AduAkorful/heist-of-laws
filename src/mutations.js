/**
 * "You become what you steal": every stolen law mutates the thief. What a law turns into depends on
 * where it was stolen from, and that mapping is shuffled every run, so the thief never knows what a
 * new law will do until he tries it. Each mutation helps, and each has a catch.
 *
 * Mutations with `charges` are used up one press at a time; the law flies home after the last one.
 * Mutations with `dur` run for that long; the law flies home the moment you trigger it.
 */
export const MUT = {
  pound:  { law: 0, name: 'Ground-pound', hint: 'heavy', charges: 3, desc: 'Slam into the floor and flatten guards nearby.', catch: 'It is very, very loud.' },
  glide:  { law: 0, name: 'Glide', hint: 'light', dur: 9, desc: 'Hold Space in the air to drift across gaps.', catch: 'Sprint and you lift off your feet.' },
  flip:   { law: 0, name: 'Ceiling walk', hint: 'upside-down', dur: 7, desc: 'Gravity flips: walk on the ceiling, high above every gaze.', catch: 'When it ends, you fall.' },
  moon:   { law: 0, name: 'Moon leap', hint: 'bouncy', dur: 8, desc: 'Jump three storeys high.', catch: 'Floaty: hard to land where you meant.' },
  blink:  { law: 1, name: 'Blink', hint: 'thin', charges: 3, desc: 'Dash four metres, straight through anything lawful.', catch: 'Leaves a crackling glitch the guards come to see.' },
  glass:  { law: 1, name: 'Glass step', hint: 'brittle', charges: 4, desc: 'Conjure a pane of glass under your feet, even in mid-air.', catch: 'Panes shatter loudly after a few seconds.' },
  phase:  { law: 1, name: 'Phase', hint: 'hollow', dur: 5, desc: 'Walk through walls, doors and pillars.', catch: 'It ends wherever you happen to be.' },
  xray:   { law: 2, name: 'Second sight', hint: 'clear', dur: 10, desc: 'See every guard and every gaze through walls.', catch: 'Your eyes blaze: guards spot you from much farther.' },
  flare:  { law: 2, name: 'Flare', hint: 'bright', charges: 2, desc: 'Burst a blinding light where you aim. Guards facing it go dark.', catch: 'Everyone comes running to look.' },
  unseen: { law: 2, name: 'Unseen', hint: 'faint', dur: 7, desc: 'Guards cannot see you at all.', catch: 'Over before you know it.' },
};

// which kinds of thing each law can be stolen from, and the mutations they can become
const POOLS = {
  0: { kinds: ['crate', 'block', 'guard', 'machine'], muts: ['pound', 'glide', 'flip', 'moon'] },
  1: { kinds: ['wall', 'door', 'panel', 'block', 'machine'], muts: ['blink', 'glass', 'phase', 'blink', 'glass'] },
  2: { kinds: ['guard', 'sentinel', 'machine'], muts: ['xray', 'flare', 'unseen'] },
};

/** what kind of thing is this law object? */
export function sourceKind(obj) {
  if (obj.guard) return obj.guard.mobile ? 'guard' : 'sentinel';
  if (obj.machine) return 'machine';
  const n = obj.name || '';
  if (/crate/i.test(n)) return 'crate';
  if (/block/i.test(n)) return 'block';
  if (/panel|floor/i.test(n)) return 'panel';
  if (/door|gate/i.test(n)) return 'door';
  return 'wall';
}

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/**
 * This run's strain: what each stolen law turns into. Every distinct source (by name) gets the next
 * mutation from a shuffled bag for that law, so the same source always gives the same power within
 * a run, neighbours differ, and every power turns up sooner or later. A new run reshuffles it all.
 */
export function makeStrain(seed = (Math.random() * 1e9) | 0) {
  const r = rng(seed), map = {}, bags = { 0: [], 1: [], 2: [] };
  const draw = (law) => {
    if (!bags[law].length) {
      const m = [...new Set(POOLS[law].muts)];
      for (let i = m.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [m[i], m[j]] = [m[j], m[i]]; }
      bags[law] = m;
    }
    return bags[law].pop();
  };
  return { seed, map, of: (law, obj) => (map[`${law}:${obj.name}`] ??= draw(law)) };
}

/** a strain's name: deterministic from its seed, so a seed can be shared by name */
const ADJ = ['Weeping', 'Gilded', 'Hollow', 'Crooked', 'Velvet', 'Drowned', 'Laughing', 'Ashen', 'Restless', 'Silver', 'Feral', 'Sleepless', 'Inverted', 'Brittle', 'Patient', 'Starving'];
const NOUN = ['Comet', 'Moth', 'Lantern', 'Orrery', 'Tide', 'Eclipse', 'Loom', 'Keeper', 'Meridian', 'Nebula', 'Bell', 'Compass', 'Tower', 'Ember', 'Prism', 'Locket'];
export function strainName(seed) {
  const r = rng(seed ^ 0x5bd1e995); r();
  return `The ${ADJ[Math.floor(r() * ADJ.length)]} ${NOUN[Math.floor(r() * NOUN.length)]}`;
}
/** today's strain: the same for every thief on the same (local) date */
export function dailySeed(d = new Date()) {
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let h = 2166136261; for (const ch of key) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return { seed: h >>> 0, key };
}
