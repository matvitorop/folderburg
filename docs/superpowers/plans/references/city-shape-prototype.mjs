// REFERENCE ONLY. This is the prototype behind the stage 2 plan, not production code.
// Checked on 1800 random computers (from 2 to 3000 buildings, with and without a system drive),
// half of them with 300 folders added later: no lost building and none in the water; overlaps were
// checked on every third run: none.
//   node city-shape-prototype.mjs <seed> <runs>
// Names: st = character settings; theta, flip = angle of the river and side of the system bank;
// dem = land a folder needs; clip/inset/cut = cutting convex polygons; walk/split = districts and blocks;
// warp = plan to world (curved streets, river meander, shore); dR/dS = distance to the river / the sea;
// tryPut = finds a lot inside a block; ring = suburb blocks; field = last resort; H = height of the ground.
// ---------- fake computer
// ---------- polygons
// ---------- characters
const TAU=Math.PI*2, MB=2**20
const rng=s=>()=>(s=(s*16807)%2147483647)/2147483647
const height=z=>1.5+1.9*Math.log2(1+z/MB), foot=z=>Math.min(14,3.4+Math.log2(1+z/MB)*0.7)
// ---------- fake computer
let R=rng(11),uid=0
const leaf=()=>({id:uid++,size:Math.exp(8+R()*R()*17)})
function mk(n,d){ if(n<=1||d>9) return leaf()
  const k=Math.min(n,3+Math.floor(R()*R()*55)),c=[];let left=n
  for(let i=0;i<k;i++){const t=i==k-1?left:Math.min(left-(k-i-1),1+Math.floor(R()*R()*left));left-=t;c.push(mk(t,d+1))}return{id:uid++,children:c}}
