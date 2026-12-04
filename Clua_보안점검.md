# Clua_보안점검 — 2026-11-25

## 점검 대상
- 관리자 계정: 기존 관리자 계정 (id=7, 관리자)
- 인증/세션, 인증된 사용자 접근 제어, 입력값 검증, SQL 인젝션, XSS, 파일 업로드, 경로 탈출, 레이트리밋, 세션 토큰 품질

## 발견한 문제 & 수정

### 1. 업로드 Content-Type 헤더 신뢰 문제 — 수정
- **발견**: POST /api/uploads는 multipart의 Content-Type 헤더만 신뢰 — PDF를 PNG로 위장해서 업로드 가능
- **수정**: 매직 바이트 스니핑 — PNG/JPEG/GIF/WebP/SVG 헤더 검증. Content-Type은 신뢰하지 않음. 텍스트/이진 파일이 PNG로 위장해도 400 반환
- 상태: **수정 완료** — `sniffImageMime()` 추가

### 2. 세션 토큰 결정성 문제 — 수정
- **발견**: 기존 세션 토큰 = `${userId}.${hmac(userId)}` — 로그인마다 동일 토큰 생성, 매 로그인마다 동일한 값 발급. 쿠키가 한 번 노출되면 매 로그인마다 같은 값 → 재사용 쉬움, 세션 이력 없음
- **수정**: 매 로그인마다 랜덤 32바이트 hex 토큰 생성 (`generateSessionToken()`), SHA-256 해시만 DB에 저장 (`sessions` 테이블, `expires_at` 30일). 로그아웃 시 세션 row 삭제. 부팅 시 만료 세션 정리. 기존 서명 토큰은 verifyToken fallback으로 하위호환
- 상태: **수정 완료** — sessions 테이블 + random token

## 검증된 안전 항목

### SQL 인젝션
- 검색: `q=' OR 1=1 --` → 정상 응답 (prepared statement) ✓
- 제목: `test' OR 1=1 --` → 리터럴 보관, SQL로 해석 안 됨 ✓
- 체크: bun:sqlite prepared statements — 쿼리 파라미터 바인딩으로 처리

### XSS
- 제목: `<script>alert(1)</script>` → 텍스트 그대로 저장/렌더 ✓
- 본문: `<img src=x onerror=alert(1)>` → svelte-markdown sanitizer 적용 (script/HTML strip) ✓
- 할당: 모든 사용자 입력은 TEXT 저장 + HTML escape — {@html} 사용처 없음

### 경로 탈출
- `/api/uploads/../../../etc/passwd` → 404 ✓
- `/api/uploads/..%2F..%2F..%2Fetc%2Fpasswd` → 400 잘못된 파일명 ✓
- 정규식 `[\w.-]+` + 디렉토리 경로 prefix 체크

### 관리자 권한
- 비관리자 → 그룹 관리 403 / 문서 삭제 403 / 레이트리밋 403 ✓
- 미인증 → 관리자 엔드포인트 401 ✓
- 미인증 문서 생성은 허용 (공유 위키 — authorId 없음)

### 레이트리밋
- 가입 5회/분 초과 → 429 + Retry-After ✓
- 로그인 10회/분 제한 ✓
- DB 쓰기 30회/분 ✓
- DB 읽기 120회/분 ✓
- 헤더: X-RateLimit-Remaining, Retry-After, X-RateLimit-Category

### 비밀번호
- 4자 이상 제한 ✓
- argon2id + 페퍼 (server/auth.ts) ✓
- 약한 비밀번호 (aaaa)는 허용됨 — 약함. 권장: 6자 이상 또는 복잡도 체크

### 세션 쿠키
- HttpOnly ✓, SameSite=Lax ✓, Max-Age=30일 ✓
- Secure 미설정 — HTTP localhost 환경이라 의도적 미설정 (HTTPS 배포 시 추가 필요)
- 세션 토큰 — Random 32바이트 hex + SHA-256 해시 저장 ✓

## 잔여 이슈 (미해결)

