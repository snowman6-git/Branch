<script lang="ts">
  import { GraduationCap, ListChecks, Construction } from 'lucide-svelte';
  import PageHead from './PageHead.svelte';

  let { kind }: { kind: 'tutorial' | 'patchnotes' } = $props();

  const isTutorial = $derived(kind === 'tutorial');
  const title = $derived(isTutorial ? '튜토리얼' : '패치노트');
  const hint = $derived(isTutorial ? '아직 튜토리얼 내용이 없어요.' : '아직 패치노트 내용이 없어요.');
</script>

<PageHead kicker={isTutorial ? '가이드' : '업데이트'} title={title} subtitle={hint}>
  <div class="side-placeholder">
    <span class="side-placeholder-icon" aria-hidden="true">
      {#if isTutorial}<GraduationCap size={28} strokeWidth={1.8}/>{:else}<ListChecks size={28} strokeWidth={1.8}/>{/if}
    </span>
    <p class="side-placeholder-title">준비 중</p>
    <p class="side-placeholder-hint">
      {isTutorial
        ? '튜토리얼은 브랜치를 처음 사용하는 사람들을 위한 안내문이에요. 준비 중인 내용이 여기에 표시돼요.'
        : '패치노트는 앱의 변경 사항을 기록하는 곳이에요. 준비 중인 내용이 여기에 표시돼요.'}
    </p>
    <div class="side-placeholder-foot">
      <Construction size={14} strokeWidth={2} aria-hidden="true"/>
      <span>내용 준비 중</span>
    </div>
  </div>
</PageHead>
