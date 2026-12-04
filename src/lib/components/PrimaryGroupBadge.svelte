<script lang="ts">
  let { groupName }: { groupName: string | null | undefined } = $props();
</script>

{#if groupName}
  <span class="primary-group-badge" aria-label="대표 그룹 {groupName}">{groupName}</span>
{/if}
