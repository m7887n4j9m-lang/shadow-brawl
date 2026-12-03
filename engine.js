'use strict';
const C={BOTS:9,W:1200,H:1900,R:22,SPD:210,HP:1000,AMMO:3,RELOAD:1.35,BSPD:540,DMG:260,RANGE:420,REVEAL:55,GAS_DMG:90};
const NAMES=['ShadowFox','KiberVolk','NightRaven','ZeroCool','Vortex_99','DarkByte','Nyx','Ghost_7','Reaper'];
const PERS={hunter:{spd:.95,near:120,far:200,cd:.55,err:.12},sniper:{spd:.75,near:260,far:340,cd:.9,err:.03},camper:{spd:.8,near:150,far:240,cd:.7,err:.06,bush:1},coward:{spd:1,near:300,far:380,cd:.8,err:.1,loot:1},flanker:{spd:1.05,near:140,far:230,cd:.6,err:.08}};
const PK=Object.keys(PERS);
const MAP_COST=[0,0,100,150,200,300,400,500,650,800];
function rnd(seed){let a=seed;return()=>{a=(a*1664525+1013904223)%4294967296;return a/4294967296}}
function quad(seed,nw,nb,ws,bs){const R=rnd(seed),W=C.W,H=C.H,hw=W/2,hh=H/2,walls=[],bushes=[],all=[];let tries=0;
const put=(n,z,arr)=>{while(n>0&&tries++<4000){const w=z[0]+R()*z[1],h=z[2]+R()*z[3],x=R()*hw,y=R()*hh;
if(x>40&&y>40&&x+w<hw-40&&y+h<hh-40&&!(x<280&&y<280)&&!all.some(o=>x<o.x+o.w+50&&x+w+50>o.x&&y<o.y+o.h+50&&y+h+50>o.y)){const o={x,y,w,h};all.push(o);arr.push(o);n--}}};
put(nw,ws,walls);put(nb,bs,bushes);
const mir=a=>{const o=[];for(const q of a){o.push({x:q.x,y:q.y,w:q.w,h:q.h},{x:W-q.x-q.w,y:q.y,w:q.w,h:q.h},{x:q.x,y:H-q.y-q.h,w:q.w,h:q.h},{x:W-q.x-q.w,y:H-q.y-q.h,w:q.w,h:q.h})}return o};
const cw=mir(walls);cw.push({x:hw-40,y:hh-30,w:80,h:60});
return{w:cw,b:mir(bushes).map((b,i)=>({...b,id:i+1}))}}
const MD=[
['Теневая арена','#0b0d14','#151926','#3b82f6','rgba(88,28,135,.36)','rgba(139,92,246,.55)',11,6,4,[60,60,40,50],[80,90,100,120]],
['Неоновый лабиринт','#0a0d12','#12202a','#06b6d4','rgba(6,182,212,.18)','rgba(34,211,238,.5)',23,9,3,[110,70,30,20],[70,60,70,60]],
['Лес теней','#0a100d','#122018','#10b981','rgba(16,185,129,.2)','rgba(52,211,153,.5)',37,3,9,[50,30,50,30],[90,60,90,80]],
['Багровая пустошь','#140a0d','#26121a','#ef4444','rgba(239,68,68,.15)','rgba(248,113,113,.5)',41,8,5,[70,60,50,40],[80,70,90,70]],
['Ледяные пики','#0a1018','#122436','#7dd3fc','rgba(125,211,252,.15)','rgba(186,230,253,.5)',53,10,3,[40,40,70,50],[70,50,70,50]],
['Золотые пески','#14110a','#262012','#f59e0b','rgba(245,158,11,.14)','rgba(251,191,36,.5)',67,5,6,[80,70,40,30],[90,80,80,70]],
['Токсичные болота','#0c120a','#1a2612','#84cc16','rgba(132,204,22,.15)','rgba(163,230,53,.5)',71,4,8,[50,50,50,50],[80,90,80,90]],
['Космический порт','#0a0a14','#161630','#a78bfa','rgba(167,139,250,.15)','rgba(196,181,253,.5)',83,12,4,[50,70,30,30],[70,60,70,60]],
['Вулкан','#160a06','#2a140c','#fb923c','rgba(251,146,60,.14)','rgba(253,186,116,.5)',97,9,5,[60,70,60,60],[80,80,80,80]],
['Тёмный лес','#06100e','#0e2420','#2dd4bf','rgba(45,212,191,.16)','rgba(94,234,212,.5)',101,5,10,[60,40,60,40],[100,80,100,90]]];
const MAPS=MD.map((d,i)=>({n:d[0],f:d[1],g:d[2],a:d[3],bf:d[4],bs:d[5],cost:MAP_COST[i],gen(){return this._c||(this._c=quad(d[6],d[7],d[8],d[9],d[10]))},w(){return this.gen().w},b(){return this.gen().b},
s(){const n=C.BOTS+1,o=Math.random()*6.28,W=C.W,H=C.H;return Array.from({length:n},(_,k)=>[W/2+Math.cos(o+k/n*6.28)*W*.38,H/2+Math.sin(o+k/n*6.28)*H*.4])}}));

