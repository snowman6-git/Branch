<script lang="ts">
  import { LogOut, Camera, Check, X, Pencil, FileText, Eye } from 'lucide-svelte';
  import { store, logout, setMeName, setMeDefaults, setPrimaryGroup, fetchGroups, fetchMyViewedDocs } from '../store.svelte';
  import PageHead from './PageHead.svelte';
  import SectionHead from './SectionHead.svelte';
  import Avatar from './Avatar.svelte';
  import AvatarCropModal from './AvatarCropModal.svelte';
  import GroupPicker from './GroupPicker.svelte';
  import PrimaryGroupBadge from './PrimaryGroupBadge.svelte';
  import { TERMS } from '../terms';

  let { theme, onThemeToggle, onDocClick }: { theme: 'light' | 'dark'; onThemeToggle: () => void; onDocClick?: (title: string) => void } = $props();

  const name = $derived(store.me?.name ?? '게스트');
  const username = $derived(store.me?.username ?? '—');
  const role = $derived(store.me?.role ?? '사용자');
  const initial = $derived(store.me?.initial ?? '가');
  const avatar = $derived(store.me?.avatar ?? null);
  const myGroups = $derived(store.me?.groups ?? []);
  const isAdmin = $derived(store.me?.role === '관리자');
  const roleClass = $derived(isAdmin ? 'admin' : 'user');

  let cropOpen = $state(false);

  // ---- 닉네임 수정 ----
  let editingName = $state(false);
  let draftName = $state('');
  let nameSaving = $state(false);
  let nameError = $state('');
  let nameInputEl = $state<HTMLInputElement | undefined>(undefined);

  function startNameEdit() {
    draftName = name;
    nameError = '';
    editingName = true;
    setTimeout(() => {
      nameInputEl?.focus();
      nameInputEl?.select();
    }, 0);
  }

  function cancelNameEdit() {
    editingName = false;
    nameError = '';
    nameSaving = false;
  }

  async function saveName() {
    if (!editingName) return;
    const trimmed = draftName.trim();
    if (!trimmed) { nameError = '닉네임이 필요해요.'; return; }
    if (trimmed === name) { cancelNameEdit(); return; }
    nameSaving = true;
    nameError = '';
    try {
      await setMeName(trimmed);
      cancelNameEdit();
    } catch (e) {
      nameError = e instanceof Error ? e.message : '저장에 실패했어요.';
      nameSaving = false;
    }
  }

  function openCrop() {
    cropOpen = true;
  }

  function closeCrop() {
    cropOpen = false;
  }

  async function handleLogout() {
    await logout();
  }

  // ---- 새 문서 기본값 ----
  let draftVisibility = $state<'public' | 'password' | 'members'>(store.me?.default_visibility ?? 'public');
  let draftGroupIds = $state<number[]>((store.me?.default_groups ?? []).map((g) => g.id));
  let defaultsSaving = $state(false);
  let defaultsError = $state('');
  let allGroups = $state<Array<{ id: number; name: string }>>([]);

  const defaultsOptions = $derived(isAdmin ? allGroups : myGroups);

  const defaultsDirty = $derived(
    draftVisibility !== (store.me?.default_visibility ?? 'public') ||
    JSON.stringify([...draftGroupIds].sort()) !== JSON.stringify((store.me?.default_groups ?? []).map((g) => g.id).sort())
  );

  $effect(() => {
    const me = store.me;
    if (me && !defaultsDirty) {
      draftVisibility = me.default_visibility;
      draftGroupIds = me.default_groups.map((g) => g.id);
    }
  });

  async function saveDefaults() {
    if (!defaultsDirty || defaultsSaving) return;
    defaultsSaving = true;
    defaultsError = '';
    try {
      await setMeDefaults({ visibility: draftVisibility, groups: draftGroupIds });
    } catch (e) {
      defaultsError = e instanceof Error ? e.message : '기본값을 저장할 수 없어요.';
    } finally {
      defaultsSaving = false;
    }
  }

  // ---- 대표 그룹 ----
  let draftPrimaryGroupSel = $state<string>(store.me?.primary_group ? String(store.me.primary_group.id) : '');
  let primarySaving = $state(false);
  let primaryError = $state('');

  const primaryDirty = $derived(draftPrimaryGroupSel !== (store.me?.primary_group ? String(store.me.primary_group.id) : ''));

  $effect(() => {
    const me = store.me;
    if (me && !primaryDirty) draftPrimaryGroupSel = me.primary_group ? String(me.primary_group.id) : '';
  });

  async function savePrimaryGroup() {
    if (!primaryDirty || primarySaving) return;
    primarySaving = true;
    primaryError = '';
    try {
      await setPrimaryGroup(draftPrimaryGroupSel ? Number(draftPrimaryGroupSel) : null);
    } catch (e) {
      primaryError = e instanceof Error ? e.message : '대표 그룹을 저장할 수 없어요.';
    } finally {
      primarySaving = false;
    }
  }

  $effect(() => {
    void fetchGroups().then((g) => { allGroups = g; }).catch(() => { allGroups = []; });
  });

  let termsOpen = $state(false);

  // ---- 내가 본 문서 — 1개 표시, 더보기 시 5개 + 페이지네이션 ----
  const PAGE_SIZE = 5;
  let viewedDocs = $state<Array<{ id: number; title: string; type: string; views: number; updatedAt: string }>>([]);
  let viewedDocsTotal = $state(0);
  let viewedDocsLoading = $state(false);
  let viewedDocsExpanded = $state(false);
  let viewedDocsPage = $state(1);

  const VIEWED_PAGE_SIZE = PAGE_SIZE;
  const totalPages = $derived(Math.max(1, Math.ceil(viewedDocsTotal / VIEWED_PAGE_SIZE)));

  async function loadViewedDocs(expanded: boolean, page: number) {
    if (!store.me) { viewedDocs = []; return; }
    viewedDocsLoading = true;
    try {
      const limit = expanded ? PAGE_SIZE : 1;
      const offset = expanded ? (page - 1) * PAGE_SIZE : 0;
      const res = await fetchMyViewedDocs(limit, offset);
      viewedDocs = res.docs.map((d) => ({ id: d.id, title: d.title, type: d.type, views: d.views, updatedAt: d.updatedAt }));
      viewedDocsTotal = res.total;
    } catch {
      viewedDocs = [];
      viewedDocsTotal = 0;
    } finally {
      viewedDocsLoading = false;
    }
  }

  function expandViewedDocs() {
    viewedDocsExpanded = true;
    viewedDocsPage = 1;
    void loadViewedDocs(true, 1);
  }

  function goViewedPage(page: number) {
    if (page < 1 || page > totalPages) return;
    viewedDocsPage = page;
    void loadViewedDocs(true, page);
  }

  $effect(() => {
    void loadViewedDocs(false, 1);
  });
