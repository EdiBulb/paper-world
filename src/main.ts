import * as THREE from 'three';
import './style.css';
import { Sfx, haptic } from './audio';
import { FoldOverlay } from './fold/FoldOverlay';
import { BookView } from './BookView';
import { MailView } from './MailView';
import { newlyDone, openQuests, type WorldFacts } from './quests';
import { entryForPattern } from './book';
import { josa } from './korean';
import { ALL_PATTERNS, BOAT, DOLL, type FoldPattern } from './paper/patterns';
import { PAPER_COLORS, Ui } from './ui';
import { Boats, type Boat } from './world/Boats';
import { Character } from './world/Character';
import { CRAFT_NAMES, Crafts, FOOTPRINT, type CraftKind } from './world/Crafts';
import { SAVE_VERSION, clearSave, loadSave, storage, writeSave, type SaveData } from './save';
import { World } from './world/World';

/**
 * folding   – the fold overlay is up (first the doll, later boats)
 * world     – walking around
 * hopping   – mid-jump into or out of a boat (input ignored)
 * riding    – drifting downstream
 * unfolding – a new sheet of land is opening ahead of the boat
 */
type Mode = 'folding' | 'world' | 'hopping' | 'riding' | 'unfolding';

/** Units per second a boat drifts while ridden. */
const RIDE_SPEED = 1.3;
const BOARD_REACH = 2.1;
const LEAP_REACH = 4;
const BASE_OFFSET = new THREE.Vector3(0, 5.4, 5.0);
/** Seconds between autosaves. */
const SAVE_EVERY = 2;
const OBJECT_NAMES: Record<CraftKind, string> = { tree: '나무를', house: '집을', frog: '개구리를', mailbox: '우체통을', pond: '연못을' };