function makeRoom(curMap){
let cd0=3.4,ents=[],bul=[],walls=[],bushes=[],orbs=[],parts=[],texts=[],T=0,shake=0,TH;
const P={alive:1,bush:null,rev:0,kills:0,sup:0,id:'-'},events=[];
const hap=()=>{},$=()=>new Proxy(function(){},{get:()=>$(),set:()=>true,apply:()=>$()});
const feed=t=>events.push(t),burst=()=>{};
function mapInit(){TH=MAPS[curMap];walls=TH.w();bushes=TH.b()}
function fighter(id,name,x,y,skin,bot){return{id,name,x,y,r:C.R,a:-Math.PI/2,hp:C.HP,max:C.HP,ammo:C.AMMO,rl:0,skin,bot,alive:1,kills:0,bush:null,rev:0,dx:0,dy:0,dt:0,cd:0,sup:0}}
function bushAt(x,y){for(const b of bushes)if(x>=b.x-10&&x<=b.x+b.w+10&&y>=b.y-10&&y<=b.y+b.h+10)return b.id;return null}
function sees(o,t){if(o.id===t.id)return true;if(!t.alive)return false;if(t.bush===null||t.rev>0)return true;return o.bush!==null&&o.bush===t.bush&&Math.hypot(o.x-t.x,o.y-t.y)<=60}
function wallHit(x,y){if(x<0||x>C.W||y<0||y>C.H)return true;for(const w of walls)if(x>=w.x&&x<=w.x+w.w&&y>=w.y&&y<=w.y+w.h)return true;return false}
function collide(e){e.x=Math.max(e.r,Math.min(C.W-e.r,e.x));e.y=Math.max(e.r,Math.min(C.H-e.r,e.y));
for(const w of walls){const cx=Math.max(w.x,Math.min(e.x,w.x+w.w)),cy=Math.max(w.y,Math.min(e.y,w.y+w.h));const dx=e.x-cx,dy=e.y-cy,d2=dx*dx+dy*dy;
if(d2<e.r*e.r){const d=Math.sqrt(d2)||.001,o=e.r-d;e.x+=dx/d*o;e.y+=dy/d*o}}}
function gasR(){return T<10?1150:Math.max(110,1150-(T-10)*13)}
function hurt(t,amt,ownerId){if(t===P&&ownerId)hap('i','soft');
t.hp-=amt;t.rev=1.2;texts.push({x:t.x,y:t.y-30,v:'-'+Math.round(amt),l:.8});
if(t.hp<=0&&t.alive){t.hp=0;t.alive=0;burst(t.x,t.y,t.skin.bl,24);orbs.push({x:t.x,y:t.y});
const k=ents.find(e=>e.id===ownerId);if(k){k.kills++;feed(k.name+' ➜ '+t.name);if(k===P){shake=8;hap('i','medium')}}else feed(t.name+' погиб в тумане')}}
function nearest(s){let n=null,m=C.RANGE*1.15;for(const o of ents){if(o.id===s.id||!o.alive||!sees(s,o))continue;const d=Math.hypot(o.x-s.x,o.y-s.y);if(d<m){m=d;n=o}}return n}
function shoot(s,dmg,ang,col){bul.push({o:s.id,x:s.x+Math.cos(ang)*(s.r+8),y:s.y+Math.sin(ang)*(s.r+8),vx:Math.cos(ang)*C.BSPD,vy:Math.sin(ang)*C.BSPD,tr:0,d:dmg,c:col})}
function fire(s){if(cd0>0||!s.alive||s.ammo<1)return;s.ammo--;if(!s.bot)hap('i','light');s.rev=1.4;const n=nearest(s);if(n)s.a=Math.atan2(n.y-s.y,n.x-s.x);
if(s.bot&&s.p)s.a+=(Math.random()-.5)*2*s.p.err;shoot(s,Math.round(C.DMG*(s.boost?1.15:1)),s.a,s.skin.bl)}
function superShot(s){if(cd0>0||!s.alive||s.sup<1)return;s.sup=0;s.rev=1.6;hap('i','heavy');const n=nearest(s);if(n)s.a=Math.atan2(n.y-s.y,n.x-s.x);
for(let i=-2;i<=2;i++)shoot(s,200,s.a+i*.16,'#f0abfc');shake=6}
function ai(b,dt){b.dt-=dt;b.cd-=dt;
const g=gasR(),gd=Math.hypot(b.x-C.W/2,b.y-C.H/2);const tg2=nearest(b);let force=false;
if(gd>g-60){const a=Math.atan2(C.H/2-b.y,C.W/2-b.x);b.dx=Math.cos(a);b.dy=Math.sin(a);force=true}
else if(tg2){const d=Math.hypot(tg2.x-b.x,tg2.y-b.y),a=Math.atan2(tg2.y-b.y,tg2.x-b.x);b.a=a;
if(d>b.p.far){b.dx=Math.cos(a);b.dy=Math.sin(a)}else if(d<b.p.near){b.dx=-Math.cos(a);b.dy=-Math.sin(a)}else{b.dx=-Math.sin(a)*.7*b.sg;b.dy=Math.cos(a)*.7*b.sg}
if(b.cd<=0&&b.ammo>=1&&d<=C.RANGE){fire(b);b.cd=b.p.cd+Math.random()*.4}}
else if(b.dt<=0){b.dt=1.4+Math.random()*1.5;let tx,ty;
if(orbs.length&&b.hp<b.max*(b.p.loot?.9:.6)){const o=orbs[0];tx=o.x;ty=o.y}else if(Math.random()<(b.p.bush?.95:.55)){const q=bushes[Math.floor(Math.random()*bushes.length)];tx=q.x+q.w/2;ty=q.y+q.h/2}else{tx=b.x+Math.random()*200-100;ty=b.y+Math.random()*200-100}
const a=Math.atan2(ty-b.y,tx-b.x);b.dx=Math.cos(a);b.dy=Math.sin(a)}
if(wallHit(b.x+b.dx*42,b.y+b.dy*42)){const px=-b.dy;b.dy=b.dx;b.dx=px}
b.x+=b.dx*C.SPD*b.p.spd*dt;b.y+=b.dy*C.SPD*b.p.spd*dt;
if(!tg2&&!force&&Math.hypot(b.dx,b.dy)>.1)b.a=Math.atan2(b.dy,b.dx)}
function update(dt){
if(cd0>0){cd0-=dt;return}
T+=dt;const g=gasR();
for(const e of ents){if(!e.alive)continue;
if(e.ammo<C.AMMO){e.rl+=dt;if(e.rl>=C.RELOAD){e.ammo++;e.rl=0}}
if(e.rev>0)e.rev=Math.max(0,e.rev-dt);
if(!e.bot){const I=e.inp||{mx:0,my:0};let mx=I.mx,my=I.my;const k={};
if(k.KeyW||k.ArrowUp)my--;if(k.KeyS||k.ArrowDown)my++;if(k.KeyA||k.ArrowLeft)mx--;if(k.KeyD||k.ArrowRight)mx++;
const l=Math.hypot(mx,my);if(l>.05){const nx=mx/Math.max(1,l),ny=my/Math.max(1,l);e.x+=nx*C.SPD*(e.speed?1.08:1)*dt;e.y+=ny*C.SPD*(e.speed?1.08:1)*dt;e.a=Math.atan2(ny,nx)}}
else ai(e,dt);
collide(e);e.bush=bushAt(e.x,e.y);
if(Math.hypot(e.x-C.W/2,e.y-C.H/2)>g){hurt(e,C.GAS_DMG*dt,null);e.rev=0}
for(let i=orbs.length-1;i>=0;i--){const o=orbs[i];if(Math.hypot(o.x-e.x,o.y-e.y)<e.r+12&&e.hp<e.max){e.hp=Math.min(e.max,e.hp+300);orbs.splice(i,1);texts.push({x:e.x,y:e.y-30,v:'+300',l:.8,g:1})}}}
$('bushHud').style.display=(P.bush!==null&&P.rev<=0&&P.alive)?'block':'none';
for(let i=bul.length-1;i>=0;i--){const b=bul[i];const sx=b.vx*dt,sy=b.vy*dt;b.x+=sx;b.y+=sy;b.tr+=Math.hypot(sx,sy);
if(b.tr>=C.RANGE||wallHit(b.x,b.y)){burst(b.x,b.y,b.c,4);bul.splice(i,1);continue}
for(const t of ents){if(!t.alive||t.id===b.o)continue;if(Math.hypot(t.x-b.x,t.y-b.y)<=t.r+6){
hurt(t,b.d,b.o);{const ow=ents.find(x=>x.id===b.o);if(ow&&!ow.bot)ow.sup=Math.min(1,ow.sup+.18)}burst(b.x,b.y,b.c,6);bul.splice(i,1);break}}}
for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.l-=dt;if(p.l<=0)parts.splice(i,1)}
for(let i=texts.length-1;i>=0;i--){const t=texts[i];t.y-=30*dt;t.l-=dt;if(t.l<=0)texts.splice(i,1)}
if(shake>0)shake=Math.max(0,shake-30*dt);
}

