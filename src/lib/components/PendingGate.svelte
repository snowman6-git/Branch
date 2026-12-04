<script lang="ts">
  import { GitFork, Clock, CheckCircle2, XCircle } from 'lucide-svelte';
  import { logout } from '../store.svelte';

  let {
    status = 'pending',
    name = '',
  }: {
    status: 'pending' | 'rejected';
    name?: string;
  } = $props();

  async function handleLogout() {
    await logout();
  }
</script>

<div class="auth-gate">
  <div class="auth-card pending">
    <div class="auth-brand">
      <div class="auth-mark"><GitFork size={22} color="#fff" strokeWidth={2.2}/></div>
      <div class="auth-title">브랜치</div>
    </div>

    <div class="pending-hero">
      {#if status === 'pending'}
        <span class="pending-icon"><Clock size={26} strokeWidth={2.2}/></span>
        <h1 class="pending-title">가입 승인 대기 중</h1>
        <p class="pending-msg">{name ? `${name}님의 ` : ''}가입 요청이 접수됐어요.<br/>관리자가 승인하면 앱을 이용할 수 있어요.</p>
      {:else}
        <span class="pending-icon rejected"><XCircle size={26} strokeWidth={2.2}/></span>
        <h1 class="pending-title">가입이 거절됐어요</h1>
        <p class="pending-msg">관리자가 가입 요청을 거절했어요.<br/>관리자에게 연락해 주세요.</p>
      {/if}
    </div>

    <button class="auth-submit" type="button" onclick={handleLogout}>로그아웃</button>
  </div>
</div>
