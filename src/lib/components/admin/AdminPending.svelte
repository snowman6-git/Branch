<script lang="ts">
  import AdminHead from './AdminHead.svelte';
  import StateMessage from '../StateMessage.svelte';
  import { Check, X } from 'lucide-svelte';
  import { fetchPendingUsers, approveUser, rejectUser, fetchGroups, type PendingUser } from '../../store.svelte';
  import Avatar from '../Avatar.svelte';
  import PrimaryGroupBadge from '../PrimaryGroupBadge.svelte';

  let pendingUsers = $state<PendingUser[]>([]);
  let pendingLoading = $state(false);
  let pendingBusy = $state<number | null>(null);
  let pendingGroupSel = $state<Record<number, number | undefined>>({});
  let pendingError = $state('');
  let groups = $state<Array<{ id: number; name: string }>>([]);

  function setPendingGroupSel(id: number, raw: string) {
    const next = { ...pendingGroupSel };
    if (!raw) delete next[id];
    else next[id] = Number(raw);
    pendingGroupSel = next;
  }

  async function loadPending() {
    pendingLoading = true;
    pendingError = '';
    try {
      const [users, gs] = await Promise.all([fetchPendingUsers(), fetchGroups()]);
      pendingUsers = users;
      groups = gs;
    } catch (e) {
      pendingError = e instanceof Error ? e.message : '가입 승인 목록을 불러오지 못했어요.';
    } finally {
      pendingLoading = false;
    }
  }

  async function handleApprove(id: number) {
    if (pendingBusy !== null) return;
    pendingBusy = id;
    pendingError = '';
    const groupId = pendingGroupSel[id];
    try {
      await approveUser(id, groupId);
      // 승인된 사용자의 선택 제거 — 다음 승인에서 다시 선택
      const next = { ...pendingGroupSel };
      delete next[id];
      pendingGroupSel = next;
      await loadPending();
    } catch (e) {
      pendingError = e instanceof Error ? e.message : '승인 처리에 실패했어요.';
    } finally {
      pendingBusy = null;
    }
  }

  async function handleReject(id: number) {
    if (pendingBusy !== null) return;
    pendingBusy = id;
    pendingError = '';
    try {
      await rejectUser(id);
      await loadPending();
    } catch (e) {
      pendingError = e instanceof Error ? e.message : '거절 처리에 실패했어요.';
    } finally {
      pendingBusy = null;
    }
  }

  $effect(() => {
    void loadPending();
  });
</script>

<AdminHead title="가입 승인" subtitle="가입 승인 대기 중인 사용자">
<section class="pending-section" id="pending-section" aria-label="가입 승인">
  <div class="pending-head">
    <span class="pending-title">가입 승인</span>
    <span class="pending-count">{pendingUsers.length}건</span>
  </div>
  {#if pendingError}
    <StateMessage kind="error" text={pendingError} />
  {/if}
  {#if pendingLoading && pendingUsers.length === 0}
    <StateMessage text="불러오는 중…" />
  {:else if pendingUsers.length === 0}
    <StateMessage text="승인 대기 중인 가입 신청이 없어요." />
  {:else}
    <ul class="pending-list">
      {#each pendingUsers as u (u.id)}
        <li class="pending-item">
          <Avatar size="sm" name={u.name} avatar={u.avatar} />
          <div class="pending-body">
            <span class="pending-name">{u.name}</span>
            <PrimaryGroupBadge groupName={u.primary_group?.name} />
            <span class="pending-username">@{u.username}</span>
          </div>
          <div class="pending-actions">
            <select
              class="pending-group-select"
              aria-label="{u.name} 추가할 그룹"
              disabled={pendingBusy === u.id}
              value={pendingGroupSel[u.id] ? String(pendingGroupSel[u.id]) : ''}
              onchange={(e) => setPendingGroupSel(u.id, e.currentTarget.value)}
            >
              <option value="">그룹 선택</option>
              {#each groups as g (g.id)}
                <option value={String(g.id)}>{g.name}</option>
              {/each}
            </select>
            <button class="pending-btn approve" type="button" disabled={pendingBusy === u.id} onclick={() => handleApprove(u.id)} aria-label="{u.name} 승인">
              <Check size={13} strokeWidth={2.6}/>
              승인
            </button>
            <button class="pending-btn reject" type="button" disabled={pendingBusy === u.id} onclick={() => handleReject(u.id)} aria-label="{u.name} 거절">
              <X size={13} strokeWidth={2.6}/>
              거절
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>
</AdminHead>
