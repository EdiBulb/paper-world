import * as THREE from 'three';
import type { Sfx } from '../audio';
import { haptic } from '../audio';
import { Confetti } from '../fx/Confetti';
import { PaperModel } from '../paper/PaperModel';
import { PaperView } from '../paper/PaperView';
import { BOAT, type FoldPattern } from '../paper/patterns';

/** Release past this much progress and the fold lands; otherwise it springs back. */
const COMMIT_AT = 0.42;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(21));

export type FoldPhase = 'closed' | 'opening' | 'folding' | 'ready' | 'alive' | 'closing';

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/**
 * Folding happens on a sheet that floats over the world, in its own scene and camera.
 * The game draws the world first, clears depth, then draws this on top — so the world
 * stays visible (dimmed) behind the paper instead of cutting to a separate desk.
 */
export class FoldOverlay {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
  readonly model = new PaperModel(BOAT);
  phase: FoldPhase = 'closed';
  color: string;

  /** A fold landed, the phase changed, or anything else the UI should reflect. */
  onChange: () => void = () => {};
  /** The finished piece came alive; the overlay is closing. */
  onFinished: (pattern: FoldPattern, color: string) => void = () => {};

  private readonly view: PaperView;
  private readonly holder = new THREE.Group();
  private readonly dim = new THREE.MeshBasicMaterial({ color: '#efe4cf', transparent: true, opacity: 0, depthWrite: false });
  private readonly confetti = new Confetti(this.scene);
  private readonly offset = new THREE.Vector2();
  private readonly offsetTarget = new THREE.Vector2();
  private readonly scratch = new THREE.Vector3();
  private t = 0;
  private settleTo: 0 | 1 | null = null;
  private bump = 0;
  private finished = false;

