// Walk-forward 검증: 각 회차 직전까지의 데이터만으로 운영과 같은 방식(시드·선별 포함)으로 예측을 만들고
// 그 회차의 당첨번호로 채점한다. 미래 데이터는 쓰지 않는다.
// 실행: npm run walk-forward -- [--from 300] [--step 1] [--candidates 2000]
// 운영 기본 후보 수(20,000)는 느리므로 여기서는 기본 2,000개를 쓴다.

import { readFileSync } from "node:fs";
import path from "node:path";
import { generateOption } from "../src/content/loaders/predictions-loader";
import { formatSummary, summarizeHits } from "../src/lib/lotto/baseline";
import { countHits } from "../src/lib/lotto/winning";
import type { Draw } from "../src/lib/lotto/score";

function numberArg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
}

const from = numberArg("from", 300);
const step = numberArg("step", 1);
const candidates = numberArg("candidates", 2000);

// npm 스크립트는 astro-app/에서 실행되므로 저장소 루트는 한 단계 위다.
const root = path.resolve(process.cwd(), "..");
const draws = (JSON.parse(readFileSync(path.join(root, "data/draws.json"), "utf-8")) as Draw[]).sort(
  (a, b) => a.drwNo - b.drwNo,
);

const options = [
  { label: "1안", rulesPath: path.join(root, "RULES.md"), optionNo: 1, hits: [] as number[] },
  { label: "2안", rulesPath: path.join(root, "RULES_2.md"), optionNo: 2, hits: [] as number[] },
];

let rounds = 0;
for (const target of draws.filter((d) => d.drwNo >= from).filter((_, i) => i % step === 0)) {
  const past = draws.filter((d) => d.drwNo < target.drwNo);
  for (const o of options) {
    const result = generateOption(o.rulesPath, past, o.optionNo, candidates);
    if (result === null) continue;
    for (const combo of result.predictions) o.hits.push(countHits(combo, target.numbers));
  }
  rounds += 1;
}

console.log(`Walk-forward: ${from}회~${draws[draws.length - 1].drwNo}회, ${rounds}회차 (step ${step}, 후보 ${candidates}개)`);
for (const o of options) console.log(formatSummary(o.label, summarizeHits(o.hits)));
