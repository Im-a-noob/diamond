export type CrystalCutType =
  | 'briolette-41'
  | 'pendeloque-57'
  | 'emerald-26'
  | 'stardrop-49';

export type RenderPassMode =
  | 'composite'
  | 'caustics'
  | 'shadow-mask'
  | 'baked-wall';

export interface OpticalConfig {
  /** Base index of refraction (Codevember 018 default: 1.66) */
  ior: number;
  /** Spectral dispersion Δn across red..violet (default: 0.07) */
  spread: number;
  /** Number of discrete spectral bands (default: 24) */
  bands: number;
  /** Glass cord / surface ripple wave amplitude (default: 0.039) */
  wave: number;
  /** Facet edge bevel rounding radius (default: 0.007) */
  bevel: number;
  /** Beer-Lambert RGB absorption coefficients (default: [0.279, 0.189, 0.207]) */
  absorb: [number, number, number];
  /** Internal facet contrast multiplier (default: 1.325) */
  contrast: number;
  /** Caustic intensity gain on the plaster wall (default: 2.6) */
  gain: number;
  /** Mipmapped caustic bloom glow on the wall (default: 0.9) */
  glow: number;
  /** Internal milky cloud scattering density (default: 2.475) */
  cloud: number;
  /** Per-facet angle imperfection prism lean (default: 0.184) */
  prism: number;
  /** Minimum internal Fresnel reflection floor for early bounces (default: 0.145) */
  inner: number;
  /** Shadow depth on the sunlit wall (default: 0.945) */
  shade: number;
  /** Internal spherical air bubble radius scale (default: 0.55) */
  bubbles: number;
  /** Chromatic saturation boost on wall caustics (default: 1.9) */
  chroma: number;
}

export interface RigGeometryConfig {
  fovDeg: number;
  fitH: number;
  fitW: number;
  ballZ: number;
  radius: number;
  arm: number;
  ringAt: number;
  ringR: number;
  capAngle: number;
  pivotX: number;
  restY: number;
  tallRestY: number;
}

export interface WallLightConfig {
  /** Normalized 3D sun direction vector [x, y, z] pointing toward the wall (z < 0) */
  sunDirection: [number, number, number];
  /** Window shaft diagonal slope [dx, dy] */
  slope: [number, number];
  /** Diagonal window light bands: [start, end, softness, weight] */
  bands: Array<[number, number, number, number]>;
  /** Vertical secondary window slit: [start, end, softness, weight] */
  upright: [number, number, number, number];
  /** Plaster shade RGB color [r, g, b] in 0..1 */
  shadeColor: [number, number, number];
  /** Plaster sunny RGB color [r, g, b] in 0..1 */
  sunnyColor: [number, number, number];
}

export interface ChainPhysicsConfig {
  /** Gravitational acceleration (default: 8.2) */
  gravity: number;
  /** Yaw angular velocity damping half-life in seconds (default: 5.0) */
  yawHalfLife: number;
  /** Yaw torsional restoring frequency rad/s (default: 2π / 6.5) */
  yawFreq: number;
}

export interface CrystalPolyhedronData {
  cutType: CrystalCutType;
  /** Flat array of [nx, ny, nz, d] plane equations (length = count * 4) */
  planes: Float32Array;
  /** Total number of active clipped crystal facets */
  count: number;
  /** Clipped 3D polygon vertices [x0,y0,z0, x1,y1,z1, ...] per facet */
  polys: number[][];
  /** Maximum bounding sphere radius of the polyhedron */
  bound: number;
  /** Lowest Y coordinate (bottom tip of the crystal) */
  low: number;
  /** Flat triangulated vertex positions for Three.js BufferGeometry */
  positions: Float32Array;
  /** Flat triangulated facet normals for Three.js BufferGeometry */
  normals: Float32Array;
}

export interface PendulumTelemetry {
  fps: number;
  isSleeping: boolean;
  isHeld: boolean;
  isLooping: boolean;
  isSoftwareGl: boolean;
  facetCount: number;
  activeCausticInstances: number;
  chainLinkCount: number;
  chainSlackMm: number;
  ballPosition: [number, number, number];
  ballVelocity: [number, number, number];
  yawAngleRad: number;
  yawVelocityRad: number;
  sunlitIntensity: number;
  renderPass: RenderPassMode;
}

export interface CrystalPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  cutType: CrystalCutType;
  optical: OpticalConfig;
  wallLight: WallLightConfig;
  physics: ChainPhysicsConfig;
}
