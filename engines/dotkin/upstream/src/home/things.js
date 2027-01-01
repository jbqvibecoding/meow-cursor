// ---------- the things people decorate and play with: real round shapes in flat tones, so they turn as the animals do.
// A shape = points p and triangles t. x to the right, y up, z toward the side one walks in from; an animal is about 95 tall.
const {PAL,MATS,SHAPES,VERTS,IDS,chain,mul,Shift,Size,RX,RY,RZ}=(()=>{
const PAL={card:"#7A5432 #C39461 #DDB27D #F0D2A8",inner:"#7A5432 #8A6139 #A67848 #B98B59",wood:"#5B3B2C #8C5F43 #AD7A54 #CB9C74",rope:"#94744A #CDB083 #E8D5AC #F7EACD",cream:"#8F7D70 #E2D2BE #FBF2E2 #FFFFFF",
  pink:"#9A5670 #DB8FA6 #F3B6C5 #FDD9E1",rose:"#8E3540 #D9666A #F08E84 #FBB9A8",mint:"#3F7466 #86C3AC #B0DFC9 #D5F1E3",lilac:"#4E4478 #8E80C4 #B5A8E6 #D8CFF7",night:"#17142C #2F2852 #4A3F75 #675A9A",gold:"#94602A #E8A544 #F8CB62 #FFE59A",
  stone:"#565066 #8F899F #B7B1C2 #D8D4DE",slate:"#4A4C62 #7C809A #A3A8BE #C8CCDA",leaf:"#2F6B45 #529A55 #6BB05C #98D374",clay:"#7D4030 #B4603F #D27E57 #E9A17A",red:"#8A2F35 #CF4B4B #EC6F62 #F99C86",sky:"#3E6E8C #7FB4D2 #A9D3E8 #D3EBF5",
  iron:"#2E2A3F #4B455F #655E7C #847D9A",fish:"#A4502B #E77A3E #F59A58 #FFC592",cookie:"#8A5426 #CF8C45 #E9AE64 #F9CF93",
  // without a line of their own: things painted on others
  cord:"-#4B455F #4B455F #4B455F #5C5573",ink:"-#4A3B3F #4A3B3F #4A3B3F #4A3B3F",blush:"-#F2A3A6 #F2A3A6 #F2A3A6 #F2A3A6",print:"-#B78550 #B07E4A #B78550 #C4935E",dots:"-#FFF3E0 #EAD6C2 #FFF3E0 #FFFFFF",soil:"-#6E4A3F #5C3C33 #6E4A3F #7D5748",rosy:"-#EFA0AE #E794A6 #F2A9B7 #F9C4CD",hem:"-#FFF3E0 #EBDCC8 #FFF6E8 #FFFFFF",pale:"-#FBF2E2 #E2D2BE #FBF2E2 #FFFFFF",
  water:"#3F7F9B #63ABC6 #74B9CE #74B9CE",wave:"-#8CCBDD #8CCBDD #8CCBDD #8CCBDD",foam:"-#CDEBF2 #CDEBF2 #CDEBF2 #CDEBF2",flameA:"#B5452F #F0703F #F0703F #F0703F",flameB:"-#FBA445 #FBA445 #FBA445 #FBA445",flameC:"-#FFE08A #FFE08A #FFE08A #FFE08A",
  twine:"#B45560 #E17B78 #F6A294 #FCC4B4",ribs:"-#E0A548 #D3923B #E0A548 #EDBB63",sleep:"-#8A6C3C #8A6C3C #8A6C3C #8A6C3C",spike:"-#EAF6D2 #CFE6B4 #EAF6D2 #FFFFFF"};
const MATS=Object.keys(PAL),PI=Math.PI,pw=(x,e)=>Math.sign(x)*Math.pow(Math.abs(x),e);
const map=(g,f)=>({p:g.p.map(q=>f(q[0],q[1],q[2])),t:g.t}),move=(g,x,y,z)=>map(g,(a,b,c)=>[a+x,b+y,c+z]),scale=(g,x,y=x,z=x)=>map(g,(a,b,c)=>[a*x,b*y,c*z]);
const rotX=(g,w)=>{const c=Math.cos(w),s=Math.sin(w);return map(g,(x,y,z)=>[x,y*c-z*s,y*s+z*c])},rotY=(g,w)=>{const c=Math.cos(w),s=Math.sin(w);return map(g,(x,y,z)=>[x*c+z*s,y,z*c-x*s])},rotZ=(g,w)=>{const c=Math.cos(w),s=Math.sin(w);return map(g,(x,y,z)=>[x*c-y*s,x*s+y*c,z])};
const both=(...gs)=>{const p=[],t=[];for(const g of gs){const n=p.length;p.push(...g.p);for(const a of g.t)t.push([a[0]+n,a[1]+n,a[2]+n,a[3],a[4]])}return {p,t}};
// any skin: f(u, v) gives the points, loops close it
function skin(nu,nv,f,loopU=true,loopV=false){const p=[],t=[],a=loopU?nu:nu+1,b=loopV?nv:nv+1;for(let j=0;j<b;j++)for(let i=0;i<a;i++)p.push(f(i/nu,j/nv,i,j));
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const A=j*a+i,B=j*a+(i+1)%a,C=((j+1)%b)*a+(i+1)%a,E=((j+1)%b)*a+i;t.push([A,B,C,i,j],[A,C,E,i,j])}return {p,t}}
const ball=(a,b=a,c=a,n=14)=>skin(Math.round(n*1.6),n,(u,v)=>{const s=Math.sin(PI*v);return [a*s*Math.sin(TAU*u),-b*Math.cos(PI*v),c*s*Math.cos(TAU*u)]});
const curve=(pts,k=5,round=false)=>{const out=[],n=pts.length,P=i=>round?pts[(i+n)%n]:pts[clamp(i,0,n-1)];for(let i=0;i<(round?n:n-1);i++)for(let j=0;j<k;j++){const f=j/k,[q,r,u,v]=[P(i-1),P(i),P(i+1),P(i+2)];out.push(r.map((_,m)=>.5*(2*r[m]+(u[m]-q[m])*f+(2*q[m]-5*r[m]+4*u[m]-v[m])*f*f+(3*r[m]-q[m]-3*u[m]+v[m])*f*f*f)))}if(!round)out.push(pts[n-1]);return out};
const lathe=(pts,n=30,k=4)=>{const c=k>1?curve(pts,k):pts;return skin(n,c.length-1,(u,v,i,j)=>[Math.max(0,c[j][0])*Math.sin(TAU*u),c[j][1],Math.max(0,c[j][0])*Math.cos(TAU*u)])};
const arc=(x,y,r,a,b,n=4)=>Array.from({length:n+1},(_,i)=>[x+r*Math.cos(mix(a,b,i/n)),y+r*Math.sin(mix(a,b,i/n))]);
const drum=(r,h,e=2,n=34)=>lathe([[0,0],...arc(r-e,e,e,-PI/2,0),...arc(r-e,h-e,e,0,PI/2),[0,h]],n,1);
// a box with round edges: half sizes, and how round
function rbox(w,h,d,r,k=3){const L=[];for(let q=0;q<4;q++)for(let i=0;i<=k;i++)L.push([(q+i/k)*PI/2,q]);const V=[null];for(const s of [-1,1])for(let i=0;i<=k;i++)V.push([s<0?-PI/2+i/k*PI/2:i/k*PI/2,s]);V.push(null);
  return skin(L.length,V.length-1,(u,v,i,j)=>{const m=V[j],[a,q]=L[i%L.length];if(!m)return [0,j?h:-h,0];const c=Math.cos(m[0])*r;return [(q<2?1:-1)*(w-r)+c*Math.sin(a),m[1]*(h-r)+r*Math.sin(m[0]),(q===0||q===3?1:-1)*(d-r)+c*Math.cos(a)]})}
// a cushion: e = how square seen from above, f = how flat its sides are
const puff=(w,h,d,e=.5,f=.6,n=16)=>skin(n*2,n,(u,v)=>{const a=TAU*(u+.5/n/2),b=PI*(v-.5);return [w*pw(Math.cos(b),f)*pw(Math.sin(a),e),h*pw(Math.sin(b),f),d*pw(Math.cos(b),f)*pw(Math.cos(a),e)]});
function tube(pts,r,o={}){const c=o.k===1?pts:curve(pts,o.k||5,o.round),n=o.n||9,L=c.length,R=typeof r==="function"?r:()=>r,at=[];let side=[0,0,1];
  for(let i=0;i<L;i++){const a=c[o.round?(i+L-1)%L:Math.max(0,i-1)],b=c[o.round?(i+1)%L:Math.min(L-1,i+1)],t=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l=Math.hypot(...t)||1;for(let k=0;k<3;k++)t[k]/=l;let d=side[0]*t[0]+side[1]*t[1]+side[2]*t[2];if(Math.abs(d)>.95){side=Math.abs(t[1])<.9?[0,1,0]:[1,0,0];d=side[0]*t[0]+side[1]*t[1]+side[2]*t[2]}side=side.map((x,k)=>x-d*t[k]);const m=Math.hypot(...side);side=side.map(x=>x/m);at.push({c:c[i],t,s:side,q:[t[1]*side[2]-t[2]*side[1],t[2]*side[0]-t[0]*side[2],t[0]*side[1]-t[1]*side[0]],r:R(o.round?i/L:i/(L-1))})}
  if(o.round)return skin(L,n,(u,v,i)=>{const e=at[i%L],x=e.r*Math.cos(TAU*v),y=e.r*Math.sin(TAU*v);return e.c.map((m,k)=>m+x*e.s[k]+y*e.q[k])},true,true);
  const rows=[];for(const f of [1,.8,.45])rows.push([at[0],-Math.sqrt(1-(1-f)**2),Math.sqrt(1-f*f)]);for(const e of at)rows.push([e,0,1]);for(const f of [.45,.8,1])rows.push([at[L-1],Math.sqrt(1-(1-f)**2),Math.sqrt(1-f*f)]);
  return skin(n,rows.length-1,(u,v,i,j)=>{const [e,a,b]=rows[j],x=e.r*b*Math.cos(TAU*u),y=e.r*b*Math.sin(TAU*u);return e.c.map((m,k)=>m+e.t[k]*a*e.r+x*e.s[k]+y*e.q[k])})}
const hoop=(R,r,n=34,m=8)=>skin(n,m,(u,v)=>{const q=R+r*Math.cos(TAU*v);return [q*Math.sin(TAU*u),r*Math.sin(TAU*v),q*Math.cos(TAU*u)]},true,true);
// a band of cloth along a way in (z, y): half width, half thickness
const cloth=(way,w,h)=>{const c=curve(way,5),L=c.length;return skin(20,L+1,(u,v,i,j)=>{const k=clamp(j-1,0,L-1),a=c[Math.max(0,k-1)],b=c[Math.min(L-1,k+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,z=(b[0]-a[0])/l,y=(b[1]-a[1])/l,e=j===0||j===L+1?0:1,n=h*pw(Math.sin(TAU*u),.7)*e;return [w*pw(Math.cos(TAU*u),.45)*(e?1:.96),c[k][1]+n*z,c[k][0]-n*y]})};
const star=(r,h,n=5)=>skin(40,10,(u,v)=>{const s=Math.sin(PI*v),q=r*(.74+.26*Math.cos(n*TAU*u))*s;return [q*Math.sin(TAU*u),q*Math.cos(TAU*u),-h*Math.cos(PI*v)]});
const catEar=(w,h,d)=>scale(lathe([[0,-3],[w*.98,-3],[w*.95,h*.16],[w*.66,h*.56],[w*.30,h*.88],[0,h]],20,4),1,1,d/w);
const ears=(x,y,z,w,h,d,tilt,c,i="rosy")=>[-1,1].flatMap(s=>[[move(rotZ(catEar(w,h,d),-s*tilt),s*x,y,z),c],[move(rotZ(move(scale(catEar(w*.62,h*.68,d*.6),1),0,1,d*.62),-s*tilt),s*x,y,z),i]]);
const pawMark=k=>both(move(ball(6.6*k,5.2*k,1.1*k,10),0,-3*k,0),...[[-8.4,2.6,2.7],[-3.3,6.6,3.1],[3.3,6.6,3.1],[8.4,2.6,2.7]].map(([x,y,r])=>move(ball(r*k,r*1.12*k,1.1*k,8),x*k,y*k,0)));
// something flat laid on an egg whose middle is at y
const laid=(g,a,b,c,y,out=0)=>map(g,(x,v,z)=>{const q=Math.sqrt(Math.max(.02,1-(x/a)**2-((v-y)/b)**2));return [x,v,q*c+z+out]});
const sleepy=(w,k=1)=>both(...[-1,1].map(s=>tube([[s*w-4.2*k,1.2*k,0],[s*w-2*k,-1.3*k,0],[s*w+2*k,-1.3*k,0],[s*w+4.2*k,1.2*k,0]],.85*k,{n:6,k:3})),tube([[-3*k,-4.4*k,0],[-1.6*k,-5.7*k,0],[0,-4.2*k,0],[1.6*k,-5.7*k,0],[3*k,-4.4*k,0]],.65*k,{n:6,k:3})),cheeks=(w,k=1)=>both(...[-1,1].map(s=>move(ball(3*k,1.7*k,.5,8),s*(w+3.4*k),-4.6*k,0)));
const flower=(k,c,m="dots")=>[[both(...Array.from({length:6},(_,i)=>rotY(rotX(move(ball(3.5*k,1.3*k,5*k,8),0,0,5.4*k),-.32),TAU*i/6))),c],[move(ball(3.1*k,2.4*k,3.1*k,8),0,1.6*k,0),m]],put3=(l,f)=>l.map(([g,m])=>[f(g),m]);

// All of it goes into one store on the graphics chip. A mesh is a piece of that store.
const VERTS=[],IDS=[];
function mesh(list){const from=IDS.length;for(const [g,mat] of list){const n=new Map(),key=p=>Math.round(p[0]*50)+","+Math.round(p[1]*50)+","+Math.round(p[2]*50),keys=g.p.map(key),N3=[];let vol=0;
    for(const [a,b,c] of g.t){const A=g.p[a],B=g.p[b],C=g.p[c],u=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],v=[C[0]-A[0],C[1]-A[1],C[2]-A[2]],x=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];vol+=A[0]*x[0]+A[1]*x[1]+A[2]*x[2];for(const k of [a,b,c]){let q=n.get(keys[k]);if(!q)n.set(keys[k],q=[0,0,0]);q[0]+=x[0];q[1]+=x[1];q[2]+=x[2]}}
    const s=vol<0?-1:1,seen=new Map(),v=(k,m)=>{const id=k*64+m;let i=seen.get(id);if(i===undefined){const q=n.get(keys[k]),l=(Math.hypot(...q)||1)*s;i=VERTS.length/7;seen.set(id,i);VERTS.push(...g.p[k],q[0]/l,q[1]/l,q[2]/l,m)}return i};
    for(const [a,b,c,i,j] of g.t){if(keys[a]===keys[b]||keys[b]===keys[c]||keys[a]===keys[c])continue;const m=MATS.indexOf(typeof mat==="function"?mat(i,j):mat);IDS.push(v(a,m),v(s>0?b:c,m),v(s>0?c:b,m))}}
  return {from,count:IDS.length-from}}
// 4 x 4 tables for the parts that move
const mul=(a,b)=>{const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},chain=(...m)=>m.reduce(mul);
const Shift=(x,y,z)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1]),Size=(x,y=x,z=x)=>new Float32Array([x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1]);
const RX=w=>{const c=Math.cos(w),s=Math.sin(w);return new Float32Array([1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1])},RY=w=>{const c=Math.cos(w),s=Math.sin(w);return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1])},RZ=w=>{const c=Math.cos(w),s=Math.sin(w);return new Float32Array([c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1])};

