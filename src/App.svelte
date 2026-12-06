<script lang="ts">
  import { House, FileText, CircleEllipsis, Menu, Search, X, Lock, MessageSquare, GraduationCap, ListChecks, HardDrive, Clock, Gauge, Users, Bell } from 'lucide-svelte';
  import ProfileFoot from './lib/components/ProfileFoot.svelte';
  import { fade, fly } from 'svelte/transition';
  import { onMount } from 'svelte';
  import Sidebar from './lib/components/Sidebar.svelte';
  import Topbar from './lib/components/Topbar.svelte';
  import HomeView from './lib/components/HomeView.svelte';
  import MyDocsView from './lib/components/MyDocsView.svelte';
  import ProfileView from './lib/components/ProfileView.svelte';
  import SidePlaceholder from './lib/components/SidePlaceholder.svelte';
  import PatchNotesView from './lib/components/PatchNotesView.svelte';
  // 관리자 뷰 — 동적 import 사용 (템플릿의 {#await}에서 로드 — 일반 사용자 첫 화면에서 제외)
  import FeedbackView from './lib/components/FeedbackView.svelte';
  import NotificationsView from './lib/components/NotificationsView.svelte';
  import SearchOverlay from './lib/components/SearchOverlay.svelte';
  import NewDocSheet from './lib/components/NewDocSheet.svelte';
  import AuthGate from './lib/components/AuthGate.svelte';
  import SetupScreen from './lib/components/SetupScreen.svelte';
  import PendingGate from './lib/components/PendingGate.svelte';
  import { store, docByTitle, loadAll, viewDoc, fetchPendingUsers, setMeTheme, startSSE, onSSEEvent, createDoc, fetchAnnouncements, createAnnouncement, deleteAnnouncement, fetchNotifications, type Announcement } from './lib/store.svelte';
  import GlobalBanner from './lib/components/GlobalBanner.svelte';
  import AnnouncementsModal from './lib/components/AnnouncementsModal.svelte';
  import GuestGate from './lib/components/GuestGate.svelte';
  import Toast from './lib/components/Toast.svelte';
  import LinkModal from './lib/components/LinkModal.svelte';
  import { classifyLink, normalizeLink } from './lib/linkGuard';
  import { linkModal } from './lib/linkModal.svelte';
  import type { View, Doc } from './lib/types';
  import { stripZalgo } from './lib/text';
  import { stripMarkdown } from './lib/markdown';

  // ---- theme — 게스트는 localStorage, 로그인 계정은 계정에 저장 ----
  let theme = $state<'light' | 'dark'>(
    (localStorage.getItem('branch-theme') as 'light' | 'dark') || 'dark'
  );
  $effect(() => {
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : '';
    try { localStorage.setItem('branch-theme', theme); } catch {}
  });

  // 로그인되면 계정 저장 테마로 덮어쓰기 (계정 우선, 최초 1회)
  let syncedFromAccount = false;
  $effect(() => {
    const me = store.me;
    if (me?.theme && !syncedFromAccount) {
      syncedFromAccount = true;
      if (me.theme !== theme) theme = me.theme;
    }
    if (!me) syncedFromAccount = false;
  });

  async function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    theme = next;
    if (store.me) {
      try { await setMeTheme(next); } catch { /* 무시 — 다음 로그인에서 재동기화 */ }
    }
  }

  // ---- routing ----
  type Route = { view: View; title?: string };

  function parseRoute(path: string): Route {
    const raw = path.replace(/^\/+|\/+$/g, '');
    if (!raw) return { view: 'home' };
    if (raw === 'docs') return { view: 'my-docs' };
    if (raw === 'profile') return { view: 'profile' };
    if (raw === 'tutorial') return { view: 'tutorial' };
    if (raw === 'patchnotes') return { view: 'patchnotes' };
    if (raw === 'feedback') return { view: 'feedback' };
    if (raw === 'notifications') return { view: 'notifications' };
    if (raw === 'admin/stats') return { view: 'admin-stats' };
    if (raw === 'admin/pending') return { view: 'admin-pending' };
    if (raw === 'admin/ratelimit') return { view: 'admin-ratelimit' };
    if (raw === 'admin/groups') return { view: 'admin-groups' };
    if (raw.startsWith('doc/')) {
      const title = decodeURIComponent(raw.slice(4));
      return title ? { view: 'doc', title } : { view: 'home' };
    }
    return { view: 'home' };
  }

  function routePath(view: View, currentDoc: string): string {
    if (view === 'doc') return `/doc/${encodeURIComponent(currentDoc)}`;
    if (view === 'my-docs') return '/docs';
    if (view === 'profile') return '/profile';
    if (view === 'tutorial') return '/tutorial';
    if (view === 'patchnotes') return '/patchnotes';
    if (view === 'feedback') return '/feedback';
    if (view === 'notifications') return '/notifications';
    if (view === 'admin-stats') return '/admin/stats';
    if (view === 'admin-pending') return '/admin/pending';
    if (view === 'admin-ratelimit') return '/admin/ratelimit';
    if (view === 'admin-groups') return '/admin/groups';
    return '/';
  }

  function pushRoute(view: View, currentDoc: string) {
    const path = routePath(view, currentDoc);
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
  }

  // ---- navigation ----
  let view = $state<View>('home');
  let currentDoc = $state('브랜치 튜토리얼');

  function navigate(target: Route, { push = true, trackViews = true }: { push?: boolean; trackViews?: boolean } = {}) {
    if (target.view === 'doc' && target.title) {
      currentDoc = target.title;
      view = 'doc';
      if (trackViews) {
        const d = docByTitle(target.title);
        if (d) void viewDoc(d.id);
      }
    } else {
      view = target.view;
    }
    closeSheet();
    if (push) pushRoute(target.view, target.view === 'doc' ? (target.title ?? currentDoc) : currentDoc);
  }

  function requireLogin(): boolean {
    if (!authed) { authModalOpen = true; return false; }
    return true;
  }
  function goHome() { navigate({ view: 'home' }); }
  function goDoc(title?: string) {
    if (title) navigate({ view: 'doc', title });
    else view = 'doc';
  }
  function goMyDocs() { if (!requireLogin()) return; navigate({ view: 'my-docs' }); }
  function goProfile() { if (!requireLogin()) return; navigate({ view: 'profile' }); }
  function goTutorial() { navigate({ view: 'tutorial' }); }
  function goPatchNotes() { navigate({ view: 'patchnotes' }); }
  function goFeedback() { if (!requireLogin()) return; navigate({ view: 'feedback' }); }
  function goNotifications() { if (!requireLogin()) return; mountToastDismissed = true; notificationToast = ''; navigate({ view: 'notifications' }); }
  function goAdminStats() { navigate({ view: 'admin-stats' }); }
  function goAdminPending() { navigate({ view: 'admin-pending' }); }
  function goAdminRateLimit() { navigate({ view: 'admin-ratelimit' }); }
  function goAdminGroups() { navigate({ view: 'admin-groups' }); }

  // ---- 전역 배너 공지 ----
  let announcements = $state<Announcement[]>([]);
  const latestAnnouncement = $derived(announcements[0] ?? null);
  let announcementsModalOpen = $state(false);

  async function loadAnnouncements() {
    try {
      announcements = await fetchAnnouncements();
    } catch { /* 조용히 — 배너만 빈 상태 */ }
  }

  async function handleAnnouncementCreate(body: string) {
    const row = await createAnnouncement(body);
    announcements = [row, ...announcements.filter((a) => a.id !== row.id)];
  }

  async function handleAnnouncementDelete(id: number) {
    await deleteAnnouncement(id);
    announcements = announcements.filter((a) => a.id !== id);
  }

  // 공지 변경 SSE — keywatch (언마운트 시 정리는 App 수명과 무관하게 유지)
  onSSEEvent((e) => {
    if (e.type === 'announcement') void loadAnnouncements();
  });

  // ---- 게스트 세션 쿠키 — 비로그인 유저 식별 (브라우저당 1개, 만료 1년) ----
  function ensureGuestCookie() {
    if (document.cookie.match(/(?:^|;\s*)branch_guest=/)) return;
    const id = 'g_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    document.cookie = `branch_guest=${encodeURIComponent(id)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  }

  // ---- 데이터 + SSE — 마운트 1회 ($effect 대신 onMount — 리액티브 루프 방지) ----
  onMount(() => {
    ensureGuestCookie();
    loadAll();
    startSSE();
    void loadAnnouncements();
    // 가입 요청 이벤트 — 토스트 숫자 갱신
    const unsub = onSSEEvent((e) => {
      if (e.type === 'pending') void checkPending();
      if (e.type === 'notification' && e.notification) {
        // 내 알림만 — 라이브 토스트 + 배지 갱신
        if (store.me && e.notification.user_id === store.me.id) {
          showNotificationToast(e.notification.body);
          void loadNotifications();
        }
      }
    });
    return () => unsub();
  });

  // URL에서 초기 뷰/문서 복원 — 새로고침 시에도 현재 문서가 보이게
  let restoredOnce = false;
  $effect(() => {
    if (!store.loaded) return;
    const route = parseRoute(window.location.pathname);
    if (route.view === 'doc' && route.title) {
      currentDoc = route.title;
      view = 'doc';
      // 새로고침/직접 진입도 조회수에 반영 — 최초 로드 시 1회만
      if (!restoredOnce) {
        const d = docByTitle(route.title);
        if (d) {
          restoredOnce = true;
          void viewDoc(d.id);
        }
      }
    } else {
      view = route.view;
    }
  });

  // popstate (브라우저 뒤로/앞으로)
  $effect(() => {
    const onPop = () => {
      const route = parseRoute(window.location.pathname);
      navigate(route, { push: false });
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  });

  // 존재하지 않는 문서면 home으로 폴백 (draft는 DB에 아직 없어도 유효)
  $effect(() => {
    if (store.loaded && view === 'doc' && !draftDoc && !docByTitle(currentDoc)) {
      view = 'home';
      window.history.replaceState({}, '', '/');
    }
  });

  // ---- 새 문서 (아직 DB에 없음 — 저장 시 생성) ----
  // create → edit → 저장 → DB 저장 흐름. draft는 아직 DB에 없으니 조회수가 오르지 않는다.
  type Draft = {
    title: string;
    visibility: 'public' | 'password' | 'members';
    password?: string;
    groups?: Array<{ id: number; name: string }>;
    parent: string | null;
    type?: '브랜치';
  };
  let pendingDraft = $state<Draft | null>(null);
  let autoEdit = $state(false);

  function buildDraftDoc(d: Draft): Doc {
    const now = new Date().toISOString();
    return {
      id: 0,
      title: d.title,
      type: d.type ?? (d.parent ? '브랜치' : '루트'),
      parent: d.parent,
      depth: d.parent ? 2 : 1,
      sub: '',
      views: 0,
      updated: '방금 전',
      created: '방금 전',
      body: '',
      updatedAt: now,
      createdAt: now,
      author: store.me?.name ?? '사용자',
      authorId: store.me?.id ?? null,
      hasPassword: d.visibility === 'password',
      visibility: d.visibility,
      groups: d.groups ?? [],
      locked: false,
    };
  }

  function handleCreated(draft: Draft) {
    closeSheet();
    pendingDraft = draft;
    currentDoc = draft.title;
    view = 'doc';
    autoEdit = true;
    pushRoute('doc', draft.title);
  }

  function handleAutoEditConsumed() { autoEdit = false; }

  async function handleSaveDraft(payload: { title: string; body: string; visibility: 'public' | 'password' | 'members'; password?: string; groups?: number[]; memo?: string }) {
    const draft = pendingDraft;
    if (!draft) return null;
    const doc = await createDoc({
      title: payload.title,
      body: payload.body,
      parent: draft.parent,
      type: draft.type,
      visibility: payload.visibility,
      password: payload.password,
      groups: payload.groups,
      memo: payload.memo,
    });
    pendingDraft = null;
    autoEdit = false;
    if (doc.title !== currentDoc) {
      currentDoc = doc.title;
      pushRoute('doc', doc.title);
    }
    return doc;
  }

  function handleCancelDraft() {
    pendingDraft = null;
    autoEdit = false;
    navigate({ view: 'home' });
  }

  // ---- edit ----
  let saveSignal = $state(0);

  // ---- 모바일 사이드바 드로어 ----
  let drawerOpen = $state(false);
  function openDrawer() { drawerOpen = true; }
  function closeDrawer() { drawerOpen = false; }
  function goHomeM() { closeDrawer(); goHome(); }
  function goMyDocsM() { closeDrawer(); goMyDocs(); }
  function goProfileM() { closeDrawer(); goProfile(); }
  function goTutorialM() { closeDrawer(); goTutorial(); }
  function goPatchNotesM() { closeDrawer(); goPatchNotes(); }
  function goFeedbackM() { closeDrawer(); goFeedback(); }
  function goNotificationsM() { closeDrawer(); goNotifications(); }
  function goAdminStatsM() { closeDrawer(); goAdminStats(); }
  function goAdminPendingM() { closeDrawer(); goAdminPending(); }
  function goAdminRateLimitM() { closeDrawer(); goAdminRateLimit(); }
  function goAdminGroupsM() { closeDrawer(); goAdminGroups(); }

  // ---- 링크 클릭 가로채기 ----
  function handleLinkClick(e: MouseEvent) {
    const a = (e.target as HTMLElement | null)?.closest('a') as HTMLAnchorElement | null;
    if (!a) return;
    // 새 탭 링크는 그대로 통과
    if (a.target === '_blank') return;
    const href = normalizeLink(a.getAttribute('href') || '');
    // 정규화 — a[href] 자체를 현재 주소로 통일
    if (href && href !== a.getAttribute('href')) a.setAttribute('href', href);
    const kind = classifyLink(href);
    if (kind === 'blocked') {
      e.preventDefault();
      return;
    }
    if (kind === 'external') {
      e.preventDefault();
      linkModal.open(href);
      return;
    }
    // internal / empty — 기본 동작 유지
  }

  // ---- 토스트 알림 (가입 요청 대기) ----
  let pendingCount = $state(0);
  let toastDismissed = $state(false);
  let toastPending = $state(false);

  async function checkPending() {
    if (!store.me || store.me.role !== '관리자' || store.me.status !== 'approved') {
      pendingCount = 0;
      return;
    }
    try {
      const users = await fetchPendingUsers();
      const newCount = users.length;
      // 새로 도착한 요청이 있으면 다시 표시
      if (newCount > 0 && newCount !== pendingCount) toastDismissed = false;
      pendingCount = newCount;
    } catch {
      pendingCount = 0;
    }
  }

  $effect(() => {
    // 마운트 + 로그인/승인 상태 변경 시 가입 요청 수 확인
    const uid = store.me?.id;
    const status = store.me?.status;
    if (uid) void checkPending();
  });

  // ---- 알림 — 라이브 토스트 + 배지 + 로그인 시점 마운트 토스트 ----
  let unreadCount = $state(0);
  let notificationToast = $state('');
  let mountToastDismissed = $state(false);
  let prevUnread = $state(0);
  let notificationToastTimer: any = null;
  function showNotificationToast(msg: string) {
    notificationToast = msg;
    if (notificationToastTimer) clearTimeout(notificationToastTimer);
    notificationToastTimer = setTimeout(() => { notificationToast = ''; }, 4000);
  }

  async function loadNotifications() {
    if (!store.me) { unreadCount = 0; prevUnread = 0; mountToastDismissed = false; return; }
    try {
      const res = await fetchNotifications();
      // 건수 변화 시 마운트 토스트 다시 표시 (새 알림 / 로그인 시점)
      if (res.unreadCount > 0 && res.unreadCount !== prevUnread) mountToastDismissed = false;
      prevUnread = res.unreadCount;
      unreadCount = res.unreadCount;
    } catch {
      unreadCount = 0;
    }
  }

  $effect(() => {
    const uid = store.me?.id;
    if (uid) void loadNotifications();
  });



  function goToPendingSection() {
    toastDismissed = true;
    navigate({ view: 'admin-pending' });
    // 가입 승인 페이지 렌더 후 섹션으로 스크롤
    setTimeout(() => {
      document.getElementById('pending-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 350);
  }

  // ---- drawer foot (프로필) ----
  const drawerName = $derived(store.me?.name ?? '게스트');
  const drawerInitial = $derived(store.me?.initial ?? '가');
  const drawerRole = $derived(store.me?.role ?? '사용자');
  const drawerAvatar = $derived(store.me?.avatar ?? null);
  const drawerPrimaryGroupName = $derived(store.me?.primary_group?.name ?? null);

  // ---- auth modal (guest) ----
  let authModalOpen = $state(false);

  // ---- sheet ----
  let sheetOpen = $state(false);
  let sheetMode = $state<'new' | 'branch'>('new');
  let branchOrigin = $state('');
  function openSheet(mode: 'new' | 'branch', origin = '') {
    if (!requireLogin()) return;
    sheetMode = mode;
    branchOrigin = origin || currentDoc;
    sheetOpen = true;
  }
  function closeSheet() { sheetOpen = false; }

  // ---- search ----
  let searchOpen = $state(false);
  function openSearch() { searchOpen = true; }
  function closeSearch() { searchOpen = false; }

  // ---- keyboard: cmd+k / esc / cmd+n / cmd+s ----
  $effect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (isMod && k === 'k') {
        e.preventDefault();
        searchOpen = !searchOpen;
        return;
      }
      if (isMod && k === 'n') {
        e.preventDefault();
        if (authed) openSheet('new', '');
        else authModalOpen = true;
        return;
      }
      // Cmd+S — 편집 모드에서 저장
      if (isMod && k === 's') {
        const target = e.target as HTMLElement | null;
        if (target?.closest('.search-panel, .sheet, .auth-card')) return;
        e.preventDefault();
        saveSignal += 1;
        return;
      }
      if (e.key === 'Escape') { closeSheet(); closeSearch(); closeDrawer(); authModalOpen = false; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- derived ----
  const draftDoc = $derived(pendingDraft ? buildDraftDoc(pendingDraft) : null);
  const currentDocData = $derived(draftDoc ?? docByTitle(currentDoc));

  const authed = $derived(store.me != null && store.me.status === 'approved');
  const isAdmin = $derived(store.me?.role === '관리자' && store.me?.status === 'approved');
  const pendingGate = $derived(store.me != null && store.me.status !== 'approved' && store.me.status !== 'rejected');
  const rejectedGate = $derived(store.me != null && store.me.status === 'rejected');
  const pendingName = $derived(store.me?.name ?? '');
  const guest = $derived(store.loaded && !store.me);

  // 멤버공개 문서를 보고 있을 때 로그인 전이면 로그인 모달 자동 오픈
  $effect(() => {
    if (authed) { authModalOpen = false; return; }
    if (view === 'doc' && currentDocData?.visibility === 'members') {
      authModalOpen = true;
    }
  });

  // 첫 설치 — 유저 0명 — 초기 설정 화면으로 대체
  const freshInstall = $derived(store.loaded && store.stats.users === 0 && !store.me);

  // ---- 페이지 메타태그 — 제목 + 본문 미리보기 ----
  function docPreview(doc: Doc | undefined): string {
    if (!doc) return '너와 나, 우리를 기록하는 나무';
    if (doc.visibility === 'password' && doc.hasPassword) return '비밀번호 입력이 필요한 문서입니다.';
    if (doc.visibility === 'members') return '로그인이 필요한 문서입니다.';
    if (doc.sub?.trim()) return stripZalgo(doc.sub.trim());
    const text = stripMarkdown(
      doc.body
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`([^`]*)`/g, '$1')
    )
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!text) return doc.title;
    const clean = stripZalgo(text);
    if (!clean) return doc.title;
    return clean.length > 140 ? clean.slice(0, 140) + '…' : clean;
  }

  function setMeta(key: string, value: string) {
    const isOg = key.startsWith('og:');
    let tag = document.head.querySelector(`meta[${isOg ? 'property' : 'name'}="${key}"]`);
    if (!tag) {
      tag = document.createElement('meta');
      tag.setAttribute(isOg ? 'property' : 'name', key);
      document.head.appendChild(tag);
    }
    tag.setAttribute('content', value);
  }

  $effect(() => {
    let title = 'Branch';
    let preview = '너와 나, 우리를 기록하는 나무';
    if (!authed && (pendingGate || rejectedGate)) {
      title = rejectedGate ? 'Branch: 가입 거절' : 'Branch: 가입 승인 대기';
      preview = rejectedGate ? '가입 요청이 거절됐어요. 관리자에게 연락해 주세요.' : '가입 요청이 접수됐어요. 관리자 승인 후 이용할 수 있어요.';
      document.title = title;
      setMeta('description', preview);
      setMeta('og:title', title);
      setMeta('og:description', preview);
      setMeta('og:type', 'website');
      return;
    }
    if (view === 'doc' && currentDocData) {
      title = `Branch: ${currentDocData.title}`;
      preview = docPreview(currentDocData);
    } else if (view === 'my-docs') {
      title = 'Branch: 내 문서';
      preview = '내가 만든 문서 목록 — 타입 · 수정 시각 · 조회수';
    } else if (view === 'profile') {
      title = 'Branch: 프로필 설정';
      preview = '테마 · 알림 · 언어 설정';
    } else if (view === 'tutorial') {
      title = 'Branch: 튜토리얼';
      preview = '브랜치를 처음 사용하는 사람들을 위한 안내문';
    } else if (view === 'patchnotes') {
      title = 'Branch: 패치노트';
      preview = '앱의 변경 사항을 기록하는 곳';
    } else if (view === 'feedback') {
      title = 'Branch: 피드백';
      preview = '앱에 대한 의견이나 제안을 남겨주세요.';
    } else if (view === 'notifications') {
      title = 'Branch: 알림';
      preview = '내 피드백 변경과 댓글 알림';
    } else if (view === 'admin-stats') {
      title = 'Branch: 서버 통계';
      preview = 'DB 크기 · 트래픽 · 서버 로그';
    } else if (view === 'admin-pending') {
      title = 'Branch: 가입 승인';
      preview = '가입 승인 대기 중인 사용자';
    } else if (view === 'admin-ratelimit') {
      title = 'Branch: 레이트리밋';
      preview = '카테고리별 요청 제한';
    } else if (view === 'admin-groups') {
      title = 'Branch: 그룹 관리';
      preview = '그룹과 멤버 관리';
    }
    document.title = title;
    setMeta('description', preview);
    setMeta('og:title', title);
    setMeta('og:description', preview);
    setMeta('og:type', view === 'doc' ? 'article' : 'website');
  });
</script>

{#if !store.loaded}
  <div class="auth-splash" role="status" aria-label="불러오는 중">
    <img class="auth-splash-mark" src="/icon.svg" alt="" />
    <span class="auth-splash-text">불러오는 중…</span>
  </div>
{:else if pendingGate}
  <PendingGate status="pending" name={pendingName} />
{:else if rejectedGate}
  <PendingGate status="rejected" name={pendingName} />
{:else}
<div class="app" onclick={handleLinkClick}>
  <Sidebar
    {view}
    unreadCount={unreadCount}
    onHome={goHome}
    onMyDocs={goMyDocs}
    onProfile={goProfile}
    onSearch={openSearch}
    onTutorial={goTutorial}
    onPatchNotes={goPatchNotes}
    onFeedback={goFeedback}
    onNotifications={goNotifications}
    onAdminStats={goAdminStats}
    onAdminPending={goAdminPending}
    onAdminRateLimit={goAdminRateLimit}
    onAdminGroups={goAdminGroups}
  />

  <div class="main">
    <Topbar
      {view}
      {currentDoc}
      {theme}
      onThemeToggle={toggleTheme}
      onBranch={() => openSheet('branch', currentDoc)}
      onNewDoc={() => openSheet('new')}
      onCrumb={(t: string) => goDoc(t)}
      onHome={goHome}
      onSearch={openSearch}
      onMenu={openDrawer}
    />

    <GlobalBanner
      announcement={latestAnnouncement}
      isAdmin={store.me?.role === '관리자' && store.me?.status === 'approved'}
      onCreate={handleAnnouncementCreate}
      onDelete={handleAnnouncementDelete}
      onOpenModal={() => announcementsModalOpen = true}
    />

    {#if announcementsModalOpen}
      <AnnouncementsModal
        announcements={announcements}
        isAdmin={store.me?.role === '관리자' && store.me?.status === 'approved'}
        onClose={() => announcementsModalOpen = false}
        onDelete={handleAnnouncementDelete}
      />
    {/if}

    <div class="content">
      {#if store.loadError}
        <div class="load-error">
          <p>서버에 연결할 수 없어요.</p>
          <small>{store.loadError}</small>
          <button class="btn btn-ghost" type="button" onclick={() => loadAll()}>다시 시도</button>
        </div>
      {:else if !store.loaded}
        <div class="load-error"><p>불러오는 중…</p></div>
      {:else}
        {#if view === 'home'}
          <HomeView onNewDoc={() => openSheet('new')} onSearch={openSearch} onDocClick={(t: string) => goDoc(t)} />
        {:else if view === 'doc'}
          {#if currentDocData}
            {#await import('./lib/components/DocView.svelte') then mod}
              <mod.default
                doc={currentDocData}
                autoEdit={autoEdit}
                onAutoEditConsumed={handleAutoEditConsumed}
                onSaveDraft={pendingDraft ? handleSaveDraft : undefined}
                onCancelDraft={pendingDraft ? handleCancelDraft : undefined}
                saveSignal={saveSignal}
                onBranch={() => openSheet('branch', currentDoc)}
                onCrumb={(t: string) => goDoc(t)}
                onDelete={() => goHome()}
                onRequireLogin={() => requireLogin()}
                onTitleChange={(newTitle) => {
                  if (newTitle !== currentDoc) {
                    currentDoc = newTitle;
                    view = 'doc';
                    pushRoute('doc', newTitle);
                  }
                }}
              />
            {/await}
          {/if}
        {:else if view === 'my-docs'}
          {#if guest}
            <GuestGate message="내 문서는 로그인한 사용자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else}
            <MyDocsView onDocClick={(t: string) => goDoc(t)} />
          {/if}
        {:else if view === 'profile'}
          {#if guest}
            <GuestGate message="프로필 설정은 로그인한 사용자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else}
            <ProfileView {theme} onThemeToggle={toggleTheme} onDocClick={(t) => goDoc(t)} />
          {/if}
        {:else if view === 'tutorial'}
          {#if docByTitle('브랜치 튜토리얼')}
            {#await import('./lib/components/DocView.svelte') then mod}
              <mod.default
                doc={docByTitle('브랜치 튜토리얼')}
                saveSignal={saveSignal}
                onBranch={() => openSheet('branch', '브랜치 튜토리얼')}
                onCrumb={() => goTutorial()}
                onDelete={() => goHome()}
                onRequireLogin={() => requireLogin()}
              />
            {/await}
          {:else}
            <SidePlaceholder kind="tutorial" />
          {/if}
        {:else if view === 'patchnotes'}
          <PatchNotesView announcement={latestAnnouncement} />
        {:else if view === 'feedback'}
          {#if guest}
            <GuestGate message="피드백은 로그인한 사용자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else}
            <FeedbackView />
          {/if}
        {:else if view === 'notifications'}
          {#if guest}
            <GuestGate message="알림은 로그인한 사용자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else}
            <NotificationsView onUnreadChange={(n) => (unreadCount = n)} />
          {/if}
        {:else if view === 'admin-stats'}
          {#if guest}
            <GuestGate message="서버 통계는 로그인한 관리자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else if !isAdmin}
            <div class="guest-gate"><Lock size={26} strokeWidth={2} aria-hidden="true"/><h2>관리자 전용</h2><p>서버 통계는 관리자만 볼 수 있어요.</p></div>
          {:else}
            {#await import('./lib/components/admin/AdminStats.svelte') then mod}
              <mod.default />
            {/await}
          {/if}
        {:else if view === 'admin-pending'}
          {#if guest}
            <GuestGate message="가입 승인은 로그인한 관리자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else if !isAdmin}
            <div class="guest-gate"><Lock size={26} strokeWidth={2} aria-hidden="true"/><h2>관리자 전용</h2><p>가입 승인은 관리자만 볼 수 있어요.</p></div>
          {:else}
            {#await import('./lib/components/admin/AdminPending.svelte') then mod}
              <mod.default />
            {/await}
          {/if}
        {:else if view === 'admin-ratelimit'}
          {#if guest}
            <GuestGate message="레이트리밋 설정은 로그인한 관리자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else if !isAdmin}
            <div class="guest-gate"><Lock size={26} strokeWidth={2} aria-hidden="true"/><h2>관리자 전용</h2><p>레이트리밋 설정은 관리자만 볼 수 있어요.</p></div>
          {:else}
            {#await import('./lib/components/admin/AdminRateLimit.svelte') then mod}
              <mod.default />
            {/await}
          {/if}
        {:else if view === 'admin-groups'}
          {#if guest}
            <GuestGate message="그룹 관리는 로그인한 관리자만 볼 수 있어요." onLogin={() => (authModalOpen = true)} />
          {:else if !isAdmin}
            <div class="guest-gate"><Lock size={26} strokeWidth={2} aria-hidden="true"/><h2>관리자 전용</h2><p>그룹 관리는 관리자만 볼 수 있어요.</p></div>
          {:else}
            {#await import('./lib/components/admin/AdminGroups.svelte') then mod}
              <mod.default />
            {/await}
          {/if}
        {:else}
          <HomeView onNewDoc={() => openSheet('new')} onSearch={openSearch} onDocClick={(t: string) => goDoc(t)} />
        {/if}
      {/if}
    </div>

    <footer class="app-foot">
      <span class="app-foot-copy">© 2026 브랜치</span>
      <span class="app-foot-sep" aria-hidden="true">·</span>
      <span class="app-foot-credit">Creators: <a class="app-foot-link" href="https://huggingface.co/OpenUncensored/Inkling-2-Mini-Uncensored" target="_blank" rel="noopener noreferrer">Inkling2-mini-uncensored</a><span class="app-foot-sep" aria-hidden="true">&nbsp;/&nbsp;</span><a class="app-foot-link" href="https://github.com/snowman6-git" target="_blank" rel="noopener noreferrer">snowman6-git</a></span>
    </footer>
  </div>
</div>

{#if notificationToast}
  <div class="doc-toast" role="status" aria-live="polite">
    <span class="doc-toast-text">{notificationToast}</span>
    <button class="doc-toast-close" type="button" aria-label="알림 닫기" onclick={() => { notificationToast = ''; }}>×</button>
  </div>
{/if}
<Toast count={toastDismissed ? 0 : pendingCount} title={`가입 요청 ${pendingCount}건`} subtitle="관리자 승인이 필요해요" icon="clock" onClick={goToPendingSection} onDismiss={() => (toastDismissed = true)} />
<Toast count={mountToastDismissed ? 0 : unreadCount} title={`알림 ${unreadCount}건`} subtitle="탭을 눌러 확인하세요" icon="bell" onClick={goNotifications} onDismiss={() => (mountToastDismissed = true)} />

{#if drawerOpen}
  <button class="drawer-scrim" transition:fade={{ duration: 180 }} role="button" tabindex="0" aria-label="사이드바 닫기" onclick={closeDrawer} onkeydown={(e) => { if (e.key === 'Escape') closeDrawer(); }}></button>
  <aside class="drawer" transition:fly={{ x: -320, duration: 240 }} aria-label="메뉴">
    <div class="drawer-brand">
      <img class="brand-mark" src="/icon.svg" alt="" aria-hidden="true" />
      <div>
        <div class="brand-name">브랜치</div>
        <div class="brand-sub">Branch</div>
      </div>
      <button class="drawer-close" type="button" onclick={closeDrawer} aria-label="닫기">
        <X size={17} strokeWidth={2.4}/>
      </button>
    </div>
    <button class="search-btn" type="button" onclick={() => { closeDrawer(); openSearch(); }}>
      <Search size={15} strokeWidth={2.2}/>
      문서 검색
      <span class="kbd">⌘K</span>
    </button>
    <nav class="menu">
      <button class="menu-item" class:active={view === 'home' || view === 'doc'} type="button" onclick={goHomeM}>
        <House size={15} strokeWidth={2.2}/>
        <span>홈</span>
      </button>
      <button class="menu-item" class:active={view === 'my-docs'} type="button" onclick={goMyDocsM}>
        <FileText size={15} strokeWidth={2.2}/>
        <span>내 문서</span>
      </button>
      <button class="menu-item" class:active={view === 'tutorial'} type="button" onclick={goTutorialM}>
        <GraduationCap size={15} strokeWidth={2.2}/>
        <span>튜토리얼</span>
      </button>
      <button class="menu-item" class:active={view === 'patchnotes'} type="button" onclick={goPatchNotesM}>
        <ListChecks size={15} strokeWidth={2.2}/>
        <span>패치노트</span>
      </button>
      <button class="menu-item" class:active={view === 'feedback'} type="button" onclick={goFeedbackM}>
        <MessageSquare size={15} strokeWidth={2.2}/>
        <span>피드백</span>
      </button>
      <button class="menu-item" class:active={view === 'notifications'} type="button" onclick={goNotificationsM} aria-label={`알림${unreadCount ? ` ${unreadCount}건 읽지 않음` : ''}`}>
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
          <button class="menu-item admin-item" class:active={view === 'admin-stats'} type="button" onclick={goAdminStatsM}>
            <HardDrive size={15} strokeWidth={2.2}/>
            <span>서버 통계</span>
          </button>
          <button class="menu-item admin-item" class:active={view === 'admin-pending'} type="button" onclick={goAdminPendingM}>
            <Clock size={15} strokeWidth={2.2}/>
            <span>가입 승인</span>
          </button>
          <button class="menu-item admin-item" class:active={view === 'admin-ratelimit'} type="button" onclick={goAdminRateLimitM}>
            <Gauge size={15} strokeWidth={2.2}/>
            <span>레이트리밋</span>
          </button>
          <button class="menu-item admin-item" class:active={view === 'admin-groups'} type="button" onclick={goAdminGroupsM}>
            <Users size={15} strokeWidth={2.2}/>
            <span>그룹 관리</span>
          </button>
        </div>
      {/if}
    </nav>
    <ProfileFoot name={drawerName} initial={drawerInitial} avatar={drawerAvatar} role={drawerRole} primaryGroupName={drawerPrimaryGroupName} onClick={goProfileM} />
  </aside>
{/if}

<SearchOverlay
  open={searchOpen}
  onClose={closeSearch}
  onSelect={(t: string) => { closeSearch(); goDoc(t); }}
  onBranch={(t: string) => { closeSearch(); openSheet('branch', t); }}
/>

<NewDocSheet
  open={sheetOpen}
  mode={sheetMode}
  origin={branchOrigin}
  isDocView={view === 'doc'}
  currentTitle={currentDoc}
  onClose={closeSheet}
  onCreated={handleCreated}
/>

{#if freshInstall}
  <div class="setup-overlay">
    <SetupScreen />
  </div>
{/if}

{#if authModalOpen && !freshInstall && guest}
  <AuthGate modal onClose={() => authModalOpen = false} />
{/if}
<LinkModal />
{/if}
