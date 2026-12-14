import { describe, expect, it } from "vitest";
import { buildCandidates, selectCombos, generateSelectedPredictions, overlapCount } from "./select";
import { generatePredictions } from "./generate";
import { passesFilters } from "./filters";
import { createRng } from "./rng";
import { ALL_NUMBERS } from "./score";
import type { PatternFilters, Rules } from "./rules";

const uniformScores: Record<number, number> = Object.fromEntries(ALL_NUMBERS.map((n) => [n, 1]));

const filters: PatternFilters = {
  odd_even_ratio: [1, 5],
  max_consecutive: 3,
  sum_range: [88, 189],
  zones: [
    { range: [1, 9], min: 0, max: 3 },
    { range: [10, 19], min: 0, max: 3 },
    { range: [20, 29], min: 0, max: 3 },
    { range: [30, 39], min: 0, max: 3 },
    { range: [40, 45], min: 0, max: 0 }, // 2안처럼 40번대 완전 배제
  ],
  recent_limit: null,
};

const rules: Rules = {
  frequency: { all_time_weight: 0.5, recent_weight: 0.5, recent_window: 20, mode: "hot" },
  pattern_filters: filters,
  num_predictions: 5,
  exclude_numbers: [],
  include_numbers: [],
};

const CANDIDATES = 2000; // 테스트는 빠르게; 운영 기본값은 20,000

const overlapPairs = (sets: number[][]): number => {
  let n = 0;
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++) if (overlapCount(sets[i], sets[j]) >= 3) n++;
  return n;
};

describe("overlapCount", () => {
  it("두 조합이 공유하는 번호 수", () => {
    expect(overlapCount([1, 2, 3, 4, 5, 6], [4, 5, 6, 7, 8, 9])).toBe(3);
    expect(overlapCount([1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12])).toBe(0);
  });
});

describe("buildCandidates", () => {
  it("중복 없는 후보를 만들고 모두 필터를 통과한다", () => {
    const cands = buildCandidates(rules, uniformScores, undefined, createRng(1), CANDIDATES);
    expect(cands.length).toBeGreaterThan(CANDIDATES * 0.9);
    expect(new Set(cands.map((c) => c.join(","))).size).toBe(cands.length);
    for (const c of cands) expect(passesFilters(c, filters)).toBe(true);
  });
});

describe("selectCombos", () => {
  it("요청한 개수만큼 서로 다른 조합을 고른다", () => {
    const cands = buildCandidates(rules, uniformScores, undefined, createRng(2), CANDIDATES);
    const picked = selectCombos(cands, uniformScores, 5);
    expect(picked.length).toBe(5);
    expect(new Set(picked.map((c) => c.join(","))).size).toBe(5);
  });

  it("후보가 모자라면 있는 만큼만 돌려준다", () => {
    expect(selectCombos([[1, 2, 3, 4, 5, 6]], uniformScores, 5).length).toBe(1);
  });
});

describe("generateSelectedPredictions", () => {
  it("같은 시드면 결과가 같다", () => {
    const run = (seed: number) =>
      generateSelectedPredictions(rules, uniformScores, undefined, createRng(seed), CANDIDATES);
    expect(run(1253001)).toEqual(run(1253001));
    expect(run(1253001)).not.toEqual(run(1253002));
  });

  it("개수·필터·2안 컨셉(40번대 배제)을 지킨다", () => {
    const picked = generateSelectedPredictions(rules, uniformScores, undefined, createRng(3), CANDIDATES);
    expect(picked.length).toBe(rules.num_predictions);
    for (const c of picked) {
      expect(passesFilters(c, filters)).toBe(true);
      expect(c.every((n) => n < 40)).toBe(true);
    }
  });

  it("3개 이상 겹치는 세트 쌍이 기존 방식보다 늘지 않는다", () => {
    let selected = 0;
    let baseline = 0;
    for (let seed = 1; seed <= 20; seed++) {
      selected += overlapPairs(
        generateSelectedPredictions(rules, uniformScores, undefined, createRng(seed), CANDIDATES),
      );
      baseline += overlapPairs(generatePredictions(rules, uniformScores, undefined, createRng(seed)));
    }
    expect(selected).toBeLessThanOrEqual(baseline);
    expect(selected).toBe(0);
  });

  it("5세트가 덮는 서로 다른 번호 수가 기존 방식보다 늘어난다", () => {
    // 실제 scoreNumbers 값 범위(대략 0.4~0.9)에 맞춘 점수. 격차가 극단적이면 점수 항이 커버 항을 이긴다.
    const hot: Record<number, number> = Object.fromEntries(ALL_NUMBERS.map((n) => [n, n <= 22 ? 0.8 : 0.45]));
    const covered = (sets: number[][]) => new Set(sets.flat()).size;
    let selected = 0;
    let baseline = 0;
    for (let seed = 1; seed <= 20; seed++) {
      selected += covered(generateSelectedPredictions(rules, hot, undefined, createRng(seed), CANDIDATES));
      baseline += covered(generatePredictions(rules, hot, undefined, createRng(seed)));
    }
    expect(selected).toBeGreaterThan(baseline);
    expect(selected / 20).toBeGreaterThanOrEqual(27); // 최대 30
  });

  it("hot 컨셉: 높은 점수 번호 쪽 경향이 기존 방식의 90% 이상 유지된다", () => {
    const hot: Record<number, number> = Object.fromEntries(ALL_NUMBERS.map((n) => [n, n <= 20 ? 1 : 0.1]));
    const avgScore = (sets: number[][]) =>
      sets.reduce((a, c) => a + c.reduce((s, n) => s + hot[n], 0), 0) / sets.length;
    let selected = 0;
    let baseline = 0;
    for (let seed = 1; seed <= 20; seed++) {
      selected += avgScore(generateSelectedPredictions(rules, hot, undefined, createRng(seed), CANDIDATES));
      baseline += avgScore(generatePredictions(rules, hot, undefined, createRng(seed)));
    }
    expect(selected).toBeGreaterThanOrEqual(baseline * 0.9);
  });
});
