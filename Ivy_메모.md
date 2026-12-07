## 라이브 투게더 버그 수정 (2026-12-04) — 근본 원인
### SSE 스트림 끊김 (ERR_INCOMPLETE_CHUNKED_ENCODING)
- 원인: keepalive 25s > Bun serve 기본 idleTimeout 10s → 커넥션 10초 시점에 죽음
- 수정: keepalive 5s + `serve()`에 `idleTimeout: 120`
### 편집 링 사라짐 / 인디케이터 깜빡임
- 원인 A: `loadAll()`이 docs/me/stats을 매번 새 객체로 할당 → derived CurrentDoc/doc prop 변경 → presence `$effect` 재실행 → cleanup(stopPresence) → WS 끊김+재연결 → server joinPresence가 editing=false로 초기화 → 링 사라짐
- 수정: `loadAll()`에서 JSON 비교로 동일하면 기존 객체/배열 참조 유지 (docs/me/stats) + effect는 `store.me?.id` 안정적 키 사용 (`lastUserId`)
- 증상: 저장 후 doc 변경 → admin 페이지 effect 재실행 → stopPresence → 새 WS → 서버 close 핸들러가 새 연결의 엔트리를 지움 (old ws close가 new ws open 이후에 발생)
- 수정: 서버 `leave`/`close` 핸들러에서 `presenceClients.get(key).ws !== ws`이면 스킵 (교체된 연결은 소유권 유지)
- 확인: 저장 → both pages 2명 유지 ✓ 25s+ 안정 ✓
### 백그라운드 탭 presence 정리
- 증상: admin 탭이 백그라운드 → ping 스로틀(1분 단위) → 30초 prune 기준 초과로 entry 삭제 (페이지 7에만 표시)
- 수정: STALE_MS 30s → 90s (close 이벤트는 즉시 처리 — prune은 안전망 역할)
## 라이브 투게더 실시간 렌더 (2026-12-04) — 배너 사각지대
- 증상: typing 이벤트는 전송되어 있었지만 `.typing-banner`가 `{:else if editing}` 분기에 있어 읽기 모드(다른 사람)에서 렌더링 안 됨 — 배너가 사실상 죽은 코드
- 수정: 배너를 읽기 분기로 이동 + 라이브 미리보기 (`.live-preview`, accent 좌측 보더) — 다른 사람이 입력 중일 때 그 사람의 초안을 실시간 렌더 — 3초 멈춤 후 정적 본문 복귀
- 확인: 두 페이지 2명 유지 + 배너/라이브 본문 ✓ / console 0건 ✓
## 네트워크 개선 (2026-12-04)
- 폰트/정적파일 캐시: /fonts/* 가 `no-cache` + ETag/Last-Modified 없이 매번 전체 재다운로드 (250KB×2) — 수정: serveDist에 ETag (mtime+size, W/"…") 추가 → 304 재검증 — 검증: 두 번째 요청 304 ✓
- SSE 이벤트 버스트: 매 SSE(docs/groups/users/stats)마다 3개 요청(docs/me/stats) 즉시 발사 — 수정: 300ms 디바운스 (scheduleLoadAll) — 적용 지점: emitSSEEvent + SSE onerror + visibilitychange 복귀
## 실사용 트래픽/연결 점검 (2026-12-04)
- 오늘 3,555 요청 / ~19.7MB — 평소 수준 (루프백 + 외부 IP 4건 — 개인 식별자 마스킹)
- 링버퍼 (최근 200건) 에러 0건 — ETag 304 (JS/폰트) 정상, SSE 200 유지
- 유일한 에러 클래스 — 게스트 WS 404 — 수정: /api/ws 핸드셰이크 400(docId 불량)/401(게스트) — 401 브라우저 콘솔에 "HTTP Authentication failed" — 서명 불필요 로직 제거 대신 명확한 401 반환
- SSE 끊김 — 오늘~내일: keepalive 5s + idleTimeout 120 — ERR_INCOMPLETE_CHUNKED_ENCODING 0건 ✓
## 렌더링 정리 (2026-12-04)
- 모바일 탑바 혼잡 — 홈/검색 아이콘(모바일 전용)이 ≤480px에서 숨김 (드로어가 홈/검색/내비 제공) — 시도전 crumb 폭 29px → 수정 후 읽을 수 있는 폭
- 제목 행 — h1이 ≤900px에서 flex:1 1 100% → flex:1 1 auto — 제목과 reading-btn 한 줄 배치
- 검증: 390px — 탑바 클리어(☰ + crumb 표기 가능 + sun + 포크하기 + 새 문서) / 제목 행 정렬 ✓ / 1280px 데스크톱 깨지지 않음 ✓ / 라이트 테마 확인 ✓
- 데이터 아티팩트: `//` 제목 문서 1건 (루트, 30 views, 4일 전) — 사용자 확인 필요
## 각주/TOC [[link]] 렌더링 수정 (2026-12-04)
- 수정: toc $derived에서 displayHeading() 헬퍼 추가 — [[link|text]] → text, [text](url) → text, ![alt](url) → alt, *_` 제거 — TOC 표시용 평문 추출 — slugify는 원본 텍스트 기준 유지 (anchor id 일치)
- 확인: 데스크톱/모바일 칩 목차 모두 "5.1 MIYA" 렌더링 ✓ / anchor href 일치 ✓ / 본문 헤딩/각주 링크/팝업은 기존에 정상 처리
## 추가 raw 마크다운 표면 점검 (2026-12-04)
- 검색 스니펫이 본문을 원시 마크다운으로 표시 ("## 개요") — stripMarkdown() 헬퍼 (이미지→alt, [[link|text]]→text, [text](url)→text, [^n] 제거, 제목/리스트/인용 마커 제거) — 검증: "스펙" 검색 시 스니펫 깨끗 ✓ — 패치노트/홈/피드백/history/공지/사이드바 전부 깨끗 ✓
## 목차/각주/모바일 overflow 수정 (2026-12-04)
- 목차 헤딩이 [[link]]와 [*각주*] 원본을 그대로 표시 — toc 추출을 preprocessInlineFootnotes 사용으로 통일 + displayHeading [^fnN] 제거 — 엔더 (?)[...] → "4.3 엔더 (?)" + href #엔더-fn12 (실제 id 일치) ✓
- 모바일 우측 스크롤 — .doc-body word-break keep-all → overflow-wrap break-word + .doc-body * 캐스케이드 — 검증: 390px scrollWidth 358=clientWidth ✓ / 한글 런 줄바꿈 ✓
## UX 수정 (2026-12-04)
- 편집 요청 거절 시 토스트 (doc-toast, 4초 자동 소멸, scrim 수락 일관화) — 검증: 양쪽 페이지 모달 → 거절 → 요청자 토스트 ✓
- 라이브 투게더 해킹 점검 — (1) 클라이언트 userName 신뢰 문제 — typing/edit_request/edit_response 브로드캐스트에서 session name 사용으로 대체 (클라이언트 <script>/<b> 값 무시), (2) typing text 무제한 → 64KB 상한, (3) typing flood → 100ms 윈도우 제한, (4) WS 연결 무제한 → 사용자당 10개 캡 (초과 1008) — 검증: session name 브로드캐스트 ✓ / 20 이벤트 중 1-2건만 통과 ✓ / 100KB 이벤트 드롭 ✓ / 11번째 연결 닫힘 ✓ / 500 flood + 200 연결 서버 생존 ✓ / 전 오류 0건 ✓ — Clua_보안점검.md 기록
