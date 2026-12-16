# Heist of Laws

OpenGame jam entry (solo, browser). Vite + Three.js + Rapier. Builds to static files, `index.html` at the root.

    npm install
    npm run dev       # local dev server
    npm run build     # -> dist/  (upload the contents of dist/ as the entry)
    npm run preview   # serve dist/ locally

URL flags: `?debug` stats overlay (F3 toggles), `?bloom=0` no post-processing, `?fixed` disable adaptive resolution.

## Controls
WASD move · Shift run · Space jump · mouse look (click to capture) · wheel zoom · R respawn ·
1/2/3 choose law (gravity / solidity / sight) · LMB or E take from aimed object · RMB or Q give back.

## Day 1 status
- third-person camera (shoulder offset, wall pull-in), kinematic capsule character, push/carry
- grey test room: brass crates, marble block, vault wall, pillar, ledge + vent, sweeping sentinel
- grey-out: taking a law spreads grey from the aim point, edged in the law colour
  - gravity: object goes weightless and rises (can carry the player), locked level
  - solidity: object turns ghostly and everything passes through it
  - sight: sentinel goes blind, its vision cone dies
- adaptive resolution to hold ~48+ fps; MSAA + light bloom

## Day 2 status
- guards: two patrols + a sweeping sentinel; vision cone + line-of-sight, spot meter, chase, catch
- stealing sight blinds a guard (cone dies, cannot spot or catch); stealing gravity floats them to the ceiling
- carried laws remember their source; getting caught sends them all home and respawns you
- spending = give a carried law back to an object that lost it (any carried law, any matching object)
- known limits: guards chase in a straight line and slide along obstacles (no pathfinding yet)

## Day 3 status
- vault level: Room 1 Sight, Room 2 Solidity, Room 3 Gravity (grey-boxed, one law each); old test room at `?room=test`
- combinations: take a floor panel's solidity under a guard and he drops through the floor (KO 14 s);
  take his gravity too and he just hangs in the air over the hole
- carried laws slip home after 26 s (timer bar on each slot); caught or fallen = all laws fly home, respawn at room checkpoint
- grey trail: carrying a law leaves fading grey footprints; guards that see them follow them to you
- guards also investigate anything visibly wrong (a floating guard, a wall missing its solidity)
- alarm: any spotting raises a shared alarm and every sighted guard heads for the last known position
- exit: ride the Room 3 crate up, jump to the ledge, walk into the vent

## Day 4 status
- five rooms: 1 Sight, 2 Solidity, 3 Gravity, 4 Combination (all guards + a sealed door), 5 The Law Core (needs all three laws)
- Room 3's vent now leads on to Room 4; the Law Core on the Room 5 platform ends the run
- haul score: Law Core 2000 + relics 250 each (16) + laws banked 500 each + time bonus (max 1500, par 8:00) - alarms 100 - catches 300
- live timer / haul / relic counter; best score kept in localStorage
- menus: title, pause (freezes the game; restart), results; Esc pauses via pointer unlock
- content is locked: Day 5 is art, sound and the speed pass

## Day 5 status (art, sound, speed)
- sound (since replaced by an original score and recorded effects, see CREDITS.md): ambience, per-law take/give, relic chime, steps, jump/land, alarm siren, caught, fall, win; M mutes; pauses with the menu
- art: law-coloured screen pulse on take/give, glowing doorway frames, tinted ceiling lamps, drifting dust, title-screen camera drift, softer cones (front faces only, fade near camera)
- speed: adaptive resolution (down to 0.55) then bloom off as a last resort; simulation costs ~0.3 ms/step; ~75-150 draw calls
- verified: real pointer lock, mouse-look, LMB take, Esc/unlock pause, 1080p / 1366x768 / 1024x600 / 2560x1080 / 800x500, subfolder hosting, 9000-step random soak with no NaN/escape

## Budget (measured, headless Chromium)
dist ~5.0 MB (Rapier wasm is inlined, 1.7 MB gzip) · first frame ~0.6 s after load · 54 draw calls, ~1.7k tris.

