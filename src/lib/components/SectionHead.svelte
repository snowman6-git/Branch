<script lang="ts">
  // 섹션 헤더 — 아이콘? + 제목 + 액션? + 카운트 뱃지
  import type { Snippet } from 'svelte';

  let {
    title,
    icon,
    actions,
    countText,
    marginBottom = true,
  }: {
    title: string;
    icon?: Snippet;
    actions?: Snippet;
    countText?: string;
    marginBottom?: boolean;
  } = $props();
</script>

<div class="section-head" class:section-head-mb={marginBottom}>
  {#if icon}<span class="section-head-icon">{@render icon?.()}</span>{/if}
  <span class="section-head-title">{title}</span>
  {#if actions}<span class="section-head-actions">{@render actions?.()}</span>{/if}
  {#if countText}<span class="count-badge">{countText}</span>{/if}
</div>
