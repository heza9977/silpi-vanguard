// FX1 V6.11 — V6.10 baseline + match-local threat-memory reset.\n// C4ISR Tactical Controller v27 — Season 3 "Apex Overwatch v7 — Hiii-Doctrine" (s3.0.1)
// Modular upgrades over v26 (c41-v26) integrating Rank #1 hiii-2255 tactics:
// 1. Parallel-Lock + Single-Fire Execution: Both carriers lock targets <= dmg (e.g. 30HP drones)
//    in parallel as LoS backup, using true rules.units[kind].hp at fire time so only 1 carrier
//    fires while the second immediately retargets without overkill waste.
// 2. Synchronized Double-Volley Release: Holds carrier fire briefly (<=16t) on healthy 90HP missile
//    carriers when partner is at lockTicks >= 34 to delete them in a single simultaneous volley.
// 3. Phalanx Short Drone-Screen (t < 200, !isCity): Keeps opening drones tight and 14-16t ahead
//    of carriers rather than diving to 9.5t into enemy 40t AA before carriers cover them.

const FP = 65536;
const FULL = 4096;
const TWO_PI = Math.PI * 2;

let rules, map, side, W, H, passGrid, isCity;
let spawnPt, enemySpawnPt, centerPt;
let objFields = [];
let spawnField = null;
let centerField = null;
let tracks = new Map();
let missileFlight = new Map();
let blockedTicks = new Map();
let lastContactTick = -999;
let lastSpotterSeenTick = -999;
let enemyHasBrawler = false;
let squadFocusId = 0;
let peakEnemyCombatants = 0;
let prevUnitHp = new Map();
let droneHitTick = new Map();
let droneHitStreak = new Map();

const seenIds = new Set();
const aliveUnits = [];
const carriers = [];
const drones = [];
const enemyAntiAir = [];
const lockReservedDmg = new Map();
const inflightReservedDmg = new Map();
const firedThisTickDmg = new Map();

const ENABLE_T1_SINGLE_FIRE = true;
const ENABLE_T2_SYNC_VOLLEY = true;
const ENABLE_T3_PHALANX = true;
const SYNC_MIN_PARTNER_LOCK = 34;
const SYNC_MAX_HOLD_TICKS = 16;
const PHALANX_TICKS = 200;
const PHALANX_LEAD = 15;
const PHALANX_SPREAD = 150;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function angleTo(ax, ay, bx, by) {
  return Math.round((Math.atan2(by - ay, bx - ax) / TWO_PI) * FULL) & (FULL - 1);
}
function angDiff(a, b) {
  const d = (b - a) & (FULL - 1);
  return d > FULL / 2 ? d - FULL : d;
}
function tileCenter(tx, ty) {
  return [tx * FP + (FP >> 1), ty * FP + (FP >> 1)];
}
function isTilePassable(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
  return passGrid[ty * W + tx] === 1;
}

function findNearestPassableTile(tx, ty) {
  tx = clamp(tx, 0, W - 1);
  ty = clamp(ty, 0, H - 1);
  if (passGrid[ty * W + tx] === 1) return [tx, ty];
  for (let r = 1; r <= 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = tx + dx, ny = ty + dy;
        if (isTilePassable(nx, ny)) return [nx, ny];
      }
    }
  }
  return null;
}

function buildBfsField(goalTx, goalTy) {
  const distArr = new Uint16Array(W * H);
  distArr.fill(65535);
  const start = findNearestPassableTile(goalTx, goalTy);
  if (!start) return distArr;
  const q = new Int32Array(W * H);
  let head = 0, tail = 0;
  const sIdx = start[1] * W + start[0];
  distArr[sIdx] = 0;
  q[tail++] = sIdx;
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  while (head < tail) {
    const idx = q[head++];
    const d = distArr[idx] + 1;
    const x = idx % W;
    const y = (idx - x) / W;
    for (let k = 0; k < 4; k++) {
      const nx = x + dx[k], ny = y + dy[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const nIdx = ny * W + nx;
      if (passGrid[nIdx] === 0 || distArr[nIdx] <= d) continue;
      distArr[nIdx] = d;
      q[tail++] = nIdx;
    }
  }
  return distArr;
}

const DIRS = [
  [1, 0, 100], [-1, 0, 100], [0, 1, 100], [0, -1, 100],
  [1, 1, 141], [1, -1, 141], [-1, 1, 141], [-1, -1, 141]
];

function nextWaypointFromField(u, field, goalX, goalY) {
  const tx = clamp(Math.floor(u.x / FP), 0, W - 1);
  const ty = clamp(Math.floor(u.y / FP), 0, H - 1);
  const hereD = field[ty * W + tx];
  if (hereD === 65535 || hereD <= 2) return [goalX, goalY];

  let bestTx = tx, bestTy = ty, bestScore = hereD * 100;
  for (let ii = 0; ii < 8; ii++) {
    const i = side === 1 ? (ii ^ 1) : ii;
    const [dx, dy, stepCost] = DIRS[i];
    const nx = tx + dx, ny = ty + dy;
    if (!isTilePassable(nx, ny)) continue;
    if (dx !== 0 && dy !== 0) {
      if (!isTilePassable(tx + dx, ty) || !isTilePassable(tx, ty + dy)) continue;
    }
    const nd = field[ny * W + nx];
    if (nd === 65535) continue;
    const tClass = map.terrain[ny * W + nx];
    const tPenalty = tClass === 1 ? 18 : tClass === 3 ? 12 : tClass === 5 ? -18 : 0; // Prefer traversable forest cover (terrain class 5).
    const score = nd * 100 + stepCost * 0.2 + tPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestTx = nx;
      bestTy = ny;
    }
  }
  return tileCenter(bestTx, bestTy);
}

function updateTracks(o) {
  seenIds.clear();
  for (let i = 0; i < o.contacts.length; i++) {
    const c = o.contacts[i];
    if (c.kind === "drone" || c.kind === "scout") lastSpotterSeenTick = o.tick;
    if (c.kind === "mbt" || c.kind === "apc" || c.kind === "artillery") enemyHasBrawler = true;
    seenIds.add(c.id);
    const prev = tracks.get(c.id);
    const rad = (c.heading / FULL) * TWO_PI;
    const vx = Math.cos(rad) * c.speed;
    const vy = Math.sin(rad) * c.speed;
    const maxHp = rules.units[c.kind]?.maxHp ?? 100;
    const realMaxHp = rules.units[c.kind]?.hp ?? maxHp;
    const estHp = Math.max(1, Math.round((c.hpFrac / FP) * maxHp));
    const realHp = Math.max(1, Math.round((c.hpFrac / FP) * realMaxHp));
    if (prev) {
      const dt = Math.max(1, o.tick - prev.lastSeen);
      prev.vx = dt <= 3 ? (c.x - prev.x) / dt : vx;
      prev.vy = dt <= 3 ? (c.y - prev.y) / dt : vy;
      prev.x = c.x;
      prev.y = c.y;
      prev.heading = c.heading;
      prev.speed = c.speed;
      prev.hpFrac = c.hpFrac;
      prev.estHp = estHp;
      prev.realHp = realHp;
      prev.lastSeen = o.tick;
      prev.live = true;
    } else {
      tracks.set(c.id, {
        id: c.id, kind: c.kind, x: c.x, y: c.y, vx, vy,
        heading: c.heading, speed: c.speed, hpFrac: c.hpFrac, estHp, realHp,
        lastSeen: o.tick, live: true
      });
    }
  }
  if (o.contacts.length > 0) lastContactTick = o.tick;
  for (const [id, tr] of tracks) {
    if (!seenIds.has(id)) {
      tr.live = false;
      if (o.tick - tr.lastSeen > 500) tracks.delete(id);
    }
  }
}

