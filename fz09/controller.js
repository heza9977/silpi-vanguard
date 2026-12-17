// C4ISR FZ09 — Unified Clean "Satu Visi 2M+2D" (s3.0.1)
// Single-Arbiter Architecture: 1 WorldState + 1 FireArbiter + 1 DroneArbiter + 1 MissileArbiter + 1 MotionArbiter.
// Zero conflicting timers, true rules.units[kind].hp, anti-starvation target lock, Forest pierce, & flank+kite hill balance.

const FP = 65536;
const FULL = 4096;
const TWO_PI = Math.PI * 2;
const BUILDING = 8, FOREST = 1, ROAD = 5, RUIN = 6;
const SYNC_MAX_DELTA = 12;
const SYNC_HARD_CAP = 12;

const mAbs = Math.abs, mSqrt = Math.sqrt, mCos = Math.cos, mSin = Math.sin;
const mAtan2 = Math.atan2, mRound = Math.round, mFloor = Math.floor, mCeil = Math.ceil;
const mMin = Math.min, mMax = Math.max;

let R, M, SIDE, OPP, W, H, MAP_FAM, IS_CITY, IS_BRIDGE;
let SPAWN, OPP_SPAWN, CENTER_PT;

// MapIntel grids
let passGrid, roadGrid, groundH, buildingH, wallClear, hazardClear, coverGrid;
let spawnField, centerField, objFields, bfsQ;

// Dynamic BeliefState
let tracks = new Map();
let missileFlight = new Map();
let prevHp = new Map();
let droneHitTick = new Map();
let droneExposure = new Map();
let breakLockUntil = new Map();
let droneFlankFlip = new Map();
let pierceTargetUntil = new Map();
let blockedTicks = new Map();
let yieldUntil = new Map();
let yieldDir = new Map();
let enemyKinds = new Set();
let lastContactTick = -999;
let lastSpotterTick = -999;
let peakEnemyCombatants = 0;
let prevTick = -1;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return mSqrt(dx * dx + dy * dy); }
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }
function angTo(ax, ay, bx, by) { return mRound((mAtan2(by - ay, bx - ax) / TWO_PI) * FULL) & (FULL - 1); }
function angDiff(a, b) { const d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; }
function tileCenter(tx, ty) { return [(tx << 16) + 32768, (ty << 16) + 32768]; }
function isPass(tx, ty) { return tx >= 0 && ty >= 0 && tx < W && ty < H && passGrid[ty * W + tx] === 1; }

function findPassTile(tx, ty) {
  tx = clamp(tx, 0, W - 1); ty = clamp(ty, 0, H - 1);
  if (isPass(tx, ty)) return [tx, ty];
  for (let r = 1; r <= 12; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (mAbs(dx) !== r && mAbs(dy) !== r) continue;
        if (isPass(tx + dx, ty + dy)) return [tx + dx, ty + dy];
      }
    }
  }
  return [tx, ty];
}

function buildBfs(gx, gy) {
  const [sx, sy] = findPassTile(gx >> 16, gy >> 16);
  const d = new Uint16Array(W * H).fill(65535);
  let head = 0, tail = 0;
  const sIdx = sy * W + sx;
  d[sIdx] = 0; bfsQ[tail++] = sIdx;
  while (head < tail) {
    const c = bfsQ[head++], cx = c % W, cy = (c - cx) / W, nd = d[c] + 1;
    if (cx > 0 && passGrid[c - 1] && d[c - 1] > nd) { d[c - 1] = nd; bfsQ[tail++] = c - 1; }
    if (cx + 1 < W && passGrid[c + 1] && d[c + 1] > nd) { d[c + 1] = nd; bfsQ[tail++] = c + 1; }
    if (cy > 0 && passGrid[c - W] && d[c - W] > nd) { d[c - W] = nd; bfsQ[tail++] = c - W; }
    if (cy + 1 < H && passGrid[c + W] && d[c + W] > nd) { d[c + W] = nd; bfsQ[tail++] = c + W; }
  }
  return d;
}

function segHitCircle(ax, ay, bx, by, cx, cy, r) {
  const dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy, a = dx * dx + dy * dy;
  if (a < 1) return (fx * fx + fy * fy) <= r * r;
  const t = clamp(-(fx * dx + fy * dy) / a, 0, 1);
  return ((ax + dx * t - cx) ** 2 + (ay + dy * t - cy) ** 2) <= r * r;
}

function inSmoke(x, y, smokes) {
  if (!smokes) return false;
  for (let i = 0; i < smokes.length; i++) {
    if (dist2(x, y, smokes[i].x, smokes[i].y) <= smokes[i].radius * smokes[i].radius) return true;
  }
  return false;
}

function losBlockedBySmoke(ax, ay, bx, by, smokes) {
  if (!smokes || !smokes.length) return false;
  for (let i = 0; i < smokes.length; i++) {
    if (segHitCircle(ax, ay, bx, by, smokes[i].x, smokes[i].y, smokes[i].radius + FP * 0.25)) return true;
  }
  return false;
}

function missileArmorDmg(shooter, tgt) {
  const sp = R.units[shooter.kind], tp = R.units[tgt.kind];
  const arm = tp?.armor || [4, 4, 2];
  const inc = angTo(tgt.x, tgt.y, shooter.x, shooter.y);
  const rel = mAbs(angDiff(tgt.heading ?? 0, inc));
  const aVal = rel <= 512 ? arm[0] : rel >= 1536 ? arm[2] : arm[1];
  return mMax(1, (sp?.gun?.damage ?? 70) - aVal);
}

function initIntel(h) {
  R = h.rules; M = h.map; SIDE = h.side; OPP = 1 - SIDE;
  W = M.width || R.width || 128; H = M.height || R.height || 128;
  MAP_FAM = M.family || "nature";
  IS_CITY = MAP_FAM === "city";
  IS_BRIDGE = MAP_FAM === "bridge";
  const N = W * H;

  passGrid = new Uint8Array(N);
  roadGrid = new Uint8Array(N);
  groundH = new Uint16Array(N);
  buildingH = new Uint16Array(N);
  wallClear = new Uint8Array(N);
  hazardClear = new Uint8Array(N);
  coverGrid = new Int16Array(N);
  bfsQ = new Int32Array(N);

  const mG = Array.isArray(M.ground) ? M.ground : M.heights;
  for (let i = 0; i < N; i++) {
    const t = M.terrain[i];
    passGrid[i] = (R.terrainSpeed?.[t] || 0) > 0 ? 1 : 0;
    roadGrid[i] = t === ROAD ? 1 : 0;
    groundH[i] = mG[i];
    buildingH[i] = M.heights[i];
  }

  SPAWN = tileCenter(M.spawns[SIDE][0], M.spawns[SIDE][1]);
  OPP_SPAWN = tileCenter(M.spawns[OPP][0], M.spawns[OPP][1]);

  // True Centre objective coordinates (avoids Side 0/1 tie drift)
  const obs = h.objectives || [];
  let cOb = null;
  for (let i = 0; i < obs.length; i++) if (!cOb || obs[i].weight > cOb.weight) cOb = obs[i];
  CENTER_PT = cOb ? [cOb.x, cOb.y] : [W << 15, H << 15];

  const dx = Math.sign(OPP_SPAWN[0] - SPAWN[0]), dy = Math.sign(OPP_SPAWN[1] - SPAWN[1]);
  for (let y = 2; y < H - 2; y++) {
    const row = y * W;
    for (let x = 2; x < W - 2; x++) {
      const i = row + x;
      if (!passGrid[i]) continue;
      wallClear[i] = passGrid[i - 1] & passGrid[i + 1] & passGrid[i - W] & passGrid[i + W];
      hazardClear[i] = wallClear[i] & passGrid[i - W - 1] & passGrid[i - W + 1] & passGrid[i + W - 1] & passGrid[i + W + 1];
      let cov = M.terrain[i] === FOREST ? 2 : 0;
      const c1 = (y + dy) * W + (x + dx), t1 = M.terrain[c1];
      if (t1 === BUILDING || t1 === RUIN) cov += 4;
      else if (t1 === FOREST) cov += 2;
      if (groundH[c1] > groundH[i] + 10) cov += 1;
      const c2 = (y + dy * 2) * W + (x + dx * 2), t2 = M.terrain[c2];
      if (t2 === BUILDING || t2 === RUIN) cov += 3;
      coverGrid[i] = cov;
    }
  }

  spawnField = buildBfs(SPAWN[0], SPAWN[1]);
  centerField = buildBfs(CENTER_PT[0], CENTER_PT[1]);
  objFields = obs.map(ob => buildBfs(ob.x, ob.y));
}

