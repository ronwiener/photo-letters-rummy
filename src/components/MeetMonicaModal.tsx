import React, { useEffect } from "react";

interface MeetMonicaModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MeetMonicaModal: React.FC<MeetMonicaModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meet-monica-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[88vh] overflow-y-auto rounded-2xl border border-amber-400/40 bg-neutral-900 p-5 text-neutral-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Row: Portrait on the Left, Centered Stacked Dedication on the Right */}
        <div className="flex items-center gap-4 mb-4">
          <div className="shrink-0 rounded-xl border border-amber-400/30 bg-neutral-950/90 p-1.5 shadow-md">
            <img
              src="/images/monica-greyhound.jpg"
              alt="Greyhound Monica"
              className="h-40 w-auto rounded-lg object-contain"
            />
          </div>

          <div
            id="meet-monica-title"
            className="flex-1 min-w-0 flex flex-col items-center justify-center text-center leading-tight"
          >
            <span className="text-xl font-bold text-amber-200">
              In Loving Memory
            </span>
            <span className="text-lg font-bold text-amber-200 mt-0.5">of</span>
            <span className="text-2xl font-bold text-amber-200 mt-0.5">
              Monica
            </span>
          </div>
        </div>

        {/* Dedication Blurb */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4 text-base leading-relaxed text-neutral-100">
          <p>
            <em>Photo Letter Word War</em> is dedicated to my beloved greyhound,
            Monica. Whether she was sprinting at full speed or napping like a
            champion on the couch, she brought endless joy into my life. When
            you play against AI Monica, you&apos;re playing in honor of the
            sweetest competitor I&apos;ve ever known.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] py-3 text-base font-extrabold text-neutral-950 transition-all cursor-pointer"
        >
          Back to Menu
        </button>
      </div>
    </div>
  );
};
