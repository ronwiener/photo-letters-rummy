import type { Card, PlayedWord } from "../types/game";
import { isValidWord } from "./wordChecker";
import { calculateWordPoints, calculateStealScore } from "./scoreUtils";
import { isCommonWordForDifficulty } from "../ai/commonWords";

export interface AiPlayResult {
  type: "new_word" | "extension";
  cardsUsed: Card[];
  wordText: string;
  score: number;
  targetWordId?: string;
}

export interface FindMonicaPlayOptions {
  isCommonWord?: (word: string) => boolean;
  lastTurnWasSteal?: boolean;
  consecutiveSteals?: number; // tracks back-to-back steals
  deckCount?: number;
}

// Helper: Re-orders cards array to match the character order of the target anagram word string
export function reorderCardsToMatchWord(
  cards: Card[],
  targetWord: string,
): Card[] {
  const remainingCards = cards.map((c) => ({ ...c }));
  const orderedCards: Card[] = [];

  for (const char of targetWord.toUpperCase()) {
    // 1. Try matching an exact non-wildcard card with this letter first
    let index = remainingCards.findIndex((c) => {
      const isWild =
        c.isWild === true ||
        c.letter === "WILD" ||
        c.id?.toUpperCase().includes("WILD");
      return !isWild && c.letter?.toUpperCase() === char;
    });

    // 2. If no matching regular card, match a wildcard configured for this letter
    if (index === -1) {
      index = remainingCards.findIndex((c) => {
        const isWild =
          c.isWild === true ||
          c.letter === "WILD" ||
          c.id?.toUpperCase().includes("WILD");
        return (
          isWild &&
          (c.assignedLetter?.toUpperCase() === char || !c.assignedLetter)
        );
      });
    }

    if (index !== -1) {
      const [matchedCard] = remainingCards.splice(index, 1);
      const isWild =
        matchedCard.isWild === true ||
        matchedCard.letter === "WILD" ||
        matchedCard.id?.toUpperCase().includes("WILD");

      if (isWild) {
        matchedCard.isWild = true;
        matchedCard.letter = "WILD" as any;
        matchedCard.assignedLetter = char;
      }
      orderedCards.push(matchedCard);
    }
  }

  return orderedCards;
}

/**
 * Finds a play for Monica based on hand, board, rules, and difficulty.
 * Separates stealPlays from newWordPlays to guarantee human-like steal rates.
 */
