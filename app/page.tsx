'use client';

import React, { useRef, useState } from 'react';
import PendulumStage from '@/components/PendulumStage';
import ArchitectureAnalysis from '@/components/ArchitectureAnalysis';
import LibraryDocsSection from '@/components/LibraryDocsSection';
import {
  CRYSTAL_PRESETS,
  CrystalCutType,
  CrystalPendulumEngine,
  CrystalPreset,
  OpticalConfig,
  RenderPassMode,
} from '@/lib/crystal-pendulum';

export default function HomePage() {
  const engineRef = useRef<CrystalPendulumEngine | null>(null);
  const [activePreset, setActivePreset] = useState<CrystalPreset>(
    CRYSTAL_PRESETS[0]
  );
  const [cutType, setCutType] = useState<CrystalCutType>(
    CRYSTAL_PRESETS[0].cutType
  );
  const [optical, setOptical] = useState<OpticalConfig>({
    ...CRYSTAL_PRESETS[0].optical,
  });
  const [gravity, setGravity] = useState<number>(
    CRYSTAL_PRESETS[0].physics.gravity
  );
  const [renderPass, setRenderPass] = useState<RenderPassMode>('composite');

  const handleSelectPreset = (preset: CrystalPreset) => {
    setActivePreset(preset);
    setCutType(preset.cutType);
    setOptical({ ...preset.optical });
    setGravity(preset.physics.gravity);
    engineRef.current?.applyPreset(preset);
  };

  const handleChangeCutType = (newCut: CrystalCutType) => {
    setCutType(newCut);
    engineRef.current?.setCutType(newCut);
  };

  const handleChangeOptical = (partial: Partial<OpticalConfig>) => {
    setOptical((prev) => {
      const updated = { ...prev, ...partial };
      engineRef.current?.updateOpticalConfig(partial);
      return updated;
    });
  };

  const handleChangeGravity = (newG: number) => {
    setGravity(newG);
    engineRef.current?.updateGravity(newG);
  };

  const handleChangeRenderPass = (mode: RenderPassMode) => {
    setRenderPass(mode);
    engineRef.current?.setRenderPass(mode);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#EBE5DA] text-[#1C1A17]">
      {/* Strict 3-Zone Top Navigation Bar Contract */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-8 px-6 py-3.5 bg-[#EBE5DA]/95 border-b border-[#1C1A17]/15">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#stage"
          className="font-display text-lg font-semibold tracking-tight text-[#1C1A17] whitespace-nowrap shrink-0"
        >
          Prismatica 018
        </a>

        {/* Zone 2: 4 concise single-line text navigation links */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-7 text-xs font-mono uppercase tracking-[0.06em] text-[#6B645A]"
        >
          <a
            href="#stage"
            className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Interactive Stage
          </a>
          <a
            href="#analysis"
            className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Architecture Analysis
          </a>
          <a
            href="#library-api"
            className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Library API
          </a>
          <a
            href="https://codevember.vercel.app/018/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#1C1A17] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Original 018 ↗
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              engineRef.current?.drop();
              engineRef.current?.spin(4.2);
            }}
            className="px-4 py-2 text-xs font-mono uppercase tracking-[0.06em] text-[#F5F1EA] bg-[#1C1A17] rounded-md hover:bg-[#312E29] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Drop &amp; Spin
          </button>
        </div>
      </header>

      <main className="flex-1">
        <PendulumStage
          activePreset={activePreset}
          cutType={cutType}
          optical={optical}
          gravity={gravity}
          renderPass={renderPass}
          onSelectPreset={handleSelectPreset}
          onChangeCutType={handleChangeCutType}
          onChangeOptical={handleChangeOptical}
          onChangeGravity={handleChangeGravity}
          onChangeRenderPass={handleChangeRenderPass}
          engineRef={engineRef}
        />

        <ArchitectureAnalysis
          cutType={cutType}
          optical={optical}
          renderPass={renderPass}
          onSelectRenderPass={handleChangeRenderPass}
        />

        <LibraryDocsSection
          activePreset={activePreset}
          cutType={cutType}
          optical={optical}
          gravity={gravity}
        />
      </main>

      <footer className="px-6 py-8 border-t border-[#1C1A17]/15 text-xs text-[#6B645A]">
        <div className="max-w-[1200px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>
            Prismatica 018 — Thư viện WebGL2 &amp; Phân tích Kiến trúc Quang học
            dựa trên Codevember Day 18 (Pendulum).
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <a href="#stage" className="hover:text-[#1C1A17] transition-colors">
              Stage
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="#analysis"
              className="hover:text-[#1C1A17] transition-colors"
            >
              Architecture
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="#library-api"
              className="hover:text-[#1C1A17] transition-colors"
            >
              Library Docs
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
