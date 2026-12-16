import { bendAt, foldZ, CORNERS } from './rooms/fortress.js';
import { KEEPSAKES } from './keepsakes.js';
import { Victory } from './victory.js';
import { Intro } from './intro.js';
import { CATH, FORT, EDGES, PEN, ease } from './layout.js';
import * as THREE from 'three';
import { atmo, buildEnvironment, lawWave, updateAtmosphere } from './atmosphere.js';
import { Post } from './post.js';
import { bakeSky } from './sky.js';
import { ripple, bakeProbe, updateRipples } from './floor.js';
import { loadKit } from './kit.js';
import { Threats, lanterns } from './threats.js';
import { optimizeScene } from './weld.js';
import { LAW_HEX, LAW_NAMES } from './laws.js';
import './style.css';
import { Physics } from './physics.js';
import { loadCast } from './cast.js';
import { buildWorld } from './world.js';
import { Player } from './player.js';
import { ThirdPersonCamera } from './camera.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { LawSystem } from './lawsystem.js';
import { updateGuards, alarm } from './guard.js';
import { Fx } from './fx.js';
import { Trail } from './trail.js';
import { Moths } from './moths.js';
import { Sfx } from './audio.js';
import { Powers } from './powers.js';
import { Escape, ESCAPE_TIME } from './escape.js';
import { Guard } from './guard.js';
import { Nav } from './nav.js';
import { POWERS } from './mutations.js';

const t0 = performance.now();
const params = new URLSearchParams(location.search);
const useBloom = params.get('bloom') !== '0';
const adaptive = params.get('fixed') === null;

