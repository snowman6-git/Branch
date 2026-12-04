<script lang="ts">
  import type { Snippet } from 'svelte';
  import { classifyLink, normalizeLink } from '../linkGuard';

  interface Props {
    href?: string;
    title?: string;
    children?: Snippet;
  }

  const { href = '', title, children }: Props = $props();

  const normalized = $derived(normalizeLink(href));
  const kind = $derived(classifyLink(normalized));
  const safe = $derived(kind === 'blocked' || kind === 'empty' ? '' : normalized);
</script>

{#if safe}
  <a href={safe} {title}>{@render children?.()}</a>
{:else}
  {@render children?.()}
{/if}
