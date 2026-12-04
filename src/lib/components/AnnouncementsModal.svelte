<script lang="ts">
  import { X, Megaphone, Trash2, LoaderCircle } from 'lucide-svelte';
  import { fade, scale } from 'svelte/transition';
  import type { Announcement } from '../store.svelte';
  import { formatTimeAgo } from '../utils';

  let {
    announcements,
    isAdmin,
    onClose,
    onDelete,
  }: {
    announcements: Announcement[];
    isAdmin: boolean;
    onClose: () => void;
    onDelete: (id: number) => Promise<void>;
  } = $props();

  let deletingId = $state<number | null>(null);

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') onClose();
  }

  async function remove(id: number) {
    deletingId = id;
    try {
      await onDelete(id);
    } finally {
      deletingId = null;
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<button class="announce-scrim" type="button" aria-label="닫기" transition:fade={{ duration: 180 }} onclick={onClose}></button>
<div class="announce-modal" role="dialog" aria-modal="true" aria-labelledby="announce-modal-title" transition:scale={{ duration: 200, start: 0.96, opacity: 0 }}>
  <div class="announce-modal-head">
    <span class="announce-modal-icon" aria-hidden="true"><Megaphone size={16} strokeWidth={2.2}/></span>
    <h2 class="announce-modal-title" id="announce-modal-title">공지사항</h2>
    <button class="announce-modal-close" type="button" aria-label="닫기" onclick={onClose}><X size={15} strokeWidth={2.6}/></button>
  </div>

  {#if announcements.length === 0}
    <p class="announce-modal-empty">등록된 공지가 없어요.</p>
  {:else}
    <ul class="announce-modal-list">
      {#each announcements as a (a.id)}
        <li class="announce-modal-item">
          <div class="announce-modal-body">
            <p class="announce-modal-text">{a.body}</p>
            <div class="announce-modal-meta">
              <span class="announce-modal-author">{a.author_name}</span>
              <span class="announce-modal-time">{formatTimeAgo(a.created_at)}</span>
            </div>
          </div>
          {#if isAdmin}
            <button class="announce-modal-delete" type="button" onclick={() => remove(a.id)} disabled={deletingId === a.id} aria-label="공지 삭제" title="공지 삭제">
              {#if deletingId === a.id}<LoaderCircle size={12} class="spin" strokeWidth={2.4}/>{:else}<Trash2 size={13} strokeWidth={2.2}/>{/if}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
