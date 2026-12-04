'use client';

import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import {
  CrystalCutType,
  CrystalPreset,
  OpticalConfig,
} from '@/lib/crystal-pendulum';

interface LibraryDocsSectionProps {
  activePreset: CrystalPreset;
  cutType: CrystalCutType;
  optical: OpticalConfig;
  gravity: number;
}

export default function LibraryDocsSection({
  activePreset,
  cutType,
  optical,
  gravity,
}: LibraryDocsSectionProps) {
  const [codeTab, setCodeTab] = useState<'vanilla' | 'react' | 'headless'>(
    'vanilla'
  );
  const [copied, setCopied] = useState(false);

  const vanillaSnippet = `import { createCrystalPendulum } from '@/lib/crystal-pendulum';

const canvas = document.querySelector('#pendulum-canvas') as HTMLCanvasElement;

// Khởi tạo engine với cấu hình đang chọn trên Studio
const engine = createCrystalPendulum(canvas, {
  presetId: '${activePreset.id}',
  onShown: () => console.log('Crystal Pendulum WebGL2 ready'),
  onTelemetry: (stats) => {
    console.log('Active caustic beams:', stats.activeCausticInstances);
  },
});

// Áp dụng giác cắt & thông số quang học tùy chỉnh
engine.setCutType('${cutType}');
engine.updateOpticalConfig({
  ior: ${optical.ior.toFixed(2)},
  spread: ${optical.spread.toFixed(3)},
  gain: ${optical.gain.toFixed(1)},
  wave: ${optical.wave.toFixed(3)},
  bubbles: ${optical.bubbles.toFixed(2)},
  chroma: ${optical.chroma.toFixed(2)},
});
engine.updateGravity(${gravity.toFixed(1)});

// Điều khiển tương tác bằng code
engine.spin(4.2); // Xoay viên pha lê quanh trục đối xứng
engine.drop();    // Nâng pha lê làm chùng dây xích rồi thả rơi`;

  const reactSnippet = `'use client';
import { useEffect, useRef } from 'react';
import { createCrystalPendulum, CrystalPendulumEngine } from '@/lib/crystal-pendulum';

export function CrystalPendulumCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CrystalPendulumEngine | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = createCrystalPendulum(canvasRef.current, {
      presetId: '${activePreset.id}',
    });
    engine.setCutType('${cutType}');
    engine.updateOpticalConfig({
      ior: ${optical.ior.toFixed(2)},
      spread: ${optical.spread.toFixed(3)},
      gain: ${optical.gain.toFixed(1)},
      wave: ${optical.wave.toFixed(3)},
      bubbles: ${optical.bubbles.toFixed(2)},
    });
    engineRef.current = engine;
    return () => engine.dispose();
  }, []);

  return (
    <div className="relative w-full h-[640px]">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <button onClick={() => engineRef.current?.spin()}>Spin Crystal</button>
    </div>
  );
}`;

  const headlessSnippet = `import {
  buildCrystalPolyhedron,
  AnalyticalBeamTracer,
  VerletChainPhysics,
  DEFAULT_WALL_LIGHT_CONFIG,
} from '@/lib/crystal-pendulum';

// 1. Tạo hình học đa diện lồi bằng thuật toán cắt mặt phẳng 3D Sutherland-Hodgman
const poly = buildCrystalPolyhedron('${cutType}');
console.log('Số mặt giác:', poly.count, 'Số đỉnh tam giác:', poly.positions.length / 3);

// 2. Dò chùm tia Caustic đa sắc trên CPU (không phụ thuộc DOM/WebGL)
const tracer = new AnalyticalBeamTracer(
  poly.planes,
  poly.count,
  poly.polys,
  false,
  {
    ior: ${optical.ior.toFixed(2)},
    spread: ${optical.spread.toFixed(3)},
    bands: 24,
    wave: ${optical.wave.toFixed(3)},
    bevel: 0.007,
    absorb: [${optical.absorb.map((n) => n.toFixed(3)).join(', ')}],
    contrast: 1.325,
    gain: ${optical.gain.toFixed(1)},
    glow: 0.9,
    cloud: 2.475,
    prism: 0.184,
    inner: 0.145,
    shade: 0.945,
    bubbles: ${optical.bubbles.toFixed(2)},
    chroma: ${optical.chroma.toFixed(2)},
  },
  DEFAULT_WALL_LIGHT_CONFIG
);

const rotMatrix3x3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const beamInstances = tracer.trace(rotMatrix3x3, -0.32, 0.32, 0.76);

// 3. Mô phỏng vật lý dây xích chùng Verlet 480Hz
const chain = new VerletChainPhysics({
  planes: poly.planes,
  count: poly.count,
  bound: poly.bound,
  cap: 0.02,
});
chain.rig(1.0, 0.75);
chain.advance(1 / 60, 0.5);`;

  const currentCode =
    codeTab === 'vanilla'
      ? vanillaSnippet
      : codeTab === 'react'
        ? reactSnippet
        : headlessSnippet;

  const handleCopy = () => {
    navigator.clipboard?.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      id="library-api"
      className="py-16 px-6 max-w-[1200px] mx-auto"
    >
      <div className="max-w-2xl mb-10">
        <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#6B645A] mb-2">
          Reusable TypeScript &amp; WebGL2 Library · /lib/crystal-pendulum
        </div>
        <h2 className="font-display text-3xl sm:text-4xl text-[#1C1A17] tracking-tight">
          Tài liệu Thư viện &amp; Trình sinh Mã cấu hình Trực tiếp
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-[#6B645A]">
          Toàn bộ hiệu ứng đã được đóng gói thành thư viện TypeScript độc lập tại{' '}
          <code className="font-mono text-xs text-[#1C1A17] bg-[#F5F1EA] px-1.5 py-0.5 rounded border border-[#1C1A17]/15">
            @/lib/crystal-pendulum
          </code>{' '}
          với kiến trúc tách rời phần toán học thuần túy (Geometry Clipper,
          Analytical Beam Tracer, 480Hz Verlet Chain Physics) và bộ kết xuất
          4-Pass WebGL2.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Live Code Generator */}
        <div className="lg:col-span-7 bg-[#1C1A17] text-[#F5F1EA] rounded-lg overflow-hidden border border-[#1C1A17]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#272420] border-b border-white/10">
            <div className="flex items-center gap-1.5">
              <Terminal className="w-4 h-4 text-[#A599FF]" />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCodeTab('vanilla')}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    codeTab === 'vanilla'
                      ? 'bg-[#5B4FB8] text-white'
                      : 'text-[#F5F1EA]/70 hover:text-white'
                  }`}
                >
                  Vanilla TS
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('react')}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    codeTab === 'react'
                      ? 'bg-[#5B4FB8] text-white'
                      : 'text-[#F5F1EA]/70 hover:text-white'
                  }`}
                >
                  React Hook
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('headless')}
                  className={`px-2.5 py-1 text-xs font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    codeTab === 'headless'
                      ? 'bg-[#5B4FB8] text-white'
                      : 'text-[#F5F1EA]/70 hover:text-white'
                  }`}
                >
                  Pure Math / Physics
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1 text-xs font-mono bg-white/10 hover:bg-white/20 text-[#F5F1EA] rounded transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>

          <pre className="p-5 font-mono text-xs leading-relaxed overflow-x-auto text-[#F5F1EA]/90">
            <code>{currentCode}</code>
          </pre>
        </div>

        {/* Right: Modular Architecture & Public API Reference Table */}
        <div className="lg:col-span-5 bg-[#F5F1EA] border border-[#1C1A17]/15 rounded-lg p-5">
          <h3 className="text-base font-semibold text-[#1C1A17] mb-3">
            Cấu trúc Module &amp; API Công khai
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1C1A17]/15 font-mono text-[11px] uppercase text-[#6B645A]">
                  <th className="py-2 pr-3">Phương thức / Lớp</th>
                  <th className="py-2">Chức năng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C1A17]/10">
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    createCrystalPendulum()
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Khởi tạo engine 4-pass WebGL2 trên thẻ{' '}
                    <code className="font-mono">&lt;canvas&gt;</code>, tự động
                    nhận diện GPU/SoftwareGL.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    engine.drop() / spin()
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Nâng pha lê theo đường cong bậc 5 (quintic) làm chùng dây
                    xích rồi thả rơi, hoặc cấp xung mô-men xoắn yaw.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    engine.setRenderPass()
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Chuyển đổi trực tiếp giữa{' '}
                    <code className="font-mono">composite</code>,{' '}
                    <code className="font-mono">caustics</code>,{' '}
                    <code className="font-mono">shadow-mask</code>,{' '}
                    <code className="font-mono">baked-wall</code>.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    buildCrystalPolyhedron()
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Giải thuật cắt nửa không gian 3D Sutherland-Hodgman tạo đa
                    diện lồi 26–57 mặt giác.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    AnalyticalBeamTracer
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Bộ dò chùm tia đa sắc giải tích cắt đa giác ánh sáng 3D qua
                    tối đa 6 lần phản xạ nội phần.
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-mono text-[#5B4FB8] whitespace-nowrap">
                    VerletChainPhysics
                  </td>
                  <td className="py-2.5 text-[#1C1A17]/85">
                    Bộ giải vật lý dây xích 58 mắt xích ở 480Hz có va chạm đa
                    diện lồi và ma sát xoay.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
