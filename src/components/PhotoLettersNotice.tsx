import { useState } from "react";

interface PhotoLettersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function PhotoLettersModal({ isOpen, onClose }: PhotoLettersModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const email = "photoletters@yahoo.com";
  const emailHref = `mailto:${email}?subject=4x6%20PhotoLetters%20Print%20Inquiry`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy email address:", email);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="photoletters-modal-title"
    >
      <div
        className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-amber-500/40 p-5 shadow-2xl text-center space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1.5">
          <h3
            id="photoletters-modal-title"
            className="text-base font-extrabold text-amber-300"
          >
            PhotoLetter Prints For Sale
          </h3>
          <p className="text-xs leading-relaxed text-slate-300">
            Sold as{" "}
            <a
              href={emailHref}
              className="font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200 touch-manipulation"
            >
              4×6 prints
            </a>
            .
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <a
            href={emailHref}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition touch-manipulation"
          >
            Contact by Email for full selection of Neon and Architectual letter
            photography available in 4×6 prints
          </a>

          <button
            type="button"
            onClick={handleCopyEmail}
            className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 active:scale-95 transition touch-manipulation cursor-pointer"
          >
            {copied ? "✓ Copied photoletters@yahoo.com!" : `Copy (${email})`}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-300">
          All letter card photographs are the property and © of{" "}
          <span className="font-semibold text-amber-300">PhotoLetters</span>.
          Reproduction or duplication is prohibited. .
        </p>

        <button
          type="button"
          onClick={onClose}
          className="text-xs font-semibold text-slate-400 hover:text-slate-200 pt-1 touch-manipulation cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}
