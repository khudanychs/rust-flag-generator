#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  PREFERENCE_FEATURE_KEYS,
  fitPreferences,
  isExperimentalPreferenceResult,
  scorePreference,
} from '../src/flags/preferences/ranking.ts';
import {
  countApprovedFlags,
  validateReviewSessionJson,
} from '../src/flags/preferences/review.ts';

const LOW_SAMPLE_THRESHOLD = 5;
const MIN_SUGGESTION_SAMPLE = 5;
const SUGGESTION_RATE_DELTA = 0.15;
const CONTINUOUS_WEIGHT_THRESHOLD = 0.25;
const MIN_RELIABLE_ROUNDS = 5;
const MIN_RELIABLE_ACCURACY = 0.6;
const TOP_PREFERENCES_LIMIT = 8;
const VISUAL_CHECK_LIMIT = 5;
const WEIGHT_EPSILON = 1e-6;

const CONTINUOUS_LABELS = Object.freeze({
  colorCountNorm: 'Color count (normalized)',
  dominantAreaShare: 'Dominant color area share',
  secondaryAreaShare: 'Secondary color area share',
  areaBalance: 'Color area balance',
  motifAreaShare: 'Motif area share',
  meanLightness: 'Mean lightness (OKLab L)',
  dominantLightness: 'Dominant field lightness (OKLab L)',
  meanChroma: 'Mean chroma (OKLCH C)',
  maxChroma: 'Max chroma (OKLCH C)',
  majorFieldContrast: 'Major field contrast (WCAG log-norm)',
  meanFieldContrast: 'Mean field contrast (WCAG log-norm)',
});

function isBinaryFeature(key) {
  return (
    key.startsWith('compFamily:') ||
    key.startsWith('motifCount:') ||
    key.startsWith('motifFamily:')
  );
}

function formatFeatureLabel(key) {
  if (key.startsWith('compFamily:')) {
    return `Composition family: ${key.slice('compFamily:'.length)}`;
  }
  if (key.startsWith('motifCount:')) {
    return `Motif count: ${key.slice('motifCount:'.length)}`;
  }
  if (key.startsWith('motifFamily:')) {
    return `Motif family: ${key.slice('motifFamily:'.length)}`;
  }
  return CONTINUOUS_LABELS[key] ?? key;
}

function formatPercent(ratio) {
  return `${(ratio * 100).toFixed(1)}%`;
}

function formatSigned(value, digits = 4) {
  const fixed = value.toFixed(digits);
  return value >= 0 ? `+${fixed}` : fixed;
}

function formatExactNumber(value) {
  return Object.is(value, -0) ? '0' : String(value);
}

function formatMotifList(motifIds) {
  return motifIds.length > 0 ? motifIds.join(', ') : '(none)';
}

function compareDescByScoreThenSeed(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  return a.seed.localeCompare(b.seed);
}

function compareAscByScoreThenSeed(a, b) {
  if (a.score !== b.score) return a.score - b.score;
  return a.seed.localeCompare(b.seed);
}

function computeFeatureStats(confirmedCards) {
  const stats = new Map();
  const totalConfirmed = confirmedCards.length;
  let totalSelected = 0;
  let totalUnselected = 0;

  for (const entry of confirmedCards) {
    if (entry.selected) totalSelected++;
    else totalUnselected++;
  }

  for (const key of PREFERENCE_FEATURE_KEYS) {
    if (isBinaryFeature(key)) {
      let shown = 0;
      let selected = 0;
      for (const entry of confirmedCards) {
        const val = entry.card.features[key] ?? 0;
        if (val >= 0.5) {
          shown++;
          if (entry.selected) selected++;
        }
      }
      stats.set(key, {
        kind: 'binary',
        key,
        shown,
        selected,
        approvalRate: shown > 0 ? selected / shown : null,
        lowSample: shown < LOW_SAMPLE_THRESHOLD,
      });
    } else {
      let sumAll = 0;
      let sumSelected = 0;
      let sumUnselected = 0;
      for (const entry of confirmedCards) {
        const val = entry.card.features[key] ?? 0;
        sumAll += val;
        if (entry.selected) sumSelected += val;
        else sumUnselected += val;
      }
      stats.set(key, {
        kind: 'continuous',
        key,
        shown: totalConfirmed,
        selected: totalSelected,
        overallMean: totalConfirmed > 0 ? sumAll / totalConfirmed : null,
        selectedMean: totalSelected > 0 ? sumSelected / totalSelected : null,
        unselectedMean: totalUnselected > 0 ? sumUnselected / totalUnselected : null,
        lowSample: totalSelected < LOW_SAMPLE_THRESHOLD || totalUnselected < LOW_SAMPLE_THRESHOLD,
      });
    }
  }

  return stats;
}

