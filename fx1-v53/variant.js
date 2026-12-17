// SILPI VANGUARD FX1 V5.3 map lab — experimental controller candidate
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
  const relax=(j,cost,ratio=1)=>{
    const speed=rules.terrainSpeed[map.terrain[j]]||0;
    if(speed<=0)return;
    const nc=cost+ratio/Math.max(speed,0.01);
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
    if(CFG.diag){
      for(const j of diag(i,x,y))relax(j,cost,Math.SQRT2);
    }
  }
  return d;
}
// V5.1: compare longer routes on identical maps, with optional corner checks.
const LOOKAHEAD=9;
const CORNERS=true;
function horizon(h,u,field){return field?(CFG.look||(map.family==='nature'?10:5)):2;}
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
function diag(i,x,y){
  const valid=j=>rules.terrainSpeed[map.terrain[j]]>0;
  const a=[],w=map.width;
  for(let dx=-1;dx<=1;dx+=2)if(x+dx>=0&&x+dx<w&&valid(i+dx)){
    for(let dy=-1;dy<=1;dy+=2)if(y+dy>=0&&y+dy<map.height&&valid(i+dy*w))a.push(i+dx+dy*w);
  }
  return a;
}
function stepPoint(u,field) {
  if(!field)return null;
  const x=(u.x/FP)|0,y=(u.y/FP)|0;
  if(x<0||y<0||x>=map.width||y>=map.height)return null;
  const i=y*map.width+x; let best=i,bd=field[i];
  const ns=[];
  if(x>0)ns.push(i-1);if(x<map.width-1)ns.push(i+1);
  if(y>0)ns.push(i-map.width);if(y<map.height-1)ns.push(i+map.width);
  if(CFG.diag)ns.push(...diag(i,x,y));
  for(const j of ns)if(field[j]<bd){bd=field[j];best=j;}
  if(best===i||!Number.isFinite(bd))return null;
  return [((best%map.width)+.5)*FP,(Math.floor(best/map.width)+.5)*FP];
}
// Track progress by entity. Recovery lasts eight movement frames.
let history=new Map(),delayedId=null;
const CFG={};
const settings={...CFG};
function configure(h){
  const key=h.map?.family||h.family||'unknown';
  for(const k of Object.keys(CFG))delete CFG[k];
  Object.assign(CFG,settings,settings[key]||{});
}
const POLICY='coverage';
let home=null,loss=false,opoints=[],airGoal=null,routes=[],slots=new Map(),lastPlan=-1,teamSize=0;
// One cached distance field per control point. Slot ownership is per ID.
function plan(units){
  const active=(units||[]).filter(u=>u.alive&&u.side===side&&u.kind!=='drone');
  if(!active.length||!routes.length)return;
  if(CFG.local && !home){
    const origin=active[0];
    const cell=Math.floor(origin.y/FP)*map.width+Math.floor(origin.x/FP);
    const priority=routes.map((r,k)=>[k,r.field[cell]]).sort((a,b)=>a[1]-b[1]);
    home=priority.map(x=>x[0]);
  }
  const now=active.filter(u=>u.id!==delayedId||tickCounter>=(CFG.delay||0));
  if(teamSize===now.length && tickCounter-lastPlan<(CFG.plan||100))return;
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
        const bonus=(CFG.value||0)*(r.obj.weight||1);
        const d=dist(u.x,u.y,...r.goal)/FP;
        const center=dist(...r.goal,map.width*FP/2,map.height*FP/2)<7*FP;
        const fit=(u.kind==='apc'?(center?1:-1):u.kind==='scout'?(center?-1:1):0)*(CFG.bias||0);
        const shift=loss&&CFG.adjust&&opoints[k]?.owner===1-side?CFG.adjust:0;
        const free=opoints[k]?.state==='empty'&&loss?(CFG.empty||0):0;
        const rank=home?home.indexOf(k):0;
        const zone=rank===routes.length-1&&home&&(!loss||CFG.always)?CFG.local:0;
        const prefer=home&&rank===0&&u.kind==='apc'?45:0;
        const cost=zone-prefer+fit-shift-free+(CFG.route?r.field[cell]*rules.terrainSpeed[map.terrain[cell]]:d)+counts[k]*(CFG.distribute||105)+(prev!=null&&prev!==k?12:0)-bonus;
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
  const stride=CFG.stride||1.5;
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

globalThis.controller={
  draft(h){
    configure(h);
    const options={classic:['apc','apc','apc','apc'],fast:['apc','scout','scout','apc','scout'],
      speed:['scout','scout','scout','scout','scout'],wide:['scout','apc','scout','apc','scout']};
    return CFG.pieces||options[CFG.team||'classic'];
  },
  hello(h){
    configure(h);
    rules=h.rules;map=h.map;side=h.side;objectives=h.objectives||[];
    COS=new Float32Array(1024);SIN=new Float32Array(1024);
    for(let i=0;i<1024;i++){const a=i*2*Math.PI/1024;COS[i]=Math.cos(a);SIN[i]=Math.sin(a);}
    home=null;loss=false;opoints=[];airGoal=null;history.clear();tickCounter=0;slots.clear();lastPlan=-1;teamSize=0;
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
    if(o.score)loss=o.score[side]+(CFG.gap||60)<o.score[1-side];
    plan(o.units);
    const orders=[];
    for(const u of o.units||[]){
      if(!u.alive)continue;
      if(u.kind==='drone'){
        const a={id:u.id};
        const targets=routes.slice().sort((x,y)=>dist(u.x,u.y,...y.goal)-dist(u.x,u.y,...x.goal));
        const route=airGoal||(airGoal=targets[CFG.index||0]);
        if(route&&canMove&&tickCounter>=(CFG.start||0)&&dist(u.x,u.y,...route.goal)>route.obj.radius*.7){
          const d=diff(u.heading,angle(u.x,u.y,...route.goal));
          a.steer=Math.max(-FP,Math.min(FP,Math.round(d*FP/rules.units[u.kind].turnRate)));
          a.throttle=Math.abs(d)<700?FP:0;
        }
        orders.push(a);continue;
      }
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
      if(route&&dist(u.x,u.y,...goal)<=route.obj.radius*(CFG.stop||1))goal=null;
      move(u,goal,order,route?.field);orders.push(order);
    }
    return {units:orders};
  }
};
