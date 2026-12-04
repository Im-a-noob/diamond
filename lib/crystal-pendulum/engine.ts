import * as THREE from 'three';
import { AnalyticalBeamTracer } from './beam-tracer';
import {
  buildCrystalPolyhedron,
  DEFAULT_RIG_CONFIG,
  evaluateWallSunlight,
} from './geometry';
import {
  computeChainLinkMatrices,
  VerletChainPhysics,
} from './physics';
import {
  CRYSTAL_PRESETS,
  DEFAULT_OPTICAL_CONFIG,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_WALL_LIGHT_CONFIG,
} from './presets';
import {
  buildCausticBeamFrag,
  buildCausticBeamVert,
  buildCausticSubdivisionTemplate,
  buildCrystalRaytraceFrag,
  buildCrystalRaytraceVert,
  buildShadowMaskVert,
  buildSilverFrag,
  buildSilverVert,
  buildWallBakeFrag,
  buildWallBakeVert,
  buildWallCompositeFrag,
  buildWallCompositeVert,
  SHADOW_MASK_CRYSTAL_FRAG,
  SHADOW_MASK_OPAQUE_FRAG,
} from './shaders';
import {
  ChainPhysicsConfig,
  CrystalCutType,
  CrystalPreset,
  OpticalConfig,
  PendulumTelemetry,
  RenderPassMode,
  WallLightConfig,
} from './types';

const MAX_DPR = 2;
const MAX_FRAME_DT = 1 / 20;
const MASK_DPR_CAP = 1.25;
const MASK_BLUR_PX = 1.7;
const PIVOT_TOP_PAD = 0.05;
const MIN_VIEW_HALF_X = 1.9;
const INITIAL_TILT_RAD = -0.27;
const REST_YAW_RAD = 0.5;
const INITIAL_YAW_VEL = 1.5;
const YAW_DRY_FRICTION = 0.006;
const MAX_YAW_VEL = 9;
const SPIN_IMPULSE = 4.2;
const THROW_YAW_COUPLING = 0.5;
const YAW_AWAKE_EPS = 0.004;
const MAX_CHAIN_LINKS = 190;
const LINK_PX_SIZE = 4.6;
const MIN_LINK_WIDTH = 0.0136;
const LINK_SPACING_RATIO = 1.35;
const LINK_TUBE_RATIO = 0.25;
const POINTER_VEL_TAU = 0.03;
const THROW_DECAY_MS = 80;
const THROW_GAIN = 0.6;
const TAP_IMPULSE = 1.1;
const KEY_NUDGE_VEL = 0.9;
const DROP_LIFT_DURATION = 0.9;
const DROP_LIFT_HEIGHT_RATIO = 0.42;
const DROP_LIFT_OFFSET_X = 0.2;
const WIDE_BAKE_RES = 1024;
const BAIL_NODE_OFFSET = 174;
const BALL_NODE_OFFSET = 177;

const _worldMat = new THREE.Matrix4();
const _yawRotMat = new THREE.Matrix4();

function buildSilverCrownLathe(): THREE.LatheGeometry {
  const r = DEFAULT_RIG_CONFIG.radius;
  const polarPt = (angle: number, rad: number) =>
    new THREE.Vector2(Math.sin(angle) * rad, Math.cos(angle) * rad);
  const capAngle = DEFAULT_RIG_CONFIG.capAngle;
  const outerR = r + 0.012;

  return new THREE.LatheGeometry(
    [
      polarPt(capAngle, r + 5e-4),
      polarPt(capAngle, r + 0.004),
      polarPt(capAngle * 0.92, r + 0.006),
      polarPt(capAngle * 0.55, r + 0.008),
      new THREE.Vector2(0.026, outerR),
      new THREE.Vector2(0.017, outerR + 0.006),
      new THREE.Vector2(0.013, outerR + 0.014),
      new THREE.Vector2(
        0.008,
        DEFAULT_RIG_CONFIG.ringAt - DEFAULT_RIG_CONFIG.ringR + 0.003
      ),
      new THREE.Vector2(
        0,
        DEFAULT_RIG_CONFIG.ringAt - DEFAULT_RIG_CONFIG.ringR + 0.005
      ),
    ],
    40
  );
}

function configureStaticMesh<T extends THREE.Object3D>(obj: T): T {
  obj.frustumCulled = false;
  obj.matrixAutoUpdate = false;
  obj.matrixWorldAutoUpdate = false;
  return obj;
}

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface CrystalPendulumEngineOptions {
  presetId?: string;
  reducedMotion?: boolean;
  onShown?: () => void;
  onLost?: () => void;
  onTelemetry?: (telemetry: PendulumTelemetry) => void;
}

export class CrystalPendulumEngine {
  readonly canvas: HTMLCanvasElement;
  readonly isSoftwareGl: boolean;
  readonly lite: boolean;

  onShown: () => void;
  onLost: () => void;
  onTelemetry?: (telemetry: PendulumTelemetry) => void;

  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(
    DEFAULT_RIG_CONFIG.fovDeg,
    1,
    0.1,
    20
  );
  private scene = new THREE.Scene();
  private castScene = new THREE.Scene();
  private causticScene = new THREE.Scene();
  private bakeScene = new THREE.Scene();

  private bakeMesh!: THREE.Mesh;
  private wallMesh!: THREE.Mesh;
  private fob = new THREE.Group();
  private fobCast = new THREE.Group();
  private links!: THREE.InstancedMesh;
  private castLinks!: THREE.InstancedMesh;

  private bakeTarget: THREE.WebGLRenderTarget;
  private wideTarget: THREE.WebGLRenderTarget;
  private maskTarget: THREE.WebGLRenderTarget;
  private patchTarget: THREE.WebGLRenderTarget;

