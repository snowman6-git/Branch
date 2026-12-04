<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { X, Globe, Lock, Users, Check } from 'lucide-svelte';
  import Badge from './Badge.svelte';
  import GroupPicker from './GroupPicker.svelte';
  import Dropdown from './Dropdown.svelte';
  import { store, fetchGroups } from '../store.svelte';
  import { hasZalgo } from '../text';

  const DOCS = $derived(store.docs);

  let {
    open,
    mode,
    origin,
    isDocView,
    currentTitle,
    onClose,
    onCreated,
  }: {
    open: boolean;
    mode: 'new' | 'fork';
    origin: string;
    isDocView: boolean;
    currentTitle: string;
    onClose: () => void;
    onCreated?: (draft: { title: string; visibility: 'public' | 'password' | 'members'; password?: string; groups?: Array<{ id: number; name: string }>; parent: string | null; type?: '포크' }) => void;
  } = $props();

  let title = $state('');
  let parent = $state('');
  let visibility = $state<'public' | 'password' | 'members'>('public');
  let password = $state('');
  let selectedGroups = $state<number[]>([]);
  let groups = $state<Array<{ id: number; name: string }>>([]);
  let error = $state('');

  // 멤버공개는 본인이 가입한 그룹만 선택 가능 — 관리자는 무관하게 전체 그룹 선택 가능
  const isAdmin = $derived(store.me?.role === '관리자');
  const myGroups = $derived(isAdmin ? groups : (store.me?.groups ?? []));
  let creating = $state(false);
  let duplicate = $state<string | null>(null);
  let titleInput: HTMLInputElement | undefined = $state();

  // 열릴 때만 기본값 초기화 — 사용자가 바꾸면 그대로 유지 (같은 세션 안에서는 재초기화 안 함)
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) {
      error = '';
      duplicate = null;
      creating = false;
      // 계정 기본값 적용 — 새 문서 생성 시점에만 (이미 생성된 문서는 그대로)
      const defaultVisibility = store.me?.default_visibility ?? 'public';
      visibility = defaultVisibility;
      password = '';
      selectedGroups = [];
      void fetchGroups().then((g) => {
        groups = g;
      }).catch(() => { groups = []; });
      // 멤버공개 기본값 — 계정 기본 그룹 자동 선택
      if (defaultVisibility === 'members') {
        selectedGroups = (store.me?.default_groups ?? []).map((g) => g.id);
      }
      if (mode === 'fork') {
        title = (origin || currentTitle) + ' (포크)';
        parent = '';
      } else {
        title = '';
        parent = isDocView ? currentTitle : '';
      }
    }
    wasOpen = open;
  });

  const isFork = $derived(mode === 'fork');
  const previewType = $derived(isFork ? '포크' : parent === '' ? '루트' : '브랜치');
  const previewParent = $derived(isFork ? (origin || currentTitle) : parent);

  async function handleCreate() {
    const trimmed = title.trim();
    if (!trimmed) { error = '제목을 입력해 주세요.'; return; }
    if (hasZalgo(trimmed)) {
      error = '이 제목은 조합 기호가 너무 많아요 (Zalgo?) — 깨끗한 제목을 입력해 주세요.';
      return;
    }
    if (visibility === 'password' && (!password.trim() || password.trim().length < 4)) {
      error = '비밀번호 문서는 4자 이상 비밀번호가 필요해요.';
      return;
    }
    if (visibility === 'members' && selectedGroups.length === 0) {
      error = '멤버 공개는 그룹을 최소 1개 선택해야 해요.';
      return;
    }
    if (visibility === 'members') {
      const allowed = new Set(myGroups.map((g) => g.id));
      if (selectedGroups.some((id) => !allowed.has(id))) {
        error = '소속된 그룹만 선택할 수 있어요.';
        return;
      }
    }
    error = '';
    duplicate = null;
    // 같은 제목의 문서가 이미 있으면 — 브랜치로 분기할지 물어본다
    const existing = DOCS.find((d) => d.title === trimmed);
    if (existing) { duplicate = trimmed; return; }
    // draft 생성 — DB 저장은 사용자가 편집기를 저장할 때
    const groupsFull = visibility === 'members'
      ? selectedGroups.map((id) => groups.find((g) => g.id === id)).filter((g): g is { id: number; name: string } => !!g)
      : undefined;
    onCreated?.({
      title: trimmed,
      visibility,
      password: visibility === 'password' ? password.trim() : undefined,
      groups: groupsFull,
      parent: isFork ? (origin || currentTitle) : (parent || null),
      type: isFork ? '포크' : undefined,
    });
  }

  // 중복 제목 — 같은 제목의 기존 문서를 브랜치로 분기
  async function branchOff() {
    const dup = duplicate;
    if (!dup) return;
    error = '';
    creating = true;
    try {
      let i = 1;
      let candidate = `${dup} (${i})`;
      while (DOCS.some((d) => d.title === candidate)) {
        i += 1;
        candidate = `${dup} (${i})`;
      }
      onCreated?.({
        title: candidate,
        visibility,
        password: visibility === 'password' ? password.trim() : undefined,
        groups: visibility === 'members'
          ? selectedGroups.map((id) => groups.find((g) => g.id === id)).filter((g): g is { id: number; name: string } => !!g)
          : undefined,
        parent: dup,
        type: undefined,
      });
    } catch (e) {
      error = e instanceof Error ? e.message : '생성에 실패했어요.';
      duplicate = null;
    } finally {
      creating = false;
    }
  }

  function changeTitle() {
    duplicate = null;
    error = '';
    titleInput?.focus();
    titleInput?.select();
  }

  const branchTitle = $derived(duplicate ? uniqueTitle(duplicate) : '');

  function uniqueTitle(base: string): string {
    let i = 1;
    let candidate = `${base} (${i})`;
    while (DOCS.some((d) => d.title === candidate)) {
      i += 1;
      candidate = `${base} (${i})`;
    }
    return candidate;
  }