class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.1);
  private readonly timer = new THREE.Timer();

  private readonly sfx = new Sfx();
  private readonly world = new World();
  private readonly boats = new Boats(this.world);
  private readonly crafts = new Crafts(this.world);
  private readonly overlay: FoldOverlay;
  private readonly ui: Ui;
  private player: Character | null = null;

  private mode: Mode = 'folding';
  private color: string = PAPER_COLORS[0].hex;
  private time = 0;
  private ride: Boat | null = null;
  private pendingBoard: Boat | null = null;
  /** Reached the plain: building patterns unlocked. */
  private onPlain = false;
  private builtSomething = false;
  /** "Move" is armed for the selected craft: the next ground tap moves it. */
  private moving = false;
  private readonly book = new BookView(ALL_PATTERNS);
  /** Book entry id → colour it was first revived in. */
  private revived: Record<string, string> = {};
  private readonly store = storage();
  private saveTimer = 0;
  private readonly mail = new MailView();
  /** Ids of finished requests. */
  private quests: string[] = [];
  private resetting = false;
  private flashUntil = 0;
  private unfoldingTile: number | null = null;

  // camera
  private readonly focus = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private yaw = 0;
  private yawTarget = 0;
  private zoom = 1.6;

  // input
  private pointer: { id: number; x: number; y: number; lastX: number; moved: number } | null = null;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private markerT = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene.background = new THREE.Color('#e9dcc4');
    this.scene.add(new THREE.HemisphereLight(0xfff4e2, 0x8f7f66, 1.7));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 0.5, far: 50 });
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun, this.sun.target, this.world.root);

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.24, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 }),
    );
    this.marker.position.y = 0.03;
    this.scene.add(this.marker);

    this.overlay = new FoldOverlay(this.sfx, this.color);
    this.overlay.onChange = () => this.refresh();
    this.overlay.onFinished = (pattern, color) => this.brought(pattern, color);

    this.world.onLanded = () => {
      this.sfx.crinkle(0.7);
      haptic(20);
    };
    this.world.onUnlocked = (tile) => {
      this.sfx.chime();
      if (tile === this.world.plain) this.onPlain = true;
      this.book.markNew(true); // a new chapter opened
      this.unfoldingTile = null;
      if (this.mode === 'unfolding') this.mode = 'riding';
      this.refresh();
    };

    this.ui = new Ui(this.color);
    this.ui.onColor = (hex) => {
      // Only remember the player's own pick for patterns without a suggested colour.
      if (!this.overlay.pattern.suggestedColor) this.color = hex;
      this.overlay.setColor(hex);
    };
    this.book.onPick = (id) => {
      const pattern = ALL_PATTERNS.find((p) => p.id === id);
      if (pattern) this.startFolding(pattern);
    };
    this.crafts.onCroak = () => this.sfx.croak();
    this.ui.onClose = () => {
      this.overlay.cancel();
      this.mode = 'world';
      this.refresh();
    };
    this.ui.onMuteToggle = () => (this.sfx.muted = !this.sfx.muted);
    this.ui.onAction = (act) => this.act(act);
    this.ui.onReset = () => {
      this.resetting = true;
      clearSave(this.store);
      location.reload();
    };

    this.bindInput(canvas);
    window.addEventListener('resize', () => this.resize());
    this.resize();

    const saved = loadSave(this.store);
    if (saved) this.restore(saved);
    else this.overlay.open(DOLL, this.color);
    window.addEventListener('pagehide', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.save();
    });
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ---------- save ----------

  /** Rebuild the world from a save: open land, boats, crafts, and the doll where it stood. */
  private restore(s: SaveData): void {
    this.color = s.color;
    this.ui.select(s.color);
    for (const tile of this.world.tiles.slice(0, s.unlocked)) this.world.unlockNow(tile);
    this.onPlain = s.onPlain;
    this.builtSomething = s.built;
    // Saves from before the book existed have no record: rebuild it from what's in the world.
    this.revived = { ...s.revived };
    this.revived.doll ??= s.dollColor;
    if (s.boats[0]) this.revived.boat ??= s.boats[0].color;
    for (const c of s.crafts) this.revived[c.kind] ??= c.color;
    this.quests = [...s.quests];
    for (const b of s.boats) this.boats.restore(b.color, b.u, b.lane);
    for (const c of s.crafts) this.crafts.place(c.kind, c.color, c.x, c.z, c.facing);
    this.player = new Character(s.dollColor);
    const spot = this.world.nearestWalkable(s.player.x, s.player.z);
    this.player.place(spot.x, spot.z);
    this.scene.add(this.player.root);
    this.focus.copy(spot);
    this.zoom = 1;
    this.mode = 'world';
    this.flash('다시 왔네요!', this.onPlain ? '나의 들판에서 이어서 꾸며요' : '이어서 놀아요');
    this.refresh();
    this.checkQuests();
    this.mail.markAllSeen();
  }

  private save(): void {
    if (!this.player || this.resetting) return;
    const p = this.player.position;
    writeSave(this.store, {
      version: SAVE_VERSION,
      color: this.color,
      dollColor: this.player.color,
      unlocked: this.world.unlockedCount,
      onPlain: this.onPlain,
      built: this.builtSomething,
      player: { x: Math.round(p.x * 1000) / 1000, z: Math.round(p.z * 1000) / 1000 },
      boats: this.boats.snapshot(),
      crafts: this.crafts.snapshot(),
      revived: this.revived,
      quests: this.quests,
      savedAt: Date.now(),
    });
  }

  // ---------- requests ----------

  private facts(): WorldFacts {
    const crafts: Record<string, number> = {};
    for (const c of this.crafts.snapshot()) crafts[c.kind] = (crafts[c.kind] ?? 0) + 1;
    return { revived: this.revived, boatColors: this.boats.list.map((b) => b.color), crafts };
  }

  /** Hand out a paper star for every open request the world now satisfies, and refresh the mailbox. */
  private checkQuests(): void {
    const facts = this.facts();
    const done = newlyDone(facts, this.quests);
    if (done.length) {
      this.quests = [...this.quests, ...done.map((q) => q.id)];
      this.sfx.chime();
      haptic(20);
      this.flash(`${done[0].fromName}의 부탁을 들어줬어요!`, '종이별 하나가 유리병에 담겼어요 ★');
      this.save();
    }
    this.mail.enabled = !!this.revived.mailbox;
    this.mail.update(openQuests(facts, this.quests), this.quests);
  }

  // ---------- selection ----------

  private act(act: 'move' | 'remove' | 'done'): void {
    const c = this.crafts.current;
    if (!c) return;
    if (act === 'move') {
      this.moving = !this.moving;
    } else if (act === 'remove') {
      this.crafts.remove(c);
      this.sfx.crinkle(0.5);
      haptic(15);
      this.moving = false;
      this.save();
      this.checkQuests();
    } else {
      this.crafts.select(null);
      this.moving = false;
    }
    this.refresh();
  }

  private deselect(): void {
    this.crafts.select(null);
    this.moving = false;
  }

  // ---------- flow ----------

  private startFolding(pattern: FoldPattern): void {
    if (this.mode !== 'world' || this.player?.busy) return;
    this.deselect();
    this.player?.stop();
    this.pendingBoard = null;
    this.mode = 'folding';
    const color = pattern.suggestedColor ?? this.color;
    this.ui.select(color);
    this.overlay.open(pattern, color);
  }

  /** The overlay finished a piece: put it into the world. */
  private brought(pattern: FoldPattern, color: string): void {
    if (pattern.id === DOLL.id) {
      this.player = new Character(color);
      const home = this.world.nearestWalkable(-2.0, 2.2); // just in front of the house
      this.player.place(home.x, home.z);
      this.scene.add(this.player.root);
    } else if (pattern.id === BOAT.id && this.player) {
      const p = this.player.position;
      this.boats.spawnNear(p.x, p.z, color);
    } else if (this.player) {
      this.placeInFront(pattern.id as CraftKind, color);
      this.builtSomething = true;
    }
    this.sfx.boing();
    this.mode = 'world';
    this.wake(pattern, color);
    this.checkQuests();
    this.refresh();
  }

  /** First time a resident is folded: record it in the book and say so. */
  private wake(pattern: FoldPattern, color: string): void {
    const entry = entryForPattern(pattern.id);
    if (!entry || this.revived[entry.id]) return;
    this.revived = { ...this.revived, [entry.id]: color };
    this.book.markNew(true);
    const who = entry.id === 'doll' ? '내가' : josa(entry.name, '이', '가');
    this.flash(`${who} 깨어났어요!`, entry.id === 'mailbox' ? '이제 주민들의 편지가 와요' : '종이접기 책에 솔의 메모가 생겼어요');
    this.save();
  }

  /** Put a freshly folded thing on the ground just ahead of the doll. */
  private placeInFront(kind: CraftKind, color: string): void {
    const player = this.player!;
    const facing = player.root.rotation.y;
    const room = FOOTPRINT[kind];
    const ahead = player.position.clone().add(new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing)).multiplyScalar(0.9 + room));
    const spot = this.world.nearestWalkable(ahead.x, ahead.z, room);
    this.crafts.place(kind, color, spot.x, spot.z, facing + Math.PI);
  }

  /** The boat reached the lake: step off onto the plain and unlock building. */
  private arriveAtPlain(): void {
    const boat = this.ride;
    const player = this.player;
    if (!boat || !player) return;
    const lake = this.world.lake;
    const spot = this.world.nearestWalkable(lake.x + 0.4, lake.z - lake.r - 1.4);
    this.mode = 'hopping';
    this.boats.dock(boat, spot.x, spot.z);
    player.jumpTo(spot, () => {
      this.ride = null;
      this.onPlain = true;
      this.mode = 'world';
      this.sfx.chime();
      this.refresh();
    }, 0.7);
  }

  private board(boat: Boat): void {
    const player = this.player;
    if (!player) return;
    this.pendingBoard = null;
    this.deselect();
    this.mode = 'hopping';
    boat.riding = true;
    player.jumpTo(boat.seat().at, () => {
      this.ride = boat;
      this.mode = 'riding';
      this.sfx.boing();
      this.refresh();
    });
    this.refresh();
  }

  /** Leave the boat towards a tapped point: hop to the first standable spot on the way there. */
  private disembark(target: THREE.Vector3): void {
    const boat = this.ride;
    const player = this.player;
    if (!boat || !player) return;
    const from = boat.position.clone().setY(0);
    const dir = target.clone().sub(from).setY(0);
    const len = Math.min(dir.length(), LEAP_REACH);
    dir.normalize();
    for (let s = 0.3; s <= len; s += 0.1) {
      const q = from.clone().addScaledVector(dir, s);
      if (this.world.walkable(q.x, q.z)) {
        this.mode = 'hopping';
        this.boats.dock(boat, q.x, q.z);
        player.jumpTo(q, () => {
          this.ride = null;
          this.mode = 'world';
          this.refresh();
        });
        this.refresh();
        return;
      }
    }
    this.flash('조금 더 가까운 강가를 눌러 주세요');
  }

  private flash(main: string, sub = ''): void {
    this.ui.say(main, sub);
    this.flashUntil = this.time + 2.2;
  }

  /** Push everything the UI shows from the current state. */
  private refresh(): void {
    const ov = this.overlay;
    const folding = this.mode === 'folding' && ov.visible;
    const isDoll = ov.pattern.id === DOLL.id;
    this.ui.show({
      swatches: folding && ov.phase === 'folding' && ov.untouched,
      close: folding && !isDoll && (ov.phase === 'folding' || ov.phase === 'opening'),
      fold: this.mode === 'world' && !!this.player && !this.crafts.current,
      actions: this.mode === 'world' && !!this.crafts.current,
    });
    this.mail.show(this.mode === 'world' && !!this.player && !this.crafts.current);
    const picked = this.crafts.current;
    if (picked) this.ui.actionsFor(CRAFT_NAMES[picked.kind], this.moving);
    this.book.update({ openLands: this.world.unlockedCount, revived: this.revived });
    this.ui.steps(folding && ov.phase !== 'alive' ? ov.model.stepIndex : null, ov.pattern.steps.length);
    if (this.player) this.ui.land(this.world.unlockedCount, this.world.tiles.length);
    if (this.time < this.flashUntil) return;

    if (folding) {
      if (ov.phase === 'ready') {
        this.ui.say(isDoll ? '톡 누르면 내가 깨어나요' : '톡 누르면 배로 펼쳐져요', isDoll ? '이 종이 인형이 바로 나예요' : '접은 모자를 펼치면 종이배가 돼요');
      } else if (ov.phase === 'alive') {
        this.ui.say('짠!');
      } else {
        const step = ov.model.currentStep;
        this.ui.say(step?.label ?? '', ov.untouched ? (isDoll ? '먼저 나를 만들 종이 색을 골라요' : `${ov.pattern.name} 색을 골라요`) : '');
      }
      return;
    }
    switch (this.mode) {
      case 'world':
        if (picked && this.moving) this.ui.say('옮길 곳을 톡 눌러요', '빈 땅을 누르면 폴짝 옮겨 가요');
        else if (picked) this.ui.say(`${OBJECT_NAMES[picked.kind]} 골랐어요`, '옮기거나 치울 수 있어요');
        else if (this.onPlain && !this.builtSomething) this.ui.say('나의 들판에 도착했어요!', '종이접기 책에 새 장이 열렸어요 · 주민을 깨워 보세요');
        else if (this.onPlain) this.ui.say('나의 들판', `만든 것 ${this.crafts.count}개 · 톡 누르면 옮기거나 치울 수 있어요`);
        else if (!this.boats.list.length) this.ui.say('강 건너가 궁금하다면?', '땅을 톡 누르면 걸어가요 · 종이접기 책에서 배를 접어요');
        else this.ui.say('배를 톡 눌러 타 보세요', '배 가까이에서 누르면 올라타요');
        break;
      case 'riding':
        this.ui.say('강을 따라 내려가요', this.world.unlockedCount < this.world.tiles.length ? '강 끝에 무엇이 있을까요?' : '강가를 톡 누르면 내려요');
        break;
      case 'unfolding': {
        const tile = this.unfoldingTile !== null ? this.world.tiles[this.unfoldingTile] : null;
        this.ui.say('새 땅이 펼쳐져요!', tile?.name ?? '');
        break;
      }
      case 'hopping':
        break;
    }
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
      if (this.overlay.visible && this.overlay.down()) {
        this.ui.show({ swatches: false, fold: false, close: false });
        this.mail.show(false);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.moved = Math.max(p.moved, Math.hypot(dx, dy));
      if (this.overlay.visible) {
        this.overlay.drag(dx, dy, Math.min(window.innerWidth, window.innerHeight));
      } else if (p.moved > 12) {
        this.yawTarget = THREE.MathUtils.clamp(this.yawTarget - (e.clientX - p.lastX) * 0.006, -1.2, 1.2);
      }
      p.lastX = e.clientX;
    });

    const release = (e: PointerEvent) => {
      const p = this.pointer;
      if (!p || e.pointerId !== p.id) return;
      this.pointer = null;
      const tap = p.moved < 12;
      if (this.overlay.visible) this.overlay.up(tap);
      else if (tap) this.tap(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
  }

  private tap(x: number, y: number): void {
    const player = this.player;
    if (!player || player.busy) return;

    if (this.mode === 'world') {
      const picked = this.crafts.current;
      if (picked && this.moving) {
        const to = this.groundPoint(x, y);
        if (to && this.crafts.move(picked, to.x, to.z)) {
          this.showMarker(to);
          this.sfx.boing();
          this.moving = false;
          this.refresh();
          this.save();
        } else {
          this.flash('거기엔 놓을 수 없어요', '물이나 다른 것과 겹치지 않는 빈 땅을 눌러요');
        }
        return;
      }
      const craft = this.crafts.pick(x, y, this.camera, window.innerWidth, window.innerHeight);
      if (craft) {
        player.stop();
        this.pendingBoard = null;
        this.moving = false;
        this.crafts.select(craft);
        if (craft.kind === 'frog') this.sfx.croak();
        else this.sfx.crinkle(0.2);
        this.refresh();
        return;
      }
      if (picked) {
        this.deselect(); // tapping elsewhere lets go, then walks there as usual
        this.refresh();
      }
      const boat = this.boats.pick(x, y, this.camera, window.innerWidth, window.innerHeight);
      if (boat) {
        if (boat.position.distanceTo(player.position) < BOARD_REACH) this.board(boat);
        else {
          this.pendingBoard = boat;
          player.moveTo(boat.position.x, boat.position.z);
        }
        return;
      }
    }

    const point = this.groundPoint(x, y);
    if (!point) return;
    this.showMarker(point);
    if (this.mode === 'world') {
      this.pendingBoard = null;
      player.moveTo(point.x, point.z);
    } else if (this.mode === 'riding') {
      this.disembark(point);
    }
  }

  private groundPoint(x: number, y: number): THREE.Vector3 | null {
    const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
  }

  private showMarker(p: THREE.Vector3): void {
    this.marker.position.set(p.x, 0.03, p.z);
    this.markerT = 0;
  }

  // ---------- loop ----------

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.overlay.resize(w / h);
  }

  private frame(): void {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.05);
    this.time += dt;
    const wasFlashing = this.time - dt < this.flashUntil;

    this.overlay.update(dt, this.time);
    this.world.update(dt);
    this.updateRide(dt);
    this.boats.update(dt, this.time);
    this.crafts.update(dt, this.time);
    this.saveTimer += dt;
    if (this.saveTimer >= SAVE_EVERY && (this.mode === 'world' || this.mode === 'riding')) {
      this.saveTimer = 0;
      this.save();
    }
    this.updatePlayer(dt);
    this.updateMarker(dt);
    this.updateCamera(dt);

    const arrow = this.overlay.arrow(window.innerWidth, window.innerHeight);
    if (arrow) this.ui.pointArrow(arrow.x, arrow.y, arrow.angle);
    else this.ui.hideArrow();
    if (wasFlashing && this.time >= this.flashUntil) this.refresh();

    this.renderer.autoClear = true;
    this.renderer.render(this.scene, this.camera);
    if (this.overlay.visible) {
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.overlay.scene, this.overlay.camera);
    }
  }

  private updateRide(dt: number): void {
    const boat = this.ride;
    if (!boat || this.mode !== 'riding') return;
    const lakeU = 1 - (this.world.lake.r - 0.3) / this.world.length;
    const nextU = Math.min(lakeU, boat.u + (RIDE_SPEED / this.world.length) * dt);
    // Look a little ahead so the boat stops before the closed page, not inside it.
    const ahead = this.world.river.getPointAt(Math.min(lakeU, nextU + 0.4 / this.world.length));
    const tile = this.world.tileAt(ahead.z);
    if (tile && !tile.unlocked) {
      this.world.unlock(tile);
      this.unfoldingTile = tile.index;
      this.mode = 'unfolding';
      this.refresh();
      return;
    }
    boat.u = nextU;
    boat.lane *= Math.exp(-dt * 2);
    if (nextU >= lakeU) this.arriveAtPlain();
  }

  private updatePlayer(dt: number): void {
    const player = this.player;
    if (!player) return;
    if ((this.mode === 'riding' || this.mode === 'unfolding') && this.ride) {
      const seat = this.ride.seat();
      player.sit(seat.at, seat.heading);
    }
    player.update(dt, this.time, this.world);

    if (this.pendingBoard && this.mode === 'world') {
      if (this.pendingBoard.position.distanceTo(player.position) < BOARD_REACH) {
        player.stop();
        this.board(this.pendingBoard);
      } else if (!player.walking) {
        this.pendingBoard = null;
        this.flash('배 가까이 가서 눌러 주세요');
      }
    }
  }

  private updateMarker(dt: number): void {
    this.markerT = Math.min(1, this.markerT + dt * 1.6);
    this.marker.material.opacity = 0.8 * (1 - this.markerT);
    this.marker.scale.setScalar(0.6 + this.markerT * 0.8);
  }

  private updateCamera(dt: number): void {
    // What to look at, and how far back to stand.
    let target: THREE.Vector3;
    let zoom = 1;
    if (this.mode === 'unfolding' && this.unfoldingTile !== null) {
      const tile = this.world.tiles[this.unfoldingTile];
      target = new THREE.Vector3(0, 0, (tile.zNear + tile.centreZ) / 2);
      zoom = 1.45;
    } else if (this.ride) {
      target = this.ride.position.clone().setY(0);
      zoom = 1.15;
    } else if (this.player) {
      target = this.player.position.clone().setY(0);
      if (this.world.plain.unlocked && this.world.plain.contains(target.z)) zoom = 1.3; // building wants a wider view
    } else {
      target = new THREE.Vector3(0, 0, 0);
      zoom = 1.6;
    }
    const k = 1 - Math.exp(-dt * 3.5);
    this.focus.lerp(target, k);
    this.zoom += (zoom - this.zoom) * k;
    this.yaw += (this.yawTarget - this.yaw) * (1 - Math.exp(-dt * 5));

    // Portrait screens need more distance to show the same width.
    const fit = Math.max(1, 0.62 / this.camera.aspect) * this.zoom;
    const offset = BASE_OFFSET.clone().multiplyScalar(fit).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.camera.position.copy(this.focus).add(offset);
    this.lookAt.copy(this.focus).add(new THREE.Vector3(0, 0.3, 0));
    this.camera.lookAt(this.lookAt);

    // Keep the shadow camera centred on what we're looking at.
    this.sun.position.copy(this.focus).add(new THREE.Vector3(5, 11, 6));
    this.sun.target.position.copy(this.focus);
  }
}

const game = new Game(document.querySelector<HTMLCanvasElement>('#c')!);
// Handy in the browser console during development; stripped from production builds.
if (import.meta.env.DEV) Object.assign(window, { game });
