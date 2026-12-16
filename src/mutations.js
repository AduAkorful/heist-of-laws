/* What a stolen law does for you. Always the same, so you can plan with it: each law gives the thief the one thing that
   law was holding back. Carry two different ones and they can be fused into something stronger. */
export const POWERS = {
  flip:    { laws: [0], secs: 8, name: 'Upend', verb: 'turn the room over', desc: 'Up is down. You run on the ceiling, and everyone else falls to it.', catch: 'When it ends, everything comes down. So do you.' },
  possess: { laws: [1], secs: 12, name: 'Possess', verb: 'fly into a keeper', desc: 'Wear a keeper’s body. <b>LMB</b> swings, <b>Shift</b> uses its special move, <b>F</b> lets go.', catch: 'You have to be looking at one, sixteen metres at most.' },
  dark:    { laws: [2], secs: 8, name: 'Blackout', verb: 'put out every light', desc: 'Nobody in the room can see. You can: every keeper glows through the walls.', catch: 'Bump into one and it will still grab you.' },
  hole:    { laws: [0, 1], secs: 5, name: 'Black hole', verb: 'Pulls keepers and you', desc: 'It opens where you look, and swallows keepers whole.', catch: 'It pulls on you too.' },
  still:   { laws: [1, 2], secs: 6, name: 'Frozen time', verb: 'Stops guards and hazards', desc: 'Everything stops but you.', catch: 'It all starts again at once.' },
  decoy:   { laws: [0, 2], secs: 9, name: 'Decoy', verb: 'Lures guards away', desc: 'A copy of you runs where you look, and they all chase it.', catch: 'One touch and it is only moths.' },
};
/** the power one law gives, or two different ones fused */
export const powerOf = (a, b = a) => Object.keys(POWERS).find((k) => { const l = POWERS[k].laws; return a === b ? l.length === 1 && l[0] === a : l.length === 2 && l.includes(a) && l.includes(b); });
