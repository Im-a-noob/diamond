import { evaluateWallSunlight } from './geometry';
import { OpticalConfig, WallLightConfig } from './types';

export const MAX_CAUSTIC_INSTANCES = 3000;
const MAX_SPLIT_BATCHES = 12;
const SPLIT_BAND_WIDTH = 0.005;
const SPLIT_AREA_DIV = 3;
const MAX_INTERNAL_BOUNCES = 6;
const MAX_POLY_VERTS = 32;
const MIN_FLUX_FULL = 0.02;
const MIN_FLUX_LITE = 0.05;
const MIN_POLY_AREA = 4e-5;
const OCCLUSION_EPS = 1e-7;

/**
 * Exact unpolarized Fresnel reflection coefficient (`fe(cosTheta, ior)` from Codevember 018).
 */
export function fresnelUnpolarized(cosTheta: number, ior: number): number {
  const gSq = ior * ior - 1 + cosTheta * cosTheta;
  if (gSq <= 0) return 1;
  const g = Math.sqrt(gSq);
  const rPerp = (g - cosTheta) / (g + cosTheta);
  const rPar =
    (cosTheta * (g + cosTheta) - 1) / (cosTheta * (g - cosTheta) + 1);
  return 0.5 * rPerp * rPerp * (1 + rPar * rPar);
}

/**
 * Analytical 3D Polyhedron Polychromatic Beam Tracer (`de` class in Codevember 018).
 *
 * Traces parallel sunlight beams entering each sunlit crystal facet, clips the 3D beam
 * cross-section polygon against internal crystal facets up to 6 bounces, computes
 * red/violet chromatic dispersion vectors, and generates instanced caustic triangles
 * projected onto the plaster wall.
 */
export class AnalyticalBeamTracer {
  readonly planes: Float32Array;
  readonly total: number;
  readonly data = new Float32Array(MAX_CAUSTIC_INSTANCES * 24);
  count = 0;

  private faces: Array<{ n: number; poly: Float32Array }>;
  private polys: Float32Array[] = [];
  private cuts: Float32Array[] = [];
  private t: Float32Array[] = [];
  private first: Int32Array = new Int32Array(MAX_POLY_VERTS);
  private firsts: Int32Array[] = [];
  private slopes: Float32Array[] = [];
  private m: Float32Array = new Float32Array(9);
  private cx = 0;
  private cy = 0;
  private cz = 0;
  private path: Int32Array = new Int32Array(8);
  private sun: Float32Array = new Float32Array(3);
  private red: Float32Array = new Float32Array(3);
  private violet: Float32Array = new Float32Array(3);
  private lit = 0;
  private minFlux: number;
  private bands: number;
  private lite: boolean;

  private optical: OpticalConfig;
  private wallLight: WallLightConfig;

  constructor(
    planes: Float32Array,
    total: number,
    polys: number[][],
    lite: boolean,
    optical: OpticalConfig,
    wallLight: WallLightConfig
  ) {
    this.planes = planes;
    this.total = total;
    this.lite = lite;
    this.optical = optical;
    this.wallLight = wallLight;
    this.bands = lite ? Math.ceil(optical.bands / 2) : optical.bands;
    this.minFlux = lite ? MIN_FLUX_LITE : MIN_FLUX_FULL;
    this.faces = polys.map((p) => ({
      n: p.length / 3,
      poly: new Float32Array(p),
    }));

    for (let depth = 0; depth <= MAX_INTERNAL_BOUNCES; depth++) {
      this.polys.push(new Float32Array(96));
      this.firsts.push(new Int32Array(MAX_POLY_VERTS));
      this.slopes.push(new Float32Array(total));
      this.cuts.push(new Float32Array(96));
      this.t.push(new Float32Array(MAX_POLY_VERTS * total));
    }
  }

  updateConfig(optical: OpticalConfig, wallLight: WallLightConfig): void {
    this.optical = optical;
    this.wallLight = wallLight;
    this.bands = this.lite ? Math.ceil(optical.bands / 2) : optical.bands;
  }

