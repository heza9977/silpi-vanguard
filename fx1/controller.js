// Simulation-only harness copy of FX1 V5.3.6. Not a production controller and not deployed.
// SILPI VANGUARD FX1 V5.3.6 — adaptive Hunter/Holder counter doctrine
// Derived from V5.3.5. Experimental and NOT ranked-validated; paired against V5.3.5 and V6.
// Keep this file isolated from the root controller.js until approved.
//
// Safety: no network calls, credentials, filesystem access, or external dependencies.
// Uses only the Battle.Training controller hooks and observation fields already used
// by the current repository controller.

// Immutable configuration for a single independent validation.
const ROUTE = true;

const FP = 65536;
const FULL = 4096;
const OFFS = [0,256,-256,512,-512,768,-768,1024,-1024,1280,-1280,1536,-1536];
const dist = (a,b,c,d) => Math.hypot(c-a,d-b);
const angle = (a,b,c,d) => Math.round(Math.atan2(d-b,c-a)*FULL/(2*Math.PI)) & (FULL-1);
const diff = (a,b) => { const d=(b-a)&(FULL-1); return d>FULL/2 ? d-FULL : d; };

let rules, map, side, COS, SIN, canMove = false, tickCounter = 0;
let objectives = [];

function tile(x,y) { return [Math.floor(x/FP), Math.floor(y/FP)]; }
function pass(x,y) {
  if(x<0||y<0)return false;
  const tx=Math.floor(x/FP), ty=Math.floor(y/FP);
  return tx>=0 && ty>=0 && tx<map.width && ty<map.height &&
    (rules.terrainSpeed[map.terrain[ty*map.width+tx]] || 0)>0;
}

// FX1-A: terrain-weighted Dijkstra field. Movement cost is derived from the
// rules' terrainSpeed table; impassable tiles remain excluded.
function buildField(goal) {
  const n=map.width*map.height, d=new Float64Array(n);
  d.fill(Infinity);
  let [gx,gy]=tile(goal[0],goal[1]);
  gx=Math.max(0,Math.min(map.width-1,gx));
  gy=Math.max(0,Math.min(map.height-1,gy));
  if(!pass((gx+.5)*FP,(gy+.5)*FP)) {
    let best=-1,bd=Infinity;
    for(let y=0;y<map.height;y++) for(let x=0;x<map.width;x++) {
      if(pass((x+.5)*FP,(y+.5)*FP)) {
        const z=(x-gx)**2+(y-gy)**2;
        if(z<bd){bd=z;best=y*map.width+x;}
      }
    }
    if(best<0)return d;
    gx=best%map.width;gy=Math.floor(best/map.width);
  }
  // Binary min-heap uses parallel arrays; no per-node tuple allocations.
  const heapNode=[],heapCost=[];
  const push=(node,cost)=>{
    let i=heapNode.length;
    heapNode.push(node);heapCost.push(cost);
    while(i>0){
      const p=(i-1)>>1;
      if(heapCost[p]<=cost)break;
      heapNode[i]=heapNode[p];heapCost[i]=heapCost[p];i=p;
    }
    heapNode[i]=node;heapCost[i]=cost;
  };
  let poppedCost=0;
  const pop=()=>{
    const node=heapNode[0],cost=heapCost[0];
    const lastNode=heapNode.pop(),lastCost=heapCost.pop();
    if(heapNode.length){
      let i=0;
      while(true){
        const l=i*2+1,r=l+1;
        if(l>=heapNode.length)break;
        let s=l;
        if(r<heapNode.length&&heapCost[r]<heapCost[l])s=r;
        if(heapCost[s]>=lastCost)break;
        heapNode[i]=heapNode[s];heapCost[i]=heapCost[s];i=s;
      }
      heapNode[i]=lastNode;heapCost[i]=lastCost;
    }
    poppedCost=cost;
    return node;
  };
  const relax=(j,cost)=>{
    const speed=rules.terrainSpeed[map.terrain[j]]||0;
    if(speed<=0)return;
    const nc=cost+1/Math.max(speed,0.01);
    if(nc<d[j]){d[j]=nc;push(j,nc);}
  };
  const start=gy*map.width+gx;d[start]=0;push(start,0);
  while(heapNode.length){
    const i=pop(),cost=poppedCost;
    if(cost!==d[i])continue;
    const x=i%map.width,y=Math.floor(i/map.width);
    if(x>0)relax(i-1,cost);
    if(x<map.width-1)relax(i+1,cost);
    if(y>0)relax(i-map.width,cost);
    if(y<map.height-1)relax(i+map.width,cost);

  }
  return d;
}
// V5.1: compare longer routes on identical maps, with optional corner checks.

