import * as THREE from 'three';
import { paperMaterial, tint } from '../materials';
import type { CraftKind, SavedCraft } from '../save';
import type { Obstacle, World } from './World';

export type { CraftKind };

const MAX_CRAFTS = 80;
/** How much room each kind blocks for the walking doll. */
export const FOOTPRINT: Record<CraftKind, number> = { tree: 0.35, house: 0.7, frog: 0 };
export const CRAFT_NAMES: Record<CraftKind, string> = { tree: '나무', house: '집', frog: '개구리' };
/** Height of each model's middle, for screen-space picking. */
const PICK_HEIGHT: Record<CraftKind, number> = { tree: 0.8, house: 0.5, frog: 0.15 };

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

interface Hop {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  height: number;
}

export interface Craft {
  readonly kind: CraftKind;
  readonly color: string;
  readonly group: THREE.Group;
  obstacle: Obstacle | null;
  pop: number;
  phase: number;
  /** Frogs: seconds until the next hop. */
  wait: number;
  hop: Hop | null;
  /** Counts up from 0 while being tidied away. */
  leaving: number;
}

/** Things the player folded: trees and houses stay put, frogs wander. All can be moved or tidied away. */
export class Crafts {
  private readonly list: Craft[] = [];
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly projected = new THREE.Vector3();
  private selected: Craft | null = null;

  /** Called when a frog lands, so the game can croak. */
  onCroak: () => void = () => {};