function resetMemory() {
  tracks.clear(); missileFlight.clear(); prevHp.clear();
  droneHitTick.clear(); droneExposure.clear(); breakLockUntil.clear(); droneFlankFlip.clear(); pierceTargetUntil.clear();
  blockedTicks.clear(); yieldUntil.clear(); yieldDir.clear();
  enemyKinds.clear();
  lastContactTick = -999; lastSpotterTick = -999; peakEnemyCombatants = 0; prevTick = -1;
}

// 1. WorldState + ScoreClock
function updateWorldState(o) {
  const units = o.units || [];
  const alive = [], carriers = [], drones = [];
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.alive) continue;
    const oldHp = prevHp.get(u.id);
    if (oldHp !== undefined && u.hp < oldHp && R.units[u.kind]?.air) droneHitTick.set(u.id, o.tick);
    prevHp.set(u.id, u.hp);
    alive.push(u);
    if (u.kind === "missile") carriers.push(u);
    else if (u.kind === "drone") drones.push(u);
  }

  const seen = new Set();
  const contacts = o.contacts || [];
  let liveCombs = 0;
  const muzTicks = R.muzzleReveal?.ticks ?? 40;
  const muzMult = (R.muzzleReveal?.rangeMult ?? 98304) / FP;

  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    seen.add(c.id);
    enemyKinds.add(c.kind);
    if (c.kind !== "drone") liveCombs++;
    if (c.kind === "drone" || c.kind === "scout") lastSpotterTick = o.tick;

    const prev = tracks.get(c.id);
    const dt = prev ? mMax(1, o.tick - prev.lastSeen) : 1;
    const rad = ((c.heading ?? 0) / FULL) * TWO_PI;
    const vx = prev && dt <= 3 ? (c.x - prev.x) / dt : mCos(rad) * (c.speed || 0);
    const vy = prev && dt <= 3 ? (c.y - prev.y) / dt : mSin(rad) * (c.speed || 0);

    // Strictly read rules.units[kind].hp (never .maxHp ?? 100!)
    const trueMaxHp = R.units[c.kind]?.hp ?? 100;
    const estHp = mMax(1, mRound((c.hpFrac / FP) * trueMaxHp));

    let muzzleUntil = prev?.muzzleUntil || -1;
    if ((R.units[c.kind]?.gun?.damage ?? 0) >= (R.muzzleReveal?.minDamage ?? 20)) {
      for (let j = 0; j < alive.length; j++) {
        const sr = R.units[alive[j].kind]?.sensorRange || 0;
        const dd = dist(alive[j].x, alive[j].y, c.x, c.y);
        if (dd > sr * 1.04 && dd <= sr * muzMult * 1.05) { muzzleUntil = o.tick + muzTicks; break; }
      }
    }

    tracks.set(c.id, {
      id: c.id, kind: c.kind, x: c.x, y: c.y, vx, vy, heading: c.heading ?? 0, speed: c.speed ?? 0,
      hpFrac: c.hpFrac, estHp, trueMaxHp, lastSeen: o.tick, muzzleUntil, live: true
    });
  }
  if (contacts.length > 0) lastContactTick = o.tick;
  if (liveCombs > peakEnemyCombatants) peakEnemyCombatants = liveCombs;

  for (const [id, tr] of tracks) {
    if (seen.has(id)) continue;
    tr.live = false;
    if (o.tick - tr.lastSeen > 600) tracks.delete(id);
  }

  const inflight = new Map();
  for (const [key, mf] of missileFlight) {
    if (o.tick >= mf.eta) missileFlight.delete(key);
    else inflight.set(mf.targetId, (inflight.get(mf.targetId) || 0) + mf.dmg);
  }

  // ScoreClock
  const obs = o.objectives || [];
  const opensAt = R.objectives?.centreOpensAt ?? 500;
  const maxTicks = R.maxTicks || 4800;
  const lockAfter = R.hill?.lockAfter ?? 1200;
  let totalW = 0, ourW = 0, oppW = 0, centreOb = null;
  for (let i = 0; i < obs.length; i++) {
    const ob = obs[i];
    const isC = dist2(ob.x, ob.y, CENTER_PT[0], CENTER_PT[1]) < (FP * 4) * (FP * 4);
    if (isC) centreOb = ob;
    if (!isC || o.tick >= opensAt) totalW += ob.weight;
    if (ob.owner === SIDE && ob.state === "held") ourW += ob.weight;
    else if (ob.owner === OPP && ob.state === "held") oppW += ob.weight;
  }
  const lead = o.score[SIDE] - o.score[OPP];
  const remTicks = mMax(1, maxTicks - o.tick);
  const remPts = remTicks * mMax(1, totalW);
  let urgency = o.tick < opensAt ? 0.45 : clamp(0.48 - (lead / mMax(400, remPts * 0.4)) * 0.65, 0.08, 1.0);
  if (o.tick >= opensAt && oppW > ourW) urgency = clamp(urgency + 0.18, 0.1, 1.0);
  if (o.tick >= lockAfter - 250 && lead < 0) urgency = mMax(urgency, 0.85);
  if (centreOb && centreOb.owner === OPP && o.tick >= opensAt) urgency = mMax(urgency, 0.72);

  const hasEnemyBrawler = enemyKinds.has("mbt") || enemyKinds.has("apc") || enemyKinds.has("artillery");
  const sawSpotter = enemyKinds.has("drone") || enemyKinds.has("scout");
  const spotterWindow = sawSpotter ? 380 : 240;
  const enemySpotterAlive = (lastSpotterTick >= 0 && o.tick - lastSpotterTick <= spotterWindow) ||
    (!sawSpotter && liveCombs < 3 && o.tick < 340);
  const spotterRecent650 = lastSpotterTick >= 0 && o.tick - lastSpotterTick < 650;
  const hasEnemyAA = Array.from(tracks.values()).some(tr => (tr.live || o.tick - tr.lastSeen <= 360) &&
    (!!R.units[tr.kind]?.gun?.antiAir || (tr.kind === "missile" && (enemySpotterAlive || !tr.live))));
  const hasEnemyMissile = Array.from(tracks.values()).some(tr => tr.kind === "missile" && (tr.live || o.tick - tr.lastSeen <= 360));

  return {
    o, alive, carriers, drones, contacts, inflight, obs, opensAt, remTicks, lead, urgency, ourW, oppW, centreOb,
    hasEnemyBrawler, sawSpotter, enemySpotterAlive, spotterRecent650, hasEnemyAA, hasEnemyMissile,
    trailing: lead < 0,
    bothBlind: !hasEnemyBrawler && drones.length === 0 && !enemySpotterAlive && o.tick > 700,
    noEnemyAA: (IS_BRIDGE || !hasEnemyBrawler) && o.tick > 900 && !enemyKinds.has("scout") && !enemyKinds.has("apc") && !enemySpotterAlive && liveCombs === 0
  };
}