  private rotMat3 = new THREE.Matrix3();
  private crystalMesh: THREE.Mesh | null = null;
  private castCrystalMesh: THREE.Mesh | null = null;
  private beamTracer: AnalyticalBeamTracer | null = null;
  private beamGeom: THREE.InstancedBufferGeometry | null = null;
  private beamInterleaved: THREE.InstancedInterleavedBuffer | null = null;
  private causticMesh: THREE.Mesh | null = null;

  private cutType: CrystalCutType = 'briolette-41';
  private optical: OpticalConfig = { ...DEFAULT_OPTICAL_CONFIG };
  private wallLight: WallLightConfig = { ...DEFAULT_WALL_LIGHT_CONFIG };
  private physicsConfig: ChainPhysicsConfig = { ...DEFAULT_PHYSICS_CONFIG };
  private renderPass: RenderPassMode = 'composite';

  private yaw = REST_YAW_RAD;
  private yawV = 0;
  private uniforms: Record<string, THREE.IUniform>;
  private bakeHalf = new THREE.Vector2(1, 1);
  private half = new THREE.Vector2(1, 1);
  private at = new THREE.Vector3();
  private axis = new THREE.Vector3(0, 1, 0);
  private eye = new THREE.Vector3();
  private maskPx = new THREE.Vector2();

  private disposables: Array<{ dispose: () => void }> = [];
  private chain: VerletChainPhysics;
  private low = -0.35;
  private linkW = MIN_LINK_WIDTH;
  private linkN = 0;
  private pivotY = 1;
  private restY = DEFAULT_RIG_CONFIG.restY;

  private frameId = 0;
  private lastTime = 0;
  private fpsSmoothed = 60;
  private lastTelemetryTime = 0;
  private visible = true;
  private sized = false;
  private shown = false;
  private dead = false;
  private reduced = false;
  private rect = { width: 1, height: 1, dpr: 1 };
  private cleanups: Array<() => void> = [];

  private held = false;
  private pointerId = -1;
  private downClientX = 0;
  private downClientY = 0;
  private downTime = 0;
  private offX = 0;
  private offY = 0;
  private px = 0;
  private py = 0;
  private lastMs = 0;
  private vx = 0;
  private vy = 0;
  private autoLiftTime = -1;
  private fromX = 0;
  private fromY = 0;

  constructor(
    canvas: HTMLCanvasElement,
    options: CrystalPendulumEngineOptions = {}
  ) {
    this.canvas = canvas;
    this.isSoftwareGl = detectSoftwareWebGL();
    const isCoarseOrSmall =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse), (max-width: 700px)').matches;
    this.lite = this.isSoftwareGl || isCoarseOrSmall;
    this.reduced = Boolean(options.reducedMotion);
    this.onShown = options.onShown || (() => {});
    this.onLost = options.onLost || (() => {});
    this.onTelemetry = options.onTelemetry;

    if (options.presetId) {
      const found = CRYSTAL_PRESETS.find((p) => p.id === options.presetId);
      if (found) {
        this.cutType = found.cutType;
        this.optical = { ...found.optical };
        this.wallLight = { ...found.wallLight };
        this.physicsConfig = { ...found.physics };
      }
    }

    if (!this.reduced) {
      this.yawV = INITIAL_YAW_VEL;
    }

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    const hasFloatTarget =
      renderer.extensions.has('EXT_color_buffer_float') ||
      renderer.extensions.has('EXT_color_buffer_half_float');

    renderer.debug.checkShaderErrors = false;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(1);
    this.renderer = renderer;

    const polyData = buildCrystalPolyhedron(this.cutType);
    this.low = polyData.low;
    this.chain = new VerletChainPhysics({
      planes: polyData.planes,
      count: polyData.count,
      bound: polyData.bound,
      cap: 0.02,
    });
    this.chain.gravity = this.physicsConfig.gravity;

    const msaaSamples = this.isSoftwareGl ? 0 : 4;
    this.bakeTarget = this.createTarget(4, 4, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.wideTarget = this.createTarget(
      this.isSoftwareGl ? 512 : WIDE_BAKE_RES,
      this.isSoftwareGl ? 512 : WIDE_BAKE_RES,
      {
        minFilter: THREE.LinearMipmapLinearFilter,
        generateMipmaps: true,
      }
    );
    this.maskTarget = this.createTarget(4, 4, {
      format: THREE.RGFormat,
      samples: msaaSamples,
    });
    this.patchTarget = this.createTarget(4, 4, {
      type: hasFloatTarget ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: msaaSamples,
      minFilter: THREE.LinearMipmapLinearFilter,
      generateMipmaps: true,
    });

    this.uniforms = {
      uBall: { value: this.at },
      uEye: { value: this.eye },
      uMaskPx: { value: this.maskPx },
      uLit: { value: 0 },
      uBake: { value: this.bakeTarget.texture },
      uWide: { value: this.wideTarget.texture },
      uMask: { value: this.maskTarget.texture },
      uPatch: { value: this.patchTarget.texture },
      uRot: { value: this.rotMat3 },
      uPlanes: { value: polyData.planes },
      uIor: { value: this.optical.ior },
      uSpread: { value: this.optical.spread },
      uWave: { value: this.optical.wave },
      uBevel: { value: this.optical.bevel },
      uBubbles: { value: this.optical.bubbles },
      uCloud: { value: this.optical.cloud },
      uContrast: { value: this.optical.contrast },
      uPrism: { value: this.optical.prism },
      uInner: { value: this.optical.inner },
      uAbsorb: {
        value: new THREE.Vector3(
          this.optical.absorb[0],
          this.optical.absorb[1],
          this.optical.absorb[2]
        ),
      },
      uGain: { value: this.optical.gain },
      uGlow: { value: this.optical.glow },
      uChroma: { value: this.optical.chroma },
      uShade: { value: this.optical.shade },
      uPassMode: { value: 0 },
    };

    this.initScenes(polyData);
    this.attachEvents();
    this.wake();
  }

