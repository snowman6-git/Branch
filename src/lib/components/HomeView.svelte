<script lang="ts">
  import { Plus, Search, Layers, Anchor, GitBranch, GitFork, Users } from 'lucide-svelte';
  import Badge from './Badge.svelte';
  import { Lock } from 'lucide-svelte';
  import { store, docByTitle } from '../store.svelte';

  const stats = $derived(store.stats);
  const recentModified = $derived(
    [...store.docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4).map((d) => d.title)
  );
  const recentCreated = $derived(
    [...store.docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4).map((d) => d.title)
  );

  let {
    onNewDoc,
    onSearch,
    onDocClick,
  }: {
    onNewDoc: () => void;
    onSearch: () => void;
    onDocClick: (title: string) => void;
  } = $props();

  const totalLabel = $derived('문서');

  function goRecent(title: string) { onDocClick(title); }
</script>

<div class="home">
  <div class="home-hero">
    <div class="home-kicker">브랜치</div>
    <h1 class="home-title">Home</h1>
    <div class="home-cta">
      <button class="btn btn-dark" type="button" onclick={onNewDoc}>
        <Plus size={14} strokeWidth={2.5}/>
        새 문서
      </button>
      <button class="btn btn-ghost" type="button" onclick={onSearch}>
        <Search size={14} strokeWidth={2.2}/>
        문서 검색
      </button>
    </div>
  </div>

  <div class="home-stats">
    <div class="home-stat total">
      <span class="badge-light root" aria-label="문서"><Layers size={14} strokeWidth={2.1} aria-hidden="true"/></span>
      <strong>{stats.total}</strong><em>문서</em>
    </div>
    <div class="home-stat">
      <span class="badge-light root" aria-label="루트"><Anchor size={14} strokeWidth={2.1} aria-hidden="true"/></span>
      <strong>{stats.root}</strong><em>루트</em>
    </div>
    <div class="home-stat">
      <span class="badge-light branch" aria-label="브랜치"><GitBranch size={14} strokeWidth={2.1} aria-hidden="true"/></span>
      <strong>{stats.branch}</strong><em>브랜치</em>
    </div>
    <div class="home-stat">
      <span class="badge-light fork" aria-label="포크"><GitFork size={14} strokeWidth={2.1} aria-hidden="true"/></span>
      <strong>{stats.fork}</strong><em>포크</em>
    </div>
    <div class="home-stat">
      <span class="badge-light" aria-label="총 유저"><Users size={14} strokeWidth={2.1} aria-hidden="true"/></span>
      <strong>{stats.users}</strong><em>총 유저</em>
    </div>
  </div>

  <div class="home-grid">
    <div>
      <div class="home-section-title">최근 수정 <span class="hint">최근 {recentModified.length}건</span></div>
      <div class="recent-card">
        {#each recentModified as title (title)}
          {@const doc = docByTitle(title)}
          {#if doc}
            <button class="recent-item" type="button" onclick={() => goRecent(title)}>
              <Badge type={doc.type} size={24}/>
              <span class="recent-body"><strong>{doc.title}{#if doc.hasPassword}<Lock size={11} strokeWidth={2.4} class="lock-ic" aria-hidden="true"/>{/if}</strong><small>{doc.parent ? doc.parent + ' / ' : ''}{doc.title}</small></span>
              <span class="recent-time">{doc.updated}</span>
            </button>
          {/if}
        {/each}
      </div>
    </div>
    <div>
      <div class="home-section-title">최근 생성 <span class="hint">최근 {recentCreated.length}건</span></div>
      <div class="recent-card">
        {#each recentCreated as title (title)}
          {@const doc = docByTitle(title)}
          {#if doc}
            <button class="recent-item" type="button" onclick={() => goRecent(title)}>
              <Badge type={doc.type} size={24}/>
              <span class="recent-body"><strong>{doc.title}{#if doc.hasPassword}<Lock size={11} strokeWidth={2.4} class="lock-ic" aria-hidden="true"/>{/if}</strong><small>{doc.parent ? doc.parent + ' / ' : ''}{doc.title}</small></span>
              <span class="recent-time">{doc.created ?? doc.updated}</span>
            </button>
          {/if}
        {/each}
      </div>
    </div>
    </div>

  <div class="home-version">0.1.0-BETA</div>
</div>
