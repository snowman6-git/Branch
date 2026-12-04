<script lang="ts">
  import AdminHead from './AdminHead.svelte';
  import StateMessage from '../StateMessage.svelte';
  import { HardDrive, Activity, ScrollText, ImageOff, Trash2, LoaderCircle, Image as ImageIcon, X } from 'lucide-svelte';
  import { fetchServerStats, fetchOrphanImages, deleteOrphanImage, deleteAllOrphanImages, type ServerStats, type OrphanImage } from '../../store.svelte';
  import { formatTimeAgo } from '../../utils';

  let serverStats = $state<ServerStats | null>(null);
  let serverStatsLoading = $state(false);
  let serverStatsError = $state('');
  let statsTab = $state<'db' | 'traffic' | 'logs' | 'orphans'>('db');
  let orphans = $state<OrphanImage[]>([]);
  let orphansTotalBytes = $state(0);
  let orphanLoading = $state(false);
  let orphanDeleting = $state<string | null>(null);
  let orphanError = $state('');
  let orphanBulkDeleting = $state(false);
  let orphanPreview = $state<OrphanImage | null>(null);
  let logFilter = $state('');
  let logPage = $state(1);
  const LOG_PAGE_SIZE = 10;

  const filteredLogs = $derived((() => {
    if (!serverStats) return [];
    const q = logFilter.trim().toLowerCase();
    if (!q) return serverStats.logs;
    return serverStats.logs.filter((l) =>
      l.method.toLowerCase().includes(q) ||
      l.path.toLowerCase().includes(q) ||
      l.ip.toLowerCase().includes(q) ||
      String(l.status).includes(q)
    );
  })());

  const logTotalPages = $derived(Math.max(1, Math.ceil(filteredLogs.length / LOG_PAGE_SIZE)));
  const pageLogs = $derived(filteredLogs.slice((logPage - 1) * LOG_PAGE_SIZE, logPage * LOG_PAGE_SIZE));

  function setLogFilter(value: string) {
    logFilter = value;
    logPage = 1;
  }

  function gotoLogPage(p: number) {
    logPage = Math.min(Math.max(1, p), logTotalPages);
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  }

  function formatUptime(sec: number): string {
    if (sec < 60) return `${sec}초`;
    if (sec < 3600) return `${Math.floor(sec / 60)}분 ${sec % 60}초`;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h < 24) return `${h}시간 ${m}분`;
    return `${Math.floor(h / 24)}일 ${h % 24}시간`;
  }

  function statusClass(status: number): string {
    if (status < 300) return 'ok';
    if (status < 400) return 'warn';
    return 'err';
  }

  async function loadServerStats() {
    serverStatsLoading = true;
    serverStatsError = '';
    try {
      serverStats = await fetchServerStats();
    } catch (e) {
      serverStatsError = e instanceof Error ? e.message : '서버 통계 불러오기 실패';
    } finally {
      serverStatsLoading = false;
    }
  }

  $effect(() => {
    void loadServerStats();
  });

  // 고아 이미지 — 탭 진입 시 lazy 로딩
  $effect(() => {
    if (statsTab === 'orphans') void loadOrphans();
  });

  async function loadOrphans() {
    orphanLoading = true;
    orphanError = '';
    try {
      const result = await fetchOrphanImages();
      orphans = result.orphans;
      orphansTotalBytes = result.totalBytes;
    } catch (e) {
      orphanError = e instanceof Error ? e.message : '고아 이미지 불러오기 실패';
    } finally {
      orphanLoading = false;
    }
  }

  async function handleDeleteAllOrphanImages() {
    if (orphanBulkDeleting || orphans.length === 0) return;
    orphanBulkDeleting = true;
    orphanError = '';
    try {
      const result = await deleteAllOrphanImages();
      orphans = result.orphans;
      orphansTotalBytes = result.totalBytes;
    } catch (e) {
      orphanError = e instanceof Error ? e.message : '전체 삭제에 실패했어요.';
    } finally {
      orphanBulkDeleting = false;
    }
  }

  async function handleDeleteOrphan(filename: string) {
    if (orphanDeleting) return;
    orphanDeleting = filename;
    orphanError = '';
    try {
      const result = await deleteOrphanImage(filename);
      orphans = result.orphans;
      orphansTotalBytes = result.totalBytes;
    } catch (e) {
      orphanError = e instanceof Error ? e.message : '삭제에 실패했어요.';
    } finally {
      orphanDeleting = null;
    }
  }
</script>