  /**
   * Traces all caustic beams for the current crystal world rotation matrix (`rotElements`, 3x3 column-major)
   * and crystal center position `(cx, cy, cz)`.
   */
  trace(
    rotElements: ArrayLike<number>,
    cx: number,
    cy: number,
    cz: number
  ): number {
    const m = this.m;
    for (let i = 0; i < 9; i++) {
      m[i] = rotElements[i];
    }
    this.cx = cx;
    this.cy = cy;
    this.cz = cz;
    this.count = 0;

    const [kx, ky, kz] = this.wallLight.sunDirection;
    // Transform world sun vector into crystal local space via transpose(m) * sun
    const sx = m[0] * kx + m[1] * ky + m[2] * kz;
    const sy = m[3] * kx + m[4] * ky + m[5] * kz;
    const sz = m[6] * kx + m[7] * ky + m[8] * kz;
    this.sun[0] = sx;
    this.sun[1] = sy;
    this.sun[2] = sz;

    // Facet 0 is the silver-capped top mount; trace facets 1..total-1
    for (let faceIdx = 1; faceIdx < this.total; faceIdx++) {
      this.enter(faceIdx, sx, sy, sz);
    }

    return this.count;
  }

  private enter(
    faceIdx: number,
    sx: number,
    sy: number,
    sz: number
  ): void {
    const planes = this.planes;
    const base = faceIdx * 4;
    const nx = planes[base];
    const ny = planes[base + 1];
    const nz = planes[base + 2];
    const cosIn = -(sx * nx + sy * ny + sz * nz);
    if (cosIn < 0.02) return;

    const { n, poly } = this.faces[faceIdx];
    let avgX = 0;
    let avgY = 0;
    let avgZ = 0;
    for (let i = 0; i < n; i++) {
      avgX += poly[i * 3];
      avgY += poly[i * 3 + 1];
      avgZ += poly[i * 3 + 2];
    }

    const m = this.m;
    const wx = (m[0] * avgX + m[3] * avgY + m[6] * avgZ) / n + this.cx;
    const wy = (m[1] * avgX + m[4] * avgY + m[7] * avgZ) / n + this.cy;
    const wz = (m[2] * avgX + m[5] * avgY + m[8] * avgZ) / n + this.cz;

    const [kx, ky, kz] = this.wallLight.sunDirection;
    this.lit = evaluateWallSunlight(
      wx + (kx * wz) / -kz,
      wy + (ky * wz) / -kz,
      this.wallLight
    );
    if (this.lit < 0.01) return;

    const ior = this.optical.ior;
    const refl = fresnelUnpolarized(cosIn, ior);
    this.path[0] = faceIdx;
    this.polys[0].set(poly);

    // 1. Direct exterior specular reflection off the facet onto the wall
    this.land(
      0,
      n,
      sx + 2 * cosIn * nx,
      sy + 2 * cosIn * ny,
      sz + 2 * cosIn * nz,
      refl,
      0,
      -1,
      sx,
      sy,
      sz
    );

    // 2. Refracted beam entering the crystal interior
    const cosTrans = Math.sqrt(1 - (1 - cosIn * cosIn) / (ior * ior));
    const k = cosIn / ior - cosTrans;
    this.polys[0].set(poly);
    this.step(
      0,
      n,
      sx / ior + k * nx,
      sy / ior + k * ny,
      sz / ior + k * nz,
      (1 - refl) * (cosIn / cosTrans),
      1 - refl,
      0
    );
  }

  private step(
    depth: number,
    vertCount: number,
    dx: number,
    dy: number,
    dz: number,
    radiance: number,
    flux: number,
    pathLen: number
  ): void {
    const planes = this.planes;
    const total = this.total;
    const poly = this.polys[depth];
    const distTable = this.t[depth];
    const firstHit = this.firsts[depth];
    this.first = firstHit;
    const slopes = this.slopes[depth];

    for (let f = 0; f < total; f++) {
      const b = f * 4;
      slopes[f] = dx * planes[b] + dy * planes[b + 1] + dz * planes[b + 2];
    }

    for (let v = 0; v < vertCount; v++) {
      let bestT = 1e9;
      const vx = poly[v * 3];
      const vy = poly[v * 3 + 1];
      const vz = poly[v * 3 + 2];
      firstHit[v] = -1;

      for (let f = 0; f < total; f++) {
        const b = f * 4;
        const slope = slopes[f];
        let hitT = 1e9;
        if (slope > 1e-4) {
          hitT =
            (planes[b + 3] -
              vx * planes[b] -
              vy * planes[b + 1] -
              vz * planes[b + 2]) /
            slope;
        }
        distTable[v * total + f] = hitT;
        if (hitT < bestT) {
          bestT = hitT;
          firstHit[v] = f;
        }
      }
    }

    let singleFace = true;
    for (let v = 1; v < vertCount; v++) {
      if (firstHit[v] !== firstHit[0]) {
        singleFace = false;
      }
    }

    const primaryFace = firstHit[0];
    const startFace = singleFace ? primaryFace : 0;
    const endFace = singleFace ? primaryFace + 1 : total;

    for (let f = startFace; f < endFace; f++) {
      if (f < 0) continue;
      if (
        distTable[f] > 1e8 ||
        ((this.first = firstHit),
        !singleFace && this.hidden(distTable, vertCount, f))
      ) {
        continue;
      }

      const clippedVerts = this.part(
        depth,
        vertCount,
        f,
        dx,
        dy,
        dz,
        singleFace
      );
      if (clippedVerts < 3) continue;

      const area = this.area(this.polys[depth + 1], clippedVerts);
      if (area < MIN_POLY_AREA || area * flux < MIN_POLY_AREA * 0.2) continue;

      const nextPathLen = pathLen + this.reach(depth, vertCount, f);
      this.leave(
        depth,
        clippedVerts,
        f,
        dx,
        dy,
        dz,
        radiance,
        flux,
        nextPathLen
      );
    }
  }

