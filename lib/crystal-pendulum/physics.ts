import { DEFAULT_RIG_CONFIG } from './geometry';

const CHAIN_SEGMENTS = 58;
const BAIL_NODE = 59;
const SUBSTEP_DT = 1 / 480;
const MAX_SUBSTEPS = 32;
const SOLVER_ITERS = 10;
const BISECT_ITERS = 10;
const RIG_SOLVE_ITERS = 80;
const DEFAULT_GRAVITY = 8.2;
const DRAG_HALFLIFE = 8;
const FAST_SPEED_THRESHOLD = 4.5;
const FAST_DRAG_FACTOR = 0.5;
const DRY_FRICTION = 0.014;
const BOUNCE_THRESHOLD = 0.3;
const HOLD_SPRING_FAST = 32;
const HOLD_SPRING_CALM = 3.2;
const MAX_THROW_SPEED = 8.8;
const MAX_HOLD_SPEED = 12;
const MAX_LINK_VEL = 22;
const MIN_ROD_COMPRESS = 0.92;
const RUB_TANGENT = 0.06;
const BEND_RADIUS = 0.032;
const BEND_STIFFNESS = 0.3;
const HANG_CURVE = 0.3;
const SLACK_JITTER = 1e-6;
const SLACK_RANGE = 0.12;
const COLLAR_Y_MIN = 0.2;
const COLLAR_Y_MAX = 0.246;
const MAX_PLANES = 64;
const VIEW_WALL_SPRING = 130;
const LOOP_APEX_GRAVITY = -5;
const LOOP_SLACK_TOL = 0.03;
const LOOP_MIN_SPEED = 4.6;
const VIEW_DAMP = 5;
const WALL_Z_MIN = 0.012;
const WALL_Z_MAX = 1.3;
const Z_SPRING = 1.6;
const AWAKE_VEL_EPS = 0.004;
const AWAKE_NODE_EPS = 0.012;
const AWAKE_POS_EPS = 0.0035;
const SLEEP_DELAY = 0.6;

const BALL_RADIUS = DEFAULT_RIG_CONFIG.radius;
const ARM_LENGTH = DEFAULT_RIG_CONFIG.arm;
const PIVOT_X = DEFAULT_RIG_CONFIG.pivotX;

const BASE_DRAG = Math.exp((-Math.LN2 / DRAG_HALFLIFE) * SUBSTEP_DT);
const LINK_DAMP = Math.exp(-1.8 * SUBSTEP_DT);
const HANG_RELAX = 1 - Math.exp(-5 * SUBSTEP_DT);
const Z_ALIGN_RATE = 1 - Math.exp(-26 * SUBSTEP_DT);
const VEL_SMOOTH_RATE = 1 - Math.exp(-45 * SUBSTEP_DT);

export interface CollisionBody {
  planes: Float32Array;
  count: number;
  bound: number;
  cap: number;
}

function effectiveBailDistance(
  dx: number,
  dy: number,
  dz: number,
  ax: number,
  ay: number,
  az: number
): number {
  const bx = dx - ax * ARM_LENGTH;
  const by = dy - ay * ARM_LENGTH;
  const bz = dz - az * ARM_LENGTH;
  const dist = Math.hypot(bx, by, bz) || 1;
  const bendProj = -(bx * ax + by * ay + bz * az) / dist;
  return bendProj > 0 ? dist + HANG_CURVE * bendProj * bendProj : dist;
}

/**
 * Cubic Catmull-Rom position interpolation (`Cn` from Codevember 018).
 */
export function catmullRomPoint(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  return (
    0.5 *
    (2 * p1 +
      (p2 -
        p0 +
        (2 * p0 - 5 * p1 + 4 * p2 - p3 + (3 * p1 - 3 * p2 + p3 - p0) * t) *
          t) *
        t)
  );
}

/**
 * Cubic Catmull-Rom first derivative / tangent (`wn` from Codevember 018).
 */
export function catmullRomTangent(
  p0: number,
  p1: number,
  p2: number,
  p3: number,
  t: number
): number {
  return (
    0.5 *
    (p2 -
      p0 +
      (2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) +
        3 * (3 * p1 - 3 * p2 + p3 - p0) * t) *
        t)
  );
}

const LINK_TWIST_ANGLES = [Math.PI * 0.14, Math.PI * 0.64];

