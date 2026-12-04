<script lang="ts">
  import { X, Clock } from 'lucide-svelte';
  import { slide, fade } from 'svelte/transition';

  let { count, onClick, onDismiss }: { count: number; onClick: () => void; onDismiss: () => void } = $props();
</script>

{#if count > 0}
  <button
    class="toast"
    type="button"
    transition:slide={{ duration: 260, axis: 'y' }}
    onclick={onClick}
    aria-label={`가입 요청 ${count}건이 대기 중이에요. 클릭하면 가입 승인 섹션으로 이동해요.`}
  >
    <span class="toast-icon" aria-hidden="true"><Clock size={16} strokeWidth={2.2}/></span>
    <span class="toast-body">
      <span class="toast-title">가입 요청 {count}건</span>
      <span class="toast-sub">관리자 승인이 필요해요</span>
    </span>
    <span
      class="toast-close"
      role="button"
      tabindex="-1"
      aria-label="알림 닫기"
      onclick={(e) => { e.stopPropagation(); onDismiss(); }}
      onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onDismiss(); } }}
    ><X size={13} strokeWidth={2.6}/></span>
  </button>
{/if}
