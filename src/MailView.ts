import { QUESTS, STARS_PER_PAGE, diaryPages, stars, type Quest } from './quests';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/**
 * The mailbox screen: letters from residents, the jar of paper stars, and Sol's diary.
 * All text shown is static game data, so nothing here needs escaping.
 */
export class MailView {
  private readonly root = $('#mail');
  private readonly list = $('#mail-list');
  private readonly jar = $('#mail-stars');
  private readonly button = $<HTMLButtonElement>('#mail-btn');
  private readonly badge = $('#mail-badge');
  private open_: Quest[] = [];
  private completed: readonly string[] = [];
  private seen = new Set<string>();
  enabled = false;

  constructor() {
    this.button.addEventListener('click', () => this.open());
    $('#mail-close').addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
  }

  /** Show or hide the mailbox button (it only exists once the mailbox is awake). */
  show(visible: boolean): void {
    this.button.hidden = !visible || !this.enabled;
  }

  update(open: Quest[], completed: readonly string[]): void {
    const changed = open.map((q) => q.id).join() !== this.open_.map((q) => q.id).join() || completed.length !== this.completed.length;
    this.open_ = open;
    this.completed = completed;
    const unread = open.filter((q) => !this.seen.has(q.id)).length;
    this.badge.hidden = unread === 0;
    this.badge.textContent = String(unread);
    if (!this.root.hidden && changed) this.render();
  }

  /** Letters already in the box when a save is loaded aren't news. */
  markAllSeen(): void {
    for (const q of this.open_) this.seen.add(q.id);
    this.badge.hidden = true;
  }

  open(): void {
    this.root.hidden = false;
    this.render();
    this.markAllSeen();
    $<HTMLButtonElement>('#mail-close').focus();
  }

  close(): void {
    this.root.hidden = true;
  }

  private render(): void {
    const n = stars(this.completed);
    this.jar.innerHTML = `<span class="stars">${'★'.repeat(n)}<i>${'☆'.repeat(Math.max(0, QUESTS.length - n))}</i></span> 종이별 ${n}개`;

    const letters = this.open_.map(
      (q) => `<article class="letter"><p class="from">${q.fromName}의 편지</p><p class="text">“${q.letter}”</p><p class="note">서두르지 않아도 돼요</p></article>`,
    );
    const done = QUESTS.filter((q) => this.completed.includes(q.id)).map(
      (q) => `<article class="letter done"><p class="from">${q.fromName} <span>★ 들어줬어요</span></p><p class="text">“${q.thanks}”</p></article>`,
    );
    const pages = diaryPages(this.completed).map(
      (text, i) => `<article class="letter diary"><p class="from">솔의 일기 ${i + 1}쪽</p><p class="text">${text}</p></article>`,
    );
    const toNext = STARS_PER_PAGE - (n % STARS_PER_PAGE);
    const empty =
      letters.length || done.length ? '' : '<p class="empty">아직 편지가 없어요. 주민을 깨우면 편지가 와요.</p>';
    const diaryHint =
      pages.length * STARS_PER_PAGE >= QUESTS.length
        ? ''
        : `<p class="empty">별 ${toNext}개를 더 모으면 솔의 일기 한 쪽이 열려요.</p>`;
    this.list.innerHTML = empty + letters.join('') + pages.join('') + done.join('') + diaryHint;
  }
}
