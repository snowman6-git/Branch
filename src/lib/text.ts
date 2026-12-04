// Zalgo 감지 — 조합 기호가 너무 많은 텍스트 (예: "T̵̶̤̯̦̰e̵̴̮̭̹s̷̴̖̼̰t̶̳̰a̴̳̺̭̫̟̜̪̰")
// 한글/영문은 조합 기호가 거의 없으니 사실상 이 체크는 Zalgo만 막는다.
export function hasZalgo(text: string): boolean {
  if (!text) return false;
  let combining = 0;
  let total = 0;
  for (const ch of text) {
    total++;
    if (/\p{M}/u.test(ch)) combining++;
  }
  if (total === 0) return false;
  // 30% 이상이 조합 기호면 Zalgo로 판정
  return combining / total > 0.3;
}

// 조합 기호 제거 (normalize + NFD 분리 후 발음/기호 코드 제거) — 필요하면 정규화용
export function stripZalgo(text: string): string {
  return text.normalize('NFC').replace(/\p{M}/gu, '');
}