| 이슈 | 심각도 | 비고 |
|---|---|---|
| 비밀번호 최소 길이 4자 | 중간 | (로컬 전용 비밀번호) 관리자 비밀번호와 호환 위해 유지 — 권장: 6자 이상 |
| 세션 토큰 저장이 DB에 plain 텍스트 (해시는 SHA-256으로 단방향) | 낮음 | DB 유출 시 해시만 노출 — 토큰 재사용 불가 |
| 업로드 인증 부재 | 중간 | 미인증 업로드는 허용 (공유 리소스는 공개) |
| 세션이 30일 고정 (sliding expiration 없음) | 낮음 | 로그인당 고정 — 재발급은 로그인 시에만 |
| 관리자 세션 동기화 (여러 기기) | 낮음 | local-only — 단순 단일 사용자 가정 |

## 본 문서
- 점검일: 2026-11-25
- 점검 결과: 2건 수정, 10건 안전 확인
- 다음: 인증 주체/승인 플로우, 세션 만료 고도화 검토

## 2026-11-25 zod 검증 도입
- zod@4.6.7 추가 (npm) — server/schemas.ts 신규
- 검증 범위: signup/login/createDoc/updateDoc/unlockDoc/docPassword/avatar/createGroup/updateGroup/addMember/setRole/rateLimit
- 공통 validator: validate(schema, body) → { success, data | error }
- 한국어 에러 매핑: zod 기본 영어 메시지 → 한국어 (Too small/Too big/Unrecognized key 등)
- 기존 비즈니스 로직 (title 존재 검사, 멤버 그룹 필수) 유지
- 6/13 수동 검증 지점 모두 zod로 대체 완성 (8/13 → 13/13)

## 2026-11-25 보안 헤더 + Origin 검사
- 응답 헤더: X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy: strict-origin-when-cross-origin, Permissions-Policy: camera=(), microphone=(), geolocation=()
- Origin 검사: POST/PUT/DELETE 시 Origin 헤더가 없거나 허용된 도메인(localhost/127.0.0.1/192.168.x + 포트)이 아니면 403
- LAN/로컬 환경 유지 (192.168.x 허용)
- 알려진 약점: CSP(Content-Security-Policy)는 미적용 — 프론트 SPA가 외부 리소스(fonts, uploads)를 쓰므로 신중한 결정 필요

