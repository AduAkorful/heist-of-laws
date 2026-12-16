// Build and preview first. Diagnostics intentionally use __heist. The route mode only sends input.
import { open } from './cdp.mjs';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const out = mkdtempSync(join(tmpdir(), 'heist-check-'));
const mode = process.argv[2] ?? 'diagnostics';
console.log(mode, out);
const sizes = [[1920,1080],[1366,768],[2560,1440],[3440,1440],[1024,640]];
const preload = mode==='audio' ? `
  const create = AudioContext.prototype.createDynamicsCompressor;
  AudioContext.prototype.createDynamicsCompressor = function(){
    const node = create.call(this);
    window.output = this.createMediaStreamDestination();
    node.connect(window.output);
    return node;
  }` : null;
const browser = await open({preload,readyOnly:mode==='route'||mode==='diagnostics',w:1920,h:1080,url:process.env.HEIST_URL || 'http://127.0.0.1:4186/'});
const {ev, send, shot, errors} = browser;
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const game = body => ev('(()=>{const h=window.__heist,{hud,player:p,world:w,laws:l,powers:a,cam,run,threats:t,escape:e}=h;'+body+'})()');
const capture = async name => writeFileSync(join(out,name+'.jpg'),await shot());
const key = (code,down) => send('Input.dispatchKeyEvent',{type:down?'keyDown':'keyUp',code,key:code.replace(/^Key/,'')});
async function tap(code,ms=45){await key(code,true);await sleep(ms);await key(code,false)}
async function start(){
  for(const type of ['mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,x:200,y:400,button:'left',clickCount:1});
  await ev('new Promise(resolve=>{function check(){if(window.__heist.run.time>0||performance.now()>60000)return resolve(true);requestAnimationFrame(check)}check()})');
  assert.equal(await game('return hud.menu'),null);
}
const resize = (width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
function memory(pid){
  try {
    const kb=+readFileSync('/proc/'+pid+'/smaps_rollup','utf8').match(/^Pss:\s+(\d+)/m)[1];
    const kids=readFileSync('/proc/'+pid+'/task/'+pid+'/children','utf8').trim();
    return kb+(kids?kids.split(' ').reduce((n,id)=>n+memory(id),0):0);
  } catch {return 0}
}
let peak=0;
const meter=setInterval(()=>peak=Math.max(peak,memory(browser.pid)),1200);
try {
  console.log(await game('return {gpu:h.gpu,first:h.firstFrameMs,loaded:h.loadedMs,bytes:performance.getEntriesByType("resource").reduce((a,r)=>a+r.transferSize,0)}'));
  if(mode==='layouts'){
    for(const [w,h] of sizes){await resize(w,h);await sleep(350);await capture('title'+w)}
  }
  await start();
  console.log('clock advancing',await game('return [performance.now(),run.time,performance.getEntriesByType("mark").map(m=>[m.name,Math.round(m.startTime)])]'));
  if(mode==='diagnostics')await ev('new Promise(resolve=>{function check(){if(window.__heist.loadedMs||performance.now()>60000)return resolve(true);requestAnimationFrame(check)}check()})');
  await sleep(500);await capture('opening');
  console.log(await game('return [h.roomIdx,l.target?.name,cam.yaw,cam.pitch]'));
  if(mode==='layouts') await layouts();
  else if(mode==='diagnostics') await diagnostics();
  else if(mode==='profile') await profile();
  else if(mode==='route') await route();
  else if(mode==='audio') await audio();
  else throw Error('Unknown mode');
  assert.deepEqual(errors,[]);
} finally {
  clearInterval(meter);
  console.log({peakPssKiB:peak,errors:errors.slice(0,3)});
  browser.close();
}
async function layouts(){
  await game('h.film=true');
  for(const [width,height] of sizes){
    await resize(width,height);
    // Resize events run on the next frame and clear the drawing buffer.
    await ev('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    await game('h.post.render()');
    for(const state of ['normal','detection','cast','prize','pause','flight',8,14,24]){
      await game(`
        hud.menu=null; hud.renderMenu(); hud.flight(false); hud.prize(false); hud.clearMessages(); hud.update(0.1);
        switch(${JSON.stringify(state)}){
          case 'normal': break;
          case 'detection': hud.alert(true); hud.alarm(true); break;
          case 'cast': hud.discover({name:'Black Hole',verb:'Pulls keepers and you'}); break;
          case 'prize': hud.prize(true); hud.keepsake({name:'Drowned lantern',css:'#7cecff',does:'Stolen laws last twice as long.'}); break;
          case 'pause': hud.setPaused(true); break;
          case 'flight': hud.flight(true);hud.countdown(21);hud.distance(7);break;
          default: hud.showResults({rank:'A',title:'Vault cleared',time:'04:00',best:'first clear',total:8000,rows:Array.from({length:Number('${state}')},()=>['Statue under the bell',400])});
        }`);
      await sleep(650);
      if(typeof state==='number'){
        const fit=await ev(`['.rank','#hudAgain','.credit','.tot','.breakdown'].every(s=>{const r=document.querySelector(s).getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.height>0})`);
        assert.ok(fit,width+' '+state);
      }
      if(state!==8&&state!==14)await capture(state+'-'+width);
    }
  }
  await game('h.film=false');await tap('Enter');await sleep(800);
  assert.ok(await ev('!window.__heist || window.__heist.hud.menu==="title"'));
}

async function diagnostics(){
  await game('h.film=true');
  const result=await game(`
    const check=(v,msg)=>{if(!v) throw Error(msg)};
    const c=w.stages[0], v=(...args)=>new h.THREE.Vector3(...args);
    const gate=[];
    for(let i=0;i<10;i++){
      c.reset();t.bellChain.take(1);
      let slide=0,stand=0;
      const z=w.rooms[0].z1;
      p.teleport(v(0,.83,z+1));
      const pass=(low)=>{
        c.setClearance(low,p.pos.z);
        h.physics.step(1/60);
        p.kcc.computeColliderMovement(p.collider,v(0,0,-2));
        return p.kcc.computedMovement().z < -1.8;
      };
      for(let f=1;f<=270;f++){
        c.drop(1/60,i<5 || f>120);
        if(!slide && c.fall.canSlide){
          slide=f/60;
          check(!pass(false),'standing too early');
          if(i<5)check(pass(true),'immediate slide');
        }
        if(i>=5&&f===130)check(pass(true),'delayed slide');
        if(!stand && c.fall.canStand){stand=f/60;check(pass(false),'standing clearance')}
      }
      check(slide>=1.5 && slide<=2 && stand>slide,'clearance '+slide+'/'+stand);
      gate.push([slide,stand]);t.bellChain.give(1);
    }
    c.reset();p.teleport(p.spawn);
    const guard=w.guards.find(g=>g.mobile&&g.room===0);
    const give=(law)=>{const src=law===2?guard.obj:w.lawObjects.find(o=>o.name===(law?'Stone pillar':'Iron crate'));
      check(src.take(law),'donor');l.hold(law,src);l.refresh()};
    const first=run.styleTotal;
    const cast=(id,ids)=>{
      ids.forEach(give); l.target=guard.obj;
      check(l.use(ids.length===2),'cast '+id);
      check(a.t[id]>0,'timer '+id);
      if(id==='hole'){
        a.update(.1);
        check(a.hole.visible&&Number.isFinite(a.tug)&&Number.isFinite(a.eaten),'hole state');
        check(a.hole.position.y>=p.pos.y-.8,'hole under platform');
      }
    };
    for(const [id,ids] of Object.entries({hole:[0,1],dark:[2],still:[1,2],decoy:[0,2],flip:[0],possess:[1]})){
      cast(id,ids);
      check(run.styleTotal===first+250,'first power reward');
      h.respawn('RESET');
      check(!a.host&&!a.hole.visible&&!a.twinG.visible&&!a.frozen&&!p.flip&&!a.pull.length(),'reset '+id);
      check(run.styleTotal===first,'score rollback');
      cast(id,ids);
      h.ctx.grace=20;
      for(let n=0;n<850 && a.t[id]>0;n++) h.step();
      check(!a.t[id]&&!a.hole.visible&&!a.twinG.visible,'expiry '+id);
      h.respawn('RESET');
    }
    cast('hole',[0,1]);cast('hole',[0,1]);
    check(run.style['First power'].n===1&&a.eaten===0,'repeat cast');
    h.respawn('RESET');
    for(const pos of [v(0,1,32.8),v(0,12.5,-95),guard.group.position.clone().setY(1)]){
      p.teleport(pos);cast('hole',[0,1]);h.respawn('RESET');
    }
    give(0);give(1);check(hud.root.querySelectorAll('.pair').length===2,'pair');
    l.stay=2;l.returnAll();give(0);
    check(l.held[0].duration===52&&l.held[0].t===52,'doubled lifetime');
    l.held[0].t=26;l.refresh();
    check(hud.slotsEl.querySelector('u').style.width==='50%','duration');
    h.respawn('RESET');
    l.onStyle('Secure',100);h.ctx.checkpoint(p.spawn);l.onStyle('Secure',300);
    cam.pitch=-1;cam.kx=5;h.respawn('RESET');
    check(run.style.Secure.pts===100&&!cam.kx&&cam.pitch>-.5,'checkpoint');
    // Cross the first boundary with each active effect, then die and backtrack.
    // These isolated transitions intentionally bypass navigation and the ceremony.
    run.roomAlarms=run.alarms;run.roomCaught=run.caught;h.ctx.grace=20;
    let unseen;
    for(const id of ['hole','dark','still','decoy','flip','possess']){
      l.target=guard.obj;
      check(!a.fire(id),'transition cast '+id);
      if(a.host)a.host.group.position.copy(w.rooms[1].spawn).setY(0);
      p.teleport(w.rooms[1].spawn);h.step();
      check(h.roomIdx===1,'transition '+id);
      h.victory.queue.length=0;
      unseen??=run.style['Unseen room']?.n??0;
      check((run.style['Unseen room']?.n??0)===unseen,'duplicate unseen');
      const saved=run.styleTotal;
      l.onStyle('After checkpoint',300);h.respawn('FELL');
      check(saved===run.styleTotal&&!p.host&&!a.frozen&&!a.hole.visible&&!a.twinG.visible,'rollback '+id);
      p.teleport(w.rooms[0].spawn);h.step();
      check(h.roomIdx===0,'backtrack '+id);
    }
    check(unseen===1,'missing unseen bonus');
    return {gate:gate[0],powers:[...l.known],score:run.styleTotal,unseen}
  `);
  console.log(result);
  await game(`h.respawn('RESET');h.film=false;cam.yaw=0;cam.pitch=.18`);
  await sleep(1700);
  await tap('Enter');await sleep(200);
  console.log('tomb',await game('return l.held.map(c=>c.law)'));
  await game(`const o=w.lawObjects.find(o=>o.name==='Iron crate');o.take(0);l.hold(0,o);l.refresh()`);
  await tap('KeyG');await sleep(600);await capture('hole');
  assert.ok(await game('return a.hole.visible'));
  await game(`h.respawn('RESET');p.teleport(w.core.pos);cam.yaw=0;cam.pitch=.15`);
  await sleep(1100);await capture('escape');
  assert.ok(await game('return e.active&&hud.flying'));
  for(const what of ['OUT OF TIME','OVERTAKEN']){
    await game(what==='OUT OF TIME'?'e.t=.001':'for(let i=0;i<600&&e.active;i++)h.step()');
    await sleep(240);
    assert.ok(await game(`return !hud.flying&&!e.active&&hud.caughtEl.innerText.includes('${what}')`),what);
    await game('p.teleport(w.core.pos)');await sleep(400);
  }
  for(let i=0;i<5;i++){
    await game('p.teleport(e.rocks['+i+'].p.clone().addScalar(.1));e.frontZ=p.pos.z+20');
    await sleep(150);
    assert.ok(await game('return e.rocks['+i+'].cool>0'),'collision '+i);
  }
  await game('p.teleport(e.skiff.position)');
  await sleep(900);
  assert.equal(await game('return hud.menu'),'results');
  await capture('results');
}

async function sample(ms=4200){
  return ev(`new Promise(resolve=>{
    const h=window.__heist,t0=performance.now(),frames=[],slow=[];
    const render=h.post.render;
    let cost=0;
    h.post.render=function(...args){
      const begin=performance.now();
      const result=render.apply(this,args);
      cost=performance.now()-begin;
      return result;
    };
    let last;
    function tick(t){
      if(last)frames.push(t-last);
      if(last&&t-last>100)slow.push({gap:Math.round(t-last),draw:Math.round(cost),room:h.roomIdx,
        time:+h.run.time.toFixed(1),scale:h.scale,shadow:h.world.sun.castShadow,bloom:h.post.bloom,prize:h.victory.on});
      last=t;
      if(!window.stopSample && t-t0<${ms})return requestAnimationFrame(tick);
      h.post.render=render;
      frames.sort((a,b)=>a-b);
      const q=f=>Math.round(frames[Math.floor(f*frames.length)]*10)/10;
      resolve({slow:slow.sort((a,b)=>b.gap-a.gap).slice(0,8),width:innerWidth,canvas:[h.renderer.domElement.width,h.renderer.domElement.height],bloom:h.post.bloom,shadows:h.world.sun.castShadow,median:q(.5),fps:Math.round(1000/q(.5)),p95:q(.95),max:Math.round(frames.at(-1)),stalls:frames.filter(x=>x>100).length})
    } requestAnimationFrame(tick);
  })`);
}
async function profile(){
  for(const [w,h] of [...sizes,sizes[0]]){
    await resize(w,h);
    await sleep(10000);
    console.log('settled',await sample());
  }
  // Compare identical draws with and without each pass. Pause adaptation during isolation.
  await game('h.film=true');
  for(const [sceneOnly,shadow,bloom] of [[true,false,false],[true,true,false],[false,true,false],[false,true,true]]){
    await game(`h.post.bloom=${bloom}; h.renderer.shadowMap.autoUpdate=${shadow};
      window.bench=()=>{if(!window.bench)return;
        if(${sceneOnly}){h.renderer.setRenderTarget(h.post.main);h.renderer.render(h.scene,h.camera)}
        else h.post.render();requestAnimationFrame(window.bench)};window.bench()`);
    await sleep(500);
    console.log({sceneOnly,shadow,bloom},await sample());
    await ev('window.bench=null');await sleep(300);
  }
}

// Keyboard-only controller. Read position for steering, never write game state.
async function route(){
  const read=()=>game(`return {room:h.roomIdx,x:p.pos.x,y:p.pos.y,z:p.pos.z,yaw:cam.yaw,
    hook:p.hookAim?.pos.y,swing:p.swing?.t,vy:p.vy,target:l.target?.name,ground:p.grounded,dashes:p.dashes,jumps:p.airJumps,prize:h.victory.on,
    time:run.time,bell:w.stages[0].fall.t,siege:t.siege,door:!t.vdoor.has[1],drain:!w.sluice.has[1],
    jaw:t.loose,mouth:!t.mouth?.has[1],gate:!t.gate.has[1],flight:e.active,won:hud.menu==='results',
    falls:run.falls+run.caught,spawn:p.spawn.z,goal:cam.goalAt?.toArray()}`);
  let held=[],lastRoom=-1,lastJump=-1,lastDash=-1,lastTake=-1,lastLog=-9,fail=0;
  async function use(keys){
    for(const k of held)if(!keys.includes(k))await key(k,false);
    for(const k of keys)if(!held.includes(k))await key(k,true);
    held=keys;
  }
  const begin=Date.now(),stats=sample(190000);
  let s,step=0;
  while(Date.now()-begin < +(process.env.ROUTE_SECONDS||180)*1000){
    s=await read();
    if(s.won)break;
    if(s.room!==lastRoom || s.falls!==fail){
      step=0;fail=s.falls;lastRoom=s.room;
      console.log('room',s.room,'retries',fail,'spawn',s.spawn);
    }
    if(s.prize){await use([]);await tap('Space');await sleep(200);continue}
    const {x,y,z,yaw,time,room}=s, keys=['KeyV'];
    let dest, jump=false,dash=false,take=false,slide=false;
    const dist=([a,b])=>Math.hypot(x-a,z-b);
    const path=(points,r=1.25)=>{
      while(step<points.length-1&&dist(points[step])<r)step++;
      return points[step];
    };
    if(s.flight){keys.push('KeyW','ShiftLeft')}
    else if(room===0){
      if(s.bell<0){
        dest=[-6.1,36.9]; take=dist(dest)<7.35&&s.target==='Bell chain';
        if(dist(dest)<6.8)dest=null;
      }else{
        if(s.bell>.72)dest=z>37.2?[-3.9,36]:[0,30];
        jump=s.bell>.74&&z>38&&s.ground;
        slide=s.bell>1.6&&z<37;dash=s.bell>1.72&&z<36;
      }
    }else if(room===1){
      if(s.spawn<15&&step<3)step=3;
      if(s.door){dest=Math.abs(x)>1.8?[0,-1]:[0,-6];dash=Math.abs(x)<1.8}
      else if(s.siege>0){
        dest=[Math.sin(s.time*2.4)*5,-1];jump=s.ground;dash=dist(dest)>5;
      }else{
        dest=path([[8,25],[8,20],[-8,18],[-8,11],[8,7],[8,1],[0,-1]],1.6);
        jump=step===2||step===4;dash=dist(dest)>6;
        take=s.target==='Vault door'&&z<4;
      }
    }else if(room===2){
      dest=[0,-42];jump=s.ground||s.jumps>0&&y<2.5;dash=z>-32&&y>0;
    }else if(room===3){
      if(!s.drain){dest=[4,-58];take=s.target==='Sluice';dash=z>-53}
      else if(s.jaw<10&&!s.mouth){dest=[4*Math.sin(time*1.7),-65];dash=dist(dest)>5}
      else {dest=[0,-78];take=!s.mouth&&s.target==='Vault door';dash=s.mouth}
      jump=s.ground||s.jumps>0&&y<3;
    }else{
      take=!s.gate&&s.target==='Core gate';
      dest=y>11.5||z<-94&&y>10?[0,-98.3]:[0,-87];
      if(dist(dest)<1)dest=null;
      if(s.swing!=null){
        if(s.swing<.42)keys.push('KeyE');
      }else if(s.hook&&y<10){
        keys.push('KeyE');
      }else if(y<12&&s.vy<2.5&&(s.ground||s.jumps>0)&&time-lastJump>.28){
        keys.push('Space');lastJump=time;
      }else if(time-lastJump<.22&&held.includes('Space'))keys.push('Space');
    }
    if(dest){
      const dx=dest[0]-x,dz=dest[1]-z,r=Math.hypot(dx,dz);
      const f=(-Math.sin(yaw)*dx-Math.cos(yaw)*dz)/r,d=(Math.cos(yaw)*dx-Math.sin(yaw)*dz)/r;
      if(Math.abs(f)>.4)keys.push(f>0?'KeyW':'KeyS');
      if(Math.abs(d)>.4)keys.push(d>0?'KeyD':'KeyA');
    }
    await use(keys);
    if(take&&time-lastTake>.3){await tap('Enter',18);lastTake=time}
    if(jump&&time-lastJump>.44){await tap('Space',18);lastJump=time}
    if(dash&&s.dashes>=1&&time-lastDash>.45){await tap('ShiftLeft',18);lastDash=time}
    else if(slide)await tap('KeyC',15);
    if(time-lastLog>2){
      console.log(time.toFixed(1),step,[x,y,z].map(n=>n.toFixed(1)).join(','),s.target,s.hook,s.swing,s.bell.toFixed(1),s.siege.toFixed(1),s.jaw.toFixed(1)); lastLog=time
    }
    await sleep(45);
  }
  await use([]);await ev("window.stopSample=true");await capture('route-end');
  console.log(s,await stats);
  assert.ok(s.won,'input route incomplete');
  await sleep(800);await tap('Enter');
  for(let i=0;i<100;i++){
    if(await ev("window.__heist?.ready&&window.__heist.hud.menu==='title'").catch(()=>false))break;
    await sleep(300);
  }
  await start();
  assert.ok(await game('return !hud.menu&&h.roomIdx===0&&!run.styleTotal&&!e.active'),'restart');
}

async function audio(){
  await sleep(1600);
  await game(`const sound=h.sfx;
    if(!window.output||!sound.loops.chase)throw Error('audio not ready');
    window.recording=new MediaRecorder(output.stream);window.chunks=[];
    recording.ondataavailable=e=>chunks.push(e.data); recording.start();
    h.film=true;
  `);
  for(const [name,ms] of [['sneak',1800],['chase',2200],['calm',2400],['chase',1600],['bell',2200],['escape',3000]]){
    await game(`clearInterval(window.mixTick);
      const n='${name}',s=h.sfx;
      if(n==='bell'){s.bell();s.shatter();s.rumble();s.style()}
      window.mixTick=setInterval(()=>s.music({alarm:n==='chase'||n==='bell',escape:n==='escape',room:n==='escape'?4:0}),20)`);
    await sleep(ms);
  }
  const data=await ev(`new Promise(resolve=>{recording.onstop=()=>{const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.readAsDataURL(new Blob(chunks))};recording.stop()})`);
  writeFileSync(join(out,'mix.webm'),Buffer.from(data,'base64'));
}
