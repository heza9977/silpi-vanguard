import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runMatch, encodeReplay, decodeReplay, verifyReplay, rulesFor, urbanFamilyFor, RULES_S3 } from "./arena-sim.mjs";

const perFamily = Number(process.argv[2] || 20);
const outDir = "artifacts";
const replayDir = join(outDir, "loss-replays");
mkdirSync(replayDir, { recursive: true });
const sources = {
  apex: readFileSync("controller-v1.js", "utf8"),
  v5: readFileSync("v5-fc2-reference.js", "utf8")
};

function makeSeeds(n) {
  const buckets = { nature: [], city: [], bridge: [] };
  for (let i = 1; i < 1000000 && Object.values(buckets).some(x => x.length < n); i++) {
    const seed = Math.imul(i, 2654435761) >>> 0;
    const family = urbanFamilyFor(seed, RULES_S3.urban.families);
    if (buckets[family] && buckets[family].length < n) buckets[family].push(seed);
  }
  for (const family of Object.keys(buckets)) {
    if (buckets[family].length !== n) throw new Error("Could not collect enough seeds for " + family);
  }
  return Object.entries(buckets).flatMap(([family, seeds]) => seeds.map(seed => ({ family, seed })));
}

function freshController(source, stats) {
  delete globalThis.controller;
  new Function(source)();
  const c = globalThis.controller;
  if (!c || typeof c.tick !== "function") throw new Error("Invalid controller source");
  const wrapped = {
    hello(h) { if (typeof c.hello === "function") c.hello(h); },
    tick(o) {
      try { return c.tick(o); }
      catch (e) {
        stats.tickErrors++;
        if (!stats.firstTickError) stats.firstTickError = String(e?.stack || e);
        return { tick: o.tick, units: [] };
      }
    }
  };
  if (typeof c.draft === "function") {
    wrapped.draft = h => {
      try { return c.draft(h); }
      catch (e) { stats.draftErrors++; if (!stats.firstDraftError) stats.firstDraftError = String(e?.stack || e); return undefined; }
    };
  }
  return wrapped;
}

function emptySide() {
  return { dealt: 0, taken: 0, fired: 0, hits: 0, destroyed: 0, blocked: 0, refused: 0, hillEvents: 0, tickErrors: 0, draftErrors: 0, firstTickError: null, firstDraftError: null };
}