  constructor(private readonly sfx: Sfx, color: string) {
    this.color = color;
    this.view = new PaperView(this.model, color);
    this.holder.add(this.view.root);
    this.holder.visible = false;

    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), this.dim);
    backdrop.position.z = -0.6;
    backdrop.renderOrder = -1;
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.22 }));
    shadowCatcher.position.z = -0.03;
    shadowCatcher.receiveShadow = true;

    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-2.5, 3.5, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
    sun.shadow.bias = -0.0008;
    this.scene.add(new THREE.HemisphereLight(0xfff4e2, 0x8f7f66, 1.7), sun, backdrop, shadowCatcher, this.holder);
  }

  get visible(): boolean {
    return this.phase !== 'closed';
  }

  get pattern(): FoldPattern {
    return this.model.pattern;
  }

  /** Has the player started the current pattern? (Colour can only change before the first fold.) */
  get untouched(): boolean {
    return this.model.stepIndex === 0 && !this.model.activeStep;
  }

  open(pattern: FoldPattern, color: string): void {
    this.model.setPattern(pattern);
    this.color = color;
    this.view.setColor(color);
    this.view.progress = 0;
    this.view.update();
    this.offset.set(0, 0);
    this.offsetTarget.set(0, 0);
    this.holder.visible = true;
    this.holder.rotation.set(0, 0, 0);
    this.holder.scale.setScalar(0.001);
    this.settleTo = null;
    this.finished = false;
    this.phase = 'opening';
    this.t = 0;
    this.sfx.crinkle(0.3);
    this.onChange();
  }

  cancel(): void {
    if (this.phase === 'closed' || this.phase === 'alive') return;
    this.model.cancel();
    this.phase = 'closing';
    this.t = 0;
    this.onChange();
  }

  setColor(color: string): void {
    this.color = color;
    this.view.setColor(color);
    this.sfx.crinkle(0.25);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const fit = Math.max(1, 1.4 / (TAN_HALF_FOV * aspect) / 6);
    this.camera.position.set(0, -1.3, 6).multiplyScalar(fit);
    this.camera.lookAt(0, -0.15, 0);
  }

  // ---------- input ----------

  /** Finger down: start splitting the paper along the next crease. Returns true if a fold began. */
  down(): boolean {
    if (this.phase !== 'folding' || this.settleTo !== null || this.model.activeStep) return false;
    return this.model.begin();
  }

  /** Finger moved by (dx, dy) pixels since it went down. */
  drag(dx: number, dy: number, viewportMin: number): void {
    const step = this.model.activeStep;
    if (this.phase !== 'folding' || !step || this.settleTo !== null) return;
    const next = THREE.MathUtils.clamp((dx * step.swipe[0] + dy * step.swipe[1]) / (viewportMin * 0.32), 0, 1);
    if (Math.floor(next * 4) > Math.floor(this.view.progress * 4)) this.sfx.crinkle(0.12);
    this.view.progress = next;
    this.view.update();
  }

  up(tap: boolean): void {
    if (this.phase === 'folding' && this.model.activeStep && this.settleTo === null) {
      this.settleTo = this.view.progress > COMMIT_AT ? 1 : 0;
    } else if (this.phase === 'ready' && tap) {
      this.comeAlive();
    }
  }

  // ---------- loop ----------

  update(dt: number, time: number): void {
    this.t += dt;
    this.confetti.update(dt);
    const showDim = this.phase === 'opening' || this.phase === 'folding' || this.phase === 'ready' || this.phase === 'alive';
    this.dim.opacity += ((showDim ? 0.72 : 0) - this.dim.opacity) * (1 - Math.exp(-dt * 8));

    switch (this.phase) {
      case 'opening':
        this.holder.scale.setScalar(Math.max(0.001, elastic(Math.min(1, this.t / 0.6))));
        if (this.t > 0.3) {
          this.phase = 'folding';
          this.onChange();
        }
        break;
      case 'folding':
      case 'ready':
        this.updateFolding(dt, time);
        break;
      case 'alive': {
        const k = Math.min(1, this.t / 0.6);
        this.holder.rotation.y = k * k * Math.PI * 3;
        this.holder.scale.setScalar(Math.max(0.001, 1 - k * k));
        if (k >= 1) this.holder.visible = false;
        if (this.t > 0.75 && !this.finished) {
          this.finished = true;
          this.phase = 'closing';
          this.t = 0;
          this.onFinished(this.model.pattern, this.color);
          this.onChange();
        }
        break;
      }
      case 'closing':
        this.holder.scale.setScalar(Math.max(0.001, this.holder.scale.x - dt * 4));
        if (this.t > 0.45) {
          this.holder.visible = false;
          this.phase = 'closed';
          this.onChange();
        }
        break;
    }
  }

  /** Screen position and angle for the swipe hint, or null when none should show. */
  arrow(width: number, height: number): { x: number; y: number; angle: number } | null {
    const step = this.model.currentStep;
    if (this.phase !== 'folding' || !step || this.model.activeStep || this.settleTo !== null) return null;
    this.scratch.set(step.movingSide[0], step.movingSide[1], 0.05);
    this.view.root.localToWorld(this.scratch).project(this.camera);
    return {
      x: ((this.scratch.x + 1) / 2) * width,
      y: ((1 - this.scratch.y) / 2) * height,
      angle: Math.atan2(step.swipe[1], step.swipe[0]),
    };
  }

  /** The dashed crease should show only while waiting for the next fold. */
  get showGuide(): boolean {
    return this.phase === 'folding' && !this.model.activeStep;
  }

  private updateFolding(dt: number, time: number): void {
    if (this.settleTo !== null) {
      const to = this.settleTo;
      const d = to - this.view.progress;
      this.view.progress += Math.sign(d) * Math.min(Math.abs(d), dt * (to ? 3.2 : 4.5));
      this.view.update();
      if (Math.abs(to - this.view.progress) < 1e-4) {
        this.settleTo = null;
        if (to) this.landFold();
        else this.dropFold();
      }
    }
    this.view.showGuide(this.showGuide);
    this.offset.lerp(this.offsetTarget, 1 - Math.exp(-dt * 6));
    this.view.root.position.set(this.offset.x, this.offset.y, 0);
    this.bump = Math.max(0, this.bump - dt * 3);
    const breathe = this.phase === 'ready' ? 0.03 * Math.sin(time * 4) : 0;
    this.holder.scale.setScalar(1 + 0.05 * Math.sin(this.bump * Math.PI) + breathe);
  }

  private landFold(): void {
    this.model.commit();
    this.view.progress = 0;
    this.view.update();
    this.sfx.crinkle(0.6);
    haptic(14);
    const [cx, cy] = this.model.centre();
    this.offsetTarget.set(-cx, -cy);
    this.bump = 1;
    if (this.model.isComplete) this.phase = 'ready';
    this.onChange();
  }

  private dropFold(): void {
    this.model.cancel();
    this.view.progress = 0;
    this.view.update();
    this.onChange();
  }

  private comeAlive(): void {
    this.phase = 'alive';
    this.t = 0;
    this.sfx.chime();
    haptic(25);
    this.confetti.burst(new THREE.Vector3(0, 0, 0.3), [this.color, this.color, '#e4574a', '#f2b93b', '#5aa9e6', '#42bf9b']);
    this.onChange();
  }
}
