// 저장된 예측(predictions/)을 당첨번호와 대조해 안별 누적 적중을 무작위 기준선(0.800)과 비교해 콘솔에 출력한다.
// 실행: npm run report:baseline

import { readFileSync } from "node:fs";
import path from "node:path";
import { listAllPredictions } from "../src/content/loaders/predictions-loader";
import { collectHitsByOption, formatSummary, summarizeHits } from "../src/lib/lotto/baseline";
import type { Draw } from "../src/lib/lotto/score";

// npm 스크립트는 astro-app/에서 실행되므로 저장소 루트는 한 단계 위다.
const root = path.resolve(process.cwd(), "..");
const draws = JSON.parse(readFileSync(path.join(root, "data/draws.json"), "utf-8")) as Draw[];
const predictionSets = listAllPredictions(path.join(root, "predictions")).map((p) => p.data);

const { option1, option2 } = collectHitsByOption(predictionSets, draws);

console.log("누적 적중 vs 무작위 기준선 (초기하분포, 조합당 평균 0.800)");
console.log(formatSummary("1안", summarizeHits(option1)));
console.log(formatSummary("2안", summarizeHits(option2)));
