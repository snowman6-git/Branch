// 테마 플래시 방지 — 본문 렌더 전 테마 적용
try {
  const t = localStorage.getItem('branch-theme') || 'dark';
  document.documentElement.style.background = t === 'dark' ? '#16130f' : '#f6f4ef';
  if (t === 'dark') document.documentElement.dataset.theme = 'dark';
} catch {}