function expectedMissileDmg(shooter, tgt) {
  const sp = rules.units[shooter.kind];
  const tp = rules.units[tgt.kind];
  const armArr = tp?.armor || [4, 4, 2];
  const incAng = angleTo(tgt.x, tgt.y, shooter.x, shooter.y);
  const rel = Math.abs(angDiff(tgt.heading ?? 0, incAng));
  const arm = rel <= 512 ? armArr[0] : rel >= 1536 ? armArr[2] : armArr[1];
  return Math.max(20, sp.gun.damage - arm);
}

function bestFieldToward(objectives, tx, ty) {
  let bestF = centerField;
  let bestD = dist(tx, ty, centerPt[0], centerPt[1]);
  if (objectives) {
    for (let i = 0; i < objectives.length; i++) {
      if (!objFields[i]) continue;
      const d = dist(tx, ty, objectives[i].x, objectives[i].y);
      if (d < bestD) { bestD = d; bestF = objFields[i]; }
    }
  }
  return bestF;
}

function isObjectiveDangerous(ob, tick, capAdvantage, hasLiveNear, blindMissileOnly) {
  const isCentre = Math.abs(ob.x - centerPt[0]) < FP * 4 && Math.abs(ob.y - centerPt[1]) < FP * 4;
  if (map.family === "nature" && !capAdvantage && !blindMissileOnly) {
    if (isCentre && tick < 700) return true;
    if (ob.owner === 1 - side && !hasLiveNear) return true;
  }
  const maxAge = capAdvantage ? 110 : 160;
  const maxR = capAdvantage ? FP * 13 : FP * 16;
  for (const [, tr] of tracks) {
    if (tr.kind === "drone" || tr.kind === "scout") continue;
    const age = tick - tr.lastSeen;
    if (age <= maxAge && dist(ob.x, ob.y, tr.x, tr.y) <= maxR) return true;
  }
  return false;
}

function isInActiveSmoke(x, y, smokes) {
  for (let i = 0; i < smokes.length; i++) {
    if (dist(x, y, smokes[i].x, smokes[i].y) <= smokes[i].radius) return true;
  }
  return false;
}

function getObjectiveField(objectives, targetObj) {
  if (!objectives || !objectives.length) return objFields[0] || spawnField;
  for (let i = 0; i < objectives.length; i++) {
    if (objectives[i] === targetObj && objFields[i]) return objFields[i];
  }
  return objFields[0] || spawnField;
}

function pickSafeObjective(o, u, allowDangerous, avoidOb, capAdvantage, blindMissileOnly) {
  const obs = o.objectives;
  if (!obs || !obs.length) return null;
  const centreOpenTick = rules.objectives?.centreOpensAt ?? 0;
  let best = null;
  let bestScore = -1e9;
  for (let i = 0; i < obs.length; i++) {
    const ob = obs[i];
    const hasLiveNear = (o.contacts || []).some(c => c.kind !== "drone" && dist(c.x, c.y, ob.x, ob.y) <= FP * 16);
    if (!allowDangerous && isObjectiveDangerous(ob, o.tick, capAdvantage, hasLiveNear, blindMissileOnly)) continue;
    const isCentre = Math.abs(ob.x - centerPt[0]) < FP * 4 && Math.abs(ob.y - centerPt[1]) < FP * 4;
    if (isCentre && o.tick + 40 < centreOpenTick) continue;
    const dTiles = dist(u.x, u.y, ob.x, ob.y) / FP;
    const alreadyHeld = ob.owner === side && ob.state === "held";
    const urgency = alreadyHeld ? 0.08 : (ob.owner === 1 - side ? 1.85 : 1.35);
    let s = (ob.weight * urgency * 25) / (4 + dTiles);
    if (avoidOb && ob === avoidOb && !alreadyHeld) s *= 0.25;
    if (s > bestScore) {
      bestScore = s;
      best = ob;
    }
  }
  return best;
}

function steerToPoint(u, spec, gx, gy, allowReverse, unitsList, isAir, slowFraction) {
  let tx = gx, ty = gy;
  let repX = 0, repY = 0;
  const minSep = isAir ? FP * 9 : FP * 2.8;
  for (let i = 0; i < unitsList.length; i++) {
    const f = unitsList[i];
    if (f.id === u.id) continue;
    if (!!rules.units[f.kind]?.air !== isAir) continue;
    const d = dist(u.x, u.y, f.x, f.y);
    if (d > 1 && d < minSep) {
      const push = ((minSep - d) / minSep) * (isAir ? FP * 4.5 : FP * 2.5);
      repX += ((u.x - f.x) / d) * push;
      repY += ((u.y - f.y) / d) * push;
    }
  }
  tx += repX;
  ty += repY;

  let want = angleTo(u.x, u.y, tx, ty);
  if (!isAir) {
    const offsets = [0, 256, -256, 512, -512, 768, -768, 1024, -1024];
    for (let k = 0; k < offsets.length; k++) {
      const a = (want + offsets[k]) & (FULL - 1);
      const rad = (a / FULL) * TWO_PI;
      const lx = u.x + Math.cos(rad) * FP * 1.15;
      const ly = u.y + Math.sin(rad) * FP * 1.15;
      const ltx = clamp(Math.floor(lx / FP), 0, W - 1);
      const lty = clamp(Math.floor(ly / FP), 0, H - 1);
      if (isTilePassable(ltx, lty)) {
        want = a;
        break;
      }
    }
  }

  const diff = angDiff(u.heading, want);
  const tr = Math.max(1, spec.turnRate);
  if (allowReverse && Math.abs(diff) > 1365) {
    const revWant = (want + FULL / 2) & (FULL - 1);
    const revDiff = angDiff(u.heading, revWant);
    return {
      steer: clamp(Math.round((revDiff / tr) * FP), -FP, FP),
      throttle: Math.abs(revDiff) > 680 ? -Math.round(FP * 0.4) : -FP
    };
  }
  let thr = Math.abs(diff) > 768 ? Math.round(FP * 0.25) : Math.abs(diff) > 384 ? Math.round(FP * 0.65) : FP;
  if (slowFraction < 1) thr = Math.round(thr * slowFraction);
  return {
    steer: clamp(Math.round((diff / tr) * FP), -FP, FP),
    throttle: thr
  };
}

