import { useEffect, useRef, useState } from "react";
import { Droppable, Draggable } from "@hello-pangea/dnd";
import type { Card } from "../types/game";
import { CardComponent } from "./CardComponent";
import { isValidWord as checkDictionaryWord } from "../utils/wordChecker";

interface WorkspaceProps {
  stagedCards: Card[];
  onStageCard?: (card: Card) => void;
  onRemoveCard: (card: Card) => void;
  onReorderCards?: (newCards: Card[]) => void;
  onClearWorkspace: () => void;
  onSubmitWord: () => void;
  isPreviewBingo?: boolean;
  onOpenSwapSkip: () => void;
  isHumanTurn: boolean;
  isAiThinking: boolean;
  potentialScore: number;
  hasBoardWords?: boolean;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  stagedCards,
  onRemoveCard,
  onClearWorkspace,
  potentialScore,
  isPreviewBingo = false,
  onSubmitWord,
  onOpenSwapSkip,
  isHumanTurn,
  isAiThinking,
  hasBoardWords = false,
}) => {
  const stagedWordText = stagedCards
    .map((c) =>
      c.isWild || c.letter === "WILD" ? c.assignedLetter || "" : c.letter,
    )
    .join("")
    .toUpperCase();

  const isValidWord =
    stagedWordText.length >= 2 && checkDictionaryWord(stagedWordText);

  const workspaceScrollRef = useRef<HTMLDivElement | null>(null);
  const cardsRowRef = useRef<HTMLDivElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [scrollHints, setScrollHints] = useState({ left: false, right: false });

  const syncScrollAndOverflow = () => {
    const el = workspaceScrollRef.current;
    if (!el) return;

    const rowWidth = cardsRowRef.current?.scrollWidth ?? el.scrollWidth;
    const overflowing = rowWidth > el.clientWidth + 1;

    // Only snap back when content truly fits and isn't mid-drag
    if (
      !overflowing &&
      el.scrollLeft !== 0 &&
      !el.querySelector("[data-rbd-drag-handle-draggable-id]")
    ) {
      el.scrollLeft = 0;
    }

    setIsOverflowing(overflowing);
    setScrollHints({
      left: overflowing && el.scrollLeft > 4,
      right: overflowing && el.scrollLeft + el.clientWidth < rowWidth - 4,
    });
  };

  useEffect(() => {
    const el = workspaceScrollRef.current;
    const row = cardsRowRef.current;

    syncScrollAndOverflow();

    if (!el || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      syncScrollAndOverflow();
    });

    observer.observe(el);
    if (row) {
      observer.observe(row);
    }

    return () => {
      observer.disconnect();
    };
  }, [stagedCards.length, stagedWordText]);

  return (
    <div className="flex flex-col gap-1 p-1.5 bg-neutral-900/95 rounded-xl border border-neutral-800 shadow-2xl">
      {/* Action Header */}
      <div className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          {stagedCards.length > 0 && (
            <button
              onClick={onClearWorkspace}
              disabled={!isHumanTurn || isAiThinking}
              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white border-2 border-white shadow-[0_0_10px_rgba(255,255,255,0.3)] active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
            >
              Clear
            </button>
          )}

          {/* 🔀 Swap / Pass Button */}
          <button
            onClick={onOpenSwapSkip}
            disabled={!isHumanTurn || isAiThinking}
            className="px-2.5 py-1 ml-3 text-[11px] font-bold rounded-lg bg-indigo-950 hover:bg-indigo-900 text-white border border-indigo-400 shadow-[0_0_10px_rgba(129,140,248,0.3)] active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
          >
            Swap / Pass
          </button>
        </div>

        <button
          onClick={onSubmitWord}
          disabled={stagedCards.length < 2 || !isValidWord}
          className={`px-3 py-1 text-[11px] font-black rounded-lg transition-all shadow-md ${
            stagedCards.length < 2
              ? "bg-neutral-800 text-amber-300 border-2 border-amber-500/70 opacity-100 cursor-not-allowed"
              : !isValidWord
                ? "bg-rose-950 text-rose-200 border-2 border-rose-500 opacity-100 cursor-not-allowed"
                : "bg-linear-to-r from-pink-500 via-purple-500 to-cyan-500 hover:from-pink-400 hover:to-cyan-400 text-slate-950 font-black border-2 border-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.5)] active:scale-95 cursor-pointer"
          }`}
        >
          {stagedCards.length < 2 ? (
            <span className="flex items-center gap-1">
              <span>⚠️</span> 2+ Letters Required
            </span>
          ) : !isValidWord ? (
            <span className="flex items-center gap-1">
              <span>🚫</span> Invalid Word
            </span>
          ) : (
            <span className="flex items-center gap-1 tracking-wide">
              <span>✨</span> Play Word (+
              {potentialScore + (isPreviewBingo ? 50 : 0)} pts)
              {isPreviewBingo && (
                <span className="text-amber-300 ml-0.5">🎉 50 Bingo!</span>
              )}
            </span>
          )}
        </button>
      </div>

      {/* Relative wrapper keeps edge fades pinned while tiles scroll underneath */}
      <div className="relative rounded-xl">
        {/* Pinned Left Scroll Fade */}
        {scrollHints.left && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-6 rounded-l-xl bg-gradient-to-r from-neutral-950 via-neutral-950/70 to-transparent z-10" />
        )}

        {/* Staged Cards Container with Droppable zone */}
        <Droppable droppableId="workspace-rack" direction="horizontal">
          {(provided, snapshot) => (
            <div
              ref={(el) => {
                provided.innerRef(el);
                workspaceScrollRef.current = el;
              }}
              {...provided.droppableProps}
              onScroll={syncScrollAndOverflow}
              className={`relative min-h-16 sm:min-h-20 p-2 sm:p-3 rounded-xl transition-all overflow-x-auto overflow-y-hidden scrollbar-none touch-manipulation ${
                snapshot.isDraggingOver
                  ? "bg-cyan-950/50 shadow-inner"
                  : stagedCards.length === 0
                    ? "bg-neutral-950/90 shadow-[0_0_15px_rgba(34,211,238,0.12)]"
                    : "bg-neutral-950/90 border border-cyan-500/40"
              }`}
            >
              {(stagedCards.length === 0 || snapshot.isDraggingOver) && (
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full rounded-xl"
                  aria-hidden="true"
                >
                  <rect
                    x="1"
                    y="1"
                    width="calc(100% - 2px)"
                    height="calc(100% - 2px)"
                    rx="11"
                    ry="11"
                    fill="none"
                    stroke={
                      snapshot.isDraggingOver
                        ? "rgb(34 211 238)"
                        : "rgba(34, 211, 238, 0.65)"
                    }
                    strokeWidth="2"
                    strokeDasharray="12 10"
                    strokeLinecap="round"
                    className={
                      snapshot.isDraggingOver
                        ? "animate-marching-ants-fast"
                        : "animate-marching-ants"
                    }
                  />
                </svg>
              )}

              {stagedCards.length === 0 && !snapshot.isDraggingOver ? (
                <div className="flex flex-col items-center justify-center text-center px-1.5 gap-0.5 pointer-events-none min-h-12">
                  <p className="text-[clamp(12px,3.6vw,16px)] font-semibold text-cyan-300 tracking-tight leading-tight whitespace-nowrap animate-[pulse_3.5s_ease-in-out_infinite]">
                    Place cards here — tap or drag from hand
                  </p>
                  <p className="text-[clamp(11px,3.1vw,14px)] font-medium text-neutral-100 tracking-tight leading-tight whitespace-nowrap">
                    {hasBoardWords
                      ? "Tip: Tap board words to steal & extend, &/or anagram"
                      : "Build a 2+ letter word to start"}
                  </p>
                </div>
              ) : (
                <div
                  ref={cardsRowRef}
                  className={`flex items-center gap-1.5 sm:gap-2 w-max min-w-full ${
                    isOverflowing ? "justify-start" : "justify-center"
                  }`}
                >
                  {stagedCards.map((card, index) => (
                    <Draggable
                      key={card.id}
                      draggableId={card.id}
                      index={index}
                    >
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          {...provided.dragHandleProps}
                          onClick={() => onRemoveCard(card)}
                          className={`shrink-0 cursor-grab active:cursor-grabbing transition-transform touch-none ${
                            snapshot.isDragging
                              ? "z-50 scale-110 opacity-90 shadow-2xl"
                              : ""
                          }`}
                          title="Drag to reorder, or tap to return to hand"
                        >
                          <CardComponent card={card} size="md" state="active" />
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </div>
          )}
        </Droppable>

        {/* Pinned Right Scroll Fade */}
        {scrollHints.right && (
          <div className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-xl bg-gradient-to-l from-neutral-950 via-neutral-950/70 to-transparent z-10" />
        )}
      </div>
    </div>
  );
};
