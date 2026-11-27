export const PAPER_COLORS = [
  { name: '빨강', hex: '#e4574a' },
  { name: '노랑', hex: '#f2b93b' },
  { name: '하늘', hex: '#5aa9e6' },
  { name: '민트', hex: '#42bf9b' },
] as const;

export type GameState = 'fold' | 'ready' | 'alive' | 'world' | 'toFold';

export interface UiView {
  state: GameState;
  step: number;
  totalSteps: number;
  stepLabel?: string;
  launched: number;
}

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/** Thin DOM layer over the canvas. The game pushes a view; the UI never reads game state. */
export class Ui {
  onColor: (hex: string) => void = () => {};
  onAgain: () => void = () => {};
  onMuteToggle: () => boolean = () => false;

  private readonly msg = $('#msg');
  private readonly sub = $('#sub');
  private readonly dots = $('#dots');
  private readonly swatches = $('#swatches');
  private readonly again = $<HTMLButtonElement>('#again');
  private readonly count = $('#count');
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
      for (const b of this.swatches.querySelectorAll('.sw')) b.setAttribute('aria-pressed', String(b === btn));
      this.onColor(btn.dataset.c);
    });
    this.again.addEventListener('click', () => this.onAgain());
    this.mute.addEventListener('click', () => {
      this.mute.textContent = this.onMuteToggle() ? '소리 끔' : '소리 켬';
    });
  }

  hideSwatches(): void {
    this.swatches.hidden = true;
  }

  render(v: UiView): void {
    this.dots.innerHTML = Array.from({ length: v.totalSteps }, (_, i) => `<i class="${i < v.step ? 'on' : ''}"></i>`).join('');
    this.dots.hidden = v.state === 'world';
    this.swatches.hidden = !(v.state === 'fold' && v.step === 0);
    this.again.hidden = v.state !== 'world';
    this.count.hidden = v.launched === 0;
    this.count.querySelector('b')!.textContent = String(v.launched);

    switch (v.state) {
      case 'fold':
        this.say(v.stepLabel ?? '', v.step === 0 ? '먼저 종이 색을 골라 보세요' : '');
        break;
      case 'ready':
        this.say('톡 누르면 배로 펼쳐져요', '접은 모자를 펼치면 종이배가 돼요');
        break;
      case 'alive':
        this.say('짠!');
        break;
      case 'world':
        this.say('강물을 따라 둥실둥실', '배를 톡 누르면 폴짝 · 옆으로 끌면 둘러보기');
        break;
      case 'toFold':
        this.say('새 종이를 꺼내는 중…');
        break;
    }
  }

  /** Swipe hint at a screen position, pointing along `angle` (radians). */
  pointArrow(x: number, y: number, angle: number): void {
    this.arrow.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad)`;
    this.arrow.style.opacity = '1';
  }

  hideArrow(): void {
    this.arrow.style.opacity = '0';
  }

  private say(main: string, sub = ''): void {
    this.msg.textContent = main;
    this.sub.textContent = sub;
    this.sub.hidden = !sub;
  }
}