const CORNERS=true;
function horizon(h,u,field){return field?(map.family==='nature'?10:5):2;}
function pathPoint(u,field,steps) {
  let next=stepPoint(u,field);
  if(!ROUTE||!next)return next;
  for(let n=0;n<steps;n++){
    const p=stepPoint({x:next[0],y:next[1]},field);
    if(!p)break;
    const dx=p[0]-u.x,dy=p[1]-u.y;
    let clear=true;
    const checks=Math.max(8,Math.ceil(Math.hypot(dx,dy)*2/FP));
    for(let k=1;k<=checks;k++){
      const x=u.x+dx*k/checks,y=u.y+dy*k/checks;
      if(CORNERS&&(!pass(x-FP/4,y-FP/4)||!pass(x+FP/4,y+FP/4)||!pass(x-FP/4,y+FP/4)||!pass(x+FP/4,y-FP/4))){clear=false;break;}
      if(!pass(x-FP/4,y)||!pass(x+FP/4,y)||!pass(x,y-FP/4)||!pass(x,y+FP/4)){
        clear=false;break;
      }
    }
    if(!clear)break;
    next=p;
  }
  return next;
}
function stepPoint(u,field) {
  if(!field)return null;
  const x=(u.x/FP)|0,y=(u.y/FP)|0;
  if(x<0||y<0||x>=map.width||y>=map.height)return null;
  const i=y*map.width+x; let best=i,bd=field[i];
  const ns=[];
  if(x>0)ns.push(i-1);if(x<map.width-1)ns.push(i+1);
  if(y>0)ns.push(i-map.width);if(y<map.height-1)ns.push(i+map.width);

  for(const j of ns)if(field[j]<bd){bd=field[j];best=j;}
  if(best===i||!Number.isFinite(bd))return null;
  return [((best%map.width)+.5)*FP,(Math.floor(best/map.width)+.5)*FP];
}
// Track progress by entity. Recovery lasts eight movement frames.
let history=new Map(),delayedId=null;
const settings={
  "nature": {
    "pieces": [
      "apc",
      "mbt",
      "apc",
      "scout"
    ],
    "bias": 35,
    "adjust": 75,
    "survivorWeight": 18
  },
  "city": {
    "pieces": [
      "apc",
      "mbt",
      "engineer",
      "scout"
    ],
    "bias": 34,
    "stop": 0.8,
    "adjust": 75,
    "distribute": 105,
    "holderWeight": 34,
    "survivorWeight": 26
  },
  "bridge": {
    "pieces": [
      "apc",
      "mbt",
      "engineer",
      "scout"
    ],
    "local": 220,
    "adjust": 150,
    "distribute": 115,
    "holderWeight": 40,
    "survivorWeight": 28
  }
};
let CFG={};
function configure(h){
  const family=h.map?.family||h.family;
  // Public Armor ladder is Season 2; Season 3 has explicit map-family drafts.
  // Use a legal combined-arms fallback when the map has no S3 family label.
  CFG=settings[family]||{
    pieces:['apc','mbt','missile'],
    bias:34,
    adjust:75,
    distribute:105,
    survivorWeight:20,
    plan:100
  };
}