// ---------- each thing: a list of parts. under = lies below whoever is inside; go = how it moves
const SHAPES={};
const still=(...l)=>({m:mesh(l)}),under=(...l)=>({m:mesh(l),under:true}),goes3=(go,...l)=>({m:mesh(l),go});
{const q=dice(5);q();
// A ball of yarn: threads wound over it in four directions
const wound=[[ball(19),"rose"]];for(const [ax,az,off,n] of [[.35,.25,0,6],[1.45,.5,1,5],[.9,-1.15,-1,5],[2.4,1.0,2,4]])for(let i=0;i<n;i++){const y=(i-(n-1)/2)*4.3+off,r=Math.sqrt(Math.max(1,19.4*19.4-y*y));wound.push([rotZ(rotX(move(hoop(r,2.1,34,6),0,y,0),ax),az),"twine"])}
SHAPES.yarn=[{m:mesh(wound),go:o=>mul(Shift(0,20,0),o.rolled||RY(0))}];
// A box from the post, with ears cut out of the back and a blanket hanging over the low side
SHAPES.box=[under([move(rbox(48,2.4,48,2),0,2.4,0),"inner"],[move(puff(42,7.5,42,.32,.55),0,9,0),"rose"]),
  still([move(rbox(2.8,22,48,2.4),-46,23,0),"card"],[move(rbox(2.8,22,48,2.4),46,23,0),"card"],[move(rbox(48,22,2.8,2.4),0,23,-46),"card"],[move(rbox(1,20,44,.9),-43,23,0),"inner"],[move(rbox(1,20,44,.9),43,23,0),"inner"],[move(rbox(44,20,1,.9),0,23,-43),"inner"],[move(rbox(48,7.5,2.8,2.4),0,8,46),"card"],
    ...ears(29,44,-46,15,25,3,.14,"card"),...[-1,1].map(s=>[move(map(rbox(12,1.7,45,1.5),(x,y,z)=>{const k=(x*s+12)/24;return [x+s*(-1.6*k),y-9.5*k*k-3*k,z]}),s*58.5,45,0),"card"]),
    [move(rotY(pawMark(1.5),PI/2),48.4,21,2),"print"],[move(rotY(pawMark(1.5),-PI/2),-48.4,21,2),"print"],[move(rotY(pawMark(1.5),PI),0,21,-48.4),"print"],
    [move(cloth([[26,15.4],[36,16.6],[44,17.6],[50,15.5],[52,8],[52.6,2.5]],19,1.5),-5,0,0),"mint"],[move(cloth([[52.2,8.4],[52.9,5.2]],19.4,1.9),-5,0,0),"hem"])];
// A round tent of cloth: striped, with a rolled-up door and a star on top
const tentR=y=>clamp(y/136,0,1),wall=curve([[62,0],[60,16],[52,48],[39,80],[22,109],[9,128],[5,136]],6),door=y=>.80*Math.sqrt(Math.max(0,1-Math.pow(y/104,2.6)));
const tent=(r,mat)=>{const n=72,L=wall.length;return [skin(n*2,L,(u,v,i,j)=>{const [R0,y]=wall[Math.min(j,L-1)],o=door(y)+.002,back=i>=n,k=back?2*n-1-i:i,a=o+(k/(n-1))*(TAU-2*o),q=Math.max(.1,R0-(back?r:0))*(j===L?.02:1);return [q*Math.sin(a),y,q*Math.cos(a)]}),mat]};
const edge=s=>tube(curve(Array.from({length:12},(_,i)=>{const y=2+100.5*Math.sin(i/11*PI/2),k=wall.reduce((a,b)=>Math.abs(b[1]-y)<Math.abs(a[1]-y)?b:a)[0]+1,a=s*door(y);return [k*Math.sin(a),y,k*Math.cos(a)]}),2),t=>mix(4.6,2.6,t),{k:1});
SHAPES.tent=[under([drum(58,3,1.4),"night"],[move(puff(44,8,44,.95,.5),0,9,0),"lilac"],[move(rotX(scale(pawMark(2.1),1,1,.7),-PI/2),0,16.6,4),"rosy"]),
  still(tent(2.4,i=>i>=72?"mint":Math.floor((i+3)/6)%2?"mint":"cream"),[edge(1),"pink"],[edge(-1),"pink"],[move(hoop(61,2.3,52,8),0,2,0),"pink"],...[-1,1].map(s=>[tube([[s*2,126,0],[s*9,150,-s*2]],1.9,{k:2}),"wood"]),[move(star(11.5,4.6),0,152,0),"gold"],
    ...[-1,1].map(s=>{const y=46,k=55,a=s*(door(y)+.07);return [move(ball(4.6),k*Math.sin(a),y,k*Math.cos(a)),"gold"]}))];
// A tower to scratch: rope, a shelf, a soft nest with ears, and a ball that swings
const rope=(r,y0,y1)=>{const n=Math.round((y1-y0)/5.4);return [[lathe([[0,y0],[r,y0],[r,y1],[0,y1]],20,1),"rope"],...Array.from({length:n},(_,i)=>[move(hoop(r,2.75,26,7),0,y0+2.7+i*(y1-y0-5.4)/(n-1),0),"rope"])]};
SHAPES.post=[still([drum(37,7,3),"lilac"],[move(drum(31,1.2,.5),0,6.6,0),"pale"],...put3(rope(9.5,7,96),g=>move(g,-7,0,0)),...put3(rope(7,7,44),g=>move(g,19,0,8)),[move(drum(17,5,2.2),19,44,8),"lilac"],[move(puff(14.5,4,14.5,1,.6),19,50,8),"pink"],
  [move(drum(27,6,2.6),-7,95,0),"lilac"],[move(hoop(22,6.6,36,10),-7,105,0),"pink"],[move(puff(19,5,19,1,.6),-7,103,0),"cream"],...put3(ears(14,108,-17,9.5,18,5,.24,"pink"),g=>move(g,-7,0,0))),
  goes3((o,t)=>chain(Shift(14,98,14),RZ(.13*Math.sin(t*1.7)+(o.hit||0)*.7*Math.sin(t*9))),[tube([[0,0,0],[0,-24,0]],1.1,{n:6,k:1}),"cord"],[move(ball(7),0,-29,0),"gold"],[move(rotZ(hoop(6.6,1.1,24,6),.5),0,-29,0),"dots"])];
// A cactus to scratch
const cactus=(r,h,n=9)=>skin(n*5,18,(u,v)=>{const b=PI*(v-.5),k=r*Math.pow(Math.cos(b),.62)*(1+.075*Math.cos(n*TAU*u)),y=h/2+(h/2-r)*Math.sign(b)*Math.min(1,Math.abs(b)*3)+r*Math.sin(b);return [k*Math.sin(TAU*u),y,k*Math.cos(TAU*u)]}),spikes=(r,ys)=>both(...ys.flatMap((y,j)=>Array.from({length:9},(_,i)=>{const a=TAU*(i+.5)/9;return move(rotY(rotZ(ball(.95,2.6,.95,6),.5*(j%2?1:-1)),a),r*.95*Math.sin(a),y,r*.95*Math.cos(a))})));
SHAPES.cactus=[still([drum(31,6,2.6),"clay"],[move(drum(26,1.2,.5),0,5.6,0),"pale"],...put3([[cactus(17,96),"leaf"],[spikes(17,[22,37,52,67,80]),"spike"]],g=>move(g,0,6,0)),
  ...[-1,1].map(s=>[tube([[s*12,s>0?44:32,0],[s*27,s>0?45:33,0],[s*32,s>0?52:40,0],[s*32,s>0?72:58,0]],8,{n:12}),"leaf"]),...put3(flower(1.35,"pink","gold"),g=>move(rotZ(g,-.12),1,103,1)),...put3(flower(.8,"pink","gold"),g=>move(rotZ(g,.1),-32,67,0)))];
// A pond with round stones, fish, lily pads and reeds
const pads=(r,x,z,a)=>[move(rotY(lathe([[0,0],[r,0],[r+.6,1.2],[r-.8,2.2],[0,1.6]],26,1),a),x,2.6,z),"leaf"],lily=k=>[[both(...[[8,5.6,.35],[6,3.4,.85]].flatMap(([n,r,up],j)=>Array.from({length:n},(_,i)=>rotY(move(rotX(ball(2.6*k,1.1*k,4.8*k,8),-up),0,(1.4+j*1.8)*k,r*k),TAU*(i+j*.5)/n)))),"pink"],[move(ball(2.4*k,2.2*k,2.4*k,8),0,4.4*k,0),"gold"]];
const koi=(c,m)=>[[both(scale(lathe([[0,-9],[2.4,-8],[4.8,-2],[4.6,4],[2.9,8.4],[0,10]],14,3),1,1,.62),...[-1,1].map(s=>rotZ(move(ball(1.5,3.6,.8,6),s*5.2,1.5,0),-s*.0))),c],[move(ball(2.9,3.4,2.6,8),0,3,1),m],[move(ball(2,2.4,2,8),.6,-4,.9),m]].map(([g,q])=>[rotX(g,PI/2),q]);
const swim=(r,v,a0)=>(o,t)=>{const a=t*v+a0+.5*Math.sin(t*.6+a0),g=Math.sign(v);return chain(Shift(r*Math.sin(a),3.3,r*Math.cos(a)),RY(a+g*(PI/2)+.16*Math.sin(t*5+a0)),Size(1.12))};
const rocks=[];for(let i=0,a=0;i<17;i++){const r=mix(8.6,12.6,q()),w=TAU*i/17+mix(-.05,.05,q());rocks.push([move(rotY(ball(r*1.12,r*mix(.72,.9,q()),r*.92,12),w+mix(-.4,.4,q())),54*Math.sin(w),r*.42,54*Math.cos(w)),["stone","slate","stone"][i%3]])}
SHAPES.pond=[still([drum(53,2,.8,44),"water"],[move(scale(ball(1,1,1,16),33,.9,24),-8,1.6,-6),"wave"],[move(scale(ball(1,1,1,12),13,.9,8),24,1.6,20),"wave"],...rocks,pads(11,20,-20,.4),pads(8,31,-3,2),pads(6.5,-29,24,1),...put3(lily(1),g=>move(g,20,4.6,-20)),
  ...[[-31,-34,66,.10],[-23,-40,54,-.06],[-39,-26,46,.16]].flatMap(([x,z,h,l])=>[[tube([[x,0,z],[x+l*h*.4,h*.55,z],[x+l*h,h,z]],1.5,{n:7}),"leaf"],[tube([[x+l*h*.86,h*.88,z],[x+l*h*1.1,h*1.1,z]],3.4,{n:10,k:2}),"wood"]]),...[[-35,-31,.5,38],[-27,-38,-.45,42],[-31,-37,.1,34]].map(([x,z,l,h])=>[scale(tube([[0,0,0],[l*h*.3,h*.6,0],[l*h*.85,h,0]],t=>3.2*Math.sin(PI*clamp(t*.86+.1,0,1))+.2,{n:8}),1,1,1),"leaf"]).map(([g,m],i)=>[move(g,[-35,-27,-31][i],0,[-31,-38,-37][i]),m])),
  goes3(swim(31,.42,0),...koi("fish","pale")),goes3(swim(20,-.33,2.4),...koi("cream","fish")),goes3(swim(40,.27,4.2),...koi("gold","pale"))];
// A lantern with a sleeping face, on a bent stick
const lampR=(y)=>16.5*Math.pow(Math.max(0,1-Math.pow(y/16.5,4)),.42);
SHAPES.lantern=[still(...[[0,0,10],[11,5,7],[-9,7,7.6],[3,12,6.4]].map(([x,z,r],i)=>[move(ball(r*1.1,r*.7,r,10),x,r*.35,z),i%2?"slate":"stone"]),[tube([[0,2,0],[-1,34,0],[0,70,0],[5,86,0],[17,92,0],[27,86,0]],t=>mix(4.2,2.9,t),{n:12}),"wood"],[move(hoop(4.3,1.5,20,7),-.6,56,0),"rope"],[move(hoop(4.3,1.5,20,7),-.6,59.4,0),"rope"]),
  goes3((o,t)=>chain(Shift(27,85,0),RZ(.07*Math.sin(t*1.1+o.x)+(o.hit||0)*.4*Math.sin(t*9))),[tube([[0,0,0],[0,-8,0]],1.2,{n:6,k:1}),"cord"],[move(drum(7.5,4,1.4,24),0,-11.6,0),"iron"],[move(lathe(Array.from({length:33},(_,i)=>{const y=-16.4+i*32.8/32;return [lampR(y)*(1+.026*Math.cos(y*1.52))+(i%32?0:0),y]}),36,1),0,-28,0),"gold"],
    ...put3(ears(8.6,-15.6,0,6.4,10.5,4.2,.42,"gold","ribs"),g=>g),[move(drum(7.5,4,1.4,24),0,-48,0),"iron"],[laid(move(sleepy(6.4,1),0,-28,0),17.4,18.5,17.4,-28,-.3),"sleep"],[laid(move(cheeks(6.4,1),0,-28,0),17.4,18.5,17.4,-28,-.2),"blush"],[tube([[0,-48,0],[0,-55,0]],1.1,{n:6,k:1}),"cord"],[move(lathe([[0,0],[1.6,0],[3.4,-8],[2.6,-9],[0,-9]],12,1),0,-54,0),"red"])];
// Flowers in a pot that is a sleeping cat; three kinds
const bunch=c=>Array.from({length:7},(_,i)=>{const a=TAU*i/6+.3,r=i?mix(12.5,16.5,q()):0,h=i?mix(46,54,q()):62;return {x:r*Math.sin(a),z:r*Math.cos(a),h,l:i?.5:0,a,k:mix(.92,1.12,q())}});
const face3=g=>map(g,(x,y,z)=>{const v=y+17.5,s=Math.pow(Math.max(.02,1-Math.pow(Math.abs(v-16.5)/17,2/.66)),.66/2),k=Math.pow(Math.max(.02,1-Math.pow(Math.abs(x)/(21*s),2/.94)),.94/2);return [x,v,20*s*k+z+.1]});
SHAPES.pot=[["cream","pink","gold"],["pink","gold","soil"],["lilac","cream","gold"]].map(([cat,petals,mid],n)=>{const b=bunch();return [still([move(puff(21,17,20,.94,.66,18),0,16.5,0),cat],...ears(15.6,26,5,8.2,19,5,.30,cat),[move(drum(15.6,2,.8),0,31.6,0),cat],[move(drum(13.4,1,.4),0,33,0),"soil"],[face3(sleepy(7.4,1.2)),"ink"],[face3(cheeks(7.4,1.2)),"blush"]),
  goes3((o,t)=>{const m=Size(1),k=.022*Math.sin(t*1.2+o.x*.1);m[4]=k;m[12]=-k*33;return m},...b.flatMap(f=>[[tube([[f.x*.25,32,f.z*.25],[f.x*.6,mix(32,f.h,.55),f.z*.6],[f.x,f.h,f.z]],1.25,{n:6}),"leaf"],...put3(flower(1.12*f.k,petals,mid),g=>move(rotY(rotX(g,f.l+.35*(f.l?1:0)),f.a),f.x,f.h,f.z))]),...Array.from({length:5},(_,i)=>[rotY(move(rotX(ball(4.6,1.2,8.5,8),-.35),0,37,14),TAU*(i+.35)/5),"leaf"]))]});
// Mushrooms with round caps
const shroom=(x,z,h,r,c,tilt)=>{const g=[[lathe([[0,0],[h*.17,0],[h*.19,h*.10],[h*.12,h*.45],[h*.13,h*.8],[0,h*.82]],20,4),"cream"],[move(lathe([[0,-r*.02],[r*.62,-r*.02],[r*.96,-r*.16],[r*1.02,r*.10],[r*.80,r*.52],[r*.40,r*.78],[0,r*.86]],30,4),0,h*.74,0),c],[move(drum(r*.72,1.4,.5),0,h*.74-r*.14,0),"cream"]];
  for(const [a,e,s] of [[.2,1.25,.17],[-.9,.78,.20],[1.15,.72,.15],[2.4,.85,.2],[-2.2,.7,.16],[0,.28,.12],[3.4,.3,.13],[-1.6,.26,.12]]){const q=1.01*r*Math.cos(e),y=h*.74+r*.84*Math.sin(e);g.push([move(rotY(rotX(ball(s*r,s*r,1.6,8),-e),a),q*Math.sin(a),y,q*Math.cos(a)),"dots"])}return put3(g,m=>move(rotZ(m,tilt),x,0,z))};
SHAPES.shroom=[["red","red"],["lilac","night"]].map(([a,b])=>[still(...shroom(-5,-5,50,27,a,.05),...shroom(20,9,30,16,b,-.12),...shroom(-19,16,22,12.5,a,.14),...[[6,18,4],[-6,23,3],[30,-6,4.4]].map(([x,z,r])=>[move(ball(r*1.2,r*.8,r,8),x,r*.4,z),"stone"]))]);
// The moon asleep on a cloud, with a star on a thread
const horn=t=>mix(.4,13,Math.pow(Math.sin(PI*clamp(t,.0,1)),.85));
SHAPES.lamp=[still(...[[0,0,17],[-19,2,12.5],[19,3,13],[-9,11,12],[10,12,12.5],[-30,1,7.5],[31,1,7.5]].map(([x,z,r])=>[move(ball(r*1.08,r*.84,r*.92,14),x,r*.62,z),"sky"]),[move(tube(Array.from({length:22},(_,i)=>{const a=mix(-1.05,4.0,i/21)-PI/2;return [-25*Math.cos(a)*1,25*Math.sin(a)+0,0]}),horn,{n:14,k:1}),0,54,0),"gold"],[move(scale(tube([[-4,1.4,0],[-1.8,-1.2,0],[1.8,-1.2,0],[4,1.4,0]],.9,{n:6,k:3}),1.25),-23.4,57,12.6),"sleep"],[move(ball(3.8,2.1,.8,8),-24,49.5,12.6),"blush"]),
  goes3((o,t)=>chain(Shift(15,74,0),RZ(.10*Math.sin(t*1.3+o.x)+(o.hit||0)*.5*Math.sin(t*9)),RY(.5*Math.sin(t*.8))),[tube([[0,2,0],[0,-13,0]],1,{n:6,k:1}),"cord"],[move(star(8.6,3.6),0,-21,0),"cream"])];
// A small fire between stones
const flame=k=>lathe([[0,0],[8*k,1.5*k],[11.5*k,10*k],[8.6*k,21*k],[4.4*k,31*k],[2.2*k,36*k],[0,37.5*k]],16,4),burn=(x,z,k,p)=>(o,t)=>chain(RY(-turn-(o.face||0)),Shift(x+1.2*Math.sin(t*5+p),7,z),RZ(.10*Math.sin(t*6.3+p)),Size(k*(1+.05*Math.sin(t*9+p)),k*(1+.13*Math.sin(t*7.7+p*2)),k*.5));
const hearth=[];for(let i=0;i<10;i++){const a=TAU*i/10,r=mix(7.4,9.6,q());hearth.push([move(rotY(ball(r*1.1,r*.8,r*.9,11),a),28*Math.sin(a),r*.45,28*Math.cos(a)),i%2?"slate":"stone"])}
SHAPES.fire=[still([drum(25,1.2,.5),"soil"],...hearth,...[.3,1.5,2.65].map((a,i)=>[rotY(tube([[-19,5+i*2.6,0],[19,6+i*2.6,0]],4.4,{n:11,k:2}),a),"wood"]),...[.3,1.5,2.65].flatMap((a,i)=>[-1,1].map(s=>[rotY(move(ball(.9,3,3,8),s*22.9,(s<0?5:6)+i*2.6,0),a),"rope"]))),
  goes3(burn(-9,0,.72,1),[flame(1),"flameA"]),goes3(burn(9,0,.66,3),[flame(1),"flameA"]),goes3(burn(0,2,1.12,0),[flame(1),"flameA"]),goes3(burn(0,9,.74,.6),[flame(1),"flameB"]),goes3(burn(0,14,.42,1.2),[flame(1),"flameC"])];
// Flat stones in the shape of a paw
SHAPES.paws=[still(...[[0,12,17,13],[-23,-6,8.4,9],[-9,-20,9,10],[9,-20,9,10],[23,-6,8.4,9]].map(([x,z,a,b])=>[move(scale(drum(10,3.4,1.5,26),a/10,1,b/10),x,0,z),"stone"]))];
// Something to eat: a bowl with ears, and a biscuit like a fish
const heap=[];for(let i=0;i<46;i++){const r=16*Math.sqrt((i+.5)/46),a=i*2.4;heap.push([move(rotY(ball(3.3,2.2,2.7,7),a*1.7),r*Math.sin(a),6.2*(1-(r/17)**2)+(i%3)*.5,r*Math.cos(a)),i%4?"cookie":"clay"])}
SHAPES.bowl=[still([lathe([[0,0],[19,0],[24,2],[25,7],[23.4,15],[22.6,17.6],[20.8,17.8],[19.6,15],[18.4,9],[0,8]],40,3),"rose"],[move(drum(18.6,1,.4),0,8,0),"pale"],...put3(ears(13,15.5,-16.5,7.6,13,4,.22,"rose"),g=>g),[laid(move(pawMark(.72),0,8.4,0),24.8,24,24.8,7.4,-.4),"dots"]),
  {m:mesh(heap),go:o=>{const f=o.food||0;return f<.03?Size(0):chain(Shift(0,mix(4,11.5,f),0),Size(mix(.72,1.06,f),mix(.6,1.1,f),mix(.72,1.06,f)))}}];
const biscuit=c=>[[both(map(scale(lathe([[0,-15],[3.4,-13],[8.4,-4],[8.8,4],[5.4,11.5],[0,14]],26,4),1,1,.42),(x,y,z)=>[Math.min(y,c),x,z]),...[-1,1].map(s=>rotZ(move(ball(8.2,3.5,2.7,10),-19,0,0),s*.42))),"cookie"],...(c>8?[-1,1].map(s=>[move(ball(1.4,1.4,.9,6),7,2.4,s*2.9),"ink"]):[]),...(c>3?[-1,1].map(s=>[tube([[2.6,5,s*2.9],[.8,0,s*3.7],[2.6,-5,s*2.9]],.65,{n:6,k:3}),"print"]):[]),...[-1,1].map(s=>[tube([[-4,3.4,s*3],[-5.2,0,s*3.4],[-4,-3.4,s*3]],.65,{n:6,k:3}),"print"])];
SHAPES.treat=[99,1,-6].map(c=>[{m:mesh(biscuit(c))}]);
// What hangs on the wand: feathers and a bell
const quill=(a,b,l)=>rotZ(scale(tube([[0,0,0],[1.5,-l*.4,0],[0,-l,0]],t=>5.2*Math.pow(Math.sin(PI*clamp(t*.9+.07,0,1)),.7),{n:10}),1,1,.42),a);
SHAPES.lure=[{m:mesh([[ball(5.4,5.2,5.4,10),"gold"],[move(hoop(5.3,.9,20,6),0,0,0),"clay"],[quill(-.42,0,24),"rose"],[quill(.42,0,24),"mint"],[move(quill(0,0,29),0,0,2),"lilac"]].map(([g,m],i)=>[i>1?move(g,0,-2,0):g,m]))}];
}
return {PAL,MATS,SHAPES,VERTS,IDS,chain,mul,Shift,Size,RX,RY,RZ}})();