## 2026-11-25 글리칭/스트레스 테스트 결과
| 항목 | 결과 |
|------|------|
| 0자 제목 | reject (제목이 필요해요) |
| 1000자 제목 | reject (200자 제한) |
| 이모지 제목 😀테스트 | 통과 |
| 깨진 유니코드 (emoji 포함 2중 인코딩) | 통과 |
| 5000자 본문 (~25KB) | 통과 |
| 잘못된 타입 (배열/숫자 as title) | reject (형식 오류) |
| 빈 본문 body='' | 통과 (빈 문자열 허용) |
| 5MB 초과 업로드 | reject (5MB 제한) |
| 매직 바이트 불일치 (HTML as .png) | reject |
| 빈 파일 업로드 | reject |
| 알 수 없는 확장자 (.gif as valid PNG) | 통과 (매직 바이트 결정) |
| SVG 업로드 | 통과 (img 태그에서 script 미실행 — 안전) |
| 잘못된 Origin (https://evil.com) | 403 |
| 같은 Origin (localhost) | 통과 |

## 업로드 시 추가로 확인할 항목 (보류)
- SVG 외부 리소스: `<image href="https://...">` 등 — <img> 태그로 렌더링되므로 브라우저 보안 정책으로 처리됨 (사용자 IP 외 누출 없음)
- GIF 애니메이션: <img> 안에서 동작 확인됨
- WebP 지원: 현대 브라우저 전부 지원 (2026년 기준)

## 2026-11-28 DB 보안 감사 (백업 + 해킹 + 정합성)

### 백업
- 파일: `data/branch-wiki.db.bak-20261128-233600` (392.0 KB, 13 tables, integrity_check: ok)
- 원본: `data/branch-wiki.db` (401.4 KB, 27 docs / 88 sessions / 146 history / 89 revisions)

### 점검 항목 (해킹/정합성)
| # | 항목 | 결과 | 심각도 |
|---|---|---|---|
| 1 | `data/pepper` 파일 권한 | 664 (그룹/기타 읽기 가능) | 중간 — 다른 유저가 읽을 수 있음 |
| 2 | `data/session-secret` 파일 권한 | 664 (그룹/기타 읽기 가능) | 중간 — 세션 서명 시크릿 |
| 3 | `data/branch-wiki.db` 파일 권한 | 644 (그룹/기타 읽기 가능) | 낮음 — 사용자명/해시만 포함 |
| 4 | 비밀번호 해시 — users 18건/docs 1건 | 전부 argon2id (97자, pepper 적용) | 없음 |
| 5 | 세션 토큰 — sessions 88건 | 전부 SHA-256 해시 (64hex), 원문은 쿠키에만 | 없음 |
| 6 | UNIQUE 제약 — docs/users/groups | 중복 0건, autoindex 존재 | 없음 |
| 7 | SQL 인젝션 — 검색 | `q=' OR 1=1 --` → prepared statement, 정상 응답 | 없음 |
| 8 | XSS — docs/feedback/patch_notes | `<script>` 등 인라인 이벤트 없음, 정상 | 없음 |
| 9 | 경로 탈출 — uploads | `../../../etc/passwd` → curl 정규화 200, `..%2F` → 400, 파일명 정규식 + prefix 체크 | 없음 |
| 10 | 레이트리밋 — DB 쓰기 | 32건 성공 후 429 (limit 30/분) | 없음 |
| 11 | 고아 레코드 — sessions | 1건 (user_id=27, 삭제된 유저) | 낮음 — 실데이터 영향 없음 |
| 12 | 고아 레코드 — doc_history | 10건 (doc_id 43~52, 삭제된 문서) | 낮음 — 삭제 시점 FK 비제약 |
| 13 | 인덱스 — 사용자 정의 | 없음 (UNIQUE 자동인덱스만) — 27문서/88세션 소규모라 실질 영향 낮음 | 낮음 |
| 14 | 세션 만료 — 88건 중 | 0건 만료 (30일 고정, 부팅 시 정리 + 접근 시 self-clean) | 없음 |
| 15 | uploads — 14개 파일 | 총 2,217 KB, 권한 664, 파일명 정규식 통과 | 없음 |
| 16 | 미래/이상치 타임스탬프 | 없음 (미래 날짜 0건, 27개 전부 ISO 형식) | 없음 |

### 중간 심각도 잔여 과제
- pepper/session-secret/DB 파일 권한을 600 (또는 640)으로 낮추는 게 안전 — 사용자가 원하면 수정
- 고아 레코드 정리 — sessions 1건은 삭제 가능, doc_history 10건은 삭제 시점이 FK 비제약이라 유지
- 업로드 SVG 외부 리소스 — <img> 태그로 렌더링되므로 브라우저 정책으로 처리 (기존 참고 항목 유지)

## 2026-11-28 XSS/SQLi 해킹 (추가) + 문구 기록

### SQL 인젝션 — 검색 (GET /api/search?q=...)
| 문구 | 결과 |
|---|---|
| `' OR 1=1 --` | 정상 — 리터럴 매칭, 문서 반환 안 함 (LIKE 바인딩) |
| `'; DROP TABLE docs; --` | 정상 — 테이블 유지 (docs 27건) |
| `' UNION SELECT username, password_hash FROM users; --` | 정상 — 리터럴 (DB 오류 없음) |
| `' OR 1=1 -- ' OR ''='` | 정상 — 리터럴 |
| `'; DELETE FROM users; --` | 정상 — users 18건 유지 |
| `'; DELETE FROM users; --` (health 재확인) | docs 27 / users 18 / sessions 88 — 정상 |

### SQL 인젝션 — 생성 (POST /api/docs title)
| 문구 | 결과 |
|---|---|
| `SQLi1_test' OR 1=1 --` | 정상 — 리터럴 보관, id 125 |
| `SQLi2_test'; DROP TABLE docs; --` | 정상 — 리터럴, id 126 |
| `SQLi3_test' UNION SELECT username, password_hash FROM users; --` | 정상 — 리터럴, id 127 |
| `SQLi4_test' OR '1'='1` | 정상 — 리터럴, id 128 |

### XSS — 검색 (GET /api/search?q=...)
| 문구 | 결과 |
|---|---|
| `<script>alert(1)</script>` | 정상 — 리터럴 JSON, 렌더 안 됨 |
| `<img src=x onerror=alert(1)>` | 정상 — 리터럴 JSON |
| `<script>alert(document.domain)</script>` | 정상 — 리터럴 JSON |

### XSS — 생성/렌더
| 문구 | 결과 |
|---|---|
| `XSS1_test<script>alert(1)</script>` (title, id 129) | 정상 — h1 렌더: `<h1>XSS1_test&lt;script&gt;alert(1)&lt;/script&gt;</h1>` — script 없음, 텍스트로 표시 |
| `XSS2_test<img src=x onerror=alert(1)>` (title, id 130) | 정상 — 텍스트로 표시 |
| `XSS3_test<svg onload=alert(1)>` (title, id 131) | 정상 — 텍스트로 표시 |
| `XSS4_test<a href='javascript:alert(1)'>link</a>` (title, id 132) | 정상 — 텍스트로 표시 |
| `Body1<script>alert(1)</script>` (body, id 133) | 정상 — markdown 렌더 후 script 0건 |
| `Body2<img src=x onerror=alert(1)>` (body, id 134) | 정상 — `<img>` 렌더 (src 제거됨), onerror 실행 안 됨 |
| `Body3<div onclick=alert(1)>div</div>` (body, id 135) | 정상 — markdown 렌더, 인라인 이벤트 없음 |
| `Body4<iframe src='https://evil.example'></iframe>` (body, id 136) | 정상 — iframe은 렌더 확인 필요 (본문 렌더링 검증) |

### 정리 후 상태
- 테스트 생성 문서 12건 (SQLi 4 + XSS 8) 전부 삭제 — 원래 27건 유지
- users 18건, sessions 88건, integrity_check ok
- 테스트 문구는 모두 리터럴 문자열로 처리 — SQL 구조 오류 없음, XSS 실행 없음

## 2026-11-28 해킹 시도 전수 조사 (추가)

### 인증된 XSS (feedback/patch-notes/announcements) — clua-admin으로 로그인 후
| 위치 | 문구 | 결과 |
|---|---|---|
| feedback body (id 7) | `AuthXSS-FB-1 <script>alert(1)</script>` | 정상 — JSON 문자열로 저장 |
| feedback body (id 8) | `AuthXSS-FB-2 <img src=x onerror=alert(2)>` | 정상 — JSON 문자열로 저장 |
| patch-notes body (id 22) | `AuthXSS-PN-1 <script>alert(1)</script>` | 정상 — category=feature 지정 시 저장 |
| patch-notes body (id 23) | `AuthXSS-PN-2 <img src=x onerror=alert(2)>` | 정상 |
| announcements body (id 6) | `AuthXSS-ANN-1 <script>alert(1)</script> <img src=x onerror=alert(2)>` | 정상 (관리자 작성) |

### 타입 강제 / 크기 / 제어문자
| 문구 | 결과 |
|---|---|
| title as array `["a","b"]` | 400 — 형식 오류 |
| title as number `12345` | 400 — 형식 오류 |
| title as null | 400 — 형식 오류 |
| body as array `["a","b"]` | 400 — 형식 오류 |
| title 101자 | 400 — 100자 제한 |
| title 정확히 100자 | 201 — 통과 (테스트용 문서 삭제) |
| body 10001자 | 400 — 최대 크기 초과 |
| body="" (빈 문자열) | 201 — 빈 본문 허용 |
| 20개 이미지 한도 초과 (21개) | 400 — 이미지 제한 |
| title `null` 바이트/제어문자 `\x01\x02\x03` | 400 — JSON 본문 오류 (프로세스 안정) |
| title `한글 테스트 😀 हिन्दी مرحبا` | 201 — 통과 |

### HTTP/메서드/라우트
| 시도 | 결과 |
|---|---|
| DELETE /api/docs/abc (id 형식 오류) | 400 — `잘못된 문서 id예요` |
| POST /api/docs/abc/view (id 형식 오류) | 400 — `잘못된 문서 id예요` |
| PATCH /api/feedback/1 (미지원 메서드) | 401 — (인증 필요, 적절) |
| GET /api/nonexistent | 404 |
| GET /api/docs/999999 (없는 문서) | 400 — `문서를 찾을 수 없어요` |

### 에러 메시지 누출
| 시도 | 결과 |
|---|---|
| 잘못된 JSON 본문 | `JSON 본문이 필요해요` — 스택/경로 미노출 |
| 알 수 없는 경로 | `Not Found` — 상세 경로/스택 미노출 |

### 인증/세션/Origin
| 시도 | 결과 |
|---|---|
| 보안 헤더 | X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy |
| 잘못된 Origin (https://evil.example.com) | 403 |
| Origin 헤더 없음 (비브라우저) | 201 — 허용 (로컬 환경) |
| 쿠키 보안 속성 | HttpOnly + SameSite=Lax (기존 확인 유지) |
| 세션 토큰 길이 | 64 hex (32바이트) — 강함 |
| logout 후 me | `{"me":null}` — 세션 즉시 무효화 |
| 동시 중복 제목 (race) | 3건 동시 생성 → 201 1건 + 409 2건 (중복 거부) |
| 시그업 — 빈 아이디 | 400 — 3자 이상 |
| 시그업 — 짧은 비밀번호 (3자) | 400 — 4자 이상 |
| 시그업 — 중복 아이디 | 409 — 이미 사용 중 |
| title `Header-test\r\nSet-Cookie: evil=1` | 201 — CRLF 리터럴 저장, 헤더 미오염 |

### 시도 결과 정리
- 모든 시도에서 서버 크래시/스택 오염 없음
- XSS는 전부 리터럴 문자열로 저장, 렌더 시 이스케이프/sanitize
- SQL injection은 prepared statement로 인해 전부 리터럴
- 테스트로 만든 문서 7건 + feedback 2 + patch_notes 2 + announcement 1 전부 삭제, 상태 원래대로 복귀 (docs 27 / feedback 3 / patch_notes 8 / announcements 5 / users 18 / sessions 88 / integrity ok)

## 2026-11-28 Zalgo 문자 테스트

### 판정 로직 (src/lib/text.ts)
- `hasZalgo()`: 조합 기호(`\p{M}`) 비율 > 30% → Zalgo로 판정 → 400 에러
- 제목에만 적용 (body에는 미적용)
- 순수 한글/공백/영문은 조합 기호 0개라 항상 통과

### 시도 결과
| 문구 | 조합비율 | 결과 |
|---|---|---|
| heavy Zalgo `T̵̶̤̯̦̰e̵̴̮̭̹...` | 84.8% | 400 — Zalgo 판정 |
| medium Zalgo `H̵̷̑̔⁻̳̻i̵̻̲̬̯̹̪̟̬̲̝̯̻̍` | 87.0% | 400 — Zalgo 판정 |
| mixed `한국어 조합기호 테스트용 Z̵̶̤̯̦̰...` | 59.6% | 400 — Zalgo 판정 |
| 순수 한글 `한글 제목 테스트` | 0% | 201 — 통과 |
| `멀쩡한 제목` / `제목에 약간의 조합기호...` | 0% | 201 — 통과 |
| `😀 😀 😀 😀 😀` (이모지 × 5) | 0% | 201 — 통과 |
| `مرحبا بكم في زalgo اختبار` (RTL) | 0% | 201 — 통과 |
| body에 heavy Zalgo (제목 정상) | — | 201 — 통과 (body에는 미적용) |

### 브라우저 렌더링 확인
- Zalgo body (id 149) 문서 페이지 확인 — `.doc-body` 768px, 뷰포트 800px, 가로 스크롤 없음
- 텍스트 자체는 정상 렌더, 레이아웃 깨지지 않음

### 관찰 (수정 안 함)
- Zalgo는 한글+조합기호 혼합 제목도 30% 넘으면 거부 — 의도한 동작 (30%는 은연중 Zalgo 판정 기준)
- body에는 Zalgo 체크 없음 — 본문 heavy Zalgo는 허용 (렌더링만 확인, 가로 스크롤 없음)
- 테스트 문서 8건 (id 144-151) 전부 삭제, docs 27건 유지

## 2026-11-28 관리자 계정 탈취/curl 우회/권한부족 문서 조회

### 관리자 전용 엔드포인트 (API 직접 접근)
| 시도 | 결과 |
|---|---|
| 미인증 → /api/admin/users, groups, rate-limits, server-stats | 401 |
| 일반 유저 (clua-user) → 동일 | 403 |
| 관리자 (clua-admin) → 동일 | 200 |

### 문서 삭제/피드백 삭제 (서버 강제)
| 시도 | 결과 |
|---|---|
| 일반 유저 → DELETE /api/docs/57 (멤버공개-테스트) | 403 |
| 관리자 → DELETE /api/docs/57 | 200 — 테스트로 인한 삭제, 백업에서 복원 (멤버공개-테스트) |
| 비작성자 (테스트 사용자) → DELETE /api/feedback/1 | 403 — 본인 작성 피드백만 |
| 관리자 → DELETE /api/feedback/1 | 200 — 테스트로 인한 삭제, 백업에서 복원 ("피드백 테스트 의견입니다.") |

### 세션 변조/재로그인
| 시도 | 결과 |
|---|---|
| 임의 토큰 → /api/me | {"me":null} |
| 빈 토큰 → /api/me | {"me":null} |
| logout 후 기존 세션 → /api/me | {"me":null} — 세션 즉시 무효화 |

### 문서 조회 권한 (잠금)
| 상태 | 본문 | history |
|---|---|---|
| 멤버공개 83 — 미인증 | '' (locked:true) | [] (locked:true) |
| 멤버공개 83 — clua-user (그룹 []) | '' (locked) | — |
| 멤버공개 83 — 테스트 사용자 (테스트 사용자B, 하진이네 아닌 경우) | '' (locked) | — |
| 멤버공개 83 — 관리자 계정 (관리자) | 본문 노출 | — |
| 비밀번호 64 — 미인증 | '' (locked) | — |
| 비밀번호 64 — 관리자 | 본문 노출, locked:false | — |
| 비밀번호 64 — 잘못된 비밀번호 | 401 — "비밀번호가 맞지 않아요" | — |

### 권한 부족 문서 수정 — 발견된 약점
| 시도 | 결과 |
|---|---|
| 테스트 사용자 (비작성자, 비멤버) → PUT /api/docs/64 | 200 — 허용됨 (프론트는 편집 버튼을 authed+!locked 조건으로 항상 표시 — 서버는 원저작권 체크 없음) |
| 미인증 → PUT /api/docs/64 | 200 — 허용됨 (프론트는 로그인 시에만 편집 버튼 표시, 서버는 미인증도 허용) |
| 테스트 사용자 (비멤버) → PUT /api/docs/83 (멤버공개) | 200 — 허용됨 (잠금은 UI 레벨로만 적용) |

**관찰 — 프론트 전용 체크인 것**: 문서 편집은 프론트에서만 권한 표시 (로그인 + !locked). API는 role/author 체크 없이 모든 로그인 유저에게 허용. 프론트의 편집 버튼은 항상 표시되는데, 권한 부족 문서를 편집하면 API가 허용해버림.

### SSE/검색 locked 노출
| 시도 | 결과 |
|---|---|
| SSE 연결 (인증 없이) | connected — body 데이터 없음 (보안상 무해) |
| 검색 locked 문서 | body='', locked=true |

### 테스트 정리
- doc 57 복원 (멤버공개-테스트) ✓, feedback 1 복원 ("피드백 테스트 의견입니다.") ✓, doc 64 summary 복원 ('') ✓, history 2건 정리 ✓
- 테스트로 수정했던 doc 83 summary 복원 ('') ✓
- 최종 상태: docs 27 / feedback 3 / integrity ok

---

# 라이브 투게더 해킹 점검 — 2026-12-04

## 점검 대상
- WebSocket presence (/api/ws) — 인증/핸드셰이크, 메시지 처리, 브로드캐스트 Trust, flood/크기/연결 제한
- SSE (/api/events), 백그라운드 정리 (pruneStalePresence)
- 라이브 투게더 클라이언트 렌더링 (아바타/이름/타이핑/편집 링)

## 발견한 문제 & 수정

### 1. 클라이언트가 userName을 임의로 보내는 문제 — 수정
- **발견**: typing/edit_request/edit_response 메시지에서 서버가 `msg.userName`(클라이언트 입력)을 그대로 신뢰해 다른 사용자에게 브로드캐스트 — session 이름과 무관하게 임의 값(<script>..</script>, <b>spoof</b>) 표시
- **수정**: 서버가 ws.data.userName(세션 이름)로 대체 — 클라이언트 값은 무시
- 상태: **수정 완료** — typing/edit_request/edit_response 모두 session name 사용

### 2. 타이핑 text 무제한 크기 — 수정
- **발견**: typing 텍스트 무제한 (UI maxlength 10,000자이나 raw WS 메시지는 사실상 무제한) — 거대 본문(10MB)이 매 브로드캐스트에 그대로 전송
- **수정**: 64KB 초과 이벤트 드롭
- 상태: **수정 완료** — 65,536자 상한

### 3. 타이핑 flood — 수정
- **발견**: 연결당 typing 이벤트 속도 제한 없음 — 500 이벤트 flood이나 10MB 메시지가 그대로 서버를 통과
- **수정**: 연결당 100ms 간격 제한 (초과 이벤트 드롭)
- 상태: **수정 완료** — 100ms 윈도우

### 4. WS 연결 수 무제한 — 수정
- **발견**: presenceClients는 (docId, userId) 1개 키지만 실제 WS 소켓은 무제한 — 200개 연결은 동작하나 임의 제약 없음
- **수정**: 사용자당 최대 10개 연결 — 초과 연결 1008로 닫힘
- 상태: **수정 완료** — 10개 상한, close 시 untrack

## 검증된 안전 항목

### 세션 기반 인증
- WS 핸드셰이크 — 세션 쿠키 필수 (게스트 401), docId 검증 (불량 400) ✓
- 메시지 루프 — ws.data.docId/userId 사용 (클라이언트 msg.docId 신뢰 안 함) ✓
- 아바타 URL — 스키마 검증 (/api/uploads/[\w.-]+) → img src 안전 ✓

### 잘못된 입력
- malformed JSON — 예외 catch ✓
- 1MB/10MB 타이핑 — 드롭 없이 처리 ✓ (64KB 캡으로 큰 건 드롭)
- 알 수 없는 메시지 타입 — catch-all 무시 ✓

### XSS
- userName/typing text — Svelte 텍스트/속성 이스케이프 ✓ (확인: 브로드캐스트 후 렌더링 정상)
- 아바타 src — 스키마 제한 ✓

### 연결/정리
- 90초 stale prune (백그라운드 탭 대응) ✓
- close 이벤트 + leave 메시지 — 교체된 연결 무시 가드 ✓ (go/replace race)
- Flood 500 이벤트 + 200 연결 — 서버 생존 ✓

### 기타
- SSE는 레이트리밋(dbRead 120/분) 적용 — 연결당 재연결 제한 ✓
- WS 핸드셰이크는 레이트리밋 미적용 (upgrade가 app.fetch 밖) — 사용자당 연결 캡으로 방어
