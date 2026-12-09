#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { generateFlag } from "../src/flags/generate.ts";
import {
  PREFERENCE_FEATURE_KEYS,
  fitPreferences,
  extractPreferenceFeatures,
} from "../src/flags/preferences/ranking.ts";
import { hashSvg } from "../src/flags/preferences/review.ts";
import { renderFlagSvg } from "../src/flags/render.ts";
import { parseSeed } from "../src/flags/seed.ts";
import { flagSymbols } from "../src/flags/symbols.ts";

const CANONICAL_SIZE = { width: 768, height: 512 };
const FEATURE_LIMIT = 8;
const SEED_LIST_LIMIT = 10;

async function analyzeCompareTelemetry(inputPath) {
  const resolvedPath = path.resolve(inputPath);
  const rawText = await readFile(resolvedPath, "utf8");

  const recordsByStudySeed = new Map();
  let corruptLines = 0;

  for (const line of rawText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed &&
        typeof parsed.studySeed === "string" &&
        Array.isArray(parsed.pairs) &&
        !recordsByStudySeed.has(parsed.studySeed)
      ) {
        recordsByStudySeed.set(parsed.studySeed, parsed);
      }
    } catch {
      corruptLines++;
    }
  }

  const cardCache = new Map();
  const winCounts = new Map();
  const lossCounts = new Map();
  const skipCounts = new Map();

  let totalPairs = 0;
  let decidedPairs = 0;
  let neitherPairs = 0;
  const rounds = [];

  async function resolveCard(seedStr) {
    const cached = cardCache.get(seedStr);
    if (cached) return cached;

    const parsed = parseSeed(seedStr);
    if (!parsed.ok || parsed.seed.version !== "v1") {
      throw new Error(`Invalid v1 seed in telemetry: ${seedStr}`);
    }
    const design = await generateFlag(parsed.seed, CANONICAL_SIZE);
    const svg = renderFlagSvg(design.flag, flagSymbols);
    const svgHash = await hashSvg(svg);
    const card = {
      seed: parsed.seed,
      features: extractPreferenceFeatures(design),
      svgHash,
    };
    cardCache.set(seedStr, card);
    return card;
  }

  let roundSeq = 1;
  for (const record of recordsByStudySeed.values()) {
    for (const pair of record.pairs) {
      totalPairs++;
      if (pair.vote === "neither" || !pair.winnerSeed || !pair.loserSeed) {
        neitherPairs++;
        skipCounts.set(pair.leftSeed, (skipCounts.get(pair.leftSeed) ?? 0) + 1);
        skipCounts.set(pair.rightSeed, (skipCounts.get(pair.rightSeed) ?? 0) + 1);
        continue;
      }

      decidedPairs++;
      winCounts.set(pair.winnerSeed, (winCounts.get(pair.winnerSeed) ?? 0) + 1);
      lossCounts.set(pair.loserSeed, (lossCounts.get(pair.loserSeed) ?? 0) + 1);

      const [winnerCard, loserCard] = await Promise.all([
        resolveCard(pair.winnerSeed),
        resolveCard(pair.loserSeed),
      ]);

      rounds.push({
        id: `duel-pair-${roundSeq++}`,
        generatorRevision: record.generatorRevision ?? "v1-1",
        createdAt: record.completedAt ?? new Date().toISOString(),
        cards: [winnerCard, loserCard],
        selected: [winnerCard.seed.value],
        status: "confirmed",
      });
    }
  }

  const session = {
    schema: 1,
    featureVersion: 1,
    target: 100,
    rounds,
  };
  const prefResult = fitPreferences(session);

  const positiveTraits = [];
  const negativeTraits = [];
  if (prefResult.profile) {
    const entries = PREFERENCE_FEATURE_KEYS.map((key) => ({
      key,
      weight: prefResult.profile.weights[key] ?? 0,
    })).filter((entry) => Math.abs(entry.weight) > 1e-6);

    positiveTraits.push(
      ...entries
        .filter((e) => e.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, FEATURE_LIMIT),
    );
    negativeTraits.push(
      ...entries
        .filter((e) => e.weight < 0)
        .sort((a, b) => a.weight - b.weight)
        .slice(0, FEATURE_LIMIT),
    );
  }

  const topWonSeeds = [...winCounts.entries()]
    .map(([seed, wins]) => ({
      seed,
      wins,
      losses: lossCounts.get(seed) ?? 0,
    }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || a.seed.localeCompare(b.seed))
    .slice(0, SEED_LIST_LIMIT);

  const topSkippedSeeds = [...skipCounts.entries()]
    .map(([seed, skips]) => ({
      seed,
      skips,
      wins: winCounts.get(seed) ?? 0,
    }))
    .sort((a, b) => b.skips - a.skips || a.wins - b.wins || a.seed.localeCompare(b.seed))
    .slice(0, SEED_LIST_LIMIT);

  const lines = [
    "# Flag Duel Telemetry Report",
    "",
    `- **Source**: \`${resolvedPath}\``,
    `- **Unique duels**: ${recordsByStudySeed.size}${corruptLines > 0 ? ` (${corruptLines} corrupt lines ignored)` : ""}`,
    `- **Total matchups**: ${totalPairs} (${decidedPairs} decided, ${neitherPairs} Neither = ${totalPairs > 0 ? ((neitherPairs / totalPairs) * 100).toFixed(1) : "0.0"}%)`,
    `- **Held-out pair accuracy**: ${prefResult.heldOutPairAccuracy === null ? "Insufficient data" : `${(prefResult.heldOutPairAccuracy * 100).toFixed(1)}%`}`,
    "",
    "## Strongest Favored Traits",
    ...(positiveTraits.length > 0
      ? positiveTraits.map((t) => `- \`${t.key}\`: +${t.weight.toFixed(4)}`)
      : ["- (No strong positive weights yet)"]),
    "",
    "## Strongest Disfavored Traits",
    ...(negativeTraits.length > 0
      ? negativeTraits.map((t) => `- \`${t.key}\`: ${t.weight.toFixed(4)}`)
      : ["- (No strong negative weights yet)"]),
    "",
    "## Top Won Seeds",
    ...(topWonSeeds.length > 0
      ? topWonSeeds.map((s) => `- \`${s.seed}\` (${s.wins} wins, ${s.losses} losses)`)
      : ["- (None yet)"]),
    "",
    "## Most Skipped (Neither) Seeds",
    ...(topSkippedSeeds.length > 0
      ? topSkippedSeeds.map((s) => `- \`${s.seed}\` (${s.skips} skips, ${s.wins} wins)`)
      : ["- (None yet)"]),
    "",
  ];

  return lines.join("\n");
}

const isEntryPoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntryPoint) {
  const targetPath = process.argv[2] ?? "data/compare-telemetry.jsonl";
  try {
    const report = await analyzeCompareTelemetry(targetPath);
    process.stdout.write(report);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}

export { analyzeCompareTelemetry };
