<script lang="ts">
  import { Plus, Check, X, ThumbsUp, ThumbsDown, Trash2 } from 'lucide-svelte';
  import { store, fetchFeedback, addFeedback, setFeedbackStatus, submitVote, deleteFeedback, type FeedbackItem } from '../store.svelte';
  import Avatar from './Avatar.svelte';
  import Dropdown from './Dropdown.svelte';
  import PrimaryGroupBadge from './PrimaryGroupBadge.svelte';
  import { formatTimeAgo } from '../utils';
  import PageHead from './PageHead.svelte';
  import StateMessage from './StateMessage.svelte';

  const isAdmin = $derived(store.me?.role === '관리자' && store.me?.status === 'approved');

  let feedback = $state<FeedbackItem[]>([]);
  let feedbackLoading = $state(false);
  let feedbackError = $state('');
  let showFeedbackForm = $state(false);
  let newFeedbackBody = $state('');
  let feedbackBusy = $state(false);
  let feedbackBusyId = $state<number | null>(null);
  let voteBusyId = $state<number | null>(null);
  let deletingId = $state<number | null>(null);
  let deleteBusyId = $state<number | null>(null);

  async function loadFeedback() {
    feedbackLoading = true;
    feedbackError = '';
    try {
      feedback = await fetchFeedback();
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '피드백을 불러오지 못했어요.';
    } finally {
      feedbackLoading = false;
    }
  }

  async function submitFeedback() {
    const body = newFeedbackBody.trim();
    if (!body || feedbackBusy) return;
    feedbackBusy = true;
    feedbackError = '';
    try {
      await addFeedback(body);
      newFeedbackBody = '';
      showFeedbackForm = false;
      await loadFeedback();
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '피드백 등록에 실패했어요.';
    } finally {
      feedbackBusy = false;
    }
  }

  async function setFeedbackStatusQuick(id: number, status: 'unverified' | 'done' | 'progress' | 'pending' | 'rejected') {
    if (feedbackBusyId !== null) return;
    feedbackBusyId = id;
    feedbackError = '';
    try {
      await setFeedbackStatus(id, status);
      await loadFeedback();
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '상태 변경에 실패했어요.';
    } finally {
      feedbackBusyId = null;
    }
  }

  function canDelete(f: FeedbackItem): boolean {
    if (!store.me) return false;
    return f.author_id === store.me.id || isAdmin;
  }

  async function handleDelete(f: FeedbackItem) {
    if (deletingId !== f.id) {
      deletingId = f.id;
      return;
    }
    deleteBusyId = f.id;
    feedbackError = '';
    try {
      await deleteFeedback(f.id);
      feedback = feedback.filter((x) => x.id !== f.id);
      deletingId = null;
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '피드백 삭제에 실패했어요.';
      deletingId = null;
    } finally {
      deleteBusyId = null;
    }
  }

  // 좋아요 내림차순 — 같으면 등록 오래된순
  const sorted = $derived([...feedback].sort((a, b) => {
    if (b.likes !== a.likes) return b.likes - a.likes;
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
  }));

  async function toggleVote(f: FeedbackItem, vote: 'like' | 'dislike') {
    if (voteBusyId !== null) return;
    voteBusyId = f.id;
    feedbackError = '';
    try {
      const updated = await submitVote(f.id, vote);
      feedback = feedback.map((x) => (x.id === updated.id ? updated : x));
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '투표에 실패했어요.';
    } finally {
      voteBusyId = null;
    }
  }

  function statusLabel(status: string): string {
    if (status === 'unverified') return '미확인';
    if (status === 'done') return '완료';
    if (status === 'progress') return '진행';
    if (status === 'rejected') return '거절';
    return '보류';
  }

  function feedbackStatusClass(status: string): string {
    if (status === 'done') return 'done';
    if (status === 'progress') return 'progress';
    if (status === 'rejected') return 'rejected';
    if (status === 'unverified') return 'unverified';
    return 'pending';
  }

  // 상태 드롭다운 옵션 (우리 드롭다운 컴포넌트)
  const statusOptions = [
    { value: 'unverified', label: '미확인' },
    { value: 'done', label: '완료' },
    { value: 'progress', label: '진행' },
    { value: 'pending', label: '보류' },
    { value: 'rejected', label: '거절' },
  ];

  $effect(() => {
    void loadFeedback();
  });
</script>

