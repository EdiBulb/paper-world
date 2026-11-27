import * as THREE from 'three';
import { paperMaterial } from '../materials';
import type { World } from './World';

/** Low-poly paper boat: two sloped hull sides, pointed ends and a centre sail. */
const BOAT_GEOMETRY = (() => {
  const V: Record<string, [number, number, number]> = {
    A: [-0.3, 0, 0], B: [0.3, 0, 0], T1: [0.56, 0.27, 0], T0: [-0.56, 0.27, 0],
    P: [0.22, 0.22, 0.2], Q: [-0.22, 0.22, 0.2], Pm: [0.22, 0.22, -0.2], Qm: [-0.22, 0.22, -0.2],
    S: [0, 0.62, 0], S0: [-0.24, 0.22, 0], S1: [0.24, 0.22, 0],
  };
  const tris = [
    ['A', 'B', 'P'], ['A', 'P', 'Q'], ['B', 'T1', 'P'], ['A', 'Q', 'T0'],
    ['A', 'B', 'Pm'], ['A', 'Pm', 'Qm'], ['B', 'T1', 'Pm'], ['A', 'Qm', 'T0'],
    ['S0', 'S1', 'S'],
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat().flatMap((k) => V[k]), 3));
  g.computeVertexNormals();
  return g;
})();
const BOAT_EDGES = new THREE.EdgesGeometry(BOAT_GEOMETRY);
const EYE = new THREE.SphereGeometry(0.032, 8, 6);
const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0x2b2420 });
const MAX_BOATS = 6;
const SCALE = 1.05;

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

export class Boat {
  readonly group = new THREE.Group();
  pop = 0;
  riding = false;
  readonly phase = Math.random() * 6;

  constructor(
    readonly color: string,
    /** River parameter: 0 = source, 1 = lake. */
    public u: number,
    /** Sideways offset from the centre line, towards a bank. */
    public lane: number,
  ) {
    const hull = new THREE.Mesh(BOAT_GEOMETRY, paperMaterial(color, THREE.DoubleSide));
    hull.castShadow = true;
    this.group.add(hull, new THREE.LineSegments(BOAT_EDGES, new THREE.LineBasicMaterial({ color: 0x3b3127, transparent: true, opacity: 0.3 })));
    for (const side of [1, -1]) {
      const eye = new THREE.Mesh(EYE, EYE_MAT);
      eye.position.set(0.34, 0.2, 0.135 * side);
      this.group.add(eye);
    }
    this.group.scale.setScalar(0.001);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  /** Where a rider stands, and which way they face (towards the bow). */
  seat(): { at: THREE.Vector3; heading: number } {
    return { at: this.group.position.clone().add(new THREE.Vector3(0, 0.12, 0)), heading: this.group.rotation.y + Math.PI / 2 };
  }
}

/** Boats the player has folded. They wait by the bank until someone climbs aboard. */
export class Boats {
  readonly list: Boat[] = [];
  private readonly projected = new THREE.Vector3();

  constructor(private readonly world: World) {}

  /** Launch a boat at the river point nearest (x, z), on that bank's side. */
  spawnNear(x: number, z: number, color: string): Boat {
    // Moor a boat's length downstream of any boat already waiting here.
    const gap = 1.3 / this.world.length;
    let u = Math.min(0.97, this.world.nearestU(x, z));
    while (u < 0.97 && this.list.some((b) => Math.abs(b.u - u) < gap)) u += gap;
    const p = this.world.river.getPointAt(u);
    const n = this.world.normalAt(u);
    const side = Math.sign((x - p.x) * n.x + (z - p.z) * n.z) || 1;
    const boat = new Boat(color, u, side * 0.28);
    this.world.root.add(boat.group);
    this.list.push(boat);
    if (this.list.length > MAX_BOATS) {
      const old = this.list.findIndex((b) => !b.riding);
      if (old >= 0) this.world.root.remove(this.list.splice(old, 1)[0].group);
    }
    return boat;
  }

  /** Put a saved boat back exactly where it was. */
  restore(color: string, u: number, lane: number): Boat {
    const boat = new Boat(color, u, lane);
    this.world.root.add(boat.group);
    this.list.push(boat);
    return boat;
  }

  snapshot(): { color: string; u: number; lane: number }[] {
    return this.list.map((b) => ({ color: b.color, u: b.u, lane: b.riding ? 0.28 : b.lane }));
  }

  /** Park a boat at the bank on the side of (x, z). */
  dock(boat: Boat, x: number, z: number): void {
    const p = this.world.river.getPointAt(boat.u);
    const n = this.world.normalAt(boat.u);
    boat.lane = (Math.sign((x - p.x) * n.x + (z - p.z) * n.z) || 1) * 0.28;
    boat.riding = false;
  }

  update(dt: number, time: number): void {
    const river = this.world.river;
    for (const b of this.list) {
      b.pop = Math.min(1, b.pop + dt * 1.6);
      const p = river.getPointAt(b.u);
      const t = river.getTangentAt(b.u);
      const n = this.world.normalAt(b.u);
      const bob = 0.025 * Math.sin(time * 2.2 + b.phase);
      b.group.position.set(p.x + n.x * b.lane, 0.03 + bob, p.z + n.z * b.lane);
      const sway = b.riding ? 0.04 : 0.1;
      b.group.rotation.set(
        0.06 * Math.sin(time * 1.7 + b.phase),
        Math.atan2(-t.z, t.x) + sway * Math.sin(time * 0.9 + b.phase),
        0.05 * Math.sin(time * 2.3 + b.phase),
      );
      b.group.scale.setScalar(Math.max(0.001, SCALE * elastic(b.pop)));
    }
  }

  /** The boat drawn nearest a screen point, within a finger's reach. */
  pick(x: number, y: number, camera: THREE.Camera, width: number, height: number): Boat | null {
    let best: Boat | null = null;
    let bestDist = 60;
    for (const b of this.list) {
      this.projected.copy(b.group.position);
      this.projected.y += 0.2;
      this.projected.project(camera);
      const d = Math.hypot(((this.projected.x + 1) / 2) * width - x, ((1 - this.projected.y) / 2) * height - y);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }
}
