import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  generateOption,
  generateAndSavePredictions,
  loadLatestPredictions,
  type PredictionSet,
} from "./predictions-loader";
import type { Draw } from "../../lib/lotto/score";
import { hashDraws, hashText } from "../../lib/lotto/snapshot";
import { loadRules } from "../../lib/lotto/rules";
import { passesFilters, recentNumberSet } from "../../lib/lotto/filters";
import { overlapCount } from "../../lib/lotto/select";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REAL_RULES_PATH = path.resolve(__dirname, "../../../../RULES.md");
const REAL_RULES_2_PATH = path.resolve(__dirname, "../../../../RULES_2.md");
const REAL_RULES_3_PATH = path.resolve(__dirname, "../../../../RULES_3.md");

// 합성 데이터는 필터 탈락률이 높아 기본 후보 수(20,000)로는 느리다. 테스트는 줄여서 돌린다.
const FAST = 300;

function makeDraws(count: number): Draw[] {
  const draws: Draw[] = [];
  for (let i = 1; i <= count; i++) {
    const numbers = Array.from({ length: 6 }, (_, j) => ((i + j) % 45) + 1).sort((a, b) => a - b);
    draws.push({ drwNo: i, numbers, date: `2020-01-${String((i % 28) + 1).padStart(2, "0")}` });
  }
  return draws;
}

describe("generateOption", () => {
  it("returns null when rules path does not exist", () => {
    const result = generateOption(path.join(tmpdir(), "does-not-exist-rules.md"), makeDraws(10));
    expect(result).toBeNull();
  });

  it("returns predictions with correct count when rules path exists", () => {
    const draws = makeDraws(30);
    const result = generateOption(REAL_RULES_PATH, draws, 1, FAST);
    expect(result).not.toBeNull();
    expect(Array.isArray(result!.predictions)).toBe(true);
    expect(result!.predictions.length).toBeGreaterThan(0);
    for (const combo of result!.predictions) {
      expect(combo).toHaveLength(6);
    }
  });
});

describe("generateOption: seed", () => {
  it("시드를 회차×1000+안 번호로 기록한다", () => {
    const draws = makeDraws(30); // 다음 회차 31
    expect(generateOption(REAL_RULES_PATH, draws, 1, FAST)!.seed).toBe(31001);
    expect(generateOption(REAL_RULES_2_PATH, draws, 2, FAST)!.seed).toBe(31002);
  });

  it("같은 데이터·같은 안이면 번호가 항상 같고, 안 번호가 다르면 달라진다", () => {
    const draws = makeDraws(60);
    const first = generateOption(REAL_RULES_PATH, draws, 1, FAST);
    expect(generateOption(REAL_RULES_PATH, draws, 1, FAST)).toEqual(first);
    expect(generateOption(REAL_RULES_PATH, draws, 2, FAST)!.predictions).not.toEqual(first!.predictions);
  });
});

// 운영과 같은 조건: 실제 draws.json, 실제 RULES, 기본 후보 수(20,000). 느려서 시간 제한을 넉넉히 둔다.
describe("generateOption: 실제 데이터 + 운영 기본 후보 수", () => {
  const REAL_DRAWS_PATH = path.resolve(__dirname, "../../../../data/draws.json");
  const draws = JSON.parse(readFileSync(REAL_DRAWS_PATH, "utf-8")) as Draw[];
  const nextDraw = draws.reduce((max, d) => Math.max(max, d.drwNo), 0) + 1;

  for (const [label, rulesPath, optionNo] of [
    ["1안", REAL_RULES_PATH, 1],
    ["2안", REAL_RULES_2_PATH, 2],
  ] as const) {
    it(`${label}: 개수·필터·겹침·재현성을 지킨다`, () => {
      const rules = loadRules(rulesPath);
      const recentLimit = rules.pattern_filters.recent_limit;
      const recent = recentLimit ? recentNumberSet(draws, recentLimit.window) : undefined;

      const result = generateOption(rulesPath, draws, optionNo)!;
      expect(result.seed).toBe(nextDraw * 1000 + optionNo);
      expect(result.predictions).toHaveLength(rules.num_predictions);
      for (const combo of result.predictions) {
        expect(passesFilters(combo, rules.pattern_filters, recent), `${label} ${combo}`).toBe(true);
      }

      const sets = result.predictions;
      for (let i = 0; i < sets.length; i++)
        for (let j = i + 1; j < sets.length; j++)
          expect(overlapCount(sets[i], sets[j]), `${label} ${sets[i]} / ${sets[j]}`).toBeLessThan(3);

      expect(generateOption(rulesPath, draws, optionNo)).toEqual(result);
    }, 60000);
  }

  it("2안 컨셉: 40번대를 배제한다 (RULES_2.md의 zone 40 45 min 0 max 0)", () => {
    const result = generateOption(REAL_RULES_2_PATH, draws, 2)!;
    for (const combo of result.predictions) expect(combo.every((n) => n < 40)).toBe(true);
  }, 60000);
});

