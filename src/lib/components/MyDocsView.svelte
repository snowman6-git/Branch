<script lang="ts">
  import Badge from './Badge.svelte';
  import { Lock } from 'lucide-svelte';
  import { store, docByTitle } from '../store.svelte';
  import PageHead from './PageHead.svelte';

  const myDocs = $derived(
    store.docs
      .filter((d) => !store.me || d.authorId === store.me!.id || (d.authorId == null && d.author === store.me!.name))
      .map((d) => d.title)
  );
  const currentUser = $derived(store.me?.name ?? '내');

  let { onDocClick }: { onDocClick: (title: string) => void } = $props();
</script>

<PageHead kicker="내 문서" title="내 문서" subtitle={`${currentUser} 소유의 문서 ${myDocs.length}건`}>
  <div class="sub-view-list">
    {#each myDocs as title (title)}
      {@const doc = docByTitle(title)}
      {#if doc}
        <button class="sub-doc-item" type="button" onclick={() => onDocClick(title)}>
          <Badge type={doc.type} size={24}/>
          <span class="sub-doc-body"><strong>{doc.title}{#if doc.hasPassword}<Lock size={11} strokeWidth={2.4} class="lock-ic" aria-hidden="true"/>{/if}</strong><small>{doc.parent ? doc.parent + ' / ' : ''}{doc.title}</small></span>
          <span class="sub-doc-time">{doc.updated}</span>
        </button>
      {/if}
    {/each}
  </div>
</PageHead>