## Overhaul (visuals + depth)
- **Visuals**: procedural PBR marble/stone/brass (`src/textures.js`), env-lit reflections, fog, bloom + colour grade (`src/grade.js`), modelled props (`src/models.js`: columns, panelled doors, brass-bound crates), animated humanoid thief/guards and lantern sentinels, dust motes.
- **Grey-out FX** (`src/fx.js`): pooled spark bursts in each law's colour when a law is taken/returned; the world desaturates as you carry more.
- **Spend a law (F)**: burn a carried law for a power instead of banking it (500 pts): Gravity → low gravity high jumps (7 s), Solidity → phase through lawful walls/doors/pillars (4.5 s; never ends inside a wall), Sight → invisible to guards (9 s). The object stays grey for good.
- **Ghost bonus**: +500 for a run with zero alarms and zero catches.
- **Architecture pass** (`src/decor.js`): marble pilasters with brass capitals, baseboards and crown moulding, wall sconces, brass architraves on every doorway/vent, glowing law-glyph murals in each room (eye / cube / falling arrow; the Core sigil on the back wall), additive light shafts under the ceiling lamps. Prop and decor textures use world-scale box-projected UVs, so brass and marble never stretch.
- **Law stream FX**: a stolen law flies into the thief as a ribbon of coloured motes.
- **Generative music** (`Sfx.music`): minor-pentatonic plucks over a bass pulse, scheduled on the audio clock; denser with each law carried, faster and urgent when guards are hunting you.
- **Contextual tips**: one-time hints for the first steal, first carried law, full hands, first alarm and first phase.
- Verified (headless software GL): full route, soak (9000 steps, 0 bad), HUD at 5 window sizes, build 5.0 MB, ready ≈ 7–9.5 s on SwiftShader (cold), draw calls ≈ 185–255 incl. shadows, ≈ 100–118k tris.

## Audit pass (bugs & exploits fixed)
- Spent guard laws regrow after 20 s; every spent law and every crate/block resets on respawn (no unsolvable rooms).
- A floating, KO'd or blinded guard no longer holds the alarm on; investigating gives up on unreachable targets (no wall-jammed guards).
- Alarms pull guards in the same room; guards in the neighbouring room come to guard the connecting doorway.
- Standing on a crate is no longer a safe zone; invisibility stops an active chase from homing on you and from catching you.
- R ("back to checkpoint") returns your laws and counts as caught if you were being chased; ignored while paused.
- Solidity never re-forms around the thief (slip-home waits, give-back is refused while inside).
- Guards falling through a trapdoor always finish the fall; the Core gate reaches the ceiling (no crate-ride over it).
- Vision cones are clipped where the guard's gaze hits a wall (no light bleeding into the next room).
- Win fanfare no longer muted by the results screen; clicking the results panel doesn't steal the mouse; music doesn't burst after unmute.
- No shader recompile when the thief turns ghostly; ghosted objects stop casting shadows; adaptive resolution can't oscillate; hi-DPI internal resolution capped at 1.25x.
- Point lights pooled to the 3 lamps nearest the player (constant light count, half the per-pixel cost).
- Results show a rank (S/A/B/C/D). Spending a law has its own shimmer sound.
- `?fixed` + `__heist.filmStep()` drive deterministic frame capture (used for the trailer).

## Character redesign
- Thief and guards are now single **SkinnedMesh** figures (one draw call each) with a 14-bone rig: knees, elbows, spine lean, hip bob, idle breathing, airborne flail, and a cape that trails with speed.
- Thief: hood, mask with glowing eye slits, violet scarf, cross strap, loot satchel, cape. Guards: tall custodian helmets with a brass crest and lantern, visor slit (their "eye"), long split coats, epaulettes, sash, baton.
- The grey-out front now follows animated limbs (computed after skinning).
- Trailer: `heist-of-laws-trailer.mp4` (26 s, captured deterministically with `filmStep`).

## Motion & danger pass
- **Character motion**: gait advances by distance covered (no foot-skating), stride lengthens with speed, pelvis/shoulder counter-rotation, lean into turns, landing squash, rising/falling jump poses, curved cape that trails and sways. Gait speed uses the distance actually moved, so running into a wall no longer runs on the spot.
- **Sneak (hold C)**: crouched, 2.5 m/s, silent footsteps, guards notice you at less than half the rate.
- **Guards**: accelerate/brake instead of snapping, pause at each patrol post and scan, flinch when they spot you, hand-to-brow search pose, alert run posture when hunting. Sentinels stop sweeping and lock onto a glimpse.
- **Awareness instead of instant detection**: suspicion builds faster up close and when you sprint, slower at the cone's edge or while sneaking. At 40 % the guard says "Hm?", stops, turns and walks over to check; at 100 % it's "Thief!" and a chase.
- **Danger feedback**: a filling ?/! ring over each watcher (edge-of-screen arrows when off-screen), voice barks, a red vignette that grows with suspicion, heartbeat audio, a spotted stinger, panned guard footsteps, lamps that pulse red during an alarm, camera shake, FOV kick when sprinting, and a slow-motion beat when you're caught.
- Fixes: you could walk through any lawful wall/door/gate just by pressing into it; a 3 s grace after respawn stops spawn-catches; Room 2 spawn and the Night guard's route moved so respawns aren't in a patrol's face.
