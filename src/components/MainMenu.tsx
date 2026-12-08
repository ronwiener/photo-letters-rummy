import React, { useState } from "react";
import type { AIDifficulty, ScoringMode } from "../types/game";
import { ScoringModeModal } from "./ScoringModeModal";
import { MeetMonicaModal } from "./MeetMonicaModal";

interface MainMenuProps {
  botName: string;
  aiDifficulty: AIDifficulty;
  scoringMode: ScoringMode;
  onSelectDifficulty: (diff: AIDifficulty) => void;
  onSelectScoringMode: (mode: ScoringMode) => void;
  onStartMatch: () => void;
  onOpenRules: () => void;
  onOpenStats: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  botName,
  aiDifficulty,
  scoringMode,
  onSelectDifficulty,
  onSelectScoringMode,
  onStartMatch,
  onOpenRules,
  onOpenStats,
}) => {
  // State to manage the explanation modal for mode selection
  const [explainMode, setExplainMode] = useState<ScoringMode | null>(null);
  const [isMonicaModalOpen, setIsMonicaModalOpen] = useState(false);

  const handleModeClick = (mode: ScoringMode) => {
    onSelectScoringMode(mode);
    setExplainMode(mode);
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col justify-center items-center p-6 gap-6 relative overflow-hidden">
      {/* Background Glow Accents */}
      <div className="absolute -top-24 -left-24 w-72 h-72 bg-cyan-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-pink-600/20 rounded-full blur-3xl pointer-events-none" />

      {/* Title Header */}
      <div className="flex flex-col items-center text-center z-10">
        <span className="text-xs font-white uppercase tracking-[0.3em] text-white-400 bg-cyan-950/50 px-3 py-1 rounded-full border border-cyan-500/30 mb-2">
          Word Card Game
        </span>
        <h1
          style={{
            WebkitTextStroke: "1.5px #ffffff",
            paintOrder: "stroke fill",
          }}
          className="flex flex-col items-center text-center font-black tracking-tight text-red-600 drop-shadow-[0_0_25px_rgba(239,68,68,0.5)] leading-none select-none"
        >
          <span
            style={{
              WebkitTextStroke: "1px #ffffff",
              paintOrder: "stroke fill",
            }}
            className="text-xl sm:text-2xl tracking-wider"
          >
            PHOTO LETTER
          </span>
          <span className="text-4xl sm:text-5xl mt-0.5">WORD WAR</span>
        </h1>
        <h2 className="text-base sm:text-base text-neutral-300 mt-2.5 max-w-sm leading-relaxed">
          Colorful and fun word building card game playing against AI Monica.
          Create your own word or steal Monica's by rearranging or adding on.
          Pick{" "}
          <strong className="text-red-500 text-base uppercase">Low Risk</strong>{" "}
          to keep all your points, or{" "}
          <strong className="text-red-500 text-base uppercase">
            High Risk
          </strong>{" "}
          for even bigger scores by stealing your opponents points. Highest
          point total at the end of the game is the winner! Good Luck because
          Monica has a huge vocabulary!
        </h2>
      </div>

      {/* Main Options Card */}
      <div className="w-full max-w-xs flex flex-col gap-4 z-10 bg-neutral-900/80 p-5 rounded-3xl border border-neutral-800 backdrop-blur-md shadow-2xl">
        {/* Play Button */}
        <button
          onClick={onStartMatch}
          className="w-full py-3.5 bg-white hover:bg-neutral-100 text-red-600 font-black text-base uppercase tracking-wider rounded-2xl shadow-[0_0_25px_rgba(239,68,68,0.3)] transition-all cursor-pointer transform active:scale-95"
        >
          Play vs {botName}
        </button>
        <button
          type="button"
          onClick={() => setIsMonicaModalOpen(true)}
          className="rounded-xl border border-amber-400/40 bg-amber-950/40 hover:bg-amber-900/50 px-3.5 py-2 text-sm font-bold text-amber-200 transition-colors cursor-pointer"
        >
          Meet Monica
        </button>

        {/* Rules Button */}
        <button
          onClick={onOpenRules}
          className="w-full py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-sm uppercase tracking-wider rounded-2xl border border-neutral-700 transition-all cursor-pointer"
        >
          📖 How to Play & Rules
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenStats();
          }}
          className="w-full py-3 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-bold text-sm uppercase tracking-wider rounded-2xl border border-neutral-700 transition-all cursor-pointer"
        >
          📊 Statistics
        </button>

        {/* AI Opponent Difficulty Selector */}
        <div className="pt-2 border-t border-neutral-800/80 flex flex-col gap-1.5 text-center">
          <span className="text-[12px] font-extrabold uppercase tracking-widest text-neutral-400">
            {botName} AI Difficulty
          </span>
          <div className="grid grid-cols-3 gap-1.5 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
            {(["easy", "medium", "pro"] as const).map((diff) => (
              <button
                key={diff}
                onClick={() => onSelectDifficulty(diff)}
                className={`py-1.5 rounded-lg text-sm font-black uppercase transition-all cursor-pointer ${
                  aiDifficulty === diff
                    ? "bg-red-600 text-white shadow-[0_0_10px_rgba(219,39,119,0.5)]"
                    : "text-neutral-500 hover:text-neutral-300"
                }`}
              >
                {diff === "medium" ? "MED" : diff}
              </button>
            ))}
          </div>
        </div>

        {/* 🗡️ GAME SCORING MODE TOGGLE */}
        <div className="pt-2 border-t border-neutral-800/80 flex flex-col gap-1.5 text-center">
          <span className="text-[12px] font-extrabold uppercase tracking-widest text-neutral-400">
            Game Play Style
          </span>
          <div className="grid grid-cols-2 gap-1.5 bg-neutral-950 p-1 rounded-xl border border-neutral-800">
            <button
              type="button"
              onClick={() => handleModeClick("cutthroat")}
              className={`py-1.5 px-2 rounded-lg text-[14px] font-black uppercase transition-all cursor-pointer ${
                scoringMode === "cutthroat"
                  ? "bg-red-600 text-white shadow-[0_0_10px_rgba(225,29,72,0.5)]"
                  : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              High Risk
            </button>
            <button
              type="button"
              onClick={() => handleModeClick("accumulator")}
              className={`py-1.5 px-2 rounded-lg text-[14px] font-black uppercase transition-all cursor-pointer ${
                scoringMode === "accumulator"
                  ? "bg-white text-red-600 shadow-[0_0_10px_rgba(255,255,255,0.4)]"
                  : "text-neutral-500 hover:text-neutral-300"
              }`}
            >
              Low Risk
            </button>
          </div>
        </div>
      </div>

      {/* 📜 Scoring Mode Explanation Modal */}
      <ScoringModeModal
        mode={explainMode}
        onSelectMode={onSelectScoringMode}
        onClose={() => setExplainMode(null)}
        onConfirm={() => setExplainMode(null)}
      />
      <MeetMonicaModal
        isOpen={isMonicaModalOpen}
        onClose={() => setIsMonicaModalOpen(false)}
      />
    </div>
  );
};