describe("generateOption: recent_max", () => {
  it("keeps every set within the recent_max limit for all three rule files", () => {
    for (const rulesPath of [REAL_RULES_PATH, REAL_RULES_2_PATH, REAL_RULES_3_PATH]) {
      // 시드가 회차로 정해지므로, 같은 입력을 반복하지 않도록 회차 수를 바꿔 가며 확인한다.
      for (let i = 0; i < 20; i++) {
        const draws = makeDraws(60 + i);
        const recent = new Set(draws.slice(-5).flatMap((d) => d.numbers));
        const result = generateOption(rulesPath, draws, 1, FAST)!;
        for (const combo of result.predictions) {
          expect(combo.filter((n) => recent.has(n)).length, `${rulesPath} ${combo}`).toBeLessThanOrEqual(3);
        }
      }
    }
  });
});

describe("generateAndSavePredictions", () => {
  function tempDir(): string {
    return mkdtempSync(path.join(tmpdir(), "predictions-test-"));
  }

  it("throws when the primary rules path does not exist", () => {
    const draws = makeDraws(10);
    const outputDir = tempDir();
    expect(() =>
      generateAndSavePredictions(draws, {
        rulesPath: path.join(tmpdir(), "missing-rules.md"),
        rules2Path: REAL_RULES_2_PATH,
        outputDir,
        candidateCount: FAST,
      }),
    ).toThrow();
  });

  it("writes a file to a temp outputDir with correct path pattern and content shape", () => {
    const draws = makeDraws(30);
    const outputDir = tempDir();
    const result = generateAndSavePredictions(draws, {
      rulesPath: REAL_RULES_PATH,
      rules2Path: REAL_RULES_2_PATH,
      outputDir,
      candidateCount: FAST,
    });

    expect(result.based_on_drwNo).toBe(30);
    expect(result.option1.predictions.length).toBeGreaterThan(0);
    expect(typeof result.generated_at).toBe("string");
    expect(result.generated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+09:00$/);

    const roundDir = path.join(outputDir, "round_31");
    const files = readdirSync(roundDir) as string[];
    expect(files.length).toBe(1);
    expect(files[0]).toMatch(/^predictions_31_\d{8}_\d{6}\.json$/);

    const written = JSON.parse(readFileSync(path.join(roundDir, files[0]), "utf-8")) as PredictionSet;
    expect(written.based_on_drwNo).toBe(30);
    expect(written.option1.predictions.length).toBeGreaterThan(0);
    expect(written.option1.seed).toBe(31001);
    expect(written.option2?.seed).toBe(31002);
    // 생성 입력 스냅샷: 룰 파일 내용과 당첨 데이터의 해시
    expect(written.draws_hash).toBe(hashDraws(draws));
    expect(written.option1.rules_hash).toBe(hashText(readFileSync(REAL_RULES_PATH, "utf-8")));
    expect(written.option2?.rules_hash).toBe(hashText(readFileSync(REAL_RULES_2_PATH, "utf-8")));
  });

  it("당첨 데이터가 정정되면 같은 회차여도 draws_hash가 달라진다", () => {
    const draws = makeDraws(30);
    const corrected = structuredClone(draws);
    corrected[10].numbers = [40, 41, 42, 43, 44, 45];
    const save = (d: Draw[]) =>
      generateAndSavePredictions(d, {
        rulesPath: REAL_RULES_PATH,
        rules2Path: REAL_RULES_2_PATH,
        outputDir: tempDir(),
        candidateCount: FAST,
      });
    expect(save(corrected).draws_hash).not.toBe(save(draws).draws_hash);
  });

  it("같은 데이터로 따로 두 번 생성해도 저장된 번호가 동일하다", () => {
    const draws = makeDraws(30);
    const run = () =>
      generateAndSavePredictions(draws, {
        rulesPath: REAL_RULES_PATH,
        rules2Path: REAL_RULES_2_PATH,
        outputDir: tempDir(),
        candidateCount: FAST,
      });
    const a = run();
    const b = run();
    expect(b.option1).toEqual(a.option1);
    expect(b.option2).toEqual(a.option2);
  });

  it("sets option2 to null when rules2Path does not exist", () => {
    const draws = makeDraws(30);
    const outputDir = tempDir();
    const result = generateAndSavePredictions(draws, {
      rulesPath: REAL_RULES_PATH,
      rules2Path: path.join(tmpdir(), "missing-rules-2.md"),
      outputDir,
      candidateCount: FAST,
    });
    expect(result.option2).toBeNull();
  });

  it("generates option3 from rules3Path and sets it to null when omitted", () => {
    const draws = makeDraws(30);
    const withThird = generateAndSavePredictions(draws, {
      rulesPath: REAL_RULES_PATH,
      rules2Path: REAL_RULES_2_PATH,
      rules3Path: REAL_RULES_3_PATH,
      outputDir: tempDir(),
      candidateCount: FAST,
    });
    expect(withThird.option3).not.toBeNull();
    expect(withThird.option3!.predictions.length).toBeGreaterThan(0);

    const withoutThird = generateAndSavePredictions(draws, {
      rulesPath: REAL_RULES_PATH,
      rules2Path: REAL_RULES_2_PATH,
      outputDir: tempDir(),
      candidateCount: FAST,
    });
    expect(withoutThird.option3).toBeNull();
  });
});

