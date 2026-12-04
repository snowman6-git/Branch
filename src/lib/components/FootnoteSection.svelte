<script lang="ts">
  import SvelteMarkdown from '@humanspeak/svelte-markdown';
  import MarkdownLink from './MarkdownLink.svelte';
  import LinkText from './LinkText.svelte';
  import { markedLinkText } from '../linkText';

  interface Footnote {
    id: string;
    text: string;
    backrefs?: readonly string[];
  }
  interface Props {
    footnotes: readonly Footnote[];
  }

  const { footnotes }: Props = $props();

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

  // 각주 본문도 일반 문서와 동일하게 마크다운으로 파싱 — 링크 포함
  const footnoteRenderers = { link: MarkdownLink, linkText: LinkText };
  const footnoteExtensions = [markedLinkText()];

  const uniqueFootnotes = $derived.by(() => {
    const seen = new Set<string>();
    return footnotes.filter((fn) => {
      if (seen.has(fn.id)) return false;
      seen.add(fn.id);
      return true;
    });
  });

  function onClick(e: MouseEvent, fn: Footnote) {
    e.preventDefault();
    const refId = getFootnoteReferenceId(fn.id);
    const ref = document.getElementById(refId);
    if (ref) {
      ref.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ref.classList.add('is-highlight');
      setTimeout(() => ref.classList.remove('is-highlight'), 1500);
    }
  }
</script>

{#if uniqueFootnotes.length > 0}
  <section class="footnotes" role="doc-endnotes">
    {#each uniqueFootnotes as fn (fn.id)}
      <a
        class="footnote-item"
        id={getFootnoteDefinitionId(fn.id)}
        data-content={fn.text}
        href={getFootnoteFragment(getFootnoteReferenceId(fn.id))}
        aria-label="각주 {fn.id} — {fn.text}"
        onclick={(e) => onClick(e, fn)}
      >
        <span class="footnote-num" aria-hidden="true"></span>
        <span class="footnote-text"><SvelteMarkdown source={fn.text} isInline={true} renderers={footnoteRenderers} extensions={footnoteExtensions} /></span>
      </a>
    {/each}
  </section>
{/if}
