<script lang="ts">
  // 프로필 푸터 — 사이드바/드로워 공통 패턴 (아바타 + 이름 + 그룹 뱃지 + 역할)
  import ProfileIdentity from './ProfileIdentity.svelte';
  import { ChevronRight } from 'lucide-svelte';

  let {
    name,
    initial,
    avatar,
    role,
    primaryGroupName,
    onClick,
  }: {
    name: string;
    initial?: string;
    avatar: string | null;
    role: string;
    primaryGroupName?: string | null;
    onClick: () => void;
  } = $props();
</script>

<button class="sidebar-foot" type="button" onclick={onClick} aria-label="프로필 설정">
  <ProfileIdentity {name} {avatar} {initial} primaryGroupName={primaryGroupName} subtitle={role} size="sm" />
  <ChevronRight class="foot-chev" size={13} strokeWidth={2.5}/>
</button>
