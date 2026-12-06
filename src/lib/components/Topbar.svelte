<script lang="ts">
  import { House, Search, Moon, Sun, GitBranch, Plus, ChevronRight, Menu } from 'lucide-svelte';
  import type { View, DocType } from '../types';
  import { docPath } from '../store.svelte';

  let {
    view,
    currentDoc,
    theme,
    onThemeToggle,
    onBranch,
    onNewDoc,
    onCrumb,
    onHome,
    onSearch,
    onMenu,
  }: {
    view: View;
    currentDoc: string;
    theme: 'light' | 'dark';
    onThemeToggle: () => void;
    onBranch: () => void;
    onNewDoc: () => void;
    onCrumb: (title: string) => void;
    onHome: () => void;
    onSearch: () => void;
    onMenu: () => void;
  } = $props();

  const viewName = $derived(view === 'home' ? '홈' : view === 'my-docs' ? '내 문서' : view === 'profile' ? '프로필 설정' : view === 'tutorial' ? '튜토리얼' : view === 'patchnotes' ? '패치노트' : view === 'feedback' ? '피드백' : view === 'notifications' ? '알림' : view === 'admin-stats' ? '서버 통계' : view === 'admin-pending' ? '가입 승인' : view === 'admin-ratelimit' ? '레이트리밋' : view === 'admin-groups' ? '그룹 관리' : '');
  const crumbs = $derived(view === 'doc' ? docPath(currentDoc) : []);
</script>

<div class="topbar">
  <button class="icon-btn mobile-only drawer-toggle" type="button" onclick={onMenu} aria-label="메뉴 열기" title="메뉴">
    <Menu size={17} strokeWidth={2.2}/>
  </button>
  <div class="crumbs">
    {#if view !== 'doc'}
      <span class="crumb-prefix">브랜치</span>
      <strong class="crumb current">{viewName}</strong>
    {:else}
      <span class="crumb-prefix">계층</span>
      {#each crumbs as title, i (title)}
        {#if i > 0}
          <ChevronRight class="crumb-sep" size={13} strokeWidth={2.5} aria-hidden="true"/>
        {/if}
        {#if i === crumbs.length - 1}
          <strong class="crumb current">{title}</strong>
        {:else}
          <button class="crumb" type="button" onclick={() => onCrumb(title)}>{title}</button>
        {/if}
      {/each}
    {/if}
  </div>
  <div class="actions">
    <button class="icon-btn mobile-only" type="button" onclick={onHome} aria-label="홈" title="홈">
      <House size={17} strokeWidth={2}/>
    </button>
    <button class="icon-btn mobile-only" type="button" onclick={onSearch} aria-label="검색" title="검색">
      <Search size={17} strokeWidth={2.2}/>
    </button>
    <button class="icon-btn" type="button" onclick={onThemeToggle} aria-label="다크모드 전환" title="다크모드 전환">
      <Moon class="ic-moon" size={17} strokeWidth={2}/>
      <Sun class="ic-sun" size={17} strokeWidth={2}/>
    </button>
    {#if view === 'doc'}
      <button class="btn btn-accent" type="button" onclick={onBranch}>
        <GitBranch size={15} strokeWidth={2}/>
        브랜치
      </button>
    {/if}
    <button class="btn btn-dark" type="button" onclick={onNewDoc}>
      <Plus size={14} strokeWidth={2.5}/>
      새 문서
    </button>
  </div>
</div>
