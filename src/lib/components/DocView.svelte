<script lang="ts">
  import { slide, fade, scale } from 'svelte/transition';
  import SvelteMarkdown from '@humanspeak/svelte-markdown';
  import { Pencil, Layers, Clock, Eye, List, ChevronRight, ChevronDown, Anchor, GitBranch, History, Lock, Unlock, Trash2, KeyRound, Globe, Users, BookOpen, ImagePlus, LoaderCircle, Bold, Italic, Code, Heading2, Quote, Superscript, Link, X, AlertTriangle } from 'lucide-svelte';
  import Badge from './Badge.svelte';
  import GroupPicker from './GroupPicker.svelte';
  import { docByTitle, updateDoc, fetchDocHistory, updateDocHistoryEntry, rollbackRevision, store, deleteDoc, unlockDoc, setDocPassword, removeDocPassword, fetchGroups, uploadImage, onSSEEvent, fetchDiff, DocConflictError, fetchJson, startPresence, stopPresence, getPresence, onPresenceUpdate, sendEditRequest, sendEditingState, sendEditResponse, sendTyping, onEditRequest, onEditResponse, onTyping, fetchDocViewers, type DiffLine, type PresenceUser, type EditRequestEvent, type EditResponseEvent, type TypingEvent } from '../store.svelte';
  import { topLevelTitle } from '../hierarchy';
  import { escapeHtml } from '../highlight';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import MarkdownLink from './MarkdownLink.svelte';
  import CodeBlock from './CodeBlock.svelte';
  import ImageBlock from './ImageBlock.svelte';
  import { markedFootnote } from '@humanspeak/svelte-markdown/extensions';
  import FootnoteRef from './FootnoteRef.svelte';
  import FootnoteSection from './FootnoteSection.svelte';
  import { markedLinkText } from '../linkText';
  import { preprocessInlineFootnotes, deriveToc } from '../markdown';
  import LinkText from './LinkText.svelte';
  import { hasZalgo, stripZalgo } from '../text';
  import type { Doc, HistoryItem } from '../types';

  let {
    doc,
    onFork = undefined,
    onCrumb,
    onDelete = undefined,
    autoEdit = false,
    onAutoEditConsumed = undefined,
    onSaveDraft = undefined,
    onCancelDraft = undefined,
    saveSignal = 0,
    onTitleChange = undefined,
    onRequireLogin = undefined,
  }: {
    doc: Doc;
    onFork?: () => void;
    onCrumb: (title: string) => void;
    onDelete?: () => void;
    autoEdit?: boolean;
    onAutoEditConsumed?: () => void;
    onSaveDraft?: (payload: { title: string; body: string; visibility: 'public' | 'password' | 'members'; password?: string; groups?: number[]; memo?: string }) => Promise<Doc | null>;
    onCancelDraft?: () => void;
    saveSignal?: number;
    onTitleChange?: (newTitle: string) => void;
    onRequireLogin?: () => void;
  } = $props();

  // ---- password state ----
  let passwordInput = $state('');
  let passwordError = $state('');
  let passwordBusy = $state(false);
  let lockOpen = $state(false);
  let setBusy = $state(false);
  let setError = $state('');
  let deleteConfirm = $state(false);
  let deleting = $state(false);

  // ---- 읽기 모드 — 작은 컬럼 + 큰 폰트 ----
  let readingMode = $state(false);
  $effect(() => {
    try { readingMode = localStorage.getItem('branch-reading-mode') === '1'; } catch {}
  });
  function toggleReading() {
    readingMode = !readingMode;
    try { localStorage.setItem('branch-reading-mode', readingMode ? '1' : '0'); } catch {}
  }

  const isAdmin = $derived(store.me?.role === '관리자');
  const canLock = $derived(isAdmin || (store.me && doc.authorId === store.me.id));
  const authed = $derived(store.me != null && store.me.status === 'approved');

  async function unlock() {
    if (!passwordInput.trim()) return;
    passwordBusy = true;
    passwordError = '';
    try {
      await unlockDoc(doc.id, passwordInput);
      passwordInput = '';
    } catch (e) {
      passwordError = e instanceof Error ? e.message : '비밀번호가 맞지 않아요.';
    } finally {
      passwordBusy = false;
    }
  }

  async function applyPassword() {
    setBusy = true;
    setError = '';
    try {
      const trimmed = passwordInput.trim();
      if (trimmed) await setDocPassword(doc.id, trimmed);
      else await removeDocPassword(doc.id);
      lockOpen = false;
      passwordInput = '';
    } catch (e) {
      setError = e instanceof Error ? e.message : '비밀번호 설정에 실패했어요.';
    } finally {
      setBusy = false;
    }
  }

  async function clearPassword() {
    setBusy = true;
    setError = '';
    try {
      await removeDocPassword(doc.id);
      lockOpen = false;
      passwordInput = '';
    } catch (e) {
      setError = e instanceof Error ? e.message : '비밀번호 삭제에 실패했어요.';
    } finally {
      setBusy = false;
    }
  }

  async function confirmDelete() {
    if (!deleteConfirm) { deleteConfirm = true; return; }
    deleting = true;
    try {
      await deleteDoc(doc.id);
      onDelete?.();
    } catch (e) {
      setError = e instanceof Error ? e.message : '문서 삭제에 실패했어요.';
      deleteConfirm = false;
      deleting = false;
    }
  }

  // ---- edit state ----
  let editing = $state(false);
  let saving = $state(false);
  let error = $state('');
  // 전체 본문 — store.docs는 metadata-only(summary)라 body만 지연 fetch
  let fullDocBody = $state<string | null>(null);
  $effect(() => {
    const id = doc.id;
    const ver = doc.version;  // 문서 변경(저장) 시 재조회 트리거
    if (!id) { fullDocBody = null; return; }
    let cancelled = false;
    fetchJson(`/api/docs/${id}`)
      .then((b) => { if (!cancelled) fullDocBody = b?.doc?.body ?? ''; })
      .catch(() => { if (!cancelled) fullDocBody = ''; });
    return () => { cancelled = true; };
  });
  const docBody = $derived(fullDocBody ?? doc.body ?? '');
  let draftTitle = $state(doc.title);
  let draftBody = $state(docBody);
  let draftVisibility = $state<'public' | 'password' | 'members'>(doc.visibility);
  let draftPassword = $state('');
  let draftGroups = $state<number[]>(doc.groups.map((g) => g.id));
  let editorGroups = $state<Array<{ id: number; name: string }>>([]);
  let groupsLoaded = false;
  let editorMode = $state<'raw' | 'preview'>('raw');
  let fileInput: HTMLInputElement | undefined = $state();
  let textareaEl: HTMLTextAreaElement | undefined = $state();
  let uploading = $state(false);
  let imageMenuOpen = $state(false);
  let titleInput: HTMLInputElement | undefined = $state();
  // 새 문서 생성 직후에는 편집 모드로 — 마운트당 한 번만
  let autoEditHandled = false;
  $effect(() => {
    if (autoEdit && !autoEditHandled) {
      autoEditHandled = true;
      startEdit();
      onAutoEditConsumed?.();
    }
  });

  // Cmd+S — 편집 모드이면 저장
  let handledSaveSignal = 0;
  $effect(() => {
    if (saveSignal > 0 && handledSaveSignal !== saveSignal) {
      handledSaveSignal = saveSignal;
      if (editing && !saving) void saveEdit();
    }
  });

  // 문서가 바뀌면 초안 동기화 (편집 모드 아닐 때만)
  $effect(() => {
    if (!editing) {
      draftTitle = doc.title;
      draftBody = docBody;
      draftVisibility = doc.visibility;
      draftPassword = '';
      draftGroups = doc.groups.map((g) => g.id);
      editorMode = 'raw';
    }
  });

  // ---- History ----
  let history = $state<HistoryItem[]>([]);
  let historyExpanded = $state(false);
  let childrenExpanded = $state(false);

  // ---- History 상세 모달 + 롤백 ----
  let selectedHistoryItem = $state<HistoryItem | null>(null);
  let historyDiff = $state<{ lines: DiffLine[]; overflow: number; loading: boolean; error: string } | null>(null);
  let rollingBack = $state<number | null>(null);
  let rollbackError = $state('');

  // ---- 이력 수정 ----
  let historyEditing = $state(false);
  let historyEditDraft = $state('');
  let historyEditBusy = $state(false);
  let historyEditError = $state('');

  const canEditHistory = $derived(
    selectedHistoryItem != null && (isAdmin || (store.me != null && selectedHistoryItem.user?.id != null && selectedHistoryItem.user.id === store.me.id))
  );

  function startHistoryEdit() {
    historyEditDraft = selectedHistoryItem?.changes ?? '';
    historyEditError = '';
    historyEditing = true;
  }

  function cancelHistoryEdit() {
    historyEditing = false;
    historyEditError = '';
  }

  async function saveHistoryEdit() {
    if (!selectedHistoryItem || historyEditBusy) return;
    const trimmed = historyEditDraft.trim();
    if (!trimmed) { historyEditError = '변경 내용이 필요해요.'; return; }
    if (trimmed.length > 200) { historyEditError = '변경 내용은 200자 이내로 해주세요.'; return; }
    historyEditBusy = true;
    historyEditError = '';
    try {
      const items = await updateDocHistoryEntry(doc.id, selectedHistoryItem.id, trimmed);
      history = items;
      // 모달도 최신 이력으로 교체
      const updated = items.find((i) => i.id === selectedHistoryItem!.id);
      selectedHistoryItem = updated ?? selectedHistoryItem;
      historyEditing = false;
    } catch (e) {
      historyEditError = e instanceof Error ? e.message : '수정에 실패했어요.';
    } finally {
      historyEditBusy = false;
    }
  }

  function openHistoryDetail(h: HistoryItem) {
    selectedHistoryItem = h;
    // 라인 단위 diff 로드 — revisionId가 없으면 (기존 이력) 요약만 표시
    if (h.revisionId) {
      historyDiff = { lines: [], overflow: 0, loading: true, error: '' };
      fetchDiff(doc.id, h.revisionId)
        .then((d) => {
          if (selectedHistoryItem?.id !== h.id) return;
          historyDiff = { lines: d.lines, overflow: d.overflow, loading: false, error: '' };
        })
        .catch(() => {
          if (selectedHistoryItem?.id !== h.id) return;
          historyDiff = { lines: [], overflow: 0, loading: false, error: 'DIFF를 불러오지 못했어요.' };
        });
    } else {
      historyDiff = null;
    }
  }

  function closeHistoryDetail() {
    selectedHistoryItem = null;
    historyDiff = null;
    historyEditing = false;
    historyEditError = '';
  }

  async function doRollback() {
    if (!selectedHistoryItem || !selectedHistoryItem.revisionId || rollingBack !== null) return;
    rollingBack = selectedHistoryItem.id;
    rollbackError = '';
    try {
      await rollbackRevision(doc.id, selectedHistoryItem.revisionId);
      const items = await fetchDocHistory(doc.id);
      history = items;
      historyExpanded = true;
      // selectedHistoryItem이 사라질 수 있음 — 닫음
      selectedHistoryItem = null;
    } catch (e) {
      rollbackError = e instanceof Error ? e.message : '롤백에 실패했어요.';
    } finally {
      rollingBack = null;
    }
  }

  // ---- 뷰어 — 이 문서를 본 사람들 (수만 표시) ----
  let viewerCount = $state(0);

  $effect(() => {
    const id = doc.id;
    if (doc.locked) {
      viewerCount = 0;
      return;
    }
    let cancelled = false;
    fetchDocViewers(id)
      .then((res) => { if (!cancelled) viewerCount = res.count; })
      .catch(() => { if (!cancelled) viewerCount = 0; });
    // 이력/뷰 이벤트 — 뷰어 수 갱신
    const unsub = onSSEEvent((e) => {
      if (e.type === 'docs' && e.docId === id) {
        fetchDocViewers(id)
          .then((res) => { if (!cancelled) viewerCount = res.count; })
          .catch(() => {});
      }
    });
    return () => { cancelled = true; unsub(); };
  });

  $effect(() => {
    const id = doc.id;
    historyExpanded = false;
    childrenExpanded = false;
    let cancelled = false;
    fetchDocHistory(id)
      .then((items) => { if (!cancelled) history = items; })
      .catch(() => { if (!cancelled) history = []; });
    // 이 문서의 History 이벤트 — 목록 갱신
    const unsub = onSSEEvent((e) => {
      if (e.type === 'history' && e.docId === id) {
        fetchDocHistory(id)
          .then((items) => { if (!cancelled) history = items; })
          .catch(() => {});
      }
    });
    return () => { cancelled = true; unsub(); };
  });

  // ---- 라이브 투게더 presence — 문서/유저가 바뀔 때만 연결, 이탈 시 정리 ----
  // 잠긴 문서(게스트/미멤버)는 볼 수 없으므로 presence 연결하지 않음 — 표시도 숨김
  let presenceLocal = $state<PresenceUser[]>([]);
  let presenceInitForId = 0;
  let lastUserId = 0;
  $effect(() => {
    const id = doc.id;
    if (doc.locked) {
      presenceLocal = [];
      return;
    }
    const userId = store.me?.id ?? 0; // 유저 아이디(안정적) — 이름 변경 오인 방지
    const userName = store.me?.name ?? '게스트';
    const needsConnect = presenceInitForId !== id || lastUserId !== userId;
    if (!needsConnect) {
      // 기존 WebSocket이면 그대로 유지 (이미 interval 세팅됨)
      return;
    }
    presenceInitForId = id;
    lastUserId = userId;
    startPresence(id, userName);
    presenceLocal = getPresence(id);
    const unsub = onPresenceUpdate((updatedId) => {
      if (updatedId === id) {
        presenceLocal = getPresence(id);
        // 다른 편집자가 편집을 멈췄으면 초안은 유지 (내 초안으로 남음)
      }
    });
    return () => {
      unsub();
      stopPresence();
      presenceInitForId = 0;
      lastUserId = 0;
    };
  });

  // 현재 사용자가 아닌 다른 사람 (otherViewers) — 표시용
  const myUserId = $derived(store.me?.id ?? null);
  const otherViewers = $derived(
    presenceLocal.filter((p) => p.userId !== myUserId)
  );

  // 편집 요청 — "후에 온 사람이 편집 누르면" 첫 수정중인 사람에게 모달
  function handleModal(accept: boolean) {
    showEditModal = false;
    // 요청자에게 응답 전송
    const requesterId = editRequester?.requesterId;
    const docId = doc.id;
    if (requesterId && docId) {
      const userName = store.me?.name ?? '사용자';
      sendEditResponse(docId, accept, requesterId, userName);
    }
  }

  let editRequester = $state<EditRequestEvent | null>(null);
  let showEditModal = $state(false);
  // 내가 편집 요청받은 상태 — 수락/거절로 끝나면 edit 모드에 진입
  let editRequestPendingForMe = $state(false);
  // 요청자 모달 — 이미 수정 중인 유저가 있을 때 표시
  let showRequestModal = $state(false);
  let editRequestRequester = $state<PresenceUser | null>(null);
  let requestTimedOut = $state(false);
  let requestTimeout: any = null;
  // 다른 사람 타이핑 — 초안 공유 (마지막 입력이 최신 초안)
  let myTypingAt = 0;
  // 다른 사람 타이핑 위치 (가상 커서)
  let otherCursor = $state<{ position: number; userName: string } | null>(null);
  let caretTimer: any = null;
  let caretStyle = $state<{ x: number; y: number } | null>(null);

  // 편집 응답 알림 — 거절 시 토스트 표시 (요청자에게)
  let editToast = $state('');
  let editToastTimer: any = null;
  function showEditToast(msg: string) {
    editToast = msg;
    if (editToastTimer) clearTimeout(editToastTimer);
    editToastTimer = setTimeout(() => { editToast = ''; }, 4000);
  }

  // edit_request 이벤트 구독 — 첫 수정중인 사람이 받음
  $effect(() => {
    const unsub = onEditRequest((e) => {
      // 본인이 수정 중일 때만 모달 표시 — 모든 edit_request마다 표시
      if (editing) {
        editRequester = e;
        showEditModal = true;
      }
    });
    return () => unsub();
  });

  // edit_response 이벤트 구독 — 편집 요청한 사람(내가)이 받음
  $effect(() => {
    const unsub = onEditResponse((e) => {
      // 거절됨 — 토스트 표시 + 편집 모드 진입 안 함
      clearRequestTimeout();
      if (!e.accept) {
        showEditToast(`${e.userName}님이 아직 편집 중이에요`);
        editRequestPendingForMe = false;
        showRequestModal = false;
        return;
      }
      // 수락됨 — 편집 모드 진입 (요청자가 승인 대기 중이었을 때만)
      if (editRequestPendingForMe) {
        editRequestPendingForMe = false;
        showRequestModal = false;
        enterEditMode();
      }
    });
    return () => {
      unsub();
      if (editToastTimer) clearTimeout(editToastTimer);
    };
  });

    // 타이핑 이벤트 구독 — 초안 공유
  $effect(() => {
    const unsub = onTyping((e) => {
      // 다른 사람이 편집 중일 때 초안을 공유 — 내가 타이핑 중이면 내 초안 유지
      if (Date.now() - myTypingAt > 100) {
        if (typeof e.fullDraft === 'string') {
          draftBody = e.fullDraft;
          lastSentDraft = e.fullDraft;
        } else if (e.delta) {
          // 델타 적용 — 경계 안전하게 클램프
          const start = Math.max(0, Math.min(e.delta.start, draftBody.length));
          const end = Math.max(start, Math.min(e.delta.end, draftBody.length));
          draftBody = draftBody.slice(0, start) + e.delta.insert + draftBody.slice(end);
          lastSentDraft = draftBody;
        }
      }
      // 가상 커서 — 마지막 입력 위치에 표시, 3초 후 해제
      if (typeof e.cursor === 'number') {
        otherCursor = { position: e.cursor, userName: e.userName };
        if (caretTimer) clearTimeout(caretTimer);
        caretTimer = setTimeout(() => { otherCursor = null; }, 3000);
      }
    });
    return () => unsub();
  });

  // 내가 편집 시작할 때 edit_request 발신 — 서버가 다른 사람들에게 브로드캐스트
  function sendEditRequestToServer() {
    const docId = doc.id;
    if (!docId) return;
    const userName = store.me?.name ?? '사용자';
    sendEditRequest(docId, userName);
  }

  // 델타 계산 — prev→next 공통 prefix/suffix 제거, 변경 구간만 추출
  function computeDelta(prev: string, next: string) {
    const minLen = Math.min(prev.length, next.length);
    let i = 0;
    while (i < minLen && prev[i] === next[i]) i++;
    let j = 0;
    while (j < Math.min(prev.length - i, next.length - i) &&
           prev[prev.length - 1 - j] === next[next.length - 1 - j]) j++;
    return { start: i, end: prev.length - j, insert: next.slice(i, next.length - j) };
  }

  let lastSentDraft = '';
  let trailingTimer: any = null;
  function handleTypingInput() {
    myTypingAt = Date.now();
    const docId = doc.id;
    if (!docId) return;
    const userName = store.me?.name ?? '사용자';
    const ta = textareaEl;
    const cursor = ta ? ta.selectionStart : draftBody.length;
    // 즉시 전송 — 변경 사항(델타)만 (서버 100ms 스로틀이 flood 방지)
    const delta = computeDelta(lastSentDraft, draftBody);
    sendTyping(docId, userName, delta, cursor);
    lastSentDraft = draftBody;
    // 입력이 멈추면 마지막 이벤트 보장 — fullDraft 전송으로 수렴
    if (trailingTimer) clearTimeout(trailingTimer);
    trailingTimer = setTimeout(() => {
      sendTyping(docId, userName, null, cursor, draftBody);
    }, 150);
  }

  // 가상 커서 위치 — 다른 사람이 입력 중일 때 측정
  $effect(() => {
    const pos = otherCursor?.position;
    if (typeof pos !== 'number') { caretStyle = null; return; }
    caretStyle = measureCaret(pos);
  });

  // 가상 커서 위치 — 마지막 입력 위치 기준 (mirror 측정)
  function measureCaret(pos: number): { x: number; y: number } | null {
    const ta = textareaEl;
    if (!ta || !ta.parentElement) return null;
    const wrap = ta.parentElement;
    const style = getComputedStyle(ta);
    const mirror = document.createElement('div');
    mirror.style.cssText = [
      'position:absolute',
      'visibility:hidden',
      'white-space:pre-wrap',
      'word-break:' + (style.wordBreak || 'break-word'),
      'overflow-wrap:break-word',
      'box-sizing:border-box',
      'font-family:' + style.fontFamily,
      'font-size:' + style.fontSize,
      'font-weight:' + style.fontWeight,
      'font-style:' + style.fontStyle,
      'line-height:' + style.lineHeight,
      'letter-spacing:' + style.letterSpacing,
      'padding:' + style.padding,
      'border:' + style.border,
      'width:' + ta.offsetWidth + 'px',
      'height:auto',
      'margin:0',
    ].join(';');
    mirror.innerHTML = escapeHtml(ta.value.slice(0, pos)) + '<span class="vc-marker"></span>';
    wrap.appendChild(mirror);
    const marker = mirror.querySelector('.vc-marker') as HTMLElement | null;
    if (!marker) { mirror.remove(); return null; }
    const rect = marker.getBoundingClientRect();
    const mirrorRect = mirror.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const taRect = ta.getBoundingClientRect();
    mirror.remove();
    return {
      x: taRect.left - wrapRect.left + (rect.left - mirrorRect.left),
      y: taRect.top - wrapRect.top + (rect.top - mirrorRect.top) - ta.scrollTop,
    };
  }

  function enterEditMode() {
    draftTitle = doc.title;
    draftBody = docBody;
    lastSentDraft = docBody;
    draftVisibility = doc.visibility;
    draftPassword = '';
    draftGroups = doc.groups.map((g) => g.id);
    draftMemo = '';
    editorMode = 'raw';
    error = '';
    conflictError = null;
    editing = true;
    sendEditingState(doc.id, true);
    void ensureGroups();
    setTimeout(() => {
      titleInput?.focus();
      titleInput?.select();
    }, 0);
  }

  function startEdit() {
    enterEditMode();
  }

  // 편집 버튼 — 다른 유저가 수정 중이면 모달 표시 후 승인 대기, 아니면 바로 편집 진입
  function requestEdit() {
    const others = presenceLocal.filter((p) => p.userId !== myUserId && p.editing);
    if (others.length === 0) {
      enterEditMode();
      return;
    }
    editRequestRequester = others[0];
    showRequestModal = true;
  }

  // 모달 요청 버튼 — 서버에 편집 요청 전송 (승인 대기)
  function sendRequest() {
    // 대기 중 — 모달은 유지, 응답 오면 닫힘
    editRequestPendingForMe = true;
    requestTimedOut = false;
    sendEditRequestToServer();
    if (requestTimeout) clearTimeout(requestTimeout);
    requestTimeout = setTimeout(() => { requestTimedOut = true; }, 15000);
  }

  function clearRequestTimeout() {
    if (requestTimeout) { clearTimeout(requestTimeout); requestTimeout = null; }
  }

  function retryRequest() {
    requestTimedOut = false;
    sendRequest();
  }

  // 모달 취소 버튼 — 편집 모드 진입 안 함
  function cancelRequest() {
    showRequestModal = false;
    editRequestPendingForMe = false;
    clearRequestTimeout();
  }

  function cancelEdit() {
    // draft (아직 DB에 없는 새 문서) 취소 — App이 draft 정리 + home으로 이동
    if (onCancelDraft) {
      onCancelDraft();
      return;
    }
    draftTitle = doc.title;
    draftBody = docBody;
    draftVisibility = doc.visibility;
    draftPassword = '';
    draftGroups = doc.groups.map((g) => g.id);
    draftMemo = '';
    editorMode = 'raw';
    error = '';
    editing = false;
    sendEditingState(doc.id, false);
  }

  async function ensureGroups() {
    if (groupsLoaded) return;
    groupsLoaded = true;
    try { editorGroups = await fetchGroups(); } catch { editorGroups = []; }
  }

  function setEditorVisibility(v: 'public' | 'password' | 'members') {
    draftVisibility = v;
    draftPassword = '';
    if (v === 'members') void ensureGroups();
  }

  function pickImage() { fileInput?.click(); imageMenuOpen = false; }

  function insertImageUrl() {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? draftBody.length;
    const end = ta?.selectionEnd ?? draftBody.length;
    const before = draftBody.slice(0, start);
    const after = draftBody.slice(end);
    const md = '![]()';
    draftBody = before + md + after;
    setTimeout(() => {
      textareaEl?.focus();
      textareaEl?.setSelectionRange(start + 3, start + 3);
    }, 0);
    imageMenuOpen = false;
  }

  async function handleImageFile(file: File | undefined | null) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { error = '이미지 파일은 5MB 이하여야 해요.'; return; }
    uploading = true;
    error = '';
    try {
      const url = await uploadImage(file);
      if (editorMode === 'preview') {
        editorMode = 'raw';
        setTimeout(() => insertImage(url), 60);
      } else {
        insertImage(url);
      }
    } catch (e) {
      error = e instanceof Error ? e.message : '이미지 업로드에 실패했어요.';
    } finally {
      uploading = false;
    }
  }

  async function onImageSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    await handleImageFile(file);
  }

  function onEditorPaste(e: ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          void handleImageFile(file);
          return;
        }
      }
    }
    // 이미지가 아니면 기본 붙여넣기 유지 (텍스트)
  }

  // 텍스트로 래핑/목록/인용 삽입 — 커서 위치 기준
  function insertWrapped(prefix: string, suffix: string, fallback: string) {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? draftBody.length;
    const end = ta?.selectionEnd ?? draftBody.length;
    const selected = draftBody.slice(start, end);
    const before = draftBody.slice(0, start);
    const after = draftBody.slice(end);
    const replacement = selected ? `${prefix}${selected}${suffix}` : `${prefix}${fallback}${suffix}`;
    draftBody = before + replacement + after;
    setTimeout(() => {
      const el = textareaEl;
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = start + replacement.length;
    }, 0);
  }

  // 줄 단위 접두사 (목록/인용) — 선택한 줄마다 prefix 붙임
  function insertLinePrefix(prefix: string, fallback: string) {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? draftBody.length;
    const end = ta?.selectionEnd ?? draftBody.length;
    const selected = draftBody.slice(start, end);
    const before = draftBody.slice(0, start);
    const after = draftBody.slice(end);
    const lines = selected ? selected.split('\n') : [fallback];
    const inserted = lines.map((l) => (l.startsWith(prefix) ? l : `${prefix}${l}`)).join('\n');
    draftBody = before + inserted + after;
    setTimeout(() => {
      const el = textareaEl;
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = start + inserted.length;
    }, 0);
  }

  function insertFootnote() {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? draftBody.length;
    const end = ta?.selectionEnd ?? draftBody.length;
    // 숫자 자동 삽입 안 함 — 마커만 삽입, 순서는 자동으로 배정 (CSS counter)
    const md = '[* ';
    const before = draftBody.slice(0, start);
    const after = draftBody.slice(end);
    draftBody = before + md + after;
    setTimeout(() => {
      const el = textareaEl;
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = start + md.length;
    }, 0);
  }

  function insertLink() {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? draftBody.length;
    const end = ta?.selectionEnd ?? draftBody.length;
    const selected = draftBody.slice(start, end);
    const before = draftBody.slice(0, start);
    const after = draftBody.slice(end);
    // 링크는 비워서 넣고 — 사용자가 URL을 직접 입력 (선행 슬래시/기본 문자열이 남지 않도록). 선택 텍스트는 링크 텍스트로
    const inserted = `[[|${selected || '텍스트'}]]`;
    const cursor = start + '[['.length;
    draftBody = before + inserted + after;
    setTimeout(() => {
      const el = textareaEl;
      if (!el) return;
      el.focus();
      el.selectionStart = el.selectionEnd = cursor;
    }, 0);
  }

  function insertImage(url: string) {
    const md = `![이미지](${url})`;
    const ta = textareaEl;
    if (!ta) {
      draftBody = draftBody.trimEnd() + (draftBody.trim() ? '\n\n' : '') + md;
      return;
    }
    const start = ta.selectionStart ?? draftBody.length;
    const end = ta.selectionEnd ?? draftBody.length;
    const before = draftBody.slice(0, start);
    const needNewline = before && !before.endsWith('\n') ? '\n\n' : '';
    draftBody = before + needNewline + md + draftBody.slice(end);
    setTimeout(() => {
      ta.focus();
      ta.selectionStart = ta.selectionEnd = start + needNewline.length + md.length;
    }, 0);
  }

  async function saveEdit() {
    const docId = doc.id;
    const oldTitle = doc.title;
    const trimmed = draftTitle.trim();
    if (!trimmed) { error = '제목을 입력해 주세요.'; return; }
    if (!draftMemo.trim()) { error = '커밋 메시지를 입력해 주세요.'; return; }
    if (hasZalgo(trimmed)) { error = '이 제목은 조합 기호가 너무 많아요 (Zalgo?) — 깨끗한 제목을 입력해 주세요.'; return; }
    if (draftVisibility === 'password') {
      const pw = draftPassword.trim();
      if (!pw && !doc.hasPassword) { error = '비밀번호 문서는 4자 이상 비밀번호가 필요해요.'; return; }
      if (pw && pw.length < 4) { error = '비밀번호는 4자 이상이어야 해요.'; return; }
    }
    if (draftVisibility === 'members' && draftGroups.length === 0) {
      error = '멤버 공개는 그룹을 최소 1개 선택해야 해요.'; return;
    }
    error = '';
    saving = true;
    try {
      const payload: { title: string; body: string; visibility: 'public' | 'password' | 'members'; password?: string; groups?: number[]; memo?: string; expectedVersion?: number } = {
        title: trimmed,
        body: draftBody,
        visibility: draftVisibility,
        memo: draftMemo.trim(),
        ...(docId > 0 ? { expectedVersion: doc.version } : {}),
      };
      if (draftVisibility === 'password') {
        const pw = draftPassword.trim();
        if (pw) payload.password = pw;
      } else if (draftVisibility === 'members') {
        payload.groups = [...draftGroups];
      } else {
        payload.groups = [];
      }
      const saved = onSaveDraft ? await onSaveDraft(payload) : await updateDoc(docId, payload);
      editing = false;
      if (saved?.body !== undefined) fullDocBody = saved.body;
      if (docId > 0) sendEditingState(docId, false);
      draftMemo = '';
      // draft는 App이 DB에 생성한 문서 — 이 이후엔 doc.id가 실제 id로 바뀐다
      const historyId = saved?.id ?? docId;
      if (historyId > 0) void fetchDocHistory(historyId).then((items) => { history = items; }).catch(() => {});
      if (saved && saved.title && saved.title !== oldTitle && onTitleChange) {
        onTitleChange(saved.title);
      }
    } catch (e) {
      if (e instanceof DocConflictError) {
        conflictError = { message: e.message, freshDoc: (e.doc as Doc | null) ?? null };
        error = '';
      } else {
        error = e instanceof Error ? e.message : '저장에 실패했어요.';
      }
    } finally {
      saving = false;
    }
  }

  // 충돌 — 다른 사람이 먼저 저장한 경우 서버의 최신 데이터로 덮어쓰기
  function acceptConflict() {
    if (!conflictError?.freshDoc) return;
    const fresh = conflictError.freshDoc;
    fullDocBody = fresh.body;
    draftTitle = fresh.title;
    draftBody = fresh.body;
    draftVisibility = fresh.visibility;
    draftGroups = fresh.groups.map((g) => g.id);
    draftPassword = '';
    draftMemo = '';
    conflictError = null;
    editing = false;
    if (doc.id > 0) sendEditingState(doc.id, false);
    const row = store.docs.find((d) => d.id === fresh.id);
    if (row) Object.assign(row, fresh);
  }

  // 충돌 — 내 변경사항을 최신 버전으로 재저장
  async function overwriteWithMine() {
    if (!conflictError || !conflictError.freshDoc) return;
    const fresh = conflictError.freshDoc;
    conflictError = null;
    saving = true;
    try {
      const payload: { title: string; body: string; visibility: 'public' | 'password' | 'members'; password?: string; groups?: number[]; memo?: string; expectedVersion?: number } = {
        title: draftTitle.trim(),
        body: draftBody,
        visibility: draftVisibility,
        memo: draftMemo.trim(),
        expectedVersion: fresh.version ?? undefined,
      };
      if (draftVisibility === 'password') {
        const pw = draftPassword.trim();
        if (pw) payload.password = pw;
      } else if (draftVisibility === 'members') {
        payload.groups = [...draftGroups];
      } else {
        payload.groups = [];
      }
      const docId = doc.id;
      const saved = onSaveDraft ? await onSaveDraft(payload) : await updateDoc(docId, payload);
      if (saved) {
        if (saved.body !== undefined) fullDocBody = saved.body;
        editing = false;
        if (docId > 0) sendEditingState(docId, false);
        const historyId = saved?.id ?? docId;
        if (historyId > 0) void fetchDocHistory(historyId).then((items) => { history = items; }).catch(() => {});
      }
    } catch (e) {
      if (e instanceof DocConflictError) {
        conflictError = { message: e.message, freshDoc: (e.doc as Doc | null) ?? null };
      } else {
        error = e instanceof Error ? e.message : '저장에 실패했어요.';
      }
    } finally {
      saving = false;
    }
  }

  // table of contents from h1/h2/h3 in the markdown body — 편집 중에는 초안을 기준으로 실시간 반영
  const source = $derived(editing ? draftBody : docBody);
  const preprocessedSource = $derived(preprocessInlineFootnotes(source));
  const MAX_IMAGES = 20;
  const imageCount = $derived((source.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length);
  const imageLimitReached = $derived(imageCount >= MAX_IMAGES);
  // TOC — 헤딩 레벨 카운터 + 평문 텍스트 + 앵커 id (공유 도구)
  const toc = $derived(deriveToc(preprocessedSource));

  function onTocClick(i: number) {
    activeTocIndex = i;
    const headings = [...document.querySelectorAll('.doc-body h1, .doc-body h2, .doc-body h3')] as HTMLElement[];
    headings[i]?.scrollIntoView({ block: 'start', behavior: 'auto' });
  }

  // ---- 스크롤 스파이 — IntersectionObserver로 현재 섹션 추적 ----
  let activeTocIndex = $state(0);
  $effect(() => {
    if (!toc.length) { activeTocIndex = 0; return; }
    const headings = [...document.querySelectorAll('.doc-body h1, .doc-body h2, .doc-body h3')] as HTMLElement[];
    if (!headings.length) { activeTocIndex = 0; return; }
    const scroller = document.querySelector('.content');
    if (!scroller) return;
    const visible = new Set<number>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const i = headings.indexOf(entry.target as HTMLElement);
        if (i < 0) continue;
        if (entry.isIntersecting) visible.add(i);
        else visible.delete(i);
      }
      // 스크롤 끝에 도달하면 마지막 헤딩을 활성화
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      if (atBottom) {
        activeTocIndex = toc.length - 1;
        return;
      }
      if (visible.size === 0) {
        // no headings visible — fall back to the last heading above the threshold
        const scrollerTop = scroller.getBoundingClientRect().top;
        let idx = 0;
        for (let i = 0; i < headings.length; i++) {
          if (headings[i].getBoundingClientRect().top - scrollerTop <= 160) idx = i;
          else break;
        }
        activeTocIndex = Math.min(idx, toc.length - 1);
        return;
      }
      const sorted = [...visible].sort((a, b) => a - b);
      activeTocIndex = Math.min(sorted[0], toc.length - 1);
    }, { root: scroller, rootMargin: '-90px 0px -70% 0px', threshold: 0 });
    for (const h of headings) observer.observe(h);
    const onScroll = () => {
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      if (atBottom) activeTocIndex = toc.length - 1;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => { observer.disconnect(); scroller.removeEventListener('scroll', onScroll); };
  });

  // 마크다운 렌더러 옵션 — 코드 블록 + 각주
  const markdownRenderers = { code: CodeBlock, image: ImageBlock, footnoteRef: FootnoteRef, footnoteSection: FootnoteSection, linkText: LinkText, link: MarkdownLink };
  const markdownExtensions = [markedFootnote(), markedLinkText()];


  const children = $derived(store.docs.filter((d) => d.parent === doc.title));

  // 이력 표시 — 간략 날짜/시간
  function formatDateBrief(iso: string): string {
    const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z');
    const now = new Date();
    const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    if (sameDay) return `${hh}:${mi}`;
    return `${mm}/${dd} ${hh}:${mi}`;
  }
  // 하위 문서의 위젯은 최상위(루트)로 가르킴
  const topLevel = $derived(topLevelTitle(doc.title));

  // ---- 편집 중 커밋 메시지 — 저장 시 History로 기록 ----
  let draftMemo = $state('');
  let conflictError = $state<{ message: string; freshDoc: Doc | null } | null>(null);

  const visibilityLabel = $derived(doc.visibility === 'password' ? '일부공개' : doc.visibility === 'members' ? '멤버공개' : '공개');
  const visibilityDesc = $derived(
    doc.visibility === 'password'
      ? '비밀번호를 입력한 사용자만 볼 수 있어요'
      : doc.visibility === 'members'
        ? `선택한 그룹의 멤버만 볼 수 있어요`
        : '로그인한 모든 사용자에게 보임'
  );
  const visibilityIcon = $derived(doc.visibility === 'password' ? 'lock' : doc.visibility === 'members' ? 'users' : 'globe');
  const visibilityClass = $derived(doc.visibility === 'password' ? 'password' : doc.visibility === 'members' ? 'members' : 'public');

  const parentType = $derived(doc.parent ? docByTitle(doc.parent)?.type : null);
  const parentTypeName = $derived(parentType === '루트' ? 'root' : 'branch');