function evadeIncoming(u, incoming) {
  for (let i = 0; i < incoming.length; i++) {
    const inc = incoming[i];
    if (inc.ticks <= 32 && dist(u.x, u.y, inc.x, inc.y) < FP * 4.8) {
      const ang = angleTo(inc.x, inc.y, u.x, u.y);
      const rad = (ang / FULL) * TWO_PI;
      return [
        clamp(Math.round(u.x + Math.cos(rad) * FP * 7), FP * 2, (W - 2) * FP),
        clamp(Math.round(u.y + Math.sin(rad) * FP * 7), FP * 2, (H - 2) * FP)
      ];
    }
  }
  return null;
}

globalThis.controller = {
  draft(h) {
    const d = h.draft;
    if (!d) return undefined;
    const pick = ["drone", "drone", "missile", "missile"];
    const cost = pick.reduce((s, k) => s + (d.costs[k] ?? 99), 0);
    if (cost <= d.budget && pick.length >= d.min && pick.length <= d.max && pick.every(k => d.roster.includes(k))) {
      return pick;
    }
    return undefined;
  },

  hello(h) {
    rules = h.rules;
    map = h.map;
    side = h.side;
    W = map.width;
    H = map.height;
    isCity = map.family === "city";
    tracks = new Map();
    missileFlight = new Map();
    blockedTicks = new Map();
    lastContactTick = -999;
    lastSpotterSeenTick = -999;
    enemyHasBrawler = false;
    squadFocusId = 0;
    peakEnemyCombatants = 0;
    prevUnitHp = new Map();
    droneHitTick = new Map();
    // Match-local anti-air pressure memory must never leak into the next match.
    droneHitStreak = new Map();

    passGrid = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      passGrid[i] = (rules.terrainSpeed[map.terrain[i]] ?? 0) > 0 ? 1 : 0;
    }

    const sp = map.spawns[side];
    const esp = map.spawns[1 - side];
    spawnPt = tileCenter(sp[0], sp[1]);
    enemySpawnPt = tileCenter(esp[0], esp[1]);
    centerPt = tileCenter(W >> 1, H >> 1);

    spawnField = buildBfsField(sp[0], sp[1]);
    centerField = buildBfsField(W >> 1, H >> 1);
    objFields = (h.objectives || []).map(ob => buildBfsField(Math.floor(ob.x / FP), Math.floor(ob.y / FP)));
  },

  tick(o) {
    updateTracks(o);
    const orders = [];
    aliveUnits.length = 0;
    carriers.length = 0;
    drones.length = 0;
    for (let i = 0; i < o.units.length; i++) {
      const u = o.units[i];
      if (!u.alive) continue;
      const oldHp = prevUnitHp.get(u.id);
      if (oldHp !== undefined && u.hpFrac < oldHp && rules.units[u.kind]?.air) {
        const priorHit = droneHitTick.get(u.id) ?? -999;
        const priorStreak = droneHitStreak.get(u.id) ?? 0;
        droneHitStreak.set(u.id, o.tick - priorHit <= 180 ? priorStreak + 1 : 1);
        droneHitTick.set(u.id, o.tick);
      }
      prevUnitHp.set(u.id, u.hpFrac);
      aliveUnits.push(u);
      if (u.kind === "missile") carriers.push(u);
      else if (u.kind === "drone") drones.push(u);
    }

    let umbrellaX = spawnPt[0], umbrellaY = spawnPt[1];
    if (carriers.length > 0) {
      let sx = 0, sy = 0;
      for (let i = 0; i < carriers.length; i++) { sx += carriers[i].x; sy += carriers[i].y; }
      umbrellaX = Math.round(sx / carriers.length);
      umbrellaY = Math.round(sy / carriers.length);
    }

    const liveContacts = o.contacts;
    enemyAntiAir.length = 0;
    let enemyCombatantCount = 0;
    let freshestTrack = null;
    for (const [, tr] of tracks) {
      if (rules.units[tr.kind]?.gun?.antiAir || tr.kind === "missile") enemyAntiAir.push(tr);
      if (tr.kind !== "drone") enemyCombatantCount++;
      if (!freshestTrack || tr.lastSeen > freshestTrack.lastSeen) freshestTrack = tr;
    }
    if (enemyCombatantCount > peakEnemyCombatants) peakEnemyCombatants = enemyCombatantCount;
    const spottersAbsent = o.tick > 2200 && (o.tick - lastSpotterSeenTick) > 800;
    const hasEnemyMissile = enemyAntiAir.some(a => a.kind === "missile");
    const blindMissileOnly = spottersAbsent && hasEnemyMissile && enemyCombatantCount <= 1 && o.score[1 - side] > o.score[side];
    const allowApproachMissile = !hasEnemyMissile || blindMissileOnly;
    const zeroDronePair = drones.length === 0 && carriers.length === 2;
    const pairDist = zeroDronePair ? dist(carriers[0].x, carriers[0].y, carriers[1].x, carriers[1].y) : 0;

    let liveGroundCombatants = 0;
    let focusPick = null, focusPickScore = -1e9;
    for (let i = 0; i < liveContacts.length; i++) {
      const c = liveContacts[i];
      if (c.kind !== "drone") liveGroundCombatants++;
      const tr = tracks.get(c.id);
      const estHp = tr ? tr.estHp : 80;
      let fs = 0;
      if (c.id === squadFocusId) fs += 180;
      if (c.kind === "missile") fs += 340;
      else if (c.kind === "artillery") fs += 290;
      else if (c.kind === "scout") fs += 285;
      else if (c.kind === "drone") fs += 275;
      else if (c.kind === "apc") fs += 200;
      else fs += 150;
      fs += Math.max(0, 160 - estHp) * 1.4;
      if (isInActiveSmoke(c.x, c.y, o.smokes)) fs -= 240;
      if (fs > focusPickScore) { focusPickScore = fs; focusPick = c; }
    }
    squadFocusId = focusPick ? focusPick.id : 0;

    lockReservedDmg.clear();
    inflightReservedDmg.clear();
    firedThisTickDmg.clear();
    for (const [eid, mf] of missileFlight) {
      if (mf.untilTick > o.tick) {
        lockReservedDmg.set(eid, mf.predictedDmg);
        inflightReservedDmg.set(eid, mf.predictedDmg);
      } else missileFlight.delete(eid);
    }

    for (let ci = 0; ci < carriers.length; ci++) {
      const m = carriers[ci];
      m._chosenTarget = null;
      m._altTarget = null;
      m._approachTarget = null;
      if (m.ammo === 0) continue;
      let bestFarTarget = null, bestFarDist = Infinity;
      let bestTarget = null, secondTarget = null;
      let bestScore = -1e9, secondScore = -1e9;
      const spec = rules.units[m.kind];

      for (let i = 0; i < liveContacts.length; i++) {
        const c = liveContacts[i];
        const d = dist(m.x, m.y, c.x, c.y);
        if (d > spec.gun.maxRange) { if (c.kind !== "drone" && d < bestFarDist) { bestFarDist = d; bestFarTarget = c; } continue; }
        if (d < spec.gun.minRange) continue;
        const tr = tracks.get(c.id);
        const estHp = tr ? tr.estHp : 80;
        const realHp = tr ? tr.realHp : 80;
        const reserved = lockReservedDmg.get(c.id) || 0;
        const inflight = inflightReservedDmg.get(c.id) || 0;
        if (ENABLE_T1_SINGLE_FIRE ? (inflight >= realHp) : (reserved >= estHp)) continue;
        const inSmoke = isInActiveSmoke(c.x, c.y, o.smokes);
        if (inSmoke && m.ammo <= 2 && realHp > 50) continue;

        let score = 0;
        if (m.lockTarget === c.id) score += 260 + m.lockTicks * 7;
        if (c.id === squadFocusId && (m.lockTarget === c.id || m.lockTicks < 25)) score += 190;
        // V6.3 Hunter counter: break enemy air-screen before spending both carriers on one missile.
        // When our drones are alive, remove scout/anti-air pressure first; retain missile urgency.
        if (drones.length > 0 && c.kind === "scout") score += 430;
        else if (drones.length > 0 && c.kind === "drone") score += 410;
        else if (c.kind === "missile") score += 360;
        else if (c.kind === "artillery") score += 300;
        else if (c.kind === "scout") score += 285;
        else if (c.kind === "drone") score += 275;
        else if (c.kind === "apc") score += 195;
        else score += 135;
        // Additional anti-air urgency while our own drones remain operational.
        if (drones.length > 0 && rules.units[c.kind]?.gun?.antiAir) score += 150;
        if (enemyHasBrawler && (c.kind === "apc" || c.kind === "brawler")) score += 45;
        if (realHp <= 68) score += 130;
        if (inSmoke) score -= 260;
        score -= (ENABLE_T1_SINGLE_FIRE ? inflight : reserved) * 2.5;
        score -= d / (FP * 2);
        if (score > bestScore) {
          secondScore = bestScore;
          secondTarget = bestTarget;
          bestScore = score;
          bestTarget = c;
        } else if (score > secondScore) {
          secondScore = score;
          secondTarget = c;
        }
      }

      if (bestTarget) {
        m._chosenTarget = bestTarget;
        m._altTarget = secondTarget;
        const dmg = expectedMissileDmg(m, bestTarget);
        const tr = tracks.get(bestTarget.id);
        const estHp = tr ? tr.estHp : 80;
        if (!ENABLE_T1_SINGLE_FIRE) {
          if (estHp <= dmg || (m.lockTarget === bestTarget.id && m.lockTicks >= spec.gun.lockTicks - 8 && m.reload <= 8)) {
            lockReservedDmg.set(bestTarget.id, (lockReservedDmg.get(bestTarget.id) || 0) + dmg);
          }
        }
      } else if (allowApproachMissile && bestFarTarget) {
        m._approachTarget = bestFarTarget;
      } else if (allowApproachMissile && freshestTrack && freshestTrack.kind !== "drone" && o.tick - freshestTrack.lastSeen < (blindMissileOnly ? 460 : 260) && dist(m.x, m.y, freshestTrack.x, freshestTrack.y) > spec.gun.maxRange - FP * 2) {
        m._approachTarget = freshestTrack;
      }
    }

    const myScore = o.score[side], enScore = o.score[1 - side];
    const ticksLeft = rules.maxTicks - o.tick;
    const behindOnObj = enScore > myScore + 60;
    const enemySpotterRecent = lastSpotterSeenTick >= 0 && (o.tick - lastSpotterSeenTick) < 650;
    const noKnownCombatants = enemyCombatantCount === 0 && o.tick > 700 && (drones.length > 0 || (!zeroDronePair && !enemySpotterRecent) || peakEnemyCombatants === 0);
    const killAdvantage = (peakEnemyCombatants >= 2 && enemyCombatantCount < peakEnemyCombatants) ||
      (carriers.length === 2 && o.tick > 650 && liveGroundCombatants <= 1) ||
      blindMissileOnly;

    let droneIndex = 0;
    let carrierIndex = 0;
    let claimedObj = null;
    for (let i = 0; i < aliveUnits.length; i++) {
      const u = aliveUnits[i];
      const spec = rules.units[u.kind];
      const order = { id: u.id };
      const isAir = !!spec.air;

      if (u.blocked) blockedTicks.set(u.id, (blockedTicks.get(u.id) || 0) + 1);
      else blockedTicks.set(u.id, 0);
      const bTicks = blockedTicks.get(u.id) || 0;

      let nearThreat = null, nearThreatDist = Infinity;
      for (const [, tr] of tracks) {
        if (tr.kind === "drone") continue;
        if (!tr.live && o.tick - tr.lastSeen > 180) continue;
        const d = dist(u.x, u.y, tr.x, tr.y);
        if (d < nearThreatDist) { nearThreatDist = d; nearThreat = tr; }
      }

      let nearLive = null, nearLiveDist = Infinity;
      for (let j = 0; j < liveContacts.length; j++) {
        const c = liveContacts[j];
        const d = dist(u.x, u.y, c.x, c.y);
        if (d < nearLiveDist) { nearLiveDist = d; nearLive = c; }
      }

      let goal = null;
      let moveField = null;
      let allowReverse = false;
      let slowFrac = 1.0;

      const evade = !isAir ? evadeIncoming(u, o.incoming) : null;
      if (evade) {
        goal = evade;
      } else if (isAir) {
        const idx = droneIndex++;
        const flankSign = idx % 2 === 0 ? 1 : -1;

        let danger = null, dangerDist = Infinity, aaBurstCount = 0;
        const hitAge = o.tick - (droneHitTick.get(u.id) ?? -999);
        const recentlyHit = hitAge < 100;
        const repeatedlyHit = hitAge < 260 && (droneHitStreak.get(u.id) ?? 0) >= 2;
        for (let k = 0; k < enemyAntiAir.length; k++) {
          const aa = enemyAntiAir[k];
          if (!aa.live && o.tick - aa.lastSeen > (o.tick > 3000 ? 180 : 120)) continue;
          const d = dist(u.x, u.y, aa.x, aa.y);
          const baseRange = aa.kind === "missile" ? 33 : aa.kind === "scout" ? 21 : 16;
          const dynRange = (baseRange + (recentlyHit ? 4 : 0)) * FP;
          if (aa.kind !== "missile" && d < (baseRange + 3) * FP) aaBurstCount++;
          if (d < dynRange && d < dangerDist) {
            dangerDist = d;
            danger = aa;
          }
        }
        // V6.10 adaptive Hunter response: repeated AA contact increases standoff temporarily,
        // while a multi-AA cluster widens the leash without permanently abandoning objectives.
        const dynamicLeash = Math.min(9,
          (recentlyHit ? 4 : 0) + (repeatedlyHit ? 3 : 0) + (aaBurstCount >= 2 ? 2 : 0));

        const cityBonus = isCity ? -5 : 0;
        if (danger) {
          // Dynamic Safe Leash: widens (+4t) when taking AA fire or entering multi-AA burst zone
          // Blind-Missile Endgame: tighten orbit to 13.5-14.5t to pierce Forest+Fog when no spotters remain
          const safeOrbit = danger.kind === "missile" ? (blindMissileOnly ? (isCity ? 13.5 : 14.5) : (isCity ? 25 : 30) + dynamicLeash) :
            danger.kind === "apc" ? (isCity ? 15.5 : 16.5) + dynamicLeash :
            Math.max(16, 22 + cityBonus) + dynamicLeash;
          const awayAng = angleTo(danger.x, danger.y, u.x, u.y);
          const orbitAng = (awayAng + flankSign * (repeatedlyHit ? 480 : 320)) & (FULL - 1);
          const rad = (orbitAng / FULL) * TWO_PI;
          goal = [
            clamp(Math.round(danger.x + Math.cos(rad) * FP * safeOrbit), FP * 4, (W - 4) * FP),
            clamp(Math.round(danger.y + Math.sin(rad) * FP * safeOrbit), FP * 4, (H - 4) * FP)
          ];
        } else if (o.tick < (isCity ? 420 : 480) && carriers.length > 0) {
          // V6.5: split-flank approach. Drones stay behind the carrier line initially,
          // then take opposite outer lanes toward separate enemy-side objectives.
          // This avoids a stationary rear cluster and reduces hill-lock risk.
          const obs = o.objectives || [];
          const enemyObs = obs.filter(ob => ob.owner !== side);
          const targetObs = enemyObs.length
            ? enemyObs.slice().sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))
            : obs;
          const target = targetObs.length ? targetObs[idx % targetObs.length] : null;
          if (target) {
            const dx = target.x - spawnPt[0];
            const dy = target.y - spawnPt[1];
            const length = Math.max(1, Math.hypot(dx, dy));
            const sign = idx === 0 ? -1 : 1;
            const offset = (isCity ? 9 : 13) * FP * sign;
            const stageX = clamp(Math.round(spawnPt[0] + dx * 0.62 - (dy / length) * offset), FP * 5, (W - 5) * FP);
            const stageY = clamp(Math.round(spawnPt[1] + dy * 0.62 + (dx / length) * offset), FP * 5, (H - 5) * FP);
            const atStage = dist(u.x, u.y, stageX, stageY) < FP * 5;
            goal = atStage ? [target.x, target.y] : [stageX, stageY];
            moveField = bestFieldToward(obs, goal[0], goal[1]);
          } else {
            const rearAng = angleTo(enemySpawnPt[0], enemySpawnPt[1], umbrellaX, umbrellaY);
            const rearRad = (rearAng / FULL) * TWO_PI;
            goal = [
              clamp(Math.round(umbrellaX + Math.cos(rearRad) * FP * 14), FP * 5, (W - 5) * FP),
              clamp(Math.round(umbrellaY + Math.sin(rearRad) * FP * 14), FP * 5, (H - 5) * FP)
            ];
          }
          slowFrac = 0.82;
        } else if (nearLive) {
          const hasAA = !!(rules.units[nearLive.kind]?.gun?.antiAir || nearLive.kind === "missile");
          const phalanxHoldDrone = ENABLE_T3_PHALANX && !isCity && o.tick < PHALANX_TICKS && !hasAA;
          const standoff = (blindMissileOnly && nearLive.kind === "missile")
            ? (isCity ? 13.5 : 14.5)
            : (phalanxHoldDrone ? (PHALANX_LEAD + 3) : ((hasAA ? (nearLive.kind === "apc" ? 15.8 : 21) : (isCity ? 10 : 9.5)) + dynamicLeash));
          if (phalanxHoldDrone && carriers.length > 0) {
            // Keep drone screen anchored ahead of our missile umbrella during early phalanx instead of diving 9.5t into enemy AA
            const fwdAng = angleTo(umbrellaX, umbrellaY, enemySpawnPt[0], enemySpawnPt[1]) + flankSign * PHALANX_SPREAD;
            const radP = (fwdAng / FULL) * TWO_PI;
            goal = [
              clamp(Math.round(umbrellaX + Math.cos(radP) * FP * PHALANX_LEAD), FP * 5, (W - 5) * FP),
              clamp(Math.round(umbrellaY + Math.sin(radP) * FP * PHALANX_LEAD), FP * 5, (H - 5) * FP)
            ];
          } else {
            if (nearLiveDist <= FP * (standoff + 1.5)) {
              slowFrac = 0.25;
            }
            const orbitAng = (angleTo(nearLive.x, nearLive.y, u.x, u.y) + flankSign * 240) & (FULL - 1);
            const rad = (orbitAng / FULL) * TWO_PI;
            goal = [
              clamp(Math.round(nearLive.x + Math.cos(rad) * FP * standoff), FP * 4, (W - 4) * FP),
              clamp(Math.round(nearLive.y + Math.sin(rad) * FP * standoff), FP * 4, (H - 4) * FP)
            ];
          }
        } else {
          const obs = o.objectives || [];
          const priorityObs = obs.filter(ob => ob.owner === 1 - side);
          const unheldObs = obs.filter(ob => ob.owner !== side);
          const sweepPool = priorityObs.length ? priorityObs : (unheldObs.length ? unheldObs : obs);
          const enemyObj = sweepPool.length ? sweepPool[idx % sweepPool.length] : null;
          if (freshestTrack && o.tick - freshestTrack.lastSeen < 220) {
            const ang = angleTo(freshestTrack.x, freshestTrack.y, spawnPt[0], spawnPt[1]) + flankSign * 500;
            const rad = (ang / FULL) * TWO_PI;
            const rTiles = isCity ? 10 : 12.5;
            goal = [
              clamp(Math.round(freshestTrack.x + Math.cos(rad) * FP * rTiles), FP * 4, (W - 4) * FP),
              clamp(Math.round(freshestTrack.y + Math.sin(rad) * FP * rTiles), FP * 4, (H - 4) * FP)
            ];
          } else if (o.tick < (isCity ? 340 : 400)) {
            // Fly forward ahead of our advancing missile carriers (short tight phalanx in early nature/bridge)
            const leadBaseX = carriers.length ? umbrellaX : centerPt[0];
            const leadBaseY = carriers.length ? umbrellaY : centerPt[1];
            const inPhalanx = ENABLE_T3_PHALANX && !isCity && o.tick < PHALANX_TICKS;
            const leadDist = isCity ? 22 : (inPhalanx ? PHALANX_LEAD : 24);
            const spreadAng = inPhalanx ? PHALANX_SPREAD : 420;
            const fwdAng = angleTo(leadBaseX, leadBaseY, enemySpawnPt[0], enemySpawnPt[1]) + flankSign * spreadAng;
            const rad = (fwdAng / FULL) * TWO_PI;
            goal = [
              clamp(Math.round(leadBaseX + Math.cos(rad) * FP * leadDist), FP * 5, (W - 5) * FP),
              clamp(Math.round(leadBaseY + Math.sin(rad) * FP * leadDist), FP * 5, (H - 5) * FP)
            ];
          } else if (enemyObj) {
            const ang = angleTo(enemyObj.x, enemyObj.y, enemySpawnPt[0], enemySpawnPt[1]) + flankSign * 550;
            const rad = (ang / FULL) * TWO_PI;
            const rTiles = (isCity ? 8 : 8.5) + (recentlyHit ? 3 : 0);
            goal = [
              clamp(Math.round(enemyObj.x + Math.cos(rad) * FP * rTiles), FP * 4, (W - 4) * FP),
              clamp(Math.round(enemyObj.y + Math.sin(rad) * FP * rTiles), FP * 4, (H - 4) * FP)
            ];
          } else {
            goal = centerPt;
          }
        }
      } else if (u.kind === "missile") {
        const myCi = carrierIndex++;
        const crossSign = myCi % 2 === 0 ? -1 : 1;
        const holdOwnSightLock = zeroDronePair && u._chosenTarget && u.ammo > 0 && dist(u.x, u.y, u._chosenTarget.x, u._chosenTarget.y) >= FP * 7.2 && dist(u.x, u.y, u._chosenTarget.x, u._chosenTarget.y) <= FP * 17.9;
        const lowHpDisengage = u.hpFrac < FP * 0.45 && nearThreat && nearThreat.kind !== "missile" && nearThreatDist < FP * 26 && !holdOwnSightLock;
        const needRearm = u.ammo === 0 && ticksLeft > 650;
        const currentlyRearming = u.ammo < 3 && dist(u.x, u.y, spawnPt[0], spawnPt[1]) <= (rules.resupply?.radius ?? FP * 3) + FP;
        const suppressMissilePanic = blindMissileOnly && nearThreat && nearThreat.kind === "missile";
        const staleBlindNearThreat = zeroDronePair && nearThreat && !nearThreat.live && nearThreatDist >= FP * 16;
        const nearThreatRetreat = nearThreat && nearThreatDist < FP * 24 && !suppressMissilePanic && !holdOwnSightLock && !staleBlindNearThreat;

        if (needRearm || currentlyRearming) {
          if (dist(u.x, u.y, spawnPt[0], spawnPt[1]) <= (rules.resupply?.radius ?? FP * 3) * 0.85) {
            goal = null;
          } else {
            goal = spawnPt;
            moveField = spawnField;
          }
        } else if (lowHpDisengage) {
          // Critical damage still triggers the original V6 withdrawal-to-resupply behavior.
          goal = spawnPt;
          moveField = spawnField;
          allowReverse = true;
        } else if (nearThreatRetreat && u._chosenTarget && u.ammo > 0 && u.hpFrac > FP * 0.45) {
          // V6.9 combined (V6.2): tactical kite instead of abandoning the firing lane.
          // Keep a live target in engagement range; reserve full retreat for critical HP.
          const threat = nearThreat;
          const desired = clamp(
            Math.round(spec.gun.maxRange / FP * 0.78),
            Math.round(spec.gun.minRange / FP + 2),
            Math.round(spec.gun.maxRange / FP - 2)
          );
          const away = angleTo(threat.x, threat.y, u.x, u.y);
          const rad = (away / FULL) * TWO_PI;
          const kx = clamp(Math.round(threat.x + Math.cos(rad) * FP * desired), FP * 3, (W - 3) * FP);
          const ky = clamp(Math.round(threat.y + Math.sin(rad) * FP * desired), FP * 3, (H - 3) * FP);
          goal = [kx, ky];
          moveField = bestFieldToward(o.objectives, kx, ky);
          allowReverse = true;
          slowFrac = 0.65;
        } else if (nearThreatRetreat) {
          // No viable shot or no ammunition: preserve original fallback disengagement.
          goal = spawnPt;
          moveField = spawnField;
          allowReverse = nearThreatDist < FP * 17;
        } else if (zeroDronePair) {
          // Zero-drone paired overwatch: regroup if spread >10t and hold a shared safe hill in crossfire
          const partner = carriers[1 - myCi];
          const partnerRearming = (partner.ammo === 0 && ticksLeft > 650) || (partner.ammo < 3 && dist(partner.x, partner.y, spawnPt[0], spawnPt[1]) <= (rules.resupply?.radius ?? FP * 3) + FP);
          const mySpawnD = dist(u.x, u.y, spawnPt[0], spawnPt[1]);
          const partSpawnD = dist(partner.x, partner.y, spawnPt[0], spawnPt[1]);
          if (u._chosenTarget) {
            const tgt = u._chosenTarget;
            const d = dist(u.x, u.y, tgt.x, tgt.y);
            if (pairDist > FP * 10 && mySpawnD > partSpawnD + FP * 2) {
              goal = null;
            } else if (d > spec.gun.maxRange - FP * 3) {
              goal = [tgt.x, tgt.y];
              moveField = bestFieldToward(o.objectives, tgt.x, tgt.y);
            } else if (d < FP * 16.5 && nearThreatDist < FP * 16.5) {
              // Gentle reverse kite inside 18t sight so both carriers finish 50-tick lock without resetting LoS
              const awayAng = angleTo(tgt.x, tgt.y, u.x, u.y);
              const rad = (awayAng / FULL) * TWO_PI;
              const kx = clamp(Math.round(tgt.x + Math.cos(rad) * FP * 17.0), FP * 3, (W - 3) * FP);
              const ky = clamp(Math.round(tgt.y + Math.sin(rad) * FP * 17.0), FP * 3, (H - 3) * FP);
              goal = [kx, ky];
              allowReverse = true;
              slowFrac = d > FP * 15.2 ? 0.55 : 0.9;
            }
          } else if (partnerRearming || pairDist > FP * 10) {
            if (mySpawnD > partSpawnD + FP * 2) {
              if (pairDist > FP * 11) {
                goal = [partner.x, partner.y];
                moveField = bestFieldToward(o.objectives, partner.x, partner.y);
              } else {
                goal = null;
              }
            } else {
              goal = [partner.x, partner.y];
              moveField = bestFieldToward(o.objectives, partner.x, partner.y);
            }
          } else {
            const allowAggroCap = noKnownCombatants || killAdvantage;
            let sharedOb = pickSafeObjective(o, carriers[0], allowAggroCap, null, killAdvantage, blindMissileOnly);
            if (!sharedOb && (behindOnObj || allowAggroCap) && o.tick > 750) {
              sharedOb = pickSafeObjective(o, carriers[0], true, null, killAdvantage, blindMissileOnly);
            }
            if (sharedOb) {
              const ringAng = angleTo(sharedOb.x, sharedOb.y, enemySpawnPt[0], enemySpawnPt[1]) + crossSign * 1024;
              const rad = (ringAng / FULL) * TWO_PI;
              const ringR = Math.min((sharedOb.radius || FP * 4) * 0.7, FP * 2.8);
              const rx = clamp(Math.round(sharedOb.x + Math.cos(rad) * ringR), FP * 3, (W - 3) * FP);
              const ry = clamp(Math.round(sharedOb.y + Math.sin(rad) * ringR), FP * 3, (H - 3) * FP);
              const targetPt = isTilePassable(Math.floor(rx / FP), Math.floor(ry / FP)) ? [rx, ry] : [sharedOb.x, sharedOb.y];
              if (dist(u.x, u.y, targetPt[0], targetPt[1]) > FP * 1.4) {
                goal = targetPt;
                moveField = getObjectiveField(o.objectives, sharedOb);
              }
            } else if (u._approachTarget && u.ammo > 0) {
              const at = u._approachTarget;
              if (dist(u.x, u.y, at.x, at.y) > spec.gun.maxRange - FP * 2.5) {
                goal = [at.x, at.y];
                moveField = bestFieldToward(o.objectives, at.x, at.y);
              }
            }
          }
        } else if (u._chosenTarget) {
          const tgt = u._chosenTarget;
          const d = dist(u.x, u.y, tgt.x, tgt.y);
          const partner = carriers[1 - myCi];
          const partnerGap = partner ? dist(u.x, u.y, partner.x, partner.y) : FP * 99;
          // V6.6: keep missile carriers separated for independent firing lanes.
          // If they bunch up, move laterally around the target while preserving useful range.
          if (partner && partnerGap < FP * 9 && d > FP * 12 && d < spec.gun.maxRange - FP * 2) {
            const sideAngle = (angleTo(tgt.x, tgt.y, u.x, u.y) + crossSign * 1024) & (FULL - 1);
            const sideRad = (sideAngle / FULL) * TWO_PI;
            const spreadX = clamp(Math.round(u.x + Math.cos(sideRad) * FP * 8), FP * 4, (W - 4) * FP);
            const spreadY = clamp(Math.round(u.y + Math.sin(sideRad) * FP * 8), FP * 4, (H - 4) * FP);
            if (isTilePassable(Math.floor(spreadX / FP), Math.floor(spreadY / FP))) {
              goal = [spreadX, spreadY];
              moveField = bestFieldToward(o.objectives, spreadX, spreadY);
              slowFrac = 0.7;
            }
          }
          const safeOb = pickSafeObjective(o, u, false, myCi === 1 ? claimedObj : null, killAdvantage, blindMissileOnly);
          if (safeOb && myCi === 0) claimedObj = safeOb;
          // V6.9 combined: retain V6.2 tactical kiting and V6.7 objective-control doctrine.
          // Use separated ring positions for both carriers instead of chasing every target off-objective.
          const holdingOwnedHill = safeOb && safeOb.owner === side &&
            dist(u.x, u.y, safeOb.x, safeOb.y) <= safeOb.radius * 0.9 &&
            d <= spec.gun.maxRange - FP * 3 && d >= spec.gun.minRange + FP * 2 &&
            (!nearThreat || nearThreatDist > FP * 7);
          if (holdingOwnedHill) {
            const holdAng = angleTo(safeOb.x, safeOb.y, tgt.x, tgt.y) + crossSign * (myCi === 0 ? 620 : -620);
            const holdRad = (holdAng / FULL) * TWO_PI;
            const holdR = Math.min(safeOb.radius * 0.62, FP * (myCi === 0 ? 3.8 : 4.8));
            const hx = clamp(Math.round(safeOb.x + Math.cos(holdRad) * holdR), FP * 3, (W - 3) * FP);
            const hy = clamp(Math.round(safeOb.y + Math.sin(holdRad) * holdR), FP * 3, (H - 3) * FP);
            if (isTilePassable(Math.floor(hx / FP), Math.floor(hy / FP))) {
              goal = [hx, hy];
              moveField = getObjectiveField(o.objectives, safeOb);
              slowFrac = 0.55;
            }
          }
          const nearFreeOb = safeOb && safeOb.owner !== side && dist(u.x, u.y, safeOb.x, safeOb.y) <= FP * 17;
          const passiveCoverEnemy = o.tick > 700 && (!nearThreat || nearThreatDist > FP * 26) && safeOb && safeOb.owner !== side;
          if (holdingOwnedHill) {
            // Stay on the hill and keep the selected target; firing logic below remains active.
          } else if (nearFreeOb || passiveCoverEnemy) {
            if (dist(u.x, u.y, safeOb.x, safeOb.y) > safeOb.radius * 0.55) {
              goal = [safeOb.x, safeOb.y];
              moveField = getObjectiveField(o.objectives, safeOb);
            }
          } else if (d > spec.gun.maxRange - FP * 3) {
            if (safeOb && dist(safeOb.x, safeOb.y, tgt.x, tgt.y) <= spec.gun.maxRange - FP * 4) {
              goal = [safeOb.x, safeOb.y];
              moveField = getObjectiveField(o.objectives, safeOb);
            } else {
              goal = [tgt.x, tgt.y];
              moveField = bestFieldToward(o.objectives, tgt.x, tgt.y);
            }
          } else {
            if (safeOb && dist(safeOb.x, safeOb.y, tgt.x, tgt.y) >= FP * 22 && dist(safeOb.x, safeOb.y, tgt.x, tgt.y) <= spec.gun.maxRange - FP * 3) {
              if (dist(u.x, u.y, safeOb.x, safeOb.y) > safeOb.radius * 0.55) {
                goal = [safeOb.x, safeOb.y];
                moveField = getObjectiveField(o.objectives, safeOb);
              }
            } else if (carriers.length === 2 && dist(carriers[0].x, carriers[0].y, carriers[1].x, carriers[1].y) < FP * 7 && d > FP * 22) {
              // Crossfire spread: split firing lanes so enemy front armor cannot face both carriers
              const ang = (angleTo(tgt.x, tgt.y, u.x, u.y) + crossSign * 360) & (FULL - 1);
              const rad = (ang / FULL) * TWO_PI;
              const cx = clamp(Math.round(tgt.x + Math.cos(rad) * FP * Math.min(34, d / FP)), FP * 4, (W - 4) * FP);
              const cy = clamp(Math.round(tgt.y + Math.sin(rad) * FP * Math.min(34, d / FP)), FP * 4, (H - 4) * FP);
              if (isTilePassable(Math.floor(cx / FP), Math.floor(cy / FP))) goal = [cx, cy];
            }
          }
        } else if (o.tick < 450 && drones.length > 0 && dist(u.x, u.y, centerPt[0], centerPt[1]) > FP * 26) {
          // Advance aggressively into mid-field support position early so drones stay covered!
          goal = centerPt;
          moveField = centerField;
        } else {
          const allowAggroCap = noKnownCombatants || killAdvantage;
          const safeOb = pickSafeObjective(o, u, noKnownCombatants, myCi === 1 ? claimedObj : null, killAdvantage, blindMissileOnly);
          if (safeOb && myCi === 0) claimedObj = safeOb;
          if (safeOb && safeOb.owner !== side) {
            if (dist(u.x, u.y, safeOb.x, safeOb.y) > safeOb.radius * 0.55) {
              goal = [safeOb.x, safeOb.y];
              moveField = getObjectiveField(o.objectives, safeOb);
            }
          } else if (u._approachTarget && u.ammo > 0) {
            const at = u._approachTarget;
            if (dist(u.x, u.y, at.x, at.y) > spec.gun.maxRange - FP * 2.5) {
              const ang = angleTo(at.x, at.y, u.x, u.y);
              const rad = (ang / FULL) * TWO_PI;
              goal = [clamp(Math.round(at.x + Math.cos(rad) * FP * 36.5), FP * 4, (W - 4) * FP), clamp(Math.round(at.y + Math.sin(rad) * FP * 36.5), FP * 4, (H - 4) * FP)];
              moveField = bestFieldToward(o.objectives, goal[0], goal[1]);
            }
          } else if (safeOb) {
            const sharedWithPartner = myCi === 1 && claimedObj === safeOb;
            if (sharedWithPartner) {
              const ringAng = angleTo(safeOb.x, safeOb.y, centerPt[0], centerPt[1]) + crossSign * 640;
              const rad = (ringAng / FULL) * TWO_PI;
              const ringR = Math.min(safeOb.radius * 0.65, FP * 4.2);
              const rx = clamp(Math.round(safeOb.x + Math.cos(rad) * ringR), FP * 3, (W - 3) * FP);
              const ry = clamp(Math.round(safeOb.y + Math.sin(rad) * ringR), FP * 3, (H - 3) * FP);
              if (dist(u.x, u.y, rx, ry) > FP * 1.2 && isTilePassable(Math.floor(rx / FP), Math.floor(ry / FP))) goal = [rx, ry];
            } else if (dist(u.x, u.y, safeOb.x, safeOb.y) > safeOb.radius * 0.55) {
              goal = [safeOb.x, safeOb.y];
              moveField = getObjectiveField(o.objectives, safeOb);
            }
          } else if ((behindOnObj || allowAggroCap) && o.tick > 750) {
            const anyOb = pickSafeObjective(o, u, true, myCi === 1 ? claimedObj : null, killAdvantage, blindMissileOnly);
            if (anyOb && myCi === 0) claimedObj = anyOb;
            if (anyOb) {
              goal = [anyOb.x, anyOb.y];
              moveField = getObjectiveField(o.objectives, anyOb);
            }
          }
        }
      }

      if (o.canMove && goal) {
        let wp = goal;
        if (!isAir && moveField) {
          wp = nextWaypointFromField(u, moveField, goal[0], goal[1]);
        }
        if (bTicks >= 3 && !isAir) {
          order.throttle = -Math.round(FP * 0.8);
          order.steer = (u.id + (o.tick >> 4)) & 1 ? FP : -FP;
        } else {
          const mv = steerToPoint(u, spec, wp[0], wp[1], allowReverse, aliveUnits, isAir, slowFrac);
          order.throttle = mv.throttle;
          order.steer = mv.steer;
        }
      }

      if (u.kind === "missile") {
        const tgt = u._chosenTarget;
        if (tgt) {
          const fd = dist(u.x, u.y, tgt.x, tgt.y);
          order.target = tgt.id;
          order.aimAt = [tgt.x, tgt.y];
          const tr = tracks.get(tgt.id);
          const realHp = tr ? tr.realHp : 80;
          const dmg = expectedMissileDmg(u, tgt);
          const alreadyCommitted = (inflightReservedDmg.get(tgt.id) || 0) + (firedThisTickDmg.get(tgt.id) || 0);
          if (ENABLE_T1_SINGLE_FIRE && alreadyCommitted >= realHp) {
            if (u._altTarget) {
              order.target = u._altTarget.id;
              order.aimAt = [u._altTarget.x, u._altTarget.y];
            }
          } else if (u.lockTarget === tgt.id && u.lockTicks >= spec.gun.lockTicks && u.reload === 0 && u.ammo > 0 && fd >= spec.gun.minRange + 22000 && fd <= spec.gun.maxRange - 22000) {
            let holdForSync = false;
            if (ENABLE_T2_SYNC_VOLLEY && tgt.kind === "missile" && realHp > dmg && u.hpFrac >= FP * 0.45 && alreadyCommitted === 0 && fd <= spec.gun.maxRange - FP * 2.5 && fd >= spec.gun.minRange + FP * 1.2 && !isInActiveSmoke(tgt.x, tgt.y, o.smokes)) {
              const partner = carriers.find(p => p.id !== u.id && p.alive && p._chosenTarget?.id === tgt.id && p.ammo > 0 && p.reload <= 8 && dist(p.x, p.y, tgt.x, tgt.y) <= spec.gun.maxRange - FP * 1.5);
              if (partner && partner.lockTarget === tgt.id && partner.lockTicks >= SYNC_MIN_PARTNER_LOCK && partner.lockTicks < spec.gun.lockTicks && (u.lockTicks - spec.gun.lockTicks) < SYNC_MAX_HOLD_TICKS) {
                holdForSync = true;
              }
            }
            if (!holdForSync) {
              order.fire = true;
              firedThisTickDmg.set(tgt.id, (firedThisTickDmg.get(tgt.id) || 0) + dmg);
              const prevF = missileFlight.get(tgt.id);
              missileFlight.set(tgt.id, {
                untilTick: o.tick + Math.max(12, Math.round(fd / spec.gun.shellSpeed)),
                predictedDmg: (prevF && prevF.untilTick > o.tick ? prevF.predictedDmg : 0) + dmg
              });
            }
          }
        } else if (freshestTrack) {
          order.aimAt = [freshestTrack.x, freshestTrack.y];
        }
      }

      orders.push(order);
    }

    return { units: orders };
  }
};
// V6.1 simulation trigger: candidate unchanged; validation only.

// V6.2 Hunter-focused validation trigger; no behavior change.

// Trigger V6.3 Hunter validation.

// Trigger isolated rear-flank Hunter evaluation.

// Trigger isolated V6.5 Hunter evaluation.

// Trigger isolated V6.6 Hunter evaluation.

// Trigger isolated V6.7 Hunter evaluation.

// V6.10 adds adaptive anti-air pressure memory and no-drone paired-carrier recovery.
// V6.9 combines V6.2 tactical kiting with V6.7 hill-control and missile-spacing doctrines.

// Trigger isolated combined V6.2 + V6.7 Hunter evaluation.
// V6.10: repeated-hit adaptive Drone leash; Hunter-independent paired Missile endgame.

// Trigger V6.11 paired validation against immutable V6.10 baseline.