/**
 * Populates a `Float32Array(linkCount * 16)` with parallel-transported Catmull-Rom
 * 4x4 instance matrices for the alternating silver chain links (`string()` from Codevember 018).
 */
export function computeChainLinkMatrices(
  chainNodes: Float32Array,
  instanceMatrices: Float32Array,
  linkCount: number,
  linkWidth: number
): void {
  let nx = 0;
  let ny = 0;
  let nz = 1;

  for (let i = 0; i < linkCount; i++) {
    const s = (CHAIN_SEGMENTS * (i + 0.5)) / linkCount;
    const segIdx = Math.min(57, s | 0);
    const frac = s - segIdx;
    const i0 = Math.max(0, segIdx - 1) * 3;
    const i1 = segIdx * 3;
    const i2 = i1 + 3;
    const i3 = Math.min(58, segIdx + 2) * 3;

    const px = catmullRomPoint(
      chainNodes[i0],
      chainNodes[i1],
      chainNodes[i2],
      chainNodes[i3],
      frac
    );
    const py = catmullRomPoint(
      chainNodes[i0 + 1],
      chainNodes[i1 + 1],
      chainNodes[i2 + 1],
      chainNodes[i3 + 1],
      frac
    );
    const pz = catmullRomPoint(
      chainNodes[i0 + 2],
      chainNodes[i1 + 2],
      chainNodes[i2 + 2],
      chainNodes[i3 + 2],
      frac
    );

    let tx = catmullRomTangent(
      chainNodes[i0],
      chainNodes[i1],
      chainNodes[i2],
      chainNodes[i3],
      frac
    );
    let ty = catmullRomTangent(
      chainNodes[i0 + 1],
      chainNodes[i1 + 1],
      chainNodes[i2 + 1],
      chainNodes[i3 + 1],
      frac
    );
    let tz = catmullRomTangent(
      chainNodes[i0 + 2],
      chainNodes[i1 + 2],
      chainNodes[i2 + 2],
      chainNodes[i3 + 2],
      frac
    );
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    const dotNT = nx * tx + ny * ty + nz * tz;
    nx -= tx * dotNT;
    ny -= ty * dotNT;
    nz -= tz * dotNT;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    const angle = i & 1 ? LINK_TWIST_ANGLES[1] : LINK_TWIST_ANGLES[0];
    const cosA = Math.cos(angle) * linkWidth;
    const sinA = Math.sin(angle) * linkWidth;
    const base = i * 16;

    instanceMatrices[base] = bx * cosA + nx * sinA;
    instanceMatrices[base + 1] = by * cosA + ny * sinA;
    instanceMatrices[base + 2] = bz * cosA + nz * sinA;
    instanceMatrices[base + 3] = 0;

    instanceMatrices[base + 4] = tx * linkWidth;
    instanceMatrices[base + 5] = ty * linkWidth;
    instanceMatrices[base + 6] = tz * linkWidth;
    instanceMatrices[base + 7] = 0;

    instanceMatrices[base + 8] = nx * cosA - bx * sinA;
    instanceMatrices[base + 9] = ny * cosA - by * sinA;
    instanceMatrices[base + 10] = nz * cosA - bz * sinA;
    instanceMatrices[base + 11] = 0;

    instanceMatrices[base + 12] = px;
    instanceMatrices[base + 13] = py;
    instanceMatrices[base + 14] = pz;
    instanceMatrices[base + 15] = 1;
  }
}

/**
 * 480Hz Fixed-Timestep Verlet / XPBD Slack Chain & Rigid Polyhedron Collision Engine (`tt` class in Codevember 018).
 */
export class VerletChainPhysics {
  body: CollisionBody;
  /** Current positions of 60 nodes (0..57 chain links, 58 bail attachment, 59 crystal center) */
  readonly p = new Float32Array(180);
  /** Interpolated output positions for rendering */
  readonly out = new Float32Array(180);
  /** Previous substep positions for Verlet velocity */
  readonly q = new Float32Array(180);
  readonly d = new Float32Array(180);
  /** Crystal ball linear velocity [vx, vy, vz] */
  readonly v = new Float32Array(3);
  /** Crystal symmetry axis unit vector [ax, ay, az] */
  readonly axis = new Float32Array([0, 1, 0]);