let home=null,loss=false,opoints=[],routes=[],slots=new Map(),lastPlan=-1,teamSize=0,ownerSignature=null;
let enemySeen=new Map(),opponentStyle='unknown';
// One cached distance field per control point. Slot ownership is per ID.
function plan(units){
  const active=(units||[]).filter(u=>u.alive&&u.side===side);
  if(!active.length||!routes.length)return;
  if(CFG.local && !home){
    const origin=active[0];
    const cell=Math.floor(origin.y/FP)*map.width+Math.floor(origin.x/FP);
    const priority=routes.map((r,k)=>[k,r.field[cell]]).sort((a,b)=>a[1]-b[1]);
    home=priority.map(x=>x[0]);
  }
  const now=active.filter(u=>u.id!==delayedId||tickCounter>=(CFG.delay||0));
  // Detect objective ownership before evaluating the planning cadence.
  // This ordering avoids a temporal-dead-zone reference on the first tick.
  const signature=(opoints||[]).map(p=>p.owner).join(",");
  const ownershipChanged=signature!==ownerSignature;
  if(ownershipChanged)ownerSignature=signature;
  // Re-plan immediately when an objective changes hands rather than waiting
  // for the normal 100-tick cadence.
  if(teamSize===now.length && !ownershipChanged && tickCounter-lastPlan<(CFG.plan||100))return;
  lastPlan=tickCounter; teamSize=now.length;
  const next=new Map(), counts=routes.map(()=>0);
  for(const u of now){
    const prev=slots.get(u.id);
    if(prev!=null){
      const r=routes[prev],d=dist(u.x,u.y,...r.goal);
      if(d<=r.obj.radius&&counts[prev]===0&&(!loss||!CFG.adjust||opoints[prev]?.owner===side)){
        next.set(u.id,prev);counts[prev]++;
      }
    }
  }
  // Allocate nearest unfilled points first, keeping prior assignments on ties.
  const todo=now.filter(u=>!next.has(u.id));
  while(todo.length){
    let best=Infinity,ui=0,ri=0;
    for(let n=0;n<todo.length;n++){
      const u=todo[n],cell=Math.floor(u.y/FP)*map.width+Math.floor(u.x/FP);
      for(let k=0;k<routes.length;k++){
        const r=routes[k],prev=slots.get(u.id);
        if(!Number.isFinite(r.field[cell]))continue;
        const d=dist(u.x,u.y,...r.goal)/FP;
        const center=dist(...r.goal,map.width*FP/2,map.height*FP/2)<7*FP;
        const fit=(u.kind==='apc'?(center?1:-1):u.kind==='scout'?(center?-1:1):0)*(CFG.bias||0);
        const shift=loss&&CFG.adjust&&opoints[k]?.owner===1-side?CFG.adjust:0;
        const rank=home?home.indexOf(k):0;
        const zone=rank===routes.length-1&&home&&!loss?CFG.local:0;
        const prefer=home&&rank===0&&u.kind==='apc'?45:0;
        // Against a confirmed Holder, preserve APC pressure on the highest-value
        // enemy-held objective rather than chasing low-value contacts.
        const holderBias=opponentStyle==='holder'&&opoints[k]?.owner===1-side
          ? -(r.obj.weight||1)*(CFG.holderWeight||20)*(u.kind==='apc'?1.5:1)
          : 0;
        const survivorBias=now.length<=2?-(r.obj.weight||1)*(CFG.survivorWeight||18):0;
        const cost=zone-prefer+fit-shift+holderBias+survivorBias+d+counts[k]*(CFG.distribute||105)+(prev!=null&&prev!==k?12:0);
        if(cost<best){best=cost;ui=n;ri=k;}
      }
    }
    const u=todo.splice(ui,1)[0];
    if(Number.isFinite(best)){next.set(u.id,ri);counts[ri]++;}
  }
  slots=next;
}
function move(u,goal,order,field) {
  if(!goal||!canMove){history.delete(u.id);return;}
  let h=history.get(u.id);
  if(!h||h.goalX!==goal[0]||h.goalY!==goal[1]){
    h={goalX:goal[0],goalY:goal[1],x:u.x,y:u.y,n:0,recover:0,turn:1};
    history.set(u.id,h);
  }
  if(++h.n>=40){
    if(dist(h.x,h.y,u.x,u.y)<FP/3){
      h.recover=8;h.turn=-h.turn;h.samples=undefined;
    }
    h.n=0;h.x=u.x;h.y=u.y;
  }
  if(h.recover>0){
    h.recover--;order.throttle=-FP/2;order.steer=h.turn*FP;return;
  }
  const dest=dist(u.x,u.y,goal[0],goal[1])<FP ? goal : pathPoint(u,field,horizon(h,u,field))||goal;
  const want=angle(u.x,u.y,dest[0],dest[1]); let best=-1;
  const stride=1.5;
  for(const off of OFFS){
    const a=(want+off)&(FULL-1),cx=COS[a>>2],sy=SIN[a>>2];
    if(pass(u.x+cx*FP*stride,u.y+sy*FP*stride)&&pass(u.x+cx*FP*stride*2,u.y+sy*FP*stride*2)){best=a;break;}
  }
  if(best<0){order.throttle=-FP/2;order.steer=FP;return;}
  const spec=rules.units[u.kind],d=diff(u.heading,best);
  order.steer=Math.max(-FP,Math.min(FP,Math.round(d/spec.turnRate*FP)));
  order.throttle=Math.abs(d)>600?Math.round(FP*.35):FP;
  if(u.blocked){order.throttle=-FP;order.steer=FP;}
}