describe("generateAndSavePredictions: once per round", () => {
  function tempDir(): string {
    return mkdtempSync(path.join(tmpdir(), "predictions-once-test-"));
  }
  const baseOptions = (outputDir: string) => ({
    rulesPath: REAL_RULES_PATH,
    rules2Path: REAL_RULES_2_PATH,
    outputDir,
    candidateCount: FAST,
  });

  it("skips generation when the next round already has a prediction file", () => {
    const draws = makeDraws(30);
    const outputDir = tempDir();
    const first = generateAndSavePredictions(draws, baseOptions(outputDir));
    const second = generateAndSavePredictions(draws, baseOptions(outputDir));

    const files = readdirSync(path.join(outputDir, "round_31")) as string[];
    expect(files.length).toBe(1);
    expect(second).toEqual(first);
  });

  it("adds a new file without touching the existing one when force is true", () => {
    const draws = makeDraws(30);
    const outputDir = tempDir();
    generateAndSavePredictions(draws, baseOptions(outputDir));
    const roundDir = path.join(outputDir, "round_31");
    const [existing] = readdirSync(roundDir) as string[];
    const before = readFileSync(path.join(roundDir, existing), "utf-8");

    // 파일명이 초 단위 타임스탬프라 같은 초에 두 번 만들면 덮어쓰게 된다 — 1초 이상 띄운다.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 2000);
    try {
      generateAndSavePredictions(draws, { ...baseOptions(outputDir), force: true });
    } finally {
      vi.useRealTimers();
    }

    const files = readdirSync(roundDir) as string[];
    expect(files.length).toBe(2);
    expect(readFileSync(path.join(roundDir, existing), "utf-8")).toBe(before);
  });

  it("still generates when only another round has files", () => {
    const outputDir = tempDir();
    generateAndSavePredictions(makeDraws(30), baseOptions(outputDir));
    generateAndSavePredictions(makeDraws(31), baseOptions(outputDir));
    expect((readdirSync(path.join(outputDir, "round_32")) as string[]).length).toBe(1);
  });
});

