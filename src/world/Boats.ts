import * as THREE from 'three';
import { paperMaterial, seededRandom } from '../materials';
import type { Diorama } from './Diorama';

const MAX_BOATS = 8;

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

interface Boat {
  group: THREE.Group;
  u: number;
  speed: number;
  phase: number;
  lane: number;
  pop: number;
  hop: number;
}

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/** Boats the player has folded, drifting down the river forever. */
export class Boats {
  private readonly boats: Boat[] = [];
  private readonly rand = seededRandom(23);
  private readonly projected = new THREE.Vector3();

  constructor(private readonly world: Diorama) {}

  spawn(color: string): void {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(BOAT_GEOMETRY, paperMaterial(color, THREE.DoubleSide));
    hull.castShadow = true;
    group.add(hull, new THREE.LineSegments(BOAT_EDGES, new THREE.LineBasicMaterial({ color: 0x3b3127, transparent: true, opacity: 0.3 })));
    for (const side of [1, -1]) {
      const eye = new THREE.Mesh(EYE, EYE_MAT);
      eye.position.set(0.34, 0.2, 0.135 * side);
      group.add(eye);
    }
    group.scale.setScalar(0.001);
    this.world.root.add(group);
    this.boats.push({ group, u: 0.05, speed: 0.026 + this.rand() * 0.012, phase: this.rand() * 6, lane: (this.rand() - 0.5) * 0.3, pop: 0, hop: 0 });
    if (this.boats.length > MAX_BOATS) this.world.root.remove(this.boats.shift()!.group);
  }

  update(dt: number, time: number): void {
    const river = this.world.river;
    for (const b of this.boats) {
      b.u += b.speed * dt;
      if (b.u >= 1) {
        b.u = 0.02;
        b.pop = 0;
      }
      b.pop = Math.min(1, b.pop + dt * 1.6);
      b.hop = Math.max(0, b.hop - dt * 1.8);
      const p = river.getPointAt(b.u);
      const t = river.getTangentAt(b.u);
      const n = this.world.normalAt(b.u);
      const bob = 0.025 * Math.sin(time * 2.2 + b.phase);
      const jump = Math.sin((1 - b.hop) * Math.PI) * 0.6;
      b.group.position.set(p.x + n.x * b.lane, 0.03 + bob + jump, p.z + n.z * b.lane);
      b.group.rotation.set(
        0.06 * Math.sin(time * 1.7 + b.phase),
        Math.atan2(-t.z, t.x) + 0.1 * Math.sin(time * 0.9 + b.phase),
        0.05 * Math.sin(time * 2.3 + b.phase),
      );
      b.group.scale.setScalar(Math.max(0.001, 1.05 * elastic(b.pop)));
    }
  }

  /** Make the boat nearest a screen point hop. Returns true if one did. */
  hopNear(x: number, y: number, camera: THREE.Camera, width: number, height: number): boolean {
    let best: Boat | null = null;
    let bestDist = 56;
    for (const b of this.boats) {
      this.projected.copy(b.group.position);
      this.projected.y += 0.2;
      this.projected.project(camera);
      const d = Math.hypot(((this.projected.x + 1) / 2) * width - x, ((1 - this.projected.y) / 2) * height - y);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    if (!best || best.hop > 0) return false;
    best.hop = 1;
    return true;
  }
}
