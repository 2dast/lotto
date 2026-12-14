// 사전 고정용 결정론적 난수. 같은 시드면 항상 같은 번호가 나온다.

export type Rng = () => number;

// 시드 규칙: 회차 × 1000 + 안 번호 (1안=1, 2안=2).
export function seedFor(round: number, optionNo: number): number {
  return round * 1000 + optionNo;
}

// mulberry32. [0, 1) 균등 난수를 돌려준다.
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
