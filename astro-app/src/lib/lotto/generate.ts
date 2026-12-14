import { passesFilters } from "./filters";
import type { PatternFilters, Rules } from "./rules";
import { ALL_NUMBERS } from "./score";
import type { Rng } from "./rng";

export function weightedSample(
  candidates: number[],
  scores: Record<number, number>,
  k: number,
  rng: Rng = Math.random,
): number[] {
  const pool = [...candidates];
  const picked: number[] = [];
  for (let i = 0; i < k; i++) {
    const weights = pool.map((n) => scores[n] + 0.01);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let r = rng() * totalWeight;
    let chosenIndex = pool.length - 1;
    for (let j = 0; j < weights.length; j++) {
      r -= weights[j];
      if (r <= 0) {
        chosenIndex = j;
        break;
      }
    }
    const chosen = pool[chosenIndex];
    picked.push(chosen);
    pool.splice(chosenIndex, 1);
  }
  return picked;
}

export function generateCombo(
  pool: number[],
  scores: Record<number, number>,
  filters: PatternFilters,
  exclude: Set<number>,
  include: Set<number>,
  maxAttempts = 2000,
  recentNumbers?: ReadonlySet<number>,
  rng: Rng = Math.random,
): number[] | null {
  const candidates = pool.filter((n) => !exclude.has(n));
  for (let i = 0; i < maxAttempts; i++) {
    const combo = new Set(include);
    const remaining = candidates.filter((n) => !combo.has(n));
    for (const n of weightedSample(remaining, scores, 6 - combo.size, rng)) {
      combo.add(n);
    }
    const sorted = [...combo].sort((a, b) => a - b);
    if (passesFilters(sorted, filters, recentNumbers)) {
      return sorted;
    }
  }
  return null;
}

export function generatePredictions(
  rules: Rules,
  scores: Record<number, number>,
  recentNumbers?: ReadonlySet<number>,
  rng: Rng = Math.random,
): number[][] {
  const filters = rules.pattern_filters;
  const exclude = new Set(rules.exclude_numbers ?? []);
  const include = new Set(rules.include_numbers ?? []);
  const numPredictions = rules.num_predictions;

  const pool = ALL_NUMBERS.filter((n) => !exclude.has(n));

  const predictions: number[][] = [];
  const seen = new Set<string>();
  let attempts = 0;
  while (predictions.length < numPredictions && attempts < numPredictions * 500) {
    attempts += 1;
    const combo = generateCombo(pool, scores, filters, exclude, include, undefined, recentNumbers, rng);
    // 2000번 시도하고도 필터를 못 통과했다면 조건이 사실상 불가능하다 — 계속 돌려봐야 빌드만 길어진다.
    if (combo === null) break;
    const key = combo.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    predictions.push(combo);
  }
  return predictions;
}
