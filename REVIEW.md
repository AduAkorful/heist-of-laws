# Heist of Laws — grand prize review
16 December 2026 · Local production preview · Solo development deadline

## 1. Verdict

**I would not award it the grand prize today.** The thief, the bell and the eclipse are memorable enough to put it in the conversation. What costs it the prize is that the game repeatedly misdirects your attention at the instant your decision matters. It frames a tomb while asking for a bell, calls for a slide under a shut gate, then covers the action to explain a power you just spent. One of the best fusions even has an invisible centre. I trust the art direction much more than I trust the instructions.

## 2. Scores

These are my panel scores for the build I could test, with no assumed weighting or knowledge of competing entries.

| Jam criterion | /10 | Reason |
|---|---:|---|
| Creativity | 9 | Stealing a property from the world, wearing it and then giving it back is a superb premise with a distinctive protagonist. |
| Depth | 7 | The same law can change terrain, buy an escape from a grab or fuel a combination, though the main route seldom asks me to choose deliberately. |
| Fun | 6 | Swinging into a dash and dropping the bell on pursuers are excellent, but repeated dead runs into closed iron drained my enthusiasm early. |
| Performance | 6 | A fresh 1080p test met the median frame target at half linear resolution on this laptop, with uneven delivery and a much worse resize result. |
| Visual fidelity | 7 | The silhouettes, room palettes and light are striking, but soft edges, intrusive panels and an absent centrepiece effect undermine them in motion. |

| Review area | /10 | Reason |
|---|---:|---|
| Game flow | 5 | The room ideas escalate well on paper, but the opening tests patience before mastery and a busy finish can hide the replay button. |
| Mechanics | 7 | The theft itself has consequences, but saving laws is often simpler and safer than experimenting with them. |
| Gameplay feel | 6 | The scarf carries momentum convincingly and the dash has a clear transformation, but tight camera recovery and ambiguous danger cues make failures harder to read. |
| Design | 7 | The title makes a professional first impression and each space has an identity, while the HUD frequently fights the composition. |
| Music | 7 provisional | The danger states and room beds are thoughtfully built, though repeated alerts restart the same musical attack. |
| Sound effects | 8 provisional | The sample variation, spatial cues and animation timing show care, with a specific risk of several major hits masking each other. |
| Technical polish | 5 | A reproducible fusion bug and clipped results are shipment defects even if the target machine runs smoothly. |

## 3. What I actually tested

I used the existing server at http://localhost:4173/ and looked at the local working tree after the first play attempts. No rebuild. Paths and line numbers below refer to that source. I did not establish byte-for-byte parity with the served bundle.

**No hands-on human playthrough.** I drove muted headless Chrome 158 with Playwright keyboard and mouse events, including pointer lock, and examined stills and frame sequences. All inputs were software-driven. I cannot feel the keys, measure hand-to-screen latency by touch, or judge the physical comfort of your laptop. I simulated the touchpad restriction by withholding mouse motion during movement and using arrows, V, Enter and E. The game continued running between some observations. Times and deaths are unsuitable as estimates of a newcomer's skill.

- **Careful start.** Moved, looked around, tried clicking, found the keyboard hint, took Solidity, rang the bell and failed at the Cathedral exit. I recorded the opening observations before source inspection. The successful delayed approach came later.
- **Rush.** Jumped and dashed toward the gate, then retried the bell route with different delays. After reading the timing I got through to Fortress using a timed sequence from a fresh title screen, with no state edits or teleport. I got caught there. This was the furthest room reached in a continuous input-only route. On a further run I used a script reading player position and camera yaw to steer with keys around the bends. It reached the Fortress checkpoint and triggered the door siege multiple times (push, siege0). I did not cross into Abyss by that route. Under your rule the scripted transition does not count as a room played.
- **Break attempts.** Rushed the shut gate without ringing, tried repeated slides, dashes, checkpoint retries and score accumulation. The direct bypass failed. Also stole from the tomb and right-hand crate and fused them using inputs alone.
- **Assisted inspection only.** I used window.__heist and player.teleport to visit the Abyss, Tomb and Giant spawns, then moved with keys. I jumped and dashed across part of Abyss, tried the Tomb rings and landed in water, and tried jumping and swinging in Giant. I placed the thief on the Core, bypassing the cage and climb. One flight failed with time left. On another I held W and V and tapped Shift, reaching the skiff with 12.9 seconds left. I did not call finish to get that result. I separately supplied a pair of laws to inspect the fusion and replayed a synthetic 14-row score layout at all five sizes. These are diagnostic tests. I did **not** complete three normal runs, earn the later rewards normally or verify end-to-end balance. Confidence in later rooms is lower.
- **Audio stayed muted.** I measured the MP3 files with FFmpeg EBU R128, inspected the effects index and read the mixer and triggers. I did not hear the mix. Musical appeal, memorability, audible seams, positioning and actual impact remain unverified.
- **Evidence folder** — `/tmp/heist-panel-1216` outside the repository. Names below are JPEG basenames. For motion, step through `arc0.jpg` to `arc8.jpg` and `flight00.jpg` to `flight14.jpg`, then `race0.jpg` through `race25.jpg` in increments of five. Capturing slows the game, so I measured frames separately.

