// FX1 V5.2, map-based dispatch. Select once at draft and keep the same controller.
// When the platform omits the family during draft, prefer Fixed.
function fixedPolicy(){
// SILPI VANGUARD FX1 V5 Confidence Lab — experimental controller candidate
// Derived from the repository baseline. Experimental and NOT ranked-validated.
// Keep this file isolated from the root controller.js until approved.
//
// Safety: no network calls, credentials, filesystem access, or external dependencies.
// Uses only the Battle.Training controller hooks and observation fields already used
// by the current repository controller.

// The lab toggles one feature per candidate, without changing the opponent logic.
const ROUTE = true;
const NEAR = false;
const FP = 65536;
const FULL = 4096;
const OFFS = [0,256,-256,512,-512,768,-768,1024,-1024,1280,-1280,1536,-1536];
const dist = (a,b,c,d) => Math.hypot(c-a,d-b);
const angle = (a,b,c,d) => Math.round(Math.atan2(d-b,c-a)*FULL/(2*Math.PI)) & (FULL-1);
const diff = (a,b) => { const d=(b-a)&(FULL-1); return d>FULL/2 ? d-FULL : d; };

let rules, map, side, COS, SIN, canMove = false, tickCounter = 0;
let objectives = [], roleGoals = {}, fields = {};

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
// "Yakin menang": retain a route only when measured progress supports it.
// A short trail is used until two consecutive samples show improvement.
// "Pertempuran": preserve the objective, revise the route after a blocked sample.
const ADAPT = false;
function horizon(h,u,field){
  if(!field)return 2;
  if(!ADAPT)return 5;
  const i=Math.floor(u.y/FP)*map.width+Math.floor(u.x/FP);
  const cost=field[i];
  if(!Number.isFinite(cost)||u.blocked){
    h.trend=0;h.samples=0;h.cost=cost;return 2;
  }
  if(h.samples===undefined){h.samples=0;h.cost=cost;h.trend=0;}
  if(++h.samples>=20){
    h.trend=cost<h.cost?Math.min(2,h.trend+1):0;
    h.samples=0;h.cost=cost;
  }
  return h.trend===2?5:2;
}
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
let history=new Map();
function move(u,goal,order,field) {
  if(!goal||!canMove){history.delete(u.id);return;}
  let h=history.get(u.id);
  if(!h||h.goal!==goal){
    h={goal,x:u.x,y:u.y,n:0,recover:0,turn:1};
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
  for(const off of OFFS){
    const a=(want+off)&(FULL-1),cx=COS[a>>2],sy=SIN[a>>2];
    if(pass(u.x+cx*FP*1.5,u.y+sy*FP*1.5)&&pass(u.x+cx*FP*3,u.y+sy*FP*3)){best=a;break;}
  }
  if(best<0){order.throttle=-FP/2;order.steer=FP;return;}
  const spec=rules.units[u.kind],d=diff(u.heading,best);
  order.steer=Math.max(-FP,Math.min(FP,Math.round(d/spec.turnRate*FP)));
  order.throttle=Math.abs(d)>600?Math.round(FP*.35):FP;
  if(u.blocked){order.throttle=-FP;order.steer=FP;}
}

// FX1-B: score observed contacts by threat, not distance alone. All factors
// use fields already consumed by the baseline; no hidden opponent state.
function chooseThreat(u,contacts) {
  let best=null,bestScore=-Infinity;
  for(const c of contacts||[]){
    const d=dist(u.x,u.y,c.x,c.y);
    const kindWeight=(c.kind==='artillery'||c.kind==='missile')?1.25:1;
    const locked=(u.lockTarget===c.id)?1.18:1;
    const score=(kindWeight*locked)/(Math.max(d/FP,1));
    if(score>bestScore){bestScore=score;best=c;}
  }
  if(u.lockTarget){
    const locked=(contacts||[]).find(c=>c.id===u.lockTarget);
    if(locked)return {c:locked,d:dist(u.x,u.y,locked.x,locked.y)};
  }
  return best?{c:best,d:dist(u.x,u.y,best.x,best.y)}:null;
}
function lead(c,flight){
  const r=c.heading*2*Math.PI/FULL;
  return [Math.round(c.x+Math.cos(r)*c.speed*flight),Math.round(c.y+Math.sin(r)*c.speed*flight)];
}

// FX1-C: deterministic objective assignment with role separation and
// reassignment from currently observed unit positions at each tick.
function assignGoals(units) {
  const alive=(units||[]).filter(u=>u.alive&&u.side===side);
  const apcs=alive.filter(u=>u.kind==='apc');
  const mbts=alive.filter(u=>u.kind==='mbt');
  const missiles=alive.filter(u=>u.kind==='missile'||u.kind==='artillery');
  const centreCandidate=objectives.reduce((b,o)=>{
    const cx=map.width*FP/2,cy=map.height*FP/2;
    return !b||dist(o.x,o.y,cx,cy)<dist(b.x,b.y,cx,cy)?o:b;
  },null);
  const centre=centreCandidate&&dist(centreCandidate.x,centreCandidate.y,map.width*FP/2,map.height*FP/2)<5*FP?centreCandidate:null;
  const flanks=centre?objectives.filter(o=>o!==centre):objectives.slice();
  const nearest=(unit,list)=>{
    if(!unit||!list.length)return null;
    return list.reduce((b,o)=>!b||dist(unit.x,unit.y,o.x,o.y)<dist(unit.x,unit.y,b.x,b.y)?o:b,null);
  };
  const farthest=(unit,list)=>{
    if(!unit||!list.length)return null;
    return list.reduce((b,o)=>!b||dist(unit.x,unit.y,o.x,o.y)>dist(unit.x,unit.y,b.x,b.y)?o:b,null);
  };
  const apc=apcs[0],mbt=mbts[0],missile=missiles[0];
  const apcObj=nearest(apc,flanks.length?flanks:objectives);
  const mbtObj=NEAR?(nearest(mbt,objectives.filter(o=>o!==apcObj))||apcObj):
    centre&&flanks.length?centre:(farthest(mbt,objectives)||apcObj);
  const anchor=mbtObj||apcObj;
  let arty=null;
  if(anchor&&missile){
    const dx=anchor.x-missile.x,dy=anchor.y-missile.y,len=Math.hypot(dx,dy)||1;
    arty=[Math.round(anchor.x-dx/len*12*FP),Math.round(anchor.y-dy/len*12*FP)];
  }
  roleGoals={apc:apcObj?[apcObj.x,apcObj.y]:null,mbt:mbtObj?[mbtObj.x,mbtObj.y]:null,
    missile:arty|| (anchor?[anchor.x,anchor.y]:null),artillery:arty|| (anchor?[anchor.x,anchor.y]:null)};
  fields={};
  if(roleGoals.apc)fields.apc=buildField(roleGoals.apc);
  if(roleGoals.mbt)fields.mbt=buildField(roleGoals.mbt);
  if(roleGoals.missile)fields.support=buildField(roleGoals.missile);
}

return {
  draft(h){return ['apc','mbt','missile'];},
  hello(h){
    rules=h.rules;map=h.map;side=h.side;objectives=h.objectives||[];
    COS=new Float32Array(1024);SIN=new Float32Array(1024);
    for(let i=0;i<1024;i++){const a=i*2*Math.PI/1024;COS[i]=Math.cos(a);SIN[i]=Math.sin(a);}
    history.clear();assignGoals(h.units||[]);
  },
  tick(o){
    canMove=o.canMove;
    if(!roleGoals.apc&&!roleGoals.mbt&&objectives.length&&o.units?.length)
      assignGoals(o.units);
    // Objective coordinates and terrain fields are static for a match.
    // Keep the hello()-time assignment and cache navigation fields for the
    // full match instead of rebuilding three weighted Dijkstra maps every 40 ticks.
    const orders=[];
    for(const u of o.units||[]){
      if(!u.alive)continue;
      const spec=rules.units[u.kind],hit=chooseThreat(u,o.contacts),c=hit&&hit.c,d=hit&&hit.d;
      const order={id:u.id};
      let goal=roleGoals[u.kind]||null;
      if(c){
        const range=spec.gun.maxRange||0,min=spec.gun.minRange||0;
        if(u.kind==='missile'){
          if(d<min*1.5)goal=[u.x*2-c.x,u.y*2-c.y];
          else if(d>range*.85)goal=roleGoals.missile;
          else goal=null;
          if(d>=min&&d<=range){
            order.target=c.id;order.aimAt=[c.x,c.y];
            if(u.lockTarget===c.id&&u.lockTicks>=spec.gun.lockTicks&&u.reload===0&&u.ammo!==0)order.fire=true;
          }
        }else if(u.kind==='artillery'){
          if(d<min*1.5)goal=[u.x*2-c.x,u.y*2-c.y];
          else if(d>range*.8)goal=roleGoals.artillery;
          else goal=null;
          if(d>=min&&d<=range&&u.reload===0&&u.ammo!==0){
            const p=lead(c,40+Math.round(d/FP)),pd=dist(u.x,u.y,p[0],p[1]),splash=spec.gun.splash||0;
            let friendly=false;
            for(const f of o.units||[])if(f.alive&&f.side===side&&dist(f.x,f.y,p[0],p[1])<splash){friendly=true;break;}
            if(!friendly&&pd>=min+FP&&pd<=range-FP)order.fire=p;
          }
        }else if(spec.gun.mode==='direct'){
          const flight=Math.max(1,Math.round(d/(spec.gun.shellSpeed||FP))),p=lead(c,flight);
          order.aimAt=p;const a=angle(u.x,u.y,p[0],p[1]);
          if(u.reload===0&&u.ammo!==0&&Math.abs(diff(u.turret,a))<=spec.gun.aimTolerance&&d<=range)order.fire=true;
        }
      }
      const goalObj=u.kind==='apc'?objectives.find(x=>roleGoals.apc&&x.x===roleGoals.apc[0]&&x.y===roleGoals.apc[1]):
        u.kind==='mbt'?objectives.find(x=>roleGoals.mbt&&x.x===roleGoals.mbt[0]&&x.y===roleGoals.mbt[1]):null;
      if(goalObj&&dist(u.x,u.y,goalObj.x,goalObj.y)<=goalObj.radius)goal=null;
      const field=u.kind==='apc'?fields.apc:u.kind==='mbt'?fields.mbt:fields.support;
      move(u,goal,order,field);orders.push(order);
    }
    return {units:orders};
  }
};

}
function coveragePolicy(){
// SILPI VANGUARD FX1 V5.2 Objective Lab — experimental controller candidate
// Derived from the repository baseline. Experimental and NOT ranked-validated.
// Keep this file isolated from the root controller.js until approved.
//
// Safety: no network calls, credentials, filesystem access, or external dependencies.
// Uses only the Battle.Training controller hooks and observation fields already used
// by the current repository controller.

// The lab toggles one feature per candidate, without changing the opponent logic.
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
let LOOKAHEAD=5;
const CORNERS=true;
function horizon(h,u,field){return field?LOOKAHEAD:2;}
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
let history=new Map();
const POLICY='coverage';
let routes=[],slots=new Map(),lastPlan=-1,teamSize=0;
// One cached distance field per control point. Slot ownership is per ID.
function plan(units){
  const active=(units||[]).filter(u=>u.alive&&u.side===side);
  if(!active.length||!routes.length)return;
  const now=active.filter(u=>u.kind==='apc'||u.kind==='mbt');
  if(teamSize===now.length && tickCounter-lastPlan<100)return;
  lastPlan=tickCounter; teamSize=now.length;
  const next=new Map(), counts=routes.map(()=>0);
  for(const u of now){
    const prev=slots.get(u.id);
    if(prev!=null){
      const r=routes[prev],d=dist(u.x,u.y,...r.goal);
      if(d<=r.obj.radius&&counts[prev]===0){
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
        const bonus=POLICY==='weighted'?10*(r.obj.weight||1):0;
        const d=dist(u.x,u.y,...r.goal)/FP;
        const cost=d+counts[k]*100+(prev!=null&&prev!==k?12:0)-bonus;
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
  if(!h||h.goal!==goal){
    h={goal,x:u.x,y:u.y,n:0,recover:0,turn:1};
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
  for(const off of OFFS){
    const a=(want+off)&(FULL-1),cx=COS[a>>2],sy=SIN[a>>2];
    if(pass(u.x+cx*FP*1.5,u.y+sy*FP*1.5)&&pass(u.x+cx*FP*3,u.y+sy*FP*3)){best=a;break;}
  }
  if(best<0){order.throttle=-FP/2;order.steer=FP;return;}
  const spec=rules.units[u.kind],d=diff(u.heading,best);
  order.steer=Math.max(-FP,Math.min(FP,Math.round(d/spec.turnRate*FP)));
  order.throttle=Math.abs(d)>600?Math.round(FP*.35):FP;
  if(u.blocked){order.throttle=-FP;order.steer=FP;}
}

// FX1-B: score observed contacts by threat, not distance alone. All factors
// use fields already consumed by the baseline; no hidden opponent state.
function chooseThreat(u,contacts) {
  let best=null,bestScore=-Infinity;
  for(const c of contacts||[]){
    const d=dist(u.x,u.y,c.x,c.y);
    const kindWeight=(c.kind==='artillery'||c.kind==='missile')?1.25:1;
    const locked=(u.lockTarget===c.id)?1.18:1;
    const score=(kindWeight*locked)/(Math.max(d/FP,1));
    if(score>bestScore){bestScore=score;best=c;}
  }
  if(u.lockTarget){
    const locked=(contacts||[]).find(c=>c.id===u.lockTarget);
    if(locked)return {c:locked,d:dist(u.x,u.y,locked.x,locked.y)};
  }
  return best?{c:best,d:dist(u.x,u.y,best.x,best.y)}:null;
}
function lead(c,flight){
  const r=c.heading*2*Math.PI/FULL;
  return [Math.round(c.x+Math.cos(r)*c.speed*flight),Math.round(c.y+Math.sin(r)*c.speed*flight)];
}

return {
  draft(h){return POLICY==='mixed'?['apc','apc','mbt']:['apc','apc','apc','apc'];},
  hello(h){
    rules=h.rules;map=h.map;side=h.side;objectives=h.objectives||[];
    LOOKAHEAD=map.family==='nature'?10:5;
    COS=new Float32Array(1024);SIN=new Float32Array(1024);
    for(let i=0;i<1024;i++){const a=i*2*Math.PI/1024;COS[i]=Math.cos(a);SIN[i]=Math.sin(a);}
    history.clear();tickCounter=0;slots.clear();lastPlan=-1;teamSize=0;
    routes=objectives.map(obj=>({obj,goal:[obj.x,obj.y],field:buildField([obj.x,obj.y])}));
    plan(h.units);
  },
  tick(o){
    canMove=o.canMove;
    ++tickCounter;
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
          if(u.reload===0&&u.ammo!==0&&Math.abs(diff(u.turret,a))<=spec.gun.aimTolerance&&d<=range)order.fire=true;
        }
      }
      const route=routes[slots.get(u.id)];
      goal=route?.goal||null;
      if(route&&dist(u.x,u.y,...goal)<=route.obj.radius)goal=null;
      move(u,goal,order,route?.field);orders.push(order);
    }
    return {units:orders};
  }
};

}
let policy;
globalThis.controller={
  draft(h){
    const family=h?.map?.family||h?.family;
    policy=(family==='city'||family==='nature')?coveragePolicy():fixedPolicy();
    return policy.draft(h);
  },
  hello(h){
    if(!policy)policy=fixedPolicy();
    return policy.hello(h);
  },
  tick(o){return policy.tick(o);}
};