  private initScenes(polyData: ReturnType<typeof buildCrystalPolyhedron>): void {
    // 1. Fullscreen triangle for baking plaster wall texture
    const triGeom = this.keep(new THREE.BufferGeometry());
    triGeom.setDrawRange(0, 3);
    const bakeMat = this.createShaderMat(
      buildWallBakeVert(this.wallLight),
      buildWallBakeFrag(this.wallLight),
      { uHalf: { value: this.bakeHalf } }
    );
    this.bakeMesh = configureStaticMesh(new THREE.Mesh(triGeom, bakeMat));
    this.bakeScene.add(this.bakeMesh);

    // 2. Wall composite quad
    this.wallMesh = configureStaticMesh(
      new THREE.Mesh(
        this.keep(new THREE.PlaneGeometry(2, 2)),
        this.createShaderMat(
          buildWallCompositeVert(this.wallLight),
          buildWallCompositeFrag(this.wallLight),
          this.uniforms
        )
      )
    );
    this.scene.add(this.wallMesh);

    // 3. Silver crown cap & bail ring + instanced chain links
    const silverMat = this.createShaderMat(
      buildSilverVert(this.wallLight, false),
      buildSilverFrag(this.wallLight),
      this.uniforms,
      { depthTest: true, depthWrite: true }
    );
    const silverLinkMat = this.createShaderMat(
      buildSilverVert(this.wallLight, true),
      buildSilverFrag(this.wallLight),
      this.uniforms,
      { depthTest: true, depthWrite: true }
    );
    const maskOpaqueMat = this.createShaderMat(
      buildShadowMaskVert(this.wallLight, false),
      SHADOW_MASK_OPAQUE_FRAG,
      {}
    );
    const maskLinkMat = this.createShaderMat(
      buildShadowMaskVert(this.wallLight, true),
      SHADOW_MASK_OPAQUE_FRAG,
      {}
    );

    const capGeom = this.keep(buildSilverCrownLathe());
    const ringGeom = this.keep(
      new THREE.TorusGeometry(DEFAULT_RIG_CONFIG.ringR, 0.0055, 14, 32)
    );
    ringGeom.translate(0, DEFAULT_RIG_CONFIG.ringAt, 0);

    const linkGeom = this.keep(
      new THREE.TorusGeometry(
        0.5 - LINK_TUBE_RATIO * 0.5,
        LINK_TUBE_RATIO * 0.5,
        12,
        24
      )
    );
    linkGeom.scale(1, LINK_SPACING_RATIO, 1);

    this.fob.add(
      configureStaticMesh(new THREE.Mesh(capGeom, silverMat)),
      configureStaticMesh(new THREE.Mesh(ringGeom, silverMat))
    );
    this.fobCast.add(
      configureStaticMesh(new THREE.Mesh(capGeom, maskOpaqueMat)),
      configureStaticMesh(new THREE.Mesh(ringGeom, maskOpaqueMat))
    );

    this.links = configureStaticMesh(
      new THREE.InstancedMesh(linkGeom, silverLinkMat, MAX_CHAIN_LINKS)
    );
    this.links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.castLinks = configureStaticMesh(
      new THREE.InstancedMesh(linkGeom, maskLinkMat, MAX_CHAIN_LINKS)
    );
    this.castLinks.instanceMatrix = this.links.instanceMatrix;

    this.scene.add(this.fob, this.links);
    this.castScene.add(this.fobCast, this.castLinks);

    // 4. Mount crystal polyhedron & caustic beam tracer
    this.mountCrystalGeometry(polyData);
  }

