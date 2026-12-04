import {
  CrystalCutType,
  CrystalPolyhedronData,
  RigGeometryConfig,
  WallLightConfig,
} from './types';

export const DEFAULT_RIG_CONFIG: RigGeometryConfig = {
  fovDeg: 30,
  fitH: 3,
  fitW: 2.1,
  ballZ: 0.76,
  radius: 0.22,
  arm: 0.276,
  ringAt: 0.256,
  ringR: 0.02,
  capAngle: 0.26,
  pivotX: -0.32,
  restY: 0.32,
  tallRestY: 0.1,
};

const DEG_TO_RAD = Math.PI / 180;
const TOP_CAP_D = 0.222;

/**
 * Appends a ring of `count` azimuthal half-space planes at elevation angle `elevDeg`
 * and perpendicular origin distance `dist`, shifted by `phaseOffset` (in fraction of step).
 */
function addAzimuthalPlaneRing(
  planes: Array<[number, number, number, number]>,
  count: number,
  elevDeg: number,
  dist: number,
  phaseOffset: number
): void {
  const elevRad = elevDeg * DEG_TO_RAD;
  const cosElev = Math.cos(elevRad);
  const sinElev = Math.sin(elevRad);
  for (let i = 0; i < count; i++) {
    const azimuth = ((i + phaseOffset) / count) * Math.PI * 2;
    planes.push([
      cosElev * Math.sin(azimuth),
      sinElev,
      cosElev * Math.cos(azimuth),
      dist,
    ]);
  }
}

/**
 * Generates half-space plane equations `nx*x + ny*y + nz*z <= d` defining the convex crystal cut.
 * Plane 0 is always the top horizontal cap plane `[0, 1, 0, TOP_CAP_D]` where the silver mount sits.
 */
export function generateCrystalPlanes(
  cutType: CrystalCutType = 'briolette-41'
): Array<[number, number, number, number]> {
  const planes: Array<[number, number, number, number]> = [[0, 1, 0, TOP_CAP_D]];

  if (cutType === 'briolette-41') {
    // Exact Codevember 018 (`at()`) 41-plane old-cut crystal drop profile
    const waistY = -0.15;
    const maxRadius = 0.188;
    const addProfileRing = (y: number, sides: number, phase: number) => {
      let radius: number;
      let slope: number;
      if (y < waistY) {
        const span = 0.28;
        const t = (waistY - y) / span;
        radius = maxRadius * (1 - Math.pow(t, 1.7));
        slope = (maxRadius * 1.7 * Math.pow(t, 0.7)) / span;
      } else {
        const span = 0.415;
        const t = (y - waistY) / span;
        radius = maxRadius * (1 - Math.pow(t, 1.4));
        slope = (-0.2632 * Math.pow(t, 0.4)) / span;
      }
      const norm = Math.hypot(1, slope);
      const elevDeg = Math.asin(-slope / norm) / DEG_TO_RAD;
      const dist = (radius - slope * y) / norm;
      addAzimuthalPlaneRing(planes, sides, elevDeg, dist, phase);
    };

    addProfileRing(0.1, 8, 0);
    addProfileRing(-0.03, 8, 0.5);
    addProfileRing(-0.15, 8, 0);
    addProfileRing(-0.25, 8, 0.5);
    addProfileRing(-0.345, 8, 0);
    return planes;
  }

  if (cutType === 'pendeloque-57') {
    // 57-plane high-brilliance royal pendeloque teardrop (8-fold + 12-fold girdle)
    const waistY = -0.14;
    const maxRadius = 0.194;
    const addProfileRing = (y: number, sides: number, phase: number) => {
      let radius: number;
      let slope: number;
      if (y < waistY) {
        const span = 0.295;
        const t = (waistY - y) / span;
        radius = maxRadius * (1 - Math.pow(t, 1.65));
        slope = (maxRadius * 1.65 * Math.pow(t, 0.65)) / span;
      } else {
        const span = 0.42;
        const t = (y - waistY) / span;
        radius = maxRadius * (1 - Math.pow(t, 1.35));
        slope = (-0.262 * Math.pow(t, 0.35)) / span;
      }
      const norm = Math.hypot(1, slope);
      addAzimuthalPlaneRing(
        planes,
        sides,
        Math.asin(-slope / norm) / DEG_TO_RAD,
        (radius - slope * y) / norm,
        phase
      );
    };

    addProfileRing(0.13, 8, 0);
    addProfileRing(0.03, 8, 0.5);
    addProfileRing(-0.06, 12, 0);
    addProfileRing(-0.15, 12, 0.5);
    addProfileRing(-0.25, 8, 0);
    addProfileRing(-0.355, 8, 0.5);
    return planes;
  }

  if (cutType === 'emerald-26') {
    // 26-plane architectural step-cut octagonal crystal prism
    addAzimuthalPlaneRing(planes, 8, 32, 0.185, 0);
    addAzimuthalPlaneRing(planes, 8, 0, 0.168, 0);
    addAzimuthalPlaneRing(planes, 8, -36, 0.215, 0);
    planes.push([0, -1, 0, 0.34]);
    return planes;
  }

  // 'stardrop-49': 49-plane star-cut prism drop with alternating steep facets
  const waistY = -0.135;
  const maxRadius = 0.192;
  const addStarRing = (y: number, sides: number, phase: number) => {
    let radius: number;
    let slope: number;
    if (y < waistY) {
      const span = 0.285;
      const t = (waistY - y) / span;
      radius = maxRadius * (1 - Math.pow(t, 1.8));
      slope = (maxRadius * 1.8 * Math.pow(t, 0.8)) / span;
    } else {
      const span = 0.41;
      const t = (y - waistY) / span;
      radius = maxRadius * (1 - Math.pow(t, 1.45));
      slope = (-0.27 * Math.pow(t, 0.45)) / span;
    }
    const norm = Math.hypot(1, slope);
    addAzimuthalPlaneRing(
      planes,
      sides,
      Math.asin(-slope / norm) / DEG_TO_RAD,
      (radius - slope * y) / norm,
      phase
    );
  };

  addStarRing(0.11, 8, 0);
  addStarRing(0.0, 8, 0.25);
  addStarRing(-0.1, 8, 0.5);
  addStarRing(-0.19, 8, 0.75);
  addStarRing(-0.275, 8, 0.25);
  addStarRing(-0.35, 8, 0.5);
  return planes;
}

