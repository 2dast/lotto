// 사전 고정(pre-commit)용 입력 스냅샷. 시드가 같아도 룰이나 당첨 데이터가 바뀌면 같은 번호가 재현되지 않으므로,
// 생성에 쓴 입력의 해시를 예측 JSON에 함께 남겨 "같은 입력이었는지"를 나중에 확인할 수 있게 한다.

import { createHash } from "node:crypto";
import type { Draw } from "./score";

export function hashText(text: string): string {
  return createHash("sha256").update(text, "utf-8").digest("hex");
}

// 회차와 당첨번호만 해시한다 (정정되면 달라지고, 날짜 같은 부가 필드는 영향 없음).
export function hashDraws(draws: Draw[]): string {
  const canonical = [...draws]
    .sort((a, b) => a.drwNo - b.drwNo)
    .map((d) => `${d.drwNo}:${d.numbers.join(",")}`)
    .join("\n");
  return hashText(canonical);
}
