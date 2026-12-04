<script lang="ts">
  import { ExternalLink, X } from 'lucide-svelte';
  import { fade, scale } from 'svelte/transition';
  import { linkModal } from '../linkModal.svelte';

  // 표시용 디코딩 — 네비게이션은 원본 href 그대로
  const displayHref = $derived.by(() => {
    const href = linkModal.href;
    if (!href) return '';
    try {
      return decodeURIComponent(href);
    } catch {
      return href;
    }
  });
</script>

{#if linkModal.href}
  <button class="link-scrim" type="button" aria-label="닫기" transition:fade={{ duration: 180 }} onclick={() => linkModal.close()}></button>
  <div class="link-modal" role="alertdialog" aria-modal="true" aria-labelledby="link-modal-title" transition:scale={{ duration: 200, start: 0.94, opacity: 0 }}>
    <button class="link-modal-close" type="button" aria-label="닫기" onclick={() => linkModal.close()}>
      <X size={15} strokeWidth={2.6}/>
    </button>
    <span class="link-modal-icon" aria-hidden="true"><ExternalLink size={22} strokeWidth={2.2}/></span>
    <h2 class="link-modal-title" id="link-modal-title">새 사이트로 이동할까요?</h2>
    <p class="link-modal-url">{displayHref}</p>
    <p class="link-modal-hint">외부 사이트로 이동해요. 링크를 신뢰하다면 이동하세요.</p>
    <div class="link-modal-actions">
      <button class="btn btn-ghost" type="button" onclick={() => linkModal.close()}>취소</button>
      <button class="btn btn-accent" type="button" onclick={() => linkModal.confirm()}>이동</button>
    </div>
  </div>
{/if}
