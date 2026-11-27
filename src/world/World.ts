import * as THREE from 'three';
import { paperMaterial, seededRandom } from '../materials';

const SAMPLES = 600;
/** How far from the river's centre line the doll can stand (water half-width + body). */
const BANK = 0.85;

const GREENS = ['#6cae5b', '#86c06c', '#5c9f58', '#9acb76'];
const FLOWERS = ['#ff9ab0', '#ffd36b', '#ffffff', '#c7a6ff'];

const elastic = (x: number) =>
  x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;

/** A round patch the doll can't walk through. Kept as an object so it can be moved or removed. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

/**
 * One sheet of land. The pivot sits on its near edge (the hinge); while locked the
 * sheet stands upright like a closed pop-up book page, and unlocking lays it flat.
 */
export class Tile {
  readonly pivot = new THREE.Group();
  readonly content = new THREE.Group();
  cover: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null;
  unlocked = false;
  /** Seconds into the unfold animation, or -1 when idle. */
  anim = -1;

  constructor(
    readonly index: number,
    readonly name: string,
    readonly zNear: number,
    readonly length: number,
    readonly halfWidth: number,
  ) {
    this.pivot.position.z = zNear;
    this.pivot.add(this.content);
  }

  get zFar(): number {
    return this.zNear - this.length;
  }

  get centreZ(): number {
    return this.zNear - this.length / 2;
  }

  contains(z: number): boolean {
    return z <= this.zNear && z >= this.zFar;
  }

  /** World position → this tile's local space. */
  local(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z - this.zNear);
  }
}

/**
 * The paper world: sheets of land along one river. The river ends in a lake at the
 * edge of the last, widest sheet — the open plain where the player builds freely.
 * Only the first sheet is open at the start; riding a boat downstream opens the rest.
 */
export class World {
  readonly root = new THREE.Group();
  readonly river: THREE.CatmullRomCurve3;
  readonly length: number;
  readonly lake = { x: 0, z: -19.0, r: 1.6 };
  readonly tiles: Tile[];
  /** Called when a sheet finishes unfolding. */
  onUnlocked: (tile: Tile) => void = () => {};
  /** Called at the moment a sheet lands flat (for a sound). */
  onLanded: (tile: Tile) => void = () => {};

  private readonly samples: THREE.Vector3[];
  private readonly obstacles: Obstacle[] = [];
  private readonly ripples: { mesh: THREE.Mesh; u: number; off: number }[] = [];
  private readonly rand = seededRandom(11);

  constructor() {
    this.river = new THREE.CatmullRomCurve3(
      [
        [0.6, 5.3], [-1.7, 3.2], [1.3, 1.1], [-1.1, -1.1], [1.4, -3.1], [0.2, -5.3],
        [-1.5, -7.8], [1.2, -10.5], [-1.0, -13.2], [0.6, -15.6], [-0.4, -17.6], [0, -19.0],
      ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    );
    this.length = this.river.getLength();
    this.samples = this.river.getSpacedPoints(SAMPLES);

    this.tiles = [
      new Tile(0, '시작 마을', 5.3, 10.6, 3.8),
      new Tile(1, '꽃 들판', -5.3, 10.6, 3.8),
      new Tile(2, '나의 들판', -15.9, 16, 6.2),
    ];
    for (const tile of this.tiles) {
      this.buildGround(tile);
      this.buildRiver(tile, 1.5, 0.006, '#ecdcaa');
      this.buildRiver(tile, 1.05, 0.014, '#62acd6');
      this.root.add(tile.pivot);
    }
    this.decorateVillage(this.tiles[0]);
    this.decorateMeadow(this.tiles[1]);
    this.decoratePlain(this.tiles[2]);
    this.buildRipples();

    this.tiles[0].unlocked = true;
    for (const tile of this.tiles.slice(1)) this.lock(tile);
  }

  // ---------- queries ----------

  tileAt(z: number): Tile | undefined {
    return this.tiles.find((t) => t.contains(z));
  }

  get unlockedCount(): number {
    return this.tiles.filter((t) => t.unlocked).length;
  }

  get animating(): boolean {
    return this.tiles.some((t) => t.anim >= 0);
  }

  /** Distance from the river's centre line. */
  riverDistance(x: number, z: number): number {
    let best = Infinity;
    for (const p of this.samples) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    return Math.sqrt(best);
  }

  /** River parameter (0 = source, 1 = lake) of the point nearest (x, z). */
  nearestU(x: number, z: number): number {
    let best = Infinity;
    let index = 0;
    this.samples.forEach((p, i) => {
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < best) {
        best = d;
        index = i;
      }
    });
    return index / SAMPLES;
  }