describe("generateOption: shortfall", () => {
  it("throws when the filters are too strict to produce the requested number of sets", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "predictions-shortfall-"));
    const rulesPath = path.join(dir, "RULES.md");
    writeFileSync(rulesPath, "```\nsum 1 2\npredictions 5\n```\n", "utf-8");
    expect(() => generateOption(rulesPath, makeDraws(30))).toThrow(/5/);
  });
});

describe("loadLatestPredictions", () => {
  function tempDir(): string {
    return mkdtempSync(path.join(tmpdir(), "predictions-load-test-"));
  }

  function writeFixture(dir: string, roundName: string, fileName: string, data: PredictionSet) {
    const roundDir = path.join(dir, roundName);
    mkdirSync(roundDir, { recursive: true });
    writeFileSync(path.join(roundDir, fileName), JSON.stringify(data), "utf-8");
  }

  it("returns null for an empty temp directory", () => {
    const dir = tempDir();
    expect(loadLatestPredictions(dir)).toBeNull();
  });

  it("picks the file with the latest generated_at, not the one alphabetically first", () => {
    const dir = tempDir();

    // "a_older" sorts before "z_newer" alphabetically, but z_newer has the later generated_at.
    const older: PredictionSet = {
      based_on_drwNo: 100,
      generated_at: "2026-01-01T00:00:00+09:00",
      option1: { predictions: [[1, 2, 3, 4, 5, 6]] },
      option2: null,
    };
    const newer: PredictionSet = {
      based_on_drwNo: 101,
      generated_at: "2026-06-01T00:00:00+09:00",
      option1: { predictions: [[7, 8, 9, 10, 11, 12]] },
      option2: null,
    };

    // Both in the same round dir; the alphabetically-FIRST filename holds the NEWER data,
    // proving selection is driven by generated_at, not filename order.
    writeFixture(dir, "round_101", "predictions_101_aaa_newer.json", newer);
    writeFixture(dir, "round_101", "predictions_101_zzz_older.json", older);

    const result = loadLatestPredictions(dir);
    expect(result).not.toBeNull();
    expect(result!.data.generated_at).toBe(newer.generated_at);
    expect(result!.data.based_on_drwNo).toBe(101);
  });

  it("picks the latest generated_at across different round directories, not by zero-padding-free round-number sort", () => {
    const dir = tempDir();

    // Reproduces the exact bug predict.py's comment warns about: "predictions_1_..." sorts
    // alphabetically AFTER "predictions_1242_..." because "9" > "1" as a string, even though
    // round 1242 is chronologically much later. round_9 here holds the newer generated_at.
    const olderRound1242: PredictionSet = {
      based_on_drwNo: 1241,
      generated_at: "2020-01-01T00:00:00+09:00",
      option1: { predictions: [[1, 2, 3, 4, 5, 6]] },
      option2: null,
    };
    const newerRound9: PredictionSet = {
      based_on_drwNo: 8,
      generated_at: "2026-06-01T00:00:00+09:00",
      option1: { predictions: [[7, 8, 9, 10, 11, 12]] },
      option2: null,
    };

    writeFixture(dir, "round_1242", "predictions_1242_20200101_000000.json", olderRound1242);
    writeFixture(dir, "round_9", "predictions_9_20260601_000000.json", newerRound9);

    const result = loadLatestPredictions(dir);
    expect(result).not.toBeNull();
    expect(result!.data.generated_at).toBe(newerRound9.generated_at);
    expect(result!.data.based_on_drwNo).toBe(8);
  });
});