// 2. FireArbiter (Single-source target lock, anti-starvation, sync volley, trailing override)
function runFireArbiter(ws, ordersById) {
  const { o, carriers, drones, contacts, inflight, trailing } = ws;
  const weaponsFree = R.weaponsFreeAt === undefined || o.tick >= R.weaponsFreeAt;
  const mSpec = R.units.missile;
  const lockReq = mSpec?.gun?.lockTicks ?? 50;
  const minR = (mSpec?.gun?.minRange ?? FP * 6) + FP * 0.7;
  const maxR = (mSpec?.gun?.maxRange ?? FP * 40) - FP * 0.7;
  const smokes = o.smokes || [];

  const lockReserved = new Map(inflight);
  const assign = new Map();
  const altAssign = new Map();
  let freshest = null;
  for (const tr of tracks.values()) if (!freshest || tr.lastSeen > freshest.lastSeen) freshest = tr;

  // Assign carriers cleanly without starving second carrier
  for (let ci = 0; ci < carriers.length; ci++) {
    const m = carriers[ci];
    if (m.ammo === 0) continue;
    let best = null, second = null, bSc = -1e9, sSc = -1e9;
    for (let i = 0; i < contacts.length; i++) {
      const c = contacts[i];
      const d = dist(m.x, m.y, c.x, c.y);
      if (d < minR || d > maxR) continue;
      if (losBlockedBySmoke(m.x, m.y, c.x, c.y, smokes)) continue;
      const tr = tracks.get(c.id);
      const estHp = tr ? tr.estHp : (R.units[c.kind]?.hp ?? 90);
      const inf = inflight.get(c.id) || 0;
      const res = lockReserved.get(c.id) || 0;

      // Skip target already covered by inflight missiles (or dying target with another live option)
      if (inf >= estHp && (contacts.length > 1 || c.kind === "drone")) continue;
      if (contacts.length > 1 && res >= estHp) continue;
      const tgtOnC = dist2(c.x, c.y, CENTER_PT[0], CENTER_PT[1]) <= (FP * 7.5) ** 2;
      if (!trailing && !tgtOnC && inSmoke(c.x, c.y, smokes) && m.ammo <= 2 && estHp > 50) continue;

      let sc = m.lockTarget === c.id ? (260 + m.lockTicks * 7) : 0;
      sc += c.kind === "missile" ? 340 : c.kind === "scout" ? 290 : c.kind === "artillery" ? 285 : c.kind === "drone" ? 275 : c.kind === "apc" ? 195 : 140;
      const dmg = missileArmorDmg(m, tr || c);
      if (estHp <= dmg) sc += 150;
      if (inSmoke(c.x, c.y, smokes)) sc -= 220;
      sc -= res * 2.0 + (d / FP) * 1.4;
      if (sc > bSc) { sSc = bSc; second = best; bSc = sc; best = c; }
      else if (sc > sSc) { sSc = sc; second = c; }
    }
    if (best) {
      assign.set(m.id, best);
      altAssign.set(m.id, second);
      const tr = tracks.get(best.id);
      const estHp = tr ? tr.estHp : (R.units[best.kind]?.hp ?? 90);
      const dmg = missileArmorDmg(m, tr || best);
      if (second && ((m.lockTarget === best.id && m.lockTicks >= lockReq - 8 && m.reload <= 8) || (best.kind === "drone" && estHp <= dmg && m.reload <= 8))) {
        lockReserved.set(best.id, (lockReserved.get(best.id) || 0) + dmg);
      }
    }
  }

  const firedThisTick = new Map();
  for (let ci = 0; ci < carriers.length; ci++) {
    const u = carriers[ci];
    const ord = ordersById.get(u.id);
    const tgt = assign.get(u.id);
    if (!ord) continue;
    if (!tgt) {
      if (freshest) ord.aimAt = [mRound(freshest.x), mRound(freshest.y)];
      continue;
    }

    const tr = tracks.get(tgt.id);
    const estHp = tr ? tr.estHp : (R.units[tgt.kind]?.hp ?? 90);
    const dmg = missileArmorDmg(u, tr || tgt);
    const committed = (inflight.get(tgt.id) || 0) + (firedThisTick.get(tgt.id) || 0);
    const tgtOnC = dist2(tgt.x, tgt.y, CENTER_PT[0], CENTER_PT[1]) <= (FP * 7.5) ** 2;
    const emergencyFire = trailing || tgtOnC;

    // Anti-overkill: never dump 2nd missile into an already-killed target (e.g. 30 HP drone)
    if (committed >= estHp) {
      const alt = altAssign.get(u.id);
      if (alt) { ord.target = alt.id; ord.aimAt = [mRound(alt.x), mRound(alt.y)]; }
      continue;
    }

    ord.target = tgt.id;
    ord.aimAt = [mRound(tgt.x), mRound(tgt.y)];
    const d = dist(u.x, u.y, tgt.x, tgt.y);

    if (o.canMove && weaponsFree && u.ammo > 0 && u.reload === 0 && u.lockTarget === tgt.id && u.lockTicks >= lockReq && d >= minR + FP * 0.4 && d <= maxR - FP * 0.4) {
      let edgeRisk = false;
      if (SIDE === 1 && tr && Array.isArray(tgt.seenBy) && tgt.seenBy.length > 0) {
        const fFac = (R.forestSensorFactor ?? 55706) / FP, fogFac = (R.fogSensorFactor ?? 32768) / FP;
        const tgtEye = (R.units[tgt.kind]?.eyeHeight ?? 6) >> 1;
        const ddaSafe = (al, baseSr, nx, ny) => {
          const dc = dist(al.x, al.y, tgt.x, tgt.y), dn = dist(al.x, al.y, nx, ny);
          if (dn > baseSr) return false;
          if (smokes.length && (!R.units[al.kind]?.air || R.smokeBlocksAir)) {
            for (let si = 0; si < smokes.length; si++) {
              const sm = smokes[si], rx = nx - al.x, ry = ny - al.y, fx = sm.x - al.x, fy = sm.y - al.y, len2 = rx * rx + ry * ry;
              const u0 = len2 > 0 ? clamp((fx * rx + fy * ry) / len2, 0, 1) : 0;
              const cx = al.x + rx * u0 - sm.x, cy = al.y + ry * u0 - sm.y;
              if (cx * cx + cy * cy <= (sm.radius + FP * 0.4) ** 2) return false;
            }
          }
          let ix = clamp(al.x >> 16, 0, W - 1), iy = clamp(al.y >> 16, 0, H - 1);
          const ex = clamp(nx >> 16, 0, W - 1), ey = clamp(ny >> 16, 0, H - 1);
          const hA = groundH[iy * W + ix] + (R.units[al.kind]?.eyeHeight ?? 6);
          const dh = groundH[ey * W + ex] + tgtEye - hA;
          const dx = nx - al.x, dy = ny - al.y;
          const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0, sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
          const tDX = dx !== 0 ? FP / mAbs(dx) : 1e9, tDY = dy !== 0 ? FP / mAbs(dy) : 1e9;
          let tMX = dx > 0 ? (((ix + 1) * FP - al.x) / dx) : dx < 0 ? ((ix * FP - al.x) / dx) : 1e9;
          let tMY = dy > 0 ? (((iy + 1) * FP - al.y) / dy) : dy < 0 ? ((iy * FP - al.y) / dy) : 1e9;
          let eff = baseSr, fogged = !!(M.fog && M.fog[iy * W + ix] > 0), t = 0;
          if (fogged) eff *= fogFac;
          for (let it = 0; it < 260 && (ix !== ex || iy !== ey) && t < 1; it++) {
            const tNext = mMin(1, mMin(tMX, tMY));
            const minLh = hA + (dh >= 0 ? dh * t : dh * tNext);
            const id = iy * W + ix;
            if (groundH[id] > minLh - 0.15 || M.terrain[id] === RUIN || (M.terrain[id] === BUILDING && buildingH[id] > minLh)) return false;
            if (t > 0 && M.terrain[id] === FOREST) eff *= fFac;
            if (t > 0 && !fogged && M.fog && M.fog[id] > 0) { fogged = true; eff *= fogFac; }
            if (dn > eff) return false;
            if (tMX < tMY) { t = tMX; tMX += tDX; ix += sx; }
            else if (tMY < tMX) { t = tMY; tMY += tDY; iy += sy; }
            else { t = tMX; tMX += tDX; tMY += tDY; ix += sx; iy += sy; }
            if (ix < 0 || ix >= W || iy < 0 || iy >= H) return false;
          }
          const eid = ey * W + ex;
          if (M.terrain[eid] === FOREST) eff *= fFac;
          if (!fogged && M.fog && M.fog[eid] > 0) eff *= fogFac;
          const isC_or_Forest = M.terrain[eid] === FOREST || (M.fog && M.fog[eid] > 0);
          const pad = isC_or_Forest ? FP * 0.45 : FP * 0.25;
          return dn <= eff - pad && dc <= eff - pad * 0.5;
        };
        const nx1 = tgt.x + (tr.vx || 0) * 1.05, ny1 = tgt.y + (tr.vy || 0) * 1.05;
        const nx2 = tgt.x + (tr.vx || 0) * 1.65, ny2 = tgt.y + (tr.vy || 0) * 1.65;
        const anySafe = tgt.seenBy.some(aid => {
          const al = ws.alive.find(x => x.id === aid);
          const baseSr = al ? (R.units[al.kind]?.sensorRange || 0) : 0;
          return al && baseSr > 0 && ddaSafe(al, baseSr, nx1, ny1) && ddaSafe(al, baseSr, nx2, ny2);
        });
        if (!anySafe) edgeRisk = true;
      }
      let holdForSync = false;
      const solidVis = drones.some(dr => dist(dr.x, dr.y, tgt.x, tgt.y) <= FP * 33.5);
      if (!emergencyFire && solidVis && !inSmoke(tgt.x, tgt.y, smokes) && tgt.kind === "missile" && estHp > dmg && committed === 0 && d <= maxR - FP * 2.0 && (u.lockTicks - lockReq) < SYNC_HARD_CAP) {
        const partner = carriers.find(p => p.id !== u.id && assign.get(p.id)?.id === tgt.id && p.ammo > 0 && p.reload <= 4 &&
          p.lockTarget === tgt.id && p.lockTicks >= lockReq - SYNC_MAX_DELTA && p.lockTicks < lockReq &&
          dist(p.x, p.y, tgt.x, tgt.y) <= maxR - FP * 2.0);
        if (partner) holdForSync = true;
      }
      if (!holdForSync && !edgeRisk) {
        ord.fire = true;
        firedThisTick.set(tgt.id, (firedThisTick.get(tgt.id) || 0) + dmg);
        const prevF = missileFlight.get(tgt.id);
        const spd = mSpec?.gun?.shellSpeed ?? 98304;
        missileFlight.set(tgt.id, {
          targetId: tgt.id,
          dmg: (prevF && prevF.eta > o.tick ? prevF.dmg : 0) + dmg,
          eta: o.tick + mMax(6, mCeil(d / spd) + 2)
        });
      }
    }
  }
}

