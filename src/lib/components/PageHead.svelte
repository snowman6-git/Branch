<script lang="ts">
  let {
    kicker,
    title,
    subtitle = '',
  }: {
    kicker: string;
    title: string;
    subtitle?: string;
  } = $props();
</script>

<div class="sub-view">
  <div class="sub-view-head">
    <div class="sub-view-kicker">{kicker}</div>
    <h1 class="sub-view-title">{title}</h1>
    {#if subtitle}<p class="sub-view-sub">{subtitle}</p>{/if}
  </div>
  <slot />
</div>
