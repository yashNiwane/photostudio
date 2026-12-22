export interface PendulumConfig {
  /** World Y coordinate of the top string anchor */
  pivotY: number;
  /** Maximum thread length in world units */
  length: number;
  /** Gravitational acceleration in world units / s^2 */
  gravity: number;
  /** Starting angle in radians (non-zero so it has initial potential energy & momentum) */
  initialAngle: number;
}

/**
 * Primary physics solver for the pendulum square:
 * - Frictionless, energy-conserving RK4 pendulum motion when the thread is taut
 * - Free 2D dragging anywhere within the thread's reach
 * - Free-fall under gravity when released with slack thread until it catches taut
 */
export class PendulumPhysics {
  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public angle: number;
  public angularVelocity = 0;
  public isGrabbed = false;
  public isTaut = true;

  private readonly pivotY: number;
  private readonly length: number;
  private gravity: number;
  private accumulator = 0;

  private static readonly FIXED_STEP = 1 / 240;
  private static readonly MAX_FRAME_DT = 0.05;
  private static readonly TAUT_EPS = 1e-4;

  constructor(config: PendulumConfig) {
    this.pivotY = config.pivotY;
    this.length = config.length;
    this.gravity = config.gravity;
    this.angle = config.initialAngle;

    this.x = this.length * Math.sin(this.angle);
    this.y = this.pivotY - this.length * Math.cos(this.angle);
  }

  public setGravity(gravity: number): void {
    this.gravity = gravity;
  }

  private acceleration(theta: number): number {
    return -(this.gravity / this.length) * Math.sin(theta);
  }

  private rk4PendulumStep(dt: number): void {
    const theta0 = this.angle;
    const omega0 = this.angularVelocity;

    const k1Theta = omega0;
    const k1Omega = this.acceleration(theta0);

    const k2Theta = omega0 + 0.5 * dt * k1Omega;
    const k2Omega = this.acceleration(theta0 + 0.5 * dt * k1Theta);

    const k3Theta = omega0 + 0.5 * dt * k2Omega;
    const k3Omega = this.acceleration(theta0 + 0.5 * dt * k2Theta);

    const k4Theta = omega0 + dt * k3Omega;
    const k4Omega = this.acceleration(theta0 + dt * k3Theta);

    this.angle = theta0 + (dt / 6) * (k1Theta + 2 * k2Theta + 2 * k3Theta + k4Theta);
    this.angularVelocity = omega0 + (dt / 6) * (k1Omega + 2 * k2Omega + 2 * k3Omega + k4Omega);

    this.x = this.length * Math.sin(this.angle);
    this.y = this.pivotY - this.length * Math.cos(this.angle);

    const speed = this.angularVelocity * this.length;
    this.vx = speed * Math.cos(this.angle);
    this.vy = speed * Math.sin(this.angle);
  }

  private freeFallStep(dt: number): void {
    this.vy -= this.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    const dx = this.x;
    const dy = this.pivotY - this.y;
    const dist = Math.hypot(dx, dy);

    this.angle = Math.atan2(dx, Math.max(0.001, dy));

    if (dist >= this.length - PendulumPhysics.TAUT_EPS) {
      this.x = this.length * Math.sin(this.angle);
      this.y = this.pivotY - this.length * Math.cos(this.angle);

      const tangentX = Math.cos(this.angle);
      const tangentY = Math.sin(this.angle);
      const tangentialVel = this.vx * tangentX + this.vy * tangentY;

      this.angularVelocity = tangentialVel / this.length;
      this.vx = tangentialVel * tangentX;
      this.vy = tangentialVel * tangentY;
      this.isTaut = true;
    }
  }

  public step(rawDt: number): void {
    if (this.isGrabbed) {
      return;
    }

    const clampedDt = Math.min(Math.max(rawDt, 0), PendulumPhysics.MAX_FRAME_DT);
    this.accumulator += clampedDt;

    while (this.accumulator >= PendulumPhysics.FIXED_STEP) {
      if (this.isTaut) {
        const radialTension =
          this.length * this.angularVelocity * this.angularVelocity +
          this.gravity * Math.cos(this.angle);
        if (radialTension < 0) {
          this.isTaut = false;
          this.freeFallStep(PendulumPhysics.FIXED_STEP);
        } else {
          this.rk4PendulumStep(PendulumPhysics.FIXED_STEP);
        }
      } else {
        this.freeFallStep(PendulumPhysics.FIXED_STEP);
      }
      this.accumulator -= PendulumPhysics.FIXED_STEP;
    }
  }

  /** Immediately stops the pendulum square wherever the user touched it */
  public grab(): void {
    this.isGrabbed = true;
    this.vx = 0;
    this.vy = 0;
    this.angularVelocity = 0;
    this.accumulator = 0;
  }

  /** Moves the pendulum square freely anywhere within the thread's reach */
  public dragTo(targetX: number, targetY: number): void {
    if (!this.isGrabbed) {
      return;
    }

    const dx = targetX;
    const dy = this.pivotY - targetY;
    const dist = Math.hypot(dx, dy);

    if (dist > this.length) {
      const scale = this.length / dist;
      this.x = dx * scale;
      this.y = this.pivotY - dy * scale;
      this.isTaut = true;
    } else {
      this.x = targetX;
      this.y = targetY;
      this.isTaut = dist >= this.length - PendulumPhysics.TAUT_EPS;
    }

    this.angle = Math.atan2(this.x, Math.max(0.001, this.pivotY - this.y));
    this.vx = 0;
    this.vy = 0;
    this.angularVelocity = 0;
  }

  /** Releases the pendulum square from its current position */
  public release(): void {
    this.isGrabbed = false;
    this.vx = 0;
    this.vy = 0;
    this.angularVelocity = 0;
    this.accumulator = 0;

    const dist = Math.hypot(this.x, this.pivotY - this.y);
    this.isTaut = dist >= this.length - PendulumPhysics.TAUT_EPS;
  }
}
