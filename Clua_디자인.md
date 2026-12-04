# Clua_디자인 — 브랜치 색상/타이포 시스템

> 2026-11-25 기준. `design.html`의 토큰을 기록한 것. Svelte로 갈아탈 때 이 값을 그대로 이식한다.

## 색상 토큰

### 라이트 모드 (기본)
| 역할 | 변수 | 값 |
|---|---|---|
| 배경 | `--paper` | `#f6f4ef` |
| 표면(카드) | `--surface` | `#ffffff` |
| 본문 | `--ink` | `#1c1917` |
| 본문 본문 | `--ink-2` | `#44403c` |
| 보조 텍스트 | `--muted` | `#78716a` |
| 보조 더 연하게 | `--muted-2` | `#a8a29e` |
| 선/보더 | `--line` | `#e6e1d8` |
| 연선 | `--line-soft` | `#ece8e0` |
| 사이드바 | `--sidebar` | `#171412` |
| 사이드바 보조 | `--sidebar-muted` | `#8a827a` |
| 포인트(액센트) | `--accent` | `#c2410c` (hover `#9a3412`, `--accent-soft` `#ffedd5`, `--accent-soft-btn` `#fdf3ea`) |
| 하늘(링크/브랜치) | `--sky` | `#0369a1` / soft `#e0f2fe` / border `#bae6fd` |
| 코드 배경 | `--code-bg` | `#efece5` (border `#e3ddd2`, text `#7c2d12`) |
| 인용 블록 | `--blockquote-bg` | `#fdf1e7` (text `#5f3a1d`, who `#a16207`) |
| 표 헤더 | `--table-head-bg` | `#f1ede6` |
| 코드 블록(pre) | `--pre-bg` | `#201b17` (border `#322b24`) |
| 검색 선택 | `--selected-bg` | `#fdf6ef` |
| 스크롤바 | `--scroll-thumb` | `rgba(0,0,0,.18)` |

### 다크 모드 (토글, localStorage 저장)
| 역할 | 변수 | 값 |
|---|---|---|
| 배경 | `--paper` | `#16130f` |
| 표면(카드) | `--surface` | `#211c16` |
| 본문 | `--ink` | `#ece7e0` |
| 본문 본문 | `--ink-2` | `#d6cfc5` |
| 보조 텍스트 | `--muted` | `#9a8f84` |
| 보조 더 연하게 | `--muted-2` | `#6e655c` |
| 선/보더 | `--line` | `#2d2822` |
| 연선 | `--line-soft` | `#262119` |
| 사이드바 | `--sidebar` | `#0d0a08` |
| 사이드바 보조 | `--sidebar-muted` | `#7d756c` |
| 포인트(액센트) | `--accent` | `#fb923c` (hover `#fdba74`, `--accent-soft` `rgba(251,146,60,.16)`, `--accent-soft-btn` `rgba(251,146,60,.12)`) |
| 하늘(링크/브랜치) | `--sky` | `#7dd3fc` / soft `rgba(125,211,252,.13)` / border `rgba(125,211,252,.28)` |
| 코드 배경 | `--code-bg` | `#262019` (border `#382e23`, text `#fdba74`) |
| 인용 블록 | `--blockquote-bg` | `rgba(251,146,60,.08)` (text `#ddd3c6`, who `#fdba74`) |
| 표 헤더 | `--table-head-bg` | `#262019` |
| 코드 블록(pre) | `--pre-bg` | `#0f0c09` (border `#262019`) |
| 검색 선택 | `--selected-bg` | `rgba(251,146,60,.08)` |
| 스크롤바 | `--scroll-thumb` | `rgba(255,255,255,.18)` |

> 세로 사이드바는 라이트/다크 모두 어두운 톤 유지 (`#171412` / `#0d0a08`).

## 타이포그래피
- 본문/UI: **Maplestory Light** (`font-weight: 300`) — `fonts/MapleStory-Light.woff2`
- 제목/강조: **Maplestory Bold** (`font-weight: 700`) — `fonts/MapleStory-Bold.woff2`
- 코드: `JetBrains Mono` 계열 (`ui-monospace` fallback)
- 폰트 원본: `MIYA 프로젝트 원본 .ttf (Light, Bold)`
- 변환: `fontTools` + `brotli`로 .ttf → .woff2 변환 (전체 글리프 유지, FFTM 테이블 드롭 — 웹폰트 용도엔 무관)
- 폰트 로드: `@font-face` → `font-display: swap`

## 구조 토큰
- 사이드바: 310px (고정, 좌측)
- 본문 그리드: 최대폭 1080px (1fr + 목차 240px, 기본 48px 갭)
- h1: 36px / h2: 21px (Maplestory Bold)
- 본문: 15.5px / line-height 1.85 / `word-break: keep-all`
- 인포박스: 본문 흐름 안 플로트 (width 232px)
- 우측 목차: sticky, 좌측 보더 2px 활성 인디케이터
- 검색 오버레이: 중앙 cmdk형 (max-width 620px)
- 새 문서 시트: 우측 슬라이드 (420px)
