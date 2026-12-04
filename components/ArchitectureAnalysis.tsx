'use client';

import React, { useState } from 'react';
import {
  buildCrystalPolyhedron,
  CrystalCutType,
  fresnelUnpolarized,
  OpticalConfig,
  RenderPassMode,
} from '@/lib/crystal-pendulum';

interface ArchitectureAnalysisProps {
  cutType: CrystalCutType;
  optical: OpticalConfig;
  renderPass: RenderPassMode;
  onSelectRenderPass: (mode: RenderPassMode) => void;
}

const ARCHITECTURE_MODULES = [
  {
    id: 'geometry-clipping',
    index: '01',
    title: 'Đa diện Lồi & Cắt Mặt phẳng 3D Sutherland-Hodgman',
    sourceSymbols: 'at() · st(planes, i) · ct() · Sn()',
    summary:
      'Viên pha lê không dùng mô hình 3D tĩnh (.glb) mà được kiến tạo hoàn toàn bằng toán học từ 41 bất đẳng thức nửa không gian (half-space planes).',
    details: [
      'Hàm at() định nghĩa mặt phẳng nắp trên [0, 1, 0, 0.222] cùng 5 tầng vòng giác (y = 0.1, -0.03, -0.15, -0.25, -0.345), mỗi tầng gồm 8 mặt phẳng xoay quanh trục Y với độ lệch pha xen kẽ 0 và 0.5 bước.',
      'Hàm st(planes, idx) dựng một tứ giác tiếp tuyến [-2, 2]² trên mặt phẳng thứ idx, sau đó dùng thuật toán Sutherland-Hodgman 3D cắt đa giác này với 40 mặt phẳng còn lại (n · x - d ≤ 0) để tìm chính xác tọa độ đỉnh 3D của từng mặt giác.',
      'Hàm ct() lọc các mặt hợp lệ (> 2 đỉnh), tam giác hóa thành BufferGeometry và đóng gói mảng phẳng Float32Array uPlanes[41] (4 float/plane) truyền thẳng vào cả bộ dò tia CPU lẫn Fragment Shader trên GPU.',
    ],
    formula: 'P_facet(i) = { x ∈ ℝ³ | n_i · x = d_i  ∧  ∀j ≠ i : n_j · x ≤ d_j }',
    codeExcerpt: `// Trích xuất logic cắt đa diện 3D từ pendulum-S0Bc1iQh.js (st & ct)
function clipPlanePolygon(planes, targetIdx) {
  let poly = makeTangentQuad(planes[targetIdx], 2.0);
  planes.forEach((clipPlane, j) => {
    if (j === targetIdx) return;
    const next = [];
    poly.forEach((curr, k) => {
      const end = poly[(k + 1) % poly.length];
      const dA = dot3(clipPlane, curr) - clipPlane[3];
      const dB = dot3(clipPlane, end) - clipPlane[3];
      if (dA <= 0) next.push(curr);
      if ((dA < 0) !== (dB < 0)) {
        const t = dA / (dA - dB);
        next.push(lerp3(curr, end, t));
      }
    });
    poly = next;
  });
  return poly;
}`,
  },
  {
    id: 'verlet-chain-physics',
    index: '02',
    title: 'Động lực học Dây xích Chùng Verlet 480Hz & Va chạm Đa diện',
    sourceSymbols: 'tt class · ball() · links() · solve() · solid() · collar() · rub()',
    summary:
      'Mô phỏng 60 nút vật lý (58 đoạn xích + khoen bạc + tâm pha lê) ở tần số cố định 480Hz (I = 1/480s, tối đa 32 substeps/frame) với 10 vòng lặp XPBD mỗi substep.',
    details: [
      'Khi người dùng nâng viên pha lê lên (held = true), khoảng cách tới điểm treo nhỏ hơn chiều dài dây (d < length), dây xích tự động chuyển sang trạng thái chùng (slack). Ràng buộc bend(i) giữ độ võng tự nhiên (sag) trong khi rod(i) cho phép nén nhẹ (Oe = 0.92).',
      'Khi quăng mạnh vượt ngưỡng thế năng đỉnh (loops() kiểm tra v² > 2g·Δy + 4.6²), gia tốc trọng trường đảo chiều nhẹ ở đỉnh (Re = -5) giúp viên pha lê bay vòng tròn 360° qua điểm treo mượt mà.',
      'Va chạm giữa từng mắt xích với khối pha lê được giải tích chính xác bằng hàm solid() (cắt đoạn thẳng mắt xích qua 41 mặt phẳng uPlanes trong hệ quy chiếu xoay của pha lê) và collar() (va chạm hình trụ cổ bạc), kết hợp hàm rub() tính ma sát trượt tiếp tuyến (R = 0.06) khi pha lê tự xoay.',
      'Hàm string() nội suy đường cong bậc ba Catmull-Rom (Cn, wn) dọc 59 nút và dùng khung vận chuyển song song (parallel transport frame) để xoay 190 mắt xích InstancedMesh xen kẽ góc 0.14π và 0.64π.',
    ],
    formula: 'Δp_rod = ((|p_{i+1} - p_i| - L_seg) / |p_{i+1} - p_i|) · (w_i / (w_i + w_{i+1}))',
    codeExcerpt: `// Va chạm đoạn xích với 41 mặt phẳng đa diện lồi (solid() trong tt)
for (let f = 0; f < body.count; f++) {
  const planeD = planes[f * 4 + 3] + this.thick;
  const distA = dot3(planes, f, localA) - planeD;
  const distB = dot3(planes, f, localB) - planeD;
  if (distA > 0 && distB > 0) return; // Đoạn xích nằm ngoài mặt giác
  if (distA > 0) tEnter = Math.max(tEnter, distA / (distA - distB));
  else if (distB > 0) tExit = Math.min(tExit, distA / (distA - distB));
  if (tEnter >= tExit) return;
}
// Đẩy nút dây xích ra theo pháp tuyến mặt giác có độ lún nông nhất
this.shove(segIdx, (tEnter + tExit) * 0.5, worldNormal, -shallowestPen);`,
  },
  {
    id: 'analytical-beam-tracer',
    index: '03',
    title: 'Dò Chùm Sáng Đa Sắc Giải tích (CPU Beam Clipping & GPU Jacobian Fold)',
    sourceSymbols: 'de class · trace() · enter() · step() · part() · bend() · split() · Lt',
    summary:
      'Thay vì bắn hàng triệu photon ngẫu nhiên gây nhiễu hạt, Codevember 018 cắt trực tiếp hình đa giác của chùm nắng 3D qua từng mặt giác pha lê trên CPU rồi trải phổ màu trên GPU.',
    details: [
      'Ở mỗi khung hình, de.trace() biến đổi vector nắng SUN vào hệ tọa độ cục bộ của viên pha lê. Với mỗi mặt giác hướng nắng (enter), chùm sáng vừa phản xạ gương trực tiếp lên tường, vừa khúc xạ vào bên trong khối pha lê.',
      'Trong hàm step() (tối đa 6 lần phản xạ nội phần), hàm part() cắt hình đa giác tiết diện chùm tia theo ranh giới các mặt giác phía trước và loại bỏ các mặt bị che khuất (hidden).',
      'Khi chùm tia thoát ra hướng về bức tường (worldDz < -0.07), hàm bend() tính lại đường đi chính xác qua chuỗi mặt giác path[0..depth] cho tia Đỏ (IOR - spread/2) và tia Tím (IOR + spread/2), rồi hàm split() chia nhỏ chùm tia thành T nhóm phổ (tối đa 3000 tam giác InstancedBufferGeometry).',
      'Trong Fragment Shader của Caustic (Lt), cường độ tụ sáng khi mặt pha lê gợn sóng (ripple) được tính bằng tỷ số định thức Jacobian đạo hàm không gian màn hình: |dFdx(vFlat) × dFdy(vFlat)| / |dFdx(vLand) × dFdy(vLand)|.',
    ],
    formula: 'I_caustic = I_0 · (1 - R_Fresnel) · exp(-d · α_RGB) · min( |J(vFlat)| / |J(vLand)|, 5.0 )',
    codeExcerpt: `// Định thức Jacobian tính độ hội tụ ánh sáng Caustic Fold trong Shader Lt
vec2 a = dFdx(vFlat);
vec2 b = dFdy(vFlat);
vec2 s = dFdx(vLand);
vec2 t = dFdy(vLand);
// Khi vân sóng thủy tinh (ripple) bẻ cong tia sáng chồng lên nhau, diện tích
// vi phân trên tường co lại -> định thức mẫu số nhỏ -> điểm tụ sáng rực lên!
c *= min(abs(a.x * b.y - a.y * b.x) / max(abs(s.x * t.y - s.y * t.x), 1e-12), 5.0);`,
  },
  {
    id: 'multipass-pipeline',
    index: '04',
    title: 'Pipeline Kết xuất 4-Pass WebGL2 & Raytracing Nội khối 8-Sample',
    sourceSymbols: 'bakeScene · causticScene · castScene · scene · Vt() · Rt',
    summary:
      'Kết hợp 4 RenderTarget chuyên biệt (uBake, uWide, uPatch, uMask) để tổng hợp bóng đổ bán trong suốt, cầu vồng caustic HDR và khúc xạ nội khối 7 bước nảy.',
    details: [
      'Pass 1 (bakeScene -> uBake & uWide 1024×1024 mipmapped): Tạo bề mặt tường thạch cao bằng nhiễu FBM 5-octave (blot, skim, grain) cùng các dải nắng cửa sổ có vùng nửa tối (penumbra) mở rộng theo chiều sâu. Kênh Alpha lưu cường độ nắng lit.',
      'Pass 2 (causticScene -> uPatch HalfFloat HDR mipmapped): Cộng dồn (Additive Blending) các tam giác chùm tia tán sắc 24 bước sóng Gaussian và tạo mipmap để lấy cả vân caustic sắc nét (LOD 0) lẫn quầng sáng tán xạ mềm (LOD 3.5 & 5.0).',
      'Pass 3 (castScene -> uMask RGFormat): Chiếu xiên theo vector SUN toàn bộ dây xích + nắp bạc vào kênh Đỏ (m.r - bóng kim loại đặc) và khối pha lê vào kênh Xanh lá (m.g - bóng thủy tinh bán trong suốt).',
      'Pass 4 (scene -> Screen): Vẽ tường tổng hợp (Rt lọc 3×3 tent filter + tăng bão hòa màu CHROMA = 1.9), dây xích bạc phản chiếu căn phòng, và shader pha lê Vt bắn 8 tia/pixel (sub-pixel + bước sóng) dò 7 lần bật nảy qua 41 mặt phẳng, khúc xạ qua 7 bọt khí hình cầu (seed), 4 hạt tạp chất (fleck) và đám mây tán xạ (drift/cloud).',
    ],
    formula: 'x = α_sun · (1 - max(m.g · S_crystal, 1.5 · m.r)) + (Caustic_LOD0 · Gain + Glow_LOD3.5..5 · Glow)',
    codeExcerpt: `// Tổng hợp bóng đổ 2 kênh RG, Caustic HDR và Bloom Mipmap trên tường (Shader Rt)
vec3 glow = textureLod(uPatch, uv, 3.5).rgb * 0.5 + textureLod(uPatch, uv, 5.0).rgb * 0.5;
vec3 sh = max(vec3(m.g) * vec3(SHADE_R, SHADE_G, SHADE_B), m.r * 1.5);
vec3 x = base.a * (1.0 - sh) + (ca * GAIN + glow * GLOW);
float grey = dot(x, vec3(0.3, 0.5, 0.2));
x = grey + (x - grey) * CHROMA; // Tăng độ rực sắc cầu vồng (1.9x)`,
  },
  {
    id: 'worker-sleep-loop',
    index: '05',
    title: 'OffscreenCanvas Worker Bridge & Vòng lặp Ngủ/Thức 0% GPU',
    sourceSymbols: 'Stage.create() · worker-CfeLKUky.js · wake() · awake()',
    summary:
      'Tự động chuyển quyền điều khiển Canvas sang Web Worker và ngắt hoàn toàn vòng lặp requestAnimationFrame ngay khi con lắc dừng dao động.',
    details: [
      'Trong stage-CXNwz7p0.js, Stage.create kiểm tra transferControlToOffscreen. Nếu trình duyệt hỗ trợ, toàn bộ engine Three.js và bộ giải vật lý 480Hz chạy độc lập trong worker-CfeLKUky.js, giao tiếp qua thông điệp nhẹ {t: "down" | "move" | "up" | "size" | "spin" | "drop"}.',
      'Hàm awake(dt) kiểm tra tổng vận tốc dài của pha lê, độ dịch chuyển các nút xích và vận tốc góc yaw. Khi hệ thống đứng yên liên tục trong 0.6 giây (still >= 0.6), frame() không gọi lại requestAnimationFrame, đưa mức sử dụng GPU/CPU về đúng 0%.',
      'Bất kỳ tương tác nào (pointerdown, phím mũi tên, Space, Enter, ResizeObserver) đều gọi wake() để đánh thức vòng lặp ngay lập tức.',
    ],
    formula: 'Awake = (|v_ball| > 0.004) ∨ (∃i : |p_i - q_i| > 0.012·Δt) ∨ (|ω_yaw| > 0.004)',
    codeExcerpt: `// Cơ chế On-Demand Wake/Sleep tiết kiệm tài nguyên tuyệt đối
wake() {
  if (!this.raf && this.visible && !this.dead) {
    this.raf = requestAnimationFrame(this.frame);
  }
}
frame = (now) => {
  this.raf = 0;
  const yawActive = this.turn(dt);
  const chainActive = this.chain.advance(dt, this.yaw);
  this.pose();
  this.draw();
  if (chainActive || yawActive) this.wake();
  else this.last = 0; // Ngủ hoàn toàn khi con lắc tĩnh
};`,
  },
];

