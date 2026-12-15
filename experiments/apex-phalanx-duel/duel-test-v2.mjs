import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runMatch, encodeReplay, decodeReplay, verifyReplay, rulesFor, urbanFamilyFor, RULES_S3 } from "./arena-sim.mjs";

const perFamily = Number(process.argv[2] || 20);
const outDir = "artifacts";
const replayDir = join(outDir, "loss-replays");
mkdirSync(replayDir, { recursive: true });
const sources = {
  v1: readFileSync("controller-v1.js", "utf8"),
  v2: readFileSync("controller-v2.js", "utf8"),
  v5: readFileSync("v5-fc2-reference.js", "utf8")
};

function makeSeeds(n) {
  const buckets = { nature: [], city: [], bridge: [] };
  for (let i = 1; i < 1000000 && Object.values(buckets).some(x => x.length < n); i++) {
    const seed = Math.imul(i, 2654435761) >>> 0;
    const family = urbanFamilyFor(seed, RULES_S3.urban.families);
    if (buckets[family] && buckets[family].length < n) buckets[family].push(seed);
  }
  for (const family of Object.keys(buckets)) if (buckets[family].length !== n) throw new Error("Not enough " + family + " seeds");
  return Object.entries(buckets).flatMap(([family, seeds]) => seeds.map(seed => ({ family, seed })));
}

function emptySide() {
  return { damageDealt: 0, damageTaken: 0, fires: 0, hits: 0, unitsDestroyed: 0, unitsLost: 0, blocked: 0, refused: 0, hillEvents: 0, tickErrors: 0, draftErrors: 0, helloErrors: 0, firstError: null };
}

function freshController(source, stats) {
  delete globalThis.controller;
  new Function(source)();
  const c = globalThis.controller;
  if (!c || typeof c.tick !== "function") throw new Error("Controller did not define globalThis.controller.tick");
  const wrapped = {
    hello(h) {
      try { if (typeof c.hello === "function") c.hello(h); }
      catch (e) { stats.helloErrors++; stats.firstError ||= String(e?.stack || e); throw e; }
    },
    tick(o) {
      try { return c.tick(o); }
      catch (e) {
        stats.tickErrors++;
        stats.firstError ||= String(e?.stack || e);
        return { tick: o.tick, units: [] };
      }
    }
  };
  if (typeof c.draft === "function") wrapped.draft = h => {
    try { return c.draft(h); }
    catch (e) { stats.draftErrors++; stats.firstError ||= String(e?.stack || e); return undefined; }
  };
  return wrapped;
}

const pairings = [
  { key: "v1-v5", candidate: "v1", opponent: "v5", label: "Apex V1 vs V5-fc.2" },
  { key: "v2-v5", candidate: "v2", opponent: "v5", label: "Apex V2 vs V5-fc.2" },
  { key: "v2-v1", candidate: "v2", opponent: "v1", label: "Apex V2 vs Apex V1" }
];
const allSeeds = makeSeeds(perFamily);
const allSummaries = {};