async function main() {
  const assets = Promise.all([Physics.create(), loadCast(), loadKit()]);

  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping; // post.js tone-maps
  const basePR = Math.min(window.devicePixelRatio || 1, 1.25); // hi-DPI laptops: cap internal res
  // built-in laptop graphics start near 1 megapixel and work up, instead of starting slow and working down
  const gpu = (() => { const gl = renderer.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; })();
  const weak = /intel|uhd|iris|mali|adreno|swiftshader|llvmpipe|vega [0-9]\b/i.test(gpu) && !/arc/i.test(gpu);
  const initialScale = () => adaptive && weak ? Math.min(1, Math.max(0.5, Math.round(Math.sqrt(1.0e6 / (innerWidth * innerHeight * basePR * basePR)) * 20) / 20)) : 1;
  let scale = initialScale();
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x07090d, 0.012);
  scene.environment = buildEnvironment(renderer);
  scene.environmentIntensity = 0.8;
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.07, 260);

  const [physics] = await assets; performance.mark('assets');
  const world = buildWorld(scene, physics, params.get('room') === 'test' ? 'test' : 'vault');
  const sunLight = world.sun, trail = new Trail(scene);
  const hud = new Hud();
  const input = new Input(renderer.domElement);
  const sfx = new Sfx();
  input.onLockChange = (l) => { if (l) sfx.init(); const begins = l && hud.menu === 'title'; if (begins) player.visual.rotation.x = 0; hud.setPaused(!l); if (begins && simTime === 0 && roomIdx <= 0) intro.begin(); };
  const pace = (v) => { cam.sens = 0.0022 * v; hud.pace = v; }; // how fast the mouse turns the view; kept for next time
  let saved = 1; try { saved = +localStorage.getItem('heist.mouse') || 1; } catch { /* private window */ }
  const tune = (v) => { hud.tune = v; sfx.loudness(v); }; try { tune(THREE.MathUtils.clamp(+(localStorage.getItem('heist.music') ?? 1), 0, 1.5)); } catch { tune(1); }
  hud.pauseEl.addEventListener('input', (e) => { if (e.target.id === 'hudMusic') { tune(+e.target.value); e.target.nextElementSibling.textContent = Math.round(hud.tune * 100) + '%'; try { localStorage.setItem('heist.music', hud.tune); } catch { /* private window */ } return; } if (e.target.id !== 'hudMouse') return; pace(+e.target.value); e.target.nextElementSibling.textContent = Math.round(hud.pace * 100) + '%'; try { localStorage.setItem('heist.mouse', hud.pace); } catch { /* private window */ } });
  input.canLock = () => hud.menu !== 'results';
  input.onLockError = () => hud.toast('Click again to capture the mouse', 2200);
  hud.pauseEl.addEventListener('mousedown', (e) => { if (e.target.closest('.sens, .guide')) return; sfx.init(); if (hud.menu !== 'results') input.lock(); });
  addEventListener('keydown', (e) => { sfx.init(); if (e.code === 'KeyM' && !e.repeat) hud.toast(sfx.toggleMute() ? 'Sound off' : 'Sound on', 900); });

  const player = new Player(physics, scene, world.spawn);
  player.setPhaseable(world.lawObjects);
  player.spawn = world.spawn.clone();
  player.ceilingY = world.ROOM.h; if (world.stages) player.tall = [EDGES[4], PEN.h];
  player.spawn.copy(world.spawn);
  const cam = new ThirdPersonCamera(camera, physics); pace(THREE.MathUtils.clamp(saved, 0.3, 3));
  // One opening composition. Look input owns the camera from the first frame.
  if (world.stages) { cam.yaw = 0.39; cam.pitch = -0.15; }
  else cam.yaw = 0;
  if (world.stages) { cam.openZ = EDGES[4] - 0.6; for (const h of world.stages[4].open) cam.open.add(h); physics.world.forEachCollider((c) => { const e = c.shape.halfExtents, t = c.translation(); if (e && e.x < 0.7 && e.y > 3 && e.z > 20 && Math.abs(t.x) > 11.9 && t.z < EDGES[3]) cam.open.add(c.handle); }); }
  const laws = new LawSystem(camera, world, player, hud);
  laws.sfx = sfx; laws.cam = cam;
  const fx = new Fx(scene); laws.fx = fx;
  const moths = new Moths(scene);
  player.gateClearance = world.stages?.[0].setClearance;
  player.hooks = (world.stages || []).flatMap((s) => s.hooks || []);
  player.setSwarm([...world.guards.map((g) => g.collider), ...(world.stages || []).flatMap((s) => [...(s.bars || []), ...(s.watchers || []).filter((w) => w.mesh).map((w) => w.mesh.userData.collider)])]);

  // --- drifting dust motes that follow the player (cheap atmosphere) ---
  const DUST = 260, dustPos = new Float32Array(DUST * 3), dustVel = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 30; dustPos[i * 3 + 1] = Math.random() * 9; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
    dustVel[i * 3] = (Math.random() - 0.5) * 0.15; dustVel[i * 3 + 1] = 0.03 + Math.random() * 0.1; dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dotC = document.createElement('canvas'); dotC.width = dotC.height = 32;
  { const g = dotC.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dotC), color: 0xb9c6d6, size: 0.055, transparent: true, opacity: 0.6, depthWrite: false, sizeAttenuation: true, blending: THREE.AdditiveBlending }));
  dust.frustumCulled = false;
  scene.add(dust);
  function updateDust(dt) {
    const p = dustGeo.attributes.position.array, c = player.pos;
    for (let i = 0; i < DUST; i++) {
      const k = i * 3;
      p[k] += dustVel[k] * dt; p[k + 1] += dustVel[k + 1] * dt; p[k + 2] += dustVel[k + 2] * dt;
      // wrap inside a 30 x 9 x 30 box centred on the player
      if (p[k] - c.x > 15) p[k] -= 30; else if (p[k] - c.x < -15) p[k] += 30;
      if (p[k + 2] - c.z > 15) p[k + 2] -= 30; else if (p[k + 2] - c.z < -15) p[k + 2] += 30;
      if (p[k + 1] > 9.5) p[k + 1] = 0.2;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  // --- post: bloom, edge AA, grade and tonemap in one short chain ---
  const post = new Post(renderer, scene, camera); post.bloom = useBloom; post.thrift = weak;
  function resize() {
    renderer.setPixelRatio(basePR * scale);
    renderer.setSize(innerWidth, innerHeight);
    post.setSize(renderer.domElement.width, renderer.domElement.height);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix(); hud?.fit();
  }
  resize();
  let budgetWidth = innerWidth, budgetHeight = innerHeight;
  addEventListener('resize', () => {
    if (Math.abs(innerWidth / budgetWidth - 1) < 0.1 && Math.abs(innerHeight / budgetHeight - 1) < 0.1) return resize();
    budgetWidth = innerWidth; budgetHeight = innerHeight;
    accum = frames = hold = 0; ceiling = 1; best = 1e9; before = null;
    setScale(initialScale());
  });

  // --- adaptive resolution: watch real frame times twice a second and go straight to a size that fits ---
  const FLOOR = 0.5;
  let loading = true;
  let accum = 0, frames = 0, fps = 60, good = 0, ceiling = 1, warm = 0, hold = 0, bad = 0, best = 0, before = null; // ceiling: never climb back to a size that proved too slow
  const setScale = (v) => { scale = THREE.MathUtils.clamp(Math.round(v * 20) / 20, FLOOR, 1); resize(); warm = 1; good = bad = 0; };
  function adapt(raw) {
    if (raw > 0.4) return; // a tab switch or a shader compile, not the GPU's speed
    accum += raw; frames++;
    if (accum < 0.5) return;
    const ms = (accum / frames) * 1000; fps = 1000 / ms; accum = 0; frames = 0;
    if (!adaptive || document.hidden || loading || ++warm < 3) return; // while the other rooms load, slow frames say nothing about the GPU
    if (before) { // did dropping help? if not, pixels weren't the problem: take the sharpness back and leave it a while
      best = Math.min(best, ms);
      if (++before.n < 4) return; // judged on the best of four windows, so a hiccup elsewhere on the machine can't fool it
      const b = before; before = null;
      if (best > b.ms * 0.93) { ceiling = b.scale; hold = 30; return setScale(b.scale); }
    }
    if (hold > 0) { hold--; return; }
    if (ms > 19.5) {
      good = 0; bad++; best = bad === 1 ? ms : Math.min(best, ms);
      if (bad < 2) return; // twice running, or it was just a blip
      if (scale > FLOOR + 0.001) { before = { ms: best, scale, n: 0 }; best = 1e9; ceiling = scale - 0.05; setScale(Math.max(scale * 0.75, Math.min(scale - 0.05, scale * Math.sqrt(16.5 / before.ms)))); }
      // Changing the shadow shader variant mid-run stalls the driver on integrated GPUs.
    } else if (ms < 17.6 && scale < Math.min(1, ceiling) - 0.001) { if (++good >= 6) setScale(Math.min(ceiling, scale + 0.05)); }
    else good = bad = 0;
  }

  // --- level state ---
  let stepN = 0;
  const feelFx = { stop: 0, slow: 0, slowMax: 1 };
  const hitStop = (s = 0.09) => { if (!window.__heist?.film) feelFx.stop = Math.max(feelFx.stop, s); };
  const slowMo = (s = 0.8) => { if (!window.__heist?.film) { feelFx.slow = s; feelFx.slowMax = s; } };
  let roomIdx = -1, won = false, simTime = 0, wasAlarm = false;
  const run = { time: 0, relics: 0, caught: 0, alarms: 0, falls: 0, style: {}, styleTotal: 0, roomAlarms: 0, roomCaught: 0 };
  /** style points: clever, stealthy or spectacular play */
  function style(label, pts) {
    const e = run.style[label] || (run.style[label] = { n: 0, pts: 0 });
    e.n++; e.pts += pts; run.styleTotal += pts;
    hud.popup(`${label}`, `+${pts}`); sfx.style?.();
  }
  const kept = []; let wardT = 0, far = 0; // keepsakes earned this run, when the iron heart's shelter ends, the furthest room reached
  const RELIC = 250, CORE = 2000, BANK = 500, PAR = 480;
  const fmt = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  const liveHaul = () => run.relics * RELIC + run.styleTotal;
  function finish() {
    won = true;
    const held = laws.held.length;
    const rows = [
      ['Law Core', CORE],
      [`Relics (${run.relics}/${world.relics.length})`, run.relics * RELIC],
      [`Laws banked (${held})`, held * BANK],
      ...Object.entries(run.style).map(([k, e]) => [`${k}${e.n > 1 ? ` ×${e.n}` : ''}`, e.pts]),
      ...(run.coreAt != null ? [[`Escape (${(ESCAPE_TIME - (run.time - run.coreAt)).toFixed(1)}s to spare)`, Math.round(Math.max(0, ESCAPE_TIME - (run.time - run.coreAt)) * 30)]] : []),
      ["Time bonus", Math.min(1500, Math.max(0, Math.round((PAR - run.time) * 4)))],
      [`Alarms raised (${run.alarms})`, -run.alarms * 100],
      [`Times caught (${run.caught})`, -run.caught * 300],
      ...(run.alarms === 0 && run.caught === 0 ? [['Ghost bonus (never seen)', 500]] : []),
    ];
    const total = Math.max(0, rows.reduce((a, r) => a + r[1], 0));
    let best = 'first clear';
    try {
      const bestKey = 'heist.best';
      const prev = JSON.parse(localStorage.getItem(bestKey) || 'null');
      if (!prev || total > prev.total) { localStorage.setItem(bestKey, JSON.stringify({ total, time: run.time })); best = prev ? 'new best!' : 'first clear'; }
      else best = `best ${prev.total}`;
    } catch { /* storage unavailable */ }
    const rank = total >= 9500 ? 'S' : total >= 7500 ? 'A' : total >= 5500 ? 'B' : total >= 4000 ? 'C' : 'D';
    sfx.win();
    hud.showResults({ title: 'Vault cleared', rank, rows, total, time: fmt(run.time), best });
    try { document.exitPointerLock?.(); } catch { /* ignore */ }
    return total;
  }
  let fortBend = 0, savedPose = null;
  function checkpoint(pos) {
    player.spawn.copy(pos);
    const room = roomOf(pos.z);
    fortBend = bendAt(pos.x, pos.z);
    const at = room === 0 ? world.stages?.[0].bell.position
      : room === 1 ? CORNERS[fortBend] ?? ways[1]
      : room === 4 ? world.core.pos : ways[room];
    savedPose = {
      yaw: at ? Math.atan2(pos.x - at.x, pos.z - at.z) : 0,
      pitch: room === 0 ? -0.22 : room === 4 ? -0.12 : 0.18,
      style: structuredClone(run.style), total: run.styleTotal,
    };
  }
  function enterRoom(i) {
    hud.clearMessages();
    // cleared the previous room without being seen: a ghost room
    if (i > far && roomIdx >= 0 && run.alarms === run.roomAlarms && run.caught === run.roomCaught) style('Unseen room', 250);
    run.roomAlarms = run.alarms; run.roomCaught = run.caught;
    const passed = i === roomIdx + 1; roomIdx = i;
    const r = world.rooms[i], k = KEEPSAKES[i - 1], title = () => hud.banner(`<small>Room ${i + 1} of 5 · Danger <b>${'◆'.repeat(i + 1)}</b>${'◇'.repeat(4 - i)}</small>${r.name}`, r.hint);
    hud.root.classList.toggle('cathedral', i === 0);
    checkpoint(r.spawn); const onward = i > far; far = Math.max(far, i);
    if (player.ward === false && onward) { player.ward = true; hud.keeps(kept, true); } // the iron heart mends
    if (k && passed && !kept.includes(k)) { // what you carried out of the last room
      kept.push(k); k.wear(player, laws); victory.add(i - 1, () => { hud.keeps(kept, player.ward); ctx.grace = Math.max(ctx.grace || 0, 2.5); wardT = Math.max(wardT, simTime + 1); title(); });
    } else title();
  }
  /** the iron heart takes the blow: true if it did */
  function ward(msg) {
    if (!player.ward || msg === 'FELL') return false;
    player.ward = false; wardT = simTime + 1.5; if (msg === 'CAUGHT') run.caught--; catchT = 0; ctx.grace = 2.5; hud.keeps(kept, false); hud.toast('Your iron heart broke instead of you', 2400); sfx.shatter(); fx.burst(player.pos, 1, 70); cam.shake = 1; hud.alert(false);
    if (threats) { threats.kill = null; threats.breath = 0; threats.burnt = 0; if (threats.awake > 0.8) threats.awake = 0.8; }
    if (msg === 'SWALLOWED') { player.vel.z = 12; player.vy = 6; player.grounded = false; }
    for (const g of world.guards) if (g.mobile && g.ko <= 0 && g.group.position.distanceTo(player.pos) < 4) g.knockDown(5, ctx, 'Iron heart');
    return true;
  }
  const lost = [0, 0, 0, 0, 0];
  function respawn(msg, counted = false) {
    catchT = 0; falling = false; if (msg !== 'RESET') { const r = Math.max(0, roomIdx); lost[r]++; ease(r, lost[r]); }
    if (/CRUSHED|BURNED|DROWNED|SWALLOWED/.test(msg)) { run.falls++; sfx.caught(); }
    if (msg === 'CAUGHT') { if (!counted) { run.caught++; sfx.caught(); } } else if (msg === 'FELL') { run.falls++; sfx.fall(); }
    escape.reset(); if (world.core) { world.core.group.position.copy(world.core.pos); world.core.group.scale.setScalar(1); }
    laws.returnAll(); laws.restoreSpent(); player.power.fill(0); player.resetPowers(); powers.reset(); world.resetDynamic();
    trail.clear(); alarm.t = 0;
    player.teleport(player.spawn);
    hud.clearMessages(); offerUntil = 0;
    if (savedPose) {
      run.style = structuredClone(savedPose.style); run.styleTotal = savedPose.total;
      cam.yaw = savedPose.yaw; cam.pitch = savedPose.pitch;
      fortBend = bendAt(player.spawn.x, player.spawn.z);
    }
    input.dx = input.dy = input.wheel = 0;
    cam.kx = cam.ky = cam.idle = cam.spin = cam.dip = cam.shake = cam.roll = cam.hold = 0;
    cam.fresh = true; cam.goalAt = null; cam.free = false;
    for (const g of world.guards) g.reset();
    threats?.reset();
    ctx.grace = 3; // a moment to get your bearings: no one spots you right after a respawn
    hud.caughtFlash(msg === 'RESET' ? 'CHECKPOINT' : msg);
  }
  const roomOf = (z) => { const i = world.rooms.findIndex((r) => z <= r.z0 && z > r.z1); return i < 0 ? 0 : i; };
  const head = (g) => new THREE.Vector3(g.group.position.x, g.offset + 1.2, g.group.position.z);
  /** how loud something at this keeper is, and on which side */
  const ear = (g) => { const x = g.group.position.x - player.pos.x, z = g.group.position.z - player.pos.z, d = Math.hypot(x, z), r = cam.right(_tmpV); return [Math.max(0, 1 - d / 24) ** 1.2, (x * r.x + z * r.z) / Math.max(1, d)]; };
  // flames a lamplighter can step through, room by room
  const LIGHTS = [[[-2.3, 5.5], [2.3, 5.5], [0, 1.6], [-8, 9], [8, 9], [8, -2]].map(([x, z]) => [x, z + CATH]), [[10.4, -3], [9.6, -13], [-9, -13], [-9, -17], [8, -19], [3.6, -20]].map(([x, z]) => [x, z + FORT]), [[-4.5, -6.5], [8, -18.6], [-8.4, -28], [-5, -37], [4.5, -37]], [[-5, -58.5], [3, -58], [-5, -65], [5.4, -65], [-5.4, -71.5], [5.4, -71.5]], [[-8, -83], [8, -81], [-8.4, -91], [8.4, -90]]];
  let nearT = -9;
  const ctx = { checkpoint, player, trail, lawObjects: world.lawObjects, time: 0, roomOf, rooms: world.rooms, onDrop: (g) => { hud.toast(`${g.name} dropped through the floor`); sfx.thud(); style('Trapdoor', 300); },
    onKnock: (g, why) => { hitStop(0.11); sfx.thud(); cam.shake = Math.max(cam.shake, 0.35); style(why, 300); fx.burst(g.group.position.clone().setY(g.group.position.y + 0.4), 1, 24); },
    onBell: (at) => { hitStop(0.16); slowMo(0.55); cam.jolt(1.2); cam.fovKick = 8; lawWave(_tmpV.set(at.x, 1, at.z), LAW_HEX[1], 1.8); post.ripple(_tmpV, 0.08); fx.dust(_tmpV.setY(0.15), 84, 11, 1.6); fx.dust(_tmpV.setY(9), 26, 0, 5); for (const g of world.guards) { const dx = g.group.position.x - at.x, dz = g.group.position.z - at.z, d = Math.hypot(dx, dz); if (d < 2.4) g.strike(dx / d, dz / d, -1, ctx, 'Bell toll'); } },
    onCrush: (n) => style(n > 1 ? `${n} statues under the bell` : 'Statue under the bell', 400 * n),
    spent: laws.spent, held: laws.held, onScorch: () => { hitStop(0.1); slowMo(0.4); hud.flashCatch?.(); },
    onFace: () => { slowMo(0.7); hitStop(0.1); cam.jolt(1); cam.fovKick = 8; _tmpV.copy(player.pos); post.ripple(_tmpV.setZ(_tmpV.z - 4), 0.07); }, onHand: (at, k) => { if (k > 0.45) hitStop(0.05 + 0.05 * k); cam.jolt(k); cam.fovKick = (cam.fovKick || 0) + 5 * k; post.ripple(at, 0.05 * k); },
    onMelt: (at, door) => { hitStop(door ? 0.16 : 0.12); slowMo(door ? 0.8 : 0.6); cam.jolt(door ? 1.2 : 0.6); if (door) { cam.fovKick = 8; fx.dust(_mp.copy(at).setY(0.2), 70, 10, 2); } lawWave(at, LAW_HEX[1], 1.6); post.ripple(at, 0.05); style(door ? 'It burned its own door' : 'Burned through', door ? 600 : 200); if (door) hud.toast('The door is gone. Go!', 2600); },
    onCage: (at) => { hitStop(0.14); slowMo(0.7); lawWave(at, LAW_HEX[1], 1.8); post.ripple(at, 0.06); style('It broke its own cage', 600); hud.toast('The bars are gone. Take the Core!', 2600); },
    onRide: () => { style('Carried by the giant', 250); sfx.flow(4); },
    onEscape: (why) => { slowMo(0.45); style(why, 150); sfx.fling(); },
    nav: new Nav(physics), lights: LIGHTS, restore: (o, l) => laws.restore(o, l), flip: 0, dark: 0, powerRoom: -1,
    onShatter: (g) => { const p = head(g); hitStop(0.12); slowMo(0.5); sfx.shatter(); sfx.hit(); fx.burst(p, 1, 70); fx.dust(p, 14, 3, 0.7); cam.shake = Math.max(cam.shake, 0.6); post.ripple(p, 0.04); style('Shattered', 400); },
    onCrash: (g) => { const [v, pan] = ear(g); sfx.slam(v, pan); fx.dust(head(g).setY(0.2), 22, 4, 0.8); cam.shake = Math.max(cam.shake, 0.5 * v); },
    onSwing: (g) => { const [v, pan] = ear(g); sfx.play('dash', { v, pan, rate: 0.8 }); },
    onWind: (g) => { const [v, pan] = ear(g); sfx.windup(v * 0.7, pan); },
    onLunge: (g) => { const [v, pan] = ear(g); sfx.play('slide', { v, pan, rate: 0.9 }); },
    onChargeWind: (g) => { const [v, pan] = ear(g); sfx.windup(v, pan); sfx.scrape(v, pan); fx.dust(head(g).setY(0.1), 10, 2, 0.5); },
    onCharge: (g) => { const [v, pan] = ear(g); sfx.roar(0.6 * v); sfx.play('dash', { v, pan, rate: 0.6 }); cam.shake = Math.max(cam.shake, 0.3 * v); },
    onSmash: (o) => { const c = o.body.translation(); if (simTime - (o.smashT ?? -9) < 0.5) return; o.smashT = simTime; sfx.thud(); sfx.crack(); fx.dust(_tmpV.set(c.x, c.y, c.z), 24, 5, 0.8); cam.shake = Math.max(cam.shake, 0.45); },
    onSlamWall: (g) => { const [v, pan] = ear(g); sfx.slam(v, pan); cam.shake = Math.max(cam.shake, 0.7 * v); const p = head(g); fx.dust(p, 30, 5, 0.9); if (g.puppet) return; style('Ran into a wall', 200); },
    onNearMiss: (g, why) => { if (simTime - nearT < 1.5) return; nearT = simTime; slowMo(0.45); style(why, 150); sfx.fling(); cam.fovKick = (cam.fovKick || 0) + 6; player.link?.('miss'); player.dashes = player.maxDash; },
    onBlinkOut: (g, to) => { const [v, pan] = ear(g); sfx.play('snap', { v, pan }); fx.burst(head(g), 1, 30); fx.ribbon(head(g), new THREE.Vector3(to.x, 1.4, to.z), 1, 40); },
    onBlink: (g, from) => { const [v, pan] = ear(g); sfx.play('wings', { v, pan, rate: 0.7 }); fx.burst(head(g), 1, 50); lawWave(head(g), 0xffa030, 0.4); },
    onRevive: (g) => { const [v, pan] = ear(g); sfx.play('give', { v, pan }); fx.burst(head(g), 1, 14); },
    onBeamCharge: (g) => { const [v, pan] = ear(g); sfx.windup(Math.max(0.4, v), pan); sfx.lens(); },
    onBeam: (g, dir, dodged) => {
      const eye = new THREE.Vector3(g.group.position.x, g.offset + 1.72 + g.eyeLocal, g.group.position.z), at = dodged ? eye.clone().addScaledVector(dir, 12) : player.pos.clone(); fx.ribbon(eye, at, 1, 90); fx.burst(at, 1, 30); sfx.lens(); sfx.crack();
      if (dodged) return ctx.onNearMiss(g, 'Dodged the beam');
      player.resetMoves(); player.vel.set(dir.x * 13, 0, dir.z * 13); player.vy = 5; player.grounded = false; player.flow = 0; cam.shake = 1; hitStop(0.1); sfx.hit(); const l = laws.lose(); hud.toast(l < 0 ? 'The beam caught you' : `The beam burned the ${LAW_NAMES[l]} out of your hands`);
    },
    onFooled: () => { powers.vanish(); style('Fooled them', 250); },
    onSpot: () => { sfx.stinger(); cam.shake = Math.max(cam.shake, 0.55); },
    onSuspect: () => sfx.suspect(),
    onGuardStep: (g, v) => {
      const dx = g.group.position.x - player.pos.x, dz = g.group.position.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d > 16) return;
      const r = cam.right(_tmpV), f = Math.max(0, 1 - d / 16);
      sfx.guardStep(0.13 * f * f * (v > 4 ? 1.4 : 1), (dx * r.x + dz * r.z) / Math.max(1, d), v > 4);
    } };
  let alarmOn = false, catchT = 0, danger = 0, noiseT = 0, falling = false, stoodIn = 0;
  laws.onStyle = (label, pts) => style(label, pts);
  const powers = new Powers({ player, cam, camera, physics, world, scene, fx, sfx, hud, ctx, laws, moths, post, noise: (p, r) => noise(p, r), style: (l, p) => style(l, p) });
  const GROWL = { lamplighter: 1.15, warden: 0.85, lens: 1.4 };
  Guard.onBark = (g) => { const [v, pan] = ear(g); if (v > 0.05) sfx.growl((GROWL[g.model?.kind] || 1) * (g.pitchMul ??= 0.94 + Math.random() * 0.12), pan, v); };
  const escape = new Escape({ scene, physics, world, player, hud, sfx, cam }); const _coreHold = new THREE.Vector3();
  escape.onHit = (p) => fx.burst(p, 1, 16);
  escape.onRelic = (p) => { sfx.relic(); fx.burst(p, 2, 26); style('Void relic', 150); };
  // every stolen or spent law sends a wall of its light through the room
  const shock = (at, law, k = 1) => { lawWave(at, LAW_HEX[law], k); post.ripple(at, 0.028 * k); };
  laws.onUse = (id) => {
    const why = powers.fire(id);
    if (why) return why;
    if (!run.style['First power']) style('First power', 250);
    for (const l of POWERS[id].laws) shock(player.pos, l, 0.85);
    return '';
  };
  laws.onDiscover = (m) => { slowMo(m.laws.length > 1 ? 1 : 0.8); cam.fovKick = (cam.fovKick || 0) + 4; cam.shake = Math.max(cam.shake, 0.3); };
  laws.locked = () => { const l = escape.active || !!powers.host || powers.let; powers.let = false; return l; }; // the hands are somebody else's
  let offerUntil = 0;
  laws.onSteal = (t, law) => {
    if (roomIdx === 0 && law === 1) {
      offerUntil = simTime + 6;
      hud.tip('possess', 'Aim at a walking keeper and press <b>F</b> to possess it, or keep the law.', 4, true, () => laws.held[laws.selected]?.law === 1 && !powers.host);
    }
    shock(laws.hitPoint, law); hitStop(0.06); cam.fovKick = (cam.fovKick || 0) - 4; };
  // noise: footsteps and landings make sound guards can hear; shown as a ring on the floor
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false; m.renderOrder = 2; scene.add(m); rings.push({ m, t: 1, r: 1 });
  }
  function noise(pos, radius) {
    threats?.noise(pos, radius);
    const ring = rings.reduce((a, b) => (b.t > a.t ? b : a));
    ring.t = 0; ring.r = radius; ring.m.position.set(pos.x, pos.y - 0.78, pos.z); ring.m.visible = true;
    for (const g of world.guards) {
      const d = Math.hypot(g.group.position.x - pos.x, g.group.position.z - pos.z);
      if (d < radius && Math.abs(g.offset - (pos.y - 0.8)) < 3) g.hear(pos, ctx);
    }
  }
  function updateRings(dt) {
    for (const r of rings) {
      if (r.t >= 1) { r.m.visible = false; continue; }
      r.t = Math.min(1, r.t + dt * 1.6);
      const k = 0.25 + r.t * 0.75; r.m.scale.setScalar(r.r * k);
      r.m.material.opacity = (1 - r.t) * 0.35;
    }
  }
  const threats = world.stages ? new Threats({ player, world, ctx, sfx, hud, cam, camera, fx, scene, physics, makeNoise: noise }) : null; if (threats) { ctx.threats = threats; threats.escape = escape; escape.stage = world.stages[4]; }
  const ways = [0, 1, 2, 3].map((i) => new THREE.Vector3(0, i === 3 ? 3 : 1.6, EDGES[i + 1]));
  /** the next thing to do in this room, and the spot it happens at */
  function goal() {
    if (!world.stages || won || roomIdx < 0) return null;
    if (escape.active) return ['Reach the boat · <b>W</b> + <b>Shift</b> fly', escape.skiff.position, 'Boat '];
    const p = player.pos;
    if (roomIdx === 0) {
      const c = world.stages[0], f = c.fall;
      if (f.t < 0) return ['Approach the bell · <b>Click / Enter</b> to steal', c.bell.position];
      if (!f.landed) return [powers.frozen ? 'Bell paused · Time is frozen' : 'Watch the bell', c.bell.position];
      if (f.canStand) return ['Run through the gate', ways[0]];
      if (f.canSlide) return [(powers.frozen ? 'Gate paused · ' : '') + '<b>C</b> · Slide under the gate', ways[0]];
      return [powers.frozen ? 'Gate paused · Time is frozen' : 'Dodge the fists', ways[0]];
    }
    if (roomIdx === 1) {
      const bend = bendAt(p.x, p.z);
      if (bend !== fortBend && Math.abs(p.z - foldZ(Math.min(bend, fortBend), p.x)) > 0.4) fortBend = bend;
      const next = CORNERS[fortBend] ?? ways[1];
      if (threats.siege > 0) {
        const action = bend !== 3 ? 'Paused · Return to the door' : powers.frozen ? 'Opening paused · Time is frozen' : 'Stay near the door';
        return [action + ' · ' + Math.ceil(threats.siege) + ' s', next];
      }
      if (fortBend < 3) return ['Keep behind iron · Go <b>' + (fortBend === 1 ? 'left' : 'right') + '</b>', next];
      return [threats.vdoor?.has[1] ? '<b>Click / Enter</b> · Tear open the door' : 'Door open · Go through', ways[1]];
    }
    if (roomIdx === 2) {
      const slot = laws.held.findIndex(h => h.law === 0);
      if (slot >= 0 && p.z > -28.4 && p.z < -5 && Math.abs(p.x) < 5 && p.y > -4)
        return ['Step off · ' + (slot === laws.selected ? '' : (slot + 1) + ' then ') + '<b>F</b> to run underneath', ways[2]];
      return ['Cross the falling path, then climb to the <b>far gate</b>', ways[2]];
    }
    if (roomIdx === 3) {
      if (threats.mouth && !threats.mouth.has[1]) return ['Go through the mouth', ways[3]];
      if (world.sluice.has[1]) return ['Swing <b>RMB / E</b> · Steal Solidity from the sluice under the lit wheel', world.sluice.worldCenter(_sl)];
      if (threats.loose <= 10) return [(powers.frozen ? 'Jaws paused · Time is frozen' : 'Jaws opening · Stay alive') + ' · ' + Math.ceil(10 - threats.loose) + ' s', ways[3]];
      return ['<b>Click / Enter</b> · Open the door in the mouth', ways[3]];
    }
    const hand = world.stages[4].hands.find(h => h.mode !== 'rest');
    if (hand?.mode === 'aim' || hand?.mode === 'drop') return [powers.frozen ? 'Hand frozen · Leave the ring' : '<b>Dodge</b> · Leave the red ring', world.core.pos];
    if (hand?.mode === 'down' && hand.col.isEnabled()) return [player.onHand === hand.body ? 'Ride the hand up' : '<b>Jump onto the hand</b> to ride up', hand.pos];
    if (threats.gate?.has[1] && player.pos.y > world.core.pos.y - 2) return ['<b>Click the bars</b> to steal their solidity, then take the Core', world.core.pos];
    return ['Climb to the <b>Law Core</b> in its chest', world.core.pos];
  }
  const _sl = new THREE.Vector3();
  const _tmpV = new THREE.Vector3(), _mp = new THREE.Vector3();
  /** per-frame "feel": danger level, red grade, heartbeat, guard markers, FOV */
  function feel(dt) {
    let d = 0;
    for (const g of world.guards) { if (g.ko > 0 || g.obj.blind) continue; d = Math.max(d, g.mark === 2 ? 1 : g.seen * 0.9); }
    if (alarm.t > 0) d = Math.max(d, 0.7);
    if (threats) d = Math.max(d, threats.level);
    if (catchT > 0) d = 1; if (victory.on || intro.on) d = 0;
    danger += (d - danger) * Math.min(1, dt * (d > danger ? 8 : 2));
    hud.danger(Math.min(1, danger * 1.1));
    sfx.heartbeat(dt, hud.isPaused ? 0 : danger);
    post.final.uniforms.uAb.value = 0.0012 + danger * 0.006; post.final.uniforms.uDanger.value = danger;
    const quick = THREE.MathUtils.clamp((Math.hypot(player.vel.x, player.vy * 0.5, player.vel.z) - 5) / 9, 0, 1), rt = cam.right(_tmpV);
    cam.fovTarget = cam.baseFov + quick * 8 - (player.sneaking ? 3 : 0); cam.pullTarget = quick * 0.5 + (player.swing ? 1.4 : 0); cam.vel = player.vel; cam.free = escape.active; player.fade(cam.near);
    cam.rollTarget = player.wall && !player.wall.up ? Math.sign(player.wall.n.x * rt.x + player.wall.n.z * rt.z) * -0.07 : player.swing ? THREE.MathUtils.clamp((player.vel.x * rt.x + player.vel.z * rt.z) * -0.006, -0.07, 0.07) : player.lean * -0.035;
    { // the mark on whatever the scarf would catch
      const h = player.hookAim; let mk = null; if (h) { _mp.copy(h.pos).project(camera); if (_mp.z < 1) mk = { x: (_mp.x * 0.5 + 0.5) * innerWidth, y: (-_mp.y * 0.5 + 0.5) * innerHeight, s: THREE.MathUtils.clamp(11 / h.pos.distanceTo(camera.position), 0.7, 1.4) }; }
      hud.moves(player.dashes, player.flow, mk, player.maxDash);
    }
    { // what to do next, and where
      const g = goal(); let at = null; cam.goalAt = escape.active ? escape.skiff.position : g?.[1] ?? null;
      if (!cam.told && !escape.active && (cam.pad || cam.kx || cam.ky)) {
        cam.told = true; hud.keyboard();
      }
      if (g?.[1]) { _tmpV.copy(g[1]); const d = _tmpV.distanceTo(player.pos); _mp.copy(_tmpV).applyMatrix4(camera.matrixWorldInverse); const behind = _mp.z > 0; _mp.copy(_tmpV).project(camera); let x = _mp.x, y = _mp.y; if (behind) { x = -x; y = -0.4; const k = 1 / Math.max(0.01, Math.abs(x)); x *= k; } x = THREE.MathUtils.clamp(x, -0.93, 0.93); y = THREE.MathUtils.clamp(y, -0.7, 0.8); if (d > 2.5) at = { x: (x * 0.5 + 0.5) * innerWidth, y: (0.5 - y * 0.5) * innerHeight, d, name: g[2] }; }
      hud.goal(g ? g[0] : '', at);
    }
    // Use the actual possession targeting rules, including occlusion.
    const card = laws.held[laws.selected];
    const keeper = roomIdx === 0 && simTime < offerUntil && !powers.host && card?.law === 1 &&
      !player.inside(card.src.collider) && powers.aimed();
    let offer = null;
    if (keeper?.mobile) {
      _mp.copy(keeper.group.position).setY(keeper.offset + 3.3).project(camera);
      if (_mp.z < 1 && Math.abs(_mp.x) < 0.8 && Math.abs(_mp.y) < 0.52)
        offer = { x: (_mp.x + 1) * innerWidth / 2, y: (1 - _mp.y) * innerHeight / 2 };
    }
    hud.possession(offer);
    // markers above guards (or arrows on the screen edge when they're off-screen)
    const W = innerWidth, H = innerHeight, list = [];
    for (const g of world.guards) {
      if ((!g.mark && !(g.barkT > 0)) || g.ko > 0 || (g.room !== roomIdx && !g.seeing)) continue; // only this room's watchers (or whoever can see you)
      _mp.set(g.group.position.x, g.offset + (g.mobile ? 2.3 : 2.85), g.group.position.z);
      const dist = _mp.distanceTo(camera.position);
      _mp.applyMatrix4(camera.matrixWorldInverse);
      const behind = _mp.z > -0.1;
      _mp.applyMatrix4(camera.projectionMatrix);
      let x = _mp.x, y = _mp.y;
      if (behind) { x = -x; y = -y; }
      const on = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.86;
      let ang = 0, s = THREE.MathUtils.clamp(9 / dist, 0.75, 1.3);
      if (!on) {
        ang = Math.atan2(-y * H, x * W); const k = 1 / Math.max(Math.abs(Math.cos(ang)) / 0.44, Math.abs(Math.sin(ang)) / 0.4);
        x = Math.cos(ang) * k * 2; y = -Math.sin(ang) * k * 2; s = 0.9;
      }
      list.push({ x: (x * 0.5 + 0.5) * W, y: (-y * 0.5 + 0.5) * H, on, ang, s, mark: g.mark, fill: g.mark === 2 ? 1 : g.seen, bark: g.barkT > 0 && on ? g.barkText : '', barkA: Math.min(1, g.barkT * 2) });
    }
    hud.marks(list);
  }
  /** every move says something: a sound, a burst of wings, a kick of the camera */
  function moved(e) {
    const p = player.pos, v = player.vel;
    switch (e) {
      case 'flow': sfx.flow(Math.round(player.flow)); if (player.flow >= 5) { style('Full flow', 30); cam.fovKick = (cam.fovKick || 0) + 5; } break;
      case 'mantle': sfx.mantle(); break;
      case 'slide': case 'roll': sfx.slide(); moths.burst(p, 8, { vx: v.x * 0.3, vz: v.z * 0.3, spread: 2, life: 0.5 }); break;
      case 'dash': sfx.dash(); moths.burst(p, 80, { vx: player.dashDir.x * 21, vz: player.dashDir.z * 21, vy: 0.5, spread: 5, life: 0.5, home: 0.55, size: 0.13 }); moths.burst(p, 24, { spread: 2.4, life: 1.1, size: 0.1 }); cam.fovKick = (cam.fovKick || 0) + 7; post.ripple(p, 0.014); break;
      case 'form': sfx.form(); moths.burst(p, 18, { vx: v.x * 0.6, vz: v.z * 0.6, spread: 3.5, life: 0.6 }); break;
      case 'wings': sfx.wings(); moths.burst(p, 34, { vx: v.x * 0.4, vy: -3.5, vz: v.z * 0.4, spread: 3.4, life: 0.75 }); break;
      case 'hook': sfx.hook(); cam.fovKick = (cam.fovKick || 0) + 5; break;
      case 'fling': sfx.fling(); moths.burst(p, 26, { vx: v.x * 0.5, vy: 1, vz: v.z * 0.5, spread: 3, life: 0.8 }); cam.fovKick = (cam.fovKick || 0) + 8; break;
      case 'kick': sfx.kick(); moths.burst(p, 14, { vx: -v.x * 0.2, vz: -v.z * 0.2, spread: 3, life: 0.5 }); cam.fovKick = (cam.fovKick || 0) + 5; break;
      case 'dive': sfx.fling(); cam.fovKick = (cam.fovKick || 0) + 7; break;
      case 'wall': case 'climb': sfx.step(true); break;
      case 'plunge': sfx.splash(1.2); ripple(p.x, p.z, 1.4); threats?.splash(0.082); cam.shake = Math.max(cam.shake, 0.2); break;
    }
  }
  /** what the thief runs into at speed goes flying, and loses a law */
  function strikes(dt, from) {
    const how = player.dashT > 0 ? 'dash' : player.slideT > 0 ? 'slide' : player.dive ? 'dive' : player.swing && Math.hypot(player.vel.x, player.vel.z) > 5 ? 'swing' : null; if (!how || player.zeroG || player.host) return;
    const p = player.pos, mx = p.x - from.x, mz = p.z - from.z, ml = mx * mx + mz * mz || 1e-6;
    for (const g of world.guards) {
      if (g.ko > 0 || g.down > 0 || (how === 'dash' ? player.dashHits.has(g) : simTime - (g.hitT ?? -9) < 1.2)) continue;
      const q = g.group.position, u = THREE.MathUtils.clamp(((q.x - from.x) * mx + (q.z - from.z) * mz) / ml, 0, 1), dx = q.x - (from.x + mx * u), dz = q.z - (from.z + mz * u), d = Math.hypot(dx, dz);
      if (d > 1.25 || Math.abs(p.y - 0.8 - g.offset) > 1.9) continue;
      const l = Math.hypot(player.vel.x, player.vel.z) || 1, vx = player.vel.x / l, vz = player.vel.z / l;
      if (how === 'dash') { // straight through: a lungful of moths, and its lantern gutters
        player.dashHits.add(g); if (g.glass) { g.shatter(ctx); continue; } g.dazzle = Math.max(g.dazzle, 3); g.seen = 0; if (g.mode === 'chase') { g.setInvestigate(q, false); ctx.onEscape(`Through the ${g.model.kind || 'keeper'}`); } moths.burst(q.clone().setY(g.offset + 1.2), 26, { spread: 3, life: 0.9 }); sfx.hit(); continue;
      }
      if (!g.mobile && how !== 'dive' && how !== 'swing') continue; // a sentinel is bolted down: only weight shifts it
      let law = -1; if (g.glass) g.shatter(ctx); else { law = laws.rip(g, how === 'slide' ? 0 : how === 'dive' ? 1 : 2); g.strike(vx, vz, law, ctx, law === 1 ? 'Turned to glass' : law === 2 ? 'Struck blind' : how === 'slide' ? 'Swept off its feet' : how === 'dive' ? 'Dive bomb' : 'Wrecking ball'); }
      sfx.hit(); slowMo(0.5); moths.burst(q.clone().setY(g.offset + 1.1), 34, { vx: vx * 5, vz: vz * 5, vy: 2, spread: 4, life: 0.8, red: law < 0 }); cam.fovKick = (cam.fovKick || 0) - 6;
      player.dashes = player.maxDash; player.airJumps = player.maxAir; player.link('strike'); if (how === 'dive') { player.dive = false; player.vy = 7.5; player.flipT = 0.5; } // bounce off and carry on
    }
  }
  /** grabbed, but with a law in hand: it goes off in the keeper's face and flies home, and you are loose */
  function breakFree(g) {
    const l = laws.lose(), q = g.group.position, dx = q.x - player.pos.x, dz = q.z - player.pos.z, d = Math.hypot(dx, dz) || 1;
    g.act = null; g.model.root.scale.setScalar(1); g.push.set(dx / d * 10, 0, dz / d * 10); g.commit('stun'); g.actT = 0.9; g.lungeCool = 1.2; g.bark(['Argh!', 'It BIT me!', 'Come back here!']);
    ctx.grace = 1.1; player.vel.set(-dx / d * 9, 0, -dz / d * 9); player.vy = Math.max(player.vy, 5); player.dashes = player.maxDash; player.airJumps = player.maxAir; hitStop(0.1); slowMo(0.8); cam.shake = Math.max(cam.shake, 0.8); cam.fovKick = (cam.fovKick || 0) + 8;
    sfx.snap(); sfx.dash(); shock(player.pos, l, 1); fx.burst(head(g), l, 60); moths.burst(player.pos, 60, { spread: 6, life: 0.9, vy: 2 }); hud.toast(`Tore loose! It cost you the ${LAW_NAMES[l]}`, 2200); hud.tip('loose', 'Grabbed with a law in your hands? It bursts, and you break free. With nothing to lose, you are caught.', 8);
  }
  const wasAt = new THREE.Vector3(), victory = new Victory({ scene, player, cam, sfx, fx, moths, hud, shock });
  const intro = new Intro({ player, cam, sfx, fx, moths, hud, stage: world.stages?.[0] }), NO_HANDS = { dx: 0, dy: 0, wheel: 0, down: () => false, hit: () => false };
  function simulate(dt) {
    if (intro.on) { // the clock has not started, and nothing can hurt you
      intro.update(dt, input.hit('Space') || input.hit('Mouse0') || input.hit('Enter')); player.update(dt, NO_HANDS, cam); player.events.length = 0; physics.step(dt); trail.update(dt, player, false);
      world.update(player.pos, 0, intro.t); updateAtmosphere(dt, intro.t, player.pos, false); return;
    }
    if (victory.on) { victory.update(dt, input.hit('Space') || input.hit('Mouse0')); return; } // everything else waits, the clock too
    if (victory.queue.length && catchT <= 0 && !threats?.kill && victory.ready(dt, (player.grounded || player.swim) && !player.host && !player.zeroG && !powers.frozen && !(player.flip > 0) && !player.mantle && player.dashT <= 0)) return;
    // caught: the world drops into slow motion for a beat before you're sent back
    if (catchT > 0) { catchT -= dt; if (catchT <= 0) { if (!ward('CAUGHT')) respawn('CAUGHT', true); return; } dt *= 0.22; }
    simTime += dt; ctx.time = simTime; if (ctx.grace > 0) ctx.grace -= dt;
    const wasGrounded = player.grounded, preVy = player.vy; wasAt.copy(player.pos);
    if (player.host) powers.drive(dt, input); else if (catchT <= 0) player.update(dt, input, cam); else player.rig.animate(dt, 0, false, { startle: 1 });
    powers.update(dt); cam.flipW = player.flipW; cam.steady = player.grounded; cam.drift = player.zeroG || !!player.swing || player.dive || !!player.wall; cam.crouch = player.crouch;
    hud.powers(powers.list());
    for (const e of player.events) moved(e);
    strikes(dt, wasAt);
    player.events.length = 0;
    if (wasGrounded && !player.grounded && player.vy > 4 && !player.swing) sfx.jump();
    else if (!wasGrounded && player.grounded) { sfx.land(Math.max(0, -preVy)); if (-preVy > 14 && !player.sneaking) noise(player.pos, Math.min(10, 3 + -preVy * 0.35)); }
    noiseT -= dt;
    if (player.grounded && !player.sneaking && player.speed > 6.5 && noiseT <= 0) { noise(player.pos, 5.5); noiseT = 0.6; }
    const foot = Math.floor(player.rig.phase / Math.PI - 0.5); // a step is heard when a foot comes down
    if (foot !== stepN && player.grounded && player.speed > 1.2 && !player.sliding && !threats?.step(player.pos, player.speed, player.sneaking, player.rig.stride / 3.74) && !player.sneaking) sfx.step(player.speed > 6.5);
    stepN = foot;
    if (player.speed > 5.2 && !player.zeroG && player.dashT <= 0) moths.stream(dt, player.pos, player.vel, (player.speed - 5) * 5 + player.flow * 5);
    moths.update(dt, player.pos);
    physics.step(dt);
    for (const o of world.lawObjects) o.update(dt);
    trail.update(dt, player, laws.held.length > 0);
    if (!won) run.time += dt;
    const still = powers.frozen, { caught, alarmed } = still ? { caught: null, alarmed: wasAlarm } : updateGuards(world.guards, dt, ctx, hud);
    if (threats && still) { threats.kill = null; player.push.set(0, 0, 0); }
    else if (threats) { threats.update(dt, simTime, roomOf(player.pos.z), alarmed); lanterns(world.guards, player.pos); updateRipples(dt); player.lift += ((player.grounded && player.pos.y < 1.2 && roomOf(player.pos.z) === 3 && threats.dry(player.pos) ? 0.3 : 0) - player.lift) * Math.min(1, dt * 12); }
    player.push.add(powers.pull);
    if (alarmed && !wasAlarm) run.alarms++;
    sfx.alarmTick(dt, alarmed);
    alarmOn = alarmed;
    // contextual tutorial: each fires once per session
    if (simTime > 2.2 && roomIdx === 0) hud.tip('dash', '<b>Shift</b> bursts you into moths: straight through keepers, bars, anything alive. Then jump, and jump again.', 7);
    if (player.hookAim && simTime > 11) hud.tip('hook', 'Hold <b>RMB</b> on the gold mark to swing. Let go at the top to fly.', 7);
    if (simTime > 20 && roomIdx === 0) hud.tip('slide', '<b>C</b> at a run slides, <b>C</b> in the air dives. Hit a keeper like that and you tear a law right out of it.', 7);
    if (laws.held.length === 1) hud.tip('held', '<b>F</b> uses the law you carry. <b>Gravity</b> turns the room over, <b>Solidity</b> flies you into a keeper, <b>Sight</b> puts out the lights.', 9);
    if (laws.partner() >= 0) hud.tip('fuse', 'Two different laws: <b>G</b> fuses them into one far stronger power.', 8);
    if (alarmed) hud.tip('alarm', 'Spotted! Break line of sight. Guards follow your <b>grey footprints</b> while you carry laws.', 6);
    if (player.host) hud.tip('host', 'You’re wearing a keeper. <b>LMB</b> swings, <b>Shift</b> is its special move, <b>F</b> climbs out.', 7);
    wasAlarm = alarmed;
    if (caught && catchT <= 0 && laws.held.length) breakFree(caught);
    else if (caught && catchT <= 0) { catchT = 0.75; run.caught++; sfx.caught(); cam.shake = 1; hud.flashCatch?.(); }
    else if (threats?.kill && !won && simTime > wardT) { if (!ward(threats.kill)) respawn(threats.kill); }
    else if (player.pos.y < -3 && !player.zeroG && !player.host) {
      const deep = stoodIn === 2; // out here there is nothing to land on: you get to see it coming
      if (deep && !falling) { falling = true; sfx.plunge(); cam.fovKick = (cam.fovKick || 0) + 8; }
      if (!deep || player.pos.y < -20 || ctx.sunk) { ctx.sunk = false; hud.toast(deep ? 'The abyss took you' : 'You fell through the floor'); respawn('FELL'); }
    }
    if (player.grounded) stoodIn = roomOf(player.pos.z);
    updateRings(dt);
    { // the Moth wears what it carries
      const hc = [0, 0, 0]; for (const h of laws.held) hc[h.law]++;
      player.rig.mutate(dt, { g: hc[0], s: hc[1], v: hc[2], unstable: false, xray: false, open: !player.grounded ? (player.zeroG || player.glide > 0 || player.power[0] > 0 ? 1 : player.vy < -2 ? 0.7 : 0.35) : 0 });
      player.scarfLift = player.zeroG ? 1 : hc[0] > 0 || player.glide > 0 || player.power[0] > 0 ? 0.6 : 0;
    }
    laws.tick(dt); fx.target.set(player.pos.x, player.pos.y + 0.3, player.pos.z); fx.update(dt);
    world.update(player.pos, alarmed ? 1 : 0, simTime); updateAtmosphere(dt, simTime, player.pos, alarmed);
    if (world.rooms.length) {
      const z = player.pos.z;
      const i = world.rooms.findIndex((r) => z <= r.z0 && z > r.z1);
      if (i >= 0 && i !== roomIdx) enterRoom(i);
    }
    // relics and the Law Core
    for (const r of world.relics) {
      if (r.taken || r.under?.has[1]) continue;
      r.mesh.rotation.y += dt * 1.6; r.mesh.position.y = r.base + Math.sin(simTime * 2 + r.phase) * 0.12;
      if (Math.abs(r.mesh.position.x - player.pos.x) < 1.3 && Math.abs(r.mesh.position.z - player.pos.z) < 1.3 && Math.abs(r.base - (player.pos.y + 0.2)) < 1.8) {
        r.taken = true; r.mesh.visible = false; run.relics++; hud.toast(`Relic  +${RELIC}`, 1200); sfx.relic();
      }
    }
    world.relics.sync?.();
    if (world.core) {
      const c = world.core;
      c.group.rotation.y += dt * 0.8; c.heart.rotation.x += dt;
      c.motes.forEach((m) => { const a = simTime * 1.6 + m.userData.phase; m.position.set(Math.cos(a) * 0.85, Math.sin(a * 1.3) * 0.3, Math.sin(a) * 0.85); });
      c.halo.material.opacity = escape.active ? 0.2 : 0.55; // out there it must not hide the way
      if (escape.active) c.group.scale.setScalar(Math.max(0.42, c.group.scale.x - dt * 0.6)); // it gutters as it is carried off
      if (escape.active) { // the Core rides above the Moth's head
        c.group.position.lerp(_coreHold.set(player.pos.x, player.pos.y + 1.6, player.pos.z), Math.min(1, dt * 8));
      } else if (!won && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 1.5 && Math.abs(c.pos.y - player.pos.y) < 2.5) { powers.leave(); powers.reset(); checkpoint(world.core.pos); /* lose the flight and you fly again, not climb again */ escape.start(); run.coreAt = run.time; }
    }
    if (!won) {
      const e = escape.update(dt, simTime);
      if (e === 'won') finish();
      else if (e === 'lost') respawn(player.pos.z > escape.frontZ ? 'OVERTAKEN' : 'OUT OF TIME');
    }
    if (((simTime * 10) | 0) !== (((simTime - dt) * 10) | 0)) hud.setRun(fmt(run.time), liveHaul(), `${run.relics}/${world.relics.length}`);
    hud.update(dt);
  }

  const HANDS_OFF = { dx: 0, dy: 0, wheel: 0, down: () => false };
  const NO_KEYS = new Set(), GLOW = [0x9b5cff, 0xffc247, 0x35e0ff];
  function grade(dt) {
    const u = post.final.uniforms;
    u.uTime.value = (u.uTime.value + dt) % 100; u.uDk.value = atmo.uDark.value; u.uStill.value += ((powers.frozen ? 1 : victory.w * 0.15) - u.uStill.value) * Math.min(1, dt * 10);
    u.uSat.value += (1 - 0.06 * laws.held.length - u.uSat.value) * Math.min(1, dt * 3); // carrying laws drains the world a little
    player.glowMat.color.setHex(GLOW[laws.held[laws.selected]?.law] ?? 0x9b5cff).multiplyScalar(1.6);
  }
  /** the title: the Moth before the altar, with the laws of the room going out one at a time */
  const gone = [0, 0, 0]; // how far each law has left the title
  function titleShot(dt) {
    const p = player.pos, t = titleT, wide = THREE.MathUtils.clamp(camera.aspect / 1.78, 0.6, 1.35), v = player.visual;
    if (hud.titleLaw(dt)) { lawWave(_tmpV.set(p.x, p.y, p.z), LAW_HEX[hud.show], 1.1); post.ripple(_tmpV, 0.025); }
    for (let i = 0; i < 3; i++) gone[i] += ((hud.show === i ? 1 : 0) - gone[i]) * (1 - Math.exp(-dt * (i ? 4 : 2.2)));
    const [g, s, d] = gone; atmo.uDark.value = d;
    player.rig.animate(dt, 0, false, {});
    player.rig.mutate(dt, { g: hud.show === 0 ? 3 : 0, s: hud.show === 1 ? 1 : 0, v: hud.show === 2 ? 1 : 0, unstable: false, xray: hud.show === 2, open: 0.62 + 0.38 * Math.sin(t * 0.8) });
    v.position.set(p.x, 0.02 + g * (0.5 + 0.09 * Math.sin(t * 1.3)), p.z); v.rotation.set(g * 0.12 * Math.sin(t * 0.7), Math.PI + 0.42 + g * 0.35 * Math.sin(t * 0.4), g * (0.16 + 0.06 * Math.sin(t * 0.9))); v.updateMatrixWorld(true);
    camera.position.set(p.x - 0.5 + Math.sin(t * 0.23) * 0.2, 0.72 + Math.sin(t * 0.31) * 0.05, p.z + 3.3);
    camera.fov = 50; camera.updateProjectionMatrix();
    camera.up.set(Math.sin(g * 0.07), Math.cos(g * 0.07), 0); camera.lookAt(p.x - 1.25 * wide, 1.5, p.z); camera.up.set(0, 1, 0); camera.updateMatrixWorld();
  }
  function draw(dt) {
    cam.off = hud.menu === 'title';
    world.cull(camera.position.z, escape.active, player.pos.z); renderer.info.reset();
    atmo.uCutY.value = Math.max(0, player.water); cam.clear(atmo, player.pos.y - 0.8 - player.flipW * 4); post.glow = cam.off ? 1 : 1 - 0.65 * (cam.tight || 0); post.render(dt);
  }

  // --- paint the sky, compile every shader up front (no hitches later), photograph the rooms for the floors ---
  optimizeScene(scene);
  world.sky && (world.sky.material.uniforms.uSky.value = bakeSky(renderer));
  world.update(player.pos, 0, 0.01); updateAtmosphere(0.01, 0.01, player.pos, false); scene.updateMatrixWorld();
  world.cull(0, true);
  // Only the first room is made ready before the title shows. The other four follow behind it (finishLoading), a shader at
  // a time: building all of them first cost several seconds of black screen on laptop graphics.
  const unseen = [...world.movables, player.visual, player.scarf.mesh, dust, moths.mesh, fx.pts, escape.skiff, ...(threats ? threats.shards.map((s) => s.m) : [])];
  const reflect = (i) => {
    const lit = world.lit, k = sunLight.intensity; atmo.uSeeC.value.w = 0; atmo.uCutA.value.set(0, 0, 0, 1); atmo.uCutB.value.set(0, 0, 0, 1);
    bakeProbe(renderer, scene, unseen, i, () => { world.solo(i); if (world.lamps) sunLight.intensity = world.lamps[i].k; });
    if (world.lamps) { world.solo(lit); sunLight.intensity = k; } // the next draw puts the visible rooms back
  };
  /** ask for every shader these things need at once, then wait without blocking: the driver works through them in the background */
  const asked = new Set(), compile = (list) => {
    // One lighting traversal and one readiness poll for the entire batch.
    // Visit only material owners, without reparenting or editing live scene nodes.
    const batch = new THREE.Group();
    batch.traverse = visit => {
      for (const o of list) {
        if (!o.material) continue;
        const key = [o.material].flat().map(m => m.uuid).join(',') + (o.isInstancedMesh ? 'i' : '') + (o.isSkinnedMesh ? 's' : '');
        if (asked.has(key)) continue;
        asked.add(key);
        visit(o);
      }
    };
    renderer.setRenderTarget(post.main);
    try { return renderer.compileAsync(batch, camera, scene); }
    finally { renderer.setRenderTarget(null); }
  };
  const mk = (n) => performance.mark(n); mk('built'); const first1 = []; world.solo?.(0); scene.traverseVisible((o) => first1.push(o)); await compile(first1); mk('compiled');
  reflect(0); mk('probe0');
  async function finishLoading() {
    const rest = () => new Promise((r) => setTimeout(r, 30)), all = []; scene.traverse((o) => all.push(o));
    await compile(all); mk('compiled2');
    for (let i = 1; i < (world.stages?.length ?? 1); i++) { reflect(i); await rest(); }
    loading = false; warm = 0; good = bad = 0;
    window.__heist.loadedMs = performance.now() - t0;
  }

  let last = performance.now();
  let first = true, titleT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (window.__heist.film && !first) { last = now; return; } // trailer capture drives frames itself
    const raw = (now - last) / 1000, dt = Math.min(0.1, Math.max(0.0001, raw));
    last = now;

    if (hud.menu === 'results' && input.hit('Enter') && performance.now() >= hud.replayAt) location.reload();
    if (input.hit('F3')) hud.toggleStats();
    if (input.hit('KeyR') && !victory.on && !intro.on && !won && !hud.isPaused) respawn(wasAlarm ? 'CAUGHT' : 'RESET'); // no free escape from a chase

    const audioPaused = hud.menu === 'pause' || hud.menu === 'title' ? hud.menu : false; // results keep playing the last chord
    if (audioPaused !== sfx.paused) sfx.setPaused(audioPaused);
    sfx.slow(feelFx.slow > 0.08); sfx.music({ danger, alarm: alarmOn, intro: intro.on, drive: victory.on || hud.isPaused ? 0 : Math.min(1, Math.min(1, Math.max(0, (player.speed - 3) / 4)) * 0.55 + player.flow * 0.12), escape: escape.active, title: hud.menu === 'title', results: hud.menu === 'results', room: Math.max(0, roomIdx) });
    grade(dt);
    updateDust(dt);
    if (hud.menu === 'title') { titleT += dt; world.update(player.pos, 0, titleT); updateAtmosphere(dt, titleT, player.pos, false); titleShot(dt); }
    if (!hud.isPaused) {
      // feel: hit-stop freezes the world for a beat; discovery slows it so you watch yourself change
      let ts = 1;
      if (feelFx.stop > 0) { feelFx.stop -= dt; ts = 0.04; }
      else if (feelFx.slow > 0) { feelFx.slow -= dt; ts = 0.25 + 0.75 * Math.max(0, 1 - feelFx.slow / feelFx.slowMax) ** 2; }
      // slow frames are cut into short steps, so the game never runs in slow motion; key presses count once
      const n = Math.ceil(dt / 0.034), pressed = input.pressed;
      for (let i = 0; i < n; i++) { if (i) input.pressed = NO_KEYS; simulate((dt * ts) / n); }
      input.pressed = pressed;
      cam.update(dt, victory.on || intro.on ? HANDS_OFF : input, player.pos, player.collider); if (victory.on) victory.shot(camera); else if (intro.on) intro.shot(camera);
      feel(dt);
      camera.updateMatrixWorld();
      if (!victory.on && !intro.on) laws.update(input); cam.busy = !!laws.target;
    }
    adapt(raw);
    if (hud.showStats) {
      const i = renderer.info.render;
      hud.stats(`${fps.toFixed(0)} fps  scale ${scale.toFixed(2)}  ${renderer.domElement.width}x${renderer.domElement.height}\ncalls ${i.calls}  tris ${i.triangles}\nlaws held: ${laws.held.length}`);
    }
    input.endFrame();

    renderer.info.reset();
    draw(dt);

    if (first) {
      first = false; setTimeout(() => { sfx.init(); finishLoading().catch((e) => { console.error(e); loading = false; }); }, 200);
      const boot = document.getElementById('boot');
      boot.style.pointerEvents = 'none'; boot.style.opacity = '0';
      setTimeout(() => boot.remove(), 1000);
      window.__heist.firstFrameMs = performance.now() - t0;
      window.__heist.ready = true;
      console.log(`[heist] first frame ${(performance.now() - t0).toFixed(0)} ms`);
    }
  }

  // test / debug handle (also used by the headless checks)
  window.__heist = { victory, intro, threats, atmo, post, camera, respawn: (m) => respawn(m), escape, sfx, THREE, physics, world, player, cam, laws, powers, input, hud, renderer, scene, camera, post, atmo, gpu, get scale() { return scale; }, get fps() { return fps; }, ready: false,
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { simulate(dt); input.endFrame(); } },
    simulate, trail, moths, alarm, ctx, run, finish, sfx, get roomIdx() { return roomIdx; },
    /** deterministic frame for trailer capture: simulate + camera + render, no rAF timing */
    filmStep(dt, camFn, noRender = false) {
      simulate(dt);
      if (camFn) { camFn(camera, dt); camera.updateMatrixWorld(); }
      else { cam.update(dt, HANDS_OFF, player.pos, player.collider); if (victory.on) victory.shot(camera); else if (intro.on) intro.shot(camera); camera.updateMatrixWorld(); if (!intro.on) laws.update(input); cam.busy = !!laws.target; }
      feel(dt);
      grade(dt);
      updateDust(dt); input.endFrame();
      if (noRender) return;
      draw(dt);
    },
  };
  hud.renderMenu();
  requestAnimationFrame(frame);
}

main().catch((e) => {
  console.error(e);
  document.getElementById('boot').className = 'err'; document.getElementById('boot').innerHTML = '<div style="text-align:center;max-width:420px"><h1>Heist of Laws</h1><p>Could not start. This game needs a desktop browser with WebGL2 and WebAssembly.</p></div>';
});
