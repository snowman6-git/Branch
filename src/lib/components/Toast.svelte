<script lang="ts">
  import { X, Clock } from 'lucide-svelte';
  import { slide } from 'svelte/transition';

  let { count, icon = 'clock', title, subtitle, onClick, onDismiss }: {
    count: number;
    icon?: 'clock' | 'bell';
    title: string;
    subtitle: string;
    onClick: () => void;
    onDismiss: () => void;
  } = $props();
</script>

{#if count > 0}
  <button
    class="toast"
    type="button"
    transition:slide={{ duration: 260, axis: 'y' }}
    onclick={onClick}
    aria-label={`${title}이(가) 있습니다. 클릭하면 페이지로 이동해요.`}
  >
    <span class="toast-icon" aria-hidden="true"><Clock size={16} strokeWidth={2.2}/></span>
    <span class="toast-body">
      <span class="toast-title">{title}</span>
      <span class="toast-sub">{subtitle}</span>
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
