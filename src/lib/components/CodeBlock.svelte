<script lang="ts">
  import { Copy, Check } from 'lucide-svelte';

  let { lang = '', text = '' }: { lang?: string; text?: string } = $props();
  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined = $state();

  async function copy() {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => { copied = false; }, 1500);
    } catch {
      // clipboard blocked — silent
    }
  }
</script>

<div class="code-wrap">
  <div class="code-head">
    {#if lang}<span class="code-lang">{lang}</span>{/if}
    <button class="code-copy" type="button" onclick={copy} aria-label="코드 복사" title="복사">
      {#if copied}<Check size={12} strokeWidth={2.4} color="#22c55e"/>{:else}<Copy size={12} strokeWidth={2.2}/>{/if}
    </button>
  </div>
  <pre class={lang}><code>{text}</code></pre>
</div>