// 3. DroneArbiter (hiii/alice 27-32t survival + Break-Lock + Forest Track-Pierce)
function decideDroneGoal(u, idx, ws) {
  const { o, carriers, drones, contacts, obs, enemySpotterAlive, hasEnemyAA, hasEnemyMissile, noEnemyAA, trailing } = ws;
  const flankSign = ((idx + (droneFlankFlip.get(u.id) || 0)) & 1) ? 1 : -1;
  const recentlyHit = (o.tick - (droneHitTick.get(u.id) ?? -999)) < 75;
  const spotterDeadLong = (!enemySpotterAlive && o.tick >= 240 && (ws.sawSpotter || (o.tick > 1500 && !ws.hasEnemyMissile))) ||
    (!ws.hasEnemyMissile && !enemyKinds.has("scout") && !enemyKinds.has("apc") && o.tick >= 650 && (lastSpotterTick < 0 || o.tick - lastSpotterTick > 160));

  let freshest = null;
  for (const tr of tracks.values()) if (!freshest || tr.lastSeen > freshest.lastSeen) freshest = tr;
  const blindFade = contacts.length === 0 && (o.tick - lastContactTick) > 12 && freshest && o.tick - freshest.lastSeen < 1200;

  // Latch Forest pierce ONLY for non-AA ground units when spotter is dead and no missile/scout/APC can cover within 41.5t!
  const aaStaleWin = enemySpotterAlive ? 120 : 420;
  const liveAA = [];
  for (const tr of tracks.values()) {
    const sp = R.units[tr.kind];
    if (!(sp?.gun?.antiAir || sp?.secondary?.antiAir || tr.kind === "missile")) continue;
    if (!tr.live && o.tick - tr.lastSeen > aaStaleWin) continue;
    liveAA.push(tr);
  }
  const aaCovers = (x, y) => liveAA.some(a => dist(a.x, a.y, x, y) <= FP * (a.kind === "missile" ? 41.5 : 22.0));
  if (blindFade && spotterDeadLong && freshest && freshest.kind !== "missile" && !R.units[freshest.kind]?.gun?.antiAir) {
    if (!aaCovers(freshest.x, freshest.y)) pierceTargetUntil.set(freshest.id, o.tick + 65);
  }
  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    const tx = clamp(c.x >> 16, 0, W - 1), ty = clamp(c.y >> 16, 0, H - 1);
    if (spotterDeadLong && !R.units[c.kind]?.gun?.antiAir && c.kind !== "missile" &&
        (M.terrain[ty * W + tx] === FOREST || (blindFade && dist(u.x, u.y, c.x, c.y) < FP * 14)) &&
        !aaCovers(c.x, c.y)) {
      pierceTargetUntil.set(c.id, mMax(pierceTargetUntil.get(c.id) || 0, o.tick + 65));
    }
  }

  const noMissileConfirmed = !hasEnemyMissile && !enemyKinds.has("scout") && !enemyKinds.has("apc") &&
    (enemyKinds.has("engineer") || Array.from(tracks.values()).filter(t => t.kind === "mbt").length >= 3 || o.tick > 750);
  const holderNoMis = !hasEnemyMissile && (enemyKinds.has("apc") || enemyKinds.has("engineer"));
  const mbtStand = noMissileConfirmed ? 9.5 : (holderNoMis ? 14.8 : (ws.sawSpotter && !hasEnemyMissile ? 16.5 : 25.5));
  const blindCentreSweep = contacts.length === 0 && o.tick > 450 && (o.tick - lastContactTick) > 65 && idx === 0 &&
    (!ws.hasEnemyBrawler || holderNoMis) && (!enemySpotterAlive || noMissileConfirmed || holderNoMis) && (ws.centreOb?.owner === OPP || ws.trailing);

  let danger = null, dangerDist = Infinity, exposedToMissile = false, nearBlindMissile = false;
  for (const tr of tracks.values()) {
    const sp = R.units[tr.kind];
    if (!(sp?.gun?.antiAir || sp?.secondary?.antiAir || tr.kind === "missile" || tr.kind === "mbt")) continue;
    if (!tr.live && o.tick - tr.lastSeen > (tr.kind === "missile" || sp?.gun?.antiAir ? aaStaleWin : 180)) continue;
    const piercingThis = o.tick < (pierceTargetUntil.get(tr.id) || 0);
    if (piercingThis && tr.kind === "mbt" && !aaCovers(tr.x, tr.y)) continue;
    if (blindCentreSweep && !sp?.gun?.antiAir && (o.tick - tr.lastSeen > 65)) continue;
    const d = dist(u.x, u.y, tr.x, tr.y);
    const ttx = clamp(tr.x >> 16, 0, W - 1), tty = clamp(tr.y >> 16, 0, H - 1);
    const trInForest = M.terrain[tty * W + ttx] === FOREST || (!ws.hasEnemyBrawler && o.tick > 1200 && (o.tick - lastContactTick) > 25);
    const misSafe = enemySpotterAlive ? (IS_CITY ? 24.5 : 33.0) : (IS_CITY ? 19.8 : (trInForest ? 13.5 : 20.8));
    // Only close to 9.5t vs MBT after confirming enemy has NO missile (3xMBT/brawler); 14.8t vs holder; otherwise 25.5t!
    const mbtSafe = piercingThis && !aaCovers(tr.x, tr.y) ? 5.3 : mbtStand;
    const safeBase = tr.kind === "missile" ? misSafe
      : (tr.kind === "mbt" ? mbtSafe : (tr.kind === "scout" ? 22.0 : (holderNoMis ? 15.2 : 17.0)));
    const thrR = (safeBase + (recentlyHit ? 3.5 : 0)) * FP;
    if (d < thrR && d < dangerDist) { dangerDist = d; danger = tr; }
    if (tr.kind === "missile" && d <= FP * (enemySpotterAlive ? 40.2 : 19.0)) {
      const counterReady = enemySpotterAlive && carriers.some(c => c.ammo > 0 && c.reload <= 22 && dist(c.x, c.y, tr.x, tr.y) <= FP * 39.2 && c.lockTarget === tr.id && c.lockTicks >= 18);
      if (!counterReady) {
        exposedToMissile = true;
        if (!enemySpotterAlive) nearBlindMissile = true;
        danger = tr; dangerDist = d;
      }
    }
  }

  const exp = exposedToMissile ? ((droneExposure.get(u.id) || 0) + 1) : 0;
  droneExposure.set(u.id, exp);
  const expCap = nearBlindMissile ? 32 : 26;
  if ((exp >= expCap || (recentlyHit && exposedToMissile)) && (breakLockUntil.get(u.id) || 0) <= o.tick) {
    breakLockUntil.set(u.id, o.tick + (nearBlindMissile ? 26 : 38));
    droneFlankFlip.set(u.id, ((droneFlankFlip.get(u.id) || 0) + 1) & 1);
  }
  const breaking = o.tick < (breakLockUntil.get(u.id) || 0);

  let goal = CENTER_PT, slowFrac = 1.0;

  if (danger && !(blindFade && spotterDeadLong && danger.kind === "mbt" && !aaCovers(danger.x, danger.y) && !breaking)) {
    const safeOrbit = danger.kind === "missile"
      ? (breaking ? (enemySpotterAlive ? (IS_CITY ? 33.5 : 43.0) : 22.8) : (enemySpotterAlive ? (IS_CITY ? 24.5 : 31.5) : (IS_CITY ? 20.0 : (M.terrain[clamp(danger.y >> 16, 0, H - 1) * W + clamp(danger.x >> 16, 0, W - 1)] === FOREST ? 13.5 : 20.8))))
      : danger.kind === "mbt" ? mbtStand
      : (danger.kind === "scout" ? 22.0 : (holderNoMis ? 15.5 : 17.5)) + (recentlyHit ? 3.0 : 0);
    const aw = (angTo(danger.x, danger.y, u.x, u.y) + flankSign * 380) & (FULL - 1);
    const rad = (aw / FULL) * TWO_PI;
    goal = [
      clamp(mRound(danger.x + mCos(rad) * FP * safeOrbit), FP * 4, (W - 4) * FP),
      clamp(mRound(danger.y + mSin(rad) * FP * safeOrbit), FP * 4, (H - 4) * FP)
    ];
  } else if (o.tick < 235 && tracks.size === 0 && idx >= 1 && carriers.length > 0) {
    const c0 = carriers[0];
    const ga = angTo(c0.x, c0.y, CENTER_PT[0], CENTER_PT[1]) + flankSign * 920;
    const rad = (ga / FULL) * TWO_PI;
    goal = [
      clamp(mRound(c0.x + mCos(rad) * FP * (IS_CITY ? 10 : 13)), FP * 4, (W - 4) * FP),
      clamp(mRound(c0.y + mSin(rad) * FP * (IS_CITY ? 10 : 13)), FP * 4, (H - 4) * FP)
    ];
  } else {
    let targetContact = null;
    const needCentreScout = !enemySpotterAlive && o.tick > 1350 && idx === 0 && !breaking &&
      ws.centreOb?.owner === OPP && !contacts.some(c => dist(c.x, c.y, CENTER_PT[0], CENTER_PT[1]) <= FP * 9.5) &&
      carriers.some(c => c.ammo > 0 && dist(c.x, c.y, CENTER_PT[0], CENTER_PT[1]) <= FP * 38.5);
    if (contacts.length > 0 && !needCentreScout) {
      const sorted = contacts.slice().sort((a, b) => {
        const scoreA = dist2(a.x, a.y, CENTER_PT[0], CENTER_PT[1]) * 0.0001 + dist2(u.x, u.y, a.x, a.y) - (a.kind === "drone" ? 1e11 : 0);
        const scoreB = dist2(b.x, b.y, CENTER_PT[0], CENTER_PT[1]) * 0.0001 + dist2(u.x, u.y, b.x, b.y) - (b.kind === "drone" ? 1e11 : 0);
        return scoreA - scoreB;
      });
      targetContact = sorted[idx % sorted.length];
    }
    if (targetContact) {
      const nd = dist(u.x, u.y, targetContact.x, targetContact.y);
      const sp = R.units[targetContact.kind];
      const hasAA = !!(sp?.gun?.antiAir || targetContact.kind === "missile");
      const piercingThis = o.tick < (pierceTargetUntil.get(targetContact.id) || 0) && !aaCovers(targetContact.x, targetContact.y);
      const chaseDrone = targetContact.kind === "drone" && (!hasEnemyMissile || !liveAA.some(a => dist(a.x, a.y, targetContact.x, targetContact.y) <= FP * 42)) && !IS_BRIDGE && carriers.some(c => dist(u.x, u.y, c.x, c.y) <= FP * 24);
      const standoff = hasAA
        ? (targetContact.kind === "missile" ? (enemySpotterAlive ? (IS_CITY ? 24.5 : 32.0) : (IS_CITY ? 20.0 : (M.terrain[clamp(targetContact.y >> 16, 0, H - 1) * W + clamp(targetContact.x >> 16, 0, W - 1)] === FOREST ? 13.5 : 20.8))) : (targetContact.kind === "apc" && holderNoMis ? 16.2 : 22.0))
        : (piercingThis ? 5.3 : (targetContact.kind === "mbt" ? mbtStand : (noEnemyAA ? 2.5 : (chaseDrone ? 26.0 : (hasEnemyMissile ? 25.5 : 13.5)))));
      if (nd <= FP * (standoff + 1.5) && (targetContact.kind !== "mbt" || noMissileConfirmed || nd >= FP * (standoff - 0.5))) slowFrac = 0.25;
      const aw = (angTo(targetContact.x, targetContact.y, u.x, u.y) + flankSign * 260) & (FULL - 1);
      const rad = (aw / FULL) * TWO_PI;
      goal = [
        clamp(mRound(targetContact.x + mCos(rad) * FP * standoff), FP * 4, (W - 4) * FP),
        clamp(mRound(targetContact.y + mSin(rad) * FP * standoff), FP * 4, (H - 4) * FP)
      ];
    } else {
      const trackList = (blindCentreSweep || needCentreScout) ? [] : Array.from(tracks.values()).filter(t => o.tick - t.lastSeen < 260 && t.kind !== "drone")
        .sort((a, b) => b.lastSeen - a.lastSeen);
      const trPick = trackList.length ? trackList[idx % trackList.length] : (!(blindCentreSweep || needCentreScout) && freshest && o.tick - freshest.lastSeen < 260 ? freshest : null);
      if (trPick) {
        const sp = R.units[trPick.kind];
        const hasAA = !!(sp?.gun?.antiAir || (trPick.kind === "missile" && enemySpotterAlive));
        const piercingPick = o.tick < (pierceTargetUntil.get(trPick.id) || 0);
        const pierce = (trPick.kind !== "missile" && !sp?.gun?.antiAir && !aaCovers(trPick.x, trPick.y) && !breaking && spotterDeadLong && (trailing || (o.tick - lastContactTick) > 12)) || (piercingPick && !breaking);
        const rT = noEnemyAA ? 2.5 : (pierce ? 5.3 : (trPick.kind === "missile" ? (enemySpotterAlive ? (IS_CITY ? 24.5 : 31.0) : (IS_CITY ? 19.5 : (M.terrain[clamp(trPick.y >> 16, 0, H - 1) * W + clamp(trPick.x >> 16, 0, W - 1)] === FOREST ? 13.5 : 20.8))) : (trPick.kind === "mbt" ? mbtStand : (hasAA ? (trPick.kind === "apc" && holderNoMis ? 16.2 : 22.5) : 12.5))));
        const aw = (angTo(trPick.x, trPick.y, SPAWN[0], SPAWN[1]) + flankSign * 420) & (FULL - 1);
        const rad = (aw / FULL) * TWO_PI;
        goal = [
          clamp(mRound(trPick.x + mCos(rad) * FP * rT), FP * 4, (W - 4) * FP),
          clamp(mRound(trPick.y + mSin(rad) * FP * rT), FP * 4, (H - 4) * FP)
        ];
      } else {
        const pool = obs.filter(ob => ob.owner !== SIDE).sort((a, b) => (b.owner === OPP ? 1 : 0) - (a.owner === OPP ? 1 : 0));
        const hasOppOb = pool.some(ob => ob.owner === OPP);
        if (o.tick > 1600 && spotterDeadLong && idx === 1 && !hasOppOb) {
          goal = [
            clamp(mRound(OPP_SPAWN[0] + (SPAWN[0] - OPP_SPAWN[0]) * 0.22), FP * 6, (W - 6) * FP),
            clamp(mRound(OPP_SPAWN[1] + (SPAWN[1] - OPP_SPAWN[1]) * 0.22 + flankSign * FP * 14), FP * 6, (H - 6) * FP)
          ];
        } else if (tracks.size === 0 && o.tick < 420) {
          const aw = (angTo(CENTER_PT[0], CENTER_PT[1], OPP_SPAWN[0], OPP_SPAWN[1]) + flankSign * 920) & (FULL - 1);
          const rad = (aw / FULL) * TWO_PI;
          goal = [
            clamp(mRound(CENTER_PT[0] + mCos(rad) * FP * (IS_CITY ? 12 : 16)), FP * 4, (W - 4) * FP),
            clamp(mRound(CENTER_PT[1] + mSin(rad) * FP * (IS_CITY ? 12 : 16)), FP * 4, (H - 4) * FP)
          ];
        } else {
          const rot = o.tick > 1100 ? (o.tick >> 8) : 0;
          const sweep = (blindCentreSweep || needCentreScout) && ws.centreOb ? ws.centreOb : (pool.length ? pool[(idx + rot) % pool.length] : (obs[(idx + rot) % mMax(1, obs.length)] || { x: CENTER_PT[0], y: CENTER_PT[1] }));
          const oppCloseScan = (blindCentreSweep || needCentreScout || (o.tick > 1500 && !enemySpotterAlive && idx === 0 && (sweep.owner === OPP || (ws.trailing && sweep.owner !== SIDE)))) && carriers.some(c => c.ammo > 0 && dist(c.x, c.y, sweep.x, sweep.y) <= FP * 38);
          const rSw = oppCloseScan ? 6.0 : (IS_CITY ? 8.5 : 10.5);
          const aw = (angTo(sweep.x, sweep.y, OPP_SPAWN[0], OPP_SPAWN[1]) + flankSign * 720) & (FULL - 1);
          const rad = (aw / FULL) * TWO_PI;
          goal = [
            clamp(mRound(sweep.x + mCos(rad) * FP * rSw), FP * 4, (W - 4) * FP),
            clamp(mRound(sweep.y + mSin(rad) * FP * rSw), FP * 4, (H - 4) * FP)
          ];
        }
        if (carriers.length > 0 && tracks.size === 0) {
          const leadC = carriers[0];
          const leash = o.tick < 280 ? (IS_CITY ? 14 : 17) : (IS_CITY ? 19 : 22);
          if (dist(goal[0], goal[1], leadC.x, leadC.y) > FP * leash) {
            const fa = (angTo(leadC.x, leadC.y, CENTER_PT[0], CENTER_PT[1]) + flankSign * 650) & (FULL - 1);
            const fr = (fa / FULL) * TWO_PI;
            goal = [
              clamp(mRound(leadC.x + mCos(fr) * FP * leash), FP * 4, (W - 4) * FP),
              clamp(mRound(leadC.y + mSin(fr) * FP * leash), FP * 4, (H - 4) * FP)
            ];
          }
        }
      }
    }
  }

  if (drones.length >= 2) {
    const partner = drones.find(d => d.id !== u.id);
    if (partner && dist(goal[0], goal[1], partner.x, partner.y) < FP * 10) {
      const away = angTo(partner.x, partner.y, goal[0], goal[1]);
      const rad = (away / FULL) * TWO_PI;
      goal = [
        clamp(mRound(goal[0] + mCos(rad) * FP * 6), FP * 4, (W - 4) * FP),
        clamp(mRound(goal[1] + mSin(rad) * FP * 6), FP * 4, (H - 4) * FP)
      ];
    }
  }
  return { goal, field: null, allowReverse: false, slowFrac };
}

