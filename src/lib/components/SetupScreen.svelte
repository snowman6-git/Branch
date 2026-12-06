<script lang="ts">
  // 최초 설치 설정 화면 — 전체 레이아웃: 사이드바(진행단계) + 본문(단계별 폼)
  // 1단계: 관리자 계정 생성 (아이디/닉네임/비밀번호)
  // 2단계: 서비스 설정 (첫 문서/그룹/약관/공지/테마)
  import { GitFork, LoaderCircle, Check, Moon, Sun, ChevronRight, ChevronLeft, X, ZoomIn } from 'lucide-svelte';
  import { fade, scale } from 'svelte/transition';
  import { fly } from 'svelte/transition';
  import { signup, setMeTheme, createDoc, createAnnouncement } from '../store.svelte';
  import { createGroup } from '../store.svelte';
  import { TERMS } from '../terms';
  import Dropdown from './Dropdown.svelte';

  let step = $state(1);
  let username = $state('');
  let name = $state('');
  let password = $state('');
  let firstDocMode = $state<'template' | 'skip'>('template');
  let groupMode = $state<'none' | 'add'>('none');
  let groupName = $state('');
  let termsText = $state(TERMS.sections.map((s) => `${s.heading}\n${s.paragraphs.join('\n')}`).join('\n\n'));
  let announcementText = $state('Branch에 오신걸 환영합니다');
  let theme = $state<'light' | 'dark'>(
    (localStorage.getItem('branch-theme') as 'light' | 'dark') || 'dark'
  );
  let error = $state('');
  let submitting = $state(false);
  let termsAccepted = $state(false);
  let termsOpen = $state(false);

  $effect(() => {
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : '';
    try { localStorage.setItem('branch-theme', theme); } catch {}
  });

  const usernameTrimmed = $derived(username.trim());
  const nameTrimmed = $derived(name.trim());

  const usernameValid = $derived(/^[a-z0-9_-]{3,24}$/.test(usernameTrimmed));
  const usernameError = $derived(
    !usernameTrimmed ? '아이디를 입력해 주세요.' : !usernameValid ? '아이디는 3-24자 영문/숫자/_/- 만 가능해요.' : ''
  );
  const nameError = $derived(!nameTrimmed ? '닉네임을 입력해 주세요.' : '');
  const passwordError = $derived(password.length < 4 ? '비밀번호는 4자 이상이어야 해요.' : '');
  const groupNameError = $derived(
    groupMode === 'add' && !groupName.trim() ? '그룹명을 입력해 주세요.' : ''
  );
  const announcementError = $derived(!announcementText.trim() ? '공지를 입력해 주세요.' : '');

  const canNext = $derived(
    step === 1
      ? !usernameError && !nameError && !passwordError
      : !groupNameError && !announcementError && termsAccepted
  );

  function validateStep1(): string {
    return usernameError || nameError || passwordError || '';
  }

  function next() {
    error = '';
    if (step === 1) {
      const err = validateStep1();
      if (err) { error = err; return; }
      step = 2;
      return;
    }
    void finalSubmit();
  }

  function back() {
    error = '';
    step = 1;
  }

  const welcomeDocBody = `# 환영합니다

브랜치에 오신 것을 환영합니다 — 마크다운으로 글을 쓰고, 나무처럼 문서를 뻗어 나가세요.

## 이 앱이 뭔지

브랜치는 마크다운 기반 문서 위키입니다. 문서를 **트리**로 관리해요.

- **루트** — 문서 나무의 뿌리 (최상위 문서)
- **브랜치** — 상위 문서에서 파생된 가지

각 문서는 목록에 '상위문서 / 제목' 형식으로 표시되고, 문서 상단의 상위문서 표시를 눌러 한 단계씩 조상으로 이동할 수 있어요.

![홈화면 스크린샷](/tutorial-home.png)

전체 기능과 문법은 [[/doc/브랜치 튜토리얼|브랜치 튜토리얼]] 문서에서 확인할 수 있습니다.

## 라이브 투게더

브랜치는 WebSocket으로 사람들이 같은 문서를 동시에 보는 **라이브 투게더**를 제공해요.

- **presence 인디케이터** — 문서 상단에 현재 보고 있는 사람들의 아바타와 "N명 보고 있어요" 표시
- **가상 커서** — 다른 사람이 입력 중이면 입력 위치에 가상 커서가 나타나요
- **편집 요청** — 다른 사람이 편집 중이면 편집 권한을 요청해서 승인될 때까지 대기해요
- **편집 중 표시** — 편집 중인 사람의 아바타 테두리를 강조해서 보여 줍니다[* 라이브 투게더는 로그인한 사용자만 표시돼요. 게스트는 인디케이터에 나타나지 않아요]

## 설정 가능한 것

프로필 메뉴에서 이 앱을 나만의 환경으로 맞출 수 있어요.

- **테마** — 라이트/다크 전환
- **기본 공개 설정** — 공개 / 비밀번호 공개 / 멤버 공개
- **기본 그룹** — 새 문서를 멤버 공개로 만들 때 쓰는 그룹[* 그룹은 관리자 계정이 만들 수 있어요]
- **대표 그룹** — 프로필에 대표 그룹 배지 표시
- **프로필 사진** — 아바타 크롭 후 업로드
- **계정** — 이름과 닉네임, 로그아웃

알림과 언어는 현재 표시 전용 설정이라 바꿀 수 없어요.`;

  async function finalSubmit() {
    error = '';
    if (!termsAccepted) {
      error = '이용약관에 동의해 주세요.';
      return;
    }
    if (groupMode === 'add' && !groupName.trim()) {
      error = '그룹명을 입력해 주세요.';
      return;
    }
    if (!announcementText.trim()) {
      error = '공지를 입력해 주세요.';
      return;
    }
    submitting = true;
    try {
      await signup({ username: usernameTrimmed, name: nameTrimmed, password, keep: true });
      try {
        await setMeTheme(theme);
      } catch { /* ignore */ }
      if (groupMode === 'add') {
        try {
          await createGroup(groupName.trim());
        } catch { /* ignore */ }
      }
      if (firstDocMode !== 'skip') {
        try {
          await createDoc({
            title: '환영합니다',
            body: welcomeDocBody,
            type: '루트',
            visibility: 'public',
          });
        } catch { /* ignore */ }
      }
      try {
        await createAnnouncement(announcementText.trim());
      } catch { /* ignore */ }
    } catch (e) {
      error = e instanceof Error ? e.message : '요청에 실패했어요.';
      submitting = false;
      return;
    }
    submitting = false;
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !submitting) {
      e.preventDefault();
      if (step === 1) {
        const err = validateStep1();
        if (!err) next();
        else error = err;
      } else if (step === 2) void finalSubmit();
    }
  }

  const docModeOptions = [
    { value: 'template', label: '환영' },
    { value: 'skip', label: '없음' },
  ];
  const groupModeOptions = [
    { value: 'none', label: '없음 (나중에 추가)' },
    { value: 'add', label: '추가' },
  ];

  const steps = [
    { n: 1, title: '관리자 계정', desc: '첫 관리자 계정' },
    { n: 2, title: '서비스 설정', desc: '첫 문서/그룹/공지/약관/테마' },
  ];
