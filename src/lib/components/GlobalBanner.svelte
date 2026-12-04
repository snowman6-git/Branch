<script lang="ts">
  import { Megaphone, X, Plus, LoaderCircle, Trash2, ChevronRight } from 'lucide-svelte';
  import { fade, slide } from 'svelte/transition';
  import type { Announcement } from '../store.svelte';

  let {
    announcement,
    isAdmin,
    onCreate,
    onDelete,
    onOpenModal,
  }: {
    announcement: Announcement | null;
    isAdmin: boolean;
    onCreate: (body: string) => Promise<void>;
    onDelete: (id: number) => Promise<void>;
    onOpenModal: () => void;
  } = $props();

  // 유저별 닫기 — 공지 id별로 localStorage 기록 (새 공지 도착 시 자동 초기화)
  function readDismissedId(): number | null {
    try { return Number(localStorage.getItem('branch-banner-dismissed') || '0') || null; } catch { return null; }
  }
  let dismissedId = $state<number | null>(readDismissedId());
  let draft = $state('');
  let editing = $state(false);
  let saving = $state(false);
  let deleting = $state(false);
  let error = $state('');

  async function submit() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    saving = true;
    error = '';
    try {
      await onCreate(trimmed);
      draft = '';
      editing = false;
    } catch (e) {
      error = e instanceof Error ? e.message : '공지를 등록하지 못했어요.';
    } finally {
      saving = false;
    }
  }

  async function remove() {
    if (!announcement) return;
    deleting = true;
    try {
      await onDelete(announcement.id);
    } finally {
      deleting = false;
    }
  }

  function dismiss() {
    if (!announcement) return;
    dismissedId = announcement.id;
    try { localStorage.setItem('branch-banner-dismissed', String(announcement.id)); } catch {}
  }

  const visible = $derived(announcement && announcement.id !== dismissedId);
  const visibleText = $derived(announcement ? announcement.body : '');
</script>

{#if announcement || isAdmin}
  <div class="global-banner" transition:slide={{ duration: 220, axis: 'y' }} role="status" aria-label="전역 공지">
    {#if announcement && visible}
      <button class="global-banner-main" type="button" onclick={onOpenModal} aria-label="공지 전체 보기">
        <span class="global-banner-icon" aria-hidden="true"><Megaphone size={14} strokeWidth={2.2}/></span>
        <span class="global-banner-label">공지</span>
        <span class="global-banner-text" title={visibleText}>{visibleText}</span>
        <ChevronRight size={12} strokeWidth={2.4} class="global-banner-chevron" aria-hidden="true"/>
      </button>
    {/if}
    <div class="global-banner-actions">
      {#if isAdmin}
        {#if editing}
          <form class="global-banner-form" onsubmit={(e) => { e.preventDefault(); void submit(); }}>
            <input
              class="global-banner-input"
              type="text"
              bind:value={draft}
              placeholder="공지 내용 (300자 이내)"
              maxlength="300"
              aria-label="새 공지 내용"
              autofocus
              onkeydown={(e) => { if (e.key === 'Escape') { editing = false; draft = ''; error = ''; } }}
            />
            {#if error}<span class="global-banner-error" role="alert">{error}</span>{/if}
            <button class="global-banner-btn global-banner-btn-primary" type="submit" disabled={saving || !draft.trim()}>
              {#if saving}<LoaderCircle size={12} class="spin" strokeWidth={2.4}/>{/if}
              등록
            </button>
            <button class="global-banner-btn" type="button" onclick={() => { editing = false; draft = ''; error = ''; }}>취소</button>
          </form>
        {:else}
          <button class="global-banner-btn" type="button" onclick={() => { editing = true; draft = ''; error = ''; }} aria-label="새 공지 추가" title="새 공지 추가">
            <Plus size={13} strokeWidth={2.4}/>
            <span class="global-banner-btn-label">공지 추가</span>
          </button>
          {#if announcement && visible}
            <button class="global-banner-btn global-banner-delete" type="button" onclick={remove} disabled={deleting} aria-label="공지 삭제" title="공지 삭제">
              {#if deleting}<LoaderCircle size={12} class="spin" strokeWidth={2.4}/>{:else}<Trash2 size={12} strokeWidth={2.2}/>{/if}
            </button>
          {/if}
        {/if}
      {/if}
      {#if announcement && visible}
        <button class="global-banner-btn global-banner-close" type="button" onclick={dismiss} aria-label="공지 닫기" title="공지 닫기">
          <X size={13} strokeWidth={2.6}/>
        </button>
      {/if}
    </div>
  </div>
{/if}