export function findMonicaPlay(
  handCards: Card[],
  wordBoard: PlayedWord[],
  difficulty: "easy" | "medium" | "pro",
  _customIsValidWord?: (word: string) => boolean,
  deckCount: number = 0,
  options: FindMonicaPlayOptions = {},
): AiPlayResult | null {
  const baseCheckWord = _customIsValidWord || isValidWord;
  const remainingDeck = options.deckCount ?? deckCount;

  // Normalize difficulty defensively in case a caller passes uppercase or unexpected casing
  const normalized = difficulty.toLowerCase();
  const level: "easy" | "medium" | "pro" =
    normalized === "easy" || normalized === "medium" || normalized === "pro"
      ? normalized
      : "medium";

  const {
    isCommonWord,
    lastTurnWasSteal = false,
    consecutiveSteals = 0,
  } = options;

  // Word filter: Easy & Medium prefer common everyday words when a hook is provided

  const isAllowedWord = (cleanWord: string): boolean => {
    if (!baseCheckWord(cleanWord)) return false;

    if (isCommonWord && (level === "easy" || level === "medium")) {
      return isCommonWord(cleanWord);
    }

    return true;
  };

  // Difficulty tuning constants
  const maxWordLength = level === "easy" ? 5 : level === "medium" ? 6 : 8;
  const maxStealWordLength = level === "easy" ? 6 : level === "medium" ? 6 : 8;
  const maxSingleTurnScore =
    level === "easy" ? 25 : level === "medium" ? 35 : 80;

  const hitStealCap =
    level === "easy" || level === "medium"
      ? consecutiveSteals >= 2
      : consecutiveSteals >= 3;

  const rawStealChance =
    level === "easy" ? 0.28 : level === "medium" ? 0.35 : 0.6;

  const stealChance =
    hitStealCap || (level === "easy" && lastTurnWasSteal) ? 0 : rawStealChance;

  // Easy now considers WILD cards normally so hands aren't artificially starved
  const allowWildThisTurn = true;

  const stealPlays: AiPlayResult[] = [];
  const newWordPlays: AiPlayResult[] = [];

  // Decide up front whether Monica is even allowed to steal this turn
  const humanWords = wordBoard.filter((w) => w.playedBy === "human");
  const shouldAttemptSteal =
    humanWords.length > 0 && Math.random() < stealChance;

  // -------------------------------------------------------------
  // 1. STEAL / EXTENSION SEARCH (only runs if roll passed)
  // -------------------------------------------------------------
  if (shouldAttemptSteal) {
    const maxStealCards =
      level === "easy" ? 2 : level === "medium" ? 2 : handCards.length;

    for (const boardItem of humanWords) {
      for (
        let len = 1;
        len <= Math.min(maxStealCards, handCards.length);
        len++
      ) {
        const combos = getSubsets(handCards, len);

        for (const combo of combos) {
          const resolvedCombo = assignWildcardsForSteal(
            combo,
            boardItem.word,
            isAllowedWord,
            maxStealWordLength,
          );
          if (!resolvedCombo) continue;

          const addedLetters = resolvedCombo.letters.join("");
          const fullCardsArray = [...boardItem.cards, ...resolvedCombo.cards];
          const combinedLetters = (boardItem.word + addedLetters).toUpperCase();

          if (combinedLetters.length <= maxStealWordLength) {
            const validAnagrams = getValidAnagrams(
              combinedLetters,
              isAllowedWord,
              maxStealWordLength,
            );

            for (const anagramWord of validAnagrams) {
              const rawScore = calculateStealScore(
                boardItem.cards,
                resolvedCombo.cards,
                fullCardsArray,
              );
              const cappedScore = Math.min(rawScore, maxSingleTurnScore);
              const reorderedCards = reorderCardsToMatchWord(
                fullCardsArray,
                anagramWord,
              );

              stealPlays.push({
                type: "extension",
                cardsUsed: reorderedCards,
                wordText: anagramWord,
                score: cappedScore,
                targetWordId: boardItem.id,
              });
            }
          }
        }
      }
    }
  }

  // -------------------------------------------------------------
  // 2. STANDALONE NEW WORD SEARCH FROM HAND
  // -------------------------------------------------------------
  const maxHandSearchLen = Math.min(maxWordLength, handCards.length);

  for (let len = 2; len <= maxHandSearchLen; len++) {
    const combos = getSubsets(handCards, len);

    for (const combo of combos) {
      if (
        !allowWildThisTurn &&
        combo.some((c) => c.isWild || c.letter === "WILD")
      ) {
        continue;
      }

      const resolvedCombos = resolveWildcardsForHand(combo, maxWordLength);

      for (const resolved of resolvedCombos) {
        const lettersStr = resolved.letters.join("").toUpperCase();
        const validAnagrams = getValidAnagrams(
          lettersStr,
          isAllowedWord,
          maxWordLength,
        );

        for (const anagramWord of validAnagrams) {
          const rawScore = calculateWordPoints(resolved.cards);
          const cappedScore = Math.min(rawScore, maxSingleTurnScore);
          const reorderedCards = reorderCardsToMatchWord(
            resolved.cards,
            anagramWord,
          );

          newWordPlays.push({
            type: "new_word",
            cardsUsed: reorderedCards,
            wordText: anagramWord,
            score: cappedScore,
          });
        }
      }
    }
  }

  // Sort both pools descending by score
  stealPlays.sort((a, b) => b.score - a.score);
  newWordPlays.sort((a, b) => b.score - a.score);

  const finalizePlay = (chosen: AiPlayResult | null): AiPlayResult | null => {
    if (import.meta.env?.DEV) {
      console.log("[MonicaAI]", {
        level,
        lastTurnWasSteal,
        consecutiveSteals,
        humanWords: humanWords.map((w) => `${w.word}(${w.word.length})`),
        shouldAttemptSteal,
        stealPlays: stealPlays.length,
        newWordPlays: newWordPlays.length,
        chosen: chosen
          ? `${chosen.type}:${chosen.wordText} (${chosen.score})`
          : null,
      });
    }
    return chosen;
  };

  // -------------------------------------------------------------
  // 3. DIFFICULTY SELECTION (STRICTLY SEPARATED)
  // -------------------------------------------------------------
  if (level === "easy") {
    // If Monica passed the 28% steal roll AND wasn't blocked by cooldown/cap, pick from the top 5 steals
    if (shouldAttemptSteal && stealPlays.length > 0) {
      const softSteals = stealPlays.filter((p) => p.score <= 24);
      const pool = softSteals.length > 0 ? softSteals : stealPlays;
      const easySteals = pool.slice(0, Math.min(5, pool.length));
      return finalizePlay(
        easySteals[Math.floor(Math.random() * easySteals.length)],
      );
    }

    // Otherwise, play strictly from newWordPlays (no voluntary pass on Easy when plays exist)
    if (newWordPlays.length === 0) return finalizePlay(null);

    const softPlays = newWordPlays.filter((p) => p.score <= 24);
    const pool = softPlays.length > 0 ? softPlays : newWordPlays;
    const easyPool = pool.slice(0, Math.min(5, pool.length));
    return finalizePlay(easyPool[Math.floor(Math.random() * easyPool.length)]);
  }

  if (level === "medium") {
    // Only steal if the 35% roll succeeded (and wasn't blocked by consecutiveSteals >= 2)
    if (shouldAttemptSteal && stealPlays.length > 0) {
      const medSteals = stealPlays.slice(0, Math.min(3, stealPlays.length));
      return finalizePlay(
        medSteals[Math.floor(Math.random() * medSteals.length)],
      );
    }

    if (newWordPlays.length === 0) return finalizePlay(null);

    if (remainingDeck > 0 && newWordPlays[0].score < 8 && Math.random() < 0.2) {
      return finalizePlay(null);
    }

    const mediumPool = newWordPlays.slice(0, Math.min(3, newWordPlays.length));
    return finalizePlay(
      mediumPool[Math.floor(Math.random() * mediumPool.length)],
    );
  }

  // PRO MODE: Evaluates steals + new words together with full tactical scoring
  const validPlays = [...stealPlays, ...newWordPlays];
  if (validPlays.length === 0) return finalizePlay(null);

  validPlays.sort((a, b) => b.score - a.score);

  const totalHandPoints = handCards.reduce(
    (sum, c) => sum + (c.isWild || c.letter === "WILD" ? 0 : c.points || 0),
    0,
  );

  const scoreProCandidate = (play: AiPlayResult): number => {
    let strategicValue = play.score;

    if (play.type === "extension") {
      strategicValue += 2;
    }

    const usedIds = new Set(play.cardsUsed.map((c) => c.id).filter(Boolean));
    const handCardsUsed = handCards.filter((c) => c.id && usedIds.has(c.id));
    const wildsUsedCount = handCardsUsed.filter(
      (c) => c.isWild || c.letter === "WILD",
    ).length;

    if (wildsUsedCount > 0) {
      const isHighImpactWildUse =
        play.score >= 16 ||
        handCardsUsed.length >= 4 ||
        handCardsUsed.length === handCards.length;
      if (!isHighImpactWildUse) {
        strategicValue -= wildsUsedCount * 6;
      }
    }

    const remainingHandPoints = Math.max(
      0,
      totalHandPoints -
        handCardsUsed.reduce(
          (sum, c) =>
            sum + (c.isWild || c.letter === "WILD" ? 0 : c.points || 0),
          0,
        ),
    );
    const pointsShed = totalHandPoints - remainingHandPoints;
    strategicValue += pointsShed * (remainingDeck === 0 ? 0.5 : 0.15);
    strategicValue += handCardsUsed.length * 1.75;

    return strategicValue;
  };

  const rankedProPlays = validPlays
    .map((play) => ({ play, strategicScore: scoreProCandidate(play) }))
    .sort((a, b) => b.strategicScore - a.strategicScore);

  const proPool = rankedProPlays.slice(0, Math.min(3, rankedProPlays.length));
  const chosenPro = proPool[Math.floor(Math.random() * proPool.length)].play;

  return finalizePlay(chosenPro);
}