</script>

<div class="setup-shell" transition:fly={{ y: 12, duration: 280 }}>
  <aside class="setup-sidebar" aria-label="진행 단계">
    <div class="setup-brand">
      <div class="setup-mark"><GitFork size={20} color="#fff" strokeWidth={2.2}/></div>
      <div class="setup-brand-text">
        <span class="setup-brand-name">브랜치</span>
        <span class="setup-brand-sub">초기 설정</span>
      </div>
    </div>

    <nav class="setup-steps" aria-label="설정 단계">
      {#each steps as s, i (s.n)}
        <div class="setup-step" class:active={step === s.n} class:done={step > s.n}>
          <div class="setup-step-rail" aria-hidden="true">
            <span class="setup-step-dot">
              {#if step > s.n}<Check size={13} strokeWidth={3}/>{:else}{s.n}{/if}
            </span>
            {#if i < steps.length - 1}
              <span class="setup-step-line" class:done={step > s.n}></span>
            {/if}
          </div>
          <div class="setup-step-body">
            <span class="setup-step-title">{s.title}</span>
            <span class="setup-step-desc">{s.desc}</span>
          </div>
        </div>
      {/each}
    </nav>

    <div class="setup-sidebar-footer">
      <span class="setup-sidebar-hint">두 단계를 마치면 브랜치를 시작할 수 있어요.</span>
    </div>
  </aside>

  <main class="setup-main">
    {#if step === 1}
      <div class="setup-content" class:wide={false}>
        <p class="setup-welcome">브랜치를 시작합니다.</p>
        <p class="setup-hint">첫 관리자 계정을 만드세요.</p>

        <form class="auth-form" onkeydown={onKeydown} onsubmit={(e) => { e.preventDefault(); next(); }}>
          <label class="auth-field">
            <span class="auth-label">아이디</span>
            <input
              type="text"
              lang="en"
              inputmode="latin"
              bind:value={username}
              placeholder="영문/숫자/_/-"
              autocomplete="username"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              class="username-input"
              required
            />
            {#if usernameError}
              <span class="auth-field-error" role="alert">{usernameError}</span>
            {/if}
          </label>
          <label class="auth-field">
            <span class="auth-label">닉네임</span>
            <input
              type="text"
              bind:value={name}
              placeholder="이름"
              autocomplete="name"
              required
            />
            {#if nameError}
              <span class="auth-field-error" role="alert">{nameError}</span>
            {/if}
          </label>
          <label class="auth-field">
            <span class="auth-label">비밀번호</span>
            <input
              type="password"
              bind:value={password}
              placeholder="4자 이상"
              autocomplete="new-password"
              required
            />
            {#if passwordError}
              <span class="auth-field-error" role="alert">{passwordError}</span>
            {/if}
          </label>

          <button class="auth-submit" type="submit" disabled={!canNext || submitting}>
            다음 <ChevronRight size={15} strokeWidth={2.4}/>
          </button>
        </form>

        {#if error}
          <p class="auth-error" role="alert">{error}</p>
        {/if}
      </div>
    {:else}
      <div class="setup-content" class:wide={true}>
        <p class="setup-welcome">서비스 설정</p>
        <p class="setup-hint">첫 문서/그룹/약관/공지/테마를 정하세요.</p>

        <form class="auth-form" onkeydown={onKeydown} onsubmit={(e) => { e.preventDefault(); void finalSubmit(); }}>
          <div class="setup-section">
            <span class="auth-label">첫 문서 생성</span>
            <Dropdown
              options={docModeOptions}
              bind:value={firstDocMode}
              search={false}
              ariaLabel="첫 문서 생성 방식"
            />
          </div>

          <div class="setup-section">
            <span class="auth-label">그룹 추가</span>
            <Dropdown
              options={groupModeOptions}
              bind:value={groupMode}
              search={false}
              ariaLabel="그룹 추가 여부"
            />
            {#if groupMode === 'add'}
              <input
                type="text"
                bind:value={groupName}
                placeholder="그룹명"
                aria-label="그룹명"
              />
              {#if groupNameError}
                <span class="auth-field-error" role="alert">{groupNameError}</span>
              {/if}
            {/if}
          </div>

          <div class="setup-section">
            <span class="auth-label">공지</span>
            <input
              type="text"
              bind:value={announcementText}
              placeholder="공지 내용"
              aria-label="공지 내용"
            />
            {#if announcementError}
              <span class="auth-field-error" role="alert">{announcementError}</span>
            {/if}
          </div>

          <div class="setup-theme" role="radiogroup" aria-label="테마 선택">
            <span class="auth-label">테마</span>
            <div class="setup-theme-row">
              <button
                type="button"
                class:active={theme === 'light'}
                role="radio"
                aria-checked={theme === 'light'}
                onclick={() => { theme = 'light'; }}
              >
                <Sun size={14} strokeWidth={2.2}/> 라이트
              </button>
              <button
                type="button"
                class:active={theme === 'dark'}
                role="radio"
                aria-checked={theme === 'dark'}
                onclick={() => { theme = 'dark'; }}
              >
                <Moon size={14} strokeWidth={2.2}/> 다크
              </button>
            </div>
          </div>

          <div class="setup-terms">
            <div class="setup-terms-head">
              <span class="auth-label">이용약관</span>
              <button class="setup-terms-view" type="button" onclick={() => termsOpen = true} aria-label="이용약관 자세히 보기">
                <ZoomIn size={13} strokeWidth={2.2}/> 자세히 보기
              </button>
            </div>
            <textarea
              class="setup-terms-input"
              bind:value={termsText}
              rows="3"
              aria-label="이용약관"
            ></textarea>
          </div>

          <label class="terms-check" class:checked={termsAccepted}>
            <input
              type="checkbox"
              checked={termsAccepted}
              onchange={(e) => { termsAccepted = (e.currentTarget as HTMLInputElement).checked; if (termsAccepted) error = ''; }}
            />
            <span class="terms-check-box" aria-hidden="true">{#if termsAccepted}<Check size={11} strokeWidth={3}/>{/if}</span>
            <span class="terms-check-text">이용약관에 동의합니다</span>
          </label>

          {#if error}
            <p class="auth-error" role="alert">{error}</p>
          {/if}

          <div class="setup-step2-actions">
            <button class="setup-back-btn" type="button" onclick={back} aria-label="이전 단계">
              <ChevronLeft size={15} strokeWidth={2.4}/>
              이전
            </button>
            <button class="auth-submit" type="submit" disabled={!canNext || submitting}>
              {#if submitting}<LoaderCircle size={15} class="spin" strokeWidth={2.4}/>{/if}
              시작하기
            </button>
          </div>
        </form>
      </div>
    {/if}
  </main>

  {#if termsOpen}
    <button class="setup-terms-modal-scrim" type="button" aria-label="닫기" transition:fade={{ duration: 180 }} onclick={() => termsOpen = false}></button>
    <div class="setup-terms-modal" role="dialog" aria-modal="true" aria-labelledby="setup-terms-modal-title" transition:scale={{ duration: 200, start: 0.94, opacity: 0 }}>
      <button class="setup-terms-modal-close" type="button" aria-label="닫기" onclick={() => termsOpen = false}><X size={16} strokeWidth={2.4}/></button>
      <h2 class="setup-terms-modal-title" id="setup-terms-modal-title">이용약관</h2>
      <div class="setup-terms-modal-body">{termsText}</div>
      <button class="auth-submit" type="button" onclick={() => termsOpen = false}>닫기</button>
    </div>
  {/if}
</div>
