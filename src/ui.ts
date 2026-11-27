export const PAPER_COLORS = [
  { name: '빨강', hex: '#e4574a' },
  { name: '노랑', hex: '#f2b93b' },
  { name: '하늘', hex: '#5aa9e6' },
  { name: '민트', hex: '#42bf9b' },
] as const;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/** Thin DOM layer over the canvas. The game tells it what to show; it never reads game state. */
export class Ui {
  onColor: (hex: string) => void = () => {};
  onFold: () => void = () => {};
  onClose: () => void = () => {};
  onMuteToggle: () => boolean = () => false;

  private readonly msg = $('#msg');
  private readonly sub = $('#sub');
  private readonly dots = $('#dots');
  private readonly swatches = $('#swatches');
  private readonly foldBtn = $<HTMLButtonElement>('#fold');
  private readonly closeBtn = $<HTMLButtonElement>('#close');
  private readonly progress = $('#progress');
  private readonly mute = $<HTMLButtonElement>('#mute');
  private readonly arrow = $('#arrow');

  constructor(selected: string) {
    this.swatches.innerHTML = PAPER_COLORS.map(
      (c) =>
        `<button class="sw" type="button" style="background:${c.hex}" aria-label="${c.name} 종이" aria-pressed="${c.hex === selected}" data-c="${c.hex}"></button>`,
    ).join('');
    this.swatches.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.sw');
      if (!btn?.dataset.c) return;
      this.select(btn.dataset.c);
      this.onColor(btn.dataset.c);
    });
    this.foldBtn.addEventListener('click', () => this.onFold());
    this.closeBtn.addEventListener('click', () => this.onClose());
    this.mute.addEventListener('click', () => {
      this.mute.textContent = this.onMuteToggle() ? '소리 끔' : '소리 켬';
    });
  }

  say(main: string, sub = ''): void {
    this.msg.textContent = main;
    this.sub.textContent = sub;
    this.sub.hidden = !sub;
  }

  /** Fold progress dots; pass null to hide them. */
  steps(done: number | null, total = 0): void {
    this.dots.hidden = done === null;
    if (done === null) return;
    this.dots.innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
  }

  show(parts: { swatches: boolean; fold: boolean; close: boolean }): void {
    this.swatches.hidden = !parts.swatches;
    this.foldBtn.hidden = !parts.fold;
    this.closeBtn.hidden = !parts.close;
  }

  land(open: number, total: number): void {
    this.progress.hidden = false;
    this.progress.innerHTML = `펼친 땅 <b>${open}</b>/${total}`;
  }

  /** Swipe hint at a screen position, pointing along `angle` (radians). */
  pointArrow(x: number, y: number, angle: number): void {
    this.arrow.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad)`;
    this.arrow.style.opacity = '1';
  }

  hideArrow(): void {
    this.arrow.style.opacity = '0';
  }

  private select(hex: string): void {
    for (const b of this.swatches.querySelectorAll('.sw')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.c === hex));
  }
}
