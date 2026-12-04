<script lang="ts">
  // 공통 아바타 — 이미지가 있으면 표시, 없으면 이니셜
  // size: 'xs' | 'sm' | 'md' | 'lg' | 'xl' — 크기 프리셋
  let {
    avatar,
    name = '',
    size = 'md',
    initial,
  }: {
    avatar: string | null | undefined;
    name?: string;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    initial?: string;
  } = $props();

  const fallback = $derived((initial || name.trim()[0] || '?').toUpperCase());
</script>

<span class="avatar avatar-{size}" aria-label={name} role="img">
  {#if avatar}
    <img src={avatar} alt={name} />
  {:else}
    {fallback}
  {/if}
</span>
