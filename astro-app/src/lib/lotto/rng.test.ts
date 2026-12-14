import { describe, it, expect } from "vitest";
import { createRng, seedFor } from "./rng";

describe("seedFor", () => {
  it("회차 × 1000 + 안 번호", () => {
    expect(seedFor(1253, 1)).toBe(1253001);
    expect(seedFor(1253, 2)).toBe(1253002);
  });
});

describe("createRng", () => {
  const take = (seed: number, n: number) => {
    const rng = createRng(seed);
    return Array.from({ length: n }, () => rng());
  };

  it("같은 시드면 같은 수열", () => {
    expect(take(1253001, 20)).toEqual(take(1253001, 20));
  });

  it("다른 시드면 다른 수열", () => {
    expect(take(1253001, 20)).not.toEqual(take(1253002, 20));
  });

  it("모든 값이 [0, 1) 범위", () => {
    for (const v of take(42, 1000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
