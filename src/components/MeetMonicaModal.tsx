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
        {/* Top Row: Portrait on the Left, Enlarged Heading on the Right */}
        <div className="flex items-center gap-4 mb-4">
          <div className="shrink-0 rounded-xl border border-amber-400/30 bg-neutral-950/90 p-1.5 shadow-md">
            <img
              src="/images/monica-greyhound.jpg"
              alt="Greyhound Monica"
              className="h-40 w-auto rounded-lg object-contain"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
                Game Dedication
              </p>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Meet Monica modal"
                className="shrink-0 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-sm font-bold text-neutral-200 hover:bg-neutral-700 hover:text-white transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>

            <h2
              id="meet-monica-title"
              className="text-3xl font-black text-white leading-tight mt-1.5"
            >
              Meet Monica
            </h2>

            <p className="text-sm font-semibold text-amber-200 mt-1.5">
              In Loving Memory of Monica
            </p>
          </div>
        </div>

        {/* Dedication Blurb */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-4 text-base leading-relaxed text-neutral-100">
          <p>
            <em>Photo Letter Word War</em> is dedicated to my beloved greyhound,
            Monica. Whether she was sprinting at full speed or napping like a
            champion on the couch, she brought endless joy, grace, and heart
            into my life. When you play against AI Monica, you&apos;re playing
            in honor of the sweetest competitor I&apos;ve ever known.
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
