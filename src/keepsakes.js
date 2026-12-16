import * as THREE from 'three';

/* What the thief takes from each room on the way out. Every one changes what you can do in the rooms after it, hangs from
   the belt for the rest of the run, and shows at the top left of the screen. (The fifth room's is the Law Core.) */
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const KEEPSAKES = [
  { name: 'Bell-bronze spur', short: '3 dashes', color: 0xe0953c, css: '#f0b060', does: 'You can <b>dash three times</b> in a row.', icon: svg('M12 2c4 0 6 3 6 8 0 4 1 6 3 8H3c2-2 3-4 3-8 0-5 2-8 6-8zM9.5 20h5a2.5 2.5 0 0 1-5 0z'), wear: (p) => { p.maxDash = 3; p.dashes = 3; } },
  { name: 'Iron heart', short: 'Saves you once', spent: 'Broken until next room', color: 0xff4630, css: '#ff8a70', does: 'The next blow that would end you <b>breaks it instead</b>. It mends in every new room.', icon: svg('M12 21 3.5 12.5a5.200 5.200 0 0 1 8.5-6 5.200 5.200 0 0 1 8.5 6z'), wear: (p) => { p.ward = true; } },
  { name: 'Eclipse feather', short: '3 jumps', color: 0xb98cff, css: '#c9a8ff', does: 'You can <b>jump a third time</b>, in the air.', icon: svg('M20 3C11 3 6 8 6 15l-3 6 2 .5L7.5 17C15 17 20 12 20 3zM9 14l7-7z'), wear: (p) => { p.maxAir = 2; p.airJumps = 2; } },
  { name: 'Drowned lantern', short: 'Laws last twice as long', color: 0x4ff0ff, css: '#7cecff', does: 'Stolen laws stay in your hands <b>twice as long</b>.', icon: svg('M9 2h6v3l3 3v11l-2 3H8l-2-3V8l3-3zM10 10v7h4v-7z'), wear: (p, laws) => { laws.stay = 2; for (const h of laws.held) { h.t *= 2; h.duration *= 2; } laws.refresh(); } },
];

/** the four charms on the thief's belt, hidden until they are earned */
export function charms(hips) {
  const none = new THREE.BufferGeometry(); // victory.js gives each its shape
  return KEEPSAKES.map((k, i) => {
    const m = new THREE.Mesh(none); m.position.set([-0.17, -0.07, 0.07, 0.17][i], -0.03 - (i % 3 ? 0.04 : 0), [0.13, 0.19, 0.19, 0.13][i]); m.rotation.y = [-0.6, -0.2, 0.2, 0.6][i]; m.visible = false; hips.add(m); return m;
  });
}
