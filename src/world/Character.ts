import * as THREE from 'three';
import { paperMaterial, tint } from '../materials';
import { DOLL_OUTLINE } from '../paper/patterns';

const SCALE = 0.3;
const LEG = 0.12;
const WALK_SPEED = 2.2;

export interface Walkable {
  walkable(x: number, z: number): boolean;
}

interface Jump {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  done: () => void;
}

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/** Shortest signed angle from a to b. */
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * The player: the paper doll they folded first. It walks in straight lines towards a
 * tapped point and simply stops at the first spot it can't stand on (water, the edge
 * of the unfolded world) — no pathfinding needed for a world this small.
 */
export class Character {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly legs: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private target: THREE.Vector3 | null = null;
  private jump: Jump | null = null;
  private facing = 0;
  private pop = 0;
  walking = false;

  constructor(readonly color: string) {
    const shape = new THREE.Shape(DOLL_OUTLINE.map(([x, y]) => new THREE.Vector2(x * SCALE, (y + 1.4) * SCALE)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
    geo.translate(0, LEG, -0.035);
    const torso = new THREE.Mesh(geo, paperMaterial(color));
    torso.castShadow = true;
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x3b3127, transparent: true, opacity: 0.3 }),
    );
    // the seam where the two side flaps meet
    const seam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, LEG + 0.02, 0.037), new THREE.Vector3(0, LEG + 0.64, 0.037)]),
      new THREE.LineBasicMaterial({ color: 0x3b3127, transparent: true, opacity: 0.25 }),
    );
    this.body.add(torso, edges, seam);

    const eye = new THREE.SphereGeometry(0.022, 8, 6);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
    const cheek = new THREE.CircleGeometry(0.03, 12);
    const cheekMat = new THREE.MeshBasicMaterial({ color: 0xff9a8b, transparent: true, opacity: 0.8 });
    for (const side of [-1, 1]) {
      const e = new THREE.Mesh(eye, eyeMat);
      e.position.set(0.06 * side, LEG + 0.62, 0.04);
      const c = new THREE.Mesh(cheek, cheekMat);
      c.position.set(0.105 * side, LEG + 0.57, 0.037);
      this.body.add(e, c);
    }

    const limbMat = paperMaterial(tint(color));
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(0.07 * side, LEG, 0);
      const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, LEG, 0.05), limbMat);
      legMesh.position.y = -LEG / 2;
      legMesh.castShadow = true;
      leg.add(legMesh);
      this.legs.push(leg);

      const arm = new THREE.Group();
      arm.position.set(0.17 * side, LEG + 0.42, 0);
      const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.2, 0.035), limbMat);
      armMesh.position.y = -0.09;
      armMesh.castShadow = true;
      arm.add(armMesh);
      arm.rotation.z = 0.25 * side;
      this.arms.push(arm);
      this.body.add(leg, arm);
    }

    this.root.add(this.body);
    this.root.scale.setScalar(0.001);
  }

  get position(): THREE.Vector3 {
    return this.root.position;
  }

  get busy(): boolean {
    return !!this.jump;
  }

  place(x: number, z: number): void {
    this.root.position.set(x, 0, z);
  }

  moveTo(x: number, z: number): void {
    this.target = new THREE.Vector3(x, 0, z);
  }

  stop(): void {
    this.target = null;
    this.walking = false;
  }

  /** Hop in an arc to a point (boarding or leaving a boat). */
  jumpTo(to: THREE.Vector3, done: () => void, duration = 0.45): void {
    this.stop();
    this.jump = { from: this.root.position.clone(), to: to.clone(), t: 0, duration, done };
    const d = to.clone().sub(this.root.position);
    if (d.lengthSq() > 1e-4) this.facing = Math.atan2(d.x, d.z);
  }

  /** Ride along: stand at a seat, facing a heading. */
  sit(at: THREE.Vector3, heading: number): void {
    this.root.position.copy(at);
    this.facing = heading;
    this.root.rotation.y = heading;
  }

  update(dt: number, time: number, ground: Walkable): void {
    this.pop = Math.min(1, this.pop + dt * 1.8);
    this.root.scale.setScalar(Math.max(0.001, elastic(this.pop)));

    if (this.jump) {
      const j = this.jump;
      j.t = Math.min(1, j.t + dt / j.duration);
      this.root.position.lerpVectors(j.from, j.to, j.t);
      this.root.position.y += Math.sin(j.t * Math.PI) * 0.6;
      if (j.t >= 1) {
        this.jump = null;
        j.done();
      }
    } else if (this.target) {
      const d = this.target.clone().sub(this.root.position).setY(0);
      const dist = d.length();
      if (dist < 0.05) {
        this.stop();
      } else {
        const step = Math.min(dist, WALK_SPEED * dt);
        const nx = this.root.position.x + (d.x / dist) * step;
        const nz = this.root.position.z + (d.z / dist) * step;
        // Allow any step while standing somewhere invalid, so the doll can never get stuck.
        const free = !ground.walkable(this.root.position.x, this.root.position.z);
        if (free || ground.walkable(nx, nz)) {
          this.root.position.set(nx, 0, nz);
          this.walking = true;
          this.facing = Math.atan2(d.x, d.z);
        } else {
          this.stop(); // reached water or the world's edge
        }
      }
    }

    this.root.rotation.y += angleDelta(this.root.rotation.y, this.facing) * (1 - Math.exp(-dt * 12));

    // waddle like a paper cut-out
    const k = 1 - Math.exp(-dt * 10);
    const w = this.walking ? 1 : 0;
    const s = Math.sin(time * 14);
    this.body.rotation.z += (s * 0.13 * w - this.body.rotation.z) * k;
    this.body.position.y += (Math.abs(s) * 0.05 * w - this.body.position.y) * k;
    this.legs[0].rotation.x = s * 0.6 * w;
    this.legs[1].rotation.x = -s * 0.6 * w;
    this.arms[0].rotation.x = -s * 0.7 * w;
    this.arms[1].rotation.x = s * 0.7 * w;
    if (!this.walking && !this.jump) this.body.scale.y = 1 + 0.02 * Math.sin(time * 2.5);
  }
}
