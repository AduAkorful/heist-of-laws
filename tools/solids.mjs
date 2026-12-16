// bakes the stone that is drawn into blocks: node solids.mjs OUT.js   (build must be served without earlier solids: ?nosolids)
import { open } from './cdp.mjs'; import { writeFileSync } from 'node:fs'; import { EDGES, Z_TOP, DEPTH } from '../src/layout.js'; const g = await open({ url: 'http://localhost:4173/?nosolids' });
const r = await g.ev(`(()=>{const h=__heist,T=h.THREE,w=h.world,C=0.2,NX=120,NZ=${DEPTH * 5},Z0=${Z_TOP},NY=35;const V=new Uint8Array(NX*NY*NZ),S=new Uint8Array(NX*NY*NZ);const I=(x,y,z)=>x+NX*(z+NZ*y);
w.cull(0,true);h.scene.updateMatrixWorld();
const skip=new Set([h.player.visual,h.player.scarf.mesh,h.moths.mesh,h.escape.skiff,...w.movables]);for(const o of w.lawObjects)for(const m of o.meshes||[])skip.add(m);for(const s of w.stages){for(const m of s.moving||[])skip.add(m);if(s.gate?.isObject3D)skip.add(s.gate);if(s.bell?.isObject3D)skip.add(s.bell);for(const k of s.watchers||[]){if(k.rig)skip.add(k.rig.root)}}
const a=new T.Vector3,b=new T.Vector3,c=new T.Vector3,im=new T.Matrix4,m=new T.Matrix4;
const tri=()=>{const L=Math.max(a.distanceTo(b),b.distanceTo(c),a.distanceTo(c));if(Math.min(a.y,b.y,c.y)>7||Math.max(a.y,b.y,c.y)<0.3)return;const n=Math.ceil(L/0.12);for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++){const k=1-(i+j)/n,u=i/n,v=j/n,y=a.y*k+b.y*u+c.y*v;if(y<0.3||y>=7)continue;const x=Math.floor((a.x*k+b.x*u+c.x*v+12)/C),z=Math.floor((Z0-(a.z*k+b.z*u+c.z*v))/C);if(x<0||z<0||x>=NX||z>=NZ)continue;V[I(x,Math.floor(y/C),z)]=1}};
const walk=(o)=>{if(skip.has(o)||o.isLight)return;const G=o.geometry;if(o.isMesh&&!o.isSkinnedMesh&&G.type!=='OctahedronGeometry'&&o.material&&![o.material].flat().some(x=>x.transparent||x.blending===2||x.isShaderMaterial||x.isMeshBasicMaterial)){const P=G.attributes.position,X=G.index,N=X?X.count:P.count,R=o.isInstancedMesh?o.count:1;for(let r=0;r<R;r++){m.copy(o.matrixWorld);if(o.isInstancedMesh){o.getMatrixAt(r,im);m.multiply(im)}const f=(v,q)=>v.fromBufferAttribute(P,X?X.getX(q):q).applyMatrix4(m);for(let i=0;i+2<N;i+=3){f(a,i);f(b,i+1);f(c,i+2);tri()}}}for(const k of o.children)walk(k)};walk(h.scene);
// what is solid already
const law=new Set(w.lawObjects.map(o=>o.collider?.handle));h.physics.world.forEachCollider(q=>{const s=q.shape,e=s.halfExtents;if(!e||Math.abs(q.rotation().y)>1e-4||q.isSensor()||law.has(q.handle)||q.parent()?.isDynamic()||q.parent()?.isKinematic())return;const t=q.translation();const x0=Math.max(0,Math.round((t.x-e.x+12)/C)),x1=Math.min(NX,Math.round((t.x+e.x+12)/C)),z0=Math.max(0,Math.round((Z0-t.z-e.z)/C)),z1=Math.min(NZ,Math.round((Z0-t.z+e.z)/C)),y0=Math.max(0,Math.round((t.y-e.y)/C)),y1=Math.min(NY,Math.ceil((t.y+e.y)/C-0.01)+1);for(let y=y0;y<y1;y++)for(let z=z0;z<z1;z++)for(let x=x0;x<x1;x++)S[I(x,y,z)]=y>=y1-1?2:1});
h.physics.world.forEachCollider(q=>{const e=q.shape.halfExtents,r=q.rotation();if(!e||Math.abs(r.y)<=1e-4||q.parent()||q.isSensor())return;const t=q.translation(),A=2*Math.atan2(r.y,r.w),co=Math.cos(A),si=Math.sin(A),y1=Math.min(NY,Math.ceil((t.y+e.y)/C-0.01)+1);for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++){const dx=-12+(x+.5)*C-t.x,dz=Z0-(z+.5)*C-t.z,u=dx*co-dz*si,w=dx*si+dz*co;if(Math.abs(u)>e.x+.18||Math.abs(w)>e.z+.18)continue;for(let y=Math.max(0,Math.round((t.y-e.y)/C));y<y1;y++)S[I(x,y,z)]=y>=y1-1?2:1}});
// 1 solid, 2 the layer right on top of something you can stand on
for(let i=0;i<V.length;i++)if(S[i])V[i]=S[i]===1?1:0;
// hollow insides become solid
const st=new Int32Array(NX*NZ);for(let y=0;y<NY;y++){const see=new Uint8Array(NX*NZ),o=I(0,y,0);for(let s=0;s<NX*NZ;s++){if(see[s]||V[o+s])continue;let n=0,q=0;st[n++]=s;see[s]=1;while(q<n){const p=st[q++],x=p%NX,z=p/NX|0;for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Z=z+dz;if(X<0||Z<0||X>=NX||Z>=NZ)continue;const k=X+Z*NX;if(see[k]||V[o+k])continue;see[k]=1;st[n++]=k}}if(n<300)for(let i=0;i<n;i++)V[o+st[i]]=1}}
// thin things (chains, cracks, spikes) stay as they are: only what is at least 0.4 m across
const O=new Uint8Array(V.length),on=(x,y,z)=>x<0||z<0||x>=NX||z>=NZ||V[I(x,y,z)];/* past the edge of the plan counts as solid */for(let y=0;y<NY;y++)for(let z=-1;z<NZ;z++)for(let x=-1;x<NX;x++)if(on(x,y,z)&&on(x+1,y,z)&&on(x,y,z+1)&&on(x+1,y,z+1))for(const [a,b] of [[x,z],[x+1,z],[x,z+1],[x+1,z+1]])if(a>=0&&b>=0&&a<NX&&b<NZ)O[I(a,y,b)]=1;
for(let i=0;i<O.length;i++)if(S[i])O[i]=0;
// keep clear: doorways, the vent, treasure, hooks, spawn points, things with laws
const clear=(x,y,z,rx,ry,rz)=>{for(let Y=Math.max(0,Math.floor((y-ry)/C));Y<Math.min(NY,Math.ceil((y+ry)/C));Y++)for(let Z=Math.max(0,Math.floor((Z0-z-rz)/C));Z<Math.min(NZ,Math.ceil((Z0-z+rz)/C));Z++)for(let X=Math.max(0,Math.floor((x-rx+12)/C));X<Math.min(NX,Math.ceil((x+rx+12)/C));X++)O[I(X,Y,Z)]=0};
for(const z of [${EDGES[1]},${EDGES[2]},${EDGES[4]}])clear(0,2,z,2.2,3.4,3);clear(0,4.2,${EDGES[3] - 0.5},1.7,1.3,3.5);
clear(1,1.5,-1,3.2,3,3);/* spare statue parts wait here, unseen */for(const s of w.rooms)clear(s.spawn.x,s.spawn.y,s.spawn.z,1.2,1.6,1.2);
for(const s of h.player.hooks)clear(s.pos.x,s.pos.y,s.pos.z,0.9,0.9,0.9);
for(const o of w.lawObjects){if(o.isGuard||!o.collider)continue;const t=o.collider.translation(),e=o.collider.shape.halfExtents;if(e)clear(t.x,t.y,t.z,e.x+.3,e.y+.3,e.z+.3)}
for(const s of w.stages[0].watchers)clear(s.x,3,s.z,1.4,3.2,1.4);
// low stones are stepped over, not bumped into
for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++)if(!O[I(x,3,z)]){O[I(x,0,z)]=O[I(x,1,z)]=O[I(x,2,z)]=0}
// bits too small to matter
{const see=new Uint8Array(O.length),q=[];for(let s=0;s<O.length;s++){if(!O[s]||see[s])continue;q.length=0;q.push(s);see[s]=1;for(let i=0;i<q.length;i++){const p=q[i],y=p/(NX*NZ)|0,r=p-y*NX*NZ,z=r/NX|0,x=r%NX;for(const [a,b,c] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){const X=x+a,Y=y+b,Z=z+c;if(X<0||Y<0||Z<0||X>=NX||Y>=NY||Z>=NZ)continue;const k=I(X,Y,Z);if(O[k]&&!see[k]){see[k]=1;q.push(k)}}}if(q.length<24)for(const k of q)O[k]=0}}
const full=O.slice();
// biggest boxes first along y, then z, then x
const B=[];for(let y=0;y<NY;y++)for(let z=0;z<NZ;z++)for(let x=0;x<NX;x++){if(!O[I(x,y,z)])continue;let y1=y+1,z1=z+1,x1=x+1;const ok=(X0,X1,Y0,Y1,Z0,Z1)=>{for(let Y=Y0;Y<Y1;Y++)for(let Z=Z0;Z<Z1;Z++)for(let X=X0;X<X1;X++)if(!O[I(X,Y,Z)])return false;return true};
while(x1<NX&&ok(x1,x1+1,y,y1,z,z1))x1++;while(z1<NZ&&ok(x,x1,y,y1,z1,z1+1))z1++;while(y1<NY&&ok(x,x1,y1,y1+1,z,z1))y1++;
for(let Y=y;Y<y1;Y++)for(let Z=z;Z<z1;Z++)for(let X=x;X<x1;X++)O[I(X,Y,Z)]=0;B.push(x,y,z,x1-x,y1-y,z1-z)}
let map='';for(let z=0;z<NZ;z+=3){let s='';for(let x=0;x<NX;x++){s+=S[I(x,5,z)]==1?'.':full[I(x,5,z)]?'#':full[I(x,1,z)]?'-':full[I(x,15,z)]?"'":' '}map+=(Z0-z*C).toFixed(0).padStart(4)+' '+s+'\\n'}
return {B,map}})()`);
writeFileSync(process.argv[2], `/* The stone that is drawn, as blocks: [x, y, z, width, height, depth] in steps of 0.2 m from (-12, 0, ${Z_TOP}), z running into the vault.\n   Baked from the scenery by tools/solids.mjs; bake again when a room's fixed stone changes. */\nexport const SOLIDS = new Uint16Array([${r.B.join(',')}]);\n`);
console.log(r.B.length / 6, 'boxes'); console.log(r.map, g.errors); g.close();