### First impressions

**Title — menu.jpg.** The gold lettering, cool nave, enormous lit figure and tiny thief make a strong invitation. The three verbs are a better pitch than a paragraph of lore. The figure owns the frame, and I initially looked at it more than the thief. Keep the shot.

**First minute — start, bell, left, aim, assist.** At about 12 seconds I had a gold-highlighted tomb dead ahead and a bell partly outside the picture. My click took from the tomb. Looking up found an RMB ring. By 45 seconds a statue filled much of my view. At 54 seconds I was reading a goal, an alarm, a target label and a power card while trying to find the bell. Holding V and using Enter made a genuine difference.

**First room — first, through, crash, past.** The bell falling is the first moment I understood the promise. I wanted to see what it hit. Instead I was already obeying the instruction to dash and slide. I arrived at bars with no usable gap, got thrown sideways and had to repeat the theft. The eventual successful tactic was to wait before committing.

### Machine and limits

Ubuntu 26.04.1, Intel Core i5-6300U, Intel HD 520 via ANGLE/Mesa OpenGL ES, hardware acceleration, browser scale factor 1. Localhost with a fresh browser context, no bandwidth throttling. This is one integrated GPU in headless Chrome. It is not a certification of the jam machine.

| Viewport | Median frame interval | Approx. median fps | 95th percentile interval | Canvas width at sample end |
|---|---:|---:|---:|---:|
| 1920×1080, sequential resize | 50.0 ms | 20 | 100 ms | 1920 |
| 1366×768 | 33.3 ms | 30 | 33.4 ms | 1366 |
| 2560×1440 | 83.3 ms | 12 | 83.4 ms | 2560 |
| 3440×1440 | 99.9 ms | 10 | 116.8 ms | 2580 |
| 1024×640 | 16.7 ms | 60 | 16.7 ms | 768 |
| 1920×1080, fresh load, moving | 16.7 ms | 60 | 33.4 ms | 960 |

These are requestAnimationFrame intervals, about 4.2 seconds per sample. The first five were consecutive resizes in Cathedral, starting sampling 0.9 seconds after each resize. They measure **transition behavior**, not five independent steady-state benchmarks. See size1920, size1366, size2560, size3440, size1024 and native. In three more fresh-load 1080p windows at 960×540, all medians were 16.7 ms and p95 was 33.4 ms. One interval reached 667 ms. I cannot attribute that outlier to the game. The moving window peaked at 83 ms. The median clears 45 in that fresh test, but the underlying scene is visibly soft and I have no whole-run median.

At the first observed ready flag, navigation time was 4.61 s and completed resource transfers totalled 3.90 MB excluding navigation and unfinished requests. The whole existing dist directory was 17.23 MB. The run clock had advanced past 0.1 s by 5.84 s from navigation. Good evidence for the 50 MB and 10 s limits locally. One later Linux proportional memory snapshot across this dedicated Chrome instance totalled about 923,000 KiB (0.95 GB), including the browser and GPU process. That is encouraging but cannot establish peak memory or account for every graphics allocation. The roughly 61–66 MB JS heap alone would be misleading.