<AdminHead title="서버 통계" subtitle="DB 크기 · 트래픽 · 서버 로그">
<section class="server-stats-section" aria-label="서버 통계">
  <div class="server-stats-head">
    <HardDrive size={14} strokeWidth={2.2}/>
    <span class="server-stats-title">서버 통계</span>
    {#if serverStats}
      <span class="server-stats-uptime">가동 {formatUptime(serverStats.uptimeSeconds)}</span>
    {/if}
  </div>

  <div class="server-stats-tabs" role="tablist">
    <button class="server-stats-tab" class:active={statsTab === 'db'} type="button" role="tab" aria-selected={statsTab === 'db'} onclick={() => statsTab = 'db'}><HardDrive size={13} strokeWidth={2.2}/> DB용량</button>
    <button class="server-stats-tab" class:active={statsTab === 'traffic'} type="button" role="tab" aria-selected={statsTab === 'traffic'} onclick={() => statsTab = 'traffic'}><Activity size={13} strokeWidth={2.2}/> 트래픽</button>
    <button class="server-stats-tab" class:active={statsTab === 'logs'} type="button" role="tab" aria-selected={statsTab === 'logs'} onclick={() => statsTab = 'logs'}><ScrollText size={13} strokeWidth={2.2}/> 서버 로그</button>
    <button class="server-stats-tab" class:active={statsTab === 'orphans'} type="button" role="tab" aria-selected={statsTab === 'orphans'} onclick={() => statsTab = 'orphans'}><ImageOff size={13} strokeWidth={2.2}/> 고아 이미지</button>
  </div>

  {#if serverStatsError}
    <StateMessage kind="error" text={serverStatsError} />
  {/if}

  {#if serverStatsLoading && !serverStats}
    <StateMessage text="불러오는 중…" />
  {:else if serverStats}
    {#if statsTab === 'db'}
      <div class="server-stats-grid">
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">DB 크기</span>
          <strong class="server-stats-cell-value">{formatBytes(serverStats.db.sizeBytes)}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">페이지</span>
          <strong class="server-stats-cell-value">{serverStats.db.pageCount}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">페이지 크기</span>
          <strong class="server-stats-cell-value">{formatBytes(serverStats.db.pageSize)}</strong>
        </div>
      </div>
    {:else if statsTab === 'traffic'}
      <div class="server-stats-grid">
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">총 요청</span>
          <strong class="server-stats-cell-value">{serverStats.traffic.total.toLocaleString()}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">오늘 요청</span>
          <strong class="server-stats-cell-value">{serverStats.traffic.today.toLocaleString()}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">총 전송</span>
          <strong class="server-stats-cell-value">{formatBytes(serverStats.traffic.totalBytes)}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">오늘 전송</span>
          <strong class="server-stats-cell-value">{formatBytes(serverStats.traffic.todayBytes)}</strong>
        </div>
        <div class="server-stats-cell">
          <span class="server-stats-cell-label">고유 IP</span>
          <strong class="server-stats-cell-value">{serverStats.traffic.uniqueIps}</strong>
        </div>
      </div>
      <div class="server-stats-top">
        <div class="server-stats-top-head"><Activity size={12} strokeWidth={2.4}/> 자주 오는 IP</div>
        {#if serverStats.traffic.topIps.length === 0}
          <p class="server-stats-empty">아직 요청 기록이 없어요.</p>
        {:else}
          <ul class="server-stats-top-list">
            {#each serverStats.traffic.topIps as ip (ip.ip)}
              <li><span class="server-stats-ip">{ip.ip}</span><span class="server-stats-count">{ip.count}</span></li>
            {/each}
          </ul>
        {/if}
      </div>
    {:else if statsTab === 'logs'}
      <div class="server-stats-logs">
        <div class="server-stats-filter">
          <input
            class="server-stats-filter-input"
            type="text"
            placeholder="필터 — method / path / ip / status"
            bind:value={logFilter}
            oninput={(e) => setLogFilter((e.currentTarget as HTMLInputElement).value)}
            aria-label="서버 로그 필터"
          />
          <span class="server-stats-filter-count">{filteredLogs.length}건</span>
        </div>
        {#if filteredLogs.length === 0}
          <p class="server-stats-empty">조건에 맞는 기록이 없어요.</p>
        {:else}
          <ul class="server-stats-log-list">
            {#each pageLogs as log (log.id)}
              <li class="server-stats-log-item">
                <span class="server-stats-log-method">{log.method}</span>
                <span class="server-stats-log-path">{log.path}</span>
                <span class="server-stats-log-status {statusClass(log.status)}">{log.status}</span>
                <span class="server-stats-log-ip" title={log.ip}>{log.ip}</span>
                <span class="server-stats-log-time">{formatTimeAgo(log.ts)}</span>
              </li>
            {/each}
          </ul>
          {#if logTotalPages > 1}
            <div class="server-stats-pagination">
              <button type="button" class="server-stats-page-btn" disabled={logPage <= 1} onclick={() => gotoLogPage(logPage - 1)} aria-label="이전 페이지">‹</button>
              <span class="server-stats-page-info">{logPage} / {logTotalPages}</span>
              <button type="button" class="server-stats-page-btn" disabled={logPage >= logTotalPages} onclick={() => gotoLogPage(logPage + 1)} aria-label="다음 페이지">›</button>
            </div>
          {/if}
        {/if}
      </div>
    {:else if statsTab === 'orphans'}
      <div class="orphan-tab">
        {#if orphanError}
          <StateMessage kind="error" text={orphanError} />
        {/if}
        {#if orphanLoading && orphans.length === 0}
          <StateMessage text="불러오는 중…" />
        {:else if orphans.length === 0}
          <div class="orphan-empty">
            <ImageOff size={28} strokeWidth={1.6} aria-hidden="true"/>
            <p>참조되지 않는 이미지가 없어요.</p>
            <small>문서에 쓰이지 않는 이미지 파일이 없어요.</small>
          </div>
        {:else}
          <div class="orphan-summary">
            <span class="orphan-count">총 {orphans.length}개</span>
            <span class="orphan-bytes">{formatBytes(orphansTotalBytes)}</span>
            <button
              class="orphan-bulk-delete"
              type="button"
              disabled={orphanBulkDeleting}
              onclick={handleDeleteAllOrphanImages}
              aria-label="모든 고아 이미지 삭제"
              title="참조되지 않는 모든 이미지를 삭제 (최근 60초 이내 파일은 보류)"
            >
              {#if orphanBulkDeleting}
                <LoaderCircle size={13} class="spin" strokeWidth={2.4}/>
              {:else}
                <Trash2 size={13} strokeWidth={2.2}/>
              {/if}
              <span>전체 삭제</span>
            </button>
          </div>
          <ul class="orphan-list">
            {#each orphans as o (o.filename)}
              <li class="orphan-item">
                <button
                  class="orphan-file-btn"
                  type="button"
                  title="이미지 미리보기"
                  aria-label="{o.filename} 미리보기"
                  onclick={() => orphanPreview = o}
                >
                  <ImageIcon size={12} strokeWidth={2.2} aria-hidden="true"/>
                  <span class="orphan-file">{o.filename}</span>
                </button>
                <span class="orphan-size">{formatBytes(o.sizeBytes)}</span>
                {#if o.recent}
                  <span class="orphan-recent">최근</span>
                {/if}
                <button
                  class="orphan-delete"
                  type="button"
                  disabled={o.recent || orphanDeleting === o.filename}
                  onclick={() => handleDeleteOrphan(o.filename)}
                  aria-label="{o.filename} 삭제"
                  title={o.recent ? '방금 업로드된 파일이라 잠시 후 삭제해 주세요.' : '삭제'}
                >
                  {#if orphanDeleting === o.filename}
                    <LoaderCircle size={12} class="spin" strokeWidth={2.4}/>
                  {:else}
                    <Trash2 size={13} strokeWidth={2.2}/>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  {:else}
    <StateMessage text="불러오는 중…" />
  {/if}
</section>
{#if orphanPreview}
  <button class="orphan-preview-scrim" type="button" aria-label="미리보기 닫기" onclick={() => orphanPreview = null}></button>
  <div class="orphan-preview" role="dialog" aria-modal="true" aria-label="이미지 미리보기">
    <button class="orphan-preview-close" type="button" aria-label="닫기" onclick={() => orphanPreview = null}><X size={16} strokeWidth={2.4}/></button>
    <div class="orphan-preview-body">
      <img class="orphan-preview-img" src={`/api/uploads/${encodeURIComponent(orphanPreview.filename)}`} alt={orphanPreview.filename} />
    </div>
    <div class="orphan-preview-foot">
      <span class="orphan-preview-name">{orphanPreview.filename}</span>
      <span class="orphan-preview-size">{formatBytes(orphanPreview.sizeBytes)}</span>
    </div>
  </div>
{/if}
</AdminHead>
