<script lang="ts">
  import { Lock } from 'lucide-svelte';
  import GuestGate from './GuestGate.svelte';

  let {
    guest,
    isAdmin,
    message,
    adminMessage,
    onLogin,
    children,
  }: {
    guest: boolean;
    isAdmin: boolean;
    message: string;
    adminMessage: string;
    onLogin: () => void;
    children: import('svelte').Snippet;
  } = $props();
</script>

{#if guest}
  <GuestGate {message} {onLogin} />
{:else if !isAdmin}
  <div class="guest-gate"><Lock size={26} strokeWidth={2} aria-hidden="true"/><h2>관리자 전용</h2><p>{adminMessage}</p></div>
{:else}
  {@render children()}
{/if}
