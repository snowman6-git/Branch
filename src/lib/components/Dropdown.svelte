<script lang="ts">
  import { fly } from 'svelte/transition';
  import { Search, Check, Plus, ChevronDown } from 'lucide-svelte';
  import Badge from './Badge.svelte';
  import type { DocType } from '../types';

  interface DropdownOption {
    value: string;
    label: string;
    type?: DocType;
    disabled?: boolean;
    isNew?: boolean;
  }

  let {
    options,
    value = $bindable(''),
    placeholder = '새 문서',
    ariaLabel = '드롭다운',
    onchange,
    search = true,
  }: {
    options: DropdownOption[];
    value?: string;
    placeholder?: string;
    ariaLabel?: string;
    onchange?: (v: string) => void;
    search?: boolean;
  } = $props();

  let open = $state(false);
  let query = $state('');
  let active = $state(0);
  let root: HTMLDivElement | undefined = $state();

  const currentLabel = $derived(options.find((o) => o.value === value)?.label ?? '');
  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    // 입력창에 현재 선택 라벨이 남아있는 상태(첫 포커스)에서는 전체 목록 표시
    if (!q || query === currentLabel) return options;
    const rootOpt = options.find((o) => o.isNew);
    const matches = options.filter((o) => !o.isNew && o.label.toLowerCase().includes(q));
    return rootOpt ? [rootOpt, ...matches] : matches;
  });

  // 외부에서 값(상위문서)이 바뀌면 입력창 텍스트를 동기화
  // 루트(빈 값)이면 입력창은 비운다 — 플레이스홀더가 대신 보여진다
  $effect(() => {
    if (!open) query = value ? currentLabel : '';
  });

  function openPanel() {
    open = true;
    const idx = filtered.findIndex((o) => o.value === value);
    active = idx >= 0 ? idx : 0;
  }

  function closePanel() {
    open = false;
    query = value ? currentLabel : '';
  }

  function pick(v: string) {
    value = v;
    query = v ? (options.find((o) => o.value === v)?.label ?? '') : '';
    open = false;
    onchange?.(v);
  }

  $effect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (root && !root.contains(e.target as Node)) closePanel();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closePanel();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        active = Math.min(active + 1, Math.max(0, filtered.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        active = Math.max(active - 1, 0);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[active]) pick(filtered[active].value);
      }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, { capture: true } as EventListenerOptions);
    };
  });

  $effect(() => {
    if (!open || active < 0) return;
    root?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  });
</script>

<div class="dropdown" class:open bind:this={root}>
  {#if search}
    <div class="search-box">
      <Search class="search-ic" size={14} strokeWidth={2.2} aria-hidden="true"/>
      <input
        type="text"
        class="search-input"
        bind:value={query}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls="parent-listbox"
        onfocus={(e) => { openPanel(); e.currentTarget.select(); }}
        oninput={() => { if (!open) open = true; active = 0; }}
      />
    </div>
  {:else}
    <button
      type="button"
      class="dropdown-display"
      aria-label={ariaLabel}
      aria-expanded={open}
      aria-controls="parent-listbox"
      onclick={() => (open ? closePanel() : openPanel())}
    >
      <span class="dropdown-display-label">{currentLabel || placeholder}</span>
      <ChevronDown size={13} strokeWidth={2.2} class="dropdown-display-chev" aria-hidden="true"/>
    </button>
  {/if}
  {#if open}
    <ul class="dropdown-panel" role="listbox" id="parent-listbox" aria-label={ariaLabel}>
      {#each filtered as opt, i (opt.value || opt.label)}
        <li role="option" aria-selected={value === opt.value} data-idx={i}>
          <button
            type="button"
            class="dropdown-item"
            class:active={i === active}
            class:selected={value === opt.value}
            class:disabled={opt.disabled}
            aria-disabled={!!opt.disabled}
            onclick={() => !opt.disabled && pick(opt.value)}
            onmouseenter={() => { active = i; }}
          >
            <span class="item-check" aria-hidden="true">
              {#if value === opt.value}
                <Check size={13} strokeWidth={2.6}/>
              {/if}
            </span>
            {#if opt.isNew}
              <span class="newdoc-ic" aria-hidden="true">
                <Plus size={13} strokeWidth={2.5}/>
              </span>
            {:else if opt.type}
              <Badge type={opt.type} size={20}/>
            {/if}
            <span class="item-label">{opt.label}</span>
          </button>
        </li>
      {/each}
      {#if filtered.length === 0}
        <li><div class="dropdown-empty">검색 결과가 없어요</div></li>
      {/if}
    </ul>
  {/if}
</div>