function computeTemplateStats(confirmedCards) {
  const map = new Map();
  for (const entry of confirmedCards) {
    const id = entry.card.compositionId;
    const current = map.get(id) ?? { compositionId: id, shown: 0, selected: 0 };
    current.shown++;
    if (entry.selected) current.selected++;
    map.set(id, current);
  }
  return [...map.values()].map((item) => ({
    ...item,
    approvalRate: item.shown > 0 ? item.selected / item.shown : 0,
  }));
}

function renderCardTable(entries) {
  if (entries.length === 0) {
    return '_None._';
  }
  const lines = [
    '| Seed | Composition | Motifs | Round | Score |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const entry of entries) {
    lines.push(
      `| \`${entry.seed}\` | \`${entry.card.compositionId}\` | \`${formatMotifList(entry.card.motifIds)}\` | \`${entry.roundId}\` | \`${formatExactNumber(entry.score)}\` |`,
    );
  }
  return lines.join('\n');
}

function renderPreferenceRow(key, weight, stat) {
  const label = formatFeatureLabel(key);
  if (stat.kind === 'binary') {
    const rateText = stat.approvalRate === null ? 'N/A' : formatPercent(stat.approvalRate);
    const sampleNote = stat.lowSample
      ? `n=${stat.shown} (low sample caution)`
      : `n=${stat.shown}`;
    return `| ${label} (\`${key}\`) | \`${formatExactNumber(weight)}\` | ${stat.selected}/${stat.shown} (${rateText}) | ${sampleNote} |`;
  }
  const selMean = stat.selectedMean === null ? 'N/A' : stat.selectedMean.toFixed(3);
  const unselMean = stat.unselectedMean === null ? 'N/A' : stat.unselectedMean.toFixed(3);
  const sampleNote = stat.lowSample
    ? `n=${stat.shown} (low sample caution)`
    : `n=${stat.shown}`;
  return `| ${label} (\`${key}\`) | \`${formatExactNumber(weight)}\` | sel mean ${selMean} vs unsel mean ${unselMean} | ${sampleNote} |`;
}

