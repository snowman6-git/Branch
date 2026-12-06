<script lang="ts">
  // 수 뱃지 — 섹션 헤더/리스트의 건수 표기 (건/개/명 등)
  let { count, unit = '' }: { count: number | string; unit?: string } = $props();
</script>

<span class="count-badge">{count}{unit}</span>
