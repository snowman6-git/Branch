<script lang="ts">
  // 프로필 식별 — 아바타 + 이름 + 대표 그룹 뱃지 (+ 서브텍스트) — 공통
  import Avatar from './Avatar.svelte';
  import PrimaryGroupBadge from './PrimaryGroupBadge.svelte';

  let {
    name,
    avatar = null,
    initial,
    primaryGroupName = null,
    subtitle = '',
    size = 'sm',
  }: {
    name: string;
    avatar?: string | null;
    initial?: string;
    primaryGroupName?: string | null;
    subtitle?: string;
    size?: 'xs' | 'sm' | 'md';
  } = $props();
</script>

<span class="profile-identity">
  <Avatar {size} name={name} {avatar} {initial} />
  <span class="profile-identity-text">
    <span class="profile-identity-name">{name}<PrimaryGroupBadge groupName={primaryGroupName} /></span>
    {#if subtitle}<span class="profile-identity-subtitle">{subtitle}</span>{/if}
  </span>
</span>
