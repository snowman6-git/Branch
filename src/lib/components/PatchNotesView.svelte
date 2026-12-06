<script lang="ts">
  import { Plus, Trash2, ImagePlus, LoaderCircle, ChevronDown, Link as LinkIcon, Megaphone } from 'lucide-svelte';
  import SvelteMarkdown from '@humanspeak/svelte-markdown';
  import { markedFootnote } from '@humanspeak/svelte-markdown/extensions';
  import { preprocessInlineFootnotes } from '../markdown';
  import { markedLinkText } from '../linkText';
  import { store, fetchPatchNotes, addPatchNote, deletePatchNote, uploadImage, type PatchNote, type Announcement } from '../store.svelte';
  import Dropdown from './Dropdown.svelte';
  import ProfileIdentity from './ProfileIdentity.svelte';
  import LinkText from './LinkText.svelte';
  import MarkdownLink from './MarkdownLink.svelte';
  import CodeBlock from './CodeBlock.svelte';
  import ImageBlock from './ImageBlock.svelte';
  import FootnoteRef from './FootnoteRef.svelte';
  import FootnoteSection from './FootnoteSection.svelte';
  import { formatTimeAgo } from '../utils';
  import PageHead from './PageHead.svelte';
  import SectionHead from './SectionHead.svelte';
  import StateMessage from './StateMessage.svelte';

  const isAdmin = $derived(store.me?.role === '관리자' && store.me?.status === 'approved');

  let { announcement }: { announcement: Announcement | null } = $props();

  let notes = $state<PatchNote[]>([]);
  let loading = $state(false);
  let error = $state('');
  let showForm = $state(false);
  let newBody = $state('');
  let newCategory = $state<'bug' | 'feature' | 'security' | 'optimization'>('feature');
  let busy = $state(false);
  let deletingId = $state<number | null>(null);
  let deleteBusyId = $state<number | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();
  let textareaEl: HTMLTextAreaElement | undefined = $state();
  let uploading = $state(false);
  let imageMenuOpen = $state(false);

  const categoryOptions = [
    { value: 'bug', label: '버그' },
    { value: 'feature', label: '기능' },
    { value: 'security', label: '보안' },
    { value: 'optimization', label: '최적화' },
  ];

  function categoryLabel(category: string): string {
    const found = categoryOptions.find((o) => o.value === category);
    return found?.label ?? category;
  }

  const markdownExtensions = [markedFootnote(), markedLinkText()];
  const markdownRenderers = { code: CodeBlock, image: ImageBlock, footnoteRef: FootnoteRef, footnoteSection: FootnoteSection, linkText: LinkText, link: MarkdownLink };

  // 인라인 각주 [*내용] → [^fnN] 참조 + 문서 끝에 정의 추가 (DocView와 동일 로직)

  function canDelete(n: PatchNote): boolean {
    if (!store.me) return false;
    return n.author_id === store.me.id || isAdmin;
  }

  function insertImage(url: string) {
    const start = textareaEl?.selectionStart ?? newBody.length;
    const end = textareaEl?.selectionEnd ?? newBody.length;
    const selected = newBody.slice(start, end);
    const before = newBody.slice(0, start);
    const after = newBody.slice(end);
    const img = selected ? `![${selected}](${url})` : `![](${url})`;
    newBody = before + img + after;
    setTimeout(() => {
      textareaEl?.focus();
      textareaEl?.setSelectionRange(start + img.length, start + img.length);
    }, 0);
  }

  async function handleImageFile(file: File | undefined | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) { error = '이미지는 이미지 파일만 가능해요.'; return; }
    if (file.size > 5 * 1024 * 1024) { error = '이미지 파일은 5MB 이하여야 해요.'; return; }
    uploading = true;
    error = '';
    try {
      const url = await uploadImage(file);
      insertImage(url);
    } catch (e) {
      error = e instanceof Error ? e.message : '이미지 업로드에 실패했어요.';
    } finally {
      uploading = false;
    }
  }

  function pickImage() { fileInput?.click(); imageMenuOpen = false; }

  function insertImageUrl() {
    const ta = textareaEl;
    const start = ta?.selectionStart ?? newBody.length;
    const end = ta?.selectionEnd ?? newBody.length;
    const before = newBody.slice(0, start);
    const after = newBody.slice(end);
    const md = '![]()';
    newBody = before + md + after;
    setTimeout(() => {
      textareaEl?.focus();
      textareaEl?.setSelectionRange(start + 3, start + 3);
    }, 0);
    imageMenuOpen = false;
  }

  async function onImageSelected(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    await handleImageFile(file);
  }

  function closeImageMenu() { imageMenuOpen = false; }

  function onPaste(e: ClipboardEvent) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.type.startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          e.preventDefault();
          void handleImageFile(file);
          return;
        }
      }
    }
    // 이미지가 아니면 기본 붙여넣기 유지
  }

  async function load() {
    loading = true;
    error = '';
    try {
      notes = await fetchPatchNotes();
    } catch (e) {
      error = e instanceof Error ? e.message : '패치노트를 불러오지 못했어요.';
    } finally {
      loading = false;
    }
  }

  async function submit() {
    const body = newBody.trim();
    if (!body || busy) return;
    busy = true;
    error = '';
    try {
      await addPatchNote(newCategory, body);
      newBody = '';
      newCategory = 'feature';
      showForm = false;
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : '패치노트를 등록하지 못했어요.';
    } finally {
      busy = false;
    }
  }

  async function handleDelete(n: PatchNote) {
    if (deletingId !== n.id) {
      deletingId = n.id;
      return;
    }
    deleteBusyId = n.id;
    error = '';
    try {
      await deletePatchNote(n.id);
      notes = notes.filter((x) => x.id !== n.id);
      deletingId = null;
    } catch (e) {
      error = e instanceof Error ? e.message : '패치노트 삭제에 실패했어요.';
      deletingId = null;
    } finally {
      deleteBusyId = null;
    }
  }

  $effect(() => {
    void load();
  });