function renderFamilyBreakdown(title, prefix, featureStats, weights) {
  const keys = PREFERENCE_FEATURE_KEYS.filter((k) => k.startsWith(prefix));
  const seen = [];
  const unseen = [];

  for (const key of keys) {
    const stat = featureStats.get(key);
    if (!stat || stat.shown === 0) {
      unseen.push(key.slice(prefix.length));
    } else {
      seen.push({
        name: key.slice(prefix.length),
        key,
        stat,
        weight: weights ? (weights[key] ?? 0) : null,
      });
    }
  }

  seen.sort((a, b) => {
    if (b.stat.shown !== a.stat.shown) return b.stat.shown - a.stat.shown;
    return a.name.localeCompare(b.name);
  });

  const lines = [`### ${title}`, ''];
  if (seen.length === 0) {
    lines.push('_No confirmed cards observed in this group._');
  } else {
    lines.push('| Family | Shown (`n`) | Selected | Approval Rate | Weight | Sample Note |');
    lines.push('| --- | ---: | ---: | ---: | --- | --- |');
    for (const row of seen) {
      const rateText = row.stat.approvalRate === null ? 'N/A' : formatPercent(row.stat.approvalRate);
      const weightText = row.weight === null ? 'N/A' : `\`${formatExactNumber(row.weight)}\``;
      const note = row.stat.lowSample
        ? `low sample (n=${row.stat.shown} < ${LOW_SAMPLE_THRESHOLD})`
        : 'ok';
      lines.push(
        `| \`${row.name}\` | ${row.stat.shown} | ${row.stat.selected} | ${rateText} | ${weightText} | ${note} |`,
      );
    }
  }

  if (unseen.length > 0) {
    lines.push('', `Unseen (\`n=0\`): ${unseen.map((name) => `\`${name}\``).join(', ')}.`);
  }

  return lines.join('\n');
}

function buildEvidenceSuggestions({
  result,
  experimental,
  baselineRate,
  totalConfirmedShown,
  totalConfirmedSelected,
  featureStats,
  templateStats,
}) {
  const suggestions = [];

  if (!result.profile || result.comparableRounds === 0) {
    suggestions.push(
      '- **Collect mixed confirmed rounds first**: There are `0` comparable rounds (confirmed rounds with at least 1 selected and 1 unselected flag), so no preference weights or template adjustments can be justified yet.',
    );
    return suggestions;
  }

  if (experimental) {
    const reasons = [];
    if (result.comparableRounds < MIN_RELIABLE_ROUNDS) {
      reasons.push(`only ${result.comparableRounds} comparable rounds (< ${MIN_RELIABLE_ROUNDS})`);
    }
    if (result.heldOutPairAccuracy === null) {
      reasons.push('fewer than 2 independent round groups for cross-validation');
    } else if (result.heldOutPairAccuracy < MIN_RELIABLE_ACCURACY) {
      reasons.push(
        `held-out pair accuracy ${formatPercent(result.heldOutPairAccuracy)} (< ${formatPercent(MIN_RELIABLE_ACCURACY)})`,
      );
    }
    suggestions.push(
      `- **Experimental caution**: Current profile is marked experimental (${reasons.join('; ')}). Treat any generator weight or template adjustments below as tentative and gather more confirmed rounds before making permanent changes.`,
    );
  }

  const weights = result.profile.weights;
  const positiveTraits = [];
  const negativeTraits = [];

  for (const key of PREFERENCE_FEATURE_KEYS) {
    const stat = featureStats.get(key);
    const weight = weights[key] ?? 0;
    if (!stat || stat.kind !== 'binary') continue;
    if (stat.shown < MIN_SUGGESTION_SAMPLE || stat.approvalRate === null) continue;

    const delta = stat.approvalRate - baselineRate;
    if (delta >= SUGGESTION_RATE_DELTA && weight > 0.05) {
      positiveTraits.push({ key, stat, weight, delta });
    } else if (delta <= -SUGGESTION_RATE_DELTA && weight < -0.05) {
      negativeTraits.push({ key, stat, weight, delta });
    }
  }

  positiveTraits.sort((a, b) => b.weight - a.weight);
  negativeTraits.sort((a, b) => a.weight - b.weight);

  for (const item of positiveTraits.slice(0, 4)) {
    suggestions.push(
      `- **Increase sampling weight for ${formatFeatureLabel(item.key)} (\`${item.key}\`)**: Approved in ${item.stat.selected}/${item.stat.shown} confirmed cards (${formatPercent(item.stat.approvalRate)} vs ${formatPercent(baselineRate)} session baseline; weight \`${formatSigned(item.weight)}\`).`,
    );
  }

  for (const item of negativeTraits.slice(0, 4)) {
    suggestions.push(
      `- **Reduce sampling weight or review ${formatFeatureLabel(item.key)} (\`${item.key}\`)**: Approved in only ${item.stat.selected}/${item.stat.shown} confirmed cards (${formatPercent(item.stat.approvalRate)} vs ${formatPercent(baselineRate)} session baseline; weight \`${formatSigned(item.weight)}\`).`,
    );
  }

  const totalUnselected = totalConfirmedShown - totalConfirmedSelected;
  if (totalConfirmedSelected >= MIN_SUGGESTION_SAMPLE && totalUnselected >= MIN_SUGGESTION_SAMPLE) {
    const continuousSignals = [];
    for (const key of PREFERENCE_FEATURE_KEYS) {
      const stat = featureStats.get(key);
      const weight = weights[key] ?? 0;
      if (!stat || stat.kind !== 'continuous') continue;
      if (Math.abs(weight) < CONTINUOUS_WEIGHT_THRESHOLD) continue;
      if (stat.selectedMean === null || stat.unselectedMean === null) continue;
      continuousSignals.push({ key, stat, weight });
    }
    continuousSignals.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

    for (const item of continuousSignals.slice(0, 3)) {
      const direction = item.weight > 0 ? 'higher' : 'lower';
      suggestions.push(
        `- **Favor ${direction} ${formatFeatureLabel(item.key).toLowerCase()} (\`${item.key}\`)**: Learned weight \`${formatSigned(item.weight)}\` across ${totalConfirmedShown} confirmed cards (selected mean \`${item.stat.selectedMean.toFixed(3)}\` vs unselected mean \`${item.stat.unselectedMean.toFixed(3)}\`).`,
      );
    }
  }

  const strongTemplates = templateStats
    .filter((t) => t.shown >= MIN_SUGGESTION_SAMPLE)
    .map((t) => ({ ...t, delta: t.approvalRate - baselineRate }));

  const boostedTemplates = strongTemplates
    .filter((t) => t.delta >= SUGGESTION_RATE_DELTA)
    .sort((a, b) => b.delta - a.delta || b.shown - a.shown);
  const weakTemplates = strongTemplates
    .filter((t) => t.delta <= -SUGGESTION_RATE_DELTA)
    .sort((a, b) => a.delta - b.delta || b.shown - a.shown);

  if (boostedTemplates.length > 0) {
    const top = boostedTemplates[0];
    suggestions.push(
      `- **Strong template candidate \`${top.compositionId}\`**: Approved in ${top.selected}/${top.shown} confirmed cards (${formatPercent(top.approvalRate)} vs ${formatPercent(baselineRate)} baseline). Consider keeping or weighting this template higher.`,
    );
  }
  if (weakTemplates.length > 0) {
    const bottom = weakTemplates[0];
    suggestions.push(
      `- **Underperforming template \`${bottom.compositionId}\`**: Approved in ${bottom.selected}/${bottom.shown} confirmed cards (${formatPercent(bottom.approvalRate)} vs ${formatPercent(baselineRate)} baseline). Inspect its rejected seeds before reducing its weight.`,
    );
  }

  const sparseFamilies = PREFERENCE_FEATURE_KEYS.filter(
    (k) => k.startsWith('compFamily:') || k.startsWith('motifFamily:'),
  )
    .map((k) => featureStats.get(k))
    .filter((s) => s && s.shown > 0 && s.shown < LOW_SAMPLE_THRESHOLD);

  if (sparseFamilies.length > 0) {
    const list = sparseFamilies
      .sort((a, b) => a.shown - b.shown || a.key.localeCompare(b.key))
      .slice(0, 6)
      .map((s) => `\`${s.key}\` (n=${s.shown})`)
      .join(', ');
    suggestions.push(
      `- **Hold off on low-sample families**: ${list}${sparseFamilies.length > 6 ? `, and ${sparseFamilies.length - 6} more` : ''} each have fewer than ${LOW_SAMPLE_THRESHOLD} confirmed observations; do not tune their weights until more votes accumulate.`,
    );
  }

  if (suggestions.length === 0) {
    suggestions.push(
      `- **No high-confidence template or weight changes warranted yet**: No family or template with \`n >= ${MIN_SUGGESTION_SAMPLE}\` diverged by at least ${Math.round(SUGGESTION_RATE_DELTA * 100)} percentage points from the ${formatPercent(baselineRate)} baseline with matching weight direction.`,
    );
  }

  return suggestions;
}