  constructor(private readonly world: World) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.6, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    world.root.add(this.ring);
  }

  get count(): number {
    return this.list.filter((c) => c.leaving === 0).length;
  }

  get current(): Craft | null {
    return this.selected;
  }

  place(kind: CraftKind, color: string, x: number, z: number, facing: number): Craft {
    const group = kind === 'tree' ? tree(color) : kind === 'house' ? house(color) : frog(color);
    group.position.set(x, 0, z);
    group.rotation.y = facing;
    group.scale.setScalar(0.001);
    group.traverse((o) => (o.castShadow = true));
    this.world.root.add(group);
    const obstacle = FOOTPRINT[kind] ? this.world.addObstacle(x, z, FOOTPRINT[kind]) : null;
    const craft: Craft = { kind, color, group, obstacle, pop: 0, phase: Math.random() * 6, wait: 1 + Math.random() * 2, hop: null, leaving: 0 };
    this.list.push(craft);
    if (this.list.length > MAX_CRAFTS) this.dispose(this.list[0]);
    return craft;
  }

  snapshot(): SavedCraft[] {
    return this.list
      .filter((c) => c.leaving === 0)
      .map((c) => {
        const p = c.hop ? c.hop.to : c.group.position;
        return { kind: c.kind, color: c.color, x: round(p.x), z: round(p.z), facing: round(c.group.rotation.y) };
      });
  }

  /** The craft drawn nearest a screen point, within a finger's reach. */
  pick(x: number, y: number, camera: THREE.Camera, width: number, height: number): Craft | null {
    let best: Craft | null = null;
    let bestDist = 44;
    for (const c of this.list) {
      if (c.leaving) continue;
      this.projected.copy(c.group.position);
      this.projected.y += PICK_HEIGHT[c.kind];
      this.projected.project(camera);
      const d = Math.hypot(((this.projected.x + 1) / 2) * width - x, ((1 - this.projected.y) / 2) * height - y);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
  }

  select(c: Craft | null): void {
    const prev = this.selected;
    if (prev && prev.kind === 'frog') prev.wait = 1; // let it wander again
    this.selected = c;
    this.ring.visible = !!c;
    if (c) {
      this.ring.scale.setScalar(Math.max(0.6, FOOTPRINT[c.kind] * 1.6));
      c.pop = 0.55; // a little bounce to say "this one"
    }
  }

  /** Hop a craft to (x, z) if it fits there. Returns false if the spot is taken or isn't open land. */
  move(c: Craft, x: number, z: number): boolean {
    const own = c.obstacle ?? undefined;
    if (!this.world.walkable(x, z, own)) return false;
    if (!this.world.isClear(x, z, FOOTPRINT[c.kind], own)) return false;
    if (c.obstacle) {
      c.obstacle.x = x;
      c.obstacle.z = z;
    }
    const from = (c.hop ? c.hop.to : c.group.position).clone().setY(0);
    const to = new THREE.Vector3(x, 0, z);
    c.group.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    c.hop = { from, to, t: 0, duration: 0.6, height: 0.8 };
    return true;
  }

  /** Shrink away and disappear. */
  remove(c: Craft): void {
    if (c.leaving) return;
    c.leaving = 0.0001;
    if (c.obstacle) this.world.removeObstacle(c.obstacle);
    c.obstacle = null;
    if (this.selected === c) this.select(null);
  }

  update(dt: number, time: number): void {
    for (const c of [...this.list]) {
      if (c.leaving) {
        c.leaving += dt;
        const k = Math.min(1, c.leaving / 0.35);
        c.group.scale.setScalar(Math.max(0.001, 1 - k));
        c.group.rotation.y += dt * 12;
        if (k >= 1) this.dispose(c);
        continue;
      }
      c.pop = Math.min(1, c.pop + dt * 1.6);
      c.group.scale.setScalar(Math.max(0.001, elastic(c.pop)));
      if (c.kind === 'tree') c.group.rotation.z = 0.03 * Math.sin(time * 1.3 + c.phase);
      if (c.hop) this.updateHop(c, dt);
      else if (c.kind === 'frog' && c !== this.selected) this.wander(c, dt);
    }
    const s = this.selected;
    if (s) {
      this.ring.position.set(s.group.position.x, 0.03, s.group.position.z);
      this.ring.material.opacity = 0.6 + 0.3 * Math.sin(time * 6);
    }
  }

  private updateHop(c: Craft, dt: number): void {
    const h = c.hop!;
    h.t = Math.min(1, h.t + dt / h.duration);
    c.group.position.lerpVectors(h.from, h.to, h.t);
    c.group.position.y = Math.sin(h.t * Math.PI) * h.height;
    c.group.scale.y *= 1 + 0.25 * Math.sin(h.t * Math.PI); // stretch mid-air
    if (h.t >= 1) {
      c.hop = null;
      if (c.kind === 'frog') {
        c.wait = 1.2 + Math.random() * 2.8;
        if (Math.random() < 0.35) this.onCroak();
      }
    }
  }

  private wander(c: Craft, dt: number): void {
    c.wait -= dt;
    if (c.wait > 0 || c.pop < 1) return;
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 0.6 + Math.random() * 0.6;
      const to = c.group.position.clone().add(new THREE.Vector3(Math.sin(angle) * dist, 0, Math.cos(angle) * dist)).setY(0);
      if (this.world.walkable(to.x, to.z)) {
        c.group.rotation.y = angle;
        c.hop = { from: c.group.position.clone().setY(0), to, t: 0, duration: 0.5, height: 0.35 };
        return;
      }
    }
    c.wait = 1; // boxed in: try again later
  }

  private dispose(c: Craft): void {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    if (c.obstacle) this.world.removeObstacle(c.obstacle);
    if (this.selected === c) this.select(null);
    this.world.root.remove(c.group);
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;

// ---------- models ----------

function tree(color: string): THREE.Group {
  const g = new THREE.Group();
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 6), paperMaterial(color));
  crown.position.y = 0.95;
  const crown2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.8, 6), paperMaterial(tint(color)));
  crown2.position.y = 1.45;
  crown2.scale.setScalar(0.9);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.4, 5), paperMaterial('#9b7653'));
  trunk.position.y = 0.2;
  g.add(trunk, crown, crown2);
  return g;
}

function house(color: string): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.8), paperMaterial('#f7f1e3'));
  body.position.y = 0.325;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.55, 4), paperMaterial(color));
  roof.position.y = 0.92;
  roof.rotation.y = Math.PI / 4;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.34), paperMaterial('#9b7653'));
  door.position.set(0, 0.17, 0.402);
  const windowMat = paperMaterial('#bfe1f2');
  for (const x of [-0.27, 0.27]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), windowMat);
    w.position.set(x, 0.42, 0.402);
    g.add(w);
  }
  g.add(body, roof, door);
  return g;
}

function frog(color: string): THREE.Group {
  const g = new THREE.Group();
  const skin = paperMaterial(color);
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), skin);
  body.scale.set(1.1, 0.7, 1.25);
  body.position.y = 0.14;
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const black = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), white);
    eye.position.set(0.09 * side, 0.27, 0.1);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.033, 8, 6), black);
    pupil.position.set(0.09 * side, 0.28, 0.155);
    const leg = new THREE.Mesh(new THREE.TetrahedronGeometry(0.11, 0), paperMaterial(tint(color)));
    leg.position.set(0.17 * side, 0.06, -0.12);
    leg.scale.set(1, 0.6, 1.4);
    g.add(eye, pupil, leg);
  }
  g.add(body);
  return g;
}
