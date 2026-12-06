<script lang="ts">
  import { Plus, Check, X, ThumbsUp, ThumbsDown, Trash2, MessageSquare, Reply } from 'lucide-svelte';
  import { store, fetchFeedback, addFeedback, setFeedbackStatus, submitVote, deleteFeedback, onSSEEvent, fetchComments, addComment, deleteComment, type FeedbackItem, type FeedbackComment } from '../store.svelte';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import Dropdown from './Dropdown.svelte';
  import { formatTimeAgo } from '../utils';
  import PageHead from './PageHead.svelte';
  import SectionHead from './SectionHead.svelte';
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
      // 댓글 — 모든 항목을 함께 로드 (항상 표시)
      await loadComments(feedback.map((f) => f.id), true);
    } catch (e) {
      feedbackError = e instanceof Error ? e.message : '피드백을 불러오지 못했어요.';
    } finally {
      feedbackLoading = false;
    }
  }

  // 댓글 로드 — 목록이 갱신되면 이미 로드된 id도 다시 조회 (새 댓글 반영)
  async function loadComments(ids: number[], force = false) {
    const targets = force ? ids : ids.filter((id) => commentsByFeedback[id] === undefined);
    if (targets.length === 0) return;
    const results = await Promise.allSettled(targets.map(async (id) => [id, await fetchComments(id)] as const));
    const next = { ...commentsByFeedback };
    for (const r of results) {
      if (r.status === 'fulfilled') next[r.value[0]] = r.value[1];
      else next[targets[results.indexOf(r)]] = [];
    }
    commentsByFeedback = next;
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

  // SSE 피드백 이벤트 — 목록만 갱신 (토스트는 앱 수준 알림 시스템이 처리)
  $effect(() => {
    const unsub = onSSEEvent((e) => {
      if (e.type === 'feedback') void loadFeedback();
    });
    return () => unsub();
  });

  // ---- 댓글 — 목록은 항상 표시, 입력 폼은 필요할 때만 ----
  let commentsByFeedback = $state<Record<number, FeedbackComment[]>>({});
  let commentInput = $state<Record<number, string>>({});
  let commentInputOpen = $state<Record<number, boolean>>({});
  let commentBusy = $state(false);
  let commentError = $state('');

  function toggleCommentInput(id: number) {
    commentError = '';
    commentInputOpen = { ...commentInputOpen, [id]: !commentInputOpen[id] };
    if (!commentInputOpen[id]) commentInput = { ...commentInput, [id]: '' };
  }

  async function submitComment(f: FeedbackItem) {
    const body = (commentInput[f.id] ?? '').trim();
    if (!body || commentBusy) return;
    commentBusy = true;
    commentError = '';
    try {
      const c = await addComment(f.id, body);
      const list = [...(commentsByFeedback[f.id] ?? []), c];
      commentsByFeedback = { ...commentsByFeedback, [f.id]: list };
      commentInput = { ...commentInput, [f.id]: '' };
      commentInputOpen = { ...commentInputOpen, [f.id]: false };
    } catch (e) {
      commentError = e instanceof Error ? e.message : '댓글 등록에 실패했어요.';
    } finally {
      commentBusy = false;
    }
  }

  async function removeComment(f: FeedbackItem, comment: FeedbackComment) {
    try {
      await deleteComment(comment.id);
      const list = (commentsByFeedback[f.id] ?? []).filter((c) => c.id !== comment.id);
      commentsByFeedback = { ...commentsByFeedback, [f.id]: list };
    } catch (e) {
      commentError = e instanceof Error ? e.message : '댓글 삭제에 실패했어요.';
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
    <SectionHead title="피드백" countText={feedback.length > 0 ? `${feedback.length}건` : ''} />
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
            <div class="feedback-body">
              <div class="feedback-header">
                <ProfileIdentity name={f.author_name} avatar={f.author_avatar} primaryGroupName={f.author_primary_group} size="sm" />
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
              <button
                class="feedback-comments-count"
                class:open={commentInputOpen[f.id]}
                type="button"
                onclick={() => toggleCommentInput(f.id)}
                aria-expanded={!!commentInputOpen[f.id]}
                aria-label="댓글 입력 열기"
              >
                <MessageSquare size={12} strokeWidth={2.2}/>
                <span>댓글 {(commentsByFeedback[f.id] ?? []).length}</span>
              </button>
              {#if commentsByFeedback[f.id] === undefined || (commentsByFeedback[f.id] ?? []).length > 0 || commentInputOpen[f.id]}
              <div class="feedback-comments">
                  {#if commentsByFeedback[f.id] === undefined}
                    <div class="feedback-comments-loading">불러오는 중…</div>
                  {:else if (commentsByFeedback[f.id] ?? []).length > 0}
                    <ul class="feedback-comments-list">
                      {#each commentsByFeedback[f.id] ?? [] as c (c.id)}
                        <li class="feedback-comment">
                          <span class="feedback-comment-mark" aria-hidden="true">ㄴ</span>
                          <div class="feedback-comment-body">
                            <div class="feedback-comment-header">
                              <ProfileIdentity name={c.author_name} avatar={c.author_avatar} primaryGroupName={c.author_primary_group} size="xs" />
                              <span class="feedback-comment-time">{formatTimeAgo(c.created_at)}</span>
                            </div>
                            <p class="feedback-comment-text">{c.body}</p>
                          </div>
                          {#if store.me && c.author_id === store.me.id}
                            <button class="feedback-comment-del" type="button" onclick={() => removeComment(f, c)} aria-label="댓글 삭제" title="내 댓글 삭제">
                              <Trash2 size={11} strokeWidth={2.2}/>
                            </button>
                          {/if}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                  {#if commentInputOpen[f.id]}
                    <form class="feedback-comment-form" onsubmit={(e) => { e.preventDefault(); void submitComment(f); }}>
                      <input
                        class="feedback-comment-input"
                        type="text"
                        placeholder="댓글을 입력하세요…"
                        value={commentInput[f.id] ?? ''}
                        maxlength="500"
                        aria-label="댓글 입력"
                        oninput={(e) => { commentInput = { ...commentInput, [f.id]: (e.target as HTMLInputElement).value }; }}
                        onkeydown={(e) => { if (e.key === 'Escape') { commentInputOpen = { ...commentInputOpen, [f.id]: false }; commentInput = { ...commentInput, [f.id]: '' }; } }}
                      />
                      <button class="btn btn-accent btn-xs" type="submit" disabled={commentBusy || !(commentInput[f.id] ?? '').trim()}>등록</button>
                    </form>
                  {/if}
                  {#if commentError}
                    <StateMessage kind="error" text={commentError} />
                  {/if}
              </div>
              {/if}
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
