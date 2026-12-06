<script lang="ts">
  import { GitFork, LoaderCircle, Check, X } from 'lucide-svelte';
  import { fade, fly } from 'svelte/transition';
  import { login, signup } from '../store.svelte';
  import { TERMS } from '../terms';

  let { modal = false, onClose = undefined, forceSignup = false }: { modal?: boolean; onClose?: () => void; forceSignup?: boolean } = $props();

  let mode = $state<'login' | 'signup'>(forceSignup ? 'signup' : 'login');
  $effect(() => {
    // 최초 설치/가입 — 강제로 회원가입 모드
    if (forceSignup) mode = 'signup';
  });
  let username = $state('');
  let name = $state('');
  let password = $state('');
  let error = $state('');
  let submitting = $state(false);
  let termsAccepted = $state(false);
  let termsOpen = $state(false);
  let keepLogin = $state(true);

  function switchMode(next: 'login' | 'signup') {
    if (mode === next) return;
    mode = next;
    error = '';
    password = '';
    termsAccepted = false;
    termsOpen = false;
  }

  async function submit() {
    error = '';
    if (mode === 'signup' && !termsAccepted) {
      error = '이용약관에 동의해 주세요.';
      return;
    }
    submitting = true;
    try {
      if (mode === 'signup') {
        await signup({ username: username.trim(), name: name.trim(), password, keep: keepLogin });
      } else {
        await login({ username: username.trim(), password, keep: keepLogin });
      }
    } catch (e) {
      error = e instanceof Error ? e.message : '요청에 실패했어요.';
    } finally {
      submitting = false;
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') void submit();
  }
</script>

<div class="auth-gate" class:modal={modal}>
  {#if modal}
    <button class="auth-scrim" type="button" aria-label="닫기" onclick={onClose}></button>
  {/if}
  <div class="auth-card" transition:fly={{ y: 12, duration: 280 }}>
    {#if modal}
      <button class="auth-modal-close" type="button" onclick={onClose} aria-label="닫기" title="닫기">
        <X size={14} strokeWidth={2.4}/>
      </button>
    {/if}
    <div class="auth-brand">
      <div class="auth-mark"><GitFork size={22} color="#fff" strokeWidth={2.2}/></div>
      <div class="auth-title">브랜치</div>
    </div>

    <div class="auth-tabs" role="tablist" aria-label="계정 전환">
      <button type="button" class:active={mode === 'login'} role="tab" aria-selected={mode === 'login'} onclick={() => switchMode('login')}>로그인</button>
      <button type="button" class:active={mode === 'signup'} role="tab" aria-selected={mode === 'signup'} onclick={() => switchMode('signup')}>회원가입</button>
    </div>

    <form class="auth-form" onkeydown={onKeydown} onsubmit={(e) => { e.preventDefault(); void submit(); }}>
      <label class="auth-field">
        <span class="auth-label">아이디</span>
        <input
          type="text"
          lang="en"
          inputmode="latin"
          bind:value={username}
          placeholder="아이디"
          autocomplete="username"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          class="username-input"
          required
        />
      </label>
      {#if mode === 'signup'}
        <label class="auth-field">
          <span class="auth-label">닉네임</span>
          <input
            type="text"
            bind:value={name}
            placeholder="닉네임"
            autocomplete="name"
            required
          />
        </label>
      {/if}
      <label class="auth-field">
        <span class="auth-label">비밀번호</span>
        <input
          type="password"
          bind:value={password}
          placeholder={mode === 'signup' ? '4자 이상' : '비밀번호'}
          autocomplete={mode === 'signup' ? 'new-password' : 'current-password'}
          required
        />
      </label>

      {#if mode === 'signup'}
        <label class="terms-check" class:checked={termsAccepted}>
          <input
            type="checkbox"
            checked={termsAccepted}
            onchange={(e) => { termsAccepted = (e.currentTarget as HTMLInputElement).checked; if (termsAccepted) error = ''; }}
          />
          <span class="terms-check-box" aria-hidden="true">{#if termsAccepted}<Check size={11} strokeWidth={3}/>{/if}</span>
          <span class="terms-check-text">
            <button type="button" onclick={(e) => { e.preventDefault(); termsOpen = !termsOpen; }}>이용약관</button>에 동의합니다
          </span>
        </label>
        {#if termsOpen}
          <div class="terms-body" transition:fade={{ duration: 180 }}>
            <p class="terms-updated">약관 최종 수정 {TERMS.updated}</p>
            {#each TERMS.sections as section (section.heading)}
              <h4>{section.heading}</h4>
              {#each section.paragraphs as p, i (i)}
                <p>{p}</p>
              {/each}
            {/each}
          </div>
        {/if}
      {/if}

      <label class="keep-check" class:checked={keepLogin}>
        <input
          type="checkbox"
          checked={keepLogin}
          onchange={(e) => { keepLogin = (e.currentTarget as HTMLInputElement).checked; }}
        />
        <span class="keep-check-box" aria-hidden="true">{#if keepLogin}<Check size={11} strokeWidth={3}/>{/if}</span>
        <span>로그인 유지</span>
      </label>

      {#if error}
        <p class="auth-error" role="alert">{error}</p>
      {/if}

      <button class="auth-submit" type="submit" disabled={submitting}>
        {#if submitting}<LoaderCircle size={15} class="spin" strokeWidth={2.4}/>{/if}
        {mode === 'signup' ? '가입하고 시작하기' : '로그인'}
      </button>
    </form>

    <div class="auth-divider"><span>또는</span></div>

    <button class="auth-google" type="button" disabled title="구글 소셜로그인은 준비 중이에요" aria-label="구글로 로그인 (준비 중)">
      <span class="google-text"><strong>G</strong><span>구글로 로그인</span></span>
    </button>

  </div>
</div>
