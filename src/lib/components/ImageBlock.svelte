<script lang="ts">
  // 문서/패치노트 이미지 — 로딩 스켈레톤 + 로드 실패 상태
  import { ImageOff } from 'lucide-svelte';

  let { href = '', title = '', text = '' }: { href?: string; title?: string; text?: string } = $props();
  let status = $state<'loading' | 'loaded' | 'error'>('loading');

  // 동일 href 재사용 시 스켈레톤 리셋 (부모가 내용을 바꾸면 effect가 다시 돈다)
  $effect(() => {
    const h = href;
    status = 'loading';
    void h;
  });
</script>

<span class="doc-img-wrap">
  {#if status === 'loading'}
    <span class="doc-img-skeleton" role="progressbar" aria-label="이미지 로딩 중"></span>
  {/if}
  {#if status === 'error'}
    <span class="doc-img-error" role="img" aria-label="이미지 로드 실패{text ? `: ${text}` : ''}">
      <ImageOff size={18} strokeWidth={2.2} aria-hidden="true" />
      <span>이미지 로드 실패</span>
      {#if text}<small>{text}</small>{/if}
    </span>
  {/if}
  {#if status !== 'error'}
    <img
      class="doc-img"
      class:loaded={status === 'loaded'}
      src={href}
      alt={text}
      title={title}
      loading="lazy"
      decoding="async"
      onload={() => { status = 'loaded'; }}
      onerror={() => { status = 'error'; }}
    />
  {/if}
</span>
