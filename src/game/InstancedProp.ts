import * as THREE from "three";

export interface PartDef {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  /** appliquer la teinte par instance à cette partie */
  tint?: boolean;
}

const _dummy = new THREE.Object3D();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _white = new THREE.Color(1, 1, 1);

/**
 * Pool d'objets instanciés (arbres, bâtiments…).
 * Les emplacements sont recyclés via une free-list : aucune allocation pendant le jeu.
 */
export class InstancedProp {
  readonly meshes: THREE.InstancedMesh[] = [];
  private free: number[] = [];
  private tinted: boolean[] = [];
  readonly capacity: number;
  overflow = 0;

  constructor(parent: THREE.Object3D, parts: PartDef[], capacity: number) {
    this.capacity = capacity;
    for (const p of parts) {
      const m = new THREE.InstancedMesh(p.geometry, p.material, capacity);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < capacity; i++) {
        m.setMatrixAt(i, _zero);
        if (p.tint) m.setColorAt(i, _white);
      }
      parent.add(m);
      this.meshes.push(m);
      this.tinted.push(!!p.tint);
    }
    for (let i = capacity - 1; i >= 0; i--) this.free.push(i);
  }

  acquire(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, color?: THREE.Color, rx = 0, rz = 0): number {
    const i = this.free.pop();
    if (i === undefined) {
      this.overflow++;
      return -1;
    }
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(rx, ry, rz);
    _dummy.scale.set(sx, sy, sz);
    _dummy.updateMatrix();
    for (let k = 0; k < this.meshes.length; k++) {
      const m = this.meshes[k];
      m.setMatrixAt(i, _dummy.matrix);
      m.instanceMatrix.needsUpdate = true;
      if (this.tinted[k] && color && m.instanceColor) {
        m.setColorAt(i, color);
        m.instanceColor.needsUpdate = true;
      }
    }
    return i;
  }

  /** Remplace la couleur d'une instance (clignotement, pulsation…). */
  setColor(i: number, color: THREE.Color) {
    if (i < 0) return;
    for (let k = 0; k < this.meshes.length; k++) {
      const m = this.meshes[k];
      if (this.tinted[k] && m.instanceColor) {
        m.setColorAt(i, color);
        m.instanceColor.needsUpdate = true;
      }
    }
  }

  release(i: number) {
    if (i < 0) return;
    for (const m of this.meshes) {
      m.setMatrixAt(i, _zero);
      m.instanceMatrix.needsUpdate = true;
    }
    this.free.push(i);
  }

  releaseAll() {
    this.free.length = 0;
    for (let i = this.capacity - 1; i >= 0; i--) {
      for (const m of this.meshes) m.setMatrixAt(i, _zero);
      this.free.push(i);
    }
    for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of this.meshes) {
      m.parent?.remove(m);
      m.dispose();
    }
  }
}