export default function ArchitectureAnalysis({
  cutType,
  optical,
  renderPass,
  onSelectRenderPass,
}: ArchitectureAnalysisProps) {
  const [selectedModuleIdx, setSelectedModuleIdx] = useState(0);
  const [incidentAngleDeg, setIncidentAngleDeg] = useState(28);

  const activeModule = ARCHITECTURE_MODULES[selectedModuleIdx];
  const polyData = React.useMemo(
    () => buildCrystalPolyhedron(cutType),
    [cutType]
  );

  // Interactive 2D Optical Dispersion & Snell/Fresnel calculation for the diagram
  const incRad = (incidentAngleDeg * Math.PI) / 180;
  const cosIn = Math.cos(incRad);
  const sinIn = Math.sin(incRad);
  const reflCoeff = fresnelUnpolarized(cosIn, optical.ior);
  const iorRed = optical.ior - optical.spread * 0.5;
  const iorViolet = optical.ior + optical.spread * 0.5;
  const refrAngleRed = Math.asin(Math.min(0.99, sinIn / iorRed));
  const refrAngleViolet = Math.asin(Math.min(0.99, sinIn / iorViolet));
  const dispersionDeltaDeg =
    ((refrAngleRed - refrAngleViolet) * 180) / Math.PI;

  return (
    <section
      id="analysis"
      className="py-16 px-6 max-w-[1200px] mx-auto border-b border-[#1C1A17]/15"
    >
      {/* Section Header */}
      <div className="max-w-2xl mb-10">
        <div className="font-mono text-xs uppercase tracking-[0.08em] text-[#6B645A] mb-2">
          Reverse-Engineered Architecture · Codevember 018
        </div>
        <h2 className="font-display text-3xl sm:text-4xl text-[#1C1A17] tracking-tight">
          Phân tích Cấu trúc &amp; Logic Hoạt động của Hiệu ứng
        </h2>
        <p className="mt-3 text-[15px] leading-relaxed text-[#6B645A]">
          Kết quả giải mã trực tiếp từ các module ES biên dịch của{' '}
          <code className="font-mono text-xs text-[#1C1A17] bg-[#F5F1EA] px-1.5 py-0.5 rounded border border-[#1C1A17]/15">
            codevember.vercel.app/018/
          </code>{' '}
          (gồm <code className="font-mono text-xs">018-Wk5Lbfh9.js</code>,{' '}
          <code className="font-mono text-xs">stage-CXNwz7p0.js</code> và{' '}
          <code className="font-mono text-xs">pendulum-S0Bc1iQh.js</code>).
        </p>
      </div>

      {/* 4-Pass Pipeline Interactive Dataflow Bar */}
      <div className="mb-12 bg-[#F5F1EA] border border-[#1C1A17]/15 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-base font-semibold text-[#1C1A17]">
              Sơ đồ Luồng Dữ liệu Pipeline 4-Pass WebGL2 (Nhấn để soi Buffer trực tiếp trên Sân khấu)
            </h3>
            <p className="text-xs text-[#6B645A] mt-0.5">
              Mỗi khung hình kết xuất qua 3 Offscreen RenderTarget trước khi tổng hợp ra màn hình chính.
            </p>
          </div>
          <a
            href="#stage"
            className="text-xs font-mono text-[#5B4FB8] hover:underline whitespace-nowrap shrink-0"
          >
            ↑ Xem trên Canvas
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {[
            {
              pass: 'baked-wall' as RenderPassMode,
              step: 'Pass 01 · bakeScene',
              target: 'uBake & uWide (1024² Mipmap)',
              desc: 'Tạo bề mặt tường thạch cao FBM 5-octave và khe nắng xiên. Kênh Alpha lưu cường độ nắng lit.',
            },
            {
              pass: 'caustics' as RenderPassMode,
              step: 'Pass 02 · causticScene',
              target: 'uPatch (HalfFloat HDR)',
              desc: 'Cắt đa giác chùm nắng trên CPU (de.trace), trải 24 dải phổ màu và tính hội tụ Jacobian Fold.',
            },
            {
              pass: 'shadow-mask' as RenderPassMode,
              step: 'Pass 03 · castScene',
              target: 'uMask (RGFormat Dual-Channel)',
              desc: 'Chiếu xiên bóng dây xích bạc vào kênh Đỏ (m.r) và bóng pha lê bán trong suốt vào kênh Xanh (m.g).',
            },
            {
              pass: 'composite' as RenderPassMode,
              step: 'Pass 04 · scene (Main)',
              target: 'Screen Framebuffer',
              desc: 'Lọc 3×3 tent filter bóng + caustic + bloom mipmap trên tường; raytrace 8 tia × 7 lần nảy trong pha lê.',
            },
          ].map((item) => {
            const isCurrent = renderPass === item.pass;
            return (
              <button
                key={item.pass}
                type="button"
                onClick={() => onSelectRenderPass(item.pass)}
                className={`text-left p-3.5 rounded-md border transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-[#1C1A17] text-[#F5F1EA] border-[#1C1A17]'
                    : 'bg-[#EBE5DA]/60 text-[#1C1A17] border-[#1C1A17]/15 hover:border-[#1C1A17]/40'
                }`}
              >
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#5B4FB8] font-semibold">
                  {item.step}
                </div>
                <div className="font-mono text-xs font-medium mt-1">
                  {item.target}
                </div>
                <p
                  className={`text-xs mt-1.5 leading-relaxed ${
                    isCurrent ? 'text-[#F5F1EA]/80' : 'text-[#6B645A]'
                  }`}
                >
                  {item.desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Two-Column Deep-Dive Explorer: Left = 5 Architectural Modules, Right = Interactive Detail + Ray Diagram */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: 5 Modules Selector */}
        <div className="lg:col-span-5 space-y-2.5">
          {ARCHITECTURE_MODULES.map((mod, idx) => {
            const isSelected = idx === selectedModuleIdx;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelectedModuleIdx(idx)}
                className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#1C1A17] text-[#F5F1EA] border-[#1C1A17]'
                    : 'bg-[#F5F1EA] text-[#1C1A17] border-[#1C1A17]/15 hover:border-[#1C1A17]/40'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span
                    className={
                      isSelected ? 'text-[#A599FF]' : 'text-[#5B4FB8]'
                    }
                  >
                    Module {mod.index}
                  </span>
                  <span
                    className={
                      isSelected ? 'text-[#F5F1EA]/65' : 'text-[#6B645A]'
                    }
                  >
                    {mod.sourceSymbols}
                  </span>
                </div>
                <h3 className="text-base font-semibold mt-1 leading-snug">
                  {mod.title}
                </h3>
                <p
                  className={`text-xs mt-1.5 leading-relaxed ${
                    isSelected ? 'text-[#F5F1EA]/80' : 'text-[#6B645A]'
                  }`}
                >
                  {mod.summary}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right Column: Active Module Technical Breakdown & Interactive Optical Ray Simulator */}
        <div className="lg:col-span-7 bg-[#F5F1EA] border border-[#1C1A17]/15 rounded-lg p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#1C1A17]/12">
            <div>
              <span className="font-mono text-xs text-[#5B4FB8] font-medium">
                Module {activeModule.index} · {activeModule.sourceSymbols}
              </span>
              <h3 className="font-display text-2xl text-[#1C1A17] mt-0.5">
                {activeModule.title}
              </h3>
            </div>
          </div>

          {/* Mathematical Invariant / Equation */}
          <div className="my-4 px-4 py-3 bg-[#EBE5DA] rounded-md border border-[#1C1A17]/12 font-mono text-xs text-[#1C1A17] overflow-x-auto">
            <span className="text-[#6B645A] mr-2">Biểu thức cốt lõi:</span>
            <span>{activeModule.formula}</span>
          </div>

          {/* Detailed Bullet Analysis */}
          <ul className="space-y-2.5 text-sm text-[#1C1A17]/90 leading-relaxed my-4">
            {activeModule.details.map((paragraph, i) => (
              <li key={i} className="flex gap-2.5">
                <span className="font-mono text-xs text-[#5B4FB8] font-semibold mt-0.5">
                  {activeModule.index}.{i + 1}
                </span>
                <span>{paragraph}</span>
              </li>
            ))}
          </ul>

          {/* Interactive Snell Dispersion & Fresnel Facet Simulator */}
          <div className="my-5 p-4 bg-[#EBE5DA]/75 rounded-lg border border-[#1C1A17]/15">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-xs font-mono uppercase tracking-wider text-[#1C1A17] font-semibold">
                  Mô phỏng Tán sắc &amp; Cắt Đa diện ({polyData.count} mặt phẳng · IOR {optical.ior.toFixed(2)})
                </h4>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span>Fresnel R: {(reflCoeff * 100).toFixed(1)}%</span>
                <span>·</span>
                <span>T: {((1 - reflCoeff) * 100).toFixed(1)}%</span>
                <span>·</span>
                <span className="text-[#5B4FB8]">
                  Góc tách phổ: {dispersionDeltaDeg.toFixed(2)}°
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-7 bg-[#1C1A17] rounded-md p-3">
                <svg
                  viewBox="0 0 320 150"
                  className="w-full h-36"
                  aria-label="Sơ đồ tia sáng khúc xạ và tán sắc qua mặt giác pha lê"
                >
                  {/* Facet boundary plane */}
                  <line
                    x1="150"
                    y1="15"
                    x2="150"
                    y2="135"
                    stroke="#EBE5DA"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                  />
                  <polygon
                    points="150,15 265,35 280,115 150,135"
                    fill="rgba(235, 229, 218, 0.08)"
                    stroke="rgba(235, 229, 218, 0.35)"
                    strokeWidth="1"
                  />
                  {/* Surface normal */}
                  <line
                    x1="75"
                    y1="75"
                    x2="225"
                    y2="75"
                    stroke="rgba(235,229,218,0.25)"
                    strokeWidth="1"
                  />
                  {/* Incident sunlight ray */}
                  <line
                    x1={150 - Math.cos(incRad) * 110}
                    y1={75 - Math.sin(incRad) * 110}
                    x2="150"
                    y2="75"
                    stroke="#FBF3E4"
                    strokeWidth="2.5"
                  />
                  {/* Fresnel reflected ray */}
                  <line
                    x1="150"
                    y1="75"
                    x2={150 - Math.cos(incRad) * 95}
                    y2={75 + Math.sin(incRad) * 95}
                    stroke="#A599FF"
                    strokeWidth={1 + reflCoeff * 3}
                    opacity="0.8"
                  />
                  {/* Dispersed Red ray (IOR - spread/2) */}
                  <line
                    x1="150"
                    y1="75"
                    x2={150 + Math.cos(refrAngleRed) * 125}
                    y2={75 + Math.sin(refrAngleRed) * 185}
                    stroke="#FF5E4D"
                    strokeWidth="2"
                  />
                  {/* Dispersed Green ray (IOR) */}
                  <line
                    x1="150"
                    y1="75"
                    x2={
                      150 +
                      Math.cos((refrAngleRed + refrAngleViolet) * 0.5) * 125
                    }
                    y2={
                      75 +
                      Math.sin((refrAngleRed + refrAngleViolet) * 0.5) * 185
                    }
                    stroke="#4ADE80"
                    strokeWidth="1.8"
                  />
                  {/* Dispersed Violet ray (IOR + spread/2) */}
                  <line
                    x1="150"
                    y1="75"
                    x2={150 + Math.cos(refrAngleViolet) * 125}
                    y2={75 + Math.sin(refrAngleViolet) * 185}
                    stroke="#818CF8"
                    strokeWidth="2"
                  />
                  <text
                    x="14"
                    y="24"
                    fill="#FBF3E4"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    SUN (θ_in = {incidentAngleDeg}°)
                  </text>
                  <text
                    x="160"
                    y="30"
                    fill="#EBE5DA"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    Crystal ({polyData.count} planes)
                  </text>
                </svg>
              </div>

              <div className="sm:col-span-5 space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label
                      htmlFor="incident-angle-slider"
                      className="font-medium text-[#1C1A17]"
                    >
                      Góc tới mặt giác (θ_in)
                    </label>
                    <span className="font-mono text-xs text-[#5B4FB8] tabular-nums">
                      {incidentAngleDeg}°
                    </span>
                  </div>
                  <input
                    id="incident-angle-slider"
                    type="range"
                    min="5"
                    max="75"
                    step="1"
                    value={incidentAngleDeg}
                    onChange={(e) =>
                      setIncidentAngleDeg(parseInt(e.target.value, 10))
                    }
                    className="w-full accent-[#5B4FB8] cursor-pointer"
                  />
                </div>
                <div className="text-xs text-[#6B645A] space-y-1 font-mono tabular-nums">
                  <div>
                    n_red = {iorRed.toFixed(3)} → θ_r ={' '}
                    {((refrAngleRed * 180) / Math.PI).toFixed(2)}°
                  </div>
                  <div>
                    n_violet = {iorViolet.toFixed(3)} → θ_v ={' '}
                    {((refrAngleViolet * 180) / Math.PI).toFixed(2)}°
                  </div>
                  <div>
                    Bán kính bao đa diện: {(polyData.bound * 100).toFixed(1)} cm
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Deobfuscated Source Code Excerpt */}
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-[#6B645A] mb-1.5">
              Mã nguồn giải mã từ pendulum-S0Bc1iQh.js
            </div>
            <pre className="p-4 bg-[#1C1A17] text-[#F5F1EA] rounded-md font-mono text-xs leading-relaxed overflow-x-auto">
              <code>{activeModule.codeExcerpt}</code>
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