// 4. MissileArbiter (Flank + Kite + Hill Pressure Balance)
function pickFlankObjective(obs, avoidOb) {
  let best = null, bD = Infinity;
  for (let i = 0; i < obs.length; i++) {
    const ob = obs[i];
    if (ob === avoidOb) continue;
    if (dist2(ob.x, ob.y, CENTER_PT[0], CENTER_PT[1]) < (FP * 4) ** 2) continue;
    const d = dist(SPAWN[0], SPAWN[1], ob.x, ob.y);
    if (d < bD) { bD = d; best = ob; }
  }
  return best;
}

function getObjField(obs, targetOb) {
  if (!targetOb) return centerField;
  for (let i = 0; i < obs.length; i++) if (obs[i] === targetOb && objFields[i]) return objFields[i];
  return centerField;
}

function decideMissileGoal(u, myCi, ws, claimedObRef) {
  const { o, carriers, drones, obs, remTicks, lead, urgency, hasEnemyBrawler, enemySpotterAlive, bothBlind, noEnemyAA } = ws;
  const spec = R.units.missile;
  const crossSign = myCi % 2 === 0 ? -1 : 1;

  // Nearest threat (excluding drones)
  let nearThreat = null, nearD = Infinity;
  let liveGround = 0;
  for (const tr of tracks.values()) {
    if (tr.kind === "drone") continue;
    if (tr.live) liveGround++;
    if (!tr.live && o.tick - tr.lastSeen > 220) continue;
    const d = dist(u.x, u.y, tr.x, tr.y);
    if (d < nearD) { nearD = d; nearThreat = tr; }
  }

  // Resupply check (40 ticks/round in s3.0.1)
  const needRearm = (u.ammo === 0 && remTicks > 350) ||
    (u.ammo === 1 && lead > 250 && (!nearThreat || nearD > FP * 30) && dist(u.x, u.y, SPAWN[0], SPAWN[1]) < FP * 35);
  const rearming = u.ammo < 3 && dist(u.x, u.y, SPAWN[0], SPAWN[1]) <= (R.resupply?.radius ?? FP * 3) + FP;
  if (needRearm || rearming) {
    if (dist(u.x, u.y, SPAWN[0], SPAWN[1]) <= (R.resupply?.radius ?? FP * 3) * 0.85) return { goal: null, field: null, allowReverse: false, slowFrac: 1 };
    return { goal: SPAWN, field: spawnField, allowReverse: false, slowFrac: 1 };
  }

  const enemyAliveEst = Array.from(tracks.values()).filter(t => t.kind !== "drone" && (t.live || o.tick - t.lastSeen <= 300)).length;
  const canPeekBlind = bothBlind && u.reload <= 35 && nearD >= FP * 15.0;
  const safeVsBlindMbt = noEnemyAA && nearThreat?.kind === "mbt" && nearD >= FP * 21.0;
  const kiteThr = nearThreat?.kind === "mbt" ? 29.0 : 24.5;
  if (nearThreat && nearD < FP * kiteThr && !canPeekBlind && !safeVsBlindMbt) {
    const aw = (angTo(nearThreat.x, nearThreat.y, u.x, u.y) + crossSign * 360) & (FULL - 1);
    const rad = (aw / FULL) * TWO_PI;
    const kiteR = nearThreat.kind === "mbt" ? 34 : (nearThreat.kind === "missile" && !hasEnemyBrawler ? 33 : 31);
    const kx = clamp(mRound(nearThreat.x + mCos(rad) * FP * kiteR), FP * 4, (W - 4) * FP);
    const ky = clamp(mRound(nearThreat.y + mSin(rad) * FP * kiteR), FP * 4, (H - 4) * FP);
    const g = isPass(kx >> 16, ky >> 16) ? [kx, ky] : SPAWN;
    return { goal: g, field: g === SPAWN ? spawnField : null, allowReverse: nearD < FP * 20, slowFrac: 1 };
  }

  let tgt = null, ndT = Infinity;
  for (const tr of tracks.values()) {
    if (tr.kind === "drone") continue;
    if (!tr.live && o.tick - tr.lastSeen > 260) continue;
    const d = dist(u.x, u.y, tr.x, tr.y);
    if (d < ndT) { ndT = d; tgt = tr; }
  }

  const partner = carriers.find(p => p.id !== u.id);
  const killAdv = (peakEnemyCombatants >= 2 && enemyAliveEst < peakEnemyCombatants) || (carriers.length === 2 && o.tick > 650 && liveGround <= 1 && tracks.size <= 2);
  const noKnownComb = enemyAliveEst === 0 && o.tick > 700 && (drones.length > 0 || !ws.spotterRecent650);
  const allowDanger = killAdv || noKnownComb || bothBlind;

  let pickOb = null, bObSc = -1e9;
  for (let i = 0; i < obs.length; i++) {
    const ob = obs[i];
    if (!bothBlind && ob === claimedObRef.ob) continue;
    const isC = dist2(ob.x, ob.y, CENTER_PT[0], CENTER_PT[1]) < (FP * 4) ** 2;
    if (isC && o.tick < ws.opensAt - 80) continue;
    let brawlerNear = false, threatNear = false;
    for (const tr of tracks.values()) {
      if (tr.kind === "drone") continue;
      if (o.tick - tr.lastSeen > 240) continue;
      const doTr = dist(ob.x, ob.y, tr.x, tr.y);
      if (tr.kind === "mbt" || tr.kind === "apc") { if (doTr <= FP * 26) brawlerNear = true; }
      else if (doTr <= FP * 24) threatNear = true;
    }
    if (brawlerNear) continue;
    if (threatNear && !allowDanger) continue;
    if (isC && MAP_FAM === "nature" && !killAdv && !noKnownComb && !bothBlind && o.tick < 850 && tracks.size > 0) continue;
    if (tgt && !(isC && killAdv && ws.trailing) && dist(ob.x, ob.y, tgt.x, tgt.y) > spec.gun.maxRange - FP * 2.2) continue;
    const dU = dist(u.x, u.y, ob.x, ob.y) / FP;
    const sc = ob.weight * (ob.owner === OPP ? 34 : ob.owner !== SIDE ? 28 : 8) - dU * 1.0;
    if (sc > bObSc) { bObSc = sc; pickOb = ob; }
  }

  const isHomeSide = ob => dist(ob.x, ob.y, SPAWN[0], SPAWN[1]) + FP * 2 < dist(ob.x, ob.y, OPP_SPAWN[0], OPP_SPAWN[1]);
  const safeCohesiveOb = pickOb && (!partner || dist(pickOb.x, pickOb.y, partner.x, partner.y) <= FP * 17 || !ws.hasEnemyMissile || ws.hasEnemyBrawler || killAdv || noKnownComb || bothBlind || isHomeSide(pickOb));
  if (pickOb && safeCohesiveOb && (pickOb.owner !== SIDE || allowDanger || noKnownComb) && (myCi === 0 || drones.length === 0 || noKnownComb || killAdv || bothBlind || !ws.hasEnemyMissile || ws.hasEnemyBrawler)) {
    claimedObRef.ob = pickOb;
    if (bothBlind && dist(u.x, u.y, pickOb.x, pickOb.y) <= pickOb.radius * 0.72) {
      if (myCi === 0) return { goal: null, field: null, allowReverse: false, slowFrac: 1 };
      const ox = clamp(mRound(pickOb.x + crossSign * FP * 3.2), FP * 4, (W - 4) * FP);
      const oy = clamp(mRound(pickOb.y + crossSign * FP * 1.8), FP * 4, (H - 4) * FP);
      if (dist(u.x, u.y, ox, oy) <= FP * 1.5) return { goal: null, field: null, allowReverse: false, slowFrac: 1 };
      return { goal: [ox, oy], field: null, allowReverse: false, slowFrac: 1 };
    }
    if (dist(u.x, u.y, pickOb.x, pickOb.y) <= pickOb.radius * 0.58) return { goal: null, field: null, allowReverse: false, slowFrac: 1 };
    return { goal: [pickOb.x, pickOb.y], field: getObjField(obs, pickOb), allowReverse: false, slowFrac: 1 };
  }

  if (!tgt && o.tick < 460 && myCi === 0) {
    const homeFlank = pickFlankObjective(obs, claimedObRef.ob);
    if (homeFlank && isHomeSide(homeFlank) && homeFlank.owner !== SIDE) {
      claimedObRef.ob = homeFlank;
      return { goal: [homeFlank.x, homeFlank.y], field: getObjField(obs, homeFlank), allowReverse: false, slowFrac: 1 };
    }
  }

  // Data-link Kite Band (29-37t vs missile, 31-38t vs MBT, 15.8t blind peek) keeping carriers cohesive!
  if (tgt) {
    const wantMin = bothBlind ? 15.2 : (tgt.kind === "mbt" ? 31.0 : 28.5);
    const wantMax = bothBlind ? 17.2 : (spec.gun.maxRange / FP - 2.2);
    const dT = ndT / FP;
    if (dT > wantMax) {
      const ang = (angTo(tgt.x, tgt.y, u.x, u.y) + crossSign * 260) & (FULL - 1);
      const rad = (ang / FULL) * TWO_PI;
      const gx = clamp(mRound(tgt.x + mCos(rad) * FP * (bothBlind ? 15.8 : 34.5)), FP * 4, (W - 4) * FP);
      const gy = clamp(mRound(tgt.y + mSin(rad) * FP * (bothBlind ? 15.8 : 34.5)), FP * 4, (H - 4) * FP);
      return { goal: [gx, gy], field: null, allowReverse: false, slowFrac: 1 };
    }
    if (dT < wantMin) {
      const ang = (angTo(tgt.x, tgt.y, u.x, u.y) + crossSign * 280) & (FULL - 1);
      const rad = (ang / FULL) * TWO_PI;
      const backR = tgt.kind === "mbt" ? 34.5 : 32.5;
      const gx = clamp(mRound(tgt.x + mCos(rad) * FP * backR), FP * 4, (W - 4) * FP);
      const gy = clamp(mRound(tgt.y + mSin(rad) * FP * backR), FP * 4, (H - 4) * FP);
      return { goal: [gx, gy], field: null, allowReverse: true, slowFrac: 1 };
    }
    if (pickOb && safeCohesiveOb && dist(u.x, u.y, pickOb.x, pickOb.y) > pickOb.radius * 0.65) {
      claimedObRef.ob = pickOb;
      return { goal: [pickOb.x, pickOb.y], field: getObjField(obs, pickOb), allowReverse: false, slowFrac: 1 };
    }
    return { goal: null, field: null, allowReverse: false, slowFrac: 1 };
  }

  // Opening overwatch stage (~21t city / ~22t nature) so carriers support drones without driving into 20t MBT trap
  const backAng = (angTo(CENTER_PT[0], CENTER_PT[1], SPAWN[0], SPAWN[1]) + crossSign * 420) & (FULL - 1);
  const rad = (backAng / FULL) * TWO_PI;
  const sx = clamp(mRound(CENTER_PT[0] + mCos(rad) * FP * (IS_CITY ? 21 : 22)), FP * 4, (W - 4) * FP);
  const sy = clamp(mRound(CENTER_PT[1] + mSin(rad) * FP * (IS_CITY ? 21 : 22)), FP * 4, (H - 4) * FP);
  return { goal: isPass(sx >> 16, sy >> 16) ? [sx, sy] : CENTER_PT, field: centerField, allowReverse: false, slowFrac: 1 };
}

