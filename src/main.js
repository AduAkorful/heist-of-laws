import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GradeShader } from './grade.js';
import './style.css';
import { Physics } from './physics.js';
import { buildWorld } from './world.js';
import { Player } from './player.js';
import { ThirdPersonCamera } from './camera.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { LawSystem } from './lawsystem.js';
import { updateGuards, alarm } from './guard.js';
import { Fx } from './fx.js';
import { Trail } from './trail.js';
import { Sfx } from './audio.js';
import { Powers } from './powers.js';
import { Escape, ESCAPE_TIME } from './escape.js';
import { makeStrain, strainName, dailySeed } from './mutations.js';
import { Guard } from './guard.js';
import { MUT } from './mutations.js';

const t0 = performance.now();
const params = new URLSearchParams(location.search);
const useBloom = params.get('bloom') !== '0';
const adaptive = params.get('fixed') === null;

async function main() {
  const physics = await Physics.create();

  const renderer = new THREE.WebGLRenderer({ antialias: !useBloom, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const basePR = Math.min(window.devicePixelRatio || 1, 1.25); // hi-DPI laptops: cap internal res for the 45 fps target
  let scale = 1;
  document.getElementById('app').appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0618);
  scene.fog = new THREE.FogExp2(0x140c26, 0.009);
  {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    pm.dispose();
  }
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 260);

  const world = buildWorld(scene, physics, params.get('room') === 'test' ? 'test' : 'vault');
  const trail = new Trail(scene);
  const hud = new Hud();
  const input = new Input(renderer.domElement);
  const sfx = new Sfx();
  input.onLockChange = (l) => { if (l) sfx.init(); hud.setPaused(!l); };
  input.canLock = () => hud.menu !== 'results';
  input.onLockError = () => hud.toast('Click again to capture the mouse', 2200);
  hud.pauseEl.addEventListener('mousedown', () => { sfx.init(); if (hud.menu !== 'results') input.lock(); });
  addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat) hud.toast(sfx.toggleMute() ? 'Sound off' : 'Sound on', 900); });

  const player = new Player(physics, scene, world.spawn);
  player.setPhaseable(world.lawObjects);
  player.spawn = world.spawn.clone();
  player.ceilingY = world.ROOM.h;
  player.spawn.copy(world.spawn);
  const cam = new ThirdPersonCamera(camera, physics);
  cam.yaw = 0;
  cam.current.set(world.spawn.x, 4, world.spawn.z + 8);
  const laws = new LawSystem(camera, world, player, hud);
  laws.sfx = sfx;
  const fx = new Fx(scene); laws.fx = fx;

  // --- drifting dust motes that follow the player (cheap atmosphere) ---
  const DUST = 260, dustPos = new Float32Array(DUST * 3), dustVel = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 30; dustPos[i * 3 + 1] = Math.random() * 9; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
    dustVel[i * 3] = (Math.random() - 0.5) * 0.15; dustVel[i * 3 + 1] = 0.03 + Math.random() * 0.1; dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dotC = document.createElement('canvas'); dotC.width = dotC.height = 32;
  { const g = dotC.getContext('2d'); const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); }
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dotC), color: 0xcfd6e6, size: 0.09, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true }));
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

  // --- post: MSAA render target + light bloom + tonemap ---
  let composer = null, bloomPass = null, gradePass = null;
  if (useBloom) {
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.28, 0.5, 0.95);
    composer.addPass(bloomPass);
    gradePass = new ShaderPass(GradeShader);
    composer.addPass(gradePass);
    composer.addPass(new OutputPass());
  }
  function resize() {
    const pr = basePR * scale;
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight);
    if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); }
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener('resize', resize);

  // --- adaptive resolution: hold >= ~48 fps by shrinking the internal render size ---
  let accum = 0, frames = 0, fps = 60, slowSecs = 0, fastSecs = 0, ceiling = 1; // ceiling: never climb back to a scale that proved too slow
  function adapt(dt) {
    accum += dt; frames++;
    if (accum < 1) return;
    fps = frames / accum; accum = 0; frames = 0;
    if (!adaptive || document.hidden || simTime < 6) return; // ignore start-up shader compiles
    if (fps < 46) { slowSecs++; fastSecs = 0; } else if (fps > 58) { fastSecs++; slowSecs = 0; } else { slowSecs = fastSecs = 0; }
    if (slowSecs >= 2 && scale <= 0.65 && bloomPass && bloomPass.enabled) { bloomPass.enabled = false; slowSecs = 0; } // last resort: drop bloom
    else if (slowSecs >= 2 && scale > 0.55) { ceiling = scale - 0.1; scale = Math.max(0.55, scale - 0.1); slowSecs = 0; resize(); }
    else if (fastSecs >= 5 && scale < ceiling - 0.001) { scale = Math.min(ceiling, scale + 0.1); fastSecs = 0; resize(); }
  }

  // --- level state ---
  let stepT = 0;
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
      const bestKey = daily ? `heist.daily.${today.key}` : 'heist.best';
      const prev = JSON.parse(localStorage.getItem(bestKey) || 'null');
      if (!prev || total > prev.total) { localStorage.setItem(bestKey, JSON.stringify({ total, time: run.time })); best = prev ? 'new best!' : 'first clear'; }
      else best = `best ${prev.total}`;
    } catch { /* storage unavailable */ }
    const rank = total >= 9500 ? 'S' : total >= 7500 ? 'A' : total >= 5500 ? 'B' : total >= 4000 ? 'C' : 'D';
    sfx.win();
    // what this strain turned everything into (only what you actually found out)
    const found = Object.entries(laws.strain.map).filter(([, m]) => laws.known.has(m)).map(([k, m]) => ({ src: k.split(':')[1], law: +k.split(':')[0], name: MUT[m]?.name || m }));
    hud.showResults({ title: 'Vault cleared', rank, rows, total, time: fmt(run.time), best, strain: { ...strain, found } });
    try { document.exitPointerLock?.(); } catch { /* ignore */ }
    return total;
  }
  function enterRoom(i) {
    // cleared the previous room without being seen: a ghost room
    if (i > roomIdx && roomIdx >= 0 && run.alarms === run.roomAlarms && run.caught === run.roomCaught) style('Unseen room', 250);
    run.roomAlarms = run.alarms; run.roomCaught = run.caught;
    roomIdx = i;
    const r = world.rooms[i];
    player.spawn.copy(r.spawn);
    hud.banner(r.name, r.hint);
  }
  function respawn(msg, counted = false) {
    catchT = 0;
    if (msg === 'CAUGHT') { if (!counted) { run.caught++; sfx.caught(); } } else if (msg === 'FELL') { run.falls++; sfx.fall(); }
    escape.reset(); if (world.core) world.core.group.position.copy(world.core.pos);
    laws.returnAll(); laws.restoreSpent(); player.power.fill(0); player.resetPowers(); powers.reset(); world.resetDynamic();
    trail.clear(); alarm.t = 0;
    player.teleport(player.spawn); cam.current.set(player.spawn.x, 4, player.spawn.z + 6);
    for (const g of world.guards) g.reset();
    ctx.grace = 3; // a moment to get your bearings: no one spots you right after a respawn
    hud.caughtFlash(msg === 'RESET' ? 'CHECKPOINT' : msg);
  }
  const roomOf = (z) => { const i = world.rooms.findIndex((r) => z <= r.z0 && z > r.z1); return i < 0 ? 0 : i; };
  const ctx = { player, trail, lawObjects: world.lawObjects, time: 0, roomOf, rooms: world.rooms, onDrop: (g) => { hud.toast(`${g.name} dropped through the floor`); sfx.thud(); style('Trapdoor', 300); },
    onKnock: (g, why) => { hitStop(0.11); sfx.thud(); cam.shake = Math.max(cam.shake, 0.35); style(why, 300); fx.burst(g.group.position.clone().setY(g.group.position.y + 0.4), 1, 24); },
    onSpot: () => { sfx.stinger(); cam.shake = Math.max(cam.shake, 0.55); },
    onSuspect: () => sfx.suspect(),
    onGuardStep: (g, v) => {
      const dx = g.group.position.x - player.pos.x, dz = g.group.position.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d > 16) return;
      const r = cam.right(_tmpV), f = Math.max(0, 1 - d / 16);
      sfx.guardStep(0.13 * f * f * (v > 4 ? 1.4 : 1), (dx * r.x + dz * r.z) / Math.max(1, d), v > 4);
    } };
  let catchT = 0, danger = 0, noiseT = 0;
  laws.onStyle = (label, pts) => style(label, pts);
  const powers = new Powers({ player, cam, camera, physics, world, scene, fx, sfx, hud, ctx, noise: (p, r) => noise(p, r), style: (l, p) => style(l, p) });
  // keepers speak in procedural gibberish: each kind has its own voice, panned and faded by distance
  const VOICES = { lamplighter: { f0: 165, rate: 0.12, buzz: 'sawtooth' }, warden: { f0: 92, rate: 0.16, buzz: 'sawtooth' }, lens: { f0: 420, rate: 0.07, buzz: 'square' } };
  Guard.onBark = (g, text) => {
    const p = g.group.position, dx = p.x - player.pos.x, dz = p.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > 26) return;
    const r = cam.right(), pan = (dx * r.x + dz * r.z) / Math.max(1, d);
    sfx.voice(text, { ...(VOICES[g.model?.kind] || VOICES.lamplighter), f0: (VOICES[g.model?.kind] || VOICES.lamplighter).f0 * (g.pitchMul ??= 0.9 + Math.random() * 0.2) }, pan, Math.max(0, 1 - d / 26) ** 1.3);
  };
  const escape = new Escape({ scene, physics, world, player, hud, sfx, cam }); const _coreHold = new THREE.Vector3();
  escape.onRelic = (p) => { sfx.relic(); fx.burst(p, 2, 26); style('Void relic', 150); };
  // the strain: random each run, or today's shared one with ?daily
  const today = dailySeed(), daily = params.has('daily');
  if (daily) laws.strain = makeStrain(today.seed);
  const strain = { name: strainName(laws.strain.seed), daily, todayName: strainName(today.seed), key: today.key };
  hud.strain = strain; if (hud.menu === 'title') hud.renderMenu();
  addEventListener('keydown', (e) => { if (e.code === 'KeyD' && hud.menu === 'title') { const u = new URL(location.href); if (daily) u.searchParams.delete('daily'); else u.searchParams.set('daily', '1'); location.href = u.toString(); } });
  laws.onUse = (mut) => powers.fire(mut);
  laws.onDiscover = (m, surge) => { slowMo(surge ? 0.6 : 0.9); cam.fovKick = (cam.fovKick || 0) + 9; cam.shake = Math.max(cam.shake, surge ? 0.5 : 0.25); };
  laws.onSteal = () => { hitStop(0.06); cam.fovKick = (cam.fovKick || 0) - 4; };
  // noise: footsteps and landings make sound guards can hear; shown as a ring on the floor
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.visible = false; m.renderOrder = 2; scene.add(m); rings.push({ m, t: 1, r: 1 });
  }
  function noise(pos, radius) {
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
  const _tmpV = new THREE.Vector3(), _mp = new THREE.Vector3();
  /** per-frame "feel": danger level, red grade, heartbeat, guard markers, FOV */
  function feel(dt) {
    let d = 0;
    for (const g of world.guards) { if (g.ko > 0 || g.obj.blind) continue; d = Math.max(d, g.mark === 2 ? 1 : g.seen * 0.9); }
    if (alarm.t > 0) d = Math.max(d, 0.7);
    if (catchT > 0) d = 1;
    danger += (d - danger) * Math.min(1, dt * (d > danger ? 8 : 2));
    hud.danger(Math.min(1, danger * 1.1));
    sfx.heartbeat(dt, hud.isPaused ? 0 : danger);
    if (gradePass) gradePass.uniforms.uAb.value = 0.002 + danger * 0.005;
    cam.fovTarget = cam.baseFov + (player.speed > 6.5 ? 6 : 0) - (player.sneaking ? 4 : 0) - danger * 3;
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
  function simulate(dt) {
    // caught: the world drops into slow motion for a beat before you're sent back
    if (catchT > 0) { catchT -= dt; if (catchT <= 0) { respawn('CAUGHT', true); return; } dt *= 0.22; }
    simTime += dt; ctx.time = simTime; if (ctx.grace > 0) ctx.grace -= dt;
    const wasGrounded = player.grounded, preVy = player.vy;
    if (catchT <= 0) player.update(dt, input, cam); else player.rig.animate(dt, 0, false, { startle: 1 });
    powers.update(dt); cam.flipW = player.flipW;
    hud.powers([
      { name: 'Moon leap', law: 0, v: player.power[0] }, { name: 'Glide', law: 0, v: player.glide }, { name: 'Ceiling walk', law: 0, v: player.flip },
      { name: 'Phase', law: 1, v: player.power[1] }, { name: 'Unseen', law: 2, v: player.power[2] }, { name: 'Second sight', law: 2, v: player.xray },
    ]);
    for (const e of player.events) { if (e === 'mantle') sfx.mantle(); else if (e === 'slide') sfx.slide(); }
    player.events.length = 0;
    if (wasGrounded && !player.grounded && player.vy > 4) sfx.jump();
    else if (!wasGrounded && player.grounded) { sfx.land(Math.max(0, -preVy)); if (-preVy > 9 && !player.sneaking) noise(player.pos, Math.min(10, 3 + -preVy * 0.35)); }
    noiseT -= dt;
    if (player.grounded && !player.sneaking && player.speed > 6.5 && noiseT <= 0) { noise(player.pos, 6.5); noiseT = 0.45; }
    if (player.grounded && player.speed > 1.2) {
      stepT -= dt * (player.speed / 5.2);
      if (stepT <= 0) { if (!player.sneaking) sfx.step(player.speed > 6.5); stepT = 0.36; }
    } else stepT = 0.1;
    physics.step(dt);
    for (const o of world.lawObjects) o.update(dt);
    trail.update(dt, player, laws.held.length > 0);
    if (!won) run.time += dt;
    const { caught, alarmed } = updateGuards(world.guards, dt, ctx, hud);
    if (alarmed && !wasAlarm) run.alarms++;
    sfx.alarmTick(dt, alarmed);
    sfx.music(alarmed || escape.active ? 1 : 0, escape.active ? 3 : laws.held.length);
    // contextual tutorial: each fires once per session
    if (simTime > 2.5) hud.tip('aim', 'Sneak (<b>C</b>) up behind a guard and <b>LMB</b> to steal their Sight. Blind guards can’t see you.', 8);
    if (laws.held.length === 1) hud.tip('held', 'Every law you steal changes you, into something you won’t know until you press <b>F</b>. Using it up sends the law home.', 9);
    if (laws.held.length === 3) hud.tip('full', 'Three laws at once makes you <b>unstable</b>: F might fire a different power entirely. <b>RMB</b> gives a law back.', 8);
    if (laws.known.size === 1) hud.tip('known', 'Everything you rob mutates you differently: two guards’ Sight can be two different powers. It all reshuffles every heist.', 8);
    if (alarmed) hud.tip('alarm', 'Spotted! Break line of sight. Guards follow your <b>grey footprints</b> while you carry laws.', 6);
    if (player.power[1] > 0) hud.tip('phase', 'Phasing: walk straight through marble walls, pillars and brass doors.', 5);
    wasAlarm = alarmed;
    if (caught && catchT <= 0) { catchT = 0.75; run.caught++; sfx.caught(); cam.shake = 1; hud.flashCatch?.(); }
    else if (player.pos.y < -3 && !player.zeroG) { hud.toast('You fell through the floor'); respawn('FELL'); }
    updateRings(dt);
    { // the Moth wears what it carries
      const hc = [0, 0, 0]; for (const h of laws.held) hc[h.law]++;
      player.rig.mutate(dt, { g: hc[0], s: hc[1], v: hc[2], unstable: laws.held.length >= 3, xray: player.xray > 0, open: !player.grounded ? (player.zeroG || player.glide > 0 || player.power[0] > 0 ? 1 : player.vy < -2 ? 0.7 : 0.35) : 0 });
      player.scarfLift = player.zeroG ? 1 : hc[0] > 0 || player.glide > 0 || player.power[0] > 0 ? 0.6 : 0;
    }
    laws.tick(dt); fx.target.set(player.pos.x, player.pos.y + 0.3, player.pos.z); fx.update(dt);
    world.update(player.pos, alarmed ? 1 : 0, simTime);
    if (world.rooms.length) {
      const z = player.pos.z;
      const i = world.rooms.findIndex((r) => z <= r.z0 && z > r.z1);
      if (i >= 0 && i !== roomIdx) enterRoom(i);
    }
    // relics and the Law Core
    for (const r of world.relics) {
      if (r.taken) continue;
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
      if (escape.active) { // the Core rides above the Moth's head
        c.group.position.lerp(_coreHold.set(player.pos.x, player.pos.y + 1.6, player.pos.z), Math.min(1, dt * 8));
      } else if (!won && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 1.5 && Math.abs(c.pos.y - player.pos.y) < 2.5) { escape.start(); run.coreAt = run.time; }
    }
    if (!won) {
      const e = escape.update(dt, simTime);
      if (e === 'won') finish();
      else if (e === 'lost') respawn('UNMADE');
    }
    if (((simTime * 10) | 0) !== (((simTime - dt) * 10) | 0)) hud.setRun(fmt(run.time), liveHaul(), `${run.relics}/${world.relics.length}`);
    hud.update(dt);
  }

  let last = performance.now();
  let first = true;
  function frame(now) {
    requestAnimationFrame(frame);
    if (window.__heist.film && !first) { last = now; return; } // trailer capture drives frames itself
    const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
    last = now;

    if (input.hit('F3')) hud.toggleStats();
    if (input.hit('KeyR') && !won && !hud.isPaused) respawn(wasAlarm ? 'CAUGHT' : 'RESET'); // no free escape from a chase

    const audioPaused = hud.menu === 'pause' || hud.menu === 'title'; // results keep playing the fanfare
    if (audioPaused !== sfx.paused) sfx.setPaused(audioPaused);
    if (gradePass) {
      const u = gradePass.uniforms;
      u.uTime.value = now * 0.001 % 100;
      const target = 1 - 0.16 * laws.held.length;           // the more laws you carry, the greyer the world looks
      u.uSat.value += (target - u.uSat.value) * Math.min(1, dt * 3);
      player.glowMat.color.setHex([0x9b5cff, 0xffc247, 0x35e0ff][laws.held[laws.selected]?.law] ?? 0x9b5cff);
    }
    updateDust(dt);
    if (hud.menu === 'title') { cam.yaw += dt * 0.12; cam.update(dt, { dx: 0, dy: 0, wheel: 0, down: () => false }, player.pos, player.collider); camera.updateMatrixWorld(); }
    if (!hud.isPaused) {
      // feel: hit-stop freezes the world for a beat; discovery slows it so you watch yourself change
      let ts = 1;
      if (feelFx.stop > 0) { feelFx.stop -= dt; ts = 0.04; }
      else if (feelFx.slow > 0) { feelFx.slow -= dt; ts = 0.25 + 0.75 * Math.max(0, 1 - feelFx.slow / feelFx.slowMax) ** 2; }
      simulate(dt * ts);
      cam.update(dt, input, player.pos, player.collider);
      feel(dt);
      camera.updateMatrixWorld();
      laws.update(input);
    }
    adapt(dt);
    if (hud.showStats) {
      const i = renderer.info.render;
      hud.stats(`${fps.toFixed(0)} fps  scale ${scale.toFixed(2)}  ${renderer.domElement.width}x${renderer.domElement.height}\ncalls ${i.calls}  tris ${i.triangles}\nlaws held: ${laws.held.length}`);
    }
    input.endFrame();

    renderer.info.reset();
    if (composer) composer.render(); else renderer.render(scene, camera);

    if (first) {
      first = false;
      const boot = document.getElementById('boot');
      boot.style.opacity = '0';
      setTimeout(() => boot.remove(), 600);
      window.__heist.firstFrameMs = performance.now() - t0;
      window.__heist.ready = true;
      console.log(`[heist] first frame ${(performance.now() - t0).toFixed(0)} ms`);
    }
  }

  // test / debug handle (also used by the headless checks)
  window.__heist = { respawn: (m) => respawn(m), escape, sfx, THREE, physics, world, player, cam, laws, powers, input, hud, renderer, scene, camera, ready: false,
    step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { simulate(dt); input.endFrame(); } },
    simulate, trail, alarm, ctx, run, finish, sfx, get roomIdx() { return roomIdx; },
    /** deterministic frame for trailer capture: simulate + camera + render, no rAF timing */
    filmStep(dt, camFn, noRender = false) {
      simulate(dt);
      if (camFn) { camFn(camera, dt); camera.updateMatrixWorld(); }
      else { cam.update(dt, { dx: 0, dy: 0, wheel: 0, down: () => false }, player.pos, player.collider); camera.updateMatrixWorld(); laws.update(input); }
      feel(dt);
      if (gradePass) { const u = gradePass.uniforms; u.uTime.value += dt; u.uSat.value += (1 - 0.16 * laws.held.length - u.uSat.value) * Math.min(1, dt * 3); }
      player.glowMat.color.setHex([0x9b5cff, 0xffc247, 0x35e0ff][laws.held[laws.selected]?.law] ?? 0x9b5cff);
      updateDust(dt); input.endFrame();
      if (noRender) return;
      renderer.info.reset(); if (composer) composer.render(); else renderer.render(scene, camera);
    },
  };
  hud.renderMenu();
  requestAnimationFrame(frame);
}

main().catch((e) => {
  console.error(e);
  document.getElementById('boot').innerHTML = '<div style="text-align:center;max-width:420px"><h1>Heist of Laws</h1><p>Could not start. This game needs a desktop browser with WebGL2 and WebAssembly.</p></div>';
});
