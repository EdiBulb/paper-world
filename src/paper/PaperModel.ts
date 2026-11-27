import { bounds, polygonArea, reflect, signedDistance, splitPolygon, type Vec2 } from './geometry2d';
import type { FoldPattern, FoldStep } from './patterns';

export interface Face {
  pts: Vec2[];
  /** Stacking order; higher sits on top. */
  layer: number;
  /** Set while a fold is in progress. */
  moving?: boolean;
  /** Where a moving face will sit once the fold lands. */
  targetLayer?: number;
}

const MIN_AREA = 1e-6;

/**
 * The state of a sheet of paper as a stack of flat convex faces.
 * A fold = split every face by the crease, then mirror the moving side across it
 * and put it on top in reverse order (the bottom layer of the flap ends up highest).
 */
export class PaperModel {
  faces: Face[] = [];
  stepIndex = 0;
  private active: FoldStep | null = null;

  constructor(public pattern: FoldPattern) {
    this.reset();
  }

  setPattern(pattern: FoldPattern): void {
    this.pattern = pattern;
    this.reset();
  }

  reset(): void {
    this.faces = [{ pts: [...this.pattern.sheet], layer: 0 }];
    this.stepIndex = 0;
    this.active = null;
  }

  get currentStep(): FoldStep | undefined {
    return this.pattern.steps[this.stepIndex];
  }

  get activeStep(): FoldStep | null {
    return this.active;
  }

  get isComplete(): boolean {
    return this.stepIndex >= this.pattern.steps.length;
  }

  get topLayer(): number {
    return Math.max(...this.faces.map((f) => f.layer));
  }

  /** Which way the moving side lies relative to the crease: +1 left, -1 right. */
  movingSign(step: FoldStep): number {
    return Math.sign(signedDistance(step.movingSide, step.line));
  }

  /** Split faces along the current crease and mark the flap. Returns false if nothing would move. */
  begin(): boolean {
    const step = this.currentStep;
    if (!step || this.active) return false;
    const sign = this.movingSign(step);
    const next: Face[] = [];
    for (const f of this.faces) {
      const [left, right] = splitPolygon(f.pts, step.line);
      const moving = sign > 0 ? left : right;
      const staying = sign > 0 ? right : left;
      if (staying.length > 2 && polygonArea(staying) > MIN_AREA) next.push({ pts: staying, layer: f.layer });
      if (moving.length > 2 && polygonArea(moving) > MIN_AREA) next.push({ pts: moving, layer: f.layer, moving: true });
    }
    const flap = next.filter((f) => f.moving);
    if (!flap.length) return false;

    const top = Math.max(...next.map((f) => f.layer));
    const flapTop = Math.max(...flap.map((f) => f.layer));
    for (const f of flap) f.targetLayer = top + 1 + (flapTop - f.layer);

    this.faces = next;
    this.active = step;
    return true;
  }

  /** Land the fold: mirror the flap and restack it. */
  commit(): void {
    const step = this.active;
    if (!step) return;
    for (const f of this.faces) {
      if (!f.moving) continue;
      f.pts = f.pts.map((p) => reflect(p, step.line));
      f.layer = f.targetLayer ?? f.layer;
      delete f.moving;
      delete f.targetLayer;
    }
    this.active = null;
    this.stepIndex++;
  }

  /** Abandon the fold. The extra splits stay, which is harmless. */
  cancel(): void {
    for (const f of this.faces) {
      delete f.moving;
      delete f.targetLayer;
    }
    this.active = null;
  }

  centre(): Vec2 {
    const b = bounds(this.faces.map((f) => f.pts));
    return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2];
  }

  totalArea(): number {
    return this.faces.reduce((s, f) => s + polygonArea(f.pts), 0);
  }
}
