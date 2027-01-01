// ---------- what people do with their own hands: a feather on a wand, fish biscuits, the bowl. hand = what the mouse holds now
let hand=null;const FOOD=[],BITS=[],near=(o,p)=>Math.hypot(o.x-p.x,o.z-p.z);
const HANDS={wand:{name:"Feather wand",size:86},treat:{name:"Fish biscuit",size:40}};
const hearts3=(p,n)=>{for(let i=0;i<n;i++)HEARTS.push({x:p.X,z:p.Z,y:p.y+mix(58,82,Math.random()),s:mix(-24,24,Math.random()),b:mix(.7,1.05,Math.random()),t:-.12*i})};
const crumbs=(x,y,z,n,c,v=46)=>{for(let i=0;i<n;i++){const a=Math.random()*TAU,s=v*mix(.35,1,Math.random());BITS.push({x,y,z,vx:Math.sin(a)*s,vz:Math.cos(a)*s,vy:mix(50,120,Math.random()),r:mix(1.2,2.3,Math.random()),c:c[i%c.length],t:0})}};
function take(k,e){hand={k,x:0,y:0,z:0,vx:0,vy:0,vz:0,bites:3,on:false,fresh:true,held:true,face:0};canvas.classList.add("tool");HOLDING(true);aim(e);Object.assign(hand,{x:hand.tx,z:hand.tz,y:hand.k==="wand"?40:30})}
function away(){hand=null;canvas.classList.remove("tool");HOLDING(false)}
// The mouse shows where it hangs; on the floor that is a little in front of it

function aim(e){hand.px=e.clientX;hand.py=e.clientY;const [x,z]=onFloor(e.clientX,e.clientY+(hand.k==="wand"?17:30)*COS*S);hand.tx=x;hand.tz=z;hand.on=Math.hypot(x,z)<coast(Math.atan2(x,z))+14}
// Where a biscuit comes to lie: on the grass, not in a bed or under a tree
function drop(){const h=hand;let x=h.x,z=h.z;for(let k=0;k<8;k++){const r=Math.hypot(x,z),most=coast(Math.atan2(x,z))-58;if(r>most){x*=most/r;z*=most/r}for(const o of [...SOLID,...SPOTS]){const dx=x-o.x,dz=z-o.z,d=Math.hypot(dx,dz)||1,need=o.r+34;if(d<need){x+=dx/d*(need-d);z+=dz/d*(need-d)}}}
  const free=(a,b)=>[0,.3,-.3,.6,-.6].some(k=>stands(...table({x:a,z:b},k,35)));if(!free(x,z))for(let k=1;k<90;k++){const a=k*2.4,q=13*Math.sqrt(k),u=x+q*Math.sin(a),v=z+q*Math.cos(a);if(free(u,v)&&Math.hypot(u,v)<coast(Math.atan2(u,v))-50&&[...SOLID,...SPOTS].every(o=>Math.hypot(u-o.x,v-o.z)>o.r+12)){x=u;z=v;break}}
  if(FOOD.length>5)FOOD.shift();FOOD.push({k:"treat",x:h.x,z:h.z,gx:x,gz:z,y:h.y,vy:0,v:0,bites:3,face:h.face})}
function throws(dt){
  if(hand){const h=hand;if(h.k==="wand"){const gy=17+3*Math.sin(performance.now()/420);for(const [q,v,g,k] of [["x","vx",h.tx,95],["y","vy",gy,70],["z","vz",h.tz,95]]){h[v]+=((g-h[q])*k-h[v]*8.5)*dt;h[q]+=h[v]*dt}if(h.y<9){h.y=9;h.vy=Math.abs(h.vy)*.4}}
    else{const k=1-Math.exp(-dt/.05),ox=h.x,oz=h.z;h.x+=(h.tx-h.x)*k;h.z+=(h.tz-h.z)*k;h.y=30;h.v=clamp(3-h.bites,0,2);h.quick=mix(h.quick||0,Math.hypot(h.x-ox,h.z-oz)/dt,.2);if(h.bites<=0&&(h.again=(h.again||0)+dt)>.9)Object.assign(h,{bites:3,again:0,by:null})}}
  for(const f of FOOD)if(f.y>0||f.vy){f.vy-=520*dt;f.y+=f.vy*dt;f.x+=(f.gx-f.x)*(1-Math.exp(-dt/.09));f.z+=(f.gz-f.z)*(1-Math.exp(-dt/.09));if(f.y<=0){f.y=0;f.vy=f.vy<-60?-f.vy*.32:0;if(!f.vy){f.x=f.gx;f.z=f.gz}}}
  for(const o of ITEMS)if(o.k==="bowl"&&o.pour>0){o.pour-=dt;o.food=Math.min(1,o.food+dt*1.25);if(Math.random()<dt*42)BITS.push({x:o.x+mix(-9,9,Math.random()),y:74,z:o.z+mix(-9,9,Math.random()),vx:0,vy:-60,vz:0,r:2.6,c:Math.random()<.7?"#E9AE64":"#D27E57",t:0,low:12});if(o.pour<=0)for(const p of pets)p.hungry=-1}
  for(let i=BITS.length;i--;){const b=BITS[i];b.t+=dt;b.vy-=420*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.z+=b.vz*dt;if(b.y<(b.low||1)&&b.vy<0){if(b.low){BITS.splice(i,1);continue}b.y=1;b.vy*=-.3;b.vx*=.4;b.vz*=.4}if(b.t>1.1)BITS.splice(i,1)}}