</script>

<div class="view-doc">
  <div class="layout" class:reading={readingMode}>
    <article class="article">
      <div class="doc-head">
        {#if editing}
          <div class="editor-title-row">
            <input
              bind:this={titleInput}
              class="editor-title"
              type="text"
              bind:value={draftTitle}
              placeholder="문서 제목"
              aria-label="문서 제목"
            />
          </div>
        {:else}
          <div class="doc-head-row">
            <h1>{doc.title}</h1>
            <button class="reading-btn" class:active={readingMode} type="button" onclick={toggleReading} aria-label="읽기 모드" title="읽기 모드 전환">
              <BookOpen size={14} strokeWidth={2.2} aria-hidden="true"/>
            </button>
            {#if authed && !doc.locked}
              <button class="edit-btn" type="button" onclick={requestEdit} aria-label="편집하기" title="편집하기">
                <Pencil size={13} strokeWidth={2.2} aria-hidden="true"/>
                편집
              </button>
            {/if}
            {#if authed && canLock && doc.visibility !== 'members'}
              <button class="lock-btn" type="button" class:has-password={doc.visibility === 'password'} onclick={() => { lockOpen = !lockOpen; passwordError = ''; setError = ''; }} aria-label="비밀번호 설정" title="비밀번호 설정">
                {#if doc.visibility === 'password'}<Lock size={13} strokeWidth={2.2}/>{:else}<Unlock size={13} strokeWidth={2.2}/>{/if}
                비밀번호
              </button>
            {/if}
            {#if authed && isAdmin}
              <button class="delete-btn" type="button" class:confirm={deleteConfirm} onclick={confirmDelete} disabled={deleting} aria-label="삭제" title="삭제">
                <Trash2 size={13} strokeWidth={2.2}/>
                {deleteConfirm ? '정말 삭제할까요?' : '삭제'}
              </button>
            {/if}
          </div>
        {/if}
        {#if doc.sub}<p class="doc-sub">{stripZalgo(doc.sub)}</p>{/if}
        <div class="doc-meta">
          <Badge type={doc.type} size={24}/>
          <span class="visibility-badge {visibilityClass}" title={visibilityDesc}>
            {#if visibilityIcon === 'lock'}<Lock size={11} strokeWidth={2.4}/>
            {:else if visibilityIcon === 'users'}<Users size={11} strokeWidth={2.4}/>
            {:else}<Globe size={11} strokeWidth={2.4}/>{/if}
            {visibilityLabel}
          </span>
          {#if doc.visibility === 'members' && doc.groups.length > 0}
            <span class="group-chips">{#each doc.groups as g (g.id)}<span class="group-chip">{g.name}</span>{/each}</span>
          {/if}
          {#if !doc.locked && presenceLocal.length > 0}
            <span class="presence-indicator" aria-label="이 문서를 보는 사람">
              {#each presenceLocal as p (p.userId)}
                {#if p.avatar}
                  <img class="presence-avatar presence-avatar-img" class:presence-avatar-editing={p.editing} src={p.avatar} alt="" title="{p.name}{p.editing ? ' (편집 중)' : ''}" width="22" height="22" loading="lazy" />
                {:else}
                  <span class="presence-avatar" class:presence-avatar-editing={p.editing} style="background-color: {p.color};" title="{p.name}{p.editing ? ' (편집 중)' : ''}">
                    {p.name?.trim()?.[0]?.toUpperCase() ?? '?'}
                  </span>
                {/if}
              {/each}
              <span class="presence-count">
                {presenceLocal.length}명 보고 있어요
              </span>
            </span>
          {/if}
          <button class="parent-pill" type="button" disabled={!doc.parent} onclick={() => { if (doc.parent) onCrumb(doc.parent!); }}>
            {#if doc.parent}
              {#if parentType}
                <span class="badge badge-light {parentTypeName}" aria-label={parentType}>
                  {#if parentTypeName === 'root'}<Anchor size={12} strokeWidth={2.2} aria-hidden="true"/>
                  {:else if parentTypeName === 'branch'}<GitBranch size={12} strokeWidth={2.2} aria-hidden="true"/>
                  {:else}<GitBranch size={12} strokeWidth={2.2} aria-hidden="true"/>
                  {/if}
                </span>
              {/if}
              상위문서 <strong>{doc.parent}</strong>
              <ChevronRight class="chev" size={11} strokeWidth={2.5}/>
            {:else}
              <span class="badge badge-light root" aria-label="최상위 문서">
                <Anchor size={12} strokeWidth={2.2} aria-hidden="true"/>
              </span>
              최상위 문서
            {/if}
          </button>
          <span class="meta-item">
            <Layers size={12} strokeWidth={2} aria-hidden="true"/>
            {doc.depth}단
          </span>
          <span class="meta-item">
            <Clock size={12} strokeWidth={2}/>
            {doc.updated} 수정
          </span>
          <span class="meta-item viewer-item">
            <Eye size={12} strokeWidth={2}/>
            {viewerCount}명 봤어요
          </span>
        </div>
        {#if lockOpen}
          <div class="lock-form">
            <span class="lock-form-icon"><KeyRound size={12} strokeWidth={2.4}/></span>
            <input
              type="password"
              bind:value={passwordInput}
              placeholder={doc.hasPassword ? '새 비밀번호 (비우면 변경 취소)' : '비밀번호 입력 (4자 이상)'}
              aria-label="문서 비밀번호"
              onkeydown={(e) => { if (e.key === 'Enter') void applyPassword(); if (e.key === 'Escape') lockOpen = false; }}
            />
            <button class="btn btn-accent btn-sm" type="button" disabled={setBusy} onclick={applyPassword}>{setBusy ? '저장 중…' : (doc.hasPassword ? '변경' : '설정')}</button>
            {#if doc.hasPassword}
              <button class="btn btn-ghost btn-sm" type="button" disabled={setBusy} onclick={clearPassword}>삭제</button>
            {/if}
            <button class="btn btn-ghost btn-sm" type="button" onclick={() => { lockOpen = false; passwordInput = ''; setError = ''; }}>취소</button>
          </div>
          {#if setError}
            <p class="lock-error" role="alert">{setError}</p>
          {/if}
        {/if}
      </div>



      {#if toc.length > 0}
        <nav class="mobile-toc" aria-label="목차">
          <div class="mobile-toc-label"><List size={11} strokeWidth={2.2}/> 목차</div>
          <ul class="mobile-toc-list">
            {#each toc as item, i (item.id)}
              <li><a href={`#${item.id}`} class:active={i === activeTocIndex} onclick={() => onTocClick(i)}><span class="toc-num">{item.number}</span>{item.text}</a></li>
            {/each}
          </ul>
        </nav>
      {/if}

      {#if doc.locked && doc.visibility === 'members'}
        <div class="doc-body password-gate">
          {#if !authed}
            <span class="password-gate-icon"><Lock size={22} strokeWidth={2}/></span>
            <p class="password-gate-title">로그인이 필요해요</p>
            <p class="password-gate-hint">멤버공개 문서예요. 로그인하고 그룹 멤버인지 확인해 주세요.</p>
            <button class="btn btn-accent" type="button" onclick={() => onRequireLogin?.()}>로그인하기</button>
          {:else}
            <span class="password-gate-icon"><Users size={22} strokeWidth={2}/></span>
            <p class="password-gate-title">멤버만 볼 수 있는 문서예요</p>
            <p class="password-gate-hint">이 문서는 아래 그룹의 멤버만 볼 수 있어요.</p>
            <div class="group-chips" style="justify-content: center; margin-top: 4px;">{#each doc.groups as g (g.id)}<span class="group-chip">{g.name}</span>{/each}</div>
            <p class="password-gate-hint" style="margin-top: 8px;">그룹 멤버가 아니면 이 문서를 볼 수 없어요. 관리자는 제한 없이 볼 수 있어요.</p>
          {/if}
        </div>
      {:else if doc.locked}
        <div class="doc-body password-gate">
          <span class="password-gate-icon"><Lock size={22} strokeWidth={2}/></span>
          <p class="password-gate-title">비밀번호가 설정된 문서예요</p>
          <p class="password-gate-hint">이 문서를 보기 위해 비밀번호를 입력해 주세요.</p>
          <form class="password-gate-form" onsubmit={(e) => { e.preventDefault(); void unlock(); }}>
            <input
              type="password"
              bind:value={passwordInput}
              placeholder="비밀번호"
              aria-label="문서 비밀번호"
              autocomplete="current-password"
            />
            <button class="btn btn-accent" type="submit" disabled={passwordBusy}>{passwordBusy ? '확인 중…' : '확인'}</button>
          </form>
          {#if passwordError}
            <p class="password-gate-error" role="alert">{passwordError}</p>
          {/if}
        </div>
      {:else if editing}
        <div class="doc-body editor-body-wrap">
          <div class="editor-toolbar">
            <div class="mode-toggle" role="tablist" aria-label="편집 모드">
              <button type="button" role="tab" aria-selected={editorMode === 'raw'} class:active={editorMode === 'raw'} onclick={() => editorMode = 'raw'}>RAW</button>
              <button type="button" role="tab" aria-selected={editorMode === 'preview'} class:active={editorMode === 'preview'} onclick={() => editorMode = 'preview'}>미리보기</button>
            </div>
            <div class="editor-image-dropdown" onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) imageMenuOpen = false; }}>
              <div class="editor-image-split">
                <button class="editor-image-btn" type="button" onclick={pickImage} disabled={uploading || imageLimitReached} aria-label="이미지 업로드" title={imageLimitReached ? `이미지만 최대 ${MAX_IMAGES}개` : '이미지 업로드 (Ctrl+V 붙여넣기)'}>
                  {#if uploading}<LoaderCircle size={13} class="spin" strokeWidth={2.4}/>{:else}<ImagePlus size={13} strokeWidth={2.2}/>{/if}
                  {uploading ? '업로드 중…' : `이미지 ${imageCount}/${MAX_IMAGES}`}
                </button>
                <button class="editor-image-chev" type="button" onclick={() => { imageMenuOpen = !imageMenuOpen; }} disabled={uploading || imageLimitReached} aria-label="이미지 추가 옵션" aria-expanded={imageMenuOpen}>
                  <ChevronDown size={13} strokeWidth={2.4}/>
                </button>
              </div>
              {#if imageMenuOpen}
                <div class="editor-image-panel" role="menu">
                  <button type="button" role="menuitem" onclick={pickImage}>
                    <ImagePlus size={13} strokeWidth={2.2}/>
                    파일 업로드
                  </button>
                  <button type="button" role="menuitem" onclick={insertImageUrl}>
                    <Link size={13} strokeWidth={2.2}/>
                    URL 붙여넣기
                  </button>
                </div>
              {/if}
            </div>
            <div class="editor-md-buttons" role="toolbar" aria-label="마크다운 삽입">
              <button class="editor-md-btn" type="button" onclick={() => insertWrapped('**', '**', '텍스트')} title="굵게" aria-label="굵게"><Bold size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={() => insertWrapped('*', '*', '텍스트')} title="기울임" aria-label="기울임"><Italic size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={() => insertWrapped('`', '`', 'code')} title="인라인 코드" aria-label="인라인 코드"><Code size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={() => insertWrapped('## ', '', '제목')} title="제목 (h2)" aria-label="제목"><Heading2 size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={() => insertLinePrefix('- ', '목록 항목')} title="목록" aria-label="목록"><List size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={() => insertLinePrefix('> ', '인용 텍스트')} title="인용" aria-label="인용"><Quote size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={insertFootnote} title="각주 추가" aria-label="각주 추가"><Superscript size={13} strokeWidth={2.2}/></button>
              <button class="editor-md-btn" type="button" onclick={insertLink} title="링크 추가" aria-label="링크 추가"><Link size={13} strokeWidth={2.2}/></button>
            </div>
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" class="editor-file-input" hidden bind:this={fileInput} onchange={onImageSelected} aria-hidden="true" />
            <div class="visibility-seg" role="radiogroup" aria-label="공개 유형">
              <button type="button" role="radio" aria-checked={draftVisibility === 'public'} class:active={draftVisibility === 'public'} onclick={() => setEditorVisibility('public')}>공개</button>
              <button type="button" role="radio" aria-checked={draftVisibility === 'password'} class:active={draftVisibility === 'password'} onclick={() => setEditorVisibility('password')}>일부공개</button>
              <button type="button" role="radio" aria-checked={draftVisibility === 'members'} class:active={draftVisibility === 'members'} onclick={() => setEditorVisibility('members')}>멤버공개</button>
            </div>
          </div>
          {#if draftVisibility === 'password'}
            <input
              type="password"
              class="editor-password"
              bind:value={draftPassword}
              placeholder={doc.hasPassword ? '새 비밀번호 (비우면 기존 유지)' : '4자 이상'}
              aria-label="문서 비밀번호"
              autocomplete="new-password"
            />
          {:else if draftVisibility === 'members'}
            {#if editorGroups.length === 0}
              <p class="editor-groups-empty">등록된 그룹이 없어요. 관리자가 프로필 → 그룹 관리에서 추가해 주세요.</p>
            {:else}
              <GroupPicker bind:selected={draftGroups} options={editorGroups} placeholder="그룹 검색" />
            {/if}
          {/if}
          {#if editorMode === 'raw'}
            <div class="editor-textarea-wrap">
              <textarea
                bind:this={textareaEl}
                class="editor-textarea"
                bind:value={draftBody}
                placeholder="마크다운으로 본문을 채워 보세요."
                aria-label="문서 본문 (마크다운)"
                spellcheck="false"
                maxlength="10000"
                onpaste={onEditorPaste}
                oninput={handleTypingInput}
              ></textarea>
              {#if otherCursor && caretStyle}
                <div class="virtual-caret" style="left: {caretStyle.x}px; top: {caretStyle.y}px" aria-hidden="true">
                  <span class="virtual-caret-label">{otherCursor.userName}</span>
                  <span class="virtual-caret-bar"></span>
                </div>
              {/if}
            </div>
          {:else}
            <div class="editor-preview doc-body"><SvelteMarkdown source={preprocessedSource} options={{ headerIds: true, breaks: true }} extensions={markdownExtensions} renderers={markdownRenderers} /></div>
          {/if}
          {#if conflictError}
            <div class="conflict-card" role="alert">
              <div class="conflict-card-head">
                <AlertTriangle size={15} strokeWidth={2.2} aria-hidden="true"/>
                <strong>다른 사람이 먼저 수정했어요</strong>
              </div>
              <p class="conflict-card-body">{conflictError.message}</p>
              <div class="conflict-card-actions">
                <button class="btn btn-ghost btn-sm" type="button" onclick={acceptConflict}>서버 변경사항 가져오기</button>
                <button class="btn btn-accent btn-sm" type="button" onclick={overwriteWithMine}>내 변경사항 덮어쓰기</button>
              </div>
            </div>
          {/if}
          <div class="editor-foot">
            <input
              class="editor-memo"
              type="text"
              required
              bind:value={draftMemo}
              placeholder="변경사항"
              maxlength="100"
              aria-label="커밋 메시지 (필수)"
            />
            {#if error}
              <p class="editor-error" role="alert">{error}</p>
            {/if}
            <button class="btn btn-ghost" type="button" onclick={cancelEdit}>취소</button>
            <button class="btn btn-accent" type="button" onclick={saveEdit} disabled={saving || !!conflictError}>{saving ? '저장 중…' : '저장'}</button>
          </div>
        </div>
      {:else}
        <div class="doc-body">
          {#if docBody.trim()}
            <SvelteMarkdown source={preprocessedSource} options={{ headerIds: true, breaks: true }} extensions={markdownExtensions} renderers={markdownRenderers} />
          {:else}
            <div class="doc-empty">
              <Layers size={28} strokeWidth={1.6} aria-hidden="true"/>
              <p><strong>내용이 비어 있어요</strong></p>
              <small>마크다운으로 본문을 채워 보세요.</small>
            </div>
          {/if}
        </div>
      {/if}

      {#if history.length > 0}
        <div class="mobile-history">
          <button class="mobile-history-title" type="button" onclick={() => historyExpanded = !historyExpanded} aria-expanded={historyExpanded}>
            <History size={11} strokeWidth={2.2}/> History
            <span class="mobile-history-count">{history.length}건</span>
            <ChevronRight size={13} strokeWidth={2.4} class="mobile-history-chevron{historyExpanded ? ' open' : ''}"/>
          </button>
          {#if historyExpanded}
            <ul class="mobile-history-list" transition:slide={{ duration: 220 }}>
              {#each history.slice(0, 20) as h (h.id)}
                <li>
                  <button class="mobile-history-item" type="button" onclick={() => openHistoryDetail(h)} aria-label="이 이력 상세 보기">
                    <div class="history-body">
                      <div class="history-header">
                        <ProfileIdentity name={h.user?.name ?? '시스템'} avatar={h.user?.avatar ?? null} primaryGroupName={h.user?.primary_group?.name} size="xs" />
                        <span class="history-time">{formatDateBrief(h.at)}</span>
                      </div>
                      <div class="history-changes">{h.changes}</div>
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          {:else}
            <button class="mobile-history-preview" type="button" onclick={() => openHistoryDetail(history[0])} aria-label="이 이력 상세 보기">
              <div class="history-body">
                <div class="history-header">
                  <ProfileIdentity name={history[0].user?.name ?? '시스템'} avatar={history[0].user?.avatar ?? null} primaryGroupName={history[0].user?.primary_group?.name} size="xs" />
                  <span class="history-time">{formatDateBrief(history[0].at)}</span>
                </div>
                <div class="history-changes">{history[0].changes}</div>
              </div>
            </button>
          {/if}
        </div>
      {/if}
    </article>

    <aside class="rail">


      <button class="rail-card parent" type="button" onclick={() => topLevel && onCrumb(topLevel)} aria-label={topLevel ? `최상위 문서 ${topLevel}로 이동` : '최상위 문서'}>
        <div class="parent-icon">
          <Anchor size={16} strokeWidth={2}/>
        </div>
        <div class="parent-body">
          <div class="pb-title">{topLevel ?? '루트 문서'}</div>
          <div class="pb-sub">{topLevel && topLevel !== doc.title ? '최상위 문서 · History ' + history.length + '건' : '최상위 문서'}</div>
        </div>
        <ChevronRight size={14} color="#a8a29e" strokeWidth={2.5} style="flex-shrink:0;"/>
      </button>
      {#if children.length > 0}
        <div class="rail-card children-card">
          <button class="children-title children-title-btn" type="button" onclick={() => childrenExpanded = !childrenExpanded} aria-expanded={childrenExpanded} aria-label="하위 문서 목록 펼치기/접기">
            <GitBranch size={11} strokeWidth={2.2} aria-hidden="true"/>
            하위 문서
            <span class="children-count">{children.length}</span>
            {#if children.length > 3}
              <ChevronRight size={13} strokeWidth={2.4} class="history-chevron{childrenExpanded ? ' open' : ''}"/>
            {/if}
          </button>
          <ul class="children-list">
            {#each (childrenExpanded ? children : children.slice(0, 3)) as c (c.id)}
              <li>
                <button class="child-row" type="button" onclick={() => onCrumb(c.title)}>
                  <Badge type={c.type} size={20}/>
                  <span class="child-title">{c.title}</span>
                </button>
              </li>
            {/each}
          </ul>
          {#if children.length > 3}
            <button class="children-toggle" type="button" onclick={() => childrenExpanded = !childrenExpanded}>
              {childrenExpanded ? '접기' : `+${children.length - 3}개 더 보기`}
            </button>
          {/if}
        </div>
      {/if}
      <div class="rail-card history-card">
        <button class="rail-title rail-title-btn" type="button" onclick={() => historyExpanded = !historyExpanded} aria-expanded={historyExpanded}>
          <History size={11} strokeWidth={2.2}/>
          History
          {#if history.length > 0}
            <span class="rail-history-count">{history.length}</span>
          {/if}
          <ChevronRight size={13} strokeWidth={2.4} class="history-chevron{historyExpanded ? ' open' : ''}"/>
        </button>
        {#if history.length > 0}
          {#if historyExpanded}
            <ul class="history-list" transition:slide={{ duration: 220 }}>
              {#each history.slice(0, 20) as h (h.id)}
                <li>
                  <button class="history-item" type="button" onclick={() => openHistoryDetail(h)} aria-label="이 이력 상세 보기">
                    <div class="history-body">
                      <div class="history-header">
                        <ProfileIdentity name={h.user?.name ?? '시스템'} avatar={h.user?.avatar ?? null} primaryGroupName={h.user?.primary_group?.name} size="xs" />
                        <span class="history-time">{formatDateBrief(h.at)}</span>
                      </div>
                      <div class="history-changes">{h.changes}</div>
                    </div>
                  </button>
                </li>
              {/each}
            </ul>
          {:else}
            <button class="history-preview" type="button" onclick={() => openHistoryDetail(history[0])} aria-label="이 이력 상세 보기">
              <div class="history-body">
                <div class="history-header">
                  <ProfileIdentity name={history[0].user?.name ?? '시스템'} avatar={history[0].user?.avatar ?? null} primaryGroupName={history[0].user?.primary_group?.name} size="xs" />
                  <span class="history-time">{formatDateBrief(history[0].at)}</span>
                </div>
                <div class="history-changes">{history[0].changes}</div>
              </div>
            </button>
          {/if}
        {:else}
          <div class="history-empty">아직 History가 없어요.</div>
        {/if}
      </div>

      {#if toc.length > 0}
        <div class="rail-toc-block">
          <div class="rail-title">
            <List size={11} strokeWidth={2.2}/>
            목차
          </div>
          <ul class="toc-list">
            {#each toc as item, i (item.id)}
              <li data-level={item.level}><a href={`#${item.id}`} class:active={i === activeTocIndex} onclick={() => onTocClick(i)}><span class="toc-num">{item.number}</span>{item.text}</a></li>
            {/each}
          </ul>
        </div>
      {/if}
      {#if isAdmin && rollbackError}
        <p class="history-error" role="alert">{rollbackError}</p>
      {/if}
    </aside>
  </div>
</div>

{#if selectedHistoryItem}
  <button class="history-scrim" type="button" aria-label="닫기" transition:fade={{ duration: 180 }} onclick={closeHistoryDetail}></button>
  <div class="history-modal" role="dialog" aria-modal="true" aria-labelledby="history-modal-title" transition:scale={{ duration: 200, start: 0.94, opacity: 0 }}>
    <button class="history-modal-close" type="button" aria-label="닫기" onclick={closeHistoryDetail}><X size={15} strokeWidth={2.6}/></button>
    {#if canEditHistory && !historyEditing}
      <button class="history-modal-edit" type="button" aria-label="커밋 메시지 수정" title="커밋 메시지 수정" onclick={startHistoryEdit}><Pencil size={13} strokeWidth={2.2}/></button>
    {/if}
    <div class="history-modal-head">
      <div class="history-modal-body">
        <h2 class="history-modal-title" id="history-modal-title"><ProfileIdentity name={selectedHistoryItem.user?.name ?? '시스템'} avatar={selectedHistoryItem.user?.avatar ?? null} primaryGroupName={selectedHistoryItem.user?.primary_group?.name} size="md" /></h2>
        <p class="history-modal-meta">{selectedHistoryItem.timeAgo} · {selectedHistoryItem.action}</p>
      </div>
    </div>
    {#if historyEditing}
      <form class="history-edit-form" onsubmit={(e) => { e.preventDefault(); void saveHistoryEdit(); }}>
        <textarea
          class="history-edit-input"
          bind:value={historyEditDraft}
          aria-label="커밋 메시지"
          maxlength="200"
          rows="2"
          onkeydown={(e) => { if (e.key === 'Escape') { cancelHistoryEdit(); } }}
        ></textarea>
        {#if historyEditError}
          <p class="history-edit-error" role="alert">{historyEditError}</p>
        {/if}
        <div class="history-edit-actions">
          <button class="btn btn-ghost btn-sm" type="button" onclick={cancelHistoryEdit}>취소</button>
          <button class="btn btn-accent btn-sm" type="submit" disabled={historyEditBusy}>{historyEditBusy ? '저장 중…' : '저장'}</button>
        </div>
      </form>
    {:else}
      <p class="history-modal-changes">{selectedHistoryItem.changes}</p>
    {/if}
    {#if selectedHistoryItem.diff || historyDiff}
      <div class="history-modal-diff">
        <span class="history-modal-diff-label">DIFF {selectedHistoryItem.diff ? `(${selectedHistoryItem.diff})` : ''}</span>
        {#if historyDiff === null}
          <p class="history-modal-diff-plain">{selectedHistoryItem.diff}</p>
        {:else if historyDiff.loading}
          <p class="history-modal-diff-loading">DIFF 불러오는 중…</p>
        {:else if historyDiff.error}
          <p class="history-modal-diff-error" role="alert">{historyDiff.error}</p>
        {:else}
          <div class="history-modal-diff-lines">
            {#each historyDiff.lines as line, i (i)}
              <div class="diff-line diff-line-{line.type}">
                <span class="diff-sign">{line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}</span>
                <span class="diff-text">{line.line}</span>
              </div>
            {/each}
            {#if historyDiff.overflow > 0}
              <div class="diff-line diff-line-more"><span class="diff-text">… 외 {historyDiff.overflow}줄</span></div>
            {/if}
            {#if historyDiff.lines.length === 0}
              <div class="diff-line diff-line-more"><span class="diff-text">줄 단위 변경 없음</span></div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
    <div class="history-modal-actions">
      {#if isAdmin && selectedHistoryItem.revisionId}
        <button class="btn btn-accent" type="button" disabled={rollingBack === selectedHistoryItem.id} onclick={doRollback}>
          {rollingBack === selectedHistoryItem.id ? '롤백 중…' : '되돌리기'}
        </button>
      {/if}
      <button class="btn btn-ghost" type="button" onclick={closeHistoryDetail}>닫기</button>
    </div>
  </div>
{/if}

{#if showRequestModal && editRequestRequester}
  <button class="editor-modal-scrim" type="button" aria-label="닫기" onclick={cancelRequest}></button>
  <div class="editor-modal request-modal" role="dialog" aria-modal="true" aria-labelledby="request-modal-title">
    <div class="editor-modal-head">
      <strong id="request-modal-title">{editRequestRequester.name}</strong>
      <span class="editor-modal-sub">님이 수정 중이에요</span>
    </div>
    {#if editRequestPendingForMe}
      {#if requestTimedOut}
        <p class="editor-modal-body"><AlertTriangle size={12} strokeWidth={2.4} aria-hidden="true"/> 응답이 없습니다…</p>
        <div class="editor-modal-actions">
          <button class="btn btn-ghost" type="button" onclick={cancelRequest}>취소</button>
          <button class="btn btn-accent" type="button" onclick={retryRequest}>다시 시도</button>
        </div>
      {:else}
        <p class="editor-modal-body"><LoaderCircle size={12} class="spin" strokeWidth={2.4} aria-hidden="true"/> 수락 대기 중…</p>
        <div class="editor-modal-actions">
          <button class="btn btn-ghost" type="button" onclick={cancelRequest}>취소</button>
          <button class="btn btn-accent" type="button" disabled>요청 중…</button>
        </div>
      {/if}
    {:else}
      <p class="editor-modal-body">라이브 투게더를 요청할까요?</p>
      <div class="editor-modal-actions">
        <button class="btn btn-ghost" type="button" onclick={cancelRequest}>취소</button>
        <button class="btn btn-accent" type="button" onclick={sendRequest}>요청</button>
      </div>
    {/if}
  </div>
{/if}

{#if showEditModal && editRequester}
  <button class="editor-modal-scrim" type="button" aria-label="닫기" onclick={() => handleModal(true)}></button>
  <div class="editor-modal" role="dialog" aria-modal="true" aria-labelledby="editor-modal-title">
    <div class="editor-modal-head">
      <strong id="editor-modal-title">{editRequester.requesterName ?? '사용자'}</strong>
      <span class="editor-modal-sub">님이 편집하려고 해요</span>
    </div>
    <p class="editor-modal-body">다른 사용자가 이 문서를 편집하려고 합니다. 계속 편집할까요?</p>
    <div class="editor-modal-actions">
      <button class="btn btn-ghost" type="button" onclick={() => handleModal(false)}>거절</button>
      <button class="btn btn-accent" type="button" onclick={() => handleModal(true)}>수락</button>
    </div>
  </div>
{/if}

{#if editToast}
  <div class="doc-toast" role="status" aria-live="polite">
    <span class="doc-toast-text">{editToast}</span>
    <button class="doc-toast-close" type="button" aria-label="알림 닫기" onclick={() => { editToast = ''; }}>×</button>
  </div>
{/if}