function logMonicaFallback(
  pass: "pass1_common" | "pass2_140k_fallback" | "pro_direct",
  level: "easy" | "medium" | "pro",
  play: AiPlayResult | null,
) {
  if (!import.meta.env?.DEV) return;
  console.log("[MonicaAI:fallback]", {
    pass,
    level,
    chosen: play ? `${play.type}:${play.wordText} (${play.score})` : null,
  });
}

export function findMonicaPlayWithFallback(
  handCards: Card[],
  wordBoard: PlayedWord[],
  difficulty: "easy" | "medium" | "pro",
  customIsValidWord: ((word: string) => boolean) | undefined,
  deckCount: number,
  options: Omit<FindMonicaPlayOptions, "isCommonWord"> = {},
): AiPlayResult | null {
  const normalized = String(difficulty || "medium").toLowerCase();
  const level: "easy" | "medium" | "pro" =
    normalized === "easy" || normalized === "medium" || normalized === "pro"
      ? normalized
      : "medium";

  const baseCheckWord = customIsValidWord || isValidWord;

  if (level === "pro") {
    const proPlay = findMonicaPlay(
      handCards,
      wordBoard,
      "pro",
      baseCheckWord,
      deckCount,
      options,
    );
    logMonicaFallback("pro_direct", "pro", proPlay);
    return proPlay;
  }

  // Pass 1: Common words first (still gated by baseCheckWord)
  const commonPlay = findMonicaPlay(
    handCards,
    wordBoard,
    level,
    baseCheckWord,
    deckCount,
    {
      ...options,
      isCommonWord: (word: string) => isCommonWordForDifficulty(word, level),
    },
  );
  if (commonPlay) {
    logMonicaFallback("pass1_common", level, commonPlay);
    return commonPlay;
  }

  // Pass 2: Fallback to full 140k dictionary when no common play exists
  const fallbackPlay = findMonicaPlay(
    handCards,
    wordBoard,
    level,
    baseCheckWord,
    deckCount,
    options,
  );
  logMonicaFallback("pass2_140k_fallback", level, fallbackPlay);
  return fallbackPlay;
}

