import * as THREE from 'three';
import { paperMaterial, seededRandom } from '../materials';

const GREENS = ['#6cae5b', '#86c06c', '#5c9f58', '#9acb76'];

/** The little paper world: a grass slab, a winding river, trees, a house, two hills. */
export class Diorama {
  readonly root = new THREE.Group();
  readonly river: THREE.CatmullRomCurve3;
  private readonly ripples: { mesh: THREE.Mesh; u: number; off: number }[] = [];
  private readonly rand = seededRandom(11);

  constructor() {
    this.river = new THREE.CatmullRomCurve3(
      [[0.6, -5.3], [-1.7, -3.2], [1.3, -1.1], [-1.1, 1.1], [1.4, 3.1], [0.3, 5.3]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    );
    this.buildGround();
    this.buildRibbon(1.5, 0.006, '#ecdcaa');
    this.buildRibbon(1.05, 0.014, '#62acd6');
    this.buildRipples();
    const house = this.buildHouse(-2.5, 3.4);
    const hills = this.buildHills();
    this.buildTrees([[-2.5, 3.4, 0.9], ...hills]);
    this.root.add(house);
  }

  /** Unit vector across the river at parameter u. */
  normalAt(u: number): THREE.Vector3 {
    const t = this.river.getTangentAt(u);
    return new THREE.Vector3(-t.z, 0, t.x).normalize();
  }

  update(dt: number): void {
    for (const r of this.ripples) {
      r.u = (r.u + dt * 0.03) % 1;
      const p = this.river.getPointAt(r.u);
      const n = this.normalAt(r.u);
      const t = this.river.getTangentAt(r.u);
      r.mesh.position.set(p.x + n.x * r.off, 0.02, p.z + n.z * r.off);
      r.mesh.rotation.y = Math.atan2(-t.z, t.x);
    }
  }

  private buildGround(): void {
    const cream = paperMaterial('#efe6d2');
    const top = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.5, 10.6), [cream, cream, paperMaterial('#a9d08e'), cream, cream, cream]);
    top.position.y = -0.25;
    top.receiveShadow = true;
    const under = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.22, 10.9), paperMaterial('#f6efe0'));
    under.position.y = -0.6;
    this.root.add(top, under);
  }

  private buildRibbon(width: number, y: number, color: string): void {
    const N = 160;
    const pos: number[] = [];
    let prevL: THREE.Vector3 | null = null;
    let prevR: THREE.Vector3 | null = null;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = this.river.getPointAt(u);
      const n = this.normalAt(u);
      const l = p.clone().addScaledVector(n, width / 2);
      const r = p.clone().addScaledVector(n, -width / 2);
      if (prevL && prevR) {
        pos.push(prevL.x, y, prevL.z, prevR.x, y, prevR.z, l.x, y, l.z);
        pos.push(l.x, y, l.z, prevR.x, y, prevR.z, r.x, y, r.z);
      }
      prevL = l;
      prevR = r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, paperMaterial(color, THREE.DoubleSide));
    mesh.receiveShadow = true;
    this.root.add(mesh);
  }

  private buildRipples(): void {
    const g = new THREE.PlaneGeometry(0.16, 0.035).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 34; i++) {
      const mesh = new THREE.Mesh(g, m);
      this.root.add(mesh);
      this.ripples.push({ mesh, u: this.rand(), off: (this.rand() - 0.5) * 0.75 });
    }
  }

  private buildHouse(x: number, z: number): THREE.Group {
    const house = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.6), paperMaterial('#f7f1e3'));
    body.position.y = 0.25;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.42, 4), paperMaterial('#e4574a'));
    roof.position.y = 0.71;
    roof.rotation.y = Math.PI / 4;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.26), paperMaterial('#9b7653'));
    door.position.set(0, 0.13, 0.302);
    house.add(body, roof, door);
    house.traverse((o) => (o.castShadow = true));
    house.position.set(x, 0, z);
    house.rotation.y = 0.5;
    return house;
  }

  /** Returns obstacles as [x, z, radius]. */
  private buildHills(): [number, number, number][] {
    const hills: [number, number, number, string][] = [
      [-2.7, -4.5, 1.0, '#b7d39c'],
      [2.5, -4.3, 1.1, '#9cc48a'],
    ];
    for (const [x, z, r, c] of hills) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, 1.5 * r, 4), paperMaterial(c));
      m.position.set(x, 0.75 * r, z);
      m.rotation.y = this.rand();
      m.castShadow = true;
      this.root.add(m);
    }
    return hills.map(([x, z, r]) => [x, z, r + 0.35]);
  }

  private buildTrees(obstacles: [number, number, number][]): void {
    const samples = Array.from({ length: 240 }, (_, i) => this.river.getPointAt(i / 239));
    const distToRiver = (x: number, z: number) => Math.min(...samples.map((p) => Math.hypot(p.x - x, p.z - z)));
    const placed: [number, number][] = [];
    for (let tries = 0; tries < 400 && placed.length < 18; tries++) {
      const x = (this.rand() - 0.5) * 6.8;
      const z = (this.rand() - 0.5) * 9.8;
      if (distToRiver(x, z) < 1.05) continue;
      if (obstacles.some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r)) continue;
      if (placed.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.65)) continue;
      placed.push([x, z]);
      this.root.add(this.tree(x, z, 0.8 + this.rand() * 0.4));
    }
  }

  private tree(x: number, z: number, s: number): THREE.Group {
    const g = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.34 * s, 0.95 * s, 5), paperMaterial(GREENS[Math.floor(this.rand() * 4)]));
    crown.position.y = 0.72 * s;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.07 * s, 0.3 * s, 5), paperMaterial('#9b7653'));
    trunk.position.y = 0.15 * s;
    crown.castShadow = trunk.castShadow = true;
    g.add(crown, trunk);
    g.position.set(x, 0, z);
    g.rotation.y = this.rand() * 6;
    return g;
  }
}
