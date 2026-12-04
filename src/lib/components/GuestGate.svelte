<script lang="ts">
  import { Lock } from 'lucide-svelte';

  let { message, onLogin }: { message: string; onLogin: () => void } = $props();
</script>

<div class="guest-gate">
  <Lock size={26} strokeWidth={2} aria-hidden="true"/>
  <h2>로그인이 필요해요</h2>
  <p>{message}</p>
  <button class="btn btn-accent" type="button" onclick={onLogin}>로그인하기</button>
</div>