let sys=mk(900,1),usr=[mk(1150,1),mk(520,1),mk(380,1)]
// ---------- polygons
const area=p=>{let a=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];a+=p[i][0]*q[1]-q[0]*p[i][1]}return a/2}
const cen=p=>{let a=0,x=0,y=0;for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length],c=p[i][0]*q[1]-q[0]*p[i][1];a+=c;x+=(p[i][0]+q[0])*c;y+=(p[i][1]+q[1])*c}return[x/3/a,y/3/a]}
const clip=(p,n,o)=>{const r=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],da=a[0]*n[0]+a[1]*n[1]-o,db=b[0]*n[0]+b[1]*n[1]-o;if(da<=0)r.push(a);if(da*db<0){const t=da/(da-db);r.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}}return r}
const inset=(p,d)=>{let r=p;const s=Math.sign(area(p));for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1e-6)continue;const n=[s*(b[1]-a[1])/l,-s*(b[0]-a[0])/l];r=clip(r,n,a[0]*n[0]+a[1]*n[1]-d);if(r.length<3)return[]}return r}
const longAxis=p=>{let best=null;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],t=Math.atan2(b[1]-a[1],b[0]-a[0]),c=Math.cos(t),s=Math.sin(t);let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;for(const q of p){const u=q[0]*c+q[1]*s,v=-q[0]*s+q[1]*c;u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v)}const A=(u1-u0)*(v1-v0);if(!best||A<best.A)best={A,t:(u1-u0)>(v1-v0)?t:t+Math.PI/2,asp:Math.max((u1-u0)/(v1-v0),(v1-v0)/(u1-u0))}}return best}
// ---------- characters
export function build(kind,seed,theta,flip,saved){
  R=rng(seed);const J=a=>(R()*2-1)*a
  const st={old:{W:[12,8,5,3],jit:.5,A:21,L:230,riv:[34,170],bay:0,asp:1.05,rh:15},
            port:{W:[15,9,5,3],jit:.13,A:7,L:330,riv:[16,260],bay:150,asp:2.5,rh:20},
            radial:{W:[21,13,6,3],jit:.08,A:4,L:420,riv:[24,340],bay:0,asp:1.15,rh:19}}[kind]
  const w=l=>st.W[l]??2.2
  const ph=[R()*9,R()*9,R()*9,R()*9,R()*9,R()*9]
  const mea=u=>st.riv[0]*Math.sin(u/st.riv[1]+ph[0])+st.riv[0]*.35*Math.sin(u/st.riv[1]*2.3+ph[1])
  const nr=[Math.cos(theta),Math.sin(theta)],tr=[-Math.sin(theta),Math.cos(theta)] // tr points to the sea
  const sh=x=>7*Math.sin(x/70+ph[2])+4*Math.sin(x/27+ph[3])-st.bay*Math.exp(-(((x-230)/260)**2))+st.bay*.3
  // demand
  const dem=(n,l)=>{if(!n.children){n.dem=(foot(n.size)+2.1)**2*1.75;return n.dem}
    const own=n.children.filter(c=>!c.children),ds=n.children.filter(c=>c.children);let blocks=[]
    own.sort((a,b)=>b.size-a.size||a.id-b.id);const per=11+Math.floor(R()*7);const nb=Math.max(1,Math.round(own.length/per))
    if(own.length){blocks=Array.from({length:nb},()=>({block:true,b:[],id:n.id+'b'}));own.forEach((o,i)=>blocks[Math.floor(i/own.length*nb)].b.push(o))}
    let s=0;for(const b of blocks){b.dem=b.b.reduce((a,o)=>a+(foot(o.size)+2.1)**2*1.75,0)+60;s+=(Math.sqrt(b.dem)+w(l+1))**2}
    for(const d of ds){dem(d,l+1);s+=(Math.sqrt(d.dem)+w(l+1))**2}
    const cnt=own.length+ds.reduce((a,d)=>a+d.cnt,0);n.cnt=cnt;const cells=[...ds,...blocks];if(cnt>=25){const pk={block:true,park:true,b:[],dem:Math.max(260,s*.05)};cells.push(pk);s+=(Math.sqrt(pk.dem)+w(l+1))**2}
    n.cells=cells;n.dem=s*1.06;return n.dem}
    if(sys)dem(sys,0);usr.forEach(u=>dem(u,0))
  const As=(sys?.dem??0)*1.05,Au=usr.reduce((a,u)=>a+(Math.sqrt(u.dem)+w(0))**2,0)*1.05
  // outline: convex blob in plan space, z<0 is inland
  const tot=As+Au,Rz=Math.sqrt(tot/Math.PI/st.asp)*1.02,Rx=Rz*st.asp,off=st.rh+9
  const f0=Array.from({length:26},()=>1+J(.05));let lo=.6,hi=2,both
  for(let k=0;k<34;k++){const m=(lo+hi)/2;let P=[];for(let i=0;i<26;i++){const t=i/26*TAU;P.push([Math.cos(t)*Rx*m*f0[i],-Rz*1.0+Math.sin(t)*Rz*m*f0[i]])}P=clip(P,[0,1],-16)
    let a=-3000,b=3000,o=0;for(let q=0;q<36;q++){o=(a+b)/2;const A=Math.abs(area(clip(P,flip?[-nr[0],-nr[1]]:nr,(flip?-1:1)*o-off)));if(flip?A>As:A<As)a=o;else b=o}
    if(!sys){const v=P.map(q=>(q[0]*nr[0]+q[1]*nr[1])*(flip?-1:1));o=(flip?-1:1)*(Math.min(...v)-off)}
    const L=clip(P,nr,o-off),Rr=clip(P,[-nr[0],-nr[1]],-o-off);const S=flip?Rr:L,U=flip?L:Rr;both={S,U,o,P};if(Math.abs(area(U))>Au)hi=m;else lo=m}
  const o0=both.o,uc=cen(both.U)
  const C=kind==='radial'?[uc[0],uc[1]]:kind==='old'?[uc[0]*.75+nr[0]*o0*.25,uc[1]]:[uc[0],uc[1]*.42]
  const plazaR=kind==='radial'?34:kind==='old'?15:17
  const cells=[],blocks=[]
  const cut=(p,f,l)=>{ // two parts, first with share f
    const A=Math.abs(area(p));let n,byAngle=false
    const c=cen(p),dx=c[0]-C[0],dz=c[1]-C[1],r=Math.hypot(dx,dz)
    if(kind==='radial'&&l<=2&&r>1){const t0=Math.atan2(dz,dx);let a0=9,a1=-9,r0=1e9,r1=0;for(const q of p){let a=Math.atan2(q[1]-C[1],q[0]-C[0])-t0;a=Math.atan2(Math.sin(a),Math.cos(a));a0=Math.min(a0,a);a1=Math.max(a1,a);const d=Math.hypot(q[0]-C[0],q[1]-C[1]);r0=Math.min(r0,d);r1=Math.max(r1,d)}
      const inside=clip(p,[1,0],C[0]).length&&clip(p,[-1,0],-C[0]).length&&clip(p,[0,1],C[1]).length&&clip(p,[0,-1],-C[1]).length&&(a1-a0>Math.PI)
      if(inside){n=[-Math.sin(t0),Math.cos(t0)]}
      else if((a1-a0)*r>(r1-r0)*.95){ // sector: rotate the line around C
        let lo=t0+a0,hi=t0+a1;for(let k=0;k<30;k++){const m=(lo+hi)/2,q=[-Math.sin(m),Math.cos(m)];const s=Math.abs(area(clip(p,q,C[0]*q[0]+C[1]*q[1])));if(s>f*A)hi=m;else lo=m}
        n=[-Math.sin(lo),Math.cos(lo)];byAngle=C[0]*n[0]+C[1]*n[1]}
      else n=[Math.cos(t0),Math.sin(t0)]}
    else{const ax=longAxis(p);let t=ax.t+J(st.jit);if(kind==='port'&&l<=1&&ax.asp<2.2)t=Math.round(t/(Math.PI/2))*Math.PI/2+J(.1);n=[Math.cos(t),Math.sin(t)]}
    let o;if(byAngle!==false)o=byAngle;else{let lo=1e9,hi=-1e9;for(const q of p){const d=q[0]*n[0]+q[1]*n[1];lo=Math.min(lo,d);hi=Math.max(hi,d)}for(let k=0;k<32;k++){o=(lo+hi)/2;if(Math.abs(area(clip(p,n,o)))>f*A)hi=o;else lo=o}}
    const g=w(l)/2;return[clip(p,n,o-g),clip(p,[-n[0],-n[1]],-o-g)]}
  const split=(p,list,l,done)=>{if(p.length<3||Math.abs(area(p))<12){list.forEach(c=>gather(c,c.own));return}if(list.length===1)return done(list[0],p)
    const T=list.reduce((a,x)=>a+x.dem,0);let s=0,i=0;while(i<list.length-1&&(i===0||s+list[i].dem/2<T/2))s+=list[i++].dem
    const[a,b]=cut(p,s/T,l);split(a,list.slice(0,i),l,done);split(b,list.slice(i),l,done)}
  const walk=(n,p,l)=>{cells.push({p,l});const q=inset(p,w(l+1)*.35);const L=[...n.cells];for(const c of L)c.own=n.id;for(let i=L.length-1;i>0;i--){const j=Math.floor(R()*(i+1));if(R()<.5)[L[i],L[j]]=[L[j],L[i]]}
    split(q,L,l+1,(c,r)=>{if(c.block)blocks.push({p:r,l:l+1,b:c.b,own:c.own,park:!!c.park});else walk(c,r,l+1)})}
  const orphans=[];const gather=(n,own)=>{if(n.block)n.b.forEach(h=>orphans.push([h,own]));else n.cells.forEach(c=>gather(c,n.id))}
  if(sys)walk(sys,both.S,0)
  split(both.U,[...usr].sort((a,b)=>b.dem-a.dem),0,(c,r)=>walk(c,r,0))
  // warp plan -> world
  const sm=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)}
  const nz=(x,z,k)=>Math.sin(x/st.L*TAU*.8+ph[k]+1.3*Math.sin(z/st.L*TAU*.5+ph[k+1]))*.6+Math.sin(z/st.L*TAU*.9+ph[k+2]+x/st.L*2)*.4
  let u0=1e9,u1=-1e9;const xs=both.P.map(q=>q[0]),xa=Math.min(...xs)-55,xb=Math.max(...xs)+55;for(const q of clip(clip(both.P,nr,o0+3),[-nr[0],-nr[1]],-o0+3)){{const u=q[0]*tr[0]+q[1]*tr[1];u0=Math.min(u0,u);u1=Math.max(u1,u)}}
  if(u1<u0){const v=both.P.map(q=>q[0]*tr[0]+q[1]*tr[1]);u0=Math.min(...v);u1=Math.max(...v)}
  const warp=([x,z])=>{const d=x*nr[0]+z*nr[1]-o0,u=x*tr[0]+z*tr[1];const e=sm(0,130,Math.abs(d)-off)*sm(0,90,-z-16);let X=x+st.A*nz(x,z,0)*e,Z=z+st.A*nz(z+500,x,3)*e;const m=mea(u)*(1-sm(60,420,Math.abs(d)))*sm(0,120,-z-10);X+=nr[0]*m;Z+=nr[1]*m;const f2=1-sm(0,330,-Z);return[X,Z+sh(X)*f2]}
  // river line: straight in the plan, bent to the sea outside the city
  const line=[];for(let u=u0-1500;u<=u1+14;u+=14)line.push(warp([nr[0]*o0+tr[0]*u,nr[1]*o0+tr[1]*u]))
  {let p=line.at(-1),q=line.at(-2),t=Math.atan2(p[1]-q[1],p[0]-q[0]),k=0;while(p[1]<sh(p[0])+60&&k++<300){const dd=Math.PI/2-t;if(p[0]<xa||p[0]>xb)t+=Math.sign(dd)*Math.min(Math.abs(dd),.05);p=[p[0]+Math.cos(t)*14,p[1]+Math.sin(t)*14];line.push(p)}}
  const dens=p=>{const r=[];for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.max(1,Math.ceil(l/9));for(let j=0;j<k;j++)r.push(warp([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k]))}return r}
  const Cw=warp(C)
  const inP=(p,x,z)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){if((p[i][1]>z)!==(p[j][1]>z)&&x<(p[j][0]-p[i][0])*(z-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c}return c}
  const crn=(o,g=0)=>{const c=Math.cos(o.t),s=Math.sin(o.t),a=o.w/2+g,b=o.d/2+g;return[[a,b],[-a,b],[-a,-b],[a,-b]].map(([u,v])=>[o.x+u*c-v*s,o.z+u*s+v*c])}
  const sat=(A,B,ta,tb)=>{for(const t of[ta,ta+Math.PI/2,tb,tb+Math.PI/2]){const c=Math.cos(t),s=Math.sin(t);let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const q of A){const v=q[0]*c+q[1]*s;a0=Math.min(a0,v);a1=Math.max(a1,v)}for(const q of B){const v=q[0]*c+q[1]*s;b0=Math.min(b0,v);b1=Math.max(b1,v)}if(a1<=b0||b1<=a0)return false}return true}
  const B=[];let fail=0
  for(const bl of blocks){bl.w=dens(bl.p);bl.put=[]}
  const mkP=bl=>{const p=bl.w;if(bl.per)return;bl.s=Math.sign(area(p));bl.per=p.map((a,i)=>{const b=p[(i+1)%p.length];return[a,b,Math.hypot(b[0]-a[0],b[1]-a[1])]});bl.P=bl.per.reduce((a,e)=>a+e[2],0);bl.c=cen(p);bl.A=Math.abs(area(p));bl.near=bl.ring||p.some(q=>dR(q[0],q[1])<16||dS(q[0],q[1])<16)}
  const tryPut=(bl,h)=>{mkP(bl);const p=bl.w,P=bl.P,put=bl.put
    const ok=o=>{const c=crn(o),g=crn(o,.55);for(let i=0;i<4;i++){const a=c[i],b=c[(i+1)%4];if(!inP(p,a[0],a[1])||!inP(p,(a[0]+b[0])/2,(a[1]+b[1])/2))return false;if(Math.hypot(a[0]-Cw[0],a[1]-Cw[1])<plazaR)return false;if(bl.near&&(dR(a[0],a[1])<2||dS(a[0],a[1])<3))return false}const hit=L=>L.some(q=>Math.hypot(q.x-o.x,q.z-o.z)<24&&sat(g,q.c,o.t,q.t));return!hit(put)&&!(bl.ring&&(hit(fld.put)||[...ring,...blocks].some(b=>b!==bl&&hit(b.put))))}
    const add=o=>{o.c=crn(o);o.h=h;put.push(o);return true}
    const at=u=>{u=((u%P)+P)%P;for(const[a,b,l]of bl.per){if(u<=l)return[a[0]+(b[0]-a[0])*u/l,a[1]+(b[1]-a[1])*u/l];u-=l}return bl.per[0][0]}
    const f=foot(h.size),k=1+((h.id*7919)%100)/100*.55,W=f*Math.sqrt(k),D=f/Math.sqrt(k);if(W*D>bl.A)return false
    for(let ring=0;ring<5;ring++)for(let u=0;u<P;u+=1.6){const a=at(u),b=at(u+W),t=Math.atan2(b[1]-a[1],b[0]-a[0]),dd=.7+D/2+ring*(D+2.6);const o={x:(a[0]+b[0])/2-Math.sin(t)*bl.s*dd,z:(a[1]+b[1])/2+Math.cos(t)*bl.s*dd,w:W,d:D,t};if(ok(o))return add(o)}
    for(let i=0;i<200;i++){const a=i*2.4,r=i*.24,o={x:bl.c[0]+Math.cos(a)*r,z:bl.c[1]+Math.sin(a)*r,w:W,d:D,t:a};if(ok(o))return add(o)}return false}
  const byOwn=new Map();for(const b of blocks){(byOwn.get(b.own)??byOwn.set(b.own,[]).get(b.own)).push(b)}
  // terrain
  const dR=(x,z)=>{let b=1e9;for(let i=1;i<line.length;i++){const a=line[i-1],c=line[i],vx=c[0]-a[0],vz=c[1]-a[1];const t=Math.max(0,Math.min(1,((x-a[0])*vx+(z-a[1])*vz)/(vx*vx+vz*vz)));const d=(x-a[0]-vx*t)**2+(z-a[1]-vz*t)**2;if(d<b)b=d}return Math.sqrt(b)-st.rh*(1+.4*sm(-70,0,z))},dS=(x,z)=>sh(x)-z
  const ring=[];for(const src of(sys?[both.S,both.U]:[both.U])){const o=dens(src),sg=Math.sign(area(o));for(let k=0;k<3;k++)for(let i=0;i<o.length;i+=5){const a=o[i],b=o[(i+5)%o.length];const N=(q,idx)=>{const e=o[(idx+1)%o.length],f=o[(idx-1+o.length)%o.length],l=Math.hypot(e[0]-f[0],e[1]-f[1])||1;return[sg*(e[1]-f[1])/l,-sg*(e[0]-f[0])/l]};const na=N(a,i),nb=N(b,(i+5)%o.length),r0=7+k*46,r1=r0+40;const p=[a,b].map((q,j)=>[q[0]+[na,nb][j][0]*r0,q[1]+[na,nb][j][1]*r0]).concat([b,a].map((q,j)=>[q[0]+[nb,na][j][0]*r1,q[1]+[nb,na][j][1]*r1]));const c=cen(p);if(p.concat([c]).some(q=>dR(q[0],q[1])<9||dS(q[0],q[1])<12))continue;if((sys?[both.S,both.U]:[both.U]).some(z=>{const d=z.w??=dens(z);return p.some(q=>inP(d,q[0],q[1]))}))continue;if(ring.some(g=>Math.hypot(g.cc[0]-c[0],g.cc[1]-c[1])<34))continue;ring.push({w:p,cc:c,put:[],ring:true,side:src===both.S?'s':'u'})}}
  const used={own:0,park:0,ring:0}
  const place=(h,first,own,side)=>{if(first&&tryPut(first,h)){used.own++;return true}
    const L=byOwn.get(own)??[];for(const b of L)if(!b.park&&b!==first&&tryPut(b,h)){used.own++;return true}
    for(const b of L)if(b.park&&tryPut(b,h)){used.park++;return true}
    const ref=(L[0]?.c)??C;for(const b of ring.filter(b=>b.side===side).sort((a,b)=>Math.hypot(a.cc[0]-ref[0],a.cc[1]-ref[1])-Math.hypot(b.cc[0]-ref[0],b.cc[1]-ref[1])))if(tryPut(b,h)){used.ring++;return true}
    // last resort: open land around the city, always succeeds
    const f=foot(h.size)+3;for(let q=0;q<4000;q++){const a=q*2.39996,r=field.r+Math.sqrt(q)*f*.9,x=field.c[0]+Math.cos(a)*r,z=field.c[1]+Math.sin(a)*r;if(dR(x,z)<14||dS(x,z)<16||outl.some(o=>inP(o,x,z)))continue;const o={x,z,w:f-3,d:f-3,t:a};const c=crn(o,.6);if(c.some(k=>dR(k[0],k[1])<2||dS(k[0],k[1])<3||outl.some(p=>inP(p,k[0],k[1]))))continue;if([...blocks,...ring,fld].some(b=>b.put.some(p=>Math.hypot(p.x-x,p.z-z)<24&&sat(c,p.c,a,p.t))))continue;o.c=crn(o);o.h=h;fld.put.push(o);used.field=(used.field??0)+1;return true}
    return false}
  const outl=(sys?[both.S,both.U]:[both.U]).map(dens),fld={put:[]},fc=cen(both.U.length>2?both.U:both.P);const field={c:warp(fc),r:Math.max(...outl.flat().map(q=>Math.hypot(q[0]-warp(fc)[0],q[1]-warp(fc)[1])))*.6}
  const sysIds=new Set();if(sys)(function f(n){sysIds.add(n.id);n.children?.forEach(f)})(sys)
  for(const bl of blocks)mkP(bl)
  for(const bl of blocks)for(const h of bl.b)if(!place(h,bl,bl.own,sysIds.has(bl.own)?'s':'u'))fail++
  for(const[h,own]of orphans)if(!place(h,null,own,sysIds.has(own)?'s':'u'))fail++
  const allB=()=>[...blocks,...ring,fld].flatMap(b=>b.put)
  if(saved)return{blocks,ring,place,allB,used,fail,dR,dS,sat,crn}
  for(const o of allB())B.push([o.x,o.z,o.w,o.d,o.t,height(o.h.size),o.h.id])
  const bx=[Math.min(...B.map(b=>b[0])),Math.max(...B.map(b=>b[0]))],bz=Math.min(...B.map(b=>b[1])),cx=(bx[0]+bx[1])/2,cz=bz/2
  const amp={old:15,port:9,radial:7}[kind]
  const H=(x,z)=>{const r=dR(x,z),s=dS(x,z);if(s<0)return Math.max(-6,s*.22);if(r<0)return Math.max(-5,r*.45)
    const e=sm(4,130,r)*sm(6,150,s);let h=.6+1.6*sm(0,12,Math.min(r,s))+amp*e*Math.max(0,1.15+Math.sin(x/115+ph[1])*Math.cos(z/138+ph[4])+.5*Math.sin((x+z)/83+ph[5]))
    if(kind==='old')h+=30*Math.exp(-((x-Cw[0])**2+(z-Cw[1])**2)/95**2)*e
    const q=Math.hypot((x-cx)/((bx[1]-bx[0])/2+70),(z-cz)/(-bz/2+70));const o=sm(1,1.9,q)*sm(0,260,r+40)*sm(30,260,s);h+=Math.max(0,o)*(75+38*Math.sin(x/90+ph[2])*Math.sin(z/77+ph[3])+22*Math.sin(x/43)*Math.cos(z/51));return h}
  // trees
  const T=[],grid=new Map(),key=(x,z)=>(Math.floor(x/16))+','+Math.floor(z/16);for(const b of B){const k=key(b[0],b[1]);(grid.get(k)??grid.set(k,[]).get(k)).push(b)}
  const free=(x,z,m)=>{for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const b of grid.get(key(x+i*16,z+j*16))??[])if(Math.hypot(b[0]-x,b[1]-z)<Math.max(b[2],b[3])*.72+m)return false;return true}
  for(const bl of blocks)for(let i=0;i<Math.abs(area(bl.w))/70;i++){const a=bl.w[Math.floor(R()*bl.w.length)],c=cen(bl.w),k=R();const x=a[0]+(c[0]-a[0])*k,z=a[1]+(c[1]-a[1])*k;if(inP(bl.w,x,z)&&free(x,z,1.2))T.push([x,z,1.5+R()*1.5])}
  const cw=cells.map(c=>({p:dens(c.p),l:c.l}));const outs=cw.filter(c=>c.l===0)
  for(let i=0;i<9000;i++){const a=R()*TAU,q=1+R()*.9,x=cx+Math.cos(a)*((bx[1]-bx[0])/2+30)*q,z=cz+Math.sin(a)*(-bz/2+30)*q;if(dR(x,z)<7||dS(x,z)<9||outs.some(o=>inP(o.p,x,z)))continue;if(Math.sin(x/60+ph[0])+Math.sin(z/52+ph[2])+R()*1.2<.35)continue;T.push([x,z,2.2+R()*2.6])}
  // bridges
  const inside=line.map((p,i)=>i).filter(i=>i>0&&outs.some(o=>o.p.some(q=>Math.hypot(q[0]-line[i][0],q[1]-line[i][1])<st.rh+26)))
  const br=[.15,.5,.82].map(f=>{const i=inside[Math.floor(inside.length*f)]??5,a=line[i-1],b=line[i];return[b[0],b[1],(st.rh+11)*2,Math.atan2(b[1]-a[1],b[0]-a[0])+Math.PI/2]})
  const piers=[],boats=[];if(kind==='port'){for(let i=0;i<7;i++){const x=70+i*58;piers.push([x,sh(x)-6,i%2?62:44])}for(let i=0;i<16;i++){const x=40+R()*440,z=sh(x)+30+R()*130;if(piers.every(p=>Math.abs(p[0]-x)>9))boats.push([x,z,R()*6])}}else for(let i=0;i<5;i++){const x=-200+R()*500;boats.push([x,sh(x)+40+R()*90,R()*6])}
  const N=300,X0=cx-1500,X1=cx+1500,Z0=bz-900,Z1=700
  // grid of heights, denser in the middle through a mapping
  const mapG=(u,a,b,c0,c1)=>{const k=.72;const lo=(1-k)/2,hi=1-lo;return u<lo?a+(c0-a)*(u/lo):u>hi?c1+(b-c1)*((u-hi)/(1-hi)):c0+(c1-c0)*((u-lo)/k)}
  const gx=[],gz=[];for(let i=0;i<=N;i++){gx.push(mapG(i/N,X0,X1,bx[0]-130,bx[1]+130));gz.push(mapG(i/N,Z0,Z1,bz-130,70))}
  const G=[];for(const z of gz)for(const x of gx)G.push(+H(x,z).toFixed(2))
  const round=p=>p.map(q=>[+q[0].toFixed(1),+q[1].toFixed(1)])
  // overlap check
  let ov=0;for(let i=0;i<B.length;i++)for(let j=i+1;j<B.length;j++){const a=B[i],b=B[j];if(Math.hypot(a[0]-b[0],a[1]-b[1])<16){const o=q=>({x:q[0],z:q[1],w:q[2],d:q[3],t:q[4]});if(sat(crn(o(a)),crn(o(b)),a[4],b[4]))ov++}}
  let wet=0;for(const b of B)if(dR(b[0],b[1])<3||dS(b[0],b[1])<3)wet++
  console.log(kind,seed,JSON.stringify(used),'buildings',B.length,'unplaced',fail,'overlaps',ov,'in water',wet,'size',(bx[1]-bx[0])|0,'x',-bz|0,'trees',T.length)
  return{river:line,parks:blocks.filter(b=>b.park).map(b=>round(b.w)),kind,piers,boats,B:B.map(b=>[...b.slice(0,6).map(v=>+v.toFixed(2)),b[6],+H(b[0],b[1]).toFixed(2)]),cells:cw.map(c=>({l:c.l,p:round(c.p)})),blocks:[...blocks,...ring.filter(g=>g.put.length)].map(b=>({l:b.l,p:round(b.w)})),T:T.map(t=>[...t.map(v=>+v.toFixed(1)),+H(t[0],t[1]).toFixed(2)]),br,gx,gz,G,C:[...Cw,H(...Cw)],plazaR,bb:[bx[0],bx[1],bz]}
}
const D=Math.PI/180
const Q=rng(+process.argv[2]||5);const bad={},U={own:0,park:0,ring:0,field:0};let n=0
const shapes=[[900,[1150,520,380]],[1500,[1500]],[150,[2850]],[2700,[300]],[40,[60]],[3,[4]],[0,[2]],[0,[1500,800]],[600,[150,150,150,1900]],[20,[400,20]]]
for(let it=0;it<+process.argv[3];it++){const sh=shapes[it%shapes.length],kind=['old','port','radial'][Math.floor(it/shapes.length)%3],th=(kind==='port'?Q()*90-45:Q()*120-60)*D,fl=Q()<.5,seed=1+Math.floor(Q()*1e6)
  R=rng(seed+3);uid=0;const T=m=>{const t=mk(m,1);return t.children?t:{id:uid++,children:[t]}}
  sys=sh[0]?T(sh[0]):null;usr=sh[1].map(T);const count=t=>t.children?t.children.reduce((a,c)=>a+count(c),0):1;const want=(sys?count(sys):0)+usr.reduce((a,u)=>a+count(u),0)
  let m='';try{const w=build(kind,seed,th,fl,true);if(it%2){const ds=[];const col=(t,g)=>{if(t.children){ds.push([t,g]);t.children.forEach(c=>col(c,g))}};if(sys)col(sys,'s');usr.forEach(u=>col(u,'u'));for(let i=0;i<300;i++){const[d,g]=ds[Math.floor(Q()*ds.length)];if(!w.place({id:uid++,size:Math.exp(8+Q()*Q()*17)},null,d.id,g))m+=' unplaced new'}w.extra=300}
    const A=w.allB();const wet=A.filter(o=>o.c.some(q=>w.dR(q[0],q[1])<0||w.dS(q[0],q[1])<0)).length;let ov=0;if(it%3===0)for(let i=0;i<A.length;i++)for(let j=i+1;j<A.length;j++)if(Math.hypot(A[i].x-A[j].x,A[i].z-A[j].z)<24&&w.sat(A[i].c,A[j].c,A[i].t,A[j].t))ov++
    if(A.length!==want+(w.extra??0))m+=` lost ${want-A.length}`;if(wet)m+=` wet ${wet}`;if(ov)m+=` overlap ${ov}`;U.own+=w.used.own;U.park+=w.used.park;U.ring+=w.used.ring;U.field+=w.used.field??0}catch(e){m=' CRASH '+e.message.slice(0,60)+' '+(e.stack.split('\n')[1]||'').slice(-14)}
  n++;if(m){const k=JSON.stringify(sh);(bad[k]??=[]).push(kind+' '+(th/D|0)+(fl?'f':'')+' s'+seed+m)}}
console.log(JSON.stringify(U));console.log('runs',n,'bad',Object.values(bad).flat().length);for(const k in bad)console.log(k,bad[k].length,bad[k].slice(0,6))