const lively=()=>!!hand||BITS.length>0||FOOD.some(f=>f.y>0)||ITEMS.some(o=>o.pour>0)||pets.some(p=>p.eating||p.mouth>.01);

// ---- how the animals take it. seek = it walks there; true once it is as near as gap
function seek(p,x,z,gap){const dx=x-p.x,dz=z-p.z,far=Math.hypot(dx,dz)||1;if(far<=gap){p.way=[];p.v=0;return true}
  if(p.look<=0||!p.way.length){p.look=.3;const from=lying(p),k=clamp((far-gap+3)/far,0,1),to=[p.x+dx*k,p.z+dz*k];p.goal=null;p.since=0;p.way=from?[gate(from),...route(p,...gate(from),...to)]:far<gap+60?[to]:route(p,p.x,p.z,...to)}return false}
const rests=(p,s)=>{p.way=[];p.v=0;p.rush=0;p.goal=p.then=null;p.toHome=false;p.left=s};
// Standing still they turn to us, so they come to the food from the side from which they then look at it.
const table=(f,k,gap)=>{const y=-.92-turn+k;return [f.x-Math.sin(y)*gap,f.z-Math.cos(y)*gap]},gapOf=f=>f===hand?45:f.k==="bowl"?47:35;
// Something stands in the way: this one leaves it alone for a while
const cannot=(p,f)=>{(f.not=f.not||new Set()).add(p);setTimeout(()=>f.not&&f.not.delete(p),30000)};
function feeds(p,dt){p.hungry-=dt;p.look-=dt;let f=p.food;const over=s=>{stopFeed(p);f=null;rests(p,s)};
  if(f&&(!(f===hand?hand.on&&f.bites>0:f.k==="bowl"?ITEMS.includes(f)&&!f.out&&f!==held&&f.food>.04:FOOD.includes(f))||f.by&&f.by!==p))over(mix(4,9,Math.random()));
  if(!f){if(p.acts||p.shake>0||(p.then&&p.then.k==="call"))return false;const all=[...FOOD.filter(o=>!o.by&&!(o.not&&o.not.has(p))),...(hand&&hand.k==="treat"&&hand.on&&hand.bites>0&&!hand.by?[hand]:[]),...(p.hungry<0?ITEMS.filter(o=>o.k==="bowl"&&!o.out&&o!==held&&o.food>.04&&!o.by&&!(o.not&&o.not.has(p))):[])];
    if(!all.length)return false;f=p.food=all.reduce((a,b)=>near(b,p)<near(a,p)?b:a);p.notice=.15+.35*Math.random();p.settle=p.tries=0;p.eating=0;stopActs(p);p.then=p.play=p.hunt=null;const pickSide=o=>[0,.3,-.3,.6,-.6,.9,-.9,1.3,-1.3,1.8,-1.8,2.5,-2.5,Math.PI].find(k=>stands(...table(o,k,gapOf(o))));p.side0=pickSide(f);if(p.side0===undefined){if(f===hand)p.side0=0;else{cannot(p,f);p.food=null;return false}}}
  if((p.notice-=dt)>0){p.way=[];p.v=0;return true}
  const bowl=f.k==="bowl",inHand=f===hand;if(inHand&&!stands(...table(f,p.side0,gapOf(f)))){const alt=[0,.3,-.3,.6,-.6,.9,-.9,1.3,-1.3,1.8,-1.8,2.5,-2.5,Math.PI].find(k=>stands(...table(f,k,gapOf(f))));if(alt!==undefined)p.side0=alt}
  let [tx,tz]=table(f,p.side0,gapOf(f));if(inHand){const tr=Math.hypot(tx,tz),tm=coast(Math.atan2(tx,tz))-50;if(tr>tm&&tr>0){tx*=tm/tr;tz*=tm/tr}}const d=Math.hypot(tx-p.x,tz-p.z);
  if(!p.eating){p.rush=p.fast*p.k.hurry;if(inHand&&hand.quick>20)p.tries=0;if((p.tries+=dt)>13){if(!inHand)cannot(p,f);over(1);return false}
    if(d>(p.settle?16:8)){p.settle=0;if(!seek(p,tx,tz,5)){if(p.way.length)wander(p,dt);return true}}
    p.way=[];p.v=0;p.settle+=dt;const a=p.yaw+.92+turn,off=Math.abs(Math.atan2(Math.sin(a),Math.cos(a)));if(off>.45&&p.settle<1.8||p.settle<.12||inHand&&hand.quick>70)return true;
    p.eating=.001;p.bite=.5;p.meals=6;f.by=p;p.rush=0}
  if(d>30){p.eating=0;p.settle=0;f.by=null;return true}                            // it was taken away
  p.eating+=dt;p.low=(inHand?-.30:bowl?.62:1)*(.86+.14*Math.sin(p.eating*13));
  if((p.bite-=dt)<0){p.bite=.62;const mx=mix(p.X,f.x,.7),mz=mix(p.Z,f.z,.7);crumbs(mx,inHand?30:bowl?14:5,mz,5,["#E9AE64","#F9CF93","#CF8C45"]);
    if(bowl)f.food=Math.max(0,f.food-.07);else{f.bites--;f.v=clamp(3-f.bites,0,2)}
    if(bowl?--p.meals<=0||f.food<=.04:f.bites<=0){if(!bowl&&!inHand)FOOD.splice(FOOD.indexOf(f),1);if(bowl)p.hungry=mix(55,100,Math.random());over(mix(5,12,Math.random()));hearts3(p,3)}}
  return true}