</script>

{#if open}
  <button class="backdrop-scrim open" transition:fade={{ duration: 180 }} type="button" aria-label="닫기" onclick={onClose}></button>
  <aside class="sheet open" transition:fly={{ x: 420, duration: 280 }}>
    <div class="sheet-head">
      <h2 id="sheetTitle">{isFork ? '포크하기' : '새 문서'}</h2>
      <button class="x-btn" type="button" onclick={onClose} aria-label="닫기">
        <X size={16} strokeWidth={2.4}/>
      </button>
    </div>
    <div class="sheet-body">
      <div class="field">
        <label for="docName">{isFork ? '포크 제목' : '제목'}</label>
        <input type="text" id="docName" bind:this={titleInput} bind:value={title} maxlength="100" />
      </div>
      {#if !isFork}
        <div class="field">
          <label for="parentSelect">상위문서</label>
          <Dropdown
            ariaLabel="상위문서"
            bind:value={parent}
            placeholder="새 문서"
            options={[{ value: '', label: '새 문서', isNew: true }, ...DOCS.map((d) => ({ value: d.title, label: d.title, type: d.type }))]}
          />
          <p class="field-hint">상위문서를 고르면 브랜치가, 비우면 루트가 돼요. 포크는 원본의 별도 복사본이에요.</p>
        </div>
      {:else}
        <div class="field">
          <span class="field-label" id="originLabel">원본 (읽기 전용)</span>
          <div class="origin-card" role="group" aria-labelledby="originLabel">{previewParent}</div>
          <p class="field-hint">포크는 원본과 분리되지만, 원본 추적은 유지해요.</p>
        </div>
      {/if}
      <div class="field">
        <span class="field-label" id="visibilityLabel">공개 유형</span>
        <div class="visibility-table" role="radiogroup" aria-labelledby="visibilityLabel">
          <button
            type="button"
            class="visibility-row"
            class:active={visibility === 'public'}
            role="radio"
            aria-checked={visibility === 'public'}
            onclick={() => { visibility = 'public'; password = ''; selectedGroups = []; }}
          >
            <span class="visibility-type"><Globe size={13} strokeWidth={2.2}/> 공개</span>
            <span class="visibility-desc">로그인한 모든 사용자에게 보임</span>
            {#if visibility === 'public'}<Check size={13} class="visibility-check" color="#c2410c" strokeWidth={3}/>{/if}
          </button>
          <button
            type="button"
            class="visibility-row"
            class:active={visibility === 'password'}
            role="radio"
            aria-checked={visibility === 'password'}
            onclick={() => { visibility = 'password'; }}
          >
            <span class="visibility-type"><Lock size={13} strokeWidth={2.2}/> 일부공개 <small>(비밀번호)</small></span>
            <span class="visibility-desc">비밀번호를 아는 사용자만 볼 수 있어요</span>
            {#if visibility === 'password'}<Check size={13} class="visibility-check" color="#c2410c" strokeWidth={3}/>{/if}
          </button>
          <button
            type="button"
            class="visibility-row"
            class:active={visibility === 'members'}
            role="radio"
            aria-checked={visibility === 'members'}
            onclick={() => { visibility = 'members'; }}
          >
            <span class="visibility-type"><Users size={13} strokeWidth={2.2}/> 멤버공개 <small>(그룹 멤버만)</small></span>
            <span class="visibility-desc">선택한 그룹의 멤버만 볼 수 있어요</span>
            {#if visibility === 'members'}<Check size={13} class="visibility-check" color="#c2410c" strokeWidth={3}/>{/if}
          </button>
        </div>
      </div>
      {#if visibility === 'password'}
        <div class="field">
          <label for="docPassword">비밀번호</label>
          <input
            type="password"
            id="docPassword"
            bind:value={password}
            placeholder="4자 이상"
            autocomplete="new-password"
            required
          />
          <p class="field-hint">비밀번호가 있는 문서는 관리자가 아닌 모든 사용자가 본문을 볼 때 이 비밀번호를 입력해야 해요.</p>
        </div>
      {:else if visibility === 'members'}
        <div class="field">
          <label>그룹 (최소 1개)</label>
          {#if myGroups.length === 0}
            <p class="field-hint">{isAdmin ? '등록된 그룹이 없어요. 관리자가 프로필 → 그룹 관리에서 그룹을 추가해 주세요.' : '소속된 그룹이 없어요. 관리자가 프로필 → 그룹 관리에서 본인을 가입시켜 주세요.'}</p>
          {:else}
            <GroupPicker bind:selected={selectedGroups} options={myGroups} placeholder="소속 그룹 검색" />
          {/if}
          <p class="field-hint">선택한 그룹의 멤버만 본문을 볼 수 있어요. 관리자는 제한 없이 볼 수 있어요.</p>
        </div>
      {/if}
      <div class="field">
        <span class="field-label" id="previewLabel">미리보기</span>
        <div class="sheet-preview" role="group" aria-labelledby="previewLabel">
          <div>
            <Badge type={previewType} size={24}/>
            {#if previewType === '루트'}
              <strong>루트 문서</strong>가 생성됩니다.
            {:else}
              <strong>{previewParent}</strong>
              {previewType === '브랜치' ? '의 하위 문서로' : '의 독립 복사본으로'} 생성됩니다.
            {/if}
          </div>
          <div>{previewType === '루트' ? '최상위 문서이므로 상위문서가 없습니다.' : previewType === '브랜치' ? '상위문서를 유지하며 변경 시 알림을 받습니다.' : '원본과 분리되며, 원본 추적은 유지됩니다.'}</div>
        </div>
      </div>
    </div>
    {#if duplicate}
      <div class="sheet-duplicate" role="alert">
        <p class="sheet-duplicate-text">
          <strong>{duplicate}</strong> 이(가) 이미 사용 중인 제목이에요.
          이 문서의 브랜치로 만들까요?
          <small>제목은 <strong>{branchTitle}</strong> 로 자동 지정돼요.</small>
        </p>
        <div class="sheet-duplicate-actions">
          <button class="btn btn-ghost" type="button" onclick={changeTitle}>제목 변경</button>
          <button class="btn btn-accent" type="button" onclick={branchOff} disabled={creating}>{creating ? '생성 중…' : '브랜치로 만들기'}</button>
        </div>
      </div>
    {:else if error}
      <p class="sheet-error" role="alert">{error}</p>
    {/if}
    <div class="sheet-foot">
      <button class="btn btn-dark" type="button" onclick={onClose}>취소</button>
      <button class="btn btn-accent" type="button" onclick={handleCreate} disabled={creating}>{creating ? '생성 중…' : '생성'}</button>
    </div>
  </aside>
{/if}
