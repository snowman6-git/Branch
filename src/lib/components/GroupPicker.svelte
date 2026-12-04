<script lang="ts">
  import { X } from 'lucide-svelte';

  let {
    selected = $bindable([]),
    options = [] as Array<{ id: number; name: string }>,
    placeholder = '그룹 검색',
  }: {
    selected?: number[];
    options?: Array<{ id: number; name: string }>;
    placeholder?: string;
  } = $props();

  let query = $state('');
  let focused = $state(false);

  const selectedOptions = $derived(options.filter((g) => selected.includes(g.id)));
  const filtered = $derived(
    options.filter(
      (g) => !selected.includes(g.id) && g.name.toLowerCase().includes(query.trim().toLowerCase())
    )
  );

  function add(id: number) {
    if (selected.includes(id)) return;
    selected = [...selected, id];
    query = '';
  }
  function remove(id: number) {
    selected = selected.filter((g) => g !== id);
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Backspace' && !query && selected.length) {
      selected = selected.slice(0, -1);
    }
  }
</script>

<div class="group-picker">
  <div class="group-picker-box">
    {#each selectedOptions as g (g.id)}
      <span class="group-chip">{g.name}<button type="button" class="group-chip-x" aria-label="{g.name} 제거" onclick={() => remove(g.id)}><X size={10} strokeWidth={2.6}/></button></span>
    {/each}
    <input
      type="text"
      class="group-picker-input"
      placeholder={selected.length ? '추가…' : placeholder}
      bind:value={query}
      onfocus={() => focused = true}
      onblur={() => setTimeout(() => focused = false, 150)}
      onkeydown={onKeydown}
    />
  </div>
  {#if focused && filtered.length > 0}
    <div class="group-picker-list">
      {#each filtered as g (g.id)}
        <button type="button" class="group-picker-item" onclick={() => add(g.id)}>{g.name}</button>
      {/each}
    </div>
  {:else if focused && filtered.length === 0 && query.trim()}
    <div class="group-picker-empty">맞는 그룹 없음</div>
  {/if}
</div>
