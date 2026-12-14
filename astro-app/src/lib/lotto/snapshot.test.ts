import { describe, expect, it } from "vitest";
import { hashDraws, hashText } from "./snapshot";
import type { Draw } from "./score";

const draws: Draw[] = [
  { drwNo: 1, numbers: [1, 2, 3, 4, 5, 6], date: "2020-01-01" },
  { drwNo: 2, numbers: [7, 8, 9, 10, 11, 12], date: "2020-01-08" },
];

describe("hashText", () => {
  it("같은 글자면 같은 해시, 한 글자라도 다르면 다른 해시", () => {
    expect(hashText("sum 88 189")).toBe(hashText("sum 88 189"));
    expect(hashText("sum 88 189")).not.toBe(hashText("sum 88 190"));
  });

  it("64자리 16진수(sha256)", () => {
    expect(hashText("x")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("hashDraws", () => {
  it("같은 데이터면 같은 해시", () => {
    expect(hashDraws(draws)).toBe(hashDraws(structuredClone(draws)));
  });

  it("당첨번호가 정정되면 마지막 회차가 같아도 해시가 달라진다", () => {
    const corrected = structuredClone(draws);
    corrected[1].numbers = [7, 8, 9, 10, 11, 13];
    expect(hashDraws(corrected)).not.toBe(hashDraws(draws));
  });

  it("회차가 추가되면 해시가 달라진다", () => {
    expect(hashDraws([...draws, { drwNo: 3, numbers: [1, 2, 3, 4, 5, 6], date: "2020-01-15" }])).not.toBe(
      hashDraws(draws),
    );
  });

  it("날짜 같은 부가 필드는 해시에 영향을 주지 않는다", () => {
    const changed = structuredClone(draws);
    changed[0].date = "1999-01-01";
    expect(hashDraws(changed)).toBe(hashDraws(draws));
  });
});