## 4. Protect these choices

- The bell can flatten threats while opening the path. I saw 800 points for two statues in a single drop and later 1,600 for four. That is the game's best argument for stealing laws.
- Keep the pale collar, mask, red scarf and moth burst. In arc0–4 the body rises, dips and rises again under the tether. In arc5–6 it breaks into a moving swarm. This reads as a change of state even without sound.
- Preserve guard suspicion, investigation, last-known positions and commitment to a lunge (src/guard.js 318–351, 420–428). The moment a held law bursts to save you is more interesting than a standard health pickup.
- Keep the cold Cathedral, hot iron Fortress, eclipsed Abyss, reflected amber Tomb and red Giant. The Abyss silhouette is the strongest late establishing image. No evidence warrants replacing the materials or characters this week.
- Preserve the physical keepsakes, especially the move from hand to belt (src/victory.js 39–55). Extra dash, renewable protection, third jump and longer carry time are easy to understand. Keep the local best, relics, ghost route and score breakdown once the exploits and layout are fixed.

## 5. Findings, worst first

Small means roughly an hour or less, medium a few hours, large a day or more. Risk refers to the proposed fix. “Seen” includes browser inputs, with assisted cases marked. Estimates assume familiarity with this code.

### 1. The first escape instruction is physically premature

**Seen + code · High confidence · Small · Medium risk.** Cathedral, first → through → crash → try1. Take the chain, turn toward the diamond immediately, sprint, dash and slide. The game says to get under the gate, then tells you it is rising. It is still sitting on the floor. At the far side of this sprint a stone fist can already be tracking you. I could not tell if my slide timing, approach angle or reading of the bars was wrong.

src/main.js 319 changes the objective as soon as the chain goes. src/threats.js 108–112 and 119–122 announce movement, raise the alarm and post blockers at impact. src/rooms/cathedral.js 24, 149 and 155–159 wait until t > 3, then lift over 6.5 s. The special low clearance requires over 0.75 m, reached about **4.35 simulation seconds after theft**. A normal dash lasts 0.19 s (src/player.js 9). A fast approach is punished for following the instruction.

**Fix** — Start the lift on impact. Drive the prompt and collision from the same measured gap. Below 0.75 m show “Watch the fists” and a tightening chain. At clearance flash the bottom edge once and show “Slide now · C”. Tune the first legal slide to roughly 1.5–2 s after theft. Keep a later standing window and the dangerous blockers. Do not make the player guess a timer.

### 2. Black Hole works while the black hole itself is invisible

**Seen + code · High · Small · Low risk.** Cathedral, crate → fuseprompt → realhole. At spawn take Solidity from the tomb, turn right to the iron crate, take Gravity, press G. The timer runs and particles appear. The black sphere and orbiting discs never appear. This looks like a failed cast, particularly when the player starts sliding toward empty space.

The input-only cast returned 4.76 s remaining with the effect group hidden. In a separate assisted sample it was still hidden at 4.83, 4.19, 3.40 and 2.65 s, with nonzero pull early on. **src/powers.js 122 has the height clamp, visibility toggle, scale and counter initialization inside a trailing line comment.** Lines 23, 128 and 134 explain the hidden mesh, NaN tug timer and uninitialized swallow counter.

**Fix** — End the comment after “overhead”. Restore the five statements as executable lines outside the near-wall branch. Check a point in open air, against a wall, near a keeper and a second cast after expiry. Check the clamp against elevated rooms before shipping it. Reuse the existing art.

### 3. The easiest way to learn the wrong lesson is to follow the opening shot

**Seen + opinion · High on framing, medium on player choice · Medium · Low risk.** Start without moving the mouse (start, bell, law1). The room title says Sight. The goal says bell. The crosshair says Keeper’s tomb, Solidity. The marked action on that card is Possess. At the bell I earned another Possess card. I crossed into Fortress without pressing F or G on the successful delayed run. A player can reasonably conclude that the laws are keys and the real game is dash timing.

The game does require interacting with laws on the intended route. There is no evidence here for a complete lawless clear. The issue is the difference between **taking** and **choosing how to spend**. src/lawsystem.js 27–42 correctly selects the visible target. src/main.js 319–326 directs theft and traversal, 414–416 and 461 turn a held law into insurance, and 175 awards 500 per banked law. The first mobile guard is already there (src/world.js 160–161).

