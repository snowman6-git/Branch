<script lang="ts">
  import { fade, scale } from 'svelte/transition';
  import { X, Upload, Trash2, Check, LoaderCircle, ImageOff } from 'lucide-svelte';
  import { uploadImage, setAvatar } from '../store.svelte';

  let {
    open,
    currentAvatar,
    onClose,
    onSaved = undefined,
    onRemoved = undefined,
  }: {
    open: boolean;
    currentAvatar: string | null;
    onClose: () => void;
    onSaved?: () => void;
    onRemoved?: () => void;
  } = $props();

  let fileInput: HTMLInputElement | undefined = $state();
  let objectUrl = $state<string | null>(null);
  let fileName = $state('');
  let fileLoaded = $state(false);
  let cropX = $state(0);
  let cropY = $state(0);
  let zoom = $state(1);
  let saving = $state(false);
  let error = $state('');
  let frameEl: HTMLDivElement | undefined = $state();
  let drag = $state<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // 모달이 열릴 때 상태 초기화
  $effect(() => {
    if (!open) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
      fileName = '';
      fileLoaded = false;
      cropX = 0;
      cropY = 0;
      zoom = 1;
      error = '';
    }
  });

  function pickFile() { fileInput?.click(); }

  function onPicked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    error = '';
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    fileName = file.name;
    fileLoaded = false;
    cropX = 0;
    cropY = 0;
    zoom = 1;
    const img = new Image();
    img.onload = () => { fileLoaded = true; };
    img.onerror = () => { error = '이미지를 읽을 수 없어요.'; objectUrl = null; fileLoaded = false; };
    img.src = objectUrl;
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') onClose();
  }

  function onPointerDown(e: PointerEvent) {
    if (!fileLoaded) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    drag = { startX: e.clientX, startY: e.clientY, origX: cropX, origY: cropY };
  }

  function onPointerMove(e: PointerEvent) {
    if (!drag) return;
    cropX = drag.origX + (e.clientX - drag.startX);
    cropY = drag.origY + (e.clientY - drag.startY);
  }

  function onPointerUp() { drag = null; }

  function onWheel(e: WheelEvent) {
    if (!fileLoaded) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    zoom = Math.min(3, Math.max(1, zoom + delta));
  }

  function resetCrop() {
    cropX = 0;
    cropY = 0;
    zoom = 1;
  }

  async function save() {
    if (!fileLoaded || !objectUrl || saving) return;
    saving = true;
    error = '';
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const SIZE = 480;
          canvas.width = SIZE;
          canvas.height = SIZE;
          const ctx = canvas.getContext('2d');
          if (!ctx) { error = '캔버스를 만들 수 없어요.'; saving = false; return; }
          const s = Math.max(SIZE / img.naturalWidth, SIZE / img.naturalHeight) * zoom;
          const drawW = img.naturalWidth * s;
          const drawH = img.naturalHeight * s;
          const frameW = frameEl?.getBoundingClientRect().width ?? 320;
          const scale = SIZE / frameW;
          const dx = (SIZE - drawW) / 2 + cropX * scale;
          const dy = (SIZE - drawH) / 2 + cropY * scale;
          ctx.drawImage(img, dx, dy, drawW, drawH);
          canvas.toBlob(async (blob) => {
            if (!blob) { error = '이미지 변환에 실패했어요.'; saving = false; return; }
            try {
              const file = new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
              const url = await uploadImage(file);
              await setAvatar(url);
              saving = false;
              onSaved?.();
              onClose();
            } catch (e) {
              error = e instanceof Error ? e.message : '업로드에 실패했어요.';
              saving = false;
            }
          }, 'image/jpeg', 0.92);
        } catch (e) {
          error = '이미지 처리에 실패했어요.';
          saving = false;
        }
      };
      img.onerror = () => { error = '이미지를 읽을 수 없어요.'; saving = false; };
      img.src = objectUrl;
    } catch (e) {
      error = '이미지 처리에 실패했어요.';
      saving = false;
    }
  }

  async function removePhoto() {
    saving = true;
    error = '';
    try {
      await setAvatar(null);
      saving = false;
      onRemoved?.();
      onClose();
    } catch (e) {
      error = e instanceof Error ? e.message : '사진 삭제에 실패했어요.';
      saving = false;
    }
  }
</script>

{#if open}
  <button class="modal-scrim" transition:fade={{ duration: 160 }} type="button" aria-label="닫기" onclick={onClose}></button>
  <div class="crop-modal" transition:scale={{ start: 0.96, duration: 180 }} role="dialog" aria-label="프로필 사진" tabindex="-1" onkeydown={onKey}>
    <div class="crop-modal-head">
      <h2>프로필 사진</h2>
      <button class="x-btn" type="button" onclick={onClose} aria-label="닫기"><X size={16} strokeWidth={2.4}/></button>
    </div>

    <div class="crop-body">
      <div class="crop-frame" bind:this={frameEl}>
        {#if objectUrl}
          <div class="crop-touch" class:dragging={!!drag} onpointerdown={onPointerDown} onpointermove={onPointerMove} onpointerup={onPointerUp} onpointercancel={onPointerUp} onwheel={onWheel}>
            <img src={objectUrl} alt="업로드한 사진" class="crop-img" style="transform: translate(calc(-50% + {cropX}px), calc(-50% + {cropY}px)) scale({zoom})" draggable="false" />
          </div>
        {:else}
          <div class="crop-empty">
            <ImageOff size={26} strokeWidth={1.6} aria-hidden="true"/>
            <p>사진을 선택해 주세요</p>
          </div>
        {/if}
      </div>

      {#if fileLoaded}
        <div class="crop-controls">
          <label class="crop-zoom-label">
            <span>줌</span>
            <input type="range" min="1" max="3" step="0.05" bind:value={zoom} aria-label="줌 조절" />
            <span class="crop-zoom-value">{zoom.toFixed(1)}×</span>
          </label>
          <button class="crop-reset" type="button" onclick={resetCrop}>초기화</button>
        </div>
      {/if}

      {#if error}
        <p class="crop-error" role="alert">{error}</p>
      {/if}
    </div>

    <div class="crop-foot">
      <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" class="crop-file-input" onchange={onPicked} />
      <button class="btn btn-ghost" type="button" onclick={pickFile}>
        <Upload size={13} strokeWidth={2.2}/>
        {fileName ? '다른 사진 선택' : '사진 선택'}
      </button>
      {#if currentAvatar}
        <button class="btn btn-ghost" type="button" onclick={removePhoto} disabled={saving} aria-label="사진 삭제">
          <Trash2 size={13} strokeWidth={2.2}/>
          삭제
        </button>
      {/if}
      <span class="crop-spacer"></span>
      <button class="btn btn-dark" type="button" onclick={onClose} disabled={saving}>취소</button>
      {#if fileLoaded}
        <button class="btn btn-accent" type="button" onclick={save} disabled={saving}>
          {#if saving}<LoaderCircle size={14} class="spin" strokeWidth={2.4}/>{:else}<Check size={14} strokeWidth={2.6}/>{/if}
          저장
        </button>
      {/if}
    </div>
  </div>
{/if}
