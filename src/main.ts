import * as THREE from 'three';
import './style.css';
import { Sfx, haptic } from './audio';
import { Confetti } from './fx/Confetti';
import { paperMaterial } from './materials';
import { PaperModel } from './paper/PaperModel';
import { PaperView } from './paper/PaperView';
import { BOAT } from './paper/patterns';
import { PAPER_COLORS, Ui, type GameState } from './ui';
import { Boats } from './world/Boats';
import { Diorama } from './world/Diorama';

/** The folding desk floats well above the diorama so the two never share a frame. */
const STATION = new THREE.Vector3(0, 30, 0);
/** Release past this much progress and the fold completes; otherwise it springs back. */
const COMMIT_AT = 0.42;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(21));

interface View {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

interface Tween {
  from: View;
  to: View;
  t: number;
  duration: number;
  done?: () => void;
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  private readonly camTarget = new THREE.Vector3();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.1);
  private readonly timer = new THREE.Timer();

  private readonly model = new PaperModel(BOAT);
  private readonly paper: PaperView;
  /** Outer group spins and pulses about the paper's centre; the view inside is offset to stay centred. */
  private readonly holder = new THREE.Group();
  private readonly world = new Diorama();
  private readonly boats = new Boats(this.world);
  private readonly confetti = new Confetti(this.scene);
  private readonly sfx = new Sfx();
  private readonly ui: Ui;

  private state: GameState = 'fold';
  private color: string = PAPER_COLORS[0].hex;
  private launched = 0;
  private time = 0;

  // folding
  private settleTo: 0 | 1 | null = null;
  private bump = 0;
  private readonly offset = new THREE.Vector2();
  private readonly offsetTarget = new THREE.Vector2();

  // the "comes alive" moment
  private aliveT = 0;
  private flying = false;

  // camera
  private yaw = 0;
  private yawTarget = 0;
  private tween: Tween | null = null;