**Fix** — Open with the bell and its counterweight in the same composition. Pan gently toward it only until the first look input. Replace the room subtitle with “Steal the chain’s Solidity.” After impact, briefly outline the mobile keeper **only when possession is legal**. Offer “F · Wear the keeper” alongside the escape route. Give a small first-use style award once per run. Let skilled players keep the law. Avoid another compulsory tutorial gate.

**Power choices worth teaching.** Possess buys a body and a special move. Blackout clears guard attention but contact still matters. Upend has a wonderful specific use under the broken path (src/powers.js 34–56). With Sight, Solidity buys six seconds of Frozen time while Gravity sends a nine-second decoy. With Gravity, Solidity buys five seconds of crowd control and self-pull (src/mutations.js 3–10). These are different enough. The card “Black hole — open a black hole” wastes its one line. Use “Pulls keepers and you”, “Stops guards and hazards” and “Lures guards away”. Mark both consumed slots, since G takes the next different law in cyclic order (src/lawsystem.js 105–106, 164–172). I verified Possess and Black Hole directly. The other four assessments are from code.

### 4. The finish can hide both the grade and the replay button

**Seen in assisted finish + layout reproduction · High · Small · Low risk.** At 1024×640 finish with 14 breakdown rows (results, end). The title and total were visible. The rank and Play again were outside the picture. In the matching synthetic layout the button ran from y=649 to 689 and the rank started at y=−85. At 1366×768 the rank started at −30. The other three tested layouts fit (layout1024 through layout3440). More distinct style awards add more rows. The better the run, the more likely the ending crops.

src/main.js 172–182 expands style categories into a table. src/hud.js 94–98 puts everything in one centred block. src/style.css 114 and 152–161 give it no bounded scrolling region. **Fix** — Pin rank, total and replay in a viewport-bounded grid. Put the itemized rows alone in an independently scrollable middle section with min-height zero. Show the top three style awards first. Keep credits reachable and give Enter a replay path after a short input lockout.

### 5. V looks through the Fortress instead of guiding the next turn

**Seen + code · High · Medium · Medium risk.** Enter Fortress, hold V and move forward with no mouse input (fortRun, bend1, bend3, zig). A diamond 23–32 m away sits on a featureless stretch of iron. I got a “Nothing in reach” response at a wall. The alternating route is a good stealth layout. Its strongest aid is pointing across it. Mouse users can look around while moving. On a blocked touchpad, looking for the gap and watching the eye compete for the same fingers.

src/rooms/fortress.js 11–18 defines three alternating folds. src/main.js 320 and 349–352 pass the final door to both V and the diamond. src/camera.js 52–65 steers to that point. **Fix** — Use bendAt and each fold's free end to pick a waypoint about 1.5 m beyond the free edge, first right, then left, then right. Advance only after passing the corner, with a small buffer against flicker. Paint a short cool reflection on the floor at each opening. Keep the hot grates orange. Aim V at the actual door in the last bend. Show “V look · Enter steal · E swing” as soon as arrows are used, including on the ring marker.

### 6. Several messages claim the same instant and the same pixels

**Seen + code · High · Medium · Low risk.** Trigger detection with the two-line bell objective (assist, fort). The objective cuts through SPOTTED. Cast a first power (power1, realhole, hole3). A large explanation sits over the action, sometimes with a checkpoint toast across it. The first-use panel is scheduled for 4.2 s against a five-second Black Hole. In the assisted escape the old giant-hand tip was still visible well out among the rocks (flight06–10). That last transition was accelerated by teleport, so its natural frequency is unknown.

src/style.css 76, 86–88 and 169 position the elements independently. src/hud.js 130–133 and 147–149 clear old messages once, then mark each new tip seen immediately, even if the next call replaces it. src/main.js 453–459 can issue several in a frame. **Fix** — Put SPOTTED in the alarm area. During a cast show a compact name and cost beside the timer for 1.2 s. Move full descriptions to pause. Let immediate threats pre-empt teaching, mark tips delivered after two visible seconds, and clear room-specific tips at transitions. Keep the formal keepsake presentation because play actually stops for it.

