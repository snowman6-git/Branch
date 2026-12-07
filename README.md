<p align="center">
  <img src="public/icon.svg" alt="브랜치" width="96" height="96" />
</p>

<h1 align="center">브랜치 (Branch)</h1>

<p align="center">
  마크다운 기반 위키 + GitHub 스타일 포크/상위문서 구조
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white" alt="Svelte 5" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5" />
  <img src="https://img.shields.io/badge/Bun-1-000000?logo=bun&logoColor=white" alt="Bun" />
  <img src="https://img.shields.io/badge/Hono-4-000000?logo=hono&logoColor=white" alt="Hono 4" />
  <img src="https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white" alt="SQLite 3" />
</p>

<p align="center">
  <a href="https://github.com/snowman6-git/Branch-wiki"><img src="https://img.shields.io/badge/GitHub-snowman6--git-181717?logo=github&logoColor=white" alt="GitHub" /></a>
</p>

---

> 해당 프로젝트는 로컬 LLM모델인 Inkling2-mini의 실사용 벤치마크입니다.
> 이 문구를 제외한 모든것이 해당 모델로 작성되었으며, 보안을 장담하진않습니다.
> 로컬모델의 발전기록 및 공유목적으로 작성되었습니다.

## 기능

- 마크다운 문서 (제목, 본문, 요약, 태그)
- 상위문서 구조 (루트 → 브랜치)
- 검색 (문서명, 본문, 태그, 상위문서)
- 문서 생성, 편집, 삭제, 포크
- 라이브 투게더 (WebSocket presence, 커서 표시)
- 각주, 코드 하이라이팅, 이미지 블록
- 라이트/다크 모드
- 관리자 대시보드 (서버 통계, 가입 승인, 레이트리밋, 그룹 관리)
- 패치노트, 피드백, 알림
- 튜토리얼 문서

## 스크린샷

### 가입 신청 토스트

<img src="public/screenshots/signup-pending.png" alt="가입 신청 토스트" width="100%" />

### 관리자 — 가입 승인

<img src="public/screenshots/admin-pending.png" alt="관리자 가입 승인" width="100%" />

### 피드백

<img src="public/screenshots/feedback.png" alt="피드백" width="100%" />

### 패치노트

<img src="public/screenshots/patchnotes.png" alt="패치노트" width="100%" />

### 환영합니다 문서

<img src="public/screenshots/welcome.png" alt="환영합니다 문서" width="100%" />

## 스택

- **Frontend**: Svelte 5 + Vite + TypeScript
- **Backend**: Hono + Bun (SQLite)
- **Markdown**: @humanspeak/svelte-markdown
- **Code Highlight**: @tanstack/highlight
- **Icons**: lucide-svelte
- **Validation**: Zod

## 구조

```
├── src/                    # 프론트엔드 (Svelte)
│   ├── App.svelte          # 루트 컴포넌트
│   ├── lib/
│   │   ├── components/     # UI 컴포넌트
│   │   ├── store/          # 상태 관리 (Svelte 5 runes)
│   │   ├── styles/         # CSS 토큰/레이아웃/컴포넌트
│   │   └── utils.ts        # 유틸리티
│   └── main.ts             # 엔트리
├── server/                 # 백엔드 (Hono + Bun)
│   ├── index.ts            # 서버 엔트리
│   ├── db/                 # SQLite 데이터베이스
│   └── routes/             # API 라우트
├── public/                 # 정적 파일
├── test/                   # 테스트 (bun test)
└── design.html             # 디자인 시안
```

## 실행

```bash
# 개발 서버
bun run dev

# 백엔드 서버 (포트 3001)
bun run server

# 빌드
bun run build

# 테스트
bun test
```

## 라이선스

자세한 라이선스 정보는 [LICENSE](LICENSE)를 참조하세요.

- **프로젝트 코드**: 별도 라이선스 지정 전까지 모든 권리 보유
- **폰트** (MapleStory): ㈜넥슨코리아 — 무료 사용 가능, 출처 표기 권장
- **아이콘 SVG**: 자체 제작
- **lucide-svelte**: ISC License
- **기타 의존성**: MIT License

## 에셋

- `public/icon.svg` — 브랜드 로고 (자체 제작)
- `public/fonts/MapleStory-*.woff2` — MapleStory 서체 (㈜넥슨코리아)
- `public/apple-touch-icon.png` — 앱 아이콘 (자체 제작)