// 5. MotionArbiter (Single movement command + incoming evade + hazardClear BFS + Deadlock Yield)
function runMotionArbiter(u, spec, plan, ws) {
  const { o, alive } = ws;
  const ord = { id: u.id };
  if (!o.canMove) return ord;
  const isAir = !!spec.air;

  const bT = u.blocked ? (blockedTicks.get(u.id) || 0) + 1 : 0;
  blockedTicks.set(u.id, bT);

  // Incoming artillery splash dodge
  if (!isAir && o.incoming) {
    for (let i = 0; i < o.incoming.length; i++) {
      if (dist2(u.x, u.y, o.incoming[i].x, o.incoming[i].y) < (FP * 5.0) ** 2) {
        const aw = angTo(o.incoming[i].x, o.incoming[i].y, u.x, u.y);
        const rad = (aw / FULL) * TWO_PI;
        plan = {
          goal: [clamp(mRound(u.x + mCos(rad) * FP * 6), FP * 3, (W - 3) * FP), clamp(mRound(u.y + mSin(rad) * FP * 6), FP * 3, (H - 3) * FP)],
          field: null, allowReverse: false, slowFrac: 1
        };
        break;
      }
    }
  }

  let goal = plan.goal;
  let yielding = false;

  // Deadlock Yield for ground units (never overridden by objFields)
  if (!isAir) {
    let closeAlly = null, minD = FP * 2.5;
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      if (a.id === u.id || R.units[a.kind]?.air) continue;
      const d = dist(u.x, u.y, a.x, a.y);
      if (d < minD) { minD = d; closeAlly = a; }
    }
    if ((bT >= 4 || (bT >= 2 && closeAlly) || minD < FP * 1.8) && o.tick >= (yieldUntil.get(u.id) || 0)) {
      let should = true;
      if (closeAlly && (u.hp > closeAlly.hp || (u.hp === closeAlly.hp && u.id < closeAlly.id))) should = false;
      if (should) {
        yieldUntil.set(u.id, o.tick + 10);
        const base = closeAlly ? angTo(closeAlly.x, closeAlly.y, u.x, u.y) : u.heading;
        const s0 = ((u.id + (o.tick >> 4)) & 1) ? 1024 : -1024;
        let pickA = (base + s0) & (FULL - 1);
        for (const off of [s0, -s0, 2048]) {
          const ca = (base + off) & (FULL - 1), rad = (ca / FULL) * TWO_PI;
          const tx = clamp(mRound(u.x + mCos(rad) * FP * 2.2) >> 16, 0, W - 1);
          const ty = clamp(mRound(u.y + mSin(rad) * FP * 2.2) >> 16, 0, H - 1);
          if (isPass(tx, ty)) { pickA = ca; break; }
        }
        yieldDir.set(u.id, pickA);
      }
    }
    if (o.tick < (yieldUntil.get(u.id) || 0)) {
      yielding = true;
      const ya = yieldDir.get(u.id) ?? ((u.heading + 1024) & (FULL - 1));
      const rad = (ya / FULL) * TWO_PI;
      const gx = clamp(mRound(u.x + mCos(rad) * FP * 3.0), FP * 2, (W - 2) * FP);
      const gy = clamp(mRound(u.y + mSin(rad) * FP * 3.0), FP * 2, (H - 2) * FP);
      if (isPass(gx >> 16, gy >> 16)) goal = [gx, gy];
      else {
        ord.throttle = -mRound(FP * 0.75);
        ord.steer = ((u.id + (o.tick >> 3)) & 1) ? FP : -FP;
        return ord;
      }
    }
  }

  if (!goal || dist(u.x, u.y, goal[0], goal[1]) < FP * 1.0) {
    ord.throttle = 0; ord.steer = 0;
    return ord;
  }

  let wx = goal[0], wy = goal[1];
  if (!isAir && !yielding) {
    const ux = clamp(u.x >> 16, 0, W - 1), uy = clamp(u.y >> 16, 0, H - 1);
    const fld = plan.field;
    if (fld && fld[uy * W + ux] < 60000 && dist(u.x, u.y, goal[0], goal[1]) > FP * 3.5) {
      let bestSc = fld[uy * W + ux] * 100, bx = ux, by = uy;
      const d4x = [1, -1, 0, 0], d4y = [0, 0, 1, -1];
      for (let i = 0; i < 4; i++) {
        const nx = ux + d4x[i], ny = uy + d4y[i];
        if (!isPass(nx, ny)) continue;
        const ni = ny * W + nx, nd = fld[ni];
        if (nd >= 60000) continue;
        const sc = nd * 100 - (hazardClear[ni] ? 45 : (wallClear[ni] ? 25 : 0)) - (roadGrid[ni] ? 10 : 0);
        if (sc < bestSc) { bestSc = sc; bx = nx; by = ny; }
      }
      if (bx !== ux || by !== uy) [wx, wy] = tileCenter(bx, by);
    } else {
      const a0 = angTo(u.x, u.y, goal[0], goal[1]);
      for (const off of [0, 256, -256, 512, -512, 768, -768, 1024, -1024]) {
        const rad = (((a0 + off) & (FULL - 1)) / FULL) * TWO_PI;
        const cx = clamp(mRound(u.x + mCos(rad) * FP * 1.4), FP, (W - 1) * FP);
        const cy = clamp(mRound(u.y + mSin(rad) * FP * 1.4), FP, (H - 1) * FP);
        const ctx = cx >> 16, cty = cy >> 16;
        if (isPass(ctx, cty) && isPass(ctx, uy) && isPass(ux, cty)) { wx = cx; wy = cy; break; }
      }
    }
  } else if (isAir && bT >= 6) {
    const a = angTo(u.x, u.y, CENTER_PT[0], CENTER_PT[1]) + (((u.id & 1) ? 1 : -1) * 512);
    const rad = ((a & (FULL - 1)) / FULL) * TWO_PI;
    wx = clamp(mRound(u.x + mCos(rad) * FP * 8), FP * 4, (W - 4) * FP);
    wy = clamp(mRound(u.y + mSin(rad) * FP * 8), FP * 4, (H - 4) * FP);
  }

  const df = angDiff(u.heading, angTo(u.x, u.y, wx, wy));
  const absDf = mAbs(df);
  if (plan.allowReverse && !isAir && absDf > 1400) {
    const rf = angDiff((u.heading + 2048) & (FULL - 1), angTo(u.x, u.y, wx, wy));
    ord.steer = clamp(mRound((rf / 256) * FP), -FP, FP);
    ord.throttle = -mRound(FP * plan.slowFrac);
  } else {
    ord.steer = clamp(mRound((df / 256) * FP), -FP, FP);
    const baseThr = absDf > 1350 ? 0.2 : absDf > 800 ? 0.6 : 1.0;
    ord.throttle = clamp(mRound(FP * baseThr * (plan.slowFrac ?? 1)), -FP, FP);
  }
  return ord;
}

globalThis.controller = {
  draft(h) {
    const r = h.draft?.roster || [];
    const d = ["drone", "drone", "missile", "missile"].filter(k => r.includes(k));
    return d.length >= (h.draft?.min || 3) ? d : (h.draft?.default || ["drone", "drone", "missile", "missile"]);
  },

  hello(h) {
    initIntel(h);
    resetMemory();
  },

  tick(o) {
    if (o.tick <= prevTick) resetMemory();
    prevTick = o.tick;
    if (!o.canMove) return { units: [] };

    const ws = updateWorldState(o);
    const ordersById = new Map();
    const claimedObRef = { ob: null };

    let di = 0, ci = 0;
    for (let i = 0; i < ws.alive.length; i++) {
      const u = ws.alive[i];
      const spec = R.units[u.kind];
      if (!spec) continue;
      const plan = spec.air ? decideDroneGoal(u, di++, ws) : decideMissileGoal(u, ci++, ws, claimedObRef);
      ordersById.set(u.id, runMotionArbiter(u, spec, plan, ws));
    }

    runFireArbiter(ws, ordersById);
    return { units: Array.from(ordersById.values()) };
  }
};