  pivotY = 1;
  seg = 0.03;
  sag = 0;
  acc = 0;
  still = 0;
  gravity = DEFAULT_GRAVITY;

  private normal = new Float32Array(180);
  private hit = new Uint8Array(60);
  private da = new Float32Array(MAX_PLANES);
  private db = new Float32Array(MAX_PLANES);
  readonly frame = new Float32Array(9);
  private was = new Float32Array(9);

  yaw = 0;
  length = 0;
  held = false;
  calm = false;
  thick = 0.009;
  readonly target = new Float32Array(3);
  readonly view = new Float32Array([1e3, 1e3]);

  constructor(body: CollisionBody) {
    this.body = body;
  }

  setBody(body: CollisionBody): void {
    this.body = body;
    this.still = 0;
  }

  rig(pivotY: number, length: number): void {
    const scale = this.length ? length / this.length : 0;
    const ballZ = DEFAULT_RIG_CONFIG.ballZ;
    const seg = (length - ARM_LENGTH) / CHAIN_SEGMENTS;

    for (let i = 0; i < 60; i++) {
      const idx = i * 3;
      if (scale) {
        this.p[idx] = PIVOT_X + (this.p[idx] - PIVOT_X) * scale;
        this.p[idx + 1] = pivotY + (this.p[idx + 1] - this.pivotY) * scale;
      } else {
        this.p[idx] = PIVOT_X;
        this.p[idx + 1] = pivotY - (i < BAIL_NODE ? i * seg : length);
        this.p[idx + 2] = ballZ;
      }
    }

    this.pivotY = pivotY;
    this.length = length;
    this.seg = seg;

    const bendAngle = Math.asin(Math.min(0.95, seg / (2 * BEND_RADIUS)));
    this.sag = seg * Math.sin(bendAngle);
    this.hang(0);
    this.face();
    this.was.set(this.frame);
    this.solve(scale ? RIG_SOLVE_ITERS : 0);
    this.q.set(this.p);
    this.out.set(this.p);

    if (scale) {
      for (let c = 0; c < 3; c++) {
        this.target[c] = this.p[177 + c];
      }
    }
    this.still = 0;
  }

  tilt(angleRad: number): void {
    for (let i = 0; i < 60; i++) {
      const idx = i * 3;
      const dist = i < BAIL_NODE ? i * this.seg : this.length;
      this.p[idx] = PIVOT_X + Math.sin(angleRad) * dist;
      this.p[idx + 1] = this.pivotY - Math.cos(angleRad) * dist;
      this.p[idx + 2] = DEFAULT_RIG_CONFIG.ballZ;
    }
    this.axis[0] = -Math.sin(angleRad);
    this.axis[1] = Math.cos(angleRad);
    this.axis[2] = 0;
    this.face();
    this.was.set(this.frame);
    this.q.set(this.p);
    this.out.set(this.p);
    this.v.fill(0);
    this.still = 0;
  }

  aim(x: number, y: number, z: number): void {
    this.target[0] = x;
    this.target[1] = y;
    this.target[2] = z;
    this.still = 0;
  }

  push(vx: number, vy: number, vz: number): void {
    this.v[0] += vx;
    this.v[1] += vy;
    this.v[2] += vz;
    this.cap();
    this.still = 0;
  }

  throw(vx: number, vy: number): void {
    const v = this.v;
    if (Math.hypot(vx, vy) > Math.hypot(v[0], v[1])) {
      v[0] = vx;
      v[1] = vy;
    }
    this.cap();
    this.still = 0;
  }

  private cap(): void {
    const v = this.v;
    const speed = Math.hypot(v[0], v[1], v[2]);
    if (speed <= MAX_THROW_SPEED) return;
    const scale = MAX_THROW_SPEED / speed;
    v[0] *= scale;
    v[1] *= scale;
    v[2] *= scale;
  }

  advance(dt: number, targetYaw: number): boolean {
    this.acc += dt;
    let steps = 0;
    const yawStep =
      ((targetYaw - this.yaw) * SUBSTEP_DT) / Math.max(dt, SUBSTEP_DT);

    while (this.acc >= SUBSTEP_DT && steps < MAX_SUBSTEPS) {
      this.yaw += yawStep;
      this.ball();
      this.links();
      this.acc -= SUBSTEP_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS) {
      this.acc = 0;
    }

    const alpha = this.acc / SUBSTEP_DT;
    const { p, q, out } = this;
    for (let i = 0; i < out.length; i++) {
      out[i] = q[i] + (p[i] - q[i]) * alpha;
    }
    return this.awake(dt);
  }