// FX1-B: score observed contacts by threat, not distance alone. All factors
// use fields already consumed by the baseline; no hidden opponent state.
function updateOpponentStyle(contacts){
  for(const c of contacts||[])enemySeen.set(c.id,c.kind);
  const counts={};
  for(const kind of enemySeen.values())counts[kind]=(counts[kind]||0)+1;
  if(counts.missile&&counts.drone)opponentStyle='hunter';
  else if(counts.engineer&&(counts.apc||counts.mbt))opponentStyle='holder';
  else if((counts.mbt||0)>=2&&(counts.scout||0)>=1)opponentStyle='brawler';
  else opponentStyle='unknown';
}
function clearFriendlyLane(u,p,units){
  const dx=p[0]-u.x,dy=p[1]-u.y,den=dx*dx+dy*dy;
  if(!den)return true;
  for(const f of units||[]){
    if(!f.alive||f.side!==side||f.id===u.id)continue;
    const t=Math.max(0,Math.min(1,((f.x-u.x)*dx+(f.y-u.y)*dy)/den));
    if(t<=0.03)continue;
    const ex=u.x+t*dx,ey=u.y+t*dy;
    const radius=rules.units[f.kind]?.radius||FP/2;
    if(dist(ex,ey,f.x,f.y)<radius+FP*0.2)return false;
  }
  return true;
}
function engineerDoctrine(u,o,order){
  if(u.kind!=='engineer')return;
  const charges=u.charges||{};
  const smokeRadius=rules.units.engineer.abilities?.smoke?.radius||6*FP;
  const activeSmoke=(o.smokes||[]).some(s=>s.until>tickCounter&&dist(s.x,s.y,u.x,u.y)<(s.radius||smokeRadius)+smokeRadius*0.35);
  const allies=(o.units||[]).filter(a=>a.alive&&a.side===side&&a.id!==u.id&&dist(a.x,a.y,u.x,u.y)<smokeRadius*0.8);
  const missileThreat=(o.contacts||[]).some(c=>c.kind==='missile'&&dist(c.x,c.y,u.x,u.y)<(rules.units.missile.gun.maxRange||40*FP));
  if(charges.smoke>0&&!activeSmoke&&allies.length&&missileThreat){
    order.ability='smoke';
    return;
  }
  const closeGround=(o.contacts||[]).some(c=>c.kind!=='drone'&&dist(c.x,c.y,u.x,u.y)<3*FP);
  const mineNearby=(o.mines||[]).some(m=>dist(m.x,m.y,u.x,u.y)<1.25*FP);
  if(charges.mine>0&&!mineNearby&&closeGround&&pass(u.x,u.y))order.ability='mine';
}
function chooseThreat(u,contacts) {
  let best=null,bestScore=-Infinity;
  const gun=rules.units[u.kind]?.gun||{};
  for(const c of contacts||[]){
    // MBT main guns cannot engage drones; avoid wasting a target slot on
    // an airborne contact that this weapon cannot damage.
    if(c.kind==='drone' && gun.antiAir===false)continue;
    const d=dist(u.x,u.y,c.x,c.y);
    const kindWeight=c.kind==='missile'?(opponentStyle==='hunter'?2.15:1.65):
      c.kind==='drone'?(opponentStyle==='hunter'&&gun.antiAir!==false?2.0:1.42):
      c.kind==='artillery'?1.38:
      c.kind==='mbt'?1.18:1;
    const locked=(u.lockTarget===c.id)?1.18:1;
    const score=(kindWeight*locked)/(Math.max(d/FP,1));
    if(score>bestScore){bestScore=score;best=c;}
  }
  // Keep lock continuity with bounded hysteresis. The previous version
  // always returned a visible locked contact, even when a much more urgent
  // threat appeared. Switch only when the alternative scores at least 35%
  // higher, avoiding both stale locks and rapid target oscillation.
  if(u.lockTarget){
    const locked=(contacts||[]).find(c=>c.id===u.lockTarget);
    if(locked){
      const ld=dist(u.x,u.y,locked.x,locked.y);
      if(locked.kind==='drone' && gun.antiAir===false){
        // Drop an invalid anti-air lock instead of preserving it.
      } else {
      const kindWeight=locked.kind==='missile'?(opponentStyle==='hunter'?2.15:1.65):
        locked.kind==='drone'?(opponentStyle==='hunter'&&gun.antiAir!==false?2.0:1.42):
        locked.kind==='artillery'?1.38:
        locked.kind==='mbt'?1.18:1;
      const lockScore=(kindWeight*1.18)/Math.max(ld/FP,1);
      if(!best || best.id===locked.id || bestScore<=lockScore*1.15){
        return {c:locked,d:ld};
      }
      }
    }
  }
  return best?{c:best,d:dist(u.x,u.y,best.x,best.y)}:null;
}
function incomingEscape(u,incoming) {
  let threat=null,score=Infinity;
  for(const s of incoming||[]){
    if(!Number.isFinite(s.x)||!Number.isFinite(s.y)||!Number.isFinite(s.ticks))continue;
    const d=dist(u.x,u.y,s.x,s.y);
    const radius=(rules.units[u.kind]?.radius||FP/2)+3.8*FP;
    if(s.ticks<=25&&d<radius){
      const urgency=d+Math.max(0,s.ticks)*FP*0.08;
      if(urgency<score){score=urgency;threat=s;}
    }
  }
  if(!threat)return null;
  let dx=u.x-threat.x,dy=u.y-threat.y,n=Math.hypot(dx,dy);
  if(n<1){dx=u.x-map.width*FP/2;dy=u.y-map.height*FP/2;n=Math.hypot(dx,dy)||1;}
  const reach=4.5*FP;
  const x=Math.max(FP,Math.min((map.width-1)*FP,u.x+dx/n*reach));
  const y=Math.max(FP,Math.min((map.height-1)*FP,u.y+dy/n*reach));
  return [Math.round(x),Math.round(y)];
}
function lead(c,flight){
  const r=c.heading*2*Math.PI/FULL;
  return [Math.round(c.x+Math.cos(r)*c.speed*flight),Math.round(c.y+Math.sin(r)*c.speed*flight)];
}

