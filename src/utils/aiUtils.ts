import type { Card, PlayedWord } from "../types/game";
import { isValidWord } from "./wordChecker";
import { calculateWordPoints, calculateStealScore } from "./scoreUtils";

export interface AiPlayResult {
  type: "new_word" | "extension";
  cardsUsed: Card[];
  wordText: string;
  score: number;
  targetWordId?: string;
}

// Helper: Re-orders cards array to match the character order of the target anagram word string
export function reorderCardsToMatchWord(
  cards: Card[],
  targetWord: string,
): Card[] {
  // Deep clone cards to prevent mutating original references inadvertently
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
 * Finds the optimal play for Monica based on hand, board, rules, and difficulty.
 */
export function findMonicaPlay(
  handCards: Card[],
  wordBoard: PlayedWord[],
  difficulty: "easy" | "medium" | "pro",
  _customIsValidWord?: (word: string) => boolean,
  deckCount: number = 0,
): AiPlayResult | null {
  const checkWord = _customIsValidWord || isValidWord;

  const isAllowedWord = (word: string): boolean => {
    const cleanWord = word.toUpperCase().trim();
    if (cleanWord.length < 2) return false;
    return checkWord(cleanWord);
  };

  // Difficulty constants
  const maxWordLength =
    difficulty === "easy" ? 4 : difficulty === "medium" ? 7 : 8;
  const maxStealWordLength =
    difficulty === "easy" ? 5 : difficulty === "medium" ? 8 : 8;

  const maxSingleTurnScore =
    difficulty === "easy" ? 12 : difficulty === "medium" ? 48 : 150;

  // Easy: 8% steal chance (1 card max); Medium: 20%; Pro: 80%
  const stealChance =
    difficulty === "easy" ? 0.08 : difficulty === "medium" ? 0.2 : 0.8;

  // Easy: only considers using a WILD card 35% of the time so she isn't overly sharp with wilds
  const allowWildThisTurn = difficulty === "easy" ? Math.random() < 0.35 : true;

  const validPlays: AiPlayResult[] = [];

  // -------------------------------------------------------------
  // 1. STEAL / EXTENSION SEARCH
  // -------------------------------------------------------------
  const humanWords = wordBoard.filter((w) => w.playedBy === "human");

  if (humanWords.length > 0 && Math.random() < stealChance) {
    const maxStealCards =
      difficulty === "easy"
        ? 1
        : difficulty === "medium"
          ? 2
          : handCards.length;

    for (const boardItem of humanWords) {
      for (
        let len = 1;
        len <= Math.min(maxStealCards, handCards.length);
        len++
      ) {
        const combos = getSubsets(handCards, len);

        for (const combo of combos) {
          if (
            !allowWildThisTurn &&
            combo.some((c) => c.isWild || c.letter === "WILD")
          ) {
            continue;
          }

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
              if (!isAllowedWord(anagramWord)) continue;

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

              validPlays.push({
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

      const resolvedCombos = resolveWildcardsForHand(
        combo,
        isAllowedWord,
        maxWordLength,
      );

      for (const resolved of resolvedCombos) {
        const lettersStr = resolved.letters.join("").toUpperCase();
        const validAnagrams = getValidAnagrams(
          lettersStr,
          isAllowedWord,
          maxWordLength,
        );

        for (const anagramWord of validAnagrams) {
          if (!isAllowedWord(anagramWord)) continue;

          const rawScore = calculateWordPoints(resolved.cards);
          const cappedScore = Math.min(rawScore, maxSingleTurnScore);
          const reorderedCards = reorderCardsToMatchWord(
            resolved.cards,
            anagramWord,
          );

          validPlays.push({
            type: "new_word",
            cardsUsed: reorderedCards,
            wordText: anagramWord,
            score: cappedScore,
          });
        }
      }
    }
  }

  if (validPlays.length === 0) {
    return null;
  }

  // -------------------------------------------------------------
  // 3. SORT & APPLY DIFFICULTY SELECTION LOGIC
  // -------------------------------------------------------------
  validPlays.sort((a, b) => b.score - a.score);

  // EASY MODE: Keeps steals & wilds in play, but picks gentler, lower-scoring moves
  if (difficulty === "easy") {
    // 20% chance to pass/trade on weak (< 6 pt) hands when cards remain in deck
    if (deckCount > 0 && validPlays[0].score < 6 && Math.random() < 0.2) {
      return null;
    }

    // Prefer plays <= 10 pts when available so she rarely drops big combos
    const softPlays = validPlays.filter((p) => p.score <= 10);
    const pool = softPlays.length > 0 ? softPlays : validPlays;

    // Pick from the lower-scoring half of the pool
    const startIndex = Math.floor(pool.length / 2);
    const easyPool = pool.slice(startIndex);

    return easyPool[Math.floor(Math.random() * easyPool.length)];
  }

  // MEDIUM MODE: Only pass/trade on < 10 pts if cards remain in the draw deck
  if (difficulty === "medium") {
    if (deckCount > 0 && validPlays[0].score < 8 && Math.random() < 0.4) {
      return null;
    }
    const mediumPool = validPlays.slice(0, Math.min(3, validPlays.length));
    return mediumPool[Math.floor(Math.random() * mediumPool.length)];
  }

  // PRO MODE: Savvy tactical evaluation (score + steal leverage + wild & hand management)
  const totalHandPoints = handCards.reduce(
    (sum, c) => sum + (c.isWild || c.letter === "WILD" ? 0 : c.points || 0),
    0,
  );

  const scoreProCandidate = (play: AiPlayResult): number => {
    let strategicValue = play.score;

    // Reward stealing/extending human words on the board
    if (play.type === "extension") {
      strategicValue += 6;
    }

    const usedIds = new Set(play.cardsUsed.map((c) => c.id).filter(Boolean));
    const handCardsUsed = handCards.filter((c) => c.id && usedIds.has(c.id));
    const wildsUsedCount = handCardsUsed.filter(
      (c) => c.isWild || c.letter === "WILD",
    ).length;

    // Avoid burning a Wild Card on a low-scoring play unless it dumps 4+ cards or finishes/Bingos
    if (wildsUsedCount > 0) {
      const isHighImpactWildUse =
        play.score >= 16 ||
        handCardsUsed.length >= 4 ||
        handCardsUsed.length === handCards.length;
      if (!isHighImpactWildUse) {
        strategicValue -= wildsUsedCount * 6;
      }
    }

    // Reward clearing heavy leftover letter points from hand, especially late-game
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
    strategicValue += pointsShed * (deckCount === 0 ? 0.5 : 0.15);

    // Slight bonus for using more hand cards (cycling/BINGO push)
    strategicValue += handCardsUsed.length * 1.75;

    return strategicValue;
  };

  let bestProPlay = validPlays[0];
  let bestProStrategicScore = scoreProCandidate(bestProPlay);

  for (let i = 1; i < validPlays.length; i++) {
    const candidate = validPlays[i];
    const candidateScore = scoreProCandidate(candidate);
    if (candidateScore > bestProStrategicScore) {
      bestProStrategicScore = candidateScore;
      bestProPlay = candidate;
    }
  }

  return bestProPlay;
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
    // MUST use ALL letters in the combined pool (board word + added cards)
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

// Helper: Resolve wildcards for standalone hand play
function resolveWildcardsForHand(
  cards: Card[],
  validator: (word: string) => boolean,
  maxLen: number,
): { cards: Card[]; letters: string[] }[] {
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

  return results.filter((res) => {
    const word = res.letters.join("");
    return word.length <= maxLen && validator(word);
  });
}

// Helper: Assign letters to wildcards when attempting steals
function assignWildcardsForSteal(
  cards: Card[],
  baseWord: string,
  validator: (word: string) => boolean,
  maxLen: number,
): { cards: Card[]; letters: string[] } | null {
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  // Deep clone cards to prevent mutating hand until chosen
  const processedCards = cards.map((c) => ({ ...c }));
  const letters: string[] = [];

  // 1. Gather all non-wildcard letters from this hand combination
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
        // Construct full combined letter pool (Board Word + Static Hand Tiles + Current Wildcard Test)
        const testPool = (baseWord + staticHandLetters + char).toUpperCase();

        if (testPool.length <= maxLen) {
          const validAnagrams = getValidAnagrams(testPool, validator, maxLen);
          if (validAnagrams.length > 0) {
            // Explicitly set both assignedLetter AND letter flags
            card.isWild = true;
            card.letter = "WILD" as any;
            card.assignedLetter = char;
            letters.push(char);
            foundValid = true;
            break;
          }
        }
      }

      // If NO valid word can be formed with this wildcard, abort steal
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
