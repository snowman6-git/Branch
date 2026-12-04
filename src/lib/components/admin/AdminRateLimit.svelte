<script lang="ts">
  import AdminHead from './AdminHead.svelte';
  import StateMessage from '../StateMessage.svelte';
  import { fetchRateLimits, updateRateLimits, type RateLimitConfig } from '../../store.svelte';

  let rateLimits = $state<RateLimitConfig>({
    windowSec: 60,
    categories: { signup: 5, login: 10, dbWrite: 30, dbRead: 120, default: 200 },
  });
  let excludedIps = $state<string[]>([]);
  let rateLimitsLoading = $state(false);
  let rateLimitsError = $state('');
  let rateLimitsDirty = $state(false);
  let rateLimitsSaving = $state(false);
  let rateLimitsSaved = $state(false);

  async function loadRateLimits() {
    rateLimitsLoading = true;
    rateLimitsError = '';
    try {
      const result = await fetchRateLimits();
      rateLimits = result.config;
      excludedIps = result.excludedIps;
      rateLimitsDirty = false;
    } catch (e) {
      rateLimitsError = e instanceof Error ? e.message : '레이트리밋 불러오기 실패';
    } finally {
      rateLimitsLoading = false;
    }
  }

  function onRateLimitChange(field: 'windowSec' | 'signup' | 'login' | 'dbWrite' | 'dbRead' | 'default', value: number) {
    if (!Number.isFinite(value) || value <= 0) return;
    if (field === 'windowSec') {
      rateLimits.windowSec = Math.max(1, Math.min(3600, Math.floor(value)));
    } else {
      rateLimits.categories[field] = Math.max(1, Math.min(1000, Math.floor(value)));
    }
    rateLimitsDirty = true;
    rateLimitsSaved = false;
  }

  async function saveRateLimits() {
    if (rateLimitsSaving) return;
    rateLimitsSaving = true;
    rateLimitsError = '';
    try {
      const result = await updateRateLimits({ windowSec: rateLimits.windowSec, categories: rateLimits.categories });
      rateLimits = result.config;
      excludedIps = result.excludedIps;
      rateLimitsDirty = false;
      rateLimitsSaved = true;
      setTimeout(() => { rateLimitsSaved = false; }, 2500);
    } catch (e) {
      rateLimitsError = e instanceof Error ? e.message : '레이트리밋 저장에 실패했어요.';
    } finally {
      rateLimitsSaving = false;
    }
  }

  $effect(() => {
    void loadRateLimits();
  });
</script>

<AdminHead title="레이트리밋" subtitle="카테고리별 요청 제한">
<section class="ratelimit-section" aria-label="레이트리밋 관리">
  <div class="ratelimit-head">
    <span class="ratelimit-title">레이트리밋</span>
    <span class="ratelimit-window">현재 제한 ({rateLimits.windowSec}초 윈도우)</span>
  </div>

  {#if rateLimitsError}
    <StateMessage kind="error" text={rateLimitsError} />
  {/if}

  {#if rateLimitsLoading}
    <StateMessage text="불러오는 중…" />
  {:else}
    <div class="ratelimit-grid">
      <label class="ratelimit-field">
        <span class="ratelimit-label">윈도우 <small>초</small></span>
        <input type="number" min="1" max="3600" step="1" value={rateLimits.windowSec} onchange={(e) => onRateLimitChange('windowSec', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
      <label class="ratelimit-field">
        <span class="ratelimit-label">가입</span>
        <input type="number" min="1" max="1000" step="1" value={rateLimits.categories.signup} onchange={(e) => onRateLimitChange('signup', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
      <label class="ratelimit-field">
        <span class="ratelimit-label">로그인</span>
        <input type="number" min="1" max="1000" step="1" value={rateLimits.categories.login} onchange={(e) => onRateLimitChange('login', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
      <label class="ratelimit-field">
        <span class="ratelimit-label">DB 쓰기</span>
        <input type="number" min="1" max="1000" step="1" value={rateLimits.categories.dbWrite} onchange={(e) => onRateLimitChange('dbWrite', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
      <label class="ratelimit-field">
        <span class="ratelimit-label">DB 읽기</span>
        <input type="number" min="1" max="1000" step="1" value={rateLimits.categories.dbRead} onchange={(e) => onRateLimitChange('dbRead', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
      <label class="ratelimit-field">
        <span class="ratelimit-label">기본</span>
        <input type="number" min="1" max="1000" step="1" value={rateLimits.categories.default} onchange={(e) => onRateLimitChange('default', Number((e.currentTarget as HTMLInputElement).value))} />
      </label>
    </div>
    {#if excludedIps.length > 0}
      <div class="ratelimit-excluded" aria-label="예외 IP">
        <span class="ratelimit-excluded-label">레이트리밋 예외 IP</span>
        <div class="ratelimit-excluded-list">
          {#each excludedIps as ip (ip)}
            <code class="ratelimit-excluded-ip">{ip}</code>
          {/each}
        </div>
      </div>
    {/if}
    <p class="ratelimit-hint">같은 IP에서 윈도우 안에 카테고리별 최대 요청 수. DB 쓰기/읽기 외의 모든 요청은 기본 제한을 따릅니다.</p>
    <div class="ratelimit-foot">
      <button class="ratelimit-save" type="button" disabled={!rateLimitsDirty || rateLimitsSaving} onclick={saveRateLimits}>
        {rateLimitsSaving ? '저장 중…' : rateLimitsSaved ? '✓ 저장됨' : '저장'}
      </button>
    </div>
  {/if}
</section>
</AdminHead>