// The feather: most hunt it wherever it is; a lazy one only when it comes near, and it has soon had enough.
function hunts(p,dt){const L=hand&&hand.k==="wand"&&hand.on?hand:null;p.tired=Math.max(0,(p.tired||0)-dt);
  if(!L||p.tired){if(p.hunt){p.hunt=null;rests(p,mix(4,9,Math.random()))}return false}
  const far=near(L,p);if(!p.hunt){if(p.k.lazy&&far>p.k.lazy.sees[lying(p)?0:1])return false;p.hunt={t:0,wait:.25+p.k.slow,hits:0};stopActs(p);p.play=p.then=null}
  const h=p.hunt;h.t+=dt;if((h.wait-=dt)>0)return true;if(p.k.lazy&&h.hits>=p.k.lazy.tires){p.tired=22;p.hunt=null;hearts3(p,1);rests(p,1);return false}
  p.rush=p.fast*clamp(far/110,.45,1);
  if(seek(p,L.x,L.z,44)){wasm.touch(p.i,p.k.heavy?(h.hits%3===2?2:h.hits%2):Math.random()*3|0);h.hits++;h.hit=.13;h.wait=mix(.5,1+p.k.slow,Math.random());setTimeout(()=>{if(hand!==L)return;const a=p.yaw+mix(-.7,.7,Math.random());L.vx+=Math.sin(a)*330;L.vz+=Math.cos(a)*330;L.vy+=170;crumbs(L.x,L.y,L.z,4,["#FFE59A","#FFFFFF"],80)},130)}
  else if(p.way.length)wander(p,dt);return true}

// ---- how it looks
function toys(t,list){const d=o=>spun(o.x,o.z)[1];
  for(const f of FOOD){const o={...f,y:f.y+3.4,big:1.15,up:0},flat=mul(RX(-Math.PI/2),RZ(.4));model(o,t,0,true,flat);list.push({d:d(f),draw:()=>model(o,t,0,false,flat)})}
  for(const b of BITS)list.push({d:d(b)+4,draw:()=>{const p=at(b.x,b.y,b.z),r=b.r*(1-soft(.8,1.1,b.t));egg(p[0],p[1],r+.7,r+.7,"#8A5426");egg(p[0],p[1],r,r*.9,b.c)}});
  if(!hand)return;const h=hand;
  if(h.k==="treat"){if(h.bites>0){const o={...h,big:1.2*soft(0,.2,h.again||1),up:0},w=mul(RY(-turn-.35+.25*Math.sin(t*2)),RZ(.12*Math.sin(t*3)));if(h.on)model(o,t,0,true,w);list.push({d:h.on?d(h)+30:1e6,draw:()=>model(o,t,0,false,w)})}return}
  const u=h.vx*Math.cos(turn)+h.vz*Math.sin(turn),o={...h,k:"lure",big:1.1,up:0},w=mul(RY(-turn),RZ(clamp(-u*.0035,-1,1)));if(h.on)model(o,t,0,true,w);list.push({d:h.on?d(h)+6:1e6,draw:()=>model(o,t,0,false,w)});
  // the string, the stick and the grip: they come from the lower right, like in a hand
  list.push({d:1e7,draw:()=>{const a=at(h.x,h.y+5,h.z),q=[h.px+44*S,h.py-bob-96*S],g=[h.px+118*S,h.py-bob+4*S],sag=26*S,pts=Array.from({length:15},(_,i)=>{const k=i/14;return [mix(a[0],q[0],k),mix(a[1],q[1],k)+sag*Math.sin(Math.PI*k)*.5]}),bend=k=>[mix(q[0],g[0],k)+9*S*Math.sin(Math.PI*k),mix(q[1],g[1],k)-5*S*Math.sin(Math.PI*k)];
    for(let i=0;i<14;i++)bar(pts[i],pts[i+1],1.3,"#4B455F");for(const [w0,c] of [[5.2,"#5B3B2C"],[2.6,"#CB9C74"]])for(let i=0;i<10;i++)bar(bend(i/10),bend((i+1)/10),w0,c);
    const e=bend(.72);for(const [w0,c] of [[10.6,"#9A5670"],[7.4,"#F3B6C5"]])bar(e,g,w0,c);egg(q[0],q[1],3.4,3.4,"#94602A");egg(q[0],q[1],2,2,"#F8CB62")}})}