// Helper: Get k-combinations of hand cards
function getSubsets<T>(array: T[], size: number): T[][] {
  const result: T[][] = [];
  function p(t: T[], i: number) {
    if (t.length === size) {
      result.push(t);
      return;
    }
    if (i >= array.length) return;
    p([...t, array[i]], i + 1);
    p(t, i + 1);
  }
  p([], 0);
  return result;
}

// Helper: Find valid anagram words from a combined letter pool
function getValidAnagrams(
  letterPool: string,
  validator: (word: string) => boolean,
  maxLen: number,
): string[] {
  const results = new Set<string>();
  const letters = letterPool.split("");

  function permute(current: string, remaining: string[]) {
    if (current.length === letters.length && current.length <= maxLen) {
      if (validator(current)) {
        results.add(current);
      }
      return;
    }

    if (current.length >= maxLen) return;

    for (let i = 0; i < remaining.length; i++) {
      const nextRemaining = [
        ...remaining.slice(0, i),
        ...remaining.slice(i + 1),
      ];
      permute(current + remaining[i], nextRemaining);
    }
  }

  permute("", letters);
  return Array.from(results);
}

// Helper: Resolve wildcards for standalone hand play (no premature hand-order validation)
function resolveWildcardsForHand(
  cards: Card[],
  maxLen: number,
): { cards: Card[]; letters: string[] }[] {
  if (cards.length > maxLen) return [];

  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let results: { cards: Card[]; letters: string[] }[] = [
    { cards: cards.map((c) => ({ ...c })), letters: [] },
  ];

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const isWild =
      card.isWild === true ||
      card.letter === "WILD" ||
      card.id?.toUpperCase().includes("WILD");

    if (isWild) {
      const nextResults: { cards: Card[]; letters: string[] }[] = [];
      for (const res of results) {
        for (const char of ALPHABET) {
          const clonedCards = res.cards.map((c, idx) => {
            if (idx === i) {
              return {
                ...c,
                isWild: true,
                letter: "WILD" as any,
                assignedLetter: char,
              };
            }
            return { ...c };
          });
          nextResults.push({
            cards: clonedCards,
            letters: [...res.letters, char],
          });
        }
      }
      results = nextResults;
    } else {
      const char = (card.letter || "").toUpperCase();
      for (const res of results) {
        res.letters.push(char);
      }
    }
  }

  return results;
}

// Helper: Assign letters to wildcards when attempting steals
function assignWildcardsForSteal(
  cards: Card[],
  baseWord: string,
  validator: (word: string) => boolean,
  maxLen: number,
): { cards: Card[]; letters: string[] } | null {
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const processedCards = cards.map((c) => ({ ...c }));
  const letters: string[] = [];

  const staticHandLetters = processedCards
    .filter(
      (c) =>
        !c.isWild &&
        c.letter !== "WILD" &&
        !c.id?.toUpperCase().includes("WILD"),
    )
    .map((c) => (c.letter || "").toUpperCase())
    .join("");

  for (const card of processedCards) {
    const isWild =
      card.isWild === true ||
      card.letter === "WILD" ||
      card.id?.toUpperCase().includes("WILD");

    if (isWild && !card.assignedLetter) {
      let foundValid = false;

      for (const char of ALPHABET) {
        const testPool = (baseWord + staticHandLetters + char).toUpperCase();

        if (testPool.length <= maxLen) {
          const validAnagrams = getValidAnagrams(testPool, validator, maxLen);
          if (validAnagrams.length > 0) {
            card.isWild = true;
            card.letter = "WILD" as any;
            card.assignedLetter = char;
            letters.push(char);
            foundValid = true;
            break;
          }
        }
      }

      if (!foundValid) return null;
    } else {
      letters.push(
        (
          (card.isWild ? card.assignedLetter : card.letter) || "A"
        ).toUpperCase(),
      );
    }
  }

  return { cards: processedCards, letters };
}
