<script lang="ts">
  import { classifyLink, normalizeLink } from '../linkGuard';

  interface Props {
    link?: string;
    text?: string;
    streamingText?: string;
  }

  const { link = '', text = '' }: Props = $props();

  // URL 안전성 — blocked 스킴(javascript:/data: 등)은 렌더링하지 않는다
  const normalized = $derived(normalizeLink(link));
  const kind = $derived(classifyLink(normalized));
  const safeLink = $derived(kind === 'blocked' || kind === 'empty' ? '' : normalized);
  // 표시 텍스트도 디코딩 — 원본 URL이 그대로 노출되는 경우
  const displayText = $derived.by(() => {
    const raw = text || link;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  });
</script>

{#if safeLink}
  <a href={safeLink}>{displayText}</a>
{:else}
  <span>{displayText}</span>
{/if}
