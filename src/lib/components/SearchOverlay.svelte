<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { Search, GitBranch, GitFork } from 'lucide-svelte';
  import Badge from './Badge.svelte';
  import { store, docByTitle } from '../store.svelte';
  import { highlightText } from '../highlight';

  const searchResults = $derived(store.docs.map((d) => d.title));

  let {
    open,
    onClose,
    onSelect,
    onFork,
  }: {
    open: boolean;
    onClose: () => void;
    onSelect: (title: string) => void;
    onFork: (title: string) => void;
  } = $props();

  let query = $state('');
  let focused = $state(0);

  // 본문 마크다운 → 평문 스니펫 (목차/검색 결과에서 원시 마크다운 노출 방지)
  function stripMarkdown(raw: string): string {
    return raw
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[\[([^\]]+?)\]\]/g, (_m, inner: string) => {
        const pipeIdx = inner.indexOf('|');
        return pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : inner.trim();
      })
      .replace(/\[([^\]]+?)\]\([^)]*\)/g, '$1')
      .replace(/\[\^([^\]]+)\]/g, '')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      .replace(/^\s*>\s+/gm, '')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function snippetOf(doc: NonNullable<ReturnType<typeof docByTitle>>): string {
    if (!query.trim()) return doc.sub ?? '';
    const body = stripMarkdown(doc.body ?? '');
    const sub = (doc.sub ?? '').replace(/\s+/g, ' ').trim();
    const first = body || sub;
    if (!first) return '';
    // 쿼리 매칭 위치가 있으면 그 주변 60자 근처로
    const q = query.trim().toLowerCase();
    const idx = first.toLowerCase().indexOf(q);
    if (idx < 0) return first.slice(0, 80);
    const start = Math.max(0, idx - 30);
    const end = Math.min(first.length, idx + q.length + 50);
    const mid = first.slice(start, end).trim();
    return (start > 0 ? '…' : '') + mid + (end < first.length ? '…' : '');
  }

  const results = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return searchResults
      .map((t) => docByTitle(t))
      .filter((d): d is NonNullable<typeof d> => !!d && (!q || d.title.toLowerCase().includes(q) || d.sub.toLowerCase().includes(q) || d.body.toLowerCase().includes(q) || (d.parent ?? '').toLowerCase().includes(q)));
  });

  $effect(() => {
    if (open) query = '';
  });
</script>

{#if open}
  <div class="overlay open" id="searchOverlay" role="dialog" aria-label="문서 검색">
    <button class="overlay-scrim" transition:fade={{ duration: 160 }} type="button" aria-label="닫기" onclick={onClose}></button>
    <div class="search-panel" transition:fly={{ y: -14, duration: 190 }}>
      <div class="search-head">
        <Search class="search-head-ic" size={18} color="#c2410c" strokeWidth={2.4}/>
        <!-- svelte-ignore a11y_autofocus -->
        <input type="text" bind:value={query} placeholder="제목, 본문, 상위문서 검색…" autofocus />
        <kbd>ESC</kbd>
      </div>
      <div class="search-results">
        {#each results as doc, i (doc.title)}
          <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
          <div class="result" role="button" tabindex="0" class:sel={focused === i} onclick={() => onSelect(doc.title)} onmouseenter={() => (focused = i)} onkeydown={(e) => { if (e.key === 'Enter') onSelect(doc.title); }}>
            <div class="r-icon">
              <GitBranch size={16} strokeWidth={2}/>
            </div>
            <div class="r-body">
              <div class="r-title">{@html highlightText(doc.title, query)}</div>
              <div class="r-snippet">{doc.parent ? doc.parent + ' / ' : ''}{doc.type} · {doc.updated}{#if snippetOf(doc)}<span class="r-body-snippet">{@html highlightText(snippetOf(doc), query)}</span>{/if}</div>
            </div>
            <button class="r-fork" type="button" aria-label="포크하기" onclick={(e) => { e.stopPropagation(); onFork(doc.title); }}>
              <GitFork size={13} strokeWidth={2.2}/>
            </button>
            <Badge type={doc.type} size={22}/>
          </div>
        {/each}
        {#if results.length === 0}
          <div class="result-empty">검색 결과가 없어: "{query}"</div>
        {/if}
      </div>
      <div class="search-foot">
        <span class="key"><kbd>↑↓</kbd> 이동</span>
        <span class="key"><kbd>↵</kbd> 열기</span>
        <span class="key"><kbd>esc</kbd> 닫기</span>
        <span style="margin-left:auto;">{results.length}건</span>
      </div>
    </div>
  </div>
{/if}