globalThis.controller={
  draft(h){
    configure(h);
    return CFG.pieces||['apc','apc','apc','apc'];
  },
  hello(h){
    configure(h);
    rules=h.rules;map=h.map;side=h.side;objectives=h.objectives||[];
    COS=new Float32Array(1024);SIN=new Float32Array(1024);
    for(let i=0;i<1024;i++){const a=i*2*Math.PI/1024;COS[i]=Math.cos(a);SIN[i]=Math.sin(a);}
    home=null;loss=false;opoints=[];history.clear();tickCounter=0;slots.clear();lastPlan=-1;teamSize=0;ownerSignature=null;enemySeen.clear();opponentStyle='unknown';
    routes=objectives.map(obj=>({obj,goal:[obj.x,obj.y],field:buildField([obj.x,obj.y])}));
    const initial=(h.units||[]).filter(u=>u.side===side);
    delayedId=CFG.delay&&initial.length?initial[initial.length-1].id:null;
    plan(h.units);
  },
  tick(o){
    canMove=o.canMove;
    ++tickCounter;
    if(CFG.delay&&delayedId===null&&o.units.length){
      const initial=o.units.filter(u=>u.side===side);
      delayedId=initial.length?initial[initial.length-1].id:null;
    }
    opoints=o.objectives||[];
    updateOpponentStyle(o.contacts);
    if(o.score)loss=o.score[side]+(CFG.gap||60)<o.score[1-side];
    plan(o.units);
    const orders=[];
    for(const u of o.units||[]){
      if(!u.alive)continue;

      const spec=rules.units[u.kind],hit=chooseThreat(u,o.contacts),c=hit&&hit.c,d=hit&&hit.d;
      const order={id:u.id};
      let goal=null;
      if(c){
        const range=spec.gun.maxRange||0;
        if(spec.gun.mode==='direct'){
          const flight=Math.max(1,Math.round(d/(spec.gun.shellSpeed||FP))),p=lead(c,flight);
          order.aimAt=p;const a=angle(u.x,u.y,p[0],p[1]);
          const laneClear=clearFriendlyLane(u,p,o.units);
          if(u.reload===0&&u.ammo!==0&&Math.abs(diff(u.turret,a))<=spec.gun.aimTolerance&&d<=range&&laneClear)order.fire=true;
        } else if(spec.gun.mode==='lock' || u.kind==='missile'){
          order.target=c.id;
          if(u.lockTarget===c.id&&u.lockTicks>=(spec.gun.lockTicks||40)&&u.ammo!==0)order.fire=true;
        }
      }
      const route=routes[slots.get(u.id)];
      goal=route?.goal||null;
      if(route&&dist(u.x,u.y,...goal)<=route.obj.radius*(CFG.stop||1))goal=null;
      engineerDoctrine(u,o,order);
      const escape=incomingEscape(u,o.incoming);
      if(escape)goal=escape;
      move(u,goal,order,escape?null:route?.field);orders.push(order);
    }
    return {units:orders};
  }
};
