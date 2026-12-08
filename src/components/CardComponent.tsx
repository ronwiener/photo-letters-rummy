import React, { useEffect, useState } from "react";
import type { Card } from "../types/game";
import { getCardPointValue } from "../utils/scoreUtils";

interface CardComponentProps {
  card: Card;
  state?: "inactive" | "active" | "selected" | "illuminated";
  onClick?: () => void;
  size?: "xs" | "sm" | "md" | "lg";
}

export const CardComponent: React.FC<CardComponentProps> = ({
  card,
  state = "inactive",
  onClick,
  size = "md",
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [card.photoUrl]);

  // 📐 REDUCED CARD DIMENSIONS & TEXT SIZES TO SAVE VIEW SPACE
  const sizeClasses = {
    xs: "w-7 h-10 sm:w-8 sm:h-11 text-[8px]", // 8–10 letter shared board words
    sm: "w-8 h-11 text-[9px]", // Standard board word tiles
    md: "w-11 h-16 text-[10px]", // Hand & workspace cards
    lg: "w-16 h-22 text-xs", // Featured/selected cards
  };

  const wildOverlayTextClass =
    size === "xs"
      ? "text-xl font-black"
      : size === "sm"
        ? "text-2xl font-black"
        : "text-4xl sm:text-5xl font-black";

  const pointBadgeClass =
    size === "xs" ? "text-[9px] font-bold" : "text-[11px] font-bold";

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("application/json", JSON.stringify(card));
    e.dataTransfer.effectAllowed = "move";
  };

  const pointValue = getCardPointValue(card);
  const isWild = card.isWild || card.letter === "WILD";
  const displayLetter = card.assignedLetter || (isWild ? "WILD" : card.letter);

  return (
    <div
      draggable
      onDragStart={handleDragStart}
      onClick={onClick}
      className={`letter-card-container relative overflow-hidden cursor-pointer transition-colors duration-150 border rounded-md ${
        isWild
          ? "bg-gradient-to-br from-amber-950 via-neutral-900 to-purple-950 border-amber-500/60 shadow-[0_0_8px_rgba(245,158,11,0.2)]"
          : "bg-neutral-900 border-neutral-700/50"
      } ${sizeClasses[size]} card-state-${state}`}
    >
      {/* 📸 CARD PHOTO IMAGE (Enhanced with higher brightness, contrast & vivid saturation) */}
      {card.photoUrl && !imgError ? (
        <img
          src={card.photoUrl}
          alt={`Photo letter ${displayLetter}`}
          loading="eager"
          decoding="async"
          draggable={false}
          className="letter-card-img pointer-events-none select-none w-full h-full object-cover"
          onError={() => setImgError(true)}
        />
      ) : (
        /* 🎨 STYLED FALLBACK / UNASSIGNED WILD CARD DISPLAY */
        <div className="w-full h-full flex flex-col items-center justify-center p-0.5 text-center bg-gradient-to-b from-neutral-800 to-neutral-950">
          <span
            className={`font-black tracking-wider ${
              isWild && !card.assignedLetter
                ? "text-[11px] text-amber-400 uppercase drop-shadow-[0_0_6px_rgba(245,158,11,0.6)]"
                : size === "xs"
                  ? "text-xs text-cyan-300"
                  : "text-base text-cyan-300"
            }`}
          >
            {displayLetter}
          </span>
        </div>
      )}

      {/* 🌟 OVERSIZED WILD CARD OVERLAY (BOARD ASSIGNED) */}
      {isWild && card.assignedLetter && (
        <div className="absolute inset-0 bg-black/55 flex items-center justify-center border-2 border-cyan-400 rounded-md pointer-events-none">
          <span
            className={`${wildOverlayTextClass} text-cyan-200 drop-shadow-[0_0_12px_rgba(6,182,212,1)] tracking-wider uppercase leading-none`}
          >
            {card.assignedLetter}
          </span>
        </div>
      )}

      {/* 🌟 POINT BADGE FOR REGULAR CARDS */}
      {!isWild && (
        <div
          className={`absolute bottom-0 z-10 text-yellow-300 ${pointBadgeClass} leading-none select-none pointer-events-none ${
            (card.assignedLetter || card.letter || "").toUpperCase() === "Q"
              ? "left-0 bottom-0"
              : "right-0 bottom-0"
          }`}
          style={{
            textShadow:
              "1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 0 1px 2px rgba(0,0,0,0.8)",
          }}
        >
          {pointValue}
        </div>
      )}

      {/* 🌟 WILD CARD STAR BADGE */}
      {isWild && (
        <div
          className={`absolute bottom-1 z-10 pointer-events-none text-amber-300 text-[10px] leading-none font-black drop-shadow-[0_2px_2px_rgba(0,0,0,0.99)] ${
            (card.assignedLetter || card.letter || "").toUpperCase() === "Q"
              ? "left-1"
              : "right-1"
          }`}
        >
          ★
        </div>
      )}
    </div>
  );
};