  /** Unit vector across the river at u. */
  normalAt(u: number): THREE.Vector3 {
    const t = this.river.getTangentAt(u);
    return new THREE.Vector3(-t.z, 0, t.x).normalize();
  }

  /** The last, widest sheet where the player builds. */
  get plain(): Tile {
    return this.tiles[this.tiles.length - 1];
  }

  /** Something placed in the world that the doll should walk around. */
  addObstacle(x: number, z: number, r: number): Obstacle {
    const o = { x, z, r };
    this.obstacles.push(o);
    return o;
  }

  removeObstacle(o: Obstacle): void {
    const i = this.obstacles.indexOf(o);
    if (i >= 0) this.obstacles.splice(i, 1);
  }

  /** Is (x, z) at least `clearance` away from every obstacle's edge? `ignore` skips one (the thing being moved). */
  isClear(x: number, z: number, clearance: number, ignore?: Obstacle): boolean {
    return this.obstacles.every((o) => o === ignore || Math.hypot(x - o.x, z - o.z) >= o.r + clearance);
  }

  /** Open a sheet with no animation (used when loading a save). */
  unlockNow(tile: Tile): void {
    if (tile.unlocked) return;
    tile.anim = -1;
    tile.unlocked = true;
    tile.pivot.rotation.x = 0;
    tile.content.visible = true;
    tile.content.scale.y = 1;
    if (tile.cover) {
      tile.pivot.remove(tile.cover);
      tile.cover.material.map?.dispose();
      tile.cover.material.dispose();
      tile.cover.geometry.dispose();
      tile.cover = null;
    }
  }

  /** Can the doll stand here? Open land only: not water, not off an unopened edge, not inside a prop (except `ignore`). */
  walkable(x: number, z: number, ignore?: Obstacle): boolean {
    const tile = this.tileAt(z);
    if (!tile || !tile.unlocked) return false;
    if (Math.abs(x) > tile.halfWidth - 0.25) return false;
    if (z > this.tiles[0].zNear - 0.25) return false;
    const next = this.tiles[tile.index + 1];
    if (z < tile.zFar + 0.25 && (!next || !next.unlocked)) return false;
    if (Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r + 0.3) return false;
    if (this.obstacles.some((o) => o !== ignore && Math.hypot(x - o.x, z - o.z) < o.r)) return false;
    return this.riverDistance(x, z) >= BANK;
  }