### 7. The frame rate depends too much on how the window got there

**Measured + code · High on samples, medium on cause · Medium · Medium risk.** Compare size1920 with native using the procedure in section 3. The same viewport gave 20 and 60 median fps at different internal sizes. A 960×540 scene enlarged to 1080p explains much of the softness, especially thin chains, antennae and masonry behind crisp DOM text. Raising resolution unconditionally would hurt this machine.

src/main.js 46–50 estimates scale at startup. The resize handler at 114–123 reuses it. The controller at 124–149 can keep stale measurements and a 30-window hold. A single normal draw also includes post-processing (src/post.js 101–117). I did not isolate a GPU bottleneck to any specific pass. **Fix** — On a substantial viewport change re-estimate the initial pixel budget, reset the sample history and hold, then let adaptation resume. Keep the floor. Compare bloom on/off on this GPU before removing it. Do not trade away the candle glow on a hunch.

### 8. The score rewards repeating a failed room

**Seen + code · High · Small · Medium risk.** Ring the bell, score statue kills or close calls, die and repeat. Compare rush, r2, status and the HUD during retries. In a single fresh run Haul went from 1,130 to 7,580 while I was still in Cathedral with zero relics. That is enough raw style to exceed the A threshold before clearing room one. It is not a final rank prediction.

src/main.js 159–168 banks every style event immediately. Lines 219–230 restore threats and objects but leave style intact. Lines 172–191 subtract catches and alarms, not crush deaths. Individual repeatable kills can outweigh those deductions. **Fix** — Snapshot style totals and category counts on checkpoint activation and restore only those values on death or R. Preserve collected relics and elapsed time. Keep all awards on the successful attempt. Check the “Unseen room” award at 199 too, since moving back and forward can retrigger the condition.

### 9. The camera can leave a retry pointed into the architecture

**Seen + code · Medium · Small · Medium risk.** Swing then dash toward the side wall (arc4–8), or get crushed while looking steeply up at the gate (check, controls). On one repeat I was staring up at the stonework with the goal off the lower edge (bend, bend2). The scarf and dash are readable until the camera runs out of room. The hit ring and next landing then become hard to see. Headless mouse movement is a limitation here.

src/camera.js 90–107 shortens the arm and adds downward tilt in tight spaces. src/main.js 226 sets cam.fresh on respawn but retains yaw and pitch. **Fix** — Start with the deterministic case. Restore a saved safe facing and a modest downward pitch on death, clear residual arrow velocity and let fresh input cancel the reset. Leave free camera smoothing and dash speed alone. If the wall shot persists, fade the collar and scarf alongside the body at short range.

### 10. Two survival clocks are hidden, and the visible escape clock tells only half the story

**Code + assisted flight · High on rules, medium on effect · Small · Low risk.** Pull the Fortress door (push, siege0), retreat behind the previous bend, then return. I triggered the siege and saw it still active after retreat. The exact pause condition is from code. The six seconds advance only in bend 3 (src/threats.js 206–209, 227–230). Drain the Tomb and the jaws normally require ten seconds (325–326). The objective gives no remaining time. The same advice, “stay alive”, covers different rules. I did not clear either timer naturally.

During flight, stop moving after the first rocks. I lost with about 17 s left. A second scripted flight won with 12.9 s left using W, V and taps of Shift. The pursuing front is a real threat, but its gap is communicated mostly by shake, colour and sound (src/escape.js 110–127, 139–142). V can track the skiff. Shift now means **hold to accelerate**, while the dash pips remain visible (src/player.js 194, 213–214, 245–248 and src/main.js 344–349). The opening flight banner only teaches W and steering.

**Fix** — Amend the existing goal line to show “Stay near the door · 4 s” or “Return to the door”, and “Jaws opening · 6 s”. In flight replace the carried-law strip and dash pips with “Hold Shift to fly faster · Space up · C down” and a short closing-distance bar derived from frontZ minus player z. Distinguish “Overtaken” from “Out of time”. Keep the eclipse and the moving wall.

### 11. The audio has good ingredients, with two specific mix risks

