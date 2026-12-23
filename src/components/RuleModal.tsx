import React, { useState } from "react";
import { Browser } from "@capacitor/browser";

const openExternalLink = async (
  e: React.MouseEvent<HTMLAnchorElement>,
  url: string,
) => {
  e.preventDefault();
  await Browser.open({ url });
};

interface RulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<
    "overview" | "stealing" | "wilds" | "scoring" | "match"
  >("overview");

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-4 px-3.5 animate-fade-in">
      <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-4 sm:p-5 w-full max-w-lg shadow-2xl flex flex-col gap-3 max-h-[92vh] overflow-hidden text-neutral-200">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-neutral-800 pb-2.5">
          <div>
            <span className="text-xs font-black uppercase tracking-widest text-cyan-400">
              Official Guide
            </span>
            <h2 className="text-xl font-black text-white leading-tight">
              <span className="block text-sm font-bold text-slate-300">
                How to Play
              </span>
              <span className="block tracking-tight">
                PHOTO LETTER WORD WAR
              </span>
            </h2>
          </div>
        </div>

        {/* Tab Navigation: 5 tabs sized so no label clips on iPhone */}
        <div className="grid grid-cols-5 gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-[11px] font-extrabold tracking-tight text-center">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`py-2 px-0.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "overview"
                ? "bg-cyan-600 text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Turn Flow
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stealing")}
            className={`py-2 px-0.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "stealing"
                ? "bg-amber-500 text-slate-950 font-black"
                : "text-amber-400/90 hover:text-amber-300"
            }`}
          >
            ⚡ Steal
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("wilds")}
            className={`py-2 px-0.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "wilds"
                ? "bg-cyan-600 text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            ★ Wilds
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("scoring")}
            className={`py-2 px-0.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "scoring"
                ? "bg-cyan-600 text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            Scoring
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("match")}
            className={`py-2 px-0.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "match"
                ? "bg-cyan-600 text-white"
                : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            End Game
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto pr-0.5 text-base flex flex-col gap-2.5 leading-snug">
          {activeTab === "overview" && (
            <div className="flex flex-col gap-2.5">
              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-amber-400 uppercase text-xs tracking-wide mb-1">
                  1. Unified Deck &amp; Hand Size
                </h3>
                <p className="text-neutral-200">
                  Games use a single <strong>100-card deck</strong> with no
                  discard pile. Each player maintains a hand of{" "}
                  <strong>8 cards</strong>, which automatically replenishes back
                  to 8 at the end of every turn until the deck runs out.
                </p>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-pink-400 uppercase text-xs tracking-wide mb-1">
                  2. Turn Actions
                </h3>
                <p className="text-neutral-200">
                  On the very 1st turn of game play, whether it&apos;s Monica or
                  you, there is a choice of three actions:
                </p>
                <ul className="list-disc list-inside space-y-1 text-neutral-300 mt-1.5">
                  <li>
                    <strong>Submit Word:</strong> Play 1 word (2+ letters) from
                    your hand.
                  </li>
                  <li>
                    <strong>Trade Letters:</strong> Swap any or all cards back
                    into the deck for new ones (ends turn).
                  </li>
                  <li>
                    <strong>Pass Turn:</strong> Skip your turn if you have no
                    moves.
                  </li>
                </ul>
                <p className="font-semibold text-pink-300 text-sm mt-2 leading-snug">
                  On later turns all three actions remain in play, and once a
                  word is on the board, stealing becomes an option.
                </p>
              </div>
            </div>
          )}

          {activeTab === "stealing" && (
            <div className="flex flex-col gap-2 text-sm">
              <div className="bg-amber-950/40 p-2.5 rounded-xl border border-amber-800/60">
                <h3 className="font-extrabold text-amber-300 uppercase text-xs tracking-wide mb-0.5">
                  ⚡ Word Stealing Mechanics
                </h3>
                <p className="text-amber-100 leading-snug">
                  Starting on Turn 2, take any word from the board, add one or
                  more cards from your hand, and rearrange all letters into a
                  new valid word to execute a <strong>Steal</strong>.
                </p>
              </div>

              <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800">
                <h4 className="font-extrabold text-pink-400 uppercase text-xs tracking-wide mb-0.5">
                  Steal Bonus = 2x Added Letters
                </h4>
                <p className="text-neutral-200 leading-snug">
                  Every card added from your hand earns{" "}
                  <strong>Double Letter Points (2x)</strong>, plus the original
                  root word&apos;s letter value (1x) and the new word length
                  bonus.
                </p>
              </div>

              <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800 space-y-1.5">
                <h3 className="font-extrabold text-amber-400 uppercase text-xs tracking-wide">
                  Scoring Modes
                </h3>

                <div className="bg-neutral-900 p-2 rounded-lg border border-neutral-800">
                  <h4 className="font-extrabold text-rose-400 uppercase text-xs mb-0.5">
                    High Risk
                  </h4>
                  <p className="text-neutral-200 leading-snug">
                    Stealing transfers word ownership to you{" "}
                    <strong>and deducts</strong> the original word&apos;s point
                    value from your opponent&apos;s score.
                  </p>
                </div>

                <div className="bg-neutral-900 p-2 rounded-lg border border-neutral-800">
                  <h4 className="font-extrabold text-emerald-400 uppercase text-xs mb-0.5">
                    Low Risk
                  </h4>
                  <p className="text-neutral-200 leading-snug">
                    Stealing awards full points to you while your opponent{" "}
                    <strong>keeps all previously earned points</strong>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === "wilds" && (
            <div className="flex flex-col gap-2.5">
              <div className="bg-amber-950/30 p-3 rounded-xl border border-amber-500/30">
                <h3 className="font-extrabold text-amber-400 uppercase text-xs tracking-wide mb-1">
                  ★ Playing a Wild Card
                </h3>
                <p className="text-neutral-200">
                  A Wild Card can represent any letter from{" "}
                  <strong>A to Z</strong>.
                </p>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-cyan-400 uppercase text-xs tracking-wide mb-1">
                  ↺ How to Swap a Wild Card
                </h3>
                <p className="text-neutral-200 mb-1.5">
                  If a Wild on the board acts as a letter you hold (for example,{" "}
                  <strong>&quot;E&quot;</strong>):
                </p>
                <ol className="list-decimal list-inside text-neutral-200 text-sm flex flex-col gap-1 bg-neutral-900/80 p-2.5 rounded-lg border border-neutral-800">
                  <li>
                    Tap the board word to open the{" "}
                    <strong>Word Inspector</strong>.
                  </li>
                  <li>
                    Tap <strong>&quot;Swap Wild Card&quot;</strong>.
                  </li>
                  <li>
                    Your letter replaces the Wild, and the Wild moves to your
                    hand.
                  </li>
                </ol>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-rose-400 uppercase text-xs tracking-wide mb-1">
                  Wild Card Penalties
                </h3>
                <p className="text-neutral-200">
                  Wild Cards add <strong>0 base points</strong> to played words
                  and carry a <strong>-30 point penalty</strong> if left in your
                  hand when the game ends.
                </p>
              </div>
            </div>
          )}

          {activeTab === "scoring" && (
            <div className="flex flex-col gap-2.5">
              <div className="bg-cyan-950/40 p-3 rounded-xl border border-cyan-800/60">
                <h3 className="font-extrabold text-cyan-300 uppercase text-xs tracking-wide mb-1">
                  How Words Are Scored
                </h3>
                <p className="text-cyan-100">
                  Score equals base letter values plus word length bonuses and
                  stealing points. Words must be{" "}
                  <strong>2 or more letters</strong>.
                </p>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-amber-400 uppercase text-xs tracking-wide mb-1.5">
                  1. Base Letter Values
                </h3>
                <div className="grid grid-cols-2 gap-1.5 text-sm">
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">
                      A, E, I, O, U, L, N, S, T, R
                    </span>
                    <span className="font-bold text-amber-300 shrink-0">
                      1 pt
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">D, G</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      2 pts
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">B, C, M, P</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      3 pts
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">F, H, V, W, Y</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      4 pts
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">K</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      5 pts
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2">
                    <span className="text-neutral-200">J, X</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      8 pts
                    </span>
                  </div>
                  <div className="bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800 flex justify-between gap-2 col-span-2">
                    <span className="text-neutral-200">Q, Z</span>
                    <span className="font-bold text-amber-300 shrink-0">
                      10 pts
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800 space-y-2">
                <h3 className="font-extrabold text-cyan-400 uppercase text-xs tracking-wide">
                  2. Word Length Bonuses
                </h3>

                <div className="grid grid-cols-2 gap-1.5 text-sm">
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>2 Letters</span>
                    <span className="font-bold text-cyan-400">+0 pts</span>
                  </div>
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>3 Letters</span>
                    <span className="font-bold text-cyan-400">+2 pts</span>
                  </div>
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>4 Letters</span>
                    <span className="font-bold text-cyan-400">+5 pts</span>
                  </div>
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>5 Letters</span>
                    <span className="font-bold text-cyan-400">+10 pts</span>
                  </div>
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>6 Letters</span>
                    <span className="font-bold text-cyan-400">+16 pts</span>
                  </div>
                  <div className="flex justify-between bg-neutral-900 px-2.5 py-1.5 rounded border border-neutral-800">
                    <span>7 Letters</span>
                    <span className="font-bold text-cyan-400">+25 pts</span>
                  </div>

                  <div className="col-span-2 flex flex-col gap-0.5 bg-neutral-900 px-2.5 py-2 rounded border border-neutral-800">
                    <span className="font-semibold text-white">
                      8+ Letters (Board Word)
                    </span>
                    <span className="font-bold text-cyan-400 text-sm">
                      35 pts for 8 letters, +10 pts for each letter beyond 8.
                    </span>
                  </div>
                </div>

                <p className="text-sm text-neutral-300 leading-snug">
                  Extending a word to 8 or more letters awards the additional
                  length bonus.
                </p>

                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-amber-200">
                  <div className="flex items-center gap-1.5 font-bold text-amber-400 text-sm mb-0.5">
                    <span>🎉</span>
                    <h4>8-Letter &ldquo;Bingo&rdquo; Bonus (+50 Pts)</h4>
                  </div>
                  <p className="text-sm leading-snug text-slate-200">
                    Play all <strong className="text-white">8 letters</strong>{" "}
                    from your hand in one turn for an extra{" "}
                    <strong className="text-amber-400">+50 pt Bingo</strong>{" "}
                    bonus.
                  </p>
                </div>
              </div>

              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-rose-400 uppercase text-xs tracking-wide mb-1">
                  3. Game End Hand Penalties
                </h3>
                <p className="text-neutral-200 text-sm leading-snug">
                  Going out carries <strong>0 penalty points</strong>. Your
                  opponent has remaining hand letter values deducted (plus{" "}
                  <strong>-30 pts</strong> per wild card). On stalemates, both
                  players deduct remaining hand values.
                </p>
              </div>
            </div>
          )}

          {activeTab === "match" && (
            <div className="flex flex-col gap-2.5">
              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800">
                <h3 className="font-extrabold text-pink-400 uppercase text-xs tracking-wide mb-1.5">
                  End of Game Conditions
                </h3>
                <ul className="list-disc list-inside space-y-1.5 text-neutral-200">
                  <li>
                    <strong>Going Out:</strong> A player empties their hand to 0
                    cards once the deck is empty.
                  </li>
                  <li>
                    <strong>Stalemate:</strong> Both players pass{" "}
                    <strong>2 times</strong> because they cannot make a play.
                  </li>
                  <li>
                    <strong>
                      Highest net score at the end wins the match!
                    </strong>
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer: Primary CTA + Privacy Policy + Word List Attribution */}
        <div className="flex flex-col gap-2 pt-2 border-t border-neutral-800/80">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 bg-neutral-800 hover:bg-neutral-700 text-white font-extrabold text-sm uppercase tracking-wider rounded-xl transition-all cursor-pointer"
          >
            Got It, Let&apos;s Play!
          </button>

          <a
            href="https://photoletterwordwar.netlify.app/privacy"
            target="_blank"
            rel="noreferrer"
            onClick={(e) =>
              openExternalLink(
                e,
                "https://photoletterwordwar.netlify.app/privacy",
              )
            }
            className="w-full py-1.5 text-sm font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 transition cursor-pointer text-center"
          >
            🔒 Read Game Privacy Policy
          </a>

          <p className="text-[11px] leading-snug text-neutral-400 text-center px-1">
            Easy/Medium AI word filtering uses{" "}
            <a
              href="https://github.com/david47k/top-english-wordlists"
              target="_blank"
              rel="noreferrer"
              onClick={(e) =>
                openExternalLink(
                  e,
                  "https://github.com/david47k/top-english-wordlists",
                )
              }
              className="underline underline-offset-2 text-neutral-300 hover:text-white cursor-pointer"
            >
              david47k/top-english-wordlists
            </a>{" "}
            (
            <a
              href="https://creativecommons.org/licenses/by/3.0/"
              target="_blank"
              rel="noreferrer"
              onClick={(e) =>
                openExternalLink(
                  e,
                  "https://creativecommons.org/licenses/by/3.0/",
                )
              }
              className="underline underline-offset-2 text-neutral-300 hover:text-white cursor-pointer"
            >
              CC BY 3.0
            </a>
            ).
          </p>

          <p className="text-[11px] leading-snug text-neutral-400 text-center px-1">
            Full game validation and Pro AI use a custom-compiled ~130k English
            dictionary assembled from open-source word lists.
          </p>
        </div>
      </div>
    </div>
  );
};
