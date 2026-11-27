import * as THREE from 'three';
import type { PaperModel } from './PaperModel';
import { paperMaterial, tint } from '../materials';

const LAYER_GAP = 0.008;
const MAX_VERTS = 3000;

/**
 * Draws a PaperModel. Two meshes share one geometry: the front material only
 * renders front faces and the back material only back faces, so the winding of
 * each face decides which colour of the paper you see — no per-face bookkeeping.
 */
export class PaperView {
  readonly root = new THREE.Group();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(MAX_VERTS * 3), 3);
  private readonly linePositions = new THREE.BufferAttribute(new Float32Array(MAX_VERTS * 6), 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly lineGeometry = new THREE.BufferGeometry();
  private readonly front: THREE.MeshStandardMaterial;
  private readonly back: THREE.MeshStandardMaterial;
  private readonly guide: THREE.Line;
  private readonly q = new THREE.Quaternion();
  private readonly tmp = new THREE.Vector3();

  private guideKey = '';

  /** 0 = flat, 1 = flap fully folded over. */
  progress = 0;

  constructor(private readonly model: PaperModel, color: string) {
    this.positions.setUsage(THREE.DynamicDrawUsage);
    this.linePositions.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.positions);
    this.lineGeometry.setAttribute('position', this.linePositions);

    this.front = paperMaterial(color, THREE.FrontSide);
    this.back = paperMaterial(tint(color), THREE.BackSide);
    for (const mat of [this.front, this.back]) {
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    const edges = new THREE.LineSegments(
      this.lineGeometry,
      new THREE.LineBasicMaterial({ color: 0x3b3127, transparent: true, opacity: 0.22 }),
    );
    edges.frustumCulled = false;
    this.root.add(edges);

    this.guide = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({ color: 0x3b3127, dashSize: 0.07, gapSize: 0.06, transparent: true, opacity: 0.7 }),
    );
    this.root.add(this.guide);
    this.update();
  }

  setColor(color: string): void {
    this.front.color.set(color);
    this.back.color.set(tint(color));
  }

  showGuide(visible: boolean): void {
    const step = this.model.currentStep;
    this.guide.visible = visible && !!step;
    if (!step || !visible) return;
    const key = `${this.model.pattern.id}:${this.model.stepIndex}`;
    if (key === this.guideKey) return; // only rebuild the dashed line when the step changes
    this.guideKey = key;
    const z = (this.model.topLayer + 1) * LAYER_GAP + 0.01;
    this.guide.geometry.setFromPoints(step.guide.map(([x, y]) => new THREE.Vector3(x, y, z)));
    this.guide.computeLineDistances();
  }

  /** Rebuild vertex buffers from the model and the current fold progress. */
  update(): void {
    const step = this.model.activeStep;
    let axis: THREE.Vector3 | null = null;
    let pivot: THREE.Vector3 | null = null;
    if (step) {
      const sign = this.model.movingSign(step);
      const [dx, dy] = step.line.d;
      const normal = [-dy * sign, dx * sign];
      axis = new THREE.Vector3(dx, dy, 0);
      // Pick the rotation direction that lifts the flap towards the camera (+z).
      if (axis.x * normal[1] - axis.y * normal[0] < 0) axis.negate();
      pivot = new THREE.Vector3(step.line.a[0], step.line.a[1], 0);
      this.q.setFromAxisAngle(axis, this.progress * Math.PI);
    }

    const P = this.positions.array as Float32Array;
    const L = this.linePositions.array as Float32Array;
    let pi = 0;
    let li = 0;
    for (const face of this.model.faces) {
      const z0 = face.layer * LAYER_GAP;
      const verts = face.pts.map(([x, y]) => {
        if (face.moving && pivot) {
          this.tmp.set(x - pivot.x, y - pivot.y, 0).applyQuaternion(this.q).add(pivot);
          const z1 = (face.targetLayer ?? face.layer) * LAYER_GAP;
          this.tmp.z += z0 + (z1 - z0) * this.progress;
          return this.tmp.clone();
        }
        return new THREE.Vector3(x, y, z0);
      });
      for (let i = 1; i < verts.length - 1; i++) {
        for (const v of [verts[0], verts[i], verts[i + 1]]) {
          P[pi++] = v.x;
          P[pi++] = v.y;
          P[pi++] = v.z;
        }
      }
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        L.set([a.x, a.y, a.z + 0.002, b.x, b.y, b.z + 0.002], li);
        li += 6;
      }
    }
    P.fill(0, pi);
    L.fill(0, li);
    this.geometry.setDrawRange(0, pi / 3);
    this.lineGeometry.setDrawRange(0, li / 3);
    this.positions.needsUpdate = true;
    this.linePositions.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}
