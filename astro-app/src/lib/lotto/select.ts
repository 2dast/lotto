// 안 내부 커버리지 선별: 안의 필터·점수로 후보를 대량 생성한 뒤, 목적함수를 탐욕적으로 최대화해
// 목표 세트 수를 고른다. 번호 선택 가중치(hot/cold)와 하드 필터는 그대로 두므로 안의 컨셉은 유지된다.

import { generateCombo } from "./generate";
import type { Rng } from "./rng";
import type { Rules } from "./rules";
import { ALL_NUMBERS } from "./score";

export const DEFAULT_CANDIDATE_COUNT = 20000;

// 목적함수 가중치. 후보 20,000개의 600~1254회 walk-forward 측정으로 정했다:
// W_COVER 0.3이면 점수 항이 압도해 컨셉만 기존의 2~9배로 강해지고 덮는 번호 수(최대 30)는 20~22개에 그친다.
// 1.5에서 컨셉은 기존 방식 이상으로 유지되고(2안 최근20 출현 5.37 대 5.36) 덮는 번호는 28~30개로 늘어난다.
const W_SCORE = 1;
const W_COVER = 1.5;
const W_OVERLAP = 1; // 이미 고른 세트와 3개 이상 겹칠 때마다
const W_CONCENTRATION = 1; // 같은 번호가 3번째로 들어갈 때
const OVERLAP_LIMIT = 3;
const CONCENTRATION_LIMIT = 2;

export function overlapCount(a: number[], b: number[]): number {
  const set = new Set(a);
  return b.filter((n) => set.has(n)).length;
}

const pairKey = (a: number, b: number): number => a * 46 + b; // 정렬된 조합에서 a < b

export function buildCandidates(
  rules: Rules,
  scores: Record<number, number>,
  recentNumbers: ReadonlySet<number> | undefined,
  rng: Rng,
  count: number = DEFAULT_CANDIDATE_COUNT,
): number[][] {
  const exclude = new Set(rules.exclude_numbers ?? []);
  const include = new Set(rules.include_numbers ?? []);
  const pool = ALL_NUMBERS.filter((n) => !exclude.has(n));

  const seen = new Set<string>();
  const candidates: number[][] = [];
  // 중복이 많은 좁은 조건에서도 끝나도록 시도 횟수에 상한을 둔다.
  for (let attempt = 0; attempt < count * 3 && candidates.length < count; attempt++) {
    const combo = generateCombo(pool, scores, rules.pattern_filters, exclude, include, undefined, recentNumbers, rng);
    // 조건이 사실상 불가능하면 계속 돌려봐야 시간만 쓴다.
    if (combo === null) break;
    const key = combo.join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(combo);
  }
  return candidates;
}

export function selectCombos(candidates: number[][], scores: Record<number, number>, count: number): number[][] {
  const comboScore = (c: number[]) => c.reduce((s, n) => s + scores[n], 0);
  const scored = candidates.map((combo) => ({ combo, score: comboScore(combo) }));
  const maxScore = Math.max(...scored.map((s) => s.score), 1e-9);

  const chosen: number[][] = [];
  const chosenKeys = new Set<string>();
  const usedPairs = new Set<number>();
  const usage: Record<number, number> = Object.fromEntries(ALL_NUMBERS.map((n) => [n, 0]));

  while (chosen.length < count) {
    let best: { combo: number[]; value: number } | null = null;
    for (const { combo, score } of scored) {
      if (chosenKeys.has(combo.join(","))) continue;

      let newPairs = 0;
      for (let i = 0; i < combo.length; i++)
        for (let j = i + 1; j < combo.length; j++) if (!usedPairs.has(pairKey(combo[i], combo[j]))) newPairs++;
      const newNumbers = combo.filter((n) => usage[n] === 0).length;
      const overlaps = chosen.filter((c) => overlapCount(c, combo) >= OVERLAP_LIMIT).length;
      const concentrated = combo.filter((n) => usage[n] >= CONCENTRATION_LIMIT).length;

      const value =
        W_SCORE * (score / maxScore) +
        W_COVER * (newPairs / 15 + newNumbers / 6) / 2 -
        W_OVERLAP * overlaps -
        W_CONCENTRATION * (concentrated / 6);

      // 동점이면 먼저 나온 후보를 유지해 결과를 결정론적으로 만든다.
      if (best === null || value > best.value) best = { combo, value };
    }
    if (best === null) break;

    chosen.push(best.combo);
    chosenKeys.add(best.combo.join(","));
    for (let i = 0; i < best.combo.length; i++) {
      usage[best.combo[i]] += 1;
      for (let j = i + 1; j < best.combo.length; j++) usedPairs.add(pairKey(best.combo[i], best.combo[j]));
    }
  }
  return chosen;
}

export function generateSelectedPredictions(
  rules: Rules,
  scores: Record<number, number>,
  recentNumbers: ReadonlySet<number> | undefined,
  rng: Rng,
  candidateCount: number = DEFAULT_CANDIDATE_COUNT,
): number[][] {
  const candidates = buildCandidates(rules, scores, recentNumbers, rng, candidateCount);
  return selectCombos(candidates, scores, rules.num_predictions);
}