  private reach(depth: number, vertCount: number, faceIdx: number): number {
    const distTable = this.t[depth];
    let sum = 0;
    for (let v = 0; v < vertCount; v++) {
      sum += distTable[v * this.total + faceIdx];
    }
    return sum / vertCount;
  }

  private hidden(
    distTable: Float32Array,
    vertCount: number,
    faceIdx: number
  ): boolean {
    const total = this.total;
    const firstHit = this.first;
    for (let v = 0; v < vertCount; v++) {
      const candidate = firstHit[v];
      if (candidate === faceIdx || candidate < 0) continue;
      let allCloser = true;
      for (let k = 0; k < vertCount && allCloser; k++) {
        allCloser =
          distTable[k * total + candidate] <
          distTable[k * total + faceIdx] - OCCLUSION_EPS;
      }
      if (allCloser) return true;
    }
    return false;
  }

  area(poly: Float32Array, vertCount: number): number {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 1; i < vertCount - 1; i++) {
      const ax = poly[i * 3] - poly[0];
      const ay = poly[i * 3 + 1] - poly[1];
      const az = poly[i * 3 + 2] - poly[2];
      const bx = poly[i * 3 + 3] - poly[0];
      const by = poly[i * 3 + 4] - poly[1];
      const bz = poly[i * 3 + 5] - poly[2];
      cx += ay * bz - az * by;
      cy += az * bx - ax * bz;
      cz += ax * by - ay * bx;
    }
    return Math.hypot(cx, cy, cz) / 2;
  }

  private part(
    depth: number,
    vertCount: number,
    faceIdx: number,
    dx: number,
    dy: number,
    dz: number,
    singleFace: boolean
  ): number {
    const planes = this.planes;
    const targetBase = faceIdx * 4;
    let src = this.cuts[depth];
    let dst = this.polys[depth + 1];
    const input = this.polys[depth];

    for (let i = 0; i < vertCount * 3; i++) {
      src[i] = input[i];
    }

    let count = vertCount;
    const total = this.total;
    const distTable = this.t[depth];
    const slopes = this.slopes[depth];
    const targetSlope =
      dx * planes[targetBase] +
      dy * planes[targetBase + 1] +
      dz * planes[targetBase + 2];

    if (!singleFace) {
      for (let other = 0; other < this.total && count > 2; other++) {
        const otherSlope = slopes[other];
        if (other === faceIdx || otherSlope <= 1e-4) continue;

        let clips = false;
        for (let v = 0; v < vertCount && !clips; v++) {
          clips =
            distTable[v * total + other] < distTable[v * total + faceIdx];
        }
        if (!clips) continue;

        const otherBase = other * 4;
        const px =
          planes[otherBase] / otherSlope - planes[targetBase] / targetSlope;
        const py =
          planes[otherBase + 1] / otherSlope -
          planes[targetBase + 1] / targetSlope;
        const pz =
          planes[otherBase + 2] / otherSlope -
          planes[targetBase + 2] / targetSlope;
        const pw =
          planes[targetBase + 3] / targetSlope -
          planes[otherBase + 3] / otherSlope;

        let outCount = 0;
        let prevX = src[count * 3 - 3];
        let prevY = src[count * 3 - 2];
        let prevZ = src[count * 3 - 1];
        let prevD = pw + prevX * px + prevY * py + prevZ * pz;

        for (let v = 0; v < count; v++) {
          const currX = src[v * 3];
          const currY = src[v * 3 + 1];
          const currZ = src[v * 3 + 2];
          const currD = pw + currX * px + currY * py + currZ * pz;

          if (prevD <= 0 !== currD <= 0 && outCount < MAX_POLY_VERTS) {
            const t = prevD / (prevD - currD);
            dst[outCount * 3] = prevX + (currX - prevX) * t;
            dst[outCount * 3 + 1] = prevY + (currY - prevY) * t;
            dst[outCount * 3 + 2] = prevZ + (currZ - prevZ) * t;
            outCount++;
          }
          if (currD <= 0 && outCount < MAX_POLY_VERTS) {
            dst[outCount * 3] = currX;
            dst[outCount * 3 + 1] = currY;
            dst[outCount * 3 + 2] = currZ;
            outCount++;
          }
          prevX = currX;
          prevY = currY;
          prevZ = currZ;
          prevD = currD;
        }

        count = outCount;
        const tmp = src;
        src = dst;
        dst = tmp;
      }
    }

    const outPoly = this.polys[depth + 1];
    for (let v = 0; v < count; v++) {
      const vx = src[v * 3];
      const vy = src[v * 3 + 1];
      const vz = src[v * 3 + 2];
      const hitT =
        (planes[targetBase + 3] -
          vx * planes[targetBase] -
          vy * planes[targetBase + 1] -
          vz * planes[targetBase + 2]) /
        targetSlope;
      outPoly[v * 3] = vx + dx * hitT;
      outPoly[v * 3 + 1] = vy + dy * hitT;
      outPoly[v * 3 + 2] = vz + dz * hitT;
    }

    return count;
  }

  private leave(
    depth: number,
    vertCount: number,
    faceIdx: number,
    dx: number,
    dy: number,
    dz: number,
    radiance: number,
    flux: number,
    pathLen: number
  ): void {
    if (faceIdx === 0) return;
    const planes = this.planes;
    const nx = planes[faceIdx * 4];
    const ny = planes[faceIdx * 4 + 1];
    const nz = planes[faceIdx * 4 + 2];
    const ior = this.optical.ior;
    const cosIn = dx * nx + dy * ny + dz * nz;
    const sinTransSq = 1 - ior * ior * (1 - cosIn * cosIn);
    let refl = 1;

    this.path[depth + 1] = faceIdx;
    if (sinTransSq > 1e-4) {
      const cosTrans = Math.sqrt(sinTransSq);
      refl = fresnelUnpolarized(cosTrans, ior);
      const k = cosTrans - ior * cosIn;
      const outRadiance = radiance * (1 - refl) * (cosIn / cosTrans);
      if (flux * (1 - refl) > this.minFlux) {
        this.land(
          depth + 1,
          vertCount,
          dx * ior + k * nx,
          dy * ior + k * ny,
          dz * ior + k * nz,
          outRadiance,
          pathLen,
          depth,
          dx,
          dy,
          dz
        );
      }
    }

    if (depth + 2 <= MAX_INTERNAL_BOUNCES && flux * refl >= this.minFlux * 2) {
      this.step(
        depth + 1,
        vertCount,
        dx - 2 * cosIn * nx,
        dy - 2 * cosIn * ny,
        dz - 2 * cosIn * nz,
        radiance * refl,
        flux * refl,
        pathLen
      );
    }
  }

  private bend(outDir: Float32Array, maxDepth: number, ior: number): boolean {
    const planes = this.planes;
    let dx = this.sun[0];
    let dy = this.sun[1];
    let dz = this.sun[2];

    for (let stepIdx = 0; stepIdx <= maxDepth + 1; stepIdx++) {
      const base = this.path[stepIdx] * 4;
      const nx = planes[base];
      const ny = planes[base + 1];
      const nz = planes[base + 2];
      const cosAngle = dx * nx + dy * ny + dz * nz;
      const isExit = stepIdx === maxDepth + 1;
      let scale = 1;
      let normalOffset = -2 * cosAngle;

      if (stepIdx === 0) {
        scale = 1 / ior;
        const rad = 1 - (1 - cosAngle * cosAngle) / (ior * ior);
        if (rad < 1e-4) return false;
        normalOffset = -cosAngle / ior - Math.sqrt(rad);
      } else if (isExit) {
        const rad = 1 - ior * ior * (1 - cosAngle * cosAngle);
        if (rad < 1e-4) return false;
        scale = ior;
        normalOffset = Math.sqrt(rad) - ior * cosAngle;
      }

      dx = dx * scale + normalOffset * nx;
      dy = dy * scale + normalOffset * ny;
      dz = dz * scale + normalOffset * nz;
    }

    outDir[0] = dx;
    outDir[1] = dy;
    outDir[2] = dz;
    const m = this.m;
    return m[2] * dx + m[5] * dy + m[8] * dz < -0.049;
  }

  private split(
    poly: Float32Array,
    vertCount: number,
    dx: number,
    dy: number,
    dz: number,
    worldDz: number
  ): number {
    const { m, red, violet } = this;
    const wallDistFactor = -this.cz / worldDz;
    const ux = red[0] - violet[0];
    const uy = red[1] - violet[1];
    const uz = red[2] - violet[2];
    const wz = m[2] * ux + m[5] * uy + m[8] * uz;
    const wx = m[0] * dx + m[3] * dy + m[6] * dz;
    const wy = m[1] * dx + m[4] * dy + m[7] * dz;
    const dispX =
      (m[0] * ux + m[3] * uy + m[6] * uz - (wx / worldDz) * wz) *
      wallDistFactor;
    const dispY =
      (m[1] * ux + m[4] * uy + m[7] * uz - (wy / worldDz) * wz) *
      wallDistFactor;
    const dispLen = Math.hypot(dispX, dispY);
    if (dispLen < 1e-5) return 1;

    let minProj = 1e9;
    let maxProj = -1e9;
    for (let i = 0; i < vertCount; i++) {
      const px = poly[i * 3];
      const py = poly[i * 3 + 1];
      const pz = poly[i * 3 + 2];
      const pwz = m[2] * px + m[5] * py + m[8] * pz;
      const pwx = m[0] * px + m[3] * py + m[6] * pz - (wx / worldDz) * pwz;
      const pwy = m[1] * px + m[4] * py + m[7] * pz - (wy / worldDz) * pwz;
      const proj = (pwx * dispX + pwy * dispY) / dispLen;
      if (proj < minProj) minProj = proj;
      if (proj > maxProj) maxProj = proj;
    }

    const effectiveWidth = Math.min(
      (maxProj - minProj) / SPLIT_AREA_DIV,
      SPLIT_BAND_WIDTH
    );
    const ratio = dispLen / (this.bands * Math.max(effectiveWidth, 1e-4));
    return Math.max(1, Math.min(MAX_SPLIT_BATCHES, Math.ceil(ratio)));
  }

  private land(
    polySlot: number,
    vertCount: number,
    dx: number,
    dy: number,
    dz: number,
    radiance: number,
    pathLen: number,
    bounceDepth: number,
    inDx: number,
    inDy: number,
    inDz: number
  ): void {
    const m = this.m;
    const worldDz = m[2] * dx + m[5] * dy + m[8] * dz;
    if (worldDz > -0.07) return;

    const sunZ = this.wallLight.sunDirection[2];
    const intensity = (radiance * this.lit * -worldDz) / -sunZ;
    if (intensity < this.minFlux) return;

    const { red, violet } = this;
    const halfSpread = this.optical.spread / 2;
    const hasRed =
      bounceDepth >= 0 &&
      this.bend(red, bounceDepth, this.optical.ior - halfSpread);
    const hasViolet =
      hasRed &&
      this.bend(violet, bounceDepth, this.optical.ior + halfSpread);

    if (!hasRed || !hasViolet) {
      red[0] = violet[0] = dx;
      red[1] = violet[1] = dy;
      red[2] = violet[2] = dz;
    }

    const data = this.data;
    const poly = this.polys[polySlot];
    const wallScale = -this.cz / worldDz;
    const spreadSpan =
      Math.hypot(
        red[0] - violet[0],
        red[1] - violet[1],
        red[2] - violet[2]
      ) * wallScale;

    const coverage =
      spreadSpan > 0
        ? Math.sqrt(this.area(poly, vertCount)) / (spreadSpan / this.bands)
        : 9;
    if (coverage < 0.5) return;

    const weight = Math.min(1, coverage * coverage);
    const batches =
      spreadSpan > 0
        ? this.split(poly, vertCount, dx, dy, dz, worldDz)
        : 1;
    const cloudLoss = this.optical.cloud * 0.13 * pathLen;

    for (let batch = 0; batch < batches; batch++) {
      for (
        let tri = 1;
        tri < vertCount - 1 && this.count < MAX_CAUSTIC_INSTANCES;
        tri++
      ) {
        const offset = this.count++ * 24;
        for (let c = 0; c < 3; c++) {
          data[offset + c] = poly[c];
          data[offset + 3 + c] = poly[tri * 3 + c];
          data[offset + 6 + c] = poly[tri * 3 + 3 + c];
          data[offset + 9 + c] = red[c];
          data[offset + 12 + c] = violet[c];
          data[offset + 18 + c] =
            (weight / batches) *
            intensity *
            Math.exp(-pathLen * this.optical.absorb[c] - cloudLoss);
        }
        data[offset + 15] = inDx;
        data[offset + 16] = inDy;
        data[offset + 17] = inDz;
        data[offset + 21] = batch / batches;
        data[offset + 22] = 1 / batches;
      }
    }
  }
}
