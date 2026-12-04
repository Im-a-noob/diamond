'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Layers,
  Play,
  RotateCw,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  CRYSTAL_PRESETS,
  CrystalCutType,
  CrystalPendulumEngine,
  CrystalPreset,
  OpticalConfig,
  PendulumTelemetry,
  RenderPassMode,
} from '@/lib/crystal-pendulum';

interface PendulumStageProps {
  activePreset: CrystalPreset;
  cutType: CrystalCutType;
  optical: OpticalConfig;
  gravity: number;
  renderPass: RenderPassMode;
  onSelectPreset: (preset: CrystalPreset) => void;
  onChangeCutType: (cut: CrystalCutType) => void;
  onChangeOptical: (partial: Partial<OpticalConfig>) => void;
  onChangeGravity: (g: number) => void;
  onChangeRenderPass: (pass: RenderPassMode) => void;
  engineRef: React.MutableRefObject<CrystalPendulumEngine | null>;
}

const CUT_OPTIONS: Array<{ id: CrystalCutType; label: string; facets: string }> = [
  { id: 'briolette-41', label: '018 Briolette', facets: '41 mặt' },
  { id: 'pendeloque-57', label: 'Royal Pendeloque', facets: '57 mặt' },
  { id: 'emerald-26', label: 'Step-Cut Prism', facets: '26 mặt' },
  { id: 'stardrop-49', label: 'Star Drop', facets: '49 mặt' },
];

const RENDER_PASS_OPTIONS: Array<{
  id: RenderPassMode;
  label: string;
  buffer: string;
}> = [
  { id: 'composite', label: '04. Final Composite', buffer: 'Default FBO' },
  { id: 'baked-wall', label: '01. Baked Plaster', buffer: 'uBake / uWide' },
  { id: 'caustics', label: '02. Caustic Beams', buffer: 'uPatch (HDR)' },
  { id: 'shadow-mask', label: '03. Shadow Mask', buffer: 'uMask (RG)' },
];

