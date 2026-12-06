<script lang="ts">
  import SvelteMarkdown from '@humanspeak/svelte-markdown';
  import MarkdownLink from './MarkdownLink.svelte';
  import LinkText from './LinkText.svelte';
  import { markedLinkText } from '../linkText';

  // 인라인 헬퍼 — 라이브러리 내부 유틸은 export 목록에 없어 직접 구현
  const encodeFootnoteLabel = (label: string) => {
    let encoded = '';
    for (let i = 0; i < label.length; i++) {
      const codeUnit = label.charCodeAt(i);
      const ch = label[i];
      encoded += /[A-Za-z0-9_-]/.test(ch) ? ch : `~${codeUnit.toString(16).padStart(4, '0')}`;
    }
    return encoded;
  };
  const getFootnoteDefinitionId = (label: string) => `fn-${encodeFootnoteLabel(label)}`;
  const getFootnoteReferenceId = (label: string, occurrence = 1) => {
    const firstId = `fnref-${encodeFootnoteLabel(label)}`;
    return occurrence === 1 ? firstId : `${firstId}:ref:${occurrence}`;
  };
  const getFootnoteFragment = (domId: string) => `#${encodeURIComponent(domId)}`;

  interface Props {
    id: string;
    referenceId?: string;
  }

  const { id, referenceId = undefined }: Props = $props();
  const resolvedReferenceId = $derived(referenceId ?? getFootnoteReferenceId(id));
  const definitionFragment = $derived(getFootnoteFragment(getFootnoteDefinitionId(id)));

  let content = $state('');
  let supEl = $state<HTMLElement | undefined>(undefined);
  let isDown = $state(false);

  // 각주 섹션이 렌더된 뒤 — 같은 id의 섹션 앵커에서 content 속성을 읽어 hover 팝업에 사용
  $effect(() => {
    const defId = getFootnoteDefinitionId(id);
    const def = document.getElementById(defId);
    content = def?.getAttribute('data-content')?.trim() ?? '';
  });

  // 각주 호버 팝업 본문도 일반 문서와 동일하게 마크다운으로 파싱 — 링크 포함
  const footnoteRenderers = { link: MarkdownLink, linkText: LinkText };
  const footnoteExtensions = [markedLinkText() as any];

  function onEnter() {
    if (!supEl) return;
    const popup = supEl.querySelector('.footnote-popup') as HTMLElement | null;
    if (!popup) return;
    // 팝업 높이 측정 (display:none 상태로는 측정 불가)
    const prev = popup.style.display;
    popup.style.display = 'block';
    const popupHeight = popup.getBoundingClientRect().height;
    popup.style.display = prev;
    const rect = supEl.getBoundingClientRect();
    const scroller = supEl.closest('.content');
    const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
    const spaceAbove = rect.top - scrollerTop;
    isDown = spaceAbove < popupHeight + 16;
  }

  function onClick(e: MouseEvent) {
    e.preventDefault();
    const defId = getFootnoteDefinitionId(id);
    const def = document.getElementById(defId);
    if (def) {
      def.scrollIntoView({ behavior: 'smooth', block: 'center' });
      def.classList.add('is-highlight');
      setTimeout(() => def.classList.remove('is-highlight'), 1500);
    }
  }
</script>

<sup class="footnote-ref" class:is-down={isDown} data-content={content} bind:this={supEl} onpointerenter={onEnter}>
  <a href={definitionFragment} id={resolvedReferenceId} onclick={onClick}>{id}</a>
  {#if content}
    <span class="footnote-popup" role="tooltip">
      <SvelteMarkdown source={content} isInline={true} renderers={footnoteRenderers} extensions={footnoteExtensions} />
    </span>
  {/if}
</sup>