function dot3(
  a: [number, number, number] | [number, number, number, number],
  b: [number, number, number]
): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Sutherland-Hodgman 3D half-space polygon clipper (`st(e, t)` from Codevember 018).
 * Constructs a large bounding quad on plane `targetIndex` and clips it against
 * every other plane `j !== targetIndex` in `planes`.
 */
export function clipPlanePolygon(
  planes: Array<[number, number, number, number]>,
  targetIndex: number
): Array<[number, number, number]> {
  const plane = planes[targetIndex];
  const up: [number, number, number] =
    Math.abs(plane[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];

  const tangentU: [number, number, number] = [
    up[1] * plane[2] - up[2] * plane[1],
    up[2] * plane[0] - up[0] * plane[2],
    up[0] * plane[1] - up[1] * plane[0],
  ];
  const uLen = Math.hypot(tangentU[0], tangentU[1], tangentU[2]) || 1;
  tangentU[0] /= uLen;
  tangentU[1] /= uLen;
  tangentU[2] /= uLen;

  const tangentV: [number, number, number] = [
    plane[1] * tangentU[2] - plane[2] * tangentU[1],
    plane[2] * tangentU[0] - plane[0] * tangentU[2],
    plane[0] * tangentU[1] - plane[1] * tangentU[0],
  ];

  const makePoint = (u: number, v: number): [number, number, number] => [
    plane[0] * plane[3] + tangentU[0] * u + tangentV[0] * v,
    plane[1] * plane[3] + tangentU[1] * u + tangentV[1] * v,
    plane[2] * plane[3] + tangentU[2] * u + tangentV[2] * v,
  ];

  let poly: Array<[number, number, number]> = [
    makePoint(-2, -2),
    makePoint(2, -2),
    makePoint(2, 2),
    makePoint(-2, 2),
  ];

  for (let j = 0; j < planes.length; j++) {
    if (j === targetIndex) continue;
    const clipPlane = planes[j];
    const nextPoly: Array<[number, number, number]> = [];
    const len = poly.length;

    for (let k = 0; k < len; k++) {
      const curr = poly[k];
      const next = poly[(k + 1) % len];
      const dCurr = dot3(clipPlane, curr) - clipPlane[3];
      const dNext = dot3(clipPlane, next) - clipPlane[3];

      if (dCurr <= 0) {
        nextPoly.push(curr);
      }
      if (dCurr < 0 !== dNext < 0 && dCurr !== dNext) {
        const t = dCurr / (dCurr - dNext);
        nextPoly.push([
          curr[0] + (next[0] - curr[0]) * t,
          curr[1] + (next[1] - curr[1]) * t,
          curr[2] + (next[2] - curr[2]) * t,
        ]);
      }
    }
    poly = nextPoly;
    if (poly.length === 0) break;
  }

  return poly;
}

/**
 * Builds the complete convex polyhedron data structure (`ct()` from Codevember 018):
 * filters active planes, clips facet polygons, triangulates geometry buffers,
 * and computes bounding radius and bottom tip coordinate.
 */
export function buildCrystalPolyhedron(
  cutType: CrystalCutType = 'briolette-41'
): CrystalPolyhedronData {
  const rawPlanes = generateCrystalPlanes(cutType);
  const activePlanes = rawPlanes.filter(
    (_, idx) => clipPlanePolygon(rawPlanes, idx).length > 2
  );

  const positions: number[] = [];
  const normals: number[] = [];
  const polys: number[][] = [];
  let bound = 0;
  let low = 0;

  activePlanes.forEach((plane, idx) => {
    const poly = clipPlanePolygon(activePlanes, idx);
    const flatPoly: number[] = [];
    for (const pt of poly) {
      flatPoly.push(pt[0], pt[1], pt[2]);
    }
    polys.push(flatPoly);

    for (let i = 1; i < poly.length - 1; i++) {
      const tri = [poly[0], poly[i], poly[i + 1]];
      for (const vertex of tri) {
        positions.push(vertex[0], vertex[1], vertex[2]);
        bound = Math.max(
          bound,
          Math.hypot(vertex[0], vertex[1], vertex[2])
        );
        low = Math.min(low, vertex[1]);
        normals.push(plane[0], plane[1], plane[2]);
      }
    }
  });

  const flatPlanes = new Float32Array(activePlanes.length * 4);
  activePlanes.forEach((p, i) => {
    flatPlanes[i * 4] = p[0];
    flatPlanes[i * 4 + 1] = p[1];
    flatPlanes[i * 4 + 2] = p[2];
    flatPlanes[i * 4 + 3] = p[3];
  });

  return {
    cutType,
    planes: flatPlanes,
    count: activePlanes.length,
    polys,
    bound,
    low,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function softBand(u: number, start: number, end: number, softness: number): number {
  return (
    smoothstep(start - softness, start + softness, u) *
    (1 - smoothstep(end - softness, end + softness, u))
  );
}

/**
 * Evaluates the sunlight intensity (0..1) at wall position `(x, y)` (`ee(x, y)` in Codevember 018).
 */
export function evaluateWallSunlight(
  x: number,
  y: number,
  wallLight: WallLightConfig
): number {
  const [sx, sy] = wallLight.slope;
  const norm = Math.hypot(sx, sy) || 1;
  const u = (x * sy - y * sx) / norm;
  const v = (x * sx + y * sy) / norm;
  const penumbra = 1 + 0.6 * smoothstep(1.5, -2.0, v);

  let lit = 0;
  for (let i = 0; i < wallLight.bands.length; i++) {
    const [bStart, bEnd, bSoft, bWeight] = wallLight.bands[i];
    lit += bWeight * softBand(u, bStart, bEnd, bSoft * penumbra);
  }
  const [uStart, uEnd, uSoft, uWeight] = wallLight.upright;
  lit += uWeight * softBand(x, uStart, uEnd, uSoft);

  return Math.min(1, Math.max(0, lit));
}