</script>

<PageHead kicker="업데이트" title="패치노트" subtitle="앱의 변경 사항을 기록하는 곳이에요.">

  <section class="patchnotes-section" aria-label="패치노트">
    <SectionHead title="패치노트" countText={notes.length > 0 ? `${notes.length}건` : ''} />
    {#if announcement}
      <div class="patchnote-announce" role="note" aria-label="전역 공지">
        <span class="patchnote-announce-icon" aria-hidden="true"><Megaphone size={15} strokeWidth={2.2}/></span>
        <div class="patchnote-announce-body">
          <span class="patchnote-announce-label">공지</span>
          <span class="patchnote-announce-text">{announcement.body}</span>
        </div>
      </div>
    {/if}
    {#if error}
      <StateMessage kind="error" text={error} />
    {/if}
    {#if loading && notes.length === 0}
      <StateMessage text="불러오는 중…" />
    {:else if notes.length === 0}
      <StateMessage text="등록된 패치노트가 없어요." />
    {:else}
      <ul class="patchnotes-list">
        {#each notes as n (n.id)}
          <li class="patchnote-item">
            <div class="patchnote-body">
              <div class="patchnote-meta">
                <ProfileIdentity name={n.author_name} avatar={n.author_avatar} primaryGroupName={n.author_primary_group} size="sm" />
                <span class="patchnote-time">{formatTimeAgo(n.created_at)}</span>
              </div>
              <div class="patchnote-row">
                <span class="patchnote-category patchnote-category-{n.category}">{categoryLabel(n.category)}</span>
              </div>
              <div class="patchnote-text patchnote-markdown">
                <SvelteMarkdown source={preprocessInlineFootnotes(n.body)} options={{ breaks: true }} extensions={markdownExtensions} renderers={markdownRenderers} />
              </div>
              <div class="patchnote-admin-row">
                {#if canDelete(n)}
                  <button
                    class="patchnote-delete-btn"
                    class:confirm={deletingId === n.id}
                    type="button"
                    disabled={deleteBusyId === n.id}
                    onclick={() => handleDelete(n)}
                    aria-label={deletingId === n.id ? '정말 삭제할까요?' : `${n.author_name} 패치노트 삭제`}
                    title={deletingId === n.id ? '정말 삭제할까요?' : '패치노트 삭제'}
                  >
                    <Trash2 size={12} strokeWidth={2.2}/>
                    {deletingId === n.id ? '정말 삭제할까요?' : ''}
                  </button>
                {/if}
              </div>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="patchnote-foot">
      {#if showForm}
        <form class="patchnote-form" onsubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div class="patchnote-form-toolbar">
            <div class="patchnote-form-category">
              <Dropdown
                options={categoryOptions}
                value={newCategory}
                search={false}
                onchange={(v) => { newCategory = v as 'bug' | 'feature' | 'security' | 'optimization'; }}
                placeholder="카테고리"
                ariaLabel="카테고리"
              />
            </div>
            <div class="patchnote-image-dropdown" onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) closeImageMenu(); }}>
              <div class="patchnote-image-split">
                <button class="patchnote-image-btn" type="button" onclick={pickImage} disabled={uploading} aria-label="이미지 업로드" title="이미지 업로드 (Ctrl+V 붙여넣기)">
                  {#if uploading}<LoaderCircle size={13} class="spin" strokeWidth={2.4}/>{:else}<ImagePlus size={14} strokeWidth={2.2}/>{/if}
                  {uploading ? '업로드 중…' : '이미지'}
                </button>
                <button class="patchnote-image-chev" type="button" onclick={() => { imageMenuOpen = !imageMenuOpen; }} disabled={uploading} aria-label="이미지 추가 옵션" aria-expanded={imageMenuOpen}>
                  <ChevronDown size={13} strokeWidth={2.4}/>
                </button>
              </div>
              {#if imageMenuOpen}
                <div class="patchnote-image-panel" role="menu">
                  <button type="button" role="menuitem" onclick={pickImage}>
                    <ImagePlus size={13} strokeWidth={2.2}/>
                    파일 업로드
                  </button>
                  <button type="button" role="menuitem" onclick={insertImageUrl}>
                    <LinkIcon size={13} strokeWidth={2.2}/>
                    URL 붙여넣기
                  </button>
                </div>
              {/if}
            </div>
            <input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" class="patchnote-file-input" hidden bind:this={fileInput} onchange={onImageSelected} aria-hidden="true" />
          </div>
          <textarea
            bind:this={textareaEl}
            class="patchnote-input"
            placeholder="패치노트 내용을 입력하세요… (Ctrl+V 이미지도 붙여넣기 가능)"
            bind:value={newBody}
            aria-label="패치노트 내용"
            maxlength="1000"
            rows="3"
            onpaste={onPaste}
            onkeydown={(e) => { if (e.key === 'Escape') { showForm = false; newBody = ''; } }}
          ></textarea>
          <div class="patchnote-form-actions">
            <button class="btn btn-ghost btn-sm" type="button" onclick={() => { showForm = false; newBody = ''; newCategory = 'feature'; }}>취소</button>
            <button class="btn btn-accent btn-sm" type="submit" disabled={busy || !newBody.trim() || uploading}>{busy ? '등록 중…' : '등록'}</button>
          </div>
        </form>
      {:else}
        <button class="btn btn-ghost btn-sm" type="button" onclick={() => { showForm = true; }}>
          <Plus size={12} strokeWidth={2.4}/>
          작성
        </button>
      {/if}
    </div>
  </section>
</PageHead>