  // input
  private pointer: { id: number; x: number; y: number; lastX: number; moved: number } | null = null;
  private readonly scratch = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color('#e9dcc4');
    this.scene.add(new THREE.HemisphereLight(0xfff4e2, 0x8f7f66, 1.7));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 });
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target);

    const desk = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), paperMaterial('#dccaa8'));
    desk.position.copy(STATION).add(new THREE.Vector3(0, 0, -0.03));
    desk.receiveShadow = true;
    this.scene.add(desk);

    this.paper = new PaperView(this.model, this.color);
    this.holder.position.copy(STATION);
    this.holder.add(this.paper.root);
    this.scene.add(this.holder, this.world.root);

    this.ui = new Ui(this.color);
    this.ui.onColor = (hex) => {
      this.color = hex;
      this.paper.setColor(hex);
      this.sfx.crinkle(0.25);
    };
    this.ui.onAgain = () => this.newSheet();
    this.ui.onMuteToggle = () => (this.sfx.muted = !this.sfx.muted);

    this.bindInput(canvas);
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.lightFor('desk');
    this.snapCamera(this.deskView());
    this.refresh();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- state changes ----------

  private refresh(): void {
    this.paper.showGuide(this.state === 'fold');
    this.ui.render({
      state: this.state,
      step: this.model.stepIndex,
      totalSteps: BOAT.steps.length,
      stepLabel: this.model.currentStep?.label,
      launched: this.launched,
    });
  }

  private landFold(): void {
    this.model.commit();
    this.paper.progress = 0;
    this.paper.update();
    this.sfx.crinkle(0.6);
    haptic(14);
    const [cx, cy] = this.model.centre();
    this.offsetTarget.set(-cx, -cy);
    this.bump = 1;
    if (this.model.isComplete) this.state = 'ready';
    this.refresh();
  }

  private dropFold(): void {
    this.model.cancel();
    this.paper.progress = 0;
    this.paper.update();
    this.refresh();
  }

  private comeAlive(): void {
    this.state = 'alive';
    this.aliveT = 0;
    this.flying = false;
    this.sfx.chime();
    haptic(25);
    const scrap = PAPER_COLORS.map((c) => c.hex);
    this.confetti.burst(STATION.clone().add(new THREE.Vector3(0, 0, 0.3)), [this.color, this.color, ...scrap]);
    this.refresh();
  }

  private newSheet(): void {
    this.sfx.unlock();
    this.state = 'toFold';
    this.model.reset();
    this.paper.progress = 0;
    this.paper.update();
    this.offset.set(0, 0);
    this.offsetTarget.set(0, 0);
    this.holder.visible = true;
    this.holder.rotation.set(0, 0, 0);
    this.holder.scale.setScalar(1);
    this.lightFor('desk');
    this.refresh();
    this.flyTo(this.deskView(), 1.4, () => {
      this.state = 'fold';
      this.refresh();
    });
  }

  // ---------- camera & light ----------

  private deskView(): View {
    // Pull back on narrow (portrait) screens so the whole sheet fits.
    const fit = Math.max(1, 1.4 / (TAN_HALF_FOV * this.camera.aspect) / 6);
    return {
      pos: new THREE.Vector3(0, -1.3, 6).multiplyScalar(fit).add(STATION),
      target: STATION.clone().add(new THREE.Vector3(0, -0.15, 0)),
    };
  }

  private worldView(): View {
    const dist = Math.max(14, 4.3 / (TAN_HALF_FOV * this.camera.aspect));
    const dir = new THREE.Vector3(Math.sin(this.yaw) * 0.62, 0.78, Math.cos(this.yaw) * 0.62).normalize();
    return { pos: dir.multiplyScalar(dist), target: new THREE.Vector3(0, -0.6, 0.3) };
  }

  private flyTo(to: View, duration: number, done?: () => void): void {
    this.tween = { from: { pos: this.camera.position.clone(), target: this.camTarget.clone() }, to, t: 0, duration, done };
  }

  private snapCamera(v: View): void {
    this.camera.position.copy(v.pos);
    this.camTarget.copy(v.target);
    this.camera.lookAt(this.camTarget);
  }

  private lightFor(where: 'desk' | 'world'): void {
    if (where === 'world') {
      this.sun.position.set(5, 11, 6);
      this.sun.target.position.set(0, 0, 0);
    } else {
      this.sun.position.copy(STATION).add(new THREE.Vector3(-2.5, 3.5, 6));
      this.sun.target.position.copy(STATION);
    }
  }

  private resize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // ---------- input ----------

  private bindInput(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (e) => {
      this.sfx.unlock();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events can't be captured */
      }
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, moved: 0 };
      if (this.state === 'fold' && this.settleTo === null && !this.model.activeStep && this.model.begin()) {
        this.ui.hideSwatches();
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.moved = Math.max(p.moved, Math.hypot(dx, dy));
      const step = this.model.activeStep;
      if (this.state === 'fold' && step && this.settleTo === null) {
        // Progress = how far the finger travelled along the fold's swipe direction.
        const reach = Math.min(window.innerWidth, window.innerHeight) * 0.32;
        const next = THREE.MathUtils.clamp((dx * step.swipe[0] + dy * step.swipe[1]) / reach, 0, 1);
        if (Math.floor(next * 4) > Math.floor(this.paper.progress * 4)) this.sfx.crinkle(0.12);
        this.paper.progress = next;
        this.paper.update();
      } else if (this.state === 'world') {
        this.yawTarget = THREE.MathUtils.clamp(this.yawTarget - (e.clientX - p.lastX) * 0.006, -1, 1);
      }
      p.lastX = e.clientX;
    });

    const release = (e: PointerEvent) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      this.pointer = null;
      const tap = p.moved < 10;
      if (this.state === 'fold' && this.model.activeStep && this.settleTo === null) {
        this.settleTo = this.paper.progress > COMMIT_AT ? 1 : 0;
      } else if (this.state === 'ready' && tap) {
        this.comeAlive();
      } else if (this.state === 'world' && tap) {
        if (this.boats.hopNear(e.clientX, e.clientY, this.camera, window.innerWidth, window.innerHeight)) {
          this.sfx.boing();
          haptic(10);
        }
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  // ---------- loop ----------

  private frame(): void {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.time += dt;

    this.updateFolding(dt);
    this.updateAlive(dt);
    this.confetti.update(dt);
    this.world.update(dt);
    this.boats.update(dt, this.time);
    this.updateCamera(dt);
    this.updateArrow();

    this.renderer.render(this.scene, this.camera);
  }

  private updateFolding(dt: number): void {
    if (this.settleTo !== null) {
      const to = this.settleTo;
      const d = to - this.paper.progress;
      this.paper.progress += Math.sign(d) * Math.min(Math.abs(d), dt * (to ? 3.2 : 4.5));
      this.paper.update();
      if (Math.abs(to - this.paper.progress) < 1e-4) {
        this.settleTo = null;
        if (to) this.landFold();
        else this.dropFold();
      }
    }
    this.offset.lerp(this.offsetTarget, 1 - Math.exp(-dt * 6));
    this.paper.root.position.set(this.offset.x, this.offset.y, 0);
    if (this.state === 'fold' || this.state === 'ready') {
      this.bump = Math.max(0, this.bump - dt * 3);
      const breathe = this.state === 'ready' ? 0.03 * Math.sin(this.time * 4) : 0;
      this.holder.scale.setScalar(1 + 0.05 * Math.sin(this.bump * Math.PI) + breathe);
    }
  }

  private updateAlive(dt: number): void {
    if (this.state !== 'alive') return;
    this.aliveT += dt;
    const k = Math.min(1, this.aliveT / 0.6);
    this.holder.rotation.y = k * k * Math.PI * 3;
    this.holder.scale.setScalar(Math.max(0.001, 1 - k * k));
    if (k >= 1) this.holder.visible = false;
    if (this.aliveT > 0.7 && !this.flying) {
      this.flying = true;
      this.lightFor('world');
      this.flyTo(this.worldView(), 1.7, () => {
        this.state = 'world';
        this.launched++;
        this.boats.spawn(this.color);
        this.sfx.boing();
        this.refresh();
      });
    }
  }

  private updateCamera(dt: number): void {
    this.yaw += (this.yawTarget - this.yaw) * (1 - Math.exp(-dt * 5));
    if (this.tween) {
      const tw = this.tween;
      tw.t += dt;
      const e = easeInOut(Math.min(1, tw.t / tw.duration));
      this.camera.position.lerpVectors(tw.from.pos, tw.to.pos, e);
      this.camTarget.lerpVectors(tw.from.target, tw.to.target, e);
      if (tw.t >= tw.duration) {
        this.tween = null;
        tw.done?.();
      }
    } else {
      const v = this.state === 'world' ? this.worldView() : this.deskView();
      this.camera.position.copy(v.pos);
      this.camTarget.copy(v.target);
    }
    this.camera.lookAt(this.camTarget);
  }

  private updateArrow(): void {
    const step = this.model.currentStep;
    if (this.state !== 'fold' || !step || this.model.activeStep || this.settleTo !== null || this.tween) {
      this.ui.hideArrow();
      return;
    }
    this.scratch.set(step.movingSide[0], step.movingSide[1], 0.05);
    this.paper.root.localToWorld(this.scratch).project(this.camera);
    this.ui.pointArrow(
      ((this.scratch.x + 1) / 2) * window.innerWidth,
      ((1 - this.scratch.y) / 2) * window.innerHeight,
      Math.atan2(step.swipe[1], step.swipe[0]),
    );
  }
}

new Game(document.querySelector<HTMLCanvasElement>('#c')!);
