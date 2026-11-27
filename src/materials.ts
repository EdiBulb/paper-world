import * as THREE from 'three';

/** Matte, flat-shaded — the look of folded paper. */
export function paperMaterial(color: THREE.ColorRepresentation, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, flatShading: true, side });
}

/** The pale back of single-sided origami paper. */
export function tint(color: string): string {
  return '#' + new THREE.Color(color).lerp(new THREE.Color('#fffaf0'), 0.62).getHexString();
}

/** Deterministic random so the diorama looks the same on every load. */
export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
