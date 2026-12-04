<script lang="ts">
  import PageHead from '../PageHead.svelte';

  let {
    kicker = '관리자',
    title,
    subtitle = '',
  }: {
    kicker?: string;
    title: string;
    subtitle?: string;
  } = $props();
</script>

<PageHead {kicker} {title} {subtitle}>
  <slot />
</PageHead>
