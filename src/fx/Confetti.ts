import * as THREE from 'three';
import { paperMaterial } from '../materials';

const TRIANGLE = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(0, 0.07, 0),
  new THREE.Vector3(-0.06, -0.05, 0),
  new THREE.Vector3(0.06, -0.05, 0),
]);
TRIANGLE.computeVertexNormals();

interface Bit {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

/** A burst of paper scraps for the moment the boat comes alive. */
export class Confetti {
  private bits: Bit[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  burst(at: THREE.Vector3, colors: string[], count = 42): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(TRIANGLE, paperMaterial(colors[i % colors.length], THREE.DoubleSide));
      mesh.position.copy(at);
      this.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * 2.5;
      this.bits.push({
        mesh,
        velocity: new THREE.Vector3(Math.cos(angle) * speed, Math.sin(angle) * speed + 1.5, Math.random() * 2),
        spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 1.5,
      });
    }
  }

  update(dt: number): void {
    this.bits = this.bits.filter((b) => {
      b.life -= dt;
      b.velocity.y -= 5 * dt;
      b.mesh.position.addScaledVector(b.velocity, dt);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      if (b.life > 0) return true;
      this.scene.remove(b.mesh);
      (b.mesh.material as THREE.Material).dispose();
      return false;
    });
  }
}
