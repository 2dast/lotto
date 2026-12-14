// 누적 적중 개수를 완전 무작위(초기하분포) 기준선과 견주는 순수 함수들.
// 6/45에서 어떤 6개 조합이든 한 세트의 적중 개수는 평균 6×6/45 = 0.8, 표준편차 약 0.78이다.

import type { PredictionSet } from "../../content/loaders/predictions-loader";
import { countHits } from "./winning";
import type { Draw } from "./score";

export const EXPECTED_HITS = 0.8;
// 초기하분포 H(N=45, K=6, n=6)의 표준편차.
export const HIT_STDDEV = Math.sqrt(6 * (6 / 45) * (39 / 45) * (39 / 44));
// 세트당 평균 적중이 5% 높은 규칙을 다중검정 기준으로 구분하는 데 필요한 표본 수 (docs/analysis/2026-11-30-rules-backtest.md).
export const MIN_SETS_FOR_JUDGMENT = 3000;

export interface HitSummary {
  sets: number;
  meanHits: number;
  z: number | null;
  atLeast3: number;
  progress: number;
  judgeable: boolean;
}

export function summarizeHits(hits: number[]): HitSummary {
  const sets = hits.length;
  const meanHits = sets === 0 ? 0 : hits.reduce((a, b) => a + b, 0) / sets;
  return {
    sets,
    meanHits,
    z: sets === 0 ? null : (meanHits - EXPECTED_HITS) / (HIT_STDDEV / Math.sqrt(sets)),
    atLeast3: hits.filter((h) => h >= 3).length,
    progress: sets / MIN_SETS_FOR_JUDGMENT,
    judgeable: sets >= MIN_SETS_FOR_JUDGMENT,
  };
}

// 당첨번호가 나온 회차만 안별로 채점한다. 같은 회차에 파일이 여럿이면 generated_at이 가장 최근인 것만 쓴다.
export function collectHitsByOption(
  predictionSets: PredictionSet[],
  draws: Draw[],
): { option1: number[]; option2: number[] } {
  const latestByRound = new Map<number, PredictionSet>();
  for (const p of predictionSets) {
    const round = p.based_on_drwNo + 1;
    const current = latestByRound.get(round);
    if (!current || p.generated_at > current.generated_at) latestByRound.set(round, p);
  }

  const winningByRound = new Map(draws.map((d) => [d.drwNo, d.numbers]));
  const option1: number[] = [];
  const option2: number[] = [];
  for (const [round, p] of [...latestByRound].sort((a, b) => a[0] - b[0])) {
    const winning = winningByRound.get(round);
    if (!winning) continue;
    for (const combo of p.option1.predictions) option1.push(countHits(combo, winning));
    for (const combo of p.option2?.predictions ?? []) option2.push(countHits(combo, winning));
  }
  return { option1, option2 };
}

export function formatSummary(label: string, s: HitSummary): string {
  if (s.sets === 0) return `${label}: 표본 없음`;
  const z = s.z === null ? "-" : s.z.toFixed(2);
  const verdict = s.judgeable
    ? "|z|≥2.8이면 기준선과 다르다고 본다"
    : `판정 불가 (표본 ${s.sets}/${MIN_SETS_FOR_JUDGMENT}세트, ${(s.progress * 100).toFixed(1)}%)`;
  return (
    `${label}: ${s.sets}세트, 평균 적중 ${s.meanHits.toFixed(3)} (기준 ${EXPECTED_HITS.toFixed(3)}), ` +
    `z=${z}, 3개 이상 ${s.atLeast3}건 — ${verdict}`
  );
}