**Files + code · Low confidence on audible impact · Small · Low risk.** Repeatedly break sight and re-enter pursuit. Then drop the bell onto multiple statues. src/audio.js 150–170 deliberately restarts the chase attack after idle, with a 5 ms gain time constant. The bell, shatter, rumble and style accents can coincide (src/threats.js 108–111). src/audio.js 78 clamps music ducking to 0.5, so the requested 0.3 slam and 0.4 bell settings both bottom out at about −6 dB. This does not prove audible clipping or masking.

Measured source loudness in integrated LUFS was title −17.4, sneak −16.4, clock −17.7, chase −14.5, escape −13.9 and win −16.1. Chase and clock peaked near −1 dBTP before the buses, room beds ranged from −18.2 to −16.1 LUFS. The master has compression (src/audio.js 39–46). The 42 and 56 s clock/chase loops share a seven-second phrase. The 30.72 s escape cut covers the 30 s countdown. Five distinct reverbs, a danger heartbeat, paired footstep timing and 109 indexed clips across 49 effect keys are substantial strengths. There are six walk, six run, five boot and three slam variants. A fixed bell signature makes sense. I cannot identify a missing audible cue from these files alone.

**Fix only if confirmed** — Silently capture a chase–calm–chase transition and a bell multi-kill, then audition later on headphones. If the bell is buried, delay the score accent by 150 ms and let its duck reach 0.4. If rapid alerts repeat the opening too obviously, keep the chase running silently through short breaks. Leave the score and the master gain alone until that comparison.

### Three smaller corrections worth knowing about

- **Code · High · Small · Low risk.** In Giant, take a fresh law after the Drowned lantern. Its 52 s lifetime displays as full for the first 26 s because src/keepsakes.js 10 doubles duration while src/hud.js 171–178 divides by the original 26. Store duration per card, double it alongside remaining time, and verify half a bar at 26 s. This is a misleading display, not a broken upgrade.
- **Code · High · Small · Low risk.** In Fortress, cast Frozen time after pulling the door. src/main.js 445–447 suspends the entire threat update, including siege and jaw progress. Spending two laws buys repositioning but cannot run out either timer. Preserve that rule and show “Opening paused” while frozen. Avoid promising six safe seconds of progress.
- **Opinion based on assisted play · Medium · Small · Low risk.** On entry to Abyss (abyssEnd) the persistent objective says to keep moving, while the temporary text offers the far more original underside route. src/main.js 321 drops that alternative. When holding Gravity near the lip, replace “Don’t stop” with “Step off, then F to run underneath”. The rescue in src/powers.js 48–53 already exists.

## 6. Root causes

1. **The instructions follow story events instead of usable opportunities.** “Chain stolen”, “gate moving” and “can slide” are three different moments. The Fortress door has a similar divide between starting the challenge and advancing it.
2. **The most reliable rewards favour keeping the interesting tools unused.** A passive escape and banked points are legible. The tactical value of a fusion is often revealed after spending it. The vault should present an attractive target for the power just stolen.
3. **Every system gets its own uninterrupted chance to talk.** Danger, goal, reward, controls, target and discovery make sense separately. Nobody decides which one loses the screen during a critical half second.
4. **Short, clean demonstrations miss state changes.** A second attempt, a tall scorecard, a resized window and a second power cast all need their own checks. These defects survive a screenshot of the title and a successful fast run.

### Two useful comparisons