const totals = {
  games: 0, wins: 0, losses: 0, draws: 0, aborted: 0,
  verified: 0, verifyFailed: 0,
  byFamily: Object.fromEntries(["nature", "city", "bridge"].map(f => [f, { wins: 0, losses: 0, draws: 0, games: 0 }])),
  bySide: { side0: { wins: 0, losses: 0, draws: 0, games: 0 }, side1: { wins: 0, losses: 0, draws: 0, games: 0 } },
  apex: { dealt: 0, taken: 0, fired: 0, hits: 0, destroyed: 0, blocked: 0, refused: 0, hillEvents: 0, tickErrors: 0, draftErrors: 0 },
  v5: { dealt: 0, taken: 0, fired: 0, hits: 0, destroyed: 0, blocked: 0, refused: 0, hillEvents: 0, tickErrors: 0, draftErrors: 0 }
};
const rows = [];
const seeds = makeSeeds(perFamily);
console.log("DIRECT DUEL: Apex Phalanx V1 vs V5-fc.2");
console.log("Rules: " + RULES_S3.version + "; seeds per family: " + perFamily + "; total seeds: " + seeds.length + "; both sides per seed.");
for (const item of seeds) {
  for (const apexSide of [0, 1]) {
    const sideStats = [emptySide(), emptySide()];
    let result;
    try {
      const apex = freshController(sources.apex, sideStats[apexSide]);
      const v5 = freshController(sources.v5, sideStats[1 - apexSide]);
      const a = apexSide === 0 ? apex : v5;
      const b = apexSide === 0 ? v5 : apex;
      result = runMatch(item.seed, a, b, {
        rules: RULES_S3,
        names: apexSide === 0 ? ["Apex Phalanx V1", "V5-fc.2"] : ["V5-fc.2", "Apex Phalanx V1"],
        versions: apexSide === 0 ? ["apex-v1", "v5-fc.2"] : ["v5-fc.2", "apex-v1"],
        onTick(state, events) {
          const sideOf = id => state.units.find(u => u.id === id)?.side;
          for (const e of events) {
            if (e.kind === "hit") {
              const victimSide = sideOf(e.unit);
              if (victimSide === apexSide) { sideStats[apexSide].taken += e.damage; sideStats[apexSide].hits++; }
              else if (victimSide === 1 - apexSide) { sideStats[apexSide].dealt += e.damage; sideStats[apexSide].hits++; }
            } else if (e.kind === "splash") {
              for (const v of e.victims || []) {
                const victimSide = sideOf(v.unit);
                if (victimSide === apexSide) sideStats[apexSide].taken += v.damage;
                else if (victimSide === 1 - apexSide) sideStats[apexSide].dealt += v.damage;
              }
            } else if (e.kind === "fire") {
              const firingSide = sideOf(e.unit);
              if (firingSide !== undefined) sideStats[firingSide].fired++;
            } else if (e.kind === "destroyed") {
              const victimSide = sideOf(e.unit);
              if (victimSide !== undefined) sideStats[victimSide].destroyed++;
            } else if (e.kind === "blocked") {
              const movingSide = sideOf(e.unit);
              if (movingSide !== undefined) sideStats[movingSide].blocked++;
            } else if (e.kind === "refused") {
              if (e.side === 0 || e.side === 1) sideStats[e.side].refused++;
            } else if (e.kind === "hill") {
              if (e.side === 0 || e.side === 1) sideStats[e.side].hillEvents++;
            }
          }
        }
      });
    } catch (e) {
      totals.aborted++;
      console.error("ABORT seed " + item.seed + " family " + item.family + " apexSide " + apexSide + ": " + String(e?.stack || e));
      continue;
    }
    totals.games++;
    const won = result.final.winner === apexSide;
    const lost = result.final.winner === 1 - apexSide;
    const outcome = won ? "win" : lost ? "loss" : "draw";
    totals[outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
    totals.byFamily[item.family][outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
    totals.byFamily[item.family].games++;
    const sideKey = apexSide === 0 ? "side0" : "side1";
    totals.bySide[sideKey][outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
    totals.bySide[sideKey].games++;
    const apexStats = sideStats[apexSide];
    const v5Stats = sideStats[1 - apexSide];
    for (const key of ["dealt", "taken", "fired", "hits", "destroyed", "blocked", "refused", "hillEvents", "tickErrors", "draftErrors"]) {
      totals.apex[key] += apexStats[key];
      totals.v5[key] += v5Stats[key];
    }
    const replayText = encodeReplay(result.replay);
    const decoded = decodeReplay(replayText);
    const checked = verifyReplay(decoded, { rules: rulesFor(decoded.header.rulesVersion) });
    if (checked.ok) totals.verified++; else totals.verifyFailed++;
    const apexObjectives = (result.final.objectives || []).filter(o => o.owner === apexSide).length;
    const v5Objectives = (result.final.objectives || []).filter(o => o.owner === 1 - apexSide).length;
    const row = {
      seed: item.seed, family: item.family, apexSide, outcome,
      winner: result.final.winner, reason: result.final.reason, tick: result.final.tick,
      score: result.final.score, apexObjectives, v5Objectives, hillOwner: result.final.hillOwner,
      apex: apexStats, v5: v5Stats, replayVerified: checked.ok
    };
    rows.push(row);
    if (lost) writeFileSync(join(replayDir, item.family + "-" + item.seed + "-apex-side" + apexSide + ".jsonl"), replayText);
    console.log(outcome.toUpperCase() + " seed " + item.seed + " " + item.family + " Apex-side " + apexSide + " " + result.final.reason + " t=" + result.final.tick + " score=" + result.final.score.join("-") + " obj=" + apexObjectives + ":" + v5Objectives + " dmg=" + apexStats.dealt + "/" + apexStats.taken + " refused=" + (apexStats.refused + v5Stats.refused) + " replay=" + (checked.ok ? "ok" : "FAIL"));
  }
}
const rate = (n, d) => (100 * n / Math.max(1, d)).toFixed(1);
const summary = {
  matchup: "Apex Phalanx V1 vs V5-fc.2",
  rules: RULES_S3.version,
  seedsPerFamily: perFamily,
  seeds: seeds.length,
  games: totals.games,
  WLD: [totals.wins, totals.losses, totals.draws],
  winRate: rate(totals.wins, totals.games),
  byFamily: Object.fromEntries(Object.entries(totals.byFamily).map(([k, v]) => [k, { ...v, winRate: rate(v.wins, v.games) }])),
  bySide: Object.fromEntries(Object.entries(totals.bySide).map(([k, v]) => [k, { ...v, winRate: rate(v.wins, v.games) }])),
  damagePerGame: { apexDealt: (totals.apex.dealt / Math.max(1, totals.games)).toFixed(1), apexTaken: (totals.apex.taken / Math.max(1, totals.games)).toFixed(1), v5Dealt: (totals.v5.dealt / Math.max(1, totals.games)).toFixed(1), v5Taken: (totals.v5.taken / Math.max(1, totals.games)).toFixed(1) },
  totals: { apex: totals.apex, v5: totals.v5 },
  aborted: totals.aborted, replayVerified: totals.verified, replayVerifyFailed: totals.verifyFailed,
  losses: rows.filter(r => r.outcome === "loss").map(r => ({ seed: r.seed, family: r.family, apexSide: r.apexSide, reason: r.reason, tick: r.tick, score: r.score, apexObjectives: r.apexObjectives, v5Objectives: r.v5Objectives })),
  rows
};
writeFileSync(join(outDir, "v1-v5-duel-summary.json"), JSON.stringify(summary, null, 2));
console.log("\n=== DIRECT DUEL SUMMARY ===");
console.log(JSON.stringify({ games: summary.games, WLD: summary.WLD, winRate: summary.winRate, byFamily: summary.byFamily, bySide: summary.bySide, damagePerGame: summary.damagePerGame, aborted: summary.aborted, replayVerified: summary.replayVerified, replayVerifyFailed: summary.replayVerifyFailed, losses: summary.losses }, null, 2));