  /**
   * The standable spot nearest (x, z), searching outwards in rings.
   * `clearance` keeps that much extra room from every obstacle — used when placing
   * something with its own footprint so it doesn't overlap what's already there.
   */
  nearestWalkable(x: number, z: number, clearance = 0): THREE.Vector3 {
    for (let r = 0; r <= 4; r += 0.2) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (this.walkable(px, pz) && this.isClear(px, pz, clearance)) return new THREE.Vector3(px, 0, pz);
      }
    }
    return new THREE.Vector3(x, 0, z);
  }

  // ---------- unlocking ----------

  unlock(tile: Tile): void {
    if (tile.unlocked || tile.anim >= 0) return;
    tile.anim = 0;
  }

  update(dt: number): void {
    for (const tile of this.tiles) if (tile.anim >= 0) this.animateUnfold(tile, dt);
    for (const r of this.ripples) {
      r.u = (r.u + dt * 0.012) % 1;
      const p = this.river.getPointAt(r.u);
      const n = this.normalAt(r.u);
      const t = this.river.getTangentAt(r.u);
      r.mesh.visible = !!this.tileAt(p.z)?.unlocked;
      r.mesh.position.set(p.x + n.x * r.off, 0.02, p.z + n.z * r.off);
      r.mesh.rotation.y = Math.atan2(-t.z, t.x);
    }
  }

  private lock(tile: Tile): void {
    tile.content.visible = false;
    tile.cover = this.buildCover(tile);
    tile.pivot.add(tile.cover);
    tile.pivot.rotation.x = Math.PI / 2;
    tile.cover.scale.z = 0.45;
  }

  /** 0–1.1 s: the page falls flat. 1.1–1.9 s: the scenery pops up and the cover fades. */
  private animateUnfold(tile: Tile, dt: number): void {
    const before = tile.anim;
    tile.anim += dt;
    const fall = Math.min(1, tile.anim / 1.1);
    const e = fall * fall;
    tile.pivot.rotation.x = (Math.PI / 2) * (1 - e);
    if (tile.cover) tile.cover.scale.z = 0.45 + 0.55 * e;

    if (before < 1.1 && tile.anim >= 1.1) {
      tile.content.visible = true;
      this.onLanded(tile);
    }
    const rise = THREE.MathUtils.clamp((tile.anim - 1.1) / 0.8, 0, 1);
    if (tile.anim >= 1.1) {
      tile.content.scale.y = Math.max(0.001, elastic(rise));
      if (tile.cover) tile.cover.material.opacity = 1 - rise;
    }
    if (rise >= 1) {
      tile.anim = -1;
      tile.unlocked = true;
      tile.content.scale.y = 1;
      if (tile.cover) {
        tile.pivot.remove(tile.cover);
        tile.cover.material.map?.dispose();
        tile.cover.material.dispose();
        tile.cover.geometry.dispose();
        tile.cover = null;
      }
      this.onUnlocked(tile);
    }
  }

  // ---------- building ----------

  private buildGround(tile: Tile): void {
    const cream = paperMaterial('#efe6d2');
    const top = new THREE.Mesh(new THREE.BoxGeometry(tile.halfWidth * 2, 0.5, tile.length), [cream, cream, paperMaterial('#a9d08e'), cream, cream, cream]);
    top.position.copy(tile.local(0, -0.25, tile.centreZ));
    top.receiveShadow = true;
    const under = new THREE.Mesh(new THREE.BoxGeometry(tile.halfWidth * 2 + 0.3, 0.22, tile.length + 0.02), paperMaterial('#f6efe0'));
    under.position.copy(tile.local(0, -0.6, tile.centreZ));
    tile.content.add(top, under);
  }

  /** A flat ribbon along the river, clipped to this tile. */
  private buildRiver(tile: Tile, width: number, y: number, color: string): void {
    const pos: number[] = [];
    let prev: [THREE.Vector3, THREE.Vector3] | null = null;
    for (let i = 0; i <= SAMPLES; i++) {
      const u = i / SAMPLES;
      const p = this.river.getPointAt(u);
      const n = this.normalAt(u);
      const l = p.clone().addScaledVector(n, width / 2);
      const r = p.clone().addScaledVector(n, -width / 2);
      if (prev) {
        const midZ = (prev[0].z + l.z) / 2;
        if (midZ <= tile.zNear + 0.02 && midZ >= tile.zFar - 0.02) {
          for (const v of [prev[0], prev[1], l, l, prev[1], r]) pos.push(v.x, y, v.z - tile.zNear);
        }
      }
      prev = [l, r];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, paperMaterial(color, THREE.DoubleSide));
    mesh.receiveShadow = true;
    tile.content.add(mesh);
  }

  private buildRipples(): void {
    const g = new THREE.PlaneGeometry(0.16, 0.035).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 90; i++) {
      const mesh = new THREE.Mesh(g, m);
      this.root.add(mesh);
      this.ripples.push({ mesh, u: this.rand() * 0.97, off: (this.rand() - 0.5) * 0.75 });
    }
  }

  /** The closed page: cream paper with fold lines and a question mark. */
  private buildCover(tile: Tile): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 714;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const draw = () => {
      const c = canvas.getContext('2d')!;
      c.fillStyle = '#f4ecdb';
      c.fillRect(0, 0, 512, 714);
      c.strokeStyle = 'rgba(120, 100, 70, 0.35)';
      c.lineWidth = 4;
      c.setLineDash([18, 14]);
      c.strokeRect(22, 22, 468, 670);
      c.beginPath();
      c.moveTo(256, 22);
      c.lineTo(256, 692);
      c.moveTo(22, 357);
      c.lineTo(490, 357);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#c4ae86';
      c.textAlign = 'center';
      c.font = '260px Jua, sans-serif';
      c.fillText('?', 256, 430);
      c.fillStyle = '#8a7556';
      c.font = '44px Jua, sans-serif';
      c.fillText(tile.name, 256, 540);
      c.font = '30px "Gowun Dodum", sans-serif';
      c.fillText('배를 타고 가면 펼쳐져요', 256, 600);
      texture.needsUpdate = true;
    };
    draw();
    void document.fonts?.ready.then(draw);

    const g = new THREE.PlaneGeometry(tile.halfWidth * 2, tile.length).rotateX(-Math.PI / 2).translate(0, 0.03, -tile.length / 2);
    const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95, side: THREE.DoubleSide, transparent: true });
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true;
    return mesh;
  }

  // ---------- props ----------

  private add(tile: Tile, obj: THREE.Object3D, x: number, z: number): void {
    obj.position.copy(tile.local(x, obj.position.y, z));
    obj.traverse((o) => (o.castShadow = true));
    tile.content.add(obj);
  }

  /** Random spots on a tile, clear of the river, lake, props and each other. */
  private scatter(tile: Tile, count: number, minRiver: number, spacing: number): [number, number][] {
    const out: [number, number][] = [];
    for (let tries = 0; tries < count * 30 && out.length < count; tries++) {
      const x = (this.rand() - 0.5) * (tile.halfWidth * 2 - 0.8);
      const z = tile.zFar + 0.4 + this.rand() * (tile.length - 0.8);
      if (this.riverDistance(x, z) < minRiver) continue;
      if (Math.hypot(x - this.lake.x, z - this.lake.z) < this.lake.r + 0.9) continue;
      if (this.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.2)) continue;
      if (out.some(([px, pz]) => Math.hypot(x - px, z - pz) < spacing)) continue;
      out.push([x, z]);
    }
    return out;
  }

  private tree(scale: number): THREE.Group {
    const g = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.34 * scale, 0.95 * scale, 5), paperMaterial(GREENS[Math.floor(this.rand() * 4)]));
    crown.position.y = 0.72 * scale;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.07 * scale, 0.3 * scale, 5), paperMaterial('#9b7653'));
    trunk.position.y = 0.15 * scale;
    g.add(crown, trunk);
    g.rotation.y = this.rand() * 6;
    return g;
  }

  private decorateVillage(tile: Tile): void {
    const house = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.6), paperMaterial('#f7f1e3'));
    body.position.y = 0.25;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.42, 4), paperMaterial('#e4574a'));
    roof.position.y = 0.71;
    roof.rotation.y = Math.PI / 4;
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.26), paperMaterial('#9b7653'));
    door.position.set(0, 0.13, 0.302);
    house.add(body, roof, door);
    house.rotation.y = 0.5;
    this.add(tile, house, -2.5, 3.4);
    this.addObstacle(-2.5, 3.4, 0.55);

    for (const [x, z, r, c] of [[-2.9, -3.9, 0.9, '#b7d39c'], [2.8, -4.1, 1.0, '#9cc48a']] as const) {
      const hill = new THREE.Mesh(new THREE.ConeGeometry(r, 1.5 * r, 4), paperMaterial(c));
      hill.position.y = 0.75 * r;
      hill.rotation.y = this.rand();
      this.add(tile, hill, x, z);
      this.addObstacle(x, z, r * 0.85);
    }
    for (const [x, z] of this.scatter(tile, 14, 1.05, 0.65)) this.add(tile, this.tree(0.8 + this.rand() * 0.4), x, z);
  }

  private decorateMeadow(tile: Tile): void {
    const petal = new THREE.CircleGeometry(0.07, 6).rotateX(-Math.PI / 2);
    for (const [x, z] of this.scatter(tile, 60, 0.85, 0.25)) {
      const flower = new THREE.Mesh(petal, paperMaterial(FLOWERS[Math.floor(this.rand() * FLOWERS.length)], THREE.DoubleSide));
      flower.position.y = 0.02;
      flower.rotation.y = this.rand() * 6;
      this.add(tile, flower, x, z);
    }
    for (const [x, z] of this.scatter(tile, 5, 1.2, 0.9)) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), paperMaterial('#c9c2b4'));
      rock.scale.y = 0.6;
      rock.position.y = 0.08;
      this.add(tile, rock, x, z);
      this.addObstacle(x, z, 0.25);
    }
    for (const [x, z] of this.scatter(tile, 7, 1.05, 0.9)) this.add(tile, this.tree(0.9 + this.rand() * 0.4), x, z);
  }

  /** Mostly empty on purpose: this is where the player's own creations go. */
  private decoratePlain(tile: Tile): void {
    const sand = new THREE.Mesh(new THREE.CircleGeometry(this.lake.r + 0.35, 24).rotateX(-Math.PI / 2), paperMaterial('#ecdcaa'));
    sand.position.y = 0.007;
    const water = new THREE.Mesh(new THREE.CircleGeometry(this.lake.r, 24).rotateX(-Math.PI / 2), paperMaterial('#62acd6'));
    water.position.y = 0.015;
    for (const m of [sand, water]) {
      m.receiveShadow = true;
      this.add(tile, m, this.lake.x, this.lake.z);
      m.castShadow = false;
    }
    const petal = new THREE.CircleGeometry(0.07, 6).rotateX(-Math.PI / 2);
    for (const [x, z] of this.scatter(tile, 30, 0.85, 0.6)) {
      const flower = new THREE.Mesh(petal, paperMaterial(FLOWERS[Math.floor(this.rand() * FLOWERS.length)], THREE.DoubleSide));
      flower.position.y = 0.02;
      this.add(tile, flower, x, z);
    }
    // a few trees hugging the far edges frame the open space
    for (const [x, z] of this.scatter(tile, 8, 1.2, 1.2)) {
      if (Math.abs(x) < tile.halfWidth - 1.4 && z > tile.zFar + 1.4) continue;
      this.add(tile, this.tree(1 + this.rand() * 0.4), x, z);
    }
  }
}
