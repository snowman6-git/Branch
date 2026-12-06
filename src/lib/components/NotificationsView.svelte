<script lang="ts">
  import { Bell, CheckCheck, MessageSquare, RefreshCw, ChevronRight } from 'lucide-svelte';
  import { store, fetchNotifications, markNotificationRead, markAllNotificationsRead, type NotificationItem } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import PageHead from './PageHead.svelte';
  import SectionHead from './SectionHead.svelte';
  import StateMessage from './StateMessage.svelte';
  import { formatTimeAgo } from '../utils';

  let { onUnreadChange }: { onUnreadChange?: (n: number) => void } = $props();

  let notifications = $state<NotificationItem[]>([]);
  let unreadCount = $state(0);
  let loading = $state(false);
  let error = $state('');
  let busyId = $state<number | null>(null);

  async function load() {
    loading = true;
    error = '';
    try {
      const res = await fetchNotifications();
      notifications = res.notifications;
      unreadCount = res.unreadCount;
      onUnreadChange?.(res.unreadCount);
    } catch (e) {
      error = e instanceof Error ? e.message : '알림을 불러오지 못했어요.';
    } finally {
      loading = false;
    }
  }

  async function markRead(id: number) {
    if (busyId !== null) return;
    busyId = id;
    try {
      unreadCount = await markNotificationRead(id);
      notifications = notifications.map((n) => (n.id === id ? { ...n, read: 1 } : n));
      onUnreadChange?.(unreadCount);
    } catch { /* ignore */ } finally {
      busyId = null;
    }
  }

  async function markAllRead() {
    if (busyId !== null) return;
    busyId = -1;
    try {
      unreadCount = await markAllNotificationsRead();
      notifications = notifications.map((n) => ({ ...n, read: 1 }));
      onUnreadChange?.(unreadCount);
    } catch { /* ignore */ } finally {
      busyId = null;
    }
  }

  function typeLabel(type: string): string {
    if (type === 'feedback_status') return '피드백 상태 변경';
    if (type === 'feedback_comment') return '피드백 댓글';
    return '알림';
  }

  $effect(() => {
    void load();
  });
</script>

<PageHead kicker="내 알림" title="알림" subtitle="내 피드백 변경과 댓글 알림이에요.">
  <section class="notifications-section" aria-label="알림">
    <SectionHead title="알림" countText={unreadCount > 0 ? `${unreadCount}건 읽지 않음` : ''}>
      {#snippet actions()}
        {#if unreadCount > 0}
          <button class="notifications-markall" type="button" onclick={markAllRead} disabled={busyId !== null} aria-label="모두 읽음으로 표시">
            <CheckCheck size={13} strokeWidth={2.4}/>
            모두 읽음
          </button>
        {/if}
      {/snippet}
    </SectionHead>
    {#if error}
      <StateMessage kind="error" text={error} />
    {/if}
    {#if loading && notifications.length === 0}
      <StateMessage text="불러오는 중…" />
    {:else if notifications.length === 0}
      <StateMessage text="알림이 없어요." />
    {:else}
      <ul class="notifications-list">
        {#each notifications as n (n.id)}
          <li class="notification-item" class:unread={!n.read}>
            <span class="notification-icon" aria-hidden="true">
              {#if n.type === 'feedback_status'}<RefreshCw size={14} strokeWidth={2.2}/>
              {:else if n.type === 'feedback_comment'}<MessageSquare size={14} strokeWidth={2.2}/>
              {:else}<Bell size={14} strokeWidth={2.2}/>{/if}
            </span>
            <div class="notification-body">
              <div class="notification-meta">
                <span class="notification-type">{typeLabel(n.type)}</span>
                <span class="notification-time">{formatTimeAgo(n.created_at)}</span>
              </div>
              <p class="notification-text">{n.body}</p>
              {#if n.actor_name}
                <span class="notification-actor">{n.actor_name}</span>
              {/if}
            </div>
            {#if !n.read}
              <button
                class="notification-read-btn"
                type="button"
                disabled={busyId !== null}
                onclick={() => markRead(n.id)}
                aria-label="알림을 읽음으로 표시"
                title="읽음으로 표시"
              >
                <CheckCheck size={13} strokeWidth={2.4}/>
              </button>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</PageHead>
