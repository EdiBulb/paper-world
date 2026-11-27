import { BOOK, canFold, entryState, progress, type BookChapter, type BookEntry, type BookProgress } from './book';
import { tint } from './materials';
import { foldedSilhouette } from './paper/silhouette';
import type { FoldPattern } from './paper/patterns';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

/**
 * The origami book screen: chapter tabs, a card per resident, and overall progress.
 * Every string inserted as HTML is either static book data or a colour validated
 * by the save loader, so there's no user-typed text to escape.
 */
export class BookView {
  /** The player chose a resident to fold. */
  onPick: (patternId: string) => void = () => {};

  private readonly root = $('#book');
  private readonly tabs = $('#book-tabs');
  private readonly grid = $('#book-grid');
  private readonly count = $('#book-count');
  private readonly bar = $<HTMLElement>('#book-bar');
  private readonly button = $<HTMLButtonElement>('#book-btn');
  private readonly badge = $('#book-badge');
  private readonly patterns: Map<string, FoldPattern>;
  private readonly icons = new Map<string, string>();
  private state: BookProgress = { openLands: 1, revived: {} };
  private chapter = 0;

  constructor(patterns: readonly FoldPattern[]) {
    this.patterns = new Map(patterns.map((p) => [p.id, p]));
    this.button.addEventListener('click', () => this.open());
    $('#book-close').addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close(); // tap outside the sheet
    });
    this.root.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    this.tabs.addEventListener('click', (e) => {
      const i = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-ch]')?.dataset.ch;
      if (i === undefined) return;
      this.chapter = Number(i);
      this.render();
    });
    this.grid.addEventListener('click', (e) => {
      const id = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pattern]')?.dataset.pattern;
      if (!id) return;
      this.close();
      this.onPick(id);
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  update(state: BookProgress): void {
    // Re-render only on a real change, so an open book's buttons aren't replaced under a finger.
    const changed = state.openLands !== this.state.openLands || JSON.stringify(state.revived) !== JSON.stringify(this.state.revived);
    this.state = state;
    if (this.isOpen && changed) this.render();
  }

  /** A dot on the book button: there's something new to read. */
  markNew(on: boolean): void {
    this.badge.hidden = !on;
  }

  /** Open the book, by default on the newest unfolded chapter. */
  open(chapter = this.state.openLands - 1): void {
    this.chapter = Math.max(0, Math.min(BOOK.length - 1, chapter));
    this.markNew(false);
    this.root.hidden = false;
    this.render();
    $<HTMLButtonElement>('#book-close').focus();
  }

  close(): void {
    this.root.hidden = true;
  }

  private render(): void {
    const { revived, total } = progress(this.state);
    this.count.textContent = `되살린 주민 ${revived} / ${total}`;
    this.bar.style.width = `${(revived / total) * 100}%`;

    this.tabs.innerHTML = BOOK.map((c, i) => {
      const open = c.land < this.state.openLands;
      return `<button type="button" role="tab" data-ch="${i}" aria-selected="${i === this.chapter}">${open ? c.title.split(' · ')[0] : '?장'}</button>`;
    }).join('');

    const chapter = BOOK[this.chapter];
    const open = chapter.land < this.state.openLands;
    this.grid.innerHTML =
      `<h3 class="chapter">${open ? chapter.title : '아직 접혀 있는 책장'}</h3>` + chapter.entries.map((e) => this.card(chapter, e)).join('');
  }

  private card(chapter: BookChapter, entry: BookEntry): string {
    const state = entryState(chapter, entry, this.state);
    const known = state === 'ready' || state === 'revived';
    const foldable = canFold(chapter, entry, this.state);
    const icon =
      known && entry.pattern ? this.icon(entry.pattern, state === 'revived' ? this.state.revived[entry.id] : null) : '<span class="q">?</span>';
    const text =
      state === 'revived'
        ? `<p class="memo">“${entry.memo}”</p>`
        : state === 'ready'
          ? '<p class="hint">납작하게 잠들어 있어요</p>'
          : state === 'sleeping'
            ? '<p class="hint">아직 어디선가 잠들어 있어요</p>'
            : '<p class="hint">이 책장은 아직 접혀 있어요</p>';
    const go = foldable ? `<span class="go">${state === 'revived' ? '한 번 더 접기' : '접어서 깨우기'}</span>` : '';
    const inner =
      `<div class="icon">${icon}</div><p class="name">${known ? entry.name : '???'}</p>` +
      (known ? `<p class="kind">${entry.kind}</p>` : '') +
      text +
      go;
    return foldable
      ? `<button type="button" class="card ${state}" data-pattern="${entry.pattern}" aria-label="${entry.name} 접기">${inner}</button>`
      : `<div class="card ${state}">${inner}</div>`;
  }

  /** The pattern's real folded shape as a small SVG: coloured if revived, pale and dashed if still asleep. */
  private icon(patternId: string, color: string | null): string {
    const key = `${patternId}|${color ?? ''}`;
    const cached = this.icons.get(key);
    if (cached) return cached;
    const pattern = this.patterns.get(patternId);
    if (!pattern) return '<span class="q">?</span>';
    const { faces, bounds: b } = foldedSilhouette(pattern);
    const pad = 0.15;
    const w = b.maxX - b.minX + pad * 2;
    const h = b.maxY - b.minY + pad * 2;
    const polys = faces
      .map((f) => {
        const points = f.pts.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join(' ');
        const fill = color ? (f.front ? color : tint(color)) : '#f1e8d6';
        return `<polygon points="${points}" fill="${fill}"/>`;
      })
      .join('');
    const stroke = color ? 'stroke="rgba(59,49,39,.35)"' : 'stroke="#b9a684" stroke-dasharray=".06 .05"';
    const svg = `<svg viewBox="${(b.minX - pad).toFixed(3)} ${(-b.maxY - pad).toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}" ${stroke} stroke-width=".025" stroke-linejoin="round" aria-hidden="true">${polys}</svg>`;
    this.icons.set(key, svg);
    return svg;
  }
}
