import { describe, expect, it } from "vitest";
import {
  EXPECTED_HITS,
  HIT_STDDEV,
  MIN_SETS_FOR_JUDGMENT,
  summarizeHits,
  collectHitsByOption,
  formatSummary,
} from "./baseline";
import type { PredictionSet } from "../../content/loaders/predictions-loader";
import type { Draw } from "./score";

describe("기준선 상수", () => {
  it("초기하분포 기준: 평균 0.8, 표준편차 약 0.78", () => {
    expect(EXPECTED_HITS).toBe(0.8);
    expect(HIT_STDDEV).toBeCloseTo(0.7839, 3);
  });
});

describe("summarizeHits", () => {
  it("표본이 없으면 z는 null, 판정 불가", () => {
    const s = summarizeHits([]);
    expect(s.sets).toBe(0);
    expect(s.z).toBeNull();
    expect(s.judgeable).toBe(false);
  });

  it("평균이 기준값과 같으면 z는 0", () => {
    const s = summarizeHits([0, 1, 2, 0, 1]); // 평균 0.8
    expect(s.meanHits).toBeCloseTo(0.8);
    expect(s.z).toBeCloseTo(0);
  });

  it("z = (평균 - 0.8) / (표준편차 / √n)", () => {
    const s = summarizeHits(Array(100).fill(1)); // 평균 1.0
    expect(s.z).toBeCloseTo(0.2 / (HIT_STDDEV / 10), 6);
  });

  it("3개 이상 건수와 판정 가능 여부·진행률", () => {
    const s = summarizeHits([3, 4, 0, 2, 6]);
    expect(s.atLeast3).toBe(3);
    expect(s.progress).toBeCloseTo(5 / MIN_SETS_FOR_JUDGMENT);
    expect(s.judgeable).toBe(false);
    expect(summarizeHits(Array(MIN_SETS_FOR_JUDGMENT).fill(0)).judgeable).toBe(true);
  });
});

describe("collectHitsByOption", () => {
  const draws: Draw[] = [
    { drwNo: 10, numbers: [1, 2, 3, 4, 5, 6], date: "2020-01-01" },
    { drwNo: 11, numbers: [10, 11, 12, 13, 14, 15], date: "2020-01-08" },
  ];
  const set = (based: number, at: string, o1: number[][], o2: number[][] | null): PredictionSet => ({
    based_on_drwNo: based,
    generated_at: at,
    option1: { predictions: o1 },
    option2: o2 ? { predictions: o2 } : null,
  });

  it("당첨번호가 있는 회차만 안별로 채점한다", () => {
    const result = collectHitsByOption(
      [
        set(9, "2020-01-01T00:00:00+09:00", [[1, 2, 3, 40, 41, 42]], [[1, 2, 3, 4, 5, 6]]), // 10회차
        set(10, "2020-01-08T00:00:00+09:00", [[10, 11, 40, 41, 42, 43]], null), // 11회차
        set(11, "2020-01-15T00:00:00+09:00", [[1, 2, 3, 4, 5, 6]], null), // 12회차: 당첨번호 없음
      ],
      draws,
    );
    expect(result.option1).toEqual([3, 2]);
    expect(result.option2).toEqual([6]);
  });

  it("같은 회차에 파일이 여러 개면 가장 최근 것만 쓴다", () => {
    const result = collectHitsByOption(
      [
        set(9, "2020-01-01T00:00:00+09:00", [[1, 2, 3, 4, 5, 6]], null),
        set(9, "2020-01-02T00:00:00+09:00", [[40, 41, 42, 43, 44, 45]], null),
      ],
      draws,
    );
    expect(result.option1).toEqual([0]);
  });
});

describe("formatSummary", () => {
  it("표본 부족이면 판정 불가를 명시한다", () => {
    const text = formatSummary("1안", summarizeHits([0, 1, 2]));
    expect(text).toContain("1안");
    expect(text).toContain("0.800");
    expect(text).toContain("판정 불가");
  });

  it("표본이 없어도 깨지지 않는다", () => {
    expect(formatSummary("2안", summarizeHits([]))).toContain("표본 없음");
  });
});