export default function PendulumStage({
  activePreset,
  cutType,
  optical,
  gravity,
  renderPass,
  onSelectPreset,
  onChangeCutType,
  onChangeOptical,
  onChangeGravity,
  onChangeRenderPass,
  engineRef,
}: PendulumStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [activeDockTab, setActiveDockTab] = useState<'presets' | 'optics' | 'passes'>('optics');
  const [telemetry, setTelemetry] = useState<PendulumTelemetry>({
    fps: 60,
    isSleeping: false,
    isHeld: false,
    isLooping: false,
    isSoftwareGl: false,
    facetCount: 41,
    activeCausticInstances: 240,
    chainLinkCount: 112,
    chainSlackMm: 0,
    ballPosition: [-0.32, 0.32, 0.76],
    ballVelocity: [0, 0, 0],
    yawAngleRad: 0.5,
    yawVelocityRad: 1.5,
    sunlitIntensity: 88,
    renderPass: 'composite',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine: CrystalPendulumEngine | null = null;
    try {
      engine = new CrystalPendulumEngine(canvas, {
        presetId: activePreset.id,
        onShown: () => setIsReady(true),
        onLost: () => setHasError(true),
        onTelemetry: (t) => setTelemetry(t),
      });
      engineRef.current = engine;
    } catch {
      queueMicrotask(() => setHasError(true));
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
    // Mount WebGLRenderer & scene once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      id="stage"
      aria-label="Sân khấu tương tác con lắc pha lê 3D"
      className="relative w-full h-[calc(100vh-57px)] min-h-[640px] max-h-[960px] overflow-hidden border-b border-[#1C1A17]/15 bg-[#EBE5DA]"
    >
      {/* Interactive WebGL2 Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="crystal-pendulum-canvas"
        tabIndex={0}
        aria-label="Con lắc pha lê 41 mặt giác treo trên dây bạc 58 mắt xích trước tường thạch cao nắng chiếu. Kéo chuột để nâng pha lê làm chùng dây xích, thả ra để rơi tự do, quăng mạnh để xoay 360 độ qua đỉnh, hoặc nhấn để xoay tán sắc cầu vồng."
        className={`w-full h-full block touch-none cursor-grab active:cursor-grabbing transition-opacity duration-500 focus-visible:outline-1 focus-visible:outline-[#1C1A17] ${
          isReady && !hasError ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Codevember 018 Vector Still Fallback while initializing or if WebGL fails */}
      {(!isReady || hasError) && (
        <div
          className="absolute inset-0 pointer-events-none overflow-hidden"
          style={{
            background:
              'linear-gradient(113deg, #cdcac5 8%, #f3ecdf 22%, #f6efe2 44%, #cdcac5 56% 74%, #e2ddd3 80%, #cdcac5 86%)',
          }}
        >
          <svg
            viewBox="0 0 160 300"
            aria-hidden="true"
            className="h-[68%] absolute top-0 left-1/2 -translate-x-[62%]"
          >
            <defs>
              <linearGradient id="drop" x1="0.3" y1="0" x2="0.7" y2="1">
                <stop offset="0" stopColor="#a9aea9" />
                <stop offset="0.45" stopColor="#d5d8d2" />
                <stop offset="1" stopColor="#e6e6df" />
              </linearGradient>
            </defs>
            <path
              d="M70 0 L66 234"
              stroke="#3a3936"
              strokeWidth="0.8"
              opacity="0.28"
            />
            <path
              d="M64 232 L48 264 L50 273 L64 290 L78 273 L80 264 Z"
              fill="#3a3936"
              opacity="0.3"
            />
            <path
              d="M58 262 l6 -3 l3 7 l-7 2 z M69 258 l5 4 l-3 6 l-4 -4 z M84 280 l4 2 l-2 8 l-3 -2 z"
              fill="#fbf3e4"
            />
            <path
              d="M100 0 V200"
              stroke="#8d8d90"
              strokeWidth="1"
              strokeDasharray="2 0.8"
            />
            <circle
              cx="100"
              cy="202"
              r="2"
              fill="none"
              stroke="#8d8d90"
              strokeWidth="0.8"
            />
            <path
              d="M97 204 H103 L120 240 L117 249 L100 268 L83 249 L80 240 Z"
              fill="url(#drop)"
              stroke="#6f746f"
              strokeWidth="0.6"
            />
            <path
              d="M97 204 L92 226 L80 240 L91 243 L83 249 L100 268 L117 249 L109 243 L120 240 L108 226 L103 204 M92 226 L100 238 L108 226 L100 212 Z M100 238 L91 243 L100 252 L109 243 Z"
              fill="none"
              stroke="#8f948e"
              strokeWidth="0.4"
            />
            <path
              d="M92 226 L100 238 L108 226 L100 212 Z"
              fill="#fff"
              opacity="0.35"
            />
            <path
              d="M91 243 L100 252 L100 268 L83 249 Z"
              fill="#6f7570"
              opacity="0.45"
            />
          </svg>
        </div>
      )}

      {/* Top-Right Figure Caption & Live Optical Telemetry Readout (Unboxed editorial metadata) */}
      <div className="hidden sm:block absolute top-5 right-6 z-10 text-right pointer-events-none select-none">
        <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6B645A]">
          Fig. 18 · Old Crystal, 64 mm
        </p>
        <div className="mt-1.5 font-mono text-xs text-[#1C1A17] tabular-nums space-y-0.5">
          <div>
            <span>{telemetry.facetCount} Facets</span>
            <span aria-hidden="true"> · </span>
            <span>{telemetry.activeCausticInstances} Caustic Beams</span>
            <span aria-hidden="true"> · </span>
            <span>{telemetry.chainLinkCount} Silver Links</span>
          </div>
          <div className="text-[#6B645A]">
            <span>IOR {optical.ior.toFixed(2)}</span>
            <span aria-hidden="true"> · </span>
            <span>Δn {optical.spread.toFixed(3)}</span>
            <span aria-hidden="true"> · </span>
            <span>Sun {telemetry.sunlitIntensity}%</span>
            <span aria-hidden="true"> · </span>
            <span>
              {telemetry.isHeld
                ? `Slack ${telemetry.chainSlackMm.toFixed(1)} mm`
                : telemetry.isSleeping
                  ? 'Idle (0% GPU)'
                  : `ω ${telemetry.yawVelocityRad.toFixed(1)} rad/s`}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom-Left Editorial Title Lockup (Authentic Codevember 018 layout) */}
      <div
        className={`absolute left-6 z-10 max-w-sm pointer-events-none select-none transition-all duration-200 ${
          dockCollapsed ? 'bottom-8' : 'bottom-52 md:bottom-48'
        }`}
      >
        <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.08em] text-[#6B645A]">
          <span className="inline-block w-7 h-px bg-[#6B645A]" />
          <span>No. 18 · Codevember Analysis &amp; Library</span>
        </div>
        <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl tracking-tight leading-[0.88] text-[#1C1A17] mt-1 mb-2">
          Pendulum<em className="text-[#5B4FB8] not-italic font-normal">.</em>
        </h1>
        <p className="text-sm leading-snug text-[#1C1A17]/85 max-w-[36ch]">
          <em className="font-display italic text-[15px]">
            Giọt pha lê cổ dưới nắng xiên.
          </em>{' '}
          Nâng viên pha lê để dây xích bạc chùng xuống, thả ra để rơi, quăng
          mạnh để vượt đỉnh 360°, hoặc xoay để tia cầu vồng caustic bay trên
          tường.
        </p>
      </div>

      {/* Quick Action Triggers (Top-Left Overlay Toolbar) */}
      <div className="absolute top-5 left-6 z-10 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => engineRef.current?.drop()}
          className="px-3.5 py-2 text-xs font-mono uppercase tracking-[0.06em] text-[#1C1A17] bg-[#F5F1EA]/95 border border-[#1C1A17] rounded-md hover:bg-[#1C1A17] hover:text-[#F5F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Drop (Enter)</span>
        </button>
        <button
          type="button"
          onClick={() => engineRef.current?.spin()}
          className="px-3.5 py-2 text-xs font-mono uppercase tracking-[0.06em] text-[#1C1A17] bg-[#F5F1EA]/95 border border-[#1C1A17] rounded-md hover:bg-[#1C1A17] hover:text-[#F5F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Spin (Space)</span>
        </button>
        <button
          type="button"
          onClick={() => engineRef.current?.throwLoop()}
          className="px-3.5 py-2 text-xs font-mono uppercase tracking-[0.06em] text-[#1C1A17] bg-[#F5F1EA]/95 border border-[#1C1A17]/40 rounded-md hover:border-[#1C1A17] hover:bg-[#1C1A17] hover:text-[#F5F1EA] transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Throw 360° Loop</span>
        </button>
      </div>

      {/* Collapsible Unified Bottom Control Dock (No backdrop-blur over WebGL canvas for software-GL speed) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(980px,95vw)]">
        <div className="flex justify-end mb-1.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((prev) => !prev)}
            className="px-3 py-1.5 text-[11px] font-mono uppercase tracking-[0.06em] bg-[#1C1A17] text-[#F5F1EA] rounded-t-md hover:bg-[#312E29] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Studio Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>
        </div>

        {!dockCollapsed && (
          <div className="bg-[#F5F1EA] border border-[#1C1A17]/25 rounded-lg shadow-sm p-3.5">
            {/* Dock Tab Navigation + Cut Selector */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 mb-3 border-b border-[#1C1A17]/12">
              <div
                role="tablist"
                aria-label="Chế độ điều khiển"
                className="flex items-center gap-1 bg-[#EBE5DA] p-1 rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeDockTab === 'optics'}
                  onClick={() => setActiveDockTab('optics')}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                    activeDockTab === 'optics'
                      ? 'bg-[#1C1A17] text-[#F5F1EA]'
                      : 'text-[#6B645A] hover:text-[#1C1A17]'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Tham số Quang học &amp; Vật lý</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeDockTab === 'presets'}
                  onClick={() => setActiveDockTab('presets')}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                    activeDockTab === 'presets'
                      ? 'bg-[#1C1A17] text-[#F5F1EA]'
                      : 'text-[#6B645A] hover:text-[#1C1A17]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Presets &amp; Giác cắt ({CUT_OPTIONS.length})</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeDockTab === 'passes'}
                  onClick={() => setActiveDockTab('passes')}
                  className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                    activeDockTab === 'passes'
                      ? 'bg-[#5B4FB8] text-white'
                      : 'text-[#6B645A] hover:text-[#1C1A17]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Soi Buffer 4-Pass FBO</span>
                </button>
              </div>

              {/* Crystal Cut Geometry Selector */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono uppercase text-[#6B645A] mr-1">
                  Cut:
                </span>
                {CUT_OPTIONS.map((cut) => (
                  <button
                    key={cut.id}
                    type="button"
                    onClick={() => onChangeCutType(cut.id)}
                    className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      cutType === cut.id
                        ? 'bg-[#5B4FB8] text-white font-medium'
                        : 'bg-[#EBE5DA] text-[#1C1A17] hover:bg-[#DFD8CA]'
                    }`}
                  >
                    {cut.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab 1: Real-time Optical & Physics Sliders */}
            {activeDockTab === 'optics' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-ior"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Chiết suất (IOR)
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {optical.ior.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-ior"
                    type="range"
                    min="1.42"
                    max="2.42"
                    step="0.01"
                    value={optical.ior}
                    onChange={(e) =>
                      onChangeOptical({ ior: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-spread"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Tán sắc (Δn)
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {optical.spread.toFixed(3)}
                    </span>
                  </div>
                  <input
                    id="slider-spread"
                    type="range"
                    min="0.005"
                    max="0.160"
                    step="0.005"
                    value={optical.spread}
                    onChange={(e) =>
                      onChangeOptical({ spread: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-gain"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Caustic Gain
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {optical.gain.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    id="slider-gain"
                    type="range"
                    min="0.4"
                    max="4.8"
                    step="0.1"
                    value={optical.gain}
                    onChange={(e) =>
                      onChangeOptical({ gain: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-wave"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Vân sóng (Cords)
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {optical.wave.toFixed(3)}
                    </span>
                  </div>
                  <input
                    id="slider-wave"
                    type="range"
                    min="0.000"
                    max="0.080"
                    step="0.002"
                    value={optical.wave}
                    onChange={(e) =>
                      onChangeOptical({ wave: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-bubbles"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Bọt khí (Seeds)
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {optical.bubbles.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="slider-bubbles"
                    type="range"
                    min="0.00"
                    max="1.20"
                    step="0.05"
                    value={optical.bubbles}
                    onChange={(e) =>
                      onChangeOptical({ bubbles: parseFloat(e.target.value) })
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 text-xs mb-1">
                    <label
                      htmlFor="slider-gravity"
                      className="font-medium text-[#1C1A17] whitespace-nowrap"
                    >
                      Trọng trường
                    </label>
                    <span className="font-mono text-[11px] text-[#5B4FB8] tabular-nums whitespace-nowrap">
                      {gravity.toFixed(1)} m/s²
                    </span>
                  </div>
                  <input
                    id="slider-gravity"
                    type="range"
                    min="2.0"
                    max="16.0"
                    step="0.2"
                    value={gravity}
                    onChange={(e) =>
                      onChangeGravity(parseFloat(e.target.value))
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Tab 2: Optical Presets */}
            {activeDockTab === 'presets' && (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {CRYSTAL_PRESETS.map((preset) => {
                  const isSelected = activePreset.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#1C1A17] text-[#F5F1EA] border-[#1C1A17]'
                          : 'bg-[#EBE5DA]/70 text-[#1C1A17] border-[#1C1A17]/15 hover:border-[#1C1A17]/40'
                      }`}
                    >
                      <div className="font-mono text-[11px] font-medium truncate">
                        {preset.name}
                      </div>
                      <div
                        className={`text-[11px] mt-0.5 truncate ${
                          isSelected ? 'text-[#F5F1EA]/75' : 'text-[#6B645A]'
                        }`}
                      >
                        IOR {preset.optical.ior} · Δn {preset.optical.spread}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Tab 3: Multi-Pass FBO Render Target Inspector */}
            {activeDockTab === 'passes' && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                {RENDER_PASS_OPTIONS.map((opt) => {
                  const active = renderPass === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeRenderPass(opt.id)}
                      className={`text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#5B4FB8] text-white border-[#5B4FB8]'
                          : 'bg-[#EBE5DA]/70 text-[#1C1A17] border-[#1C1A17]/15 hover:border-[#1C1A17]/40'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div
                        className={`font-mono text-[11px] mt-0.5 ${
                          active ? 'text-white/80' : 'text-[#6B645A]'
                        }`}
                      >
                        Target: {opt.buffer}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
