<script lang="ts">
  let { kind = 'empty', text = '' }: { kind?: 'empty' | 'error'; text?: string } = $props();
</script>

{#if kind === 'error'}
  <p class="groups-error" role="alert">{text}</p>
{:else}
  <p class="groups-empty">{text}</p>
{/if}