for (const pairing of pairings) {
  const total = {
    games: 0, wins: 0, losses: 0, draws: 0, aborted: 0, verified: 0, verifyFailed: 0,
    byFamily: Object.fromEntries(["nature", "city", "bridge"].map(f => [f, { wins: 0, losses: 0, draws: 0, games: 0 }])),
    bySide: { side0: { wins: 0, losses: 0, draws: 0, games: 0 }, side1: { wins: 0, losses: 0, draws: 0, games: 0 } },
    candidate: emptySide(), opponent: emptySide(), rows: []
  };
  console.log("\nDIRECT DUEL: " + pairing.label);
  for (const item of allSeeds) {
    for (const candidateSide of [0, 1]) {
      const sideStats = [emptySide(), emptySide()];
      let result;
      try {
        const candidate = freshController(sources[pairing.candidate], sideStats[candidateSide]);
        const opponent = freshController(sources[pairing.opponent], sideStats[1 - candidateSide]);
        const a = candidateSide === 0 ? candidate : opponent;
        const b = candidateSide === 0 ? opponent : candidate;
        result = runMatch(item.seed, a, b, {
          rules: RULES_S3,
          names: candidateSide === 0 ? [pairing.candidate, pairing.opponent] : [pairing.opponent, pairing.candidate],
          versions: candidateSide === 0 ? [pairing.candidate, pairing.opponent] : [pairing.opponent, pairing.candidate],
          onTick(state, events) {
            const sideOf = id => state.units.find(u => u.id === id)?.side;
            for (const e of events) {
              if (e.kind === "hit") {
                const victimSide = sideOf(e.unit);
                if (victimSide === 0 || victimSide === 1) {
                  sideStats[victimSide].damageTaken += e.damage;
                  sideStats[1 - victimSide].damageDealt += e.damage;
                  sideStats[1 - victimSide].hits++;
                }
              } else if (e.kind === "splash") {
                for (const v of e.victims || []) {
                  const victimSide = sideOf(v.unit);
                  if (victimSide === 0 || victimSide === 1) {
                    sideStats[victimSide].damageTaken += v.damage;
                    sideStats[1 - victimSide].damageDealt += v.damage;
                    sideStats[1 - victimSide].hits++;
                  }
                }
              } else if (e.kind === "fire") {
                const firingSide = sideOf(e.unit);
                if (firingSide === 0 || firingSide === 1) sideStats[firingSide].fires++;
              } else if (e.kind === "destroyed") {
                const victimSide = sideOf(e.unit);
                if (victimSide === 0 || victimSide === 1) {
                  sideStats[victimSide].unitsLost++;
                  sideStats[1 - victimSide].unitsDestroyed++;
                }
              } else if (e.kind === "blocked") {
                const movingSide = sideOf(e.unit);
                if (movingSide === 0 || movingSide === 1) sideStats[movingSide].blocked++;
              } else if (e.kind === "refused") {
                if (e.side === 0 || e.side === 1) sideStats[e.side].refused++;
              } else if (e.kind === "hill") {
                if (e.side === 0 || e.side === 1) sideStats[e.side].hillEvents++;
              }
            }
          }
        });
      } catch (e) {
        total.aborted++;
        console.error("ABORT " + pairing.key + " seed " + item.seed + " side " + candidateSide + ": " + String(e?.stack || e));
        continue;
      }
      total.games++;
      const won = result.final.winner === candidateSide;
      const lost = result.final.winner === 1 - candidateSide;
      const outcome = won ? "win" : lost ? "loss" : "draw";
      total[outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
      total.byFamily[item.family][outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
      total.byFamily[item.family].games++;
      const sideKey = candidateSide === 0 ? "side0" : "side1";
      total.bySide[sideKey][outcome === "win" ? "wins" : outcome === "loss" ? "losses" : "draws"]++;
      total.bySide[sideKey].games++;
      const candidateStats = sideStats[candidateSide];
      const opponentStats = sideStats[1 - candidateSide];
      for (const key of Object.keys(emptySide())) {
        if (typeof candidateStats[key] === "number") total.candidate[key] += candidateStats[key];
        if (typeof opponentStats[key] === "number") total.opponent[key] += opponentStats[key];
      }
      const replayText = encodeReplay(result.replay);
      const decoded = decodeReplay(replayText);
      const checked = verifyReplay(decoded, { rules: rulesFor(decoded.header.rulesVersion) });
      if (checked.ok) total.verified++; else total.verifyFailed++;
      const candidateScore = result.final.score[candidateSide];
      const opponentScore = result.final.score[1 - candidateSide];
      const candidateObjectives = (result.final.objectives || []).filter(o => o.owner === candidateSide).length;
      const opponentObjectives = (result.final.objectives || []).filter(o => o.owner === 1 - candidateSide).length;
      const candidateAlive = (result.final.units || []).filter(u => u.side === candidateSide && u.alive).length;
      const opponentAlive = (result.final.units || []).filter(u => u.side === 1 - candidateSide && u.alive).length;
      const row = {
        seed: item.seed, family: item.family, candidateSide, outcome,
        reason: result.final.reason, tick: result.final.tick,
        candidateScore, opponentScore, candidateObjectives, opponentObjectives,
        hillOwner: result.final.hillOwner, candidateAlive, opponentAlive,
        candidateStats, opponentStats, drafts: result.replay.header.drafts || null,
        replayVerified: checked.ok
      };
      total.rows.push(row);
      if (lost) writeFileSync(join(replayDir, pairing.key + "-" + item.family + "-" + item.seed + "-candidate-side" + candidateSide + ".jsonl"), replayText);
      console.log(outcome.toUpperCase() + " " + pairing.key + " seed " + item.seed + " " + item.family + " side " + candidateSide + " " + result.final.reason + " t=" + result.final.tick + " score=" + candidateScore + ":" + opponentScore + " obj=" + candidateObjectives + ":" + opponentObjectives + " alive=" + candidateAlive + ":" + opponentAlive + " dmg=" + candidateStats.damageDealt + "/" + candidateStats.damageTaken + " hits/fires=" + candidateStats.hits + "/" + candidateStats.fires + " replay=" + (checked.ok ? "ok" : "FAIL"));
    }
  }
  const rate = (n, d) => (100 * n / Math.max(1, d)).toFixed(1);
  const candidateHitRate = (total.candidate.hits / Math.max(1, total.candidate.fires) * 100).toFixed(1);
  const opponentHitRate = (total.opponent.hits / Math.max(1, total.opponent.fires) * 100).toFixed(1);
  const summary = {
    matchup: pairing.label, rules: RULES_S3.version, seedsPerFamily: perFamily,
    seedCount: allSeeds.length, games: total.games,
    WLD: [total.wins, total.losses, total.draws], winRate: rate(total.wins, total.games),
    byFamily: Object.fromEntries(Object.entries(total.byFamily).map(([k,v]) => [k, { ...v, winRate: rate(v.wins, v.games) }])),
    bySide: Object.fromEntries(Object.entries(total.bySide).map(([k,v]) => [k, { ...v, winRate: rate(v.wins, v.games) }])),
    candidate: total.candidate, opponent: total.opponent,
    damagePerGame: {
      candidateDealt: (total.candidate.damageDealt / Math.max(1,total.games)).toFixed(1),
      candidateTaken: (total.candidate.damageTaken / Math.max(1,total.games)).toFixed(1),
      opponentDealt: (total.opponent.damageDealt / Math.max(1,total.games)).toFixed(1),
      opponentTaken: (total.opponent.damageTaken / Math.max(1,total.games)).toFixed(1)
    },
    hitEventsPerFirePercent: { candidate: candidateHitRate, opponent: opponentHitRate },
    aborted: total.aborted, replayVerified: total.verified, replayVerifyFailed: total.verifyFailed,
    losses: total.rows.filter(r => r.outcome === "loss").map(r => ({
      seed: r.seed, family: r.family, candidateSide: r.candidateSide, reason: r.reason,
      tick: r.tick, candidateScore: r.candidateScore, opponentScore: r.opponentScore,
      candidateObjectives: r.candidateObjectives, opponentObjectives: r.opponentObjectives,
      candidateAlive: r.candidateAlive, opponentAlive: r.opponentAlive
    })),
    rows: total.rows
  };
  allSummaries[pairing.key] = summary;
  writeFileSync(join(outDir, pairing.key + "-summary.json"), JSON.stringify(summary, null, 2));
  console.log("\n=== " + pairing.key.toUpperCase() + " SUMMARY ===");
  console.log(JSON.stringify({
    games: summary.games, WLD: summary.WLD, winRate: summary.winRate,
    byFamily: summary.byFamily, bySide: summary.bySide,
    damagePerGame: summary.damagePerGame, hitEventsPerFirePercent: summary.hitEventsPerFirePercent,
    candidateTotals: summary.candidate, opponentTotals: summary.opponent,
    aborted: summary.aborted, replayVerified: summary.replayVerified,
    replayVerifyFailed: summary.replayVerifyFailed, losses: summary.losses
  }, null, 2));
}

const report = [
  "# Apex Phalanx V2 direct-duel report",
  "",
  "Rules: " + RULES_S3.version + "; seeds per family: " + perFamily + "; families: Nature, City, Bridge.",
  "Each pairing runs the same deterministic seed set from both sides (120 games per pairing at 20 seeds/family).",
  "All replays are re-simulated and verified. Loss replays are retained.",
  "",
  "## One-factor V2 change",
  "",
  "V2 changes ground steering obstacle validation only: V1 sampled one point at 1.15 tiles ahead; V2 requires both 0.8- and 1.6-tile lookahead samples to be passable. Other tactical and draft logic is unchanged.",
  "",
  "## Match results",
  ""
];
for (const [key, s] of Object.entries(allSummaries)) {
  report.push("### " + s.matchup);
  report.push("");
  report.push("| Map family | W-L-D | Win rate |");
  report.push("|---|---:|---:|");
  for (const [family, v] of Object.entries(s.byFamily)) report.push("| " + family + " | " + v.wins + "-" + v.losses + "-" + v.draws + " | " + v.winRate + "% |");
  report.push("| **Total** | **" + s.WLD.join("-") + "** | **" + s.winRate + "%** |");
  report.push("");
  report.push("- Damage dealt/taken per game: " + s.damagePerGame.candidateDealt + "/" + s.damagePerGame.candidateTaken + ".");
  report.push("- Hit events / fire events: " + s.hitEventsPerFirePercent.candidate + "% (diagnostic ratio; splash and delayed hits mean it is not a pure accuracy probability).");
  report.push("- Refused orders: " + s.candidate.refused + "; tick errors: " + s.candidate.tickErrors + "; draft errors: " + s.candidate.draftErrors + "; hello errors: " + s.candidate.helloErrors + ".");
  report.push("- Blocked events: " + s.candidate.blocked + "; replay verification: " + s.replayVerified + "/" + s.games + "; aborted: " + s.aborted + ".");
  report.push("");
}
report.push("## Decision");
report.push("");
report.push("Promotion requires V2 to improve on V1 in the direct V2-vs-V1 pairing and improve or preserve performance against V5-fc.2 across all map families, without tick errors, refused orders, aborted games, or replay mismatches. Do not deploy based on a single aggregate win rate.");
writeFileSync(join(outDir, "RESULTS-v2-duel.md"), report.join("\n"));
writeFileSync(join(outDir, "all-duel-summaries.json"), JSON.stringify(allSummaries, null, 2));
console.log("\nAll direct-duel pairings complete. See artifacts/RESULTS-v2-duel.md");