<PageHead kicker="의견" title="피드백" subtitle="앱에 대한 의견이나 제안을 남겨주세요.">
  <section class="feedback-section" aria-label="피드백">
    <div class="feedback-head">
      <span class="feedback-title">피드백</span>
      <span class="feedback-count">{feedback.length}건</span>
    </div>
    {#if feedbackError}
      <StateMessage kind="error" text={feedbackError} />
    {/if}
    {#if feedbackLoading && feedback.length === 0}
      <StateMessage text="불러오는 중…" />
    {:else if feedback.length === 0}
      <StateMessage text="등록된 피드백이 없어요." />
    {:else}
      <ul class="feedback-list">
        {#each sorted as f (f.id)}
          <li class="feedback-item" class:rejected={f.status === 'rejected'}>
            <Avatar size="sm" name={f.author_name} avatar={f.author_avatar} />
            <div class="feedback-body">
              <div class="feedback-meta">
                <span class="feedback-author">{f.author_name}</span>
                <PrimaryGroupBadge groupName={f.author_primary_group} />
                <span class="feedback-time">{formatTimeAgo(f.created_at)}</span>
              </div>
              <p class="feedback-text">{f.body}</p>
              <div class="feedback-vote" role="group" aria-label="{f.author_name} 피드백 평가">
                <button
                  class="feedback-vote-btn like"
                  class:active={f.my_vote === 'like'}
                  type="button"
                  disabled={voteBusyId === f.id}
                  onclick={() => toggleVote(f, 'like')}
                  aria-pressed={f.my_vote === 'like'}
                  aria-label="좋아요 {f.likes}개"
                  title="좋아요"
                >
                  <ThumbsUp size={13} strokeWidth={2.2}/>
                  <span class="feedback-vote-count">{f.likes}</span>
                </button>
                <button
                  class="feedback-vote-btn dislike"
                  class:active={f.my_vote === 'dislike'}
                  type="button"
                  disabled={voteBusyId === f.id}
                  onclick={() => toggleVote(f, 'dislike')}
                  aria-pressed={f.my_vote === 'dislike'}
                  aria-label="싫어요 {f.dislikes}개"
                  title="싫어요"
                >
                  <ThumbsDown size={13} strokeWidth={2.2}/>
                  <span class="feedback-vote-count">{f.dislikes}</span>
                </button>
              </div>
              <div class="feedback-admin-row">
                {#if canDelete(f)}
                  <button
                    class="feedback-delete-btn"
                    class:confirm={deletingId === f.id}
                    type="button"
                    disabled={deleteBusyId === f.id}
                    onclick={() => handleDelete(f)}
                    aria-label={deletingId === f.id ? '정말 삭제할까요?' : `${f.author_name} 피드백 삭제`}
                    title={deletingId === f.id ? '정말 삭제할까요?' : '피드백 삭제'}
                  >
                    <Trash2 size={12} strokeWidth={2.2}/>
                    {deletingId === f.id ? '정말 삭제할까요?' : ''}
                  </button>
                {/if}
                {#if isAdmin}
                  <button class="feedback-btn done" type="button" disabled={feedbackBusyId === f.id} onclick={() => setFeedbackStatusQuick(f.id, 'done')} aria-label="{f.author_name} 피드백 완료" title="완료로 표시">
                    <Check size={12} strokeWidth={3}/>
                  </button>
                  <button class="feedback-btn rejected" type="button" disabled={feedbackBusyId === f.id} onclick={() => setFeedbackStatusQuick(f.id, 'rejected')} aria-label="{f.author_name} 피드백 거절" title="거절로 표시">
                    <X size={12} strokeWidth={2.6}/>
                  </button>
                  <div class="feedback-status-dropdown">
                    <Dropdown
                      options={statusOptions}
                      value={f.status}
                      search={false}
                      onchange={(v) => { void setFeedbackStatusQuick(f.id, v as 'unverified' | 'done' | 'progress' | 'pending' | 'rejected'); }}
                      placeholder="상태"
                      ariaLabel="{f.author_name} 피드백 상태"
                    />
                  </div>
                  <span class="feedback-status-badge {feedbackStatusClass(f.status)}">{statusLabel(f.status)}</span>
                {:else}
                  <span class="feedback-status-badge {feedbackStatusClass(f.status)}">{statusLabel(f.status)}</span>
                {/if}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="feedback-foot">
      {#if showFeedbackForm}
        <form class="feedback-form" onsubmit={(e) => { e.preventDefault(); void submitFeedback(); }}>
          <textarea
            class="feedback-input"
            placeholder="피드백을 입력하세요…"
            bind:value={newFeedbackBody}
            aria-label="피드백 내용"
            maxlength="500"
            rows="3"
            onkeydown={(e) => { if (e.key === 'Escape') { showFeedbackForm = false; newFeedbackBody = ''; } }}
          ></textarea>
          <div class="feedback-form-actions">
            <button class="btn btn-ghost btn-sm" type="button" onclick={() => { showFeedbackForm = false; newFeedbackBody = ''; }}>취소</button>
            <button class="btn btn-accent btn-sm" type="submit" disabled={feedbackBusy || !newFeedbackBody.trim()}>{feedbackBusy ? '등록 중…' : '등록'}</button>
          </div>
        </form>
      {:else}
        <button class="btn btn-ghost btn-sm" type="button" onclick={() => { showFeedbackForm = true; }}>
          <Plus size={12} strokeWidth={2.4}/>
          작성
        </button>
      {/if}
    </div>
  </section>
</PageHead>
