/** 링크 이동 확인 모달 — 외부 링크를 클릭하면 App에서 일괄 차단. */
export class LinkModal {
  href = $state<string | null>(null);

  open(href: string): void { this.href = href; }
  close(): void { this.href = null; }
  confirm(): void {
    const href = this.href;
    this.href = null;
    if (href) window.location.assign(href);
  }
}

export const linkModal = new LinkModal();
