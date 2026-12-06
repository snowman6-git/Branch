<script lang="ts">
  import { Anchor, GitBranch } from 'lucide-svelte';
  import type { DocType } from '../types';
  const iconCls = (t: DocType) => (t === '루트' ? 'root' : 'branch');
  let { type, size = 24 }: { type: DocType; size?: number } = $props();
  let icon = $derived(iconCls(type));
  let svgSize = $derived(Math.max(10, Math.round(size * 0.5)));
</script>

{#if icon === 'root'}
  <span class="badge-light root" aria-label={type} style="width:{size}px;height:{size}px;min-width:{size}px">
    <Anchor size={svgSize} strokeWidth={2.2} aria-hidden="true"/>
  </span>
{:else if icon === 'branch'}
  <span class="badge-light branch" aria-label={type} style="width:{size}px;height:{size}px;min-width:{size}px">
    <GitBranch size={svgSize} strokeWidth={2.2} aria-hidden="true"/>
  </span>
{:else}
  <span class="badge-light branch" aria-label={type} style="width:{size}px;height:{size}px;min-width:{size}px">
    <GitBranch size={svgSize} strokeWidth={2.2} aria-hidden="true"/>
  </span>
{/if}