  private awake(dt: number): boolean {
    const { p, q, v } = this;
    let active =
      Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) > AWAKE_VEL_EPS;
    const nodeEps = AWAKE_NODE_EPS * SUBSTEP_DT;

    for (let i = 0; i < p.length && !active; i++) {
      active = Math.abs(p[i] - q[i]) > nodeEps;
    }
    if (!active && !this.held) {
      active =
        Math.hypot(p[177] - PIVOT_X, p[178] - (this.pivotY - this.length)) >
        AWAKE_POS_EPS;
    }
    this.still = active ? 0 : this.still + dt;
    return this.still < SLEEP_DELAY;
  }

  private ball(): void {
    const { p, q, v, target } = this;
    const dt = SUBSTEP_DT;
    q[177] = p[177];
    q[178] = p[178];
    q[179] = p[179];

    const len = this.length;
    const pivotY = this.pivotY;
    const ballZ = DEFAULT_RIG_CONFIG.ballZ;

    if (this.held) {
      let dx = target[0] - PIVOT_X;
      let dy = target[1] - pivotY;
      let dz = target[2] - ballZ;
      const dist = Math.hypot(dx, dy, dz);
      const clampScale = dist > len ? len / dist : 1;
      dx = PIVOT_X + dx * clampScale;
      dy = pivotY + dy * clampScale;
      dz = Math.max(ballZ + dz * clampScale, BALL_RADIUS + WALL_Z_MIN);

      const spring = this.calm ? HOLD_SPRING_CALM : HOLD_SPRING_FAST;
      const decay = Math.exp(-spring * dt);
      this.follow(0, dx, spring, decay);
      this.follow(1, dy, spring, decay);
      this.follow(2, dz, spring, decay);

      const speed = Math.hypot(v[0], v[1], v[2]);
      if (speed > MAX_HOLD_SPEED) {
        for (let c = 0; c < 3; c++) {
          v[c] *= MAX_HOLD_SPEED / speed;
          p[177 + c] = q[177 + c] + v[c] * dt;
        }
      }
    } else {
      v[2] -= (p[179] - ballZ) * Z_SPRING * dt;
      const overX = Math.abs(p[177]) - this.view[0];
      const overY = p[178] - this.view[1];
      const isLooping = this.loops();

      v[1] -= (isLooping && overY > 0 ? LOOP_APEX_GRAVITY : this.gravity) * dt;

      if (!isLooping && (overX > 0 || overY > 0)) {
        if (overX > 0) {
          v[0] -= Math.sign(p[177]) * overX * VIEW_WALL_SPRING * dt;
        }
        if (overY > 0) {
          v[1] -= overY * VIEW_WALL_SPRING * dt;
        }
        v[0] *= 1 - VIEW_DAMP * dt;
        v[1] *= 1 - VIEW_DAMP * dt;
      }

      const speed = Math.hypot(v[0], v[1], v[2]);
      const drag =
        BASE_DRAG *
        (speed > FAST_SPEED_THRESHOLD
          ? 1 - FAST_DRAG_FACTOR * (speed / FAST_SPEED_THRESHOLD - 1) * dt
          : 1) *
        (speed > DRY_FRICTION * dt ? 1 - (DRY_FRICTION * dt) / speed : 0);

      for (let c = 0; c < 3; c++) {
        v[c] *= drag;
        p[177 + c] += v[c] * dt;
      }
    }

    const rx = p[177] - PIVOT_X;
    const ry = p[178] - pivotY;
    const rz = p[179] - ballZ;
    const rDist = Math.hypot(rx, ry, rz);

    if (rDist > len) {
      const nx = rx / rDist;
      const ny = ry / rDist;
      const nz = rz / rDist;
      p[177] = PIVOT_X + nx * len;
      p[178] = pivotY + ny * len;
      p[179] = ballZ + nz * len;

      const radialVel = v[0] * nx + v[1] * ny + v[2] * nz;
      if (radialVel > 0) {
        const restitution =
          radialVel > BOUNCE_THRESHOLD && !this.held ? 1.34 : 1;
        v[0] -= nx * radialVel * restitution;
        v[1] -= ny * radialVel * restitution;
        v[2] -= nz * radialVel * restitution;
      }
    }

    const minZ = BALL_RADIUS + WALL_Z_MIN;
    if (p[179] < minZ) {
      p[179] = minZ;
      if (v[2] < 0) v[2] *= -0.35;
    } else if (p[179] > WALL_Z_MAX) {
      p[179] = WALL_Z_MAX;
      if (v[2] > 0) v[2] *= -0.35;
    }
  }

  loops(): boolean {
    const { p, v } = this;
    if (
      Math.hypot(
        p[177] - PIVOT_X,
        p[178] - this.pivotY,
        p[179] - DEFAULT_RIG_CONFIG.ballZ
      ) <
      this.length - LOOP_SLACK_TOL
    ) {
      return false;
    }
    const topY = Math.max(p[178], this.view[1]);
    const potentialEnergy = 2 * this.gravity * (topY - p[178]);
    return (
      v[0] * v[0] + v[1] * v[1] >
      potentialEnergy + LOOP_MIN_SPEED * LOOP_MIN_SPEED
    );
  }

  private follow(
    axisIdx: number,
    targetVal: number,
    omega: number,
    decay: number
  ): void {
    const idx = 177 + axisIdx;
    const err = this.p[idx] - targetVal;
    const k = this.v[axisIdx] + omega * err;
    this.p[idx] = targetVal + (err + k * SUBSTEP_DT) * decay;
    this.v[axisIdx] = (this.v[axisIdx] - omega * k * SUBSTEP_DT) * decay;
  }

  private links(): void {
    const { p, q, d } = this;
    const maxStep = MAX_LINK_VEL * SUBSTEP_DT;
    const stepGravity = this.gravity * SUBSTEP_DT * SUBSTEP_DT;

    for (let i = 3; i < 177; i++) {
      const delta = (p[i] - q[i]) * LINK_DAMP;
      d[i] =
        delta > maxStep
          ? maxStep
          : delta < -0.04583333333333333
            ? -0.04583333333333333
            : delta;
    }

    for (let c = 0; c < 3; c++) {
      d[c] = 0;
      d[177 + c] = p[177 + c] - q[177 + c];
    }

    for (let i = 3; i < 177; i++) {
      const avgDelta = (d[i - 3] + d[i + 3]) * 0.5;
      q[i] = p[i];
      p[i] +=
        d[i] +
        (avgDelta - d[i]) * VEL_SMOOTH_RATE -
        (i % 3 === 1 ? stepGravity : 0);
    }

    const slack =
      this.length -
      Math.hypot(
        p[177] - PIVOT_X,
        p[178] - this.pivotY,
        p[179] - DEFAULT_RIG_CONFIG.ballZ
      );
    const zPull = Z_ALIGN_RATE * Math.max(0, 1 - slack / SLACK_RANGE);
    const jitter = slack > SLACK_JITTER ? SLACK_JITTER : 0;

    for (let i = 1; i < CHAIN_SEGMENTS; i++) {
      const zIdx = i * 3 + 2;
      const frac = i / CHAIN_SEGMENTS;
      p[zIdx - 2] += jitter * Math.sin(i * 0.37 + 1);
      p[zIdx] += jitter * Math.sin(i * 0.23);
      p[zIdx] +=
        (DEFAULT_RIG_CONFIG.ballZ +
          (p[176] - DEFAULT_RIG_CONFIG.ballZ) * frac -
          p[zIdx]) *
        zPull;
    }

    this.hang(HANG_RELAX);
    this.face();
    this.hit.fill(0);
    this.solve(SOLVER_ITERS);
    this.rub();
  }

  private hang(relax: number): void {
    const { p, axis } = this;
    axis[0] -= axis[0] * relax;
    axis[1] += (1 - axis[1]) * relax;
    axis[2] -= axis[2] * relax;
    const len = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    for (let c = 0; c < 3; c++) axis[c] /= len;

    const dx = PIVOT_X - p[177];
    const dy = this.pivotY - p[178];
    const dz = DEFAULT_RIG_CONFIG.ballZ - p[179];
    const dist = Math.hypot(dx, dy, dz) || 1;
    const maxChainLen = CHAIN_SEGMENTS * this.seg;

    if (
      effectiveBailDistance(dx, dy, dz, axis[0], axis[1], axis[2]) > maxChainLen
    ) {
      let lo = 0;
      let hi = 1;
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let iter = 0; iter <= BISECT_ITERS; iter++) {
        const mid = iter === BISECT_ITERS ? hi : (lo + hi) / 2;
        ax = axis[0] + (dx / dist - axis[0]) * mid;
        ay = axis[1] + (dy / dist - axis[1]) * mid;
        az = axis[2] + (dz / dist - axis[2]) * mid;
        const aLen = Math.hypot(ax, ay, az) || 1;
        ax /= aLen;
        ay /= aLen;
        az /= aLen;
        if (effectiveBailDistance(dx, dy, dz, ax, ay, az) > maxChainLen) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      axis[0] = ax;
      axis[1] = ay;
      axis[2] = az;
    }

    p[174] = p[177] + axis[0] * ARM_LENGTH;
    p[175] = p[178] + axis[1] * ARM_LENGTH;
    p[176] = p[179] + axis[2] * ARM_LENGTH;
  }

  private face(): void {
    const { axis, frame, was } = this;
    was.set(frame);
    let rx = axis[1];
    let ry = -axis[0];
    const rLen = Math.hypot(rx, ry);
    if (rLen < 1e-4) {
      rx = 1;
      ry = 0;
    } else {
      rx /= rLen;
      ry /= rLen;
    }

    const bx = ry * axis[2];
    const by = -rx * axis[2];
    const bz = rx * axis[1] - ry * axis[0];
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);

    frame[0] = rx * cosY - bx * sinY;
    frame[1] = ry * cosY - by * sinY;
    frame[2] = -bz * sinY;
    frame[3] = axis[0];
    frame[4] = axis[1];
    frame[5] = axis[2];
    frame[6] = rx * sinY + bx * cosY;
    frame[7] = ry * sinY + by * cosY;
    frame[8] = bz * cosY;
  }

  private solve(iterations: number): void {
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < 57; i++) {
        this.bend(i);
      }
      if (iter & 1) {
        for (let i = 57; i >= 0; i--) {
          this.rod(i);
        }
      } else {
        for (let i = 0; i < CHAIN_SEGMENTS; i++) {
          this.rod(i);
        }
      }
      this.fence();
      if (iter & 1) {
        for (let i = 57; i >= 0; i--) {
          this.touch(i);
        }
      }
    }
  }

  private rod(segIdx: number): void {
    const p = this.p;
    const a = segIdx * 3;
    const b = a + 3;
    const dx = p[b] - p[a];
    const dy = p[b + 1] - p[a + 1];
    const dz = p[b + 2] - p[a + 2];
    const dist = Math.hypot(dx, dy, dz);
    const targetLen =
      dist < this.seg ? Math.max(dist, this.seg * MIN_ROD_COMPRESS) : this.seg;
    if (dist < 1e-6 || targetLen === dist) return;

    const wA = segIdx === 0 ? 0 : 1;
    const wB = segIdx === 57 ? 0 : 1;
    const corr = (dist - targetLen) / dist / (wA + wB);

    p[a] += dx * corr * wA;
    p[a + 1] += dy * corr * wA;
    p[a + 2] += dz * corr * wA;
    p[b] -= dx * corr * wB;
    p[b + 1] -= dy * corr * wB;
    p[b + 2] -= dz * corr * wB;
  }

  private bend(segIdx: number): void {
    const p = this.p;
    const a = segIdx * 3;
    const b = a + 3;
    const c = a + 6;
    const mx = (p[a] + p[c]) * 0.5 - p[b];
    const my = (p[a + 1] + p[c + 1]) * 0.5 - p[b + 1];
    const mz = (p[a + 2] + p[c + 2]) * 0.5 - p[b + 2];
    const sagDist = Math.hypot(mx, my, mz);
    if (sagDist <= this.sag) return;

    const wA = segIdx === 0 ? 0 : 1;
    const wC = segIdx + 2 === CHAIN_SEGMENTS ? 0 : 1;
    const corr =
      ((1 - this.sag / sagDist) * BEND_STIFFNESS * 2) /
      (0.25 * wA + 0.25 * wC + 1);
    const halfCorr = corr * 0.5;

    p[b] += mx * corr;
    p[b + 1] += my * corr;
    p[b + 2] += mz * corr;
    p[a] -= mx * halfCorr * wA;
    p[a + 1] -= my * halfCorr * wA;
    p[a + 2] -= mz * halfCorr * wA;
    p[c] -= mx * halfCorr * wC;
    p[c + 1] -= my * halfCorr * wC;
    p[c + 2] -= mz * halfCorr * wC;
  }

  private fence(): void {
    const { p, q } = this;
    const bailX = p[174];
    const bailY = p[175];
    const bailZ = p[176];

    for (let i = 1; i < CHAIN_SEGMENTS; i++) {
      const idx = i * 3;
      this.reach(
        idx,
        PIVOT_X,
        this.pivotY,
        DEFAULT_RIG_CONFIG.ballZ,
        i * this.seg
      );
      this.reach(idx, bailX, bailY, bailZ, (CHAIN_SEGMENTS - i) * this.seg);
      if (p[idx + 2] < WALL_Z_MIN) {
        p[idx + 2] = WALL_Z_MIN;
        if (q[idx + 2] < WALL_Z_MIN) {
          q[idx + 2] = WALL_Z_MIN;
        }
      }
    }
  }

  private reach(
    idx: number,
    ox: number,
    oy: number,
    oz: number,
    maxDist: number
  ): void {
    const p = this.p;
    const dx = p[idx] - ox;
    const dy = p[idx + 1] - oy;
    const dz = p[idx + 2] - oz;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq <= maxDist * maxDist) return;
    const scale = maxDist / Math.sqrt(distSq);
    p[idx] = ox + dx * scale;
    p[idx + 1] = oy + dy * scale;
    p[idx + 2] = oz + dz * scale;
  }

  private touch(segIdx: number): void {
    const { p, body } = this;
    const idx = segIdx * 3;
    const ax = p[idx] - p[177];
    const ay = p[idx + 1] - p[178];
    const az = p[idx + 2] - p[179];
    const cullRadius = body.bound + this.seg + this.thick * 3;
    if (ax * ax + ay * ay + az * az > cullRadius * cullRadius) return;

    const bx = p[idx + 3] - p[177];
    const by = p[idx + 4] - p[178];
    const bz = p[idx + 5] - p[179];
    this.solid(segIdx, ax, ay, az, bx, by, bz);
    if (segIdx < 56) {
      this.collar(segIdx);
    }
  }

  private solid(
    segIdx: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number
  ): void {
    const { da, db, frame, body } = this;
    const planes = body.planes;

    const lax = frame[0] * ax + frame[1] * ay + frame[2] * az;
    const lay = frame[3] * ax + frame[4] * ay + frame[5] * az;
    const laz = frame[6] * ax + frame[7] * ay + frame[8] * az;

    const lbx = frame[0] * bx + frame[1] * by + frame[2] * bz;
    const lby = frame[3] * bx + frame[4] * by + frame[5] * bz;
    const lbz = frame[6] * bx + frame[7] * by + frame[8] * bz;

    let tEnter = 0;
    let tExit = 1;

    for (let f = 0; f < body.count; f++) {
      const base = f * 4;
      const planeD = planes[base + 3] + this.thick;
      const distA =
        planes[base] * lax +
        planes[base + 1] * lay +
        planes[base + 2] * laz -
        planeD;
      const distB =
        planes[base] * lbx +
        planes[base + 1] * lby +
        planes[base + 2] * lbz -
        planeD;

      if (distA > 0 && distB > 0) return;
      da[f] = distA;
      db[f] = distB;
      if (distA > 0) {
        tEnter = Math.max(tEnter, distA / (distA - distB));
      } else if (distB > 0) {
        tExit = Math.min(tExit, distA / (distA - distB));
      }
      if (tEnter >= tExit) return;
    }

    const tMid = (tEnter + tExit) * 0.5;
    let shallowestPen = -1e9;
    let bestPlaneBase = 0;

    for (let f = 0; f < body.count; f++) {
      const pen = da[f] + (db[f] - da[f]) * tMid;
      if (pen > shallowestPen) {
        shallowestPen = pen;
        bestPlaneBase = f * 4;
      }
    }

    const wnx =
      frame[0] * planes[bestPlaneBase] +
      frame[3] * planes[bestPlaneBase + 1] +
      frame[6] * planes[bestPlaneBase + 2];
    const wny =
      frame[1] * planes[bestPlaneBase] +
      frame[4] * planes[bestPlaneBase + 1] +
      frame[7] * planes[bestPlaneBase + 2];
    const wnz =
      frame[2] * planes[bestPlaneBase] +
      frame[5] * planes[bestPlaneBase + 1] +
      frame[8] * planes[bestPlaneBase + 2];

    this.shove(segIdx, tMid, wnx, wny, wnz, -shallowestPen);
  }

  private collar(segIdx: number): void {
    const { p, axis, body } = this;
    const idx = segIdx * 3;
    for (let sample = 0; sample < 2; sample++) {
      const t = sample * 0.5;
      const rx = p[idx] + (p[idx + 3] - p[idx]) * t - p[177];
      const ry = p[idx + 1] + (p[idx + 4] - p[idx + 1]) * t - p[178];
      const rz = p[idx + 2] + (p[idx + 5] - p[idx + 2]) * t - p[179];
      const proj = rx * axis[0] + ry * axis[1] + rz * axis[2];
      const clampedProj =
        proj < COLLAR_Y_MIN
          ? COLLAR_Y_MIN
          : proj > COLLAR_Y_MAX
            ? COLLAR_Y_MAX
            : proj;
      const cx = rx - axis[0] * clampedProj;
      const cy = ry - axis[1] * clampedProj;
      const cz = rz - axis[2] * clampedProj;
      const radialDist = Math.hypot(cx, cy, cz) || 1;
      const pen = body.cap + this.thick * 0.6 - radialDist;
      if (pen > 0) {
        this.shove(
          segIdx,
          t,
          cx / radialDist,
          cy / radialDist,
          cz / radialDist,
          pen
        );
      }
    }
  }

  private shove(
    segIdx: number,
    t: number,
    nx: number,
    ny: number,
    nz: number,
    depth: number
  ): void {
    const wA = segIdx === 0 ? 0 : 1 - t;
    const wB = segIdx + 1 === CHAIN_SEGMENTS ? 0 : t;
    const denom = wA * (1 - t) + wB * t;
    if (denom < 0.05) return;
    if (wA > 0) {
      this.shift(segIdx, nx, ny, nz, (depth * wA) / denom);
    }
    if (wB > 0) {
      this.shift(segIdx + 1, nx, ny, nz, (depth * wB) / denom);
    }
  }

  private shift(
    nodeIdx: number,
    nx: number,
    ny: number,
    nz: number,
    amount: number
  ): void {
    const { p, normal } = this;
    const base = nodeIdx * 3;
    p[base] += nx * amount;
    p[base + 1] += ny * amount;
    p[base + 2] += nz * amount;
    normal[base] = nx;
    normal[base + 1] = ny;
    normal[base + 2] = nz;
    this.hit[nodeIdx] = 1;
  }

  private rub(): void {
    const { p, q, normal, hit, frame, was } = this;
    for (let i = 1; i < CHAIN_SEGMENTS; i++) {
      if (!hit[i]) continue;
      const base = i * 3;
      const rx = p[base] - p[177];
      const ry = p[base + 1] - p[178];
      const rz = p[base + 2] - p[179];

      const lx = frame[0] * rx + frame[1] * ry + frame[2] * rz;
      const ly = frame[3] * rx + frame[4] * ry + frame[5] * rz;
      const lz = frame[6] * rx + frame[7] * ry + frame[8] * rz;

      const vx =
        q[177] + was[0] * lx + was[3] * ly + was[6] * lz - q[base];
      const vy =
        q[178] + was[1] * lx + was[4] * ly + was[7] * lz - q[base + 1];
      const vz =
        q[179] + was[2] * lx + was[5] * ly + was[8] * lz - q[base + 2];

      const normalImpulse =
        (vx * normal[base] +
          vy * normal[base + 1] +
          vz * normal[base + 2]) *
        0.94;

      q[base] += vx * RUB_TANGENT + normal[base] * normalImpulse;
      q[base + 1] += vy * RUB_TANGENT + normal[base + 1] * normalImpulse;
      q[base + 2] += vz * RUB_TANGENT + normal[base + 2] * normalImpulse;
    }
  }
}