function setup(humans){const W=C.W,H=C.H;
const sp=MAPS[curMap].s().map(p=>[p[0]+Math.random()*60-30,p[1]+Math.random()*60-30]);for(let i=sp.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[sp[i],sp[j]]=[sp[j],sp[i]]}
humans.forEach((h,i)=>{const f=fighter(h.id,h.name,sp[i][0],sp[i][1],{bl:h.skin,idx:h.skin},false);f.boost=h.boost;f.speed=h.speed;if(h.armor)f.hp=f.max=Math.round(C.HP*1.1);f.inp={mx:0,my:0};ents.push(f)});
for(let i=humans.length;i<=C.BOTS;i++){const q=sp[i%sp.length],si=Math.floor(Math.random()*20);ents.push(fighter('b'+i,NAMES[i%NAMES.length],q[0],q[1],{bl:si,idx:si},true))}
ents.filter(e=>e.bot).forEach((e,i)=>{e.p=PERS[PK[(i+Math.floor(Math.random()*5))%5]];e.sg=Math.random()<.5?1:-1});
[[W/2-150,H/2-300],[W/2+150,H/2+300],[250,H/2],[W-250,H/2]].forEach(o=>orbs.push({x:o[0],y:o[1]}));mapInit()}
function toBot(f){f.bot=true;f.p=PERS[PK[Math.floor(Math.random()*5)]];f.sg=1;delete f.inp}
return{setup,update,toBot,fire,superShot,sees,events,ents:()=>ents,bul:()=>bul,orbs:()=>orbs,T:()=>T,cd:()=>cd0};
}
module.exports={makeRoom,C,MAPS,PERS,PK};