- [Super Mario Odyssey — Nintendo's capture examples](https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/Super-Mario-Odyssey-1173332.html?c=purchase) give each captured body a job players can see, such as stacking Goombas to gain height or flying across a gap as a Bullet Bill. Borrow that pairing of body and obstacle. Put a possessable keeper on the safe side of the first danger lane and frame it when the chain breaks. Let the player see the shortcut before showing a description.
- [Ghost of Tsushima — PlayStation's Guiding Wind guide](https://www.playstation.com/en-us/editorial/ghost-of-tsushima-beginners-guide/) shows how players can request direction from movement in the world while retaining control of the camera. Borrow the on-demand cue. A short stream of existing moths around the next iron corner would explain the bend without requiring V to turn the player directly into a wall. Waypoints alone are the cheaper jam version.

## 7. Ten changes before submission

Work in this order. The estimates below cover a narrow implementation and its immediate check, with no new assets. Aim for roughly five hours each on 16 and 17 December. If time slips, stop at a tested change. Leave **18 December exclusively for bug fixes, speed checks and upload**.

| Order | Change | Budget | Proof it worked |
|---|---|---:|---|
| 1 · Dec 16 | Start the Cathedral lift on impact and bind the C prompt to real clearance. | 75 min | Record five immediate approaches and five delayed ones. Zero “Slide now” frames with a closed collider. Both approaches can succeed. |
| 2 · Dec 16 | Restore Black Hole initialization. | 25 min | Cast twice in one room. Visible centre, finite counters, wall-safe placement, pull and clean expiry both times. |
| 3 · Dec 16 | Reframe the bell, show one legal Possess opportunity and shorten the fusion verbs. | 90 min | Two fresh players can name the target and one reason to spend a law before Fortress without coaching. Keep an input-only no-spend route. |
| 4 · Dec 16 | Pin grade, total and replay around a scrolling breakdown. | 45 min | At each listed size show 8, 14 and 24 rows. Grade and replay stay fully visible. All rows and credits are reachable. |
| 5 · Dec 16 | Give alerts and discoveries separate space, suppress stale tips and expose keyboard equivalents. | 65 min | Repeat assist, hole3 and flight08 at 1024 and 1366 widths. No covered warning, cast target or Giant tip in flight. |
| 6 · Dec 17 | Point V and the diamond around the three iron corners. | 75 min | Complete right–left–right with no pointer movement while a key is held. Backstep at a corner without marker oscillation. |
| 7 · Dec 17 | Show door and jaw progress, pursuit distance and flight controls. | 70 min | Step out of the last bend and freeze time. Both pauses are explained. A stationary flight loses to a visibly closing pursuer. |
| 8 · Dec 17 | Restore checkpoint facing and clear camera drift on respawn. | 35 min | Die looking straight up, down and sideways in each room. First controllable frame shows a usable route and respects immediate look input. |
| 9 · Dec 17 | Roll style back to the checkpoint and prevent duplicate room awards. | 55 min | Three repeated bell deaths cannot beat one clean identical drop. Relics remain taken and time advances. |
| 10 · Dec 17 | Reset adaptive resolution decisions after large resizes. | 60 min | Compare fresh launches and resizes at all five sizes. Check the same route after 10 s settling and log median, p95, longest frame and internal size. |

**December 18 release check.** From a clean browser, record actual bytes and time to controllable movement. Run the full route at 1080p with no debug movement, record peak process and graphics memory through the escape and a restart, and require median ≥45 fps, <1.2 GB, <50 MB before first frame and <10 s to play. Repeat keyboard-only at 1024×640, then spot-check title, pursuit, reward and results at the other sizes. Verify the uploaded version in a fresh tab with time left to replace it. Deadline supplied is 18 December 11:59 pm Pacific, 19 December 07:59 in Accra.

## 8. Cut, keep, defer

**Cut now** the second explanation of the same action, stale room hints, and unusable ability indicators during flight. If the score table is tight, collapse minor style categories behind a details control. Keep the grade and replay.

**Leave alone** the logo, core movement constants, physics engine, statue animation, music library, room count, eclipse and keepsake ceremony (reward3). The hidden easing in src/layout.js 8–11 is useful. It cannot correct a misleading prompt. Resist a broad difficulty reduction based on this input method.

**After the jam** build one optional high-value route around each fusion, add a remappable explicit touchpad mode, and test a less intrusive short-range camera in every corner. Compare real players’ first theft, first voluntary spend, first fusion, deaths per room and escape retries before deciding which room deserves a rebuild. Save optional presentation work like a skiff departure shot until the score screen always fits.

## 9. If only three changes survive

1. **Make the first gate tell the truth.** It is the first test of player trust, and every later room depends on getting through it.
2. **Make Black Hole visible.** A few commented-out statements are hiding one of the best reasons to show this game to someone else.
3. **Stage the first theft and its first useful spend together.** Give the judge a clever use of stolen Solidity to remember before leaving Cathedral.