/**
 * Reads, strictly validates, and analyzes an exported ReviewSession JSON file,
 * returning a structured Markdown report using the exact in-app ranking math.
 */
export async function analyzeFlagPreferences(inputJsonPath) {
  if (typeof inputJsonPath !== 'string' || inputJsonPath.trim().length === 0) {
    throw new Error('Input JSON file path must be a non-empty string.');
  }

  const resolvedPath = path.resolve(inputJsonPath);
  let rawText;
  try {
    rawText = await readFile(resolvedPath, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read review export file "${resolvedPath}": ${message}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON syntax in "${resolvedPath}": ${message}`);
  }

  const validation = validateReviewSessionJson(parsed);
  if (!validation.ok) {
    const numbered = validation.errors.map((err, idx) => `  ${idx + 1}. ${err}`).join('\n');
    throw new Error(
      `Review export validation failed (${validation.errors.length} violation${validation.errors.length === 1 ? '' : 's'}):\n${numbered}`,
    );
  }

  const session = validation.session;
  const confirmedRounds = session.rounds.filter((round) => round.status === 'confirmed');
  const draftRounds = session.rounds.filter((round) => round.status === 'draft');
  const uniformZeroRounds = confirmedRounds.filter((round) => round.selected.length === 0).length;
  const uniformAllRounds = confirmedRounds.filter(
    (round) => round.selected.length === round.cards.length,
  ).length;

  const totalShownAll = session.rounds.reduce((sum, round) => sum + round.cards.length, 0);
  const totalShownConfirmed = confirmedRounds.reduce((sum, round) => sum + round.cards.length, 0);
  const totalApprovalsConfirmed = confirmedRounds.reduce(
    (sum, round) => sum + round.selected.length,
    0,
  );
  const uniqueApprovedSeeds = countApprovedFlags(session);
  const approvalRate = totalShownConfirmed > 0 ? totalApprovalsConfirmed / totalShownConfirmed : 0;

  // Use the exact same ranking & scoring functions as the browser app.
  const result = fitPreferences(session);
  const experimental = isExperimentalPreferenceResult(result);

  const confirmedCards = [];
  for (const round of confirmedRounds) {
    const selectedSet = new Set(round.selected);
    for (let cardIndex = 0; cardIndex < round.cards.length; cardIndex++) {
      const card = round.cards[cardIndex];
      const score = result.profile ? scorePreference(result.profile, card.features) : null;
      confirmedCards.push({
        roundId: round.id,
        cardIndex,
        seed: card.seed.value,
        card,
        selected: selectedSet.has(card.seed.value),
        score,
      });
    }
  }

  const featureStats = computeFeatureStats(confirmedCards);
  const templateStats = computeTemplateStats(confirmedCards);

  const lines = [
    '# Flag Preference Analysis Report',
    '',
    '## Session Summary',
    '',
    `- **Schema / Feature Version**: \`schema=${session.schema}\`, \`featureVersion=${session.featureVersion}\``,
    `- **Generator Revision**: \`${session.generatorRevision}\``,
    `- **Target Approvals**: ${uniqueApprovedSeeds} / ${session.target}`,
    `- **Rounds**: ${session.rounds.length} total (${confirmedRounds.length} confirmed, ${draftRounds.length} draft, ${result.comparableRounds} comparable mixed, ${uniformZeroRounds} all-unselected confirmed, ${uniformAllRounds} all-selected confirmed)`,
    `- **Shown Cards**: ${totalShownAll} total (${totalShownConfirmed} in confirmed rounds)`,
    `- **Approvals**: ${totalApprovalsConfirmed} total selections in confirmed rounds (${uniqueApprovedSeeds} unique approved seeds)`,
    `- **Confirmed Approval Rate**: ${totalShownConfirmed > 0 ? formatPercent(approvalRate) : 'N/A'} (${totalApprovalsConfirmed}/${totalShownConfirmed})`,
    '',
    '## Held-Out Group Cross-Validation',
    '',
    `- **Comparable Rounds**: ${result.comparableRounds}`,
  ];

  if (result.heldOutPairAccuracy === null) {
    lines.push(
      '- **Held-Out Pair Accuracy**: `N/A` (random baseline: `50.0%`; requires at least 2 independent comparable round groups)',
    );
  } else {
    const liftPp = (result.heldOutPairAccuracy - 0.5) * 100;
    lines.push(
      `- **Held-Out Pair Accuracy**: **${formatPercent(result.heldOutPairAccuracy)}** (\`${formatExactNumber(result.heldOutPairAccuracy)}\`) vs \`50.0%\` random baseline (${formatSigned(liftPp, 1)} pp)`,
    );
  }

  if (experimental) {
    const notes = [];
    if (result.profile === null) {
      notes.push('no comparable mixed rounds available to fit a profile');
    } else {
      if (result.comparableRounds < MIN_RELIABLE_ROUNDS) {
        notes.push(
          `comparable rounds (${result.comparableRounds}) below recommended minimum (${MIN_RELIABLE_ROUNDS})`,
        );
      }
      if (result.heldOutPairAccuracy === null) {
        notes.push('insufficient independent round groups for cross-validation');
      } else if (result.heldOutPairAccuracy < MIN_RELIABLE_ACCURACY) {
        notes.push(
          `held-out pair accuracy (${formatPercent(result.heldOutPairAccuracy)}) below ${formatPercent(MIN_RELIABLE_ACCURACY)} reliability threshold`,
        );
      }
    }
    lines.push(`- **Model Status**: **Experimental** (${notes.join('; ')})`);
  } else {
    lines.push(
      `- **Model Status**: **Reliable** (>= ${MIN_RELIABLE_ROUNDS} comparable rounds and >= ${formatPercent(MIN_RELIABLE_ACCURACY)} held-out pair accuracy)`,
    );
  }

  lines.push('', '## Strongest Personal Preferences', '');

  if (!result.profile) {
    lines.push(
      '_No preference weights could be fitted because there are no confirmed mixed rounds (each comparable round needs at least 1 selected and 1 unselected card)._',
    );
  } else {
    const weightedFeatures = PREFERENCE_FEATURE_KEYS.map((key) => ({
      key,
      weight: result.profile.weights[key] ?? 0,
      stat: featureStats.get(key),
    }));

    const positives = weightedFeatures
      .filter((item) => item.weight > WEIGHT_EPSILON)
      .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key))
      .slice(0, TOP_PREFERENCES_LIMIT);

    const negatives = weightedFeatures
      .filter((item) => item.weight < -WEIGHT_EPSILON)
      .sort((a, b) => a.weight - b.weight || a.key.localeCompare(b.key))
      .slice(0, TOP_PREFERENCES_LIMIT);

    lines.push('### Strongest Positive Preferences', '');
    if (positives.length === 0) {
      lines.push('_No positive weights above zero._');
    } else {
      lines.push('| Feature | Weight | Observed Evidence | Sample Size |');
      lines.push('| --- | --- | --- | --- |');
      for (const item of positives) {
        lines.push(renderPreferenceRow(item.key, item.weight, item.stat));
      }
    }

    lines.push('', '### Strongest Negative Preferences', '');
    if (negatives.length === 0) {
      lines.push('_No negative weights below zero._');
    } else {
      lines.push('| Feature | Weight | Observed Evidence | Sample Size |');
      lines.push('| --- | --- | --- | --- |');
      for (const item of negatives) {
        lines.push(renderPreferenceRow(item.key, item.weight, item.stat));
      }
    }
  }

  lines.push(
    '',
    '## Family Breakdown & Sample Sizes',
    '',
    renderFamilyBreakdown(
      'Composition Families',
      'compFamily:',
      featureStats,
      result.profile?.weights ?? null,
    ),
    '',
    renderFamilyBreakdown(
      'Motif Count Buckets',
      'motifCount:',
      featureStats,
      result.profile?.weights ?? null,
    ),
    '',
    renderFamilyBreakdown(
      'Motif Families',
      'motifFamily:',
      featureStats,
      result.profile?.weights ?? null,
    ),
  );

  lines.push('', '## Counterexamples', '');

  if (!result.profile) {
    lines.push('_Counterexamples require a fitted preference profile._');
  } else {
    const selectedCards = confirmedCards.filter((entry) => entry.selected);
    const unselectedCards = confirmedCards.filter((entry) => !entry.selected);

    const highestUnselected = [...unselectedCards]
      .sort(compareDescByScoreThenSeed)
      .slice(0, VISUAL_CHECK_LIMIT);
    const lowestSelected = [...selectedCards]
      .sort(compareAscByScoreThenSeed)
      .slice(0, VISUAL_CHECK_LIMIT);

    lines.push(
      '### Highest-Scoring Unselected Cards',
      '',
      renderCardTable(highestUnselected),
      '',
      '### Lowest-Scoring Selected Cards',
      '',
      renderCardTable(lowestSelected),
    );
  }

  lines.push('', '## Concrete Seeds for Visual Check', '');

  if (!result.profile) {
    lines.push('_Scored visual-check seeds require a fitted preference profile._');
  } else {
    const selectedCards = confirmedCards.filter((entry) => entry.selected);
    const unselectedCards = confirmedCards.filter((entry) => !entry.selected);

    const topApproved = [...selectedCards]
      .sort(compareDescByScoreThenSeed)
      .slice(0, VISUAL_CHECK_LIMIT);
    const bottomRejected = [...unselectedCards]
      .sort(compareAscByScoreThenSeed)
      .slice(0, VISUAL_CHECK_LIMIT);

    lines.push(
      '### Top-Scored Approved Cards',
      '',
      renderCardTable(topApproved),
      '',
      '### Bottom-Scored Rejected Cards',
      '',
      renderCardTable(bottomRejected),
    );
  }

  const suggestions = buildEvidenceSuggestions({
    result,
    experimental,
    baselineRate: approvalRate,
    totalConfirmedShown: totalShownConfirmed,
    totalConfirmedSelected: totalApprovalsConfirmed,
    featureStats,
    templateStats,
  });

  lines.push('', '## Evidence-Backed Suggestions', '', ...suggestions, '');

  return lines.join('\n');
}

const isDirectCli =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectCli) {
  const inputPath = process.argv[2];
  if (!inputPath || inputPath === '--help' || inputPath === '-h') {
    const usage = 'Usage: node scripts/analyze-flag-preferences.mjs <path-to-review-export.json>';
    if (inputPath === '--help' || inputPath === '-h') {
      process.stdout.write(`${usage}\n`);
      process.exit(0);
    }
    process.stderr.write(`Error: Missing input JSON file path.\n${usage}\n`);
    process.exit(1);
  }

  try {
    const report = await analyzeFlagPreferences(inputPath);
    process.stdout.write(report);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Error: ${message}\n`);
    process.exit(1);
  }
}
