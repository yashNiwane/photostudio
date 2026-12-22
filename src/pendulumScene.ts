import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PendulumPhysics } from './pendulumPhysics';
import { FabricString } from './fabricString';

const PIVOT_Y = 12.8; // Far above the top edge of the viewport
const PENDULUM_LENGTH = 14.55;
const GRAVITY = 28.0;
const BOX_SIZE = 0.98;
const BOX_DEPTH = 0.09;
const BOX_CORNER_RADIUS = 0.27;
const BAIL_OFFSET_Y = BOX_SIZE / 2 - 0.01;

export interface SweepPoint {
  x: number;
  y: number;
}

export interface PendulumSceneCallbacks {
  onStringSweep?: (points: SweepPoint[]) => void;
  onLeftTurnaround?: () => void;
  onRightTurnaround?: () => void;
  onCenterCross?: (speedNorm: number, direction: number) => void;
  onGrab?: () => void;
  onRelease?: (angleAbs: number) => void;
}

/**
 * Renders a deeply rounded 3D studio logo tile driven by frictionless pendulum
 * physics, with a flexible black thread dependent on the tile's position.
 */
export class PendulumScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly physics: PendulumPhysics;
  private readonly fabricString: FabricString;
  private readonly callbacks: PendulumSceneCallbacks;

  private readonly bobGroup = new THREE.Group();
  private readonly hitBox: THREE.Mesh;
  private readonly bailAnchor = new THREE.Object3D();
  private readonly bailWorldPos = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly sweepPoints: SweepPoint[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly dragIntersect = new THREE.Vector3();
  private grabOffsetX = 0;
  private grabOffsetY = 0;
  private prevX = 0;
  private prevVx = 0;
  private isHovered = false;
  private baseScale = 1;
  private currentScale = 1;
  private currentPopZ = 0;

  private rafId = 0;
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: PendulumSceneCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    this.camera.position.set(0, 0, 12.5);

    this.setupLighting();

    this.buildLogoTile(this.bobGroup);
    this.bailAnchor.position.set(0, BAIL_OFFSET_Y, 0);
    this.bobGroup.add(this.bailAnchor);
    this.scene.add(this.bobGroup);

    const hitGeo = new THREE.BoxGeometry(BOX_SIZE * 1.5, BOX_SIZE * 1.5, Math.max(BOX_DEPTH * 3.0, 0.5));
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitBox = new THREE.Mesh(hitGeo, hitMat);
    this.bobGroup.add(this.hitBox);

    this.handleResize();

    // Primary frictionless physics for the pendulum square
    const initialAngle = this.computeEdgeStartAngle();
    this.physics = new PendulumPhysics({
      pivotY: PIVOT_Y,
      length: PENDULUM_LENGTH,
      gravity: this.computeResponsiveGravity(),
      initialAngle,
    });

    this.syncBobTransform(true);
    this.bailAnchor.getWorldPosition(this.bailWorldPos);

    // Black thread dependent on the pendulum square's bail position
    const topAnchor = new THREE.Vector3(0, PIVOT_Y, 0);
    const threadLength = topAnchor.distanceTo(this.bailWorldPos);
    this.fabricString = new FabricString({
      segments: 28,
      radius: 0.013,
      gravity: GRAVITY,
      totalLength: threadLength,
      topAnchor,
      bottomAnchor: this.bailWorldPos,
    });
    this.scene.add(this.fabricString.mesh);

    this.bindEvents();
    this.startLoop();
  }

  private setupLighting(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff5eb, 1.35);
    keyLight.position.set(3.5, 5.5, 9);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeef2ff, 0.95);
    rimLight.position.set(-5.5, 3.5, -3.5);
    this.scene.add(rimLight);

    const bottomFill = new THREE.DirectionalLight(0xffffff, 0.45);
    bottomFill.position.set(2, -4, 4);
    this.scene.add(bottomFill);
  }

  private buildLogoTile(group: THREE.Group): void {
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x222226,
      metalness: 0.12,
      roughness: 0.36,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
    });

    const bevelSize = 0.022;
    const innerSize = BOX_SIZE - bevelSize * 2;
    const innerRadius = Math.max(0.1, BOX_CORNER_RADIUS - bevelSize);
    const extrudeDepth = BOX_DEPTH - bevelSize * 2;

    const tileShape = this.createRoundedSquareShape(innerSize, innerSize, innerRadius);
    const boxGeo = new THREE.ExtrudeGeometry(tileShape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelThickness: bevelSize,
      bevelSize,
      bevelSegments: 8,
      curveSegments: 24,
    });
    boxGeo.translate(0, 0, -extrudeDepth / 2);

    const boxMesh = new THREE.Mesh(boxGeo, bodyMat);
    group.add(boxMesh);

    const logoTex = new THREE.TextureLoader().load('/studio-logo.jpg');
    logoTex.colorSpace = THREE.SRGBColorSpace;
    logoTex.anisotropy = 8;

    const faceSize = BOX_SIZE - 0.14;
    const faceRadius = Math.max(0.1, BOX_CORNER_RADIUS - 0.06);
    const faceGeo = this.createRoundedSquareGeometry(faceSize, faceSize, faceRadius);
    const faceMat = new THREE.MeshPhysicalMaterial({
      map: logoTex,
      roughness: 0.48,
      metalness: 0.0,
      clearcoat: 0.18,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.45,
    });

    const faceOffsetZ = BOX_DEPTH / 2 + 0.002;
    const frontLogo = new THREE.Mesh(faceGeo, faceMat);
    frontLogo.position.z = faceOffsetZ;
    group.add(frontLogo);

    const backLogo = new THREE.Mesh(faceGeo, faceMat);
    backLogo.position.z = -faceOffsetZ;
    backLogo.rotation.y = Math.PI;
    group.add(backLogo);

    // Subtle light halo behind the tile so it separates cleanly even over the dark backdrop half
    const haloTex = this.createRadialTexture('rgba(255, 255, 255, 0.28)', 'rgba(255, 255, 255, 0.08)');
    const haloGeo = new THREE.PlaneGeometry(BOX_SIZE * 2.05, BOX_SIZE * 2.05);
    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.set(0, 0, -BOX_DEPTH / 2 - 0.035);
    group.add(haloMesh);
  }

  private createRadialTexture(innerColor: string, midColor: string): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.12,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.55, midColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }

  private createRoundedSquareShape(width: number, height: number, radius: number): THREE.Shape {
    const hw = width / 2;
    const hh = height / 2;
    const r = Math.min(radius, hw, hh);

    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    return shape;
  }

  private createRoundedSquareGeometry(
    width: number,
    height: number,
    radius: number
  ): THREE.ShapeGeometry {
    const hw = width / 2;
    const hh = height / 2;
    const shape = this.createRoundedSquareShape(width, height, radius);

    const geo = new THREE.ShapeGeometry(shape, 24);
    const pos = geo.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + hw) / width;
      uvs[i * 2 + 1] = (pos.getY(i) + hh) / height;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
  }

  private computeEdgeStartAngle(): number {
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const halfVisibleHeight = Math.tan(vFovRad / 2) * this.camera.position.z;
    const halfVisibleWidth = halfVisibleHeight * this.camera.aspect;

    const edgeMargin = this.camera.aspect < 1 ? BOX_SIZE * 0.25 : BOX_SIZE * 0.95;
    const targetX = Math.min(
      Math.max(1.0, halfVisibleWidth - edgeMargin),
      PENDULUM_LENGTH * 0.78
    );
    return Math.asin(targetX / PENDULUM_LENGTH);
  }

  private syncBobTransform(immediate = false): void {
    const interactiveScale = this.physics.isGrabbed ? 1.07 : this.isHovered ? 1.04 : 1.0;
    const targetScale = this.baseScale * interactiveScale;
    const targetPopZ = this.physics.isGrabbed ? 0.16 : this.isHovered ? 0.08 : 0.0;

    if (immediate) {
      this.currentScale = targetScale;
      this.currentPopZ = targetPopZ;
    } else {
      this.currentScale = THREE.MathUtils.lerp(this.currentScale, targetScale, 0.16);
      this.currentPopZ = THREE.MathUtils.lerp(this.currentPopZ, targetPopZ, 0.16);
    }

    this.bobGroup.position.set(this.physics.x, this.physics.y, this.currentPopZ);
    this.bobGroup.scale.setScalar(this.currentScale);

    const theta = this.physics.angle;
    const targetRotZ = this.physics.isTaut ? theta : theta * 0.25;
    const targetRotY = Math.sin(theta) * 0.09;
    const targetRotX = Math.cos(theta) * 0.02;

    if (immediate || this.physics.isTaut) {
      this.bobGroup.rotation.z = targetRotZ;
      this.bobGroup.rotation.y = targetRotY;
      this.bobGroup.rotation.x = targetRotX;
    } else {
      this.bobGroup.rotation.z = THREE.MathUtils.lerp(this.bobGroup.rotation.z, targetRotZ, 0.14);
      this.bobGroup.rotation.y = THREE.MathUtils.lerp(this.bobGroup.rotation.y, targetRotY, 0.14);
      this.bobGroup.rotation.x = THREE.MathUtils.lerp(this.bobGroup.rotation.x, targetRotX, 0.14);
    }

    this.bobGroup.updateMatrixWorld(true);
  }

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private isPointerOverPendulum(e: PointerEvent): boolean {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects([this.hitBox, this.fabricString.mesh], false);
    return hits.length > 0;
  }

  private pointerToWorld(e: PointerEvent): THREE.Vector3 | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragIntersect)) {
      return null;
    }
    return this.dragIntersect;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (!this.isPointerOverPendulum(e)) {
      return;
    }

    this.canvas.setPointerCapture(e.pointerId);
    this.physics.grab();
    this.callbacks.onGrab?.();

    const worldPt = this.pointerToWorld(e);
    if (worldPt) {
      this.grabOffsetX = this.physics.x - worldPt.x;
      this.grabOffsetY = this.physics.y - worldPt.y;
    } else {
      this.grabOffsetX = 0;
      this.grabOffsetY = 0;
    }

    this.canvas.style.cursor = 'grabbing';
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (this.physics.isGrabbed) {
      const worldPt = this.pointerToWorld(e);
      if (worldPt) {
        this.physics.dragTo(worldPt.x + this.grabOffsetX, worldPt.y + this.grabOffsetY);
        this.syncBobTransform();
      }
      return;
    }

    this.isHovered = this.isPointerOverPendulum(e);
    this.canvas.style.cursor = this.isHovered ? 'grab' : 'default';
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.physics.isGrabbed) {
      return;
    }

    if (this.canvas.hasPointerCapture(e.pointerId)) {
      this.canvas.releasePointerCapture(e.pointerId);
    }
    this.physics.release();
    this.callbacks.onRelease?.(Math.abs(this.physics.angle));
    this.isHovered = this.isPointerOverPendulum(e);
    this.canvas.style.cursor = this.isHovered ? 'grab' : 'default';
  };

  private computeResponsiveGravity(): number {
    if (this.camera.aspect >= 1) {
      return GRAVITY;
    }
    // Scale gravity up on narrow/portrait screens so smaller swing arcs still feel snappy
    return GRAVITY * Math.min(2.2, 1 / Math.max(0.45, this.camera.aspect));
  }

  private readonly handleResize = (): void => {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    const aspect = width / height;

    this.camera.aspect = aspect;
    this.baseScale = width <= 640 ? 1.38 : 1.0;
    // Pull camera back slightly on narrow/portrait viewports so the 3D tile and swing stay proportional
    this.camera.position.z = aspect < 1 ? 12.5 / Math.max(0.58, aspect * 0.95) : 12.5;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.physics?.setGravity(this.computeResponsiveGravity());
  };

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('resize', this.handleResize);
  }

  private emitSweepState(): void {
    const nodeCount = this.fabricString.getNodeCount();
    this.sweepPoints.length = 0;

    let prevX = 50;
    let prevY = -100;
    let lastX = 50;
    let lastY = -100;
    let chordX = 50;
    let chordY = -100;
    const chordIndex = Math.max(0, nodeCount - 5);

    for (let i = 0; i < nodeCount; i++) {
      this.fabricString.getNodePosition(i, this.projVec).project(this.camera);
      const x = (this.projVec.x * 0.5 + 0.5) * 100;
      const y = (-this.projVec.y * 0.5 + 0.5) * 100;

      if (i === chordIndex) {
        chordX = x;
        chordY = y;
      }

      if (i > 0 && prevY <= 0 && y > 0) {
        const t = (0 - prevY) / Math.max(1e-5, y - prevY);
        this.sweepPoints.push({ x: prevX + (x - prevX) * t, y: 0 });
      }

      if (y > 0 && y < 100) {
        this.sweepPoints.push({ x, y });
      }

      if (i > 0 && prevY < 100 && y >= 100) {
        const t = (100 - prevY) / Math.max(1e-5, y - prevY);
        this.sweepPoints.push({ x: prevX + (x - prevX) * t, y: 100 });
      }

      prevX = x;
      prevY = y;
      lastX = x;
      lastY = y;
    }

    if (lastY < 100) {
      const chordDy = Math.max(1e-4, lastY - chordY);
      const t = (100 - lastY) / chordDy;
      const bottomX = lastX + (lastX - chordX) * t;
      this.sweepPoints.push({ x: bottomX, y: 100 });
    }

    this.callbacks.onStringSweep?.(this.sweepPoints);

    const crossedCenter =
      !this.physics.isGrabbed &&
      ((this.prevX < 0 && this.physics.x >= 0) || (this.prevX > 0 && this.physics.x <= 0));
    if (crossedCenter && Math.abs(this.physics.vx) > 1.2) {
      const speedNorm = Math.min(1, Math.abs(this.physics.vx) / 14);
      this.callbacks.onCenterCross?.(speedNorm, this.physics.vx >= 0 ? 1 : -1);
    }

    if (this.prevVx < 0 && this.physics.vx >= 0 && this.physics.x < -1.0) {
      this.callbacks.onLeftTurnaround?.();
    }
    if (this.prevVx > 0 && this.physics.vx <= 0 && this.physics.x > 1.0) {
      this.callbacks.onRightTurnaround?.();
    }
    this.prevX = this.physics.x;
    this.prevVx = this.physics.vx;
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = (now - this.lastTime) / 1000;
      this.lastTime = now;

      this.physics.step(dt);
      this.syncBobTransform();

      this.bailAnchor.getWorldPosition(this.bailWorldPos);
      this.fabricString.step(dt, this.bailWorldPos, this.physics.isTaut);
      this.emitSweepState();

      this.renderer.render(this.scene, this.camera);

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('resize', this.handleResize);
    this.fabricString.dispose();
    this.renderer.dispose();
  }
}
