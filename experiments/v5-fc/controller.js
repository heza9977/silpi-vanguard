// Silpi V5-fc: baseline fire-control untuk battle.training
// Ditulis dari tutorial (draft/hello/tick). Nama field selain yang ada di
// tutorial (id, alive, x, y, contacts, units, throttle, aimAt, fire) DITEBAK
// secara defensif; semua dibungkus try/catch supaya tidak ada tick error.
//
// Yang diubah dibanding kerangka tutorial (fokus: penembakan):
//  1. Fokus tembak: semua unit menembak SATU target sampai hancur.
//  2. Bidikan memimpin target (lead) memakai kecepatan hasil hitungan sendiri.
//  3. Tidak menembak sebelum target terlacak SETTLE_TICKS (menunggu turret mengarah).
//  4. Tidak menembak kalau amunisi 0 (kalau field ammo ada).

const SQUAD = ["mbt", "mbt", "apc"]; // sama dengan V4 supaya yang beda hanya taktik
// Coba juga: ["mbt","mbt","scout","scout"] (12) atau ["mbt","artillery","scout"] (10)

const CFG = {
  DEBUG: true,         // catat bentuk data ke console (kalau console tersedia)
  LEAD_TICKS: 6,       // bidik ke posisi target N tick ke depan; 0 = matikan lead
  SETTLE_TICKS: 8,     // tunggu N tick sejak target dikunci sebelum menembak
  HOLD_WHEN_FIRING: false, // true = unit berhenti saat menembak (uji A/B)
  FULL: 65536,         // throttle penuh (sesuai contoh tutorial)
};

let tickNo = 0;
let tracks = new Map();   // id kontak -> {x, y, vx, vy, seen}
let lockId = null;        // target yang sedang difokuskan
let lockSince = 0;        // tick saat target dikunci
let logged = { hello: false, tick: false };

function log(...a) {
  if (CFG.DEBUG && typeof console !== "undefined" && console.log) {
    try { console.log(...a); } catch (e) {}
  }
}
function keysOf(v) {
  return v && typeof v === "object" ? Object.keys(v).join(",") : String(v);
}
function cid(c, i) {
  return c.id !== undefined ? c.id : c.uid !== undefined ? c.uid : "i" + i;
}
function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function updateTracks(contacts) {
  const next = new Map();
  contacts.forEach((c, i) => {
    const id = cid(c, i);
    const p = tracks.get(id);
    let vx = 0, vy = 0;
    if (p) {
      vx = 0.5 * p.vx + 0.5 * (c.x - p.x);
      vy = 0.5 * p.vy + 0.5 * (c.y - p.y);
    }
    next.set(id, { x: c.x, y: c.y, vx, vy });
  });
  tracks = next;
}

function pickTarget(contacts, units) {
  if (!contacts.length) { lockId = null; return null; }
  // Pertahankan target lama kalau masih terlihat
  if (lockId !== null) {
    for (let i = 0; i < contacts.length; i++) {
      if (cid(contacts[i], i) === lockId) return { c: contacts[i], id: lockId };
    }
  }
  const alive = units.filter(u => u.alive);
  const cx = alive.length ? alive.reduce((s, u) => s + (u.x || 0), 0) / alive.length : 0;
  const cy = alive.length ? alive.reduce((s, u) => s + (u.y || 0), 0) / alive.length : 0;
  const hasHp = contacts.every(c => typeof c.hp === "number");
  let best = null, bestScore = Infinity;
  contacts.forEach((c, i) => {
    const d = dist(c.x, c.y, cx, cy);
    const score = hasHp ? c.hp * 1000 + d : d; // HP terendah dulu, lalu terdekat
    if (score < bestScore) { bestScore = score; best = { c, id: cid(c, i) }; }
  });
  if (best && best.id !== lockId) { lockId = best.id; lockSince = tickNo; }
  return best;
}

function step(o) {
  tickNo++;
  const units = o.units || [];
  const contacts = o.contacts || [];
  if (!logged.tick) {
    logged.tick = true;
    log("tick keys:", keysOf(o));
    log("unit keys:", keysOf(units[0]));
    log("contact keys:", keysOf(contacts[0]));
    log("objectives:", JSON.stringify(o.objectives || o.points || null).slice(0, 600));
  }

  updateTracks(contacts);
  const t = pickTarget(contacts, units);
  const orders = [];

  let aim = null, ready = false;
  if (t) {
    const tr = tracks.get(t.id) || { vx: 0, vy: 0 };
    aim = [
      Math.round(t.c.x + tr.vx * CFG.LEAD_TICKS),
      Math.round(t.c.y + tr.vy * CFG.LEAD_TICKS),
    ];
    ready = tickNo - lockSince >= CFG.SETTLE_TICKS;
  }

  for (const u of units) {
    if (!u.alive) continue;
    const hasAmmo = u.ammo === undefined || u.ammo > 0;
    if (t) {
      const ord = { id: u.id, aimAt: aim, fire: ready && hasAmmo };
      ord.throttle = CFG.HOLD_WHEN_FIRING ? 0 : CFG.FULL;
      orders.push(ord);
    } else {
      orders.push({ id: u.id, throttle: CFG.FULL });
    }
  }
  return { units: orders };
}

function fallback(o) {
  // Perilaku kerangka tutorial kalau step() gagal
  const orders = [];
  for (const u of (o && o.units) || []) {
    if (!u.alive) continue;
    const c = o.contacts && o.contacts[0];
    if (c) orders.push({ id: u.id, aimAt: [Math.round(c.x), Math.round(c.y)], fire: true });
    else orders.push({ id: u.id, throttle: CFG.FULL });
  }
  return { units: orders };
}

globalThis.controller = {
  draft(h) {
    return SQUAD;
  },
  hello(h) {
    tickNo = 0; tracks = new Map(); lockId = null; lockSince = 0;
    if (!logged.hello) {
      logged.hello = true;
      log("hello keys:", keysOf(h));
      log("rules keys:", keysOf(h && h.rules));
      log("rules:", JSON.stringify(h && h.rules).slice(0, 3000));
    }
  },
  tick(o) {
    try {
      return step(o);
    } catch (e) {
      log("tick error:", String(e));
      return fallback(o);
    }
  },
};