</script>

<PageHead kicker="프로필 설정" title="프로필 설정" subtitle={`${name} · @${username}`}>
  <div class="profile-card">
    <button class="profile-avatar" type="button" onclick={openCrop} aria-label="프로필 사진 변경">
      {#if avatar}<img src={avatar} alt={name} />{:else}{initial}{/if}
      <span class="avatar-hover-overlay" aria-hidden="true"><Camera size={18} strokeWidth={2.4}/></span>
    </button>
    <div class="profile-info">
      {#if editingName}
        <div class="profile-name-edit">
          <input
            bind:this={nameInputEl}
            class="profile-name-input"
            type="text"
            bind:value={draftName}
            aria-label="닉네임 편집"
            maxlength="40"
            onkeydown={(e) => { if (e.key === 'Enter') void saveName(); if (e.key === 'Escape') cancelNameEdit(); }}
          />
          <button class="profile-name-save" type="button" disabled={nameSaving} onclick={saveName} aria-label="저장" title="저장"><Check size={13} strokeWidth={2.6}/></button>
          <button class="profile-name-cancel" type="button" onclick={cancelNameEdit} aria-label="취소" title="취소"><X size={13} strokeWidth={2.4}/></button>
        </div>
        {#if nameError}<p class="profile-name-error" role="alert">{nameError}</p>{/if}
      {:else}
        <span class="profile-name-row">
          <button class="profile-name-trigger" type="button" onclick={startNameEdit} aria-label="닉네임 편집" title="닉네임 편집">
            <span class="profile-name">{name}</span>
            <Pencil size={12} strokeWidth={2.2} class="profile-name-pencil" aria-hidden="true"/>
          </button>
          <PrimaryGroupBadge groupName={store.me?.primary_group?.name} />
        </span>
      {/if}
      <div class="profile-role">@{username}</div>
    </div>
    <span class="profile-role-badge">{role}</span>
  </div>

  <div class="viewed-docs" aria-label="내가 본 문서">
    <SectionHead title="내가 본 문서" countText={viewedDocsTotal > 0 ? `${viewedDocsTotal}개` : ''}>
      {#snippet icon()}
        <FileText size={14} strokeWidth={2.2}/>
      {/snippet}
    </SectionHead>
    {#if viewedDocsLoading}
      <p class="viewed-docs-empty">불러오는 중…</p>
    {:else if viewedDocs.length === 0}
      <p class="viewed-docs-empty">아직 본 문서가 없어요.</p>
    {:else}
      <ul class="viewed-docs-list">
        {#each viewedDocs as d (d.id)}
          <li>
            <button class="viewed-doc-item" type="button" onclick={() => onDocClick?.(d.title)}>
              <span class="viewed-doc-type">{d.type}</span>
              <span class="viewed-doc-title">{d.title}</span>
              <span class="viewed-doc-views"><Eye size={11} strokeWidth={2.2}/> {d.views}명 봤어요</span>
            </button>
          </li>
        {/each}
      </ul>
      {#if !viewedDocsExpanded}
        {#if viewedDocsTotal > 1}
          <button class="viewed-docs-more" type="button" onclick={expandViewedDocs}>
            더보기 ({viewedDocsTotal}개 중 {viewedDocs.length}개 표시)
          </button>
        {/if}
      {:else}
        <div class="viewed-docs-pager">
          <button class="viewed-docs-page-btn" type="button" disabled={viewedDocsPage <= 1} onclick={() => goViewedPage(viewedDocsPage - 1)}>이전</button>
          <span class="viewed-docs-page-info">{viewedDocsPage} / {totalPages} 페이지</span>
          <button class="viewed-docs-page-btn" type="button" disabled={viewedDocsPage >= totalPages} onclick={() => goViewedPage(viewedDocsPage + 1)}>다음</button>
        </div>
      {/if}
    {/if}
  </div>

  <div class="my-roles" aria-label="내 역할">
    <div class="my-roles-head">
      <span class="my-roles-title">내 역할</span>
      <span class="my-roles-badge {roleClass}">
        {role}
      </span>
    </div>
    {#if myGroups.length === 0}
      <p class="my-roles-empty">소속된 그룹이 없어요. 관리자가 그룹에 추가하면 여기에 표시돼요.</p>
    {:else}
      <div class="my-roles-groups">
        {#each myGroups as g (g.id)}
          <span class="my-roles-group" title="{g.name} 그룹 멤버">
            <span class="my-roles-group-dot" aria-hidden="true"></span>
            {g.name}
          </span>
        {/each}
      </div>
    {/if}
  </div>



  <div class="new-doc-defaults" aria-label="새 문서 기본값">
    <div class="new-doc-defaults-head">
      <span class="new-doc-defaults-title">새 문서 기본값</span>
    </div>
    <div class="new-doc-defaults-row">
      <span class="new-doc-defaults-label">공개 유형</span>
      <div class="visibility-seg" role="radiogroup" aria-label="새 문서 기본 공개 유형">
        <button type="button" role="radio" aria-checked={draftVisibility === 'public'} class:active={draftVisibility === 'public'} onclick={() => { draftVisibility = 'public'; }}>공개</button>
        <button type="button" role="radio" aria-checked={draftVisibility === 'password'} class:active={draftVisibility === 'password'} onclick={() => { draftVisibility = 'password'; }}>일부공개</button>
        <button type="button" role="radio" aria-checked={draftVisibility === 'members'} class:active={draftVisibility === 'members'} onclick={() => { draftVisibility = 'members'; }}>멤버공개</button>
      </div>
    </div>
    <div class="new-doc-defaults-row">
      <span class="new-doc-defaults-label">멤버공개 그룹</span>
      <div class="new-doc-defaults-picker">
        <GroupPicker bind:selected={draftGroupIds} options={defaultsOptions} placeholder="멤버 그룹 검색" />
      </div>
    </div>
    {#if defaultsError}
      <p class="new-doc-defaults-error" role="alert">{defaultsError}</p>
    {/if}
    <button class="btn btn-accent btn-sm" type="button" disabled={!defaultsDirty || defaultsSaving} onclick={saveDefaults}>{defaultsSaving ? '저장 중…' : '저장'}</button>
  </div>

  <div class="new-doc-defaults" aria-label="대표 그룹">
    <div class="new-doc-defaults-head">
      <span class="new-doc-defaults-title">대표 그룹</span>
    </div>
    <div class="new-doc-defaults-row">
      <span class="new-doc-defaults-label">그룹</span>
      <select
        class="new-doc-defaults-select"
        aria-label="대표 그룹"
        bind:value={draftPrimaryGroupSel}
      >
        <option value="">없음</option>
        {#each defaultsOptions as g (g.id)}
          <option value={String(g.id)}>{g.name}</option>
        {/each}
      </select>
    </div>
    {#if primaryError}
      <p class="new-doc-defaults-error" role="alert">{primaryError}</p>
    {/if}
    <button class="btn btn-accent btn-sm" type="button" disabled={!primaryDirty || primarySaving} onclick={savePrimaryGroup}>{primarySaving ? '저장 중…' : '저장'}</button>
  </div>

  <details class="terms-details" bind:open={termsOpen}>
    <summary>약관 보기 <span class="terms-updated-inline">최종 수정 {TERMS.updated}</span></summary>
    <div class="terms-body profile-terms">
      {#each TERMS.sections as section (section.heading)}
        <h4>{section.heading}</h4>
        {#each section.paragraphs as p, i (i)}
          <p>{p}</p>
        {/each}
      {/each}
    </div>
  </details>

  <div class="profile-settings">
    <div class="profile-setting">
      <span class="profile-setting-label">테마</span>
      <button class="profile-toggle" type="button" onclick={onThemeToggle}>{theme === 'dark' ? '다크' : '라이트'}</button>
    </div>
    <div class="profile-setting">
      <span class="profile-setting-label">알림</span>
      <span class="profile-setting-value">받기로 설정됨</span>
    </div>
    <div class="profile-setting">
      <span class="profile-setting-label">언어</span>
      <span class="profile-setting-value">한국어</span>
    </div>
    <div class="profile-setting">
      <span class="profile-setting-label">로그아웃</span>
      <button class="profile-logout" type="button" onclick={handleLogout}>
        <LogOut size={13} strokeWidth={2.2}/>
        로그아웃
      </button>
    </div>
  </div>
</PageHead>
