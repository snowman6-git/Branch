<script lang="ts">
  import { Search, House, FileText, CircleEllipsis, GraduationCap, ListChecks, HardDrive, Clock, Gauge, Users, MessageSquare, Bell } from 'lucide-svelte';
  import { store } from '../store.svelte';
  import ProfileFoot from './ProfileFoot.svelte';
  import type { View } from '../types';

  const name = $derived(store.me?.name ?? '게스트');
  const initial = $derived(store.me?.initial ?? '가');
  const role = $derived(store.me?.role ?? '사용자');
  const avatar = $derived(store.me?.avatar ?? null);
  const primaryGroupName = $derived(store.me?.primary_group?.name ?? null);

  let {
    view,
    unreadCount,
    onHome,
    onMyDocs,
    onProfile,
    onSearch,
    onTutorial,
    onPatchNotes,
    onFeedback,
    onNotifications,
    onAdminStats,
    onAdminPending,
    onAdminRateLimit,
    onAdminGroups,
  }: {
    view: View;
    unreadCount?: number;
    onHome: () => void;
    onMyDocs: () => void;
    onProfile: () => void;
    onSearch: () => void;
    onTutorial: () => void;
    onPatchNotes: () => void;
    onFeedback: () => void;
    onNotifications: () => void;
    onAdminStats: () => void;
    onAdminPending: () => void;
    onAdminRateLimit: () => void;
    onAdminGroups: () => void;
  } = $props();

  const isDoc = $derived(view === 'doc');
  const isAdmin = $derived(store.me?.role === '관리자' && store.me?.status === 'approved');
</script>

<aside class="sidebar">
  <div class="brand">
    <img class="brand-mark" src="/icon.svg" alt="" aria-hidden="true" />
    <div>
      <div class="brand-name">브랜치</div>
      <div class="brand-sub">Branch</div>
    </div>
  </div>

  <button class="search-btn" type="button" onclick={onSearch}>
    <Search size={15} strokeWidth={2.2}/>
    문서 검색
    <span class="kbd">⌘K</span>
  </button>

  <nav class="menu">
    <button class="menu-item" class:active={view === 'home' || isDoc} type="button" onclick={onHome}>
      <House size={15} strokeWidth={2.2}/>
      <span>홈</span>
    </button>
    <button class="menu-item" class:active={view === 'my-docs'} type="button" onclick={onMyDocs}>
      <FileText size={15} strokeWidth={2.2}/>
      <span>내 문서</span>
    </button>
    <button class="menu-item" class:active={view === 'tutorial'} type="button" onclick={onTutorial}>
      <GraduationCap size={15} strokeWidth={2.2}/>
      <span>튜토리얼</span>
    </button>
    <button class="menu-item" class:active={view === 'patchnotes'} type="button" onclick={onPatchNotes}>
      <ListChecks size={15} strokeWidth={2.2}/>
      <span>패치노트</span>
    </button>
    <button class="menu-item" class:active={view === 'feedback'} type="button" onclick={onFeedback}>
      <MessageSquare size={15} strokeWidth={2.2}/>
      <span>피드백</span>
    </button>
    <button class="menu-item" class:active={view === 'notifications'} type="button" onclick={onNotifications} aria-label={`알림${unreadCount ? ` ${unreadCount}건 읽지 않음` : ''}`}>
      <Bell size={15} strokeWidth={2.2}/>
      <span class="menu-label">알림</span>
      {#if unreadCount && unreadCount > 0}
        <span class="menu-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
      {/if}
    </button>
    <button class="menu-item placeholder" type="button" disabled>
      <CircleEllipsis size={15} strokeWidth={2.2}/>
      <span>···(추가)</span>
    </button>
  {#if isAdmin}
    <div class="admin-section" aria-label="관리자">
      <div class="admin-section-label">관리자</div>
      <button class="menu-item admin-item" class:active={view === 'admin-stats'} type="button" onclick={onAdminStats}>
        <HardDrive size={15} strokeWidth={2.2}/>
        <span>서버 통계</span>
      </button>
      <button class="menu-item admin-item" class:active={view === 'admin-pending'} type="button" onclick={onAdminPending}>
        <Clock size={15} strokeWidth={2.2}/>
        <span>가입 승인</span>
      </button>
      <button class="menu-item admin-item" class:active={view === 'admin-ratelimit'} type="button" onclick={onAdminRateLimit}>
        <Gauge size={15} strokeWidth={2.2}/>
        <span>레이트리밋</span>
      </button>
      <button class="menu-item admin-item" class:active={view === 'admin-groups'} type="button" onclick={onAdminGroups}>
        <Users size={15} strokeWidth={2.2}/>
        <span>그룹 관리</span>
      </button>
    </div>
  {/if}

  </nav>

  <ProfileFoot {name} {initial} {avatar} {role} primaryGroupName={primaryGroupName} onClick={onProfile} />
</aside>
