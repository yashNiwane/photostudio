import * as THREE from 'three';

export interface FabricStringConfig {
  segments?: number;
  radius?: number;
  radialSegments?: number;
  gravity: number;
  totalLength: number;
  topAnchor: THREE.Vector3;
  bottomAnchor: THREE.Vector3;
}

/**
 * Simulates a flexible black thread dependent on the pendulum square's motion.
 * Node 0 is pinned at `topAnchor`, and the final node follows `bottomAnchor`.
 */
export class FabricString {
  public readonly mesh: THREE.Mesh;

  private readonly segments: number;
  private readonly radialSegments: number;
  private readonly radius: number;
  private readonly gravity: number;
  private readonly restLength: number;

  private readonly pos: Float32Array;
  private readonly prevPos: Float32Array;
  private readonly topAnchor = new THREE.Vector3();
  private readonly bottomAnchor = new THREE.Vector3();

  private readonly geometry: THREE.BufferGeometry;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly normalAttr: THREE.BufferAttribute;

  private accumulator = 0;
  private static readonly FIXED_STEP = 1 / 240;
  private static readonly MAX_FRAME_DT = 0.05;
  private static readonly CONSTRAINT_ITERS = 20;

  constructor(config: FabricStringConfig) {
    this.segments = config.segments ?? 28;
    this.radialSegments = config.radialSegments ?? 10;
    this.radius = config.radius ?? 0.013;
    this.gravity = config.gravity;
    this.restLength = config.totalLength / this.segments;

    this.topAnchor.copy(config.topAnchor);
    this.bottomAnchor.copy(config.bottomAnchor);

    const nodeCount = this.segments + 1;
    this.pos = new Float32Array(nodeCount * 3);
    this.prevPos = new Float32Array(nodeCount * 3);

    for (let i = 0; i < nodeCount; i++) {
      const t = i / this.segments;
      const x = THREE.MathUtils.lerp(this.topAnchor.x, this.bottomAnchor.x, t);
      const y = THREE.MathUtils.lerp(this.topAnchor.y, this.bottomAnchor.y, t);
      const z = THREE.MathUtils.lerp(this.topAnchor.z, this.bottomAnchor.z, t);
      const idx = i * 3;
      this.pos[idx] = x;
      this.pos[idx + 1] = y;
      this.pos[idx + 2] = z;
      this.prevPos[idx] = x;
      this.prevPos[idx + 1] = y;
      this.prevPos[idx + 2] = z;
    }

    this.geometry = this.createTubeGeometry(nodeCount);
    this.positionAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    this.normalAttr = this.geometry.getAttribute('normal') as THREE.BufferAttribute;

    const { map, bumpMap } = this.createThreadTextures();
    const material = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.014,
      metalness: 0.0,
      roughness: 0.92,
    });

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.updateGeometry();
  }

  private createTubeGeometry(nodeCount: number): THREE.BufferGeometry {
    const ringVerts = this.radialSegments + 1;
    const totalVerts = nodeCount * ringVerts;
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices: number[] = [];

    for (let i = 0; i < nodeCount; i++) {
      const v = (i / this.segments) * 14;
      for (let j = 0; j <= this.radialSegments; j++) {
        const u = j / this.radialSegments;
        const uvIdx = (i * ringVerts + j) * 2;
        uvs[uvIdx] = u;
        uvs[uvIdx + 1] = v;
      }
    }

    for (let i = 0; i < this.segments; i++) {
      for (let j = 0; j < this.radialSegments; j++) {
        const a = i * ringVerts + j;
        const b = (i + 1) * ringVerts + j;
        const c = (i + 1) * ringVerts + (j + 1);
        const d = i * ringVerts + (j + 1);
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createThreadTextures(): {
    map: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 128;

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cCtx = colorCanvas.getContext('2d')!;
    cCtx.fillStyle = '#e06818';
    cCtx.fillRect(0, 0, size, size);

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    const step = 16;
    for (let y = -size; y < size * 2; y += step) {
      for (let x = 0; x < size; x += step) {
        cCtx.fillStyle =
          ((x + y) / step) % 2 === 0
            ? 'rgba(255, 165, 90, 0.35)'
            : 'rgba(155, 58, 8, 0.35)';
        cCtx.beginPath();
        cCtx.moveTo(x, y);
        cCtx.lineTo(x + step, y + step);
        cCtx.lineTo(x + step, y + step * 1.6);
        cCtx.lineTo(x, y + step * 0.6);
        cCtx.closePath();
        cCtx.fill();

        bCtx.fillStyle = ((x + y) / step) % 2 === 0 ? '#d8d8d8' : '#3a3a3a';
        bCtx.beginPath();
        bCtx.moveTo(x, y);
        bCtx.lineTo(x + step, y + step);
        bCtx.lineTo(x + step, y + step * 1.5);
        bCtx.lineTo(x, y + step * 0.5);
        bCtx.closePath();
        bCtx.fill();
      }
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;

    return { map, bumpMap };
  }

  public getNodeCount(): number {
    return this.segments + 1;
  }

  public getNodePosition(index: number, out: THREE.Vector3): THREE.Vector3 {
    const idx = index * 3;
    return out.set(this.pos[idx], this.pos[idx + 1], this.pos[idx + 2]);
  }

  public step(rawDt: number, bottomAnchor: THREE.Vector3, isTaut = false): void {
    this.bottomAnchor.copy(bottomAnchor);

    if (isTaut) {
      const nodeCount = this.segments + 1;
      for (let i = 0; i < nodeCount; i++) {
        const t = i / this.segments;
        const idx = i * 3;
        this.prevPos[idx] = this.pos[idx];
        this.prevPos[idx + 1] = this.pos[idx + 1];
        this.prevPos[idx + 2] = this.pos[idx + 2];
        this.pos[idx] = THREE.MathUtils.lerp(this.topAnchor.x, this.bottomAnchor.x, t);
        this.pos[idx + 1] = THREE.MathUtils.lerp(this.topAnchor.y, this.bottomAnchor.y, t);
        this.pos[idx + 2] = THREE.MathUtils.lerp(this.topAnchor.z, this.bottomAnchor.z, t);
      }
      this.accumulator = 0;
      this.updateGeometry();
      return;
    }

    const clampedDt = Math.min(Math.max(rawDt, 0), FabricString.MAX_FRAME_DT);
    this.accumulator += clampedDt;

    while (this.accumulator >= FabricString.FIXED_STEP) {
      this.verletStep(FabricString.FIXED_STEP);
      this.accumulator -= FabricString.FIXED_STEP;
    }

    this.updateGeometry();
  }

  private verletStep(dt: number): void {
    const dtSq = dt * dt;
    const nodeCount = this.segments + 1;
    const lastIdx = this.segments * 3;

    this.pos[0] = this.topAnchor.x;
    this.pos[1] = this.topAnchor.y;
    this.pos[2] = this.topAnchor.z;

    this.pos[lastIdx] = this.bottomAnchor.x;
    this.pos[lastIdx + 1] = this.bottomAnchor.y;
    this.pos[lastIdx + 2] = this.bottomAnchor.z;

    for (let i = 1; i < this.segments; i++) {
      const idx = i * 3;
      const x = this.pos[idx];
      const y = this.pos[idx + 1];
      const z = this.pos[idx + 2];

      const vx = x - this.prevPos[idx];
      const vy = y - this.prevPos[idx + 1];
      const vz = z - this.prevPos[idx + 2];

      this.prevPos[idx] = x;
      this.prevPos[idx + 1] = y;
      this.prevPos[idx + 2] = z;

      this.pos[idx] = x + vx;
      this.pos[idx + 1] = y + vy - this.gravity * dtSq;
      this.pos[idx + 2] = z + vz;
    }

    for (let iter = 0; iter < FabricString.CONSTRAINT_ITERS; iter++) {
      this.pos[0] = this.topAnchor.x;
      this.pos[1] = this.topAnchor.y;
      this.pos[2] = this.topAnchor.z;

      this.pos[lastIdx] = this.bottomAnchor.x;
      this.pos[lastIdx + 1] = this.bottomAnchor.y;
      this.pos[lastIdx + 2] = this.bottomAnchor.z;

      for (let i = 0; i < this.segments; i++) {
        const idxA = i * 3;
        const idxB = (i + 1) * 3;

        const dx = this.pos[idxB] - this.pos[idxA];
        const dy = this.pos[idxB + 1] - this.pos[idxA + 1];
        const dz = this.pos[idxB + 2] - this.pos[idxA + 2];

        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const diff = (dist - this.restLength) / dist;

        const wA = i === 0 ? 0 : 0.5;
        const wB = i + 1 === nodeCount - 1 ? 0 : 0.5;
        const wSum = wA + wB;
        if (wSum === 0) continue;

        const corrA = wA / wSum;
        const corrB = wB / wSum;

        this.pos[idxA] += dx * diff * corrA;
        this.pos[idxA + 1] += dy * diff * corrA;
        this.pos[idxA + 2] += dz * diff * corrA;

        this.pos[idxB] -= dx * diff * corrB;
        this.pos[idxB + 1] -= dy * diff * corrB;
        this.pos[idxB + 2] -= dz * diff * corrB;
      }
    }
  }

  private updateGeometry(): void {
    const nodeCount = this.segments + 1;
    const ringVerts = this.radialSegments + 1;
    const positions = this.positionAttr.array as Float32Array;
    const normals = this.normalAttr.array as Float32Array;

    const tangent = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const refZ = new THREE.Vector3(0, 0, 1);

    for (let i = 0; i < nodeCount; i++) {
      const idx = i * 3;
      const cx = this.pos[idx];
      const cy = this.pos[idx + 1];
      const cz = this.pos[idx + 2];

      if (i === 0) {
        tangent.set(this.pos[3] - cx, this.pos[4] - cy, this.pos[5] - cz);
      } else if (i === nodeCount - 1) {
        tangent.set(cx - this.pos[idx - 3], cy - this.pos[idx - 2], cz - this.pos[idx - 1]);
      } else {
        tangent.set(
          this.pos[idx + 3] - this.pos[idx - 3],
          this.pos[idx + 4] - this.pos[idx - 2],
          this.pos[idx + 5] - this.pos[idx - 1]
        );
      }
      tangent.normalize();

      normal.crossVectors(tangent, refZ).normalize();
      if (normal.lengthSq() < 1e-6) {
        normal.set(1, 0, 0);
      }
      binormal.crossVectors(tangent, normal).normalize();

      for (let j = 0; j <= this.radialSegments; j++) {
        const angle = (j / this.radialSegments) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        const nx = normal.x * cosA + binormal.x * sinA;
        const ny = normal.y * cosA + binormal.y * sinA;
        const nz = normal.z * cosA + binormal.z * sinA;

        const vIdx = (i * ringVerts + j) * 3;
        positions[vIdx] = cx + nx * this.radius;
        positions[vIdx + 1] = cy + ny * this.radius;
        positions[vIdx + 2] = cz + nz * this.radius;

        normals[vIdx] = nx;
        normals[vIdx + 1] = ny;
        normals[vIdx + 2] = nz;
      }
    }

    this.positionAttr.needsUpdate = true;
    this.normalAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    const mat = this.mesh.material as THREE.MeshStandardMaterial;
    mat.map?.dispose();
    mat.bumpMap?.dispose();
    mat.dispose();
  }
}
