const FP=65536,FULL=4096;
let rules,map,side,spawn,centre,apcGoal,mbtGoal,artyGoal,apcField,mbtField,artyField,oCanMove=false,COS,SIN;
const OFFS=[0,256,-256,512,-512,768,-768,1024,-1024,1280,-1280,1536,-1536];
const dist=(a,b,c,d)=>Math.hypot(c-a,d-b);
const angle=(a,b,c,d)=>Math.round(Math.atan2(d-b,c-a)*FULL/(2*Math.PI))&(FULL-1);
const diff=(a,b)=>{let d=(b-a)&(FULL-1);return d>FULL/2?d-FULL:d};
const tile=(x,y)=>[Math.floor(x/FP),Math.floor(y/FP)];
function pass(x,y){const tx=(x/FP)|0,ty=(y/FP)|0;return tx>=0&&ty>=0&&tx<map.width&&ty<map.height&&(rules.terrainSpeed[map.terrain[ty*map.width+tx]]||0)>0}
function buildField(goal){
 const n=map.width*map.height,d=new Uint16Array(n);d.fill(65535);
 let [gx,gy]=tile(goal[0],goal[1]);gx=Math.max(0,Math.min(map.width-1,gx));gy=Math.max(0,Math.min(map.height-1,gy));
 if(!pass((gx+.5)*FP,(gy+.5)*FP)){
  let bd=Infinity,bi=-1;
  for(let y=0;y<map.height;y++)for(let x=0;x<map.width;x++)if(pass((x+.5)*FP,(y+.5)*FP)){const z=(x-gx)**2+(y-gy)**2;if(z<bd){bd=z;bi=y*map.width+x}}
  if(bi<0)return d;gx=bi%map.width;gy=Math.floor(bi/map.width);
 }
 const q=new Int32Array(n);let h=0,t=0,start=gy*map.width+gx;q[t++]=start;d[start]=0;
 while(h<t){const i=q[h++],x=i%map.width,y=Math.floor(i/map.width),v=d[i]+1;
  if(x>0){const j=i-1;if(d[j]===65535&&pass((x-.5)*FP,(y+.5)*FP)){d[j]=v;q[t++]=j}}
  if(x<map.width-1){const j=i+1;if(d[j]===65535&&pass((x+1.5)*FP,(y+.5)*FP)){d[j]=v;q[t++]=j}}
  if(y>0){const j=i-map.width;if(d[j]===65535&&pass((x+.5)*FP,(y-.5)*FP)){d[j]=v;q[t++]=j}}
  if(y<map.height-1){const j=i+map.width;if(d[j]===65535&&pass((x+.5)*FP,(y+1.5)*FP)){d[j]=v;q[t++]=j}}
 }
 return d;
}
function pathPoint(u,f){
 if(!f)return null;const x=(u.x/FP)|0,y=(u.y/FP)|0;if(x<0||y<0||x>=map.width||y>=map.height)return null;
 const i=y*map.width+x;let best=i,bd=f[i],j;
 if(x>0&&(j=i-1)>=0&&f[j]<bd){bd=f[j];best=j}
 if(x<map.width-1&&(j=i+1)>=0&&f[j]<bd){bd=f[j];best=j}
 if(y>0&&(j=i-map.width)>=0&&f[j]<bd){bd=f[j];best=j}
 if(y<map.height-1&&(j=i+map.width)>=0&&f[j]<bd){bd=f[j];best=j}
 if(best===i||bd===65535)return null;
 return [((best%map.width)+.5)*FP,(Math.floor(best/map.width)+.5)*FP];
}
function move(u,goal,order,field){
 if(!goal||!oCanMove)return;
 const path=pathPoint(u,field),dest=path||goal;
 const want=angle(u.x,u.y,dest[0],dest[1]);let best=-1;
 for(const off of OFFS){const a=(want+off)&(FULL-1),cx=COS[a>>2],sy=SIN[a>>2];
  if(pass(u.x+cx*FP*1.5,u.y+sy*FP*1.5)&&pass(u.x+cx*FP*3,u.y+sy*FP*3)){best=a;break}
 }
 if(best<0){order.throttle=-FP/2;order.steer=FP;return}
 const d=diff(u.heading,best),spec=rules.units[u.kind];
 order.steer=Math.max(-FP,Math.min(FP,Math.round(d/spec.turnRate*FP)));
 order.throttle=Math.abs(d)>600?Math.round(FP*.35):FP;
 if(u.blocked){order.throttle=-FP;order.steer=FP}
}
function nearest(u,contacts){
 let best=null,bs=Infinity;
 for(const c of contacts){const d=dist(u.x,u.y,c.x,c.y),p=(c.kind==='artillery'||c.kind==='missile' ? .75 : 1);
  const s=d*p;if(s<bs){bs=s;best=c}
 }
 if(u.lockTarget){const q=contacts.find(x=>x.id===u.lockTarget);if(q)return {c:q,d:dist(u.x,u.y,q.x,q.y)}}
 return best?{c:best,d:dist(u.x,u.y,best.x,best.y)}:null;
}
function lead(c,flight){const r=c.heading*2*Math.PI/FULL;return [Math.round(c.x+Math.cos(r)*c.speed*flight),Math.round(c.y+Math.sin(r)*c.speed*flight)]}
globalThis.controller={
 draft(h){return ['apc','mbt','missile']},
 hello(h){
  rules=h.rules;map=h.map;side=h.side;
  COS=new Float32Array(1024);SIN=new Float32Array(1024);
  for(let i=0;i<1024;i++){const a=i*2*Math.PI/1024;COS[i]=Math.cos(a);SIN[i]=Math.sin(a)}
  const us=h.units||[];spawn=[us.reduce((s,u)=>s+u.x,0)/us.length,us.reduce((s,u)=>s+u.y,0)/us.length];
  const mx=map.width*FP/2,my=map.height*FP/2;
  const all=h.objectives||[],near=all.reduce((b,x)=>!b||dist(x.x,x.y,mx,my)<dist(b.x,b.y,mx,my)?x:b,null);
  centre=near&&dist(near.x,near.y,mx,my)<5*FP?near:null;
  const flanks=centre?all.filter(x=>x!==centre):all.slice();
  apcGoal=flanks.sort((a,b)=>dist(spawn[0],spawn[1],a.x,a.y)-dist(spawn[0],spawn[1],b.x,b.y))[0]||centre;
  mbtGoal=centre&&flanks.length?centre:flanks.sort((a,b)=>dist(spawn[0],spawn[1],b.x,b.y)-dist(spawn[0],spawn[1],a.x,a.y))[0]||apcGoal;
  const v=[mbtGoal.x-spawn[0],mbtGoal.y-spawn[1]],len=Math.hypot(...v)||1;
  artyGoal=[Math.round(mbtGoal.x-v[0]/len*12*FP),Math.round(mbtGoal.y-v[1]/len*12*FP)];
  apcField=buildField([apcGoal.x,apcGoal.y]);mbtField=buildField([mbtGoal.x,mbtGoal.y]);artyField=buildField(artyGoal);
 },
 tick(o){
  oCanMove=o.canMove;const units=[];
  for(const u of o.units){
   if(!u.alive)continue;
   const spec=rules.units[u.kind],hit=nearest(u,o.contacts),c=hit?.c,d=hit?.d,order={id:u.id};
   let goal=u.kind==='apc'&&apcGoal?[apcGoal.x,apcGoal.y]:u.kind==='mbt'&&mbtGoal?[mbtGoal.x,mbtGoal.y]:(u.kind==='missile'?artyGoal:null);
   if(c){
    const range=spec.gun.maxRange||0,min=spec.gun.minRange||0;
    if(u.kind==='missile'){
     if(d<min*1.5)goal=[u.x*2-c.x,u.y*2-c.y];
     else if(d>range*.85)goal=artyGoal;else goal=null;
     if(d>=min&&d<=range){order.target=c.id;order.aimAt=[c.x,c.y];if(u.lockTarget===c.id&&u.lockTicks>=spec.gun.lockTicks&&u.reload===0&&u.ammo!==0)order.fire=true}
    }else if(u.kind==='artillery'){
     if(d<min*1.5)goal=[u.x*2-c.x,u.y*2-c.y];
     else if(d>range*.8)goal=artyGoal;else goal=null;
     if(d>=min&&d<=range&&u.reload===0&&u.ammo!==0){
      const p=lead(c,40+Math.round(d/FP)),pd=dist(u.x,u.y,p[0],p[1]),splash=spec.gun.splash||0;
      let friendly=false;for(const f of o.units)if(f.alive&&f.side===side&&dist(f.x,f.y,p[0],p[1])<splash){friendly=true;break}
      if(!friendly&&pd>=min+FP&&pd<=range-FP)order.fire=p;
     }
    }else if(spec.gun.mode==='direct'){
     const flight=Math.max(1,Math.round(d/(spec.gun.shellSpeed||FP))),p=lead(c,flight);
     order.aimAt=p;const a=angle(u.x,u.y,p[0],p[1]);
     if(u.reload===0&&u.ammo!==0&&Math.abs(diff(u.turret,a))<=spec.gun.aimTolerance&&d<=range)order.fire=true;

    }
   }
   if(u.kind==='apc'&&apcGoal&&dist(u.x,u.y,apcGoal.x,apcGoal.y)<=apcGoal.radius)goal=null;
   if(u.kind==='mbt'&&mbtGoal&&dist(u.x,u.y,mbtGoal.x,mbtGoal.y)<=mbtGoal.radius&&(!c||d<spec.gun.maxRange*.8))goal=null;
   const field=u.kind==='apc'?apcField:u.kind==='mbt'?mbtField:((u.kind==='artillery'||u.kind==='missile')&&(!c||d>spec.gun.maxRange*.8)?artyField:null);
   move(u,goal,order,field);units.push(order);
  }
  return {units};
 }
};
