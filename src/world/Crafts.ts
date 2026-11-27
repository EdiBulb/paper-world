import * as THREE from 'three';
import { paperMaterial, tint } from '../materials';
import type { World } from './World';

export type CraftKind = 'tree' | 'house' | 'frog';

const MAX_CRAFTS = 80;
/** How much room each kind blocks for the walking doll. */
export const FOOTPRINT: Record<CraftKind, number> = { tree: 0.35, house: 0.7, frog: 0 };

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

interface Hop {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
}

interface Craft {
  kind: CraftKind;
  group: THREE.Group;
  pop: number;
  phase: number;
  /** Frogs only: seconds until the next hop, and the hop in progress. */
  wait: number;
  hop: Hop | null;
}

/** Things the player folded on the plain: trees and houses stay put, frogs wander. */
export class Crafts {
  private readonly list: Craft[] = [];

  /** Called when a frog lands, so the game can croak. */
  onCroak: () => void = () => {};

  constructor(private readonly world: World) {}

  get count(): number {
    return this.list.length;
  }

  place(kind: CraftKind, color: string, x: number, z: number, facing: number): void {
    const group = kind === 'tree' ? tree(color) : kind === 'house' ? house(color) : frog(color);
    group.position.set(x, 0, z);
    group.rotation.y = facing;
    group.scale.setScalar(0.001);
    group.traverse((o) => (o.castShadow = true));
    this.world.root.add(group);
    if (FOOTPRINT[kind]) this.world.addObstacle(x, z, FOOTPRINT[kind]);
    this.list.push({ kind, group, pop: 0, phase: Math.random() * 6, wait: 1 + Math.random() * 2, hop: null });
    if (this.list.length > MAX_CRAFTS) this.world.root.remove(this.list.shift()!.group);
  }

  update(dt: number, time: number): void {
    for (const c of this.list) {
      c.pop = Math.min(1, c.pop + dt * 1.6);
      const s = Math.max(0.001, elastic(c.pop));
      c.group.scale.setScalar(s);
      if (c.kind === 'tree') c.group.rotation.z = 0.03 * Math.sin(time * 1.3 + c.phase);
      if (c.kind === 'frog') this.updateFrog(c, dt);
    }
  }

  private updateFrog(c: Craft, dt: number): void {
    if (c.hop) {
      const h = c.hop;
      h.t = Math.min(1, h.t + dt / 0.5);
      c.group.position.lerpVectors(h.from, h.to, h.t);
      c.group.position.y = Math.sin(h.t * Math.PI) * 0.35;
      // stretch on take-off, squash on landing
      c.group.scale.y *= 1 + 0.25 * Math.sin(h.t * Math.PI);
      if (h.t >= 1) {
        c.hop = null;
        c.wait = 1.2 + Math.random() * 2.8;
        if (Math.random() < 0.35) this.onCroak();
      }
      return;
    }
    c.wait -= dt;
    if (c.wait > 0 || c.pop < 1) return;
    // Try a few directions; give up quietly if boxed in.
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 0.6 + Math.random() * 0.6;
      const to = c.group.position.clone().add(new THREE.Vector3(Math.sin(angle) * dist, 0, Math.cos(angle) * dist));
      to.y = 0;
      if (this.world.walkable(to.x, to.z)) {
        c.group.rotation.y = angle;
        c.hop = { from: c.group.position.clone().setY(0), to, t: 0 };
        return;
      }
    }
    c.wait = 1;
  }
}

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