  private mountCrystalGeometry(
    polyData: ReturnType<typeof buildCrystalPolyhedron>
  ): void {
    if (this.crystalMesh) {
      this.scene.remove(this.crystalMesh);
      this.crystalMesh.geometry.dispose();
      (this.crystalMesh.material as THREE.Material).dispose();
    }
    if (this.castCrystalMesh) {
      this.fobCast.remove(this.castCrystalMesh);
      (this.castCrystalMesh.material as THREE.Material).dispose();
    }
    if (this.causticMesh) {
      this.causticScene.remove(this.causticMesh);
      this.causticMesh.geometry.dispose();
      (this.causticMesh.material as THREE.Material).dispose();
    }

    this.uniforms.uPlanes.value = polyData.planes;
    this.low = polyData.low;
    this.chain.setBody({
      planes: polyData.planes,
      count: polyData.count,
      bound: polyData.bound,
      cap: 0.02,
    });

    const crystalGeom = new THREE.BufferGeometry();
    crystalGeom.setAttribute(
      'position',
      new THREE.BufferAttribute(polyData.positions, 3)
    );
    crystalGeom.setAttribute(
      'normal',
      new THREE.BufferAttribute(polyData.normals, 3)
    );

    const sampleCount = this.isSoftwareGl ? 3 : this.lite ? 4 : 8;
    const crystalMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: buildCrystalRaytraceVert(this.wallLight),
      fragmentShader: buildCrystalRaytraceFrag(
        polyData.count,
        sampleCount,
        this.optical,
        this.wallLight
      ),
      uniforms: this.uniforms,
      depthTest: true,
      depthWrite: true,
      blending: THREE.NoBlending,
    });

    this.crystalMesh = configureStaticMesh(
      new THREE.Mesh(crystalGeom, crystalMat)
    );
    this.scene.add(this.crystalMesh);

    const castMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: buildShadowMaskVert(this.wallLight, false),
      fragmentShader: SHADOW_MASK_CRYSTAL_FRAG,
      uniforms: {},
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      side: THREE.DoubleSide,
    });
    this.castCrystalMesh = configureStaticMesh(
      new THREE.Mesh(crystalGeom, castMat)
    );
    this.castCrystalMesh.renderOrder = -1;
    this.fobCast.add(this.castCrystalMesh);

    const { data: subdivVerts, bands } = buildCausticSubdivisionTemplate(
      this.lite,
      this.optical.bands
    );
    const causticMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: buildCausticBeamVert(this.wallLight, bands),
      fragmentShader: buildCausticBeamFrag(this.wallLight),
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      side: THREE.DoubleSide,
    });

    this.beamTracer = new AnalyticalBeamTracer(
      polyData.planes,
      polyData.count,
      polyData.polys,
      this.lite,
      this.optical,
      this.wallLight
    );
    this.beamInterleaved = new THREE.InstancedInterleavedBuffer(
      this.beamTracer.data,
      24
    ).setUsage(THREE.DynamicDrawUsage);

    this.beamGeom = new THREE.InstancedBufferGeometry();
    this.beamGeom.setAttribute(
      'position',
      new THREE.BufferAttribute(subdivVerts, 3)
    );

    const attrNames = [
      'aA',
      'aB',
      'aC',
      'aRed',
      'aViolet',
      'aIn',
      'aLight',
      'aBand',
    ];
    attrNames.forEach((name, idx) => {
      if (this.beamInterleaved && this.beamGeom) {
        this.beamGeom.setAttribute(
          name,
          new THREE.InterleavedBufferAttribute(
            this.beamInterleaved,
            3,
            idx * 3
          )
        );
      }
    });

    this.causticMesh = configureStaticMesh(
      new THREE.Mesh(this.beamGeom, causticMat)
    );
    this.causticScene.add(this.causticMesh);
  }

  private attachEvents(): void {
    const canvas = this.canvas;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.dead = true;
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
      this.onLost();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

    const resizeObserver = new ResizeObserver(([entry]) => {
      const cr = entry.contentRect;
      this.setSize(
        cr.width || canvas.clientWidth || 1,
        cr.height || canvas.clientHeight || 1,
        window.devicePixelRatio || 1
      );
    });
    resizeObserver.observe(canvas);

    const onPointerDown = (e: PointerEvent) => {
      if (this.pointerId !== -1) return;
      this.pointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer capture error
      }
      canvas.style.cursor = 'grabbing';
      const bounds = canvas.getBoundingClientRect();
      this.downClientX = e.clientX;
      this.downClientY = e.clientY;
      this.downTime = performance.now();
      this.handleDown(
        e.clientX - bounds.left,
        e.clientY - bounds.top,
        e.timeStamp
      );
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return;
      const bounds = canvas.getBoundingClientRect();
      this.handleMove(
        e.clientX - bounds.left,
        e.clientY - bounds.top,
        e.timeStamp
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = -1;
      canvas.style.cursor = '';
      const isTap =
        performance.now() - this.downTime < 250 &&
        Math.hypot(
          e.clientX - this.downClientX,
          e.clientY - this.downClientY
        ) < 6;
      const bounds = canvas.getBoundingClientRect();
      this.handleUp(
        e.clientX - bounds.left,
        e.clientY - bounds.top,
        isTap,
        e.timeStamp
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') {
        return;
      }
      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'Enter' ||
        e.key === ' '
      ) {
        if (document.activeElement === canvas) {
          e.preventDefault();
        }
        this.handleKey(e.key);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    canvas.addEventListener('pointerup', onPointerUp, { passive: true });
    canvas.addEventListener('pointercancel', onPointerUp, { passive: true });
    canvas.addEventListener('keydown', onKeyDown);

    this.cleanups.push(
      () => canvas.removeEventListener('webglcontextlost', onContextLost),
      () => resizeObserver.disconnect(),
      () => canvas.removeEventListener('pointerdown', onPointerDown),
      () => canvas.removeEventListener('pointermove', onPointerMove),
      () => canvas.removeEventListener('pointerup', onPointerUp),
      () => canvas.removeEventListener('pointercancel', onPointerUp),
      () => canvas.removeEventListener('keydown', onKeyDown)
    );
  }

  private keep<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private createTarget(
    w: number,
    h: number,
    opts: THREE.RenderTargetOptions
  ): THREE.WebGLRenderTarget {
    return this.keep(
      new THREE.WebGLRenderTarget(w, h, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        generateMipmaps: false,
        ...opts,
      })
    );
  }

  private createShaderMat(
    vertexShader: string,
    fragmentShader: string,
    uniforms: Record<string, THREE.IUniform>,
    extra: Partial<THREE.ShaderMaterialParameters> = {}
  ): THREE.RawShaderMaterial {
    return this.keep(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        ...extra,
      })
    );
  }

  setSize(width: number, height: number, dpr: number): void {
    this.rect.width = Math.max(1, width);
    this.rect.height = Math.max(1, height);
    this.rect.dpr = this.isSoftwareGl ? 1 : Math.min(dpr || 1, MAX_DPR);
    this.sized = false;
    this.wake();
  }

  private worldX(px: number): number {
    const scale =
      (this.eye.z - DEFAULT_RIG_CONFIG.ballZ) / Math.max(this.eye.z, 0.1);
    return ((px / this.rect.width) * 2 - 1) * this.half.x * scale;
  }

  private worldY(py: number): number {
    const scale =
      (this.eye.z - DEFAULT_RIG_CONFIG.ballZ) / Math.max(this.eye.z, 0.1);
    return (1 - (py / this.rect.height) * 2) * this.half.y * scale;
  }

  handleDown(x: number, y: number, ms: number): void {
    this.autoLiftTime = -1;
    this.px = this.worldX(x);
    this.py = this.worldY(y);
    const p = this.chain.p;
    this.offX = p[BALL_NODE_OFFSET] - this.px;
    this.offY = p[BALL_NODE_OFFSET + 1] - this.py;
    this.vx = 0;
    this.vy = 0;
    this.lastMs = ms;
    this.held = true;
    this.chain.held = true;
    this.chain.calm = false;
    this.holdAt(p[BALL_NODE_OFFSET], p[BALL_NODE_OFFSET + 1]);
    this.wake();
  }

  private holdAt(wx: number, wy: number): void {
    const scale =
      (this.eye.z - DEFAULT_RIG_CONFIG.ballZ) / Math.max(this.eye.z, 0.1);
    const maxX = Math.max(
      0.1,
      this.half.x * scale - DEFAULT_RIG_CONFIG.radius
    );
    const maxY = this.half.y * scale - DEFAULT_RIG_CONFIG.arm;
    const minY = -this.half.y * scale - this.low;
    this.chain.aim(
      Math.max(-maxX, Math.min(maxX, wx)),
      Math.max(minY, Math.min(maxY, wy)),
      DEFAULT_RIG_CONFIG.ballZ
    );
  }

  handleMove(x: number, y: number, ms: number): void {
    if (!this.held) return;
    const wx = this.worldX(x);
    const wy = this.worldY(y);
    const dt = (ms - this.lastMs) / 1000;
    if (dt > 0) {
      const alpha = 1 - Math.exp(-dt / POINTER_VEL_TAU);
      this.vx += ((wx - this.px) / dt - this.vx) * alpha;
      this.vy += ((wy - this.py) / dt - this.vy) * alpha;
      if (!this.reduced) {
        this.yawV += (wx - this.px) * THROW_YAW_COUPLING * 4;
      }
      this.lastMs = ms;
      this.px = wx;
      this.py = wy;
    }
    this.holdAt(wx + this.offX, wy + this.offY);
    this.wake();
  }

  handleUp(x: number, y: number, isTap: boolean, ms: number): void {
    if (!this.held) return;
    this.held = false;
    if (this.reduced) {
      this.settle();
      return;
    }
    const ageDecay =
      Math.exp(-Math.max(0, ms - this.lastMs) / THROW_DECAY_MS) * THROW_GAIN;
    this.chain.held = false;
    this.chain.throw(this.vx * ageDecay, this.vy * ageDecay);
    this.yawV += this.vx * ageDecay * THROW_YAW_COUPLING;

    if (isTap) {
      const wx = this.worldX(x);
      const wy = this.worldY(y);
      this.yawV +=
        SPIN_IMPULSE *
        0.5 *
        (wx >= this.chain.p[BALL_NODE_OFFSET] ? 1 : -1);
      const dx = this.chain.p[BALL_NODE_OFFSET] - wx;
      const dy = this.chain.p[BALL_NODE_OFFSET + 1] - wy;
      const pushScale =
        TAP_IMPULSE /
        Math.max(Math.hypot(dx, dy), DEFAULT_RIG_CONFIG.radius * 0.6);
      this.chain.push(
        dx * pushScale,
        Math.max(dy * pushScale, 0) * 0.6,
        -0.25
      );
    }
    this.wake();
  }

  handleKey(key: string): void {
    if (key === 'ArrowLeft') this.nudge(-KEY_NUDGE_VEL, 0);
    else if (key === 'ArrowRight') this.nudge(KEY_NUDGE_VEL, 0);
    else if (key === 'ArrowUp') this.nudge(0, -0.54);
    else if (key === 'ArrowDown') this.nudge(0, KEY_NUDGE_VEL * 0.6);
    else if (key === ' ') this.spin();
    else if (key === 'Enter') this.drop();
  }

  nudge(vx: number, vz: number, vy = 0): void {
    if (this.held || this.reduced || this.autoLiftTime >= 0) return;
    this.chain.push(vx, vy, vz);
    this.wake();
  }

  drop(): void {
    if (this.held || this.autoLiftTime >= 0 || this.reduced) return;
    this.fromX = this.chain.p[BALL_NODE_OFFSET];
    this.fromY = this.chain.p[BALL_NODE_OFFSET + 1];
    this.autoLiftTime = 0;
    this.chain.held = true;
    this.wake();
  }

  spin(impulse = SPIN_IMPULSE): void {
    if (this.reduced) return;
    this.yawV += impulse * (this.yawV < 0 ? -1 : 1);
    this.wake();
  }

  throwLoop(): void {
    if (this.reduced) return;
    this.autoLiftTime = -1;
    this.held = false;
    this.chain.held = false;
    this.chain.throw(7.2, 2.8);
    this.yawV += 3.6;
    this.wake();
  }

  settle(): void {
    this.chain.held = true;
    this.chain.calm = true;
    this.chain.aim(
      DEFAULT_RIG_CONFIG.pivotX,
      this.restY,
      DEFAULT_RIG_CONFIG.ballZ
    );
    this.wake();
  }

  setRenderPass(mode: RenderPassMode): void {
    this.renderPass = mode;
    const modeInt =
      mode === 'composite'
        ? 0
        : mode === 'caustics'
          ? 1
          : mode === 'shadow-mask'
            ? 2
            : 3;
    this.uniforms.uPassMode.value = modeInt;
    this.wake();
  }

  setCutType(cutType: CrystalCutType): void {
    if (this.cutType === cutType) return;
    this.cutType = cutType;
    const polyData = buildCrystalPolyhedron(cutType);
    this.mountCrystalGeometry(polyData);
    this.spin(2.4);
    this.wake();
  }

  updateOpticalConfig(partial: Partial<OpticalConfig>): void {
    this.optical = { ...this.optical, ...partial };
    this.uniforms.uIor.value = this.optical.ior;
    this.uniforms.uSpread.value = this.optical.spread;
    this.uniforms.uWave.value = this.optical.wave;
    this.uniforms.uBevel.value = this.optical.bevel;
    this.uniforms.uBubbles.value = this.optical.bubbles;
    this.uniforms.uCloud.value = this.optical.cloud;
    this.uniforms.uContrast.value = this.optical.contrast;
    this.uniforms.uPrism.value = this.optical.prism;
    this.uniforms.uInner.value = this.optical.inner;
    this.uniforms.uGain.value = this.optical.gain;
    this.uniforms.uGlow.value = this.optical.glow;
    this.uniforms.uChroma.value = this.optical.chroma;
    this.uniforms.uShade.value = this.optical.shade;
    (this.uniforms.uAbsorb.value as THREE.Vector3).set(
      this.optical.absorb[0],
      this.optical.absorb[1],
      this.optical.absorb[2]
    );
    this.beamTracer?.updateConfig(this.optical, this.wallLight);
    this.chain.still = 0;
    this.wake();
  }

  updateGravity(gravity: number): void {
    this.physicsConfig.gravity = gravity;
    this.chain.gravity = gravity;
    this.chain.still = 0;
    this.wake();
  }

  applyPreset(preset: CrystalPreset): void {
    const cutChanged = this.cutType !== preset.cutType;
    this.cutType = preset.cutType;
    this.optical = { ...preset.optical };
    this.wallLight = { ...preset.wallLight };
    this.physicsConfig = { ...preset.physics };
    this.chain.gravity = this.physicsConfig.gravity;

    // Update bake material for new wall light bands/colors
    const bakeMat = this.bakeMesh.material as THREE.RawShaderMaterial;
    bakeMat.vertexShader = buildWallBakeVert(this.wallLight);
    bakeMat.fragmentShader = buildWallBakeFrag(this.wallLight);
    bakeMat.needsUpdate = true;

    const wallMat = this.wallMesh.material as THREE.RawShaderMaterial;
    wallMat.vertexShader = buildWallCompositeVert(this.wallLight);
    wallMat.fragmentShader = buildWallCompositeFrag(this.wallLight);
    wallMat.needsUpdate = true;

    if (cutChanged) {
      const polyData = buildCrystalPolyhedron(this.cutType);
      this.mountCrystalGeometry(polyData);
    }

    this.updateOpticalConfig(this.optical);
    this.sized = false;
    this.spin(2.8);
    this.wake();
  }

  private stepAutoLift(dt: number): void {
    if (this.autoLiftTime < 0) return;
    this.autoLiftTime += dt;
    if (this.autoLiftTime >= 1.25) {
      this.autoLiftTime = -1;
      this.chain.held = false;
      return;
    }
    const t = Math.min(1, this.autoLiftTime / DROP_LIFT_DURATION);
    const quintic = t * t * t * (t * (t * 6 - 15) + 10);
    const offsetX =
      this.fromX >= DEFAULT_RIG_CONFIG.pivotX ? DROP_LIFT_OFFSET_X : -0.2;
    const targetX = DEFAULT_RIG_CONFIG.pivotX + offsetX;
    const targetY =
      this.restY + this.chain.length * DROP_LIFT_HEIGHT_RATIO;
    this.chain.aim(
      this.fromX + (targetX - this.fromX) * quintic,
      this.fromY + (targetY - this.fromY) * quintic,
      DEFAULT_RIG_CONFIG.ballZ
    );
  }

  private stepYawTurn(dt: number): boolean {
    const steps = Math.ceil(dt * 240);
    const stepDt = steps ? dt / steps : 0;
    const damp = (2 * Math.LN2) / this.physicsConfig.yawHalfLife;
    const freq = this.physicsConfig.yawFreq;

    for (let i = 0; i < steps; i++) {
      let nextV =
        this.yawV +
        (-freq * freq * (this.yaw - REST_YAW_RAD) - damp * this.yawV) * stepDt;
      const dry = YAW_DRY_FRICTION * stepDt;
      nextV =
        Math.abs(nextV) > dry ? nextV - Math.sign(nextV) * dry : 0;
      this.yawV = Math.max(-MAX_YAW_VEL, Math.min(MAX_YAW_VEL, nextV));
      this.yaw += this.yawV * stepDt;
    }
    return (
      Math.abs(this.yawV) > YAW_AWAKE_EPS ||
      Math.abs(this.yaw - REST_YAW_RAD) > YAW_AWAKE_EPS * 3
    );
  }

  private updatePose(): void {
    const out = this.chain.out;
    this.at.set(
      out[BALL_NODE_OFFSET],
      out[BALL_NODE_OFFSET + 1],
      out[BALL_NODE_OFFSET + 2]
    );
    this.axis
      .set(
        out[BAIL_NODE_OFFSET] - out[BALL_NODE_OFFSET],
        out[BAIL_NODE_OFFSET + 1] - out[BALL_NODE_OFFSET + 1],
        out[BAIL_NODE_OFFSET + 2] - out[BALL_NODE_OFFSET + 2]
      )
      .normalize();

    const [kx, ky, kz] = this.wallLight.sunDirection;
    const zProj = this.at.z / -kz;
    const litVal = evaluateWallSunlight(
      this.at.x + kx * zProj,
      this.at.y + ky * zProj,
      this.wallLight
    );
    this.uniforms.uLit.value = litVal;

    const ax = this.axis;
    let rx = ax.y;
    let ry = -ax.x;
    const rLen = Math.hypot(rx, ry);
    if (rLen < 1e-4) {
      rx = 1;
      ry = 0;
    } else {
      rx /= rLen;
      ry /= rLen;
    }
    const bx = ry * ax.z;
    const by = -rx * ax.z;
    const bz = rx * ax.y - ry * ax.x;
    const pos = this.at;

    _worldMat.set(
      rx,
      ax.x,
      bx,
      pos.x,
      ry,
      ax.y,
      by,
      pos.y,
      0,
      ax.z,
      bz,
      pos.z,
      0,
      0,
      0,
      1
    );
    _worldMat.multiply(_yawRotMat.makeRotationY(this.yaw));
    this.rotMat3.setFromMatrix4(_worldMat);
    this.crystalMesh?.matrixWorld.copy(_worldMat);

    if (this.beamTracer && this.beamGeom && this.beamInterleaved) {
      this.beamTracer.trace(this.rotMat3.elements, pos.x, pos.y, pos.z);
      this.beamInterleaved.needsUpdate = true;
      this.beamGeom.instanceCount = this.beamTracer.count;
    }

    this.syncGroupMatrix(this.fob);
    this.syncGroupMatrix(this.fobCast);

    computeChainLinkMatrices(
      out,
      this.links.instanceMatrix.array as Float32Array,
      this.linkN,
      this.linkW
    );
    this.links.instanceMatrix.needsUpdate = true;
  }

  private syncGroupMatrix(group: THREE.Group): void {
    group.matrixWorld.copy(_worldMat);
    for (let i = 0; i < group.children.length; i++) {
      group.children[i].matrixWorld.copy(_worldMat);
    }
  }

  private draw(): void {
    const r = this.renderer;
    const cam = this.camera;

    // Pass 2: Polychromatic Caustic Beams -> patchTarget
    r.setRenderTarget(this.patchTarget);
    r.clear(true, false, false);
    r.render(this.causticScene, cam);

    // Pass 3: Solar Shadow Mask -> maskTarget
    r.setRenderTarget(this.maskTarget);
    r.clear(true, false, false);
    r.render(this.castScene, cam);

    // Pass 4: Composite Scene -> Default Framebuffer
    r.setRenderTarget(null);
    r.clear(true, true, false);
    if (this.renderPass === 'composite') {
      r.render(this.scene, cam);
    } else {
      // When inspecting an individual pass buffer, render only the wall quad
      this.fob.visible = false;
      this.links.visible = false;
      if (this.crystalMesh) this.crystalMesh.visible = false;
      r.render(this.scene, cam);
      this.fob.visible = true;
      this.links.visible = true;
      if (this.crystalMesh) this.crystalMesh.visible = true;
    }
  }

  private performResize(): void {
    const { width, height, dpr } = this.rect;
    const r = this.renderer;
    const pixelW = Math.max(1, Math.round(width * dpr));
    const pixelH = Math.max(1, Math.round(height * dpr));
    const dom = r.domElement;
    if (dom.width !== pixelW || dom.height !== pixelH) {
      r.setSize(pixelW, pixelH, false);
    }

    const aspect = width / height;
    const halfH = Math.max(
      DEFAULT_RIG_CONFIG.fitH / 2,
      DEFAULT_RIG_CONFIG.fitW / 2 / aspect
    );
    const camZ =
      halfH / Math.tan((DEFAULT_RIG_CONFIG.fovDeg * Math.PI) / 360);
    this.half.set(halfH * aspect, halfH);
    this.eye.set(0, 0, camZ);

    const cam = this.camera;
    cam.aspect = aspect;
    cam.far = camZ + 1;
    cam.position.copy(this.eye);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    this.wallMesh.matrixWorld.makeScale(this.half.x, this.half.y, 1);

    const targetRestY =
      aspect < 0.8
        ? DEFAULT_RIG_CONFIG.tallRestY
        : DEFAULT_RIG_CONFIG.restY;
    const [ , ky, kz] = this.wallLight.sunDirection;
    const targetPivotY =
      halfH + (DEFAULT_RIG_CONFIG.ballZ * ky) / kz + PIVOT_TOP_PAD;

    if (
      targetPivotY !== this.pivotY ||
      targetRestY !== this.restY ||
      !this.chain.length
    ) {
      const isFirstRig = !this.chain.length;
      this.pivotY = targetPivotY;
      this.restY = targetRestY;
      this.chain.rig(targetPivotY, targetPivotY - targetRestY);
      if (isFirstRig && !this.reduced) {
        this.chain.tilt(INITIAL_TILT_RAD);
      }
      if (this.reduced && !this.held) {
        this.settle();
      }
    }

    const pxPerUnit =
      (height / (2 * halfH)) *
      (camZ / (camZ - DEFAULT_RIG_CONFIG.ballZ));
    const chainSpan = targetPivotY - targetRestY - DEFAULT_RIG_CONFIG.arm;
    this.linkW = Math.max(MIN_LINK_WIDTH, LINK_PX_SIZE / pxPerUnit);
    this.linkN = Math.min(
      MAX_CHAIN_LINKS,
      Math.round(chainSpan / (this.linkW * LINK_SPACING_RATIO))
    );
    this.chain.thick = this.linkW * 0.5 + 0.0015;

    const zRatio = (camZ - DEFAULT_RIG_CONFIG.ballZ) / camZ;
    this.chain.view[0] = Math.max(
      MIN_VIEW_HALF_X,
      this.half.x * zRatio - DEFAULT_RIG_CONFIG.radius * 0.6
    );
    this.chain.view[1] = halfH * zRatio - DEFAULT_RIG_CONFIG.arm * 0.6;
    this.links.count = this.linkN;
    this.castLinks.count = this.linkN;

    const maskDpr = Math.min(dpr, MASK_DPR_CAP);
    this.maskTarget.setSize(
      Math.max(1, Math.round(width * maskDpr)),
      Math.max(1, Math.round(height * maskDpr))
    );
    this.patchTarget.setSize(this.maskTarget.width, this.maskTarget.height);
    this.maskPx.set(MASK_BLUR_PX / width, MASK_BLUR_PX / height);

    this.bakeTarget.setSize(pixelW, pixelH);
    this.bakeHalf.copy(this.half);
    r.setRenderTarget(this.bakeTarget);
    r.render(this.bakeScene, cam);

    this.bakeHalf.set(5, 5);
    r.setRenderTarget(this.wideTarget);
    r.render(this.bakeScene, cam);

    r.setRenderTarget(null);
    this.sized = true;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.dead) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  wake(): void {
    if (!this.frameId && this.visible && !this.dead) {
      this.frameId = requestAnimationFrame(this.frame);
    }
  }

  private frame = (now: number): void => {
    this.frameId = 0;
    if (!this.visible || this.dead) return;

    const rawDt = this.lastTime ? Math.max(0, (now - this.lastTime) / 1000) : 0;
    if (rawDt > 0.001) {
      const instFps = Math.min(120, 1 / rawDt);
      this.fpsSmoothed = this.fpsSmoothed * 0.88 + instFps * 0.12;
    }
    const dt = Math.min(MAX_FRAME_DT, rawDt);
    this.lastTime = now;

    if (!this.sized) {
      this.performResize();
    }

    this.stepAutoLift(dt);
    const yawActive = this.stepYawTurn(dt);
    const chainActive = this.chain.advance(dt, this.yaw);
    this.updatePose();
    this.draw();

    if (!this.shown) {
      this.shown = true;
      this.onShown();
    }

    const stillActive = chainActive || yawActive || this.autoLiftTime >= 0;

    if (this.onTelemetry && (now - this.lastTelemetryTime > 110 || !stillActive)) {
      this.lastTelemetryTime = now;
      this.onTelemetry(this.getTelemetry(!stillActive));
    }

    if (stillActive) {
      if (this.isSoftwareGl) {
        this.afterDraw(() => {
          if (!this.dead && this.visible) {
            this.frame(performance.now());
          }
        });
      } else {
        this.wake();
      }
    } else {
      this.lastTime = 0;
    }
  };

  getTelemetry(isSleeping = this.frameId === 0): PendulumTelemetry {
    const p = this.chain.out;
    const distFromPivot = Math.hypot(
      p[BALL_NODE_OFFSET] - DEFAULT_RIG_CONFIG.pivotX,
      p[BALL_NODE_OFFSET + 1] - this.pivotY,
      p[BALL_NODE_OFFSET + 2] - DEFAULT_RIG_CONFIG.ballZ
    );
    const slackUnits = Math.max(0, this.chain.length - distFromPivot);
    // 0.44 world units = 64mm crystal diameter => ~145.45 mm per world unit
    const slackMm = Math.round(slackUnits * 145.45 * 10) / 10;

    return {
      fps: Math.round(this.fpsSmoothed),
      isSleeping,
      isHeld: this.held,
      isLooping: this.chain.loops(),
      isSoftwareGl: this.isSoftwareGl,
      facetCount: this.chain.body.count,
      activeCausticInstances: this.beamTracer?.count ?? 0,
      chainLinkCount: this.linkN,
      chainSlackMm: slackMm,
      ballPosition: [
        Math.round(p[BALL_NODE_OFFSET] * 1000) / 1000,
        Math.round(p[BALL_NODE_OFFSET + 1] * 1000) / 1000,
        Math.round(p[BALL_NODE_OFFSET + 2] * 1000) / 1000,
      ],
      ballVelocity: [
        Math.round(this.chain.v[0] * 100) / 100,
        Math.round(this.chain.v[1] * 100) / 100,
        Math.round(this.chain.v[2] * 100) / 100,
      ],
      yawAngleRad: Math.round(this.yaw * 100) / 100,
      yawVelocityRad: Math.round(this.yawV * 100) / 100,
      sunlitIntensity:
        Math.round((this.uniforms.uLit.value as number) * 100),
      renderPass: this.renderPass,
    };
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.frameId = 0;
    this.cleanups.forEach((fn) => fn());
    this.cleanups.length = 0;
    this.links.dispose();
    this.castLinks.dispose();
    this.crystalMesh?.geometry.dispose();
    (this.crystalMesh?.material as THREE.Material)?.dispose();
    (this.castCrystalMesh?.material as THREE.Material)?.dispose();
    this.causticMesh?.geometry.dispose();
    (this.causticMesh?.material as THREE.Material)?.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.renderer.dispose();
  }
}

export function createCrystalPendulum(
  canvas: HTMLCanvasElement,
  options?: CrystalPendulumEngineOptions
): CrystalPendulumEngine {
  return new CrystalPendulumEngine(canvas, options);
}
