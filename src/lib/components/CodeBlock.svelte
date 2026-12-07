<script lang="ts">
  import { Copy, Check } from 'lucide-svelte';
  import { highlightCode } from '../codeHighlighter';

  let { lang = '', text = '' }: { lang?: string; text?: string } = $props();
  const highlighted = $derived(highlightCode(text, lang));
  let copied = $state(false);
  let failed = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined = $state();

  function legacyCopy(text: string): boolean {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    return ok;
  }

  async function copy() {
    if (!text) return;
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch { ok = false; }
    if (!ok) ok = legacyCopy(text);
    if (copyTimer) clearTimeout(copyTimer);
    if (!ok) {
      failed = true;
      copyTimer = setTimeout(() => { failed = false; }, 1500);
      return;
    }
    try { navigator.vibrate?.(12); } catch {}
    failed = false;
    copied = true;
    copyTimer = setTimeout(() => { copied = false; }, 1500);
  }
</script>

<div class="code-wrap">
  <div class="code-head">
    {#if lang}<span class="code-lang">{lang}</span>{:else}<span></span>{/if}
    <button class="code-copy" class:code-copy-failed={failed} type="button" onclick={copy} aria-label="코드 복사" title="복사">
      {#if copied}<Check size={16} strokeWidth={2.4} color="#22c55e"/>{:else}<Copy size={15} strokeWidth={2.2}/>{/if}
    </button>
  </div>
  <pre class={lang}><code>{@html highlighted}</code></pre>
</div>
