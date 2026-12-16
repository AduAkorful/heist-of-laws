/* Where each room starts and ends along the vault (z runs downwards into it). Everything that needs to know, the light in
   the shaders, the floors, the keepers' map, the baked stone, asks here. */
export const EDGES = [50, 32, -4, -40, -76, -100], Z_TOP = EDGES[0], Z_END = EDGES[5], DEPTH = Z_TOP - Z_END;
export const roomMid = (i) => (EDGES[i] + EDGES[i + 1]) / 2, roomHalf = (i) => (EDGES[i] - EDGES[i + 1]) / 2;
export const roomAtZ = (z) => { for (let i = 0; i < 4; i++) if (z > EDGES[i + 1]) return i; return 4; };
/** how hard each room bites: the first one teaches, the last one means it. How fast keepers notice you, how long a warning
    lasts and how fast each room's own danger comes all follow from this one line (1 is the tomb) */
const BITE = [0.6, 1, 0.46, 1.25, 1.05];
export const HARD = [...BITE];
/** every time a room beats you it lets up a little, down to half. Nobody is told, and nobody should be stuck for good */
export const ease = (room, lost) => { HARD[room] = BITE[room] * Math.max(0.5, 1 - 0.1 * lost); };
/** the first room was drawn with its front wall at z = 14 */
export const CATH = Z_TOP - 14;
/** and the fortress with its own at 14 */
export const FORT = EDGES[1] - 14;
/** the giant's arena: the middle of the round floor, how far out its wall stands, how high it goes */
export const PEN = { z: -88, r: 11.6, h: 27 };
/** the tomb's drain, under the water */
export const SLUICE = [7.2, -60.4];
/** the middle of each grating over the fortress's furnace */
export const FIRE_X = [-3.4, 1.2, 5.6];
