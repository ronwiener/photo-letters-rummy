import { useState, useEffect, useRef } from "react";
import { GameBoard } from "./components/GameBoard";
import { Workspace } from "./components/Workspace";
import { dealNewGame } from "./utils/deckUtils";
import { isValidWord } from "./utils/wordChecker";
import {
  reorderCardsToMatchWord,
  findMonicaPlayWithFallback,
} from "./utils/aiUtils";
import { isCommonWordForDifficulty } from "./ai/commonWords";
import {
  type GameState,
  type Card,
  type PlayerId,
  type PlayedWord,
  type ScoringMode,
  type GameStatistics,
} from "./types/game";
import {
  calculateWordPoints,
  calculateStealScore,
  calculateHandPenalty,
  LETTER_VALUES,
} from "./utils/scoreUtils";
import { WordHistoryModal } from "./components/WordHistoryModal";

import { MainMenu } from "./components/MainMenu";
import { RulesModal } from "./components/RuleModal";
import { findMonicaStealCandidate } from "./utils/wordSteal";
import { WildCardPickerModal } from "./components/WildCardPickerModal";
import { TradeModal } from "./components/TradeModal";
import { SwapSkipModal } from "./components/SwapSkipModal";
import { WordsPlayedModal } from "./components/WordsPlayedModal";
import { DragDropContext, type DropResult } from "@hello-pangea/dnd";
import {
  getStoredStats,
  saveStoredStats,
  DEFAULT_STATS,
} from "./utils/statsStorage";
import { StatsModal } from "./components/StatsModal";
import { calculateUpdatedStats } from "./utils/statHelper";
import { PhotoLettersModal } from "./components/PhotoLettersNotice";
import {
  ensureAdMobInitialized,
  markFirstMatchCompleted,
  maybeShowInterstitialBeforeMatch,
  preloadInterstitial,
} from "./utils/matchAds";

// 🛡️ CENTRALIZED HELPER: Placed safely outside the component
const getConstructedWord = (cards: Card[]): string => {
  return cards
    .map((c) => {
      if (c.isWild || c.letter === "WILD") {
        return (c.assignedLetter || "").toUpperCase();
      }
      return (c.letter || "").toUpperCase();
    })
    .join("");
};

// Helper: Auto-replenish hand back to 8 cards from internal deck
const replenishHand = (hand: Card[], deck: Card[], targetSize: number = 8) => {
  const needed = targetSize - hand.length;
  if (needed <= 0 || deck.length === 0) return { newHand: hand, newDeck: deck };

  const drawn = deck.slice(0, needed);
  const newDeck = deck.slice(needed);

  return {
    // 🛡️ Hard clamp ensures the hand NEVER exceeds targetSize (8)
    newHand: [...hand, ...drawn].slice(0, targetSize),
    newDeck,
  };
};

const appendWordToBoard = (
  currentWords: PlayedWord[],
  newWord: PlayedWord,
  stolenWordIds: string[] = [],
): PlayedWord[] => {
  const stolenSet = new Set(stolenWordIds);
  const remainingWords =
    stolenSet.size > 0
      ? currentWords.filter((item) => !stolenSet.has(item.id))
      : currentWords;

  return [...remainingWords, newWord];
};

export function App() {
  const [gameState, setGameState] = useState<GameState>(() => {
    const deal = dealNewGame();
    const initialStarter = Math.random() < 0.5 ? "human" : "computer";

    return {
      matchScores: { human: 0, computer: 0 },
      consecutivePasses: 0,
      botName: "Monica",
      aiDifficulty: "medium",
      humanHand: deal.humanHand,
      computerHand: deal.computerHand,
      hasPlayedThisTurn: false,
      deck: deal.deck,
      wordBoard: [],
      currentTurn: initialStarter, // 🎲 Toss-up: 50/50 chance for Human or Monica to start
      scoringMode: "accumulator",
      isGameOver: false,
      winner: null,
      isFirstTurn: true,
    } as GameState;
  });
  const [stagedCards, setStagedCards] = useState<Card[]>([]);
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [aiStatusText, setAiStatusText] = useState<string>("");
  const [targetBoardWord, setTargetBoardWord] = useState<PlayedWord | null>(
    null,
  );
  const [inspectingWord, setInspectingWord] = useState<PlayedWord | null>(null);
  const [isGameActive, setIsGameActive] = useState<boolean>(false);
  const [isRulesOpen, setIsRulesOpen] = useState<boolean>(false);
  const [pendingWildCard, setPendingWildCard] = useState<Card | null>(null);
  const [isTradeModalOpen, setIsTradeModalOpen] = useState(false);
  const [selectedTradeCardIds, setSelectedTradeCardIds] = useState<string[]>(
    [],
  );
  const [isSwapSkipModalOpen, setIsSwapSkipModalOpen] = useState(false);
  const [isWordsModalOpen, setIsWordsModalOpen] = useState(false);
  const [scoringMode, setScoringMode] = useState<ScoringMode>("accumulator");
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [stats, setStats] = useState<GameStatistics>(getStoredStats);
  const [isInspectingBoard, setIsInspectingBoard] = useState(false);
  const [isEndingMatch, setIsEndingMatch] = useState(false);
  const [isAdTransitioning, setIsAdTransitioning] = useState(false);
  const [showPhotoLettersModal, setShowPhotoLettersModal] = useState(false);
  const [matchId, setMatchId] = useState(0);

  const aiTimerRef = useRef<(() => void) | null>(null);
  const gameOverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const aiTurnCommittedRef = useRef(false);
  const monicaLastTurnWasStealRef = useRef(false);
  const monicaConsecutiveStealsRef = useRef(0);
  const matchSeqRef = useRef(0);
  const matchEndedRef = useRef(false);

  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    void ensureAdMobInitialized(false).catch((err) => {
      console.warn("[AdGate] init failed:", err);
    });
  }, []);

  const updateStats = (
    newStatsUpdater: (prev: GameStatistics) => GameStatistics,
  ): void => {
    console.log("📊 updateStats FUNCTION TRIGGERED");

    setStats((prev) => {
      console.log("📊 Previous stats state inside setter:", prev);
      const updated = newStatsUpdater(prev);
      console.log("📊 New calculated stats state:", updated);
      saveStoredStats(updated);
      return updated;
    });
  };

  const triggerGameOver = (
    winner: "human" | "computer" | "tie",
    finalHumanScore: number,
    finalComputerScore: number,
    humanLeftover: Card[] = [],
    computerLeftover: Card[] = [],
  ) => {
    if (
      gameStateRef.current.isGameOver ||
      isEndingMatch ||
      matchEndedRef.current
    ) {
      return;
    }

    matchEndedRef.current = true;
    setIsEndingMatch(true);
    setAiStatusText("Game over!");

    const didHumanWin = winner === "human";
    const wordsPlayedSnapshot = [...matchWordsRef.current];
    matchWordsRef.current = [];

    const humanBingosThisMatch = wordsPlayedSnapshot.filter(
      (word) => word.playerId === "human" && word.isBingo,
    ).length;

    updateStats((currentStats: GameStatistics) =>
      calculateUpdatedStats(currentStats, {
        didWin: didHumanWin,
        scoringMode: gameStateRef.current.scoringMode,
        wordsPlayedThisMatch: wordsPlayedSnapshot.filter(
          (word) => word.playerId === "human",
        ),
        humanScore: finalHumanScore,
        computerScore: finalComputerScore,
        bingosCount: humanBingosThisMatch,
      }),
    );

    markFirstMatchCompleted();
    void preloadInterstitial({
      adUnitId: INTERSTITIAL_AD_UNIT_ID,
      isTesting: true,
    });
    setGameState((prev) => ({
      ...prev,
      humanLeftoverHand: humanLeftover,
      computerLeftoverHand: computerLeftover,
    }));

    if (gameOverTimerRef.current) {
      clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }

    gameOverTimerRef.current = setTimeout(() => {
      gameOverTimerRef.current = null;
      setGameState((prev) => ({
        ...prev,
        matchScores: {
          human: finalHumanScore,
          computer: finalComputerScore,
        },
        isGameOver: true,
        winner,
      }));
    }, 5000);
  };

  const matchWordsRef = useRef<
    {
      word: string;
      score: number;
      playerId: "human" | "computer";
      isBingo?: boolean;
    }[]
  >([]);

  const handleScoringModeChange = (mode: ScoringMode) => {
    setScoringMode(mode); // Updates local state
    setGameState((prev) => ({ ...prev, scoringMode: mode })); // Updates gameState rule
  };

  // When tapping a word on the board:
  const handleInspectWord = (playedWord: PlayedWord) => {
    setInspectingWord(playedWord);
  };

  const handleDragEnd = (result: DropResult) => {
    const { source, destination } = result;

    // -------------------------------------------------------------
    // 🛡️ SAFETY CHECK: OUT-OF-BOUNDS / INVALID DROP RECOVERY
    // -------------------------------------------------------------
    if (!destination) {
      const sourceId = source.droppableId;

      // 1. Dragged out of bounds from WORKSPACE -> Keep inside workspace!
      if (sourceId === "workspace-rack") {
        const droppedCard = stagedCards[source.index];
        if (!droppedCard) return;

        setStagedCards((prev) => {
          // Prevent duplicate insertions
          if (prev.some((c) => c.id === droppedCard.id)) return prev;
          const updated = Array.from(prev);
          updated.splice(source.index, 0, droppedCard);
          return updated;
        });
        return;
      }

      // 2. Dragged out of bounds from PLAYER HAND -> Keep inside player hand!
      if (sourceId === "player-hand") {
        const droppedCard = gameState.humanHand[source.index];
        if (!droppedCard) return;

        setGameState((prev) => {
          if (prev.humanHand.some((c) => c.id === droppedCard.id)) return prev;
          const updatedHand = Array.from(prev.humanHand);
          updatedHand.splice(source.index, 0, droppedCard);
          return {
            ...prev,
            humanHand: updatedHand,
          };
        });
        return;
      }

      return;
    }

    const sourceId = source.droppableId;
    const destId = destination.droppableId;

    // -------------------------------------------------------------
    // 1. REORDERING WITHIN THE PLAYER HAND RACK
    // -------------------------------------------------------------
    if (sourceId === "player-hand" && destId === "player-hand") {
      const reorderedHand = Array.from(gameState.humanHand);
      const [movedCard] = reorderedHand.splice(source.index, 1);
      reorderedHand.splice(destination.index, 0, movedCard);

      setGameState((prev) => ({
        ...prev,
        humanHand: reorderedHand,
      }));
      return;
    }

    // -------------------------------------------------------------
    // 2. REORDERING WITHIN THE WORKSPACE RACK
    // -------------------------------------------------------------
    if (sourceId === "workspace-rack" && destId === "workspace-rack") {
      const reorderedStaged = Array.from(stagedCards);
      const [movedCard] = reorderedStaged.splice(source.index, 1);
      reorderedStaged.splice(destination.index, 0, movedCard);

      setStagedCards(reorderedStaged);
      return;
    }

    // -------------------------------------------------------------
    // 3. STAGING A CARD FROM PLAYER HAND TO WORKSPACE
    // -------------------------------------------------------------
    if (sourceId === "player-hand" && destId === "workspace-rack") {
      const draggedCard = gameState.humanHand[source.index];
      if (!draggedCard) return;

      if (stagedCards.some((c) => c.id === draggedCard.id)) return;

      // 🌟 BULLETPROOF WILD CARD CHECK
      const isWildCard =
        draggedCard.isWild === true ||
        draggedCard.letter === "WILD" ||
        draggedCard.id?.toUpperCase().includes("WILD") ||
        draggedCard.photoUrl?.toLowerCase().includes("wild");

      if (isWildCard && !draggedCard.assignedLetter) {
        console.log("🌟 Triggering Wild Card Modal from Drag & Drop!");
        const normalizedWildCard: Card = {
          ...draggedCard,
          isWild: true,
          letter: "WILD" as any,
        };
        setPendingWildCard(normalizedWildCard);
        return; // Stops drop until letter is chosen in modal
      }

      // Standard staging flow
      setGameState((prev) => ({
        ...prev,
        humanHand: prev.humanHand.filter((c) => c.id !== draggedCard.id),
      }));

      const newStaged = Array.from(stagedCards);
      newStaged.splice(destination.index, 0, draggedCard);
      setStagedCards(newStaged);
      return;
    }

    // -------------------------------------------------------------
    // 4. RETURNING A CARD FROM WORKSPACE BACK TO HAND (Un-staging)
    // -------------------------------------------------------------
    if (sourceId === "workspace-rack" && destId === "player-hand") {
      const removedCard = stagedCards[source.index];
      if (!removedCard) return;

      const isOriginalBoardCard = targetBoardWord?.cards.some(
        (c) => c.id === removedCard.id,
      );
      if (isOriginalBoardCard) return;

      // 🌟 BULLETPROOF WILD RESET WHEN DRAGGING BACK TO HAND
      const isWildCard =
        removedCard.isWild ||
        removedCard.letter === "WILD" ||
        removedCard.id?.toUpperCase().includes("WILD") ||
        removedCard.photoUrl?.toLowerCase().includes("wild");

      const cardToReturn: Card = isWildCard
        ? {
            ...removedCard,
            assignedLetter: undefined, // Clear the chosen letter
            isWild: true,
            letter: "WILD" as any, // Revert display letter to generic WILD
          }
        : removedCard;

      // 1. Remove from staged cards
      setStagedCards((prev) => prev.filter((c) => c.id !== removedCard.id));

      // 2. Add cleaned card back to player hand at the destination index
      setGameState((prev) => {
        const updatedHand = Array.from(prev.humanHand);
        // Prevent duplicate IDs just in case
        if (!updatedHand.some((c) => c.id === cardToReturn.id)) {
          updatedHand.splice(destination.index, 0, cardToReturn);
        }
        return {
          ...prev,
          humanHand: updatedHand,
        };
      });
      return;
    }
  };

  // -------------------------------------------------------------
  // CARD STAGING / UNSTAGING IN WORKSPACE & WILD CARD HANDLING
  // -------------------------------------------------------------
  const handleStageCard = (card: Card) => {
    if (pendingWildCard) return;

    console.log("➡️ handleStageCard triggered with card:", card);

    if (gameState.currentTurn !== "human") {
      console.warn("Blocked: Not human turn!");
      return;
    }

    // 🛡️ BULLETPROOF CHECK: Catches isWild, "WILD" letter, ID containing WILD, or photo path containing wild
    const isWildCard =
      card.isWild === true ||
      card.letter === "WILD" ||
      card.id?.toUpperCase().includes("WILD") ||
      card.photoUrl?.toLowerCase().includes("wild");

    console.log("Is Wild Detected?", isWildCard);

    if (isWildCard && !card.assignedLetter) {
      console.log("🌟 Triggering Wild Card Modal!");

      // Force normalize the card object so it has everything it needs
      const normalizedWildCard: Card = {
        ...card,
        isWild: true,
        letter: "WILD" as any,
      };

      setPendingWildCard(normalizedWildCard);
      return;
    }

    console.log("📥 Staging card into workspace:", card);
    // Standard staging flow
    setGameState((prev) => ({
      ...prev,
      humanHand: prev.humanHand.filter((c) => c.id !== card.id),
    }));

    setStagedCards((prev) => {
      const nextStaged = [...prev, card];

      // 🔍 LOG THE EXACT WORD STRING PRODUCED BY STAGED CARDS USING CENTRAL HELPER
      const constructedWord = getConstructedWord(nextStaged);

      console.log("🧪 Staged Cards:", nextStaged);
      console.log("🧪 Constructed Word String:", `"${constructedWord}"`);
      console.log(
        "🧪 Dictionary Validation Result:",
        isValidWord(constructedWord),
      );

      return nextStaged;
    });
  };

  // Called when player picks a letter in WildCardPickerModal
  const handleSelectWildLetter = (selectedLetter: string) => {
    if (!pendingWildCard) return;

    const configuredWildCard: Card = {
      ...pendingWildCard,
      assignedLetter: selectedLetter.toUpperCase(),
    };
    console.log("🎯 Wild Card Assigned:", configuredWildCard);

    // Remove from hand and add configured wild card to workspace
    setGameState((prev) => ({
      ...prev,
      humanHand: prev.humanHand.filter((c) => c.id !== pendingWildCard.id),
    }));
    setStagedCards((prev) => [...prev, configuredWildCard]);

    // Clear pending wild card state
    setPendingWildCard(null);
  };

  // Called when player cancels Wild Card letter selection
  const handleCancelWildPicker = () => {
    setPendingWildCard(null);
  };

  const handleUnstageCard = (card: Card) => {
    // Check if card came from the original board word
    const isOriginalBoardCard = targetBoardWord?.cards.some(
      (c) => c.id === card.id,
    );

    // 🛡️ GUARD: Do nothing if the player taps a stolen board word letter in the workspace
    if (isOriginalBoardCard) {
      return;
    }

    setStagedCards((prev) => prev.filter((c) => c.id !== card.id));

    // 🛡️ Bulletproof wild reset when unstaging back to hand
    const isWildCard =
      card.isWild === true ||
      card.letter === "WILD" ||
      card.id?.toUpperCase().includes("WILD") ||
      card.photoUrl?.toLowerCase().includes("wild");

    const cardToReturn = isWildCard
      ? {
          ...card,
          assignedLetter: undefined,
          isWild: true,
          letter: "WILD" as any,
        }
      : card;

    setGameState((prev) => {
      // 🛡️ SAFETY GUARD: Prevent duplicate IDs in humanHand
      const filteredHand = prev.humanHand.filter(
        (c) => c.id !== cardToReturn.id,
      );
      return {
        ...prev,
        humanHand: [...filteredHand, cardToReturn],
      };
    });
  };
  // -------------------------------------------------------------
  // WILD SWAP MECHANIC (Supports both Human & Computer)
  // -------------------------------------------------------------
  const handleWildSwap = (
    targetWildCard: Card,
    handCard: Card,
    playerId: PlayerId,
  ) => {
    const assigned = (targetWildCard.assignedLetter || "").toUpperCase();

    if (!targetWildCard.isWild && targetWildCard.letter !== "WILD") {
      console.warn("Blocked: Target card is not a Wild Card!");
      return;
    }

    if (!assigned || (handCard.letter || "").toUpperCase() !== assigned) {
      console.warn(
        `Blocked: Hand card does not match Wild Card assigned letter '${assigned}'!`,
      );
      return;
    }

    const reclaimedWildCard: Card = {
      ...targetWildCard,
      assignedLetter: undefined,
      isWild: true,
      letter: "WILD" as any,
    };

    // Update Staged Cards if applicable
    if (stagedCards.some((c: Card) => c.id === targetWildCard.id)) {
      setStagedCards((prev: Card[]) =>
        prev.map((c: Card) => (c.id === targetWildCard.id ? handCard : c)),
      );
    }

    // Update GameState cleanly
    setGameState((prev: GameState) => {
      const updatedWordBoard = prev.wordBoard.map((playedWord: PlayedWord) => {
        // Check by unique card id
        const cardIndex = playedWord.cards.findIndex(
          (c: Card) => c.id === targetWildCard.id,
        );
        if (cardIndex === -1) return playedWord;

        // Create a clean copy of the cards array and replace at the exact index
        // This safely handles words with multiple wild cards like TANGO!
        const newCards = [...playedWord.cards];
        newCards[cardIndex] = handCard;

        return {
          ...playedWord,
          cards: newCards,
        };
      });

      const targetHandKey = playerId === "human" ? "humanHand" : "computerHand";
      const currentHand = prev[targetHandKey];

      const updatedHand = currentHand
        .filter(
          (c: Card) => c.id !== handCard.id && c.id !== reclaimedWildCard.id,
        )
        .concat(reclaimedWildCard);

      return {
        ...prev,
        wordBoard: updatedWordBoard,
        [targetHandKey]: updatedHand,
      };
    });
  };

  const onHumanAttemptWildSwap = (targetWildCard: Card, handCard: Card) => {
    if (gameState.currentTurn !== "human") {
      console.warn("Blocked: You can only swap Wild Cards during your turn!");
      return;
    }
    handleWildSwap(targetWildCard, handCard, "human");
  };

  const handleClearWorkspace = () => {
    // 🛡️ Bulletproof Wild Card reset helper (matches handleStageCard / handleDragEnd)
    const resetWildCard = (card: Card): Card => {
      const isWildCard =
        card.isWild === true ||
        card.letter === "WILD" ||
        card.id?.toUpperCase().includes("WILD") ||
        card.photoUrl?.toLowerCase().includes("wild");

      return isWildCard
        ? {
            ...card,
            assignedLetter: undefined,
            isWild: true,
            letter: "WILD" as any,
          }
        : card;
    };

    let handCardsToReturn: Card[] = [];

    if (targetBoardWord) {
      const originalCardIds = new Set(targetBoardWord.cards.map((c) => c.id));

      handCardsToReturn = stagedCards
        .filter((c) => !originalCardIds.has(c.id))
        .map(resetWildCard);

      setTargetBoardWord(null);
    } else {
      handCardsToReturn = stagedCards.map(resetWildCard);
    }

    // 🛡️ Safe state update with strict ID deduplication (only runs if hand cards need returning)
    if (handCardsToReturn.length > 0) {
      setGameState((prev) => {
        const returningIds = new Set(handCardsToReturn.map((c) => c.id));
        const filteredHand = prev.humanHand.filter(
          (c) => !returningIds.has(c.id),
        );

        return {
          ...prev,
          humanHand: [...filteredHand, ...handCardsToReturn],
        };
      });
    }

    setStagedCards([]);
  };

  // Handler when user taps a word on the board:
  // Handler when user taps a word on the board:
  const handleSelectWordForModification = (playedWord: PlayedWord) => {
    // 🛡️ Guard: Must be human's turn
    if (gameState.currentTurn !== "human") return;

    // 1. Keep any hand cards currently sitting in the workspace
    // (exclude cards belonging to a previously selected targetBoardWord)
    const previousBoardCardIds = new Set(
      targetBoardWord ? targetBoardWord.cards.map((c) => c.id) : [],
    );

    const stagedHandCards = stagedCards.filter(
      (c) => !previousBoardCardIds.has(c.id),
    );

    // 🔄 Deselect/Toggle Off if clicking the word currently being modified
    if (targetBoardWord && targetBoardWord.id === playedWord.id) {
      setTargetBoardWord(null);
      setStagedCards(stagedHandCards);
      return;
    }

    // 🎯 Load target word AND keep existing staged hand cards in the workspace
    setTargetBoardWord(playedWord);
    setStagedCards([...playedWord.cards, ...stagedHandCards]);
  };

  // -------------------------------------------------------------
  // SUBMIT WORD HANDLER (New Words, Steals, Hand Auto-Refill)
  // -------------------------------------------------------------
  const handleSubmitWord = () => {
    const isStandaloneWord = targetBoardWord === null;

    // 🛡️ Guard: Only 1 action allowed per turn on Turn 2+
    if (!gameState.isFirstTurn && gameState.hasPlayedThisTurn) {
      setAiStatusText("⚠️ You have already taken an action this turn.");
      return;
    }

    // 🛡️ Guard: Must be human turn
    if (gameState.currentTurn !== "human") return;

    // 🛡️ 1. BUILD PROPOSED WORD STRING USING CENTRAL HELPER
    const proposedWordText = getConstructedWord(stagedCards);

    // 🛡️ 2. CHECK FOR UNASSIGNED WILD CARDS
    const containsUnassignedWild = stagedCards.some(
      (c) => (c.isWild || c.letter === "WILD") && !c.assignedLetter,
    );

    if (containsUnassignedWild) {
      alert("Please assign a letter to all Wild Cards before submitting!");
      return;
    }

    if (proposedWordText.length < 2) {
      alert("Words must be at least 2 letters long!");
      return;
    }

    if (!isValidWord(proposedWordText)) {
      alert(`"${proposedWordText}" is not a valid dictionary word!`);
      return;
    }

    // 🛡️ 3. FIRST TURN RULE ENFORCEMENT
    if (gameState.isFirstTurn && !isStandaloneWord) {
      alert("On Turn 1, players can only play a single standalone word!");
      return;
    }

    let updatedDeck = [...gameState.deck];

    if (!isStandaloneWord && targetBoardWord) {
      // 🛡️ Guard: Ensure target word still exists in current game state
      const activeTarget = gameState.wordBoard.find(
        (w) => w.id === targetBoardWord.id,
      );
      if (!activeTarget) {
        alert(
          "The target word was modified or removed. Please select a word again.",
        );
        setTargetBoardWord(null);
        return;
      }

      // --- MODIFICATION, EXTENSION & STEALING LOGIC (Turn 2+) ---
      const originalCardIds = new Set(activeTarget.cards.map((c) => c.id));
      const currentStagedIds = new Set(stagedCards.map((c) => c.id));

      const newCardsFromHand = stagedCards.filter(
        (c) => !originalCardIds.has(c.id),
      );

      if (newCardsFromHand.length < 1) {
        alert(
          "You must add at least one letter from your hand to modify or steal a word!",
        );
        return;
      }

      const missingOriginalCards = activeTarget.cards.some(
        (c) => !currentStagedIds.has(c.id),
      );

      if (missingOriginalCards) {
        alert(
          "You must use all letters from the original word when modifying or stealing!",
        );
        return;
      }

      const isOpponentWord = activeTarget.playedBy !== "human";
      const previousOwner = activeTarget.playedBy;
      const previousScore = activeTarget.scoreAwarded || 0;
      const cardsAddedCount = newCardsFromHand.length;

      // 🧮 SCORING CALCULATION
      let basePoints = 0;
      if (isOpponentWord) {
        basePoints = calculateStealScore(
          activeTarget.cards,
          newCardsFromHand,
          stagedCards,
        );
      } else {
        basePoints = calculateWordPoints(stagedCards);
      }

      // 🌟 BINGO BONUS: Universal check (8 cards from hand in one turn)
      const isEightLetterBingo = newCardsFromHand.length === 8;
      const bingoBonus = isEightLetterBingo ? 50 : 0;
      const pointsAwarded = basePoints + bingoBonus;

      if (isEightLetterBingo) {
        setAiStatusText(`🎉 BINGO! Used all 8 letters for a +50 bonus!`);
      }

      matchWordsRef.current.push({
        word: proposedWordText,
        score: pointsAwarded,
        playerId: "human",
        isBingo: isEightLetterBingo,
      });

      const existingHistory = activeTarget.history || [];
      // 1. Capture the immediate current word before it gets overwritten
      const previousWordText = activeTarget.word;
      const clonedStagedCards = stagedCards.map((c) => ({ ...c }));

      const updatedPlayedWord: PlayedWord = {
        id: `word-${Date.now()}`,
        word: proposedWordText,
        cards: clonedStagedCards,
        playedBy: "human",
        originalWord: activeTarget.originalWord || (activeTarget as any).word,
        scoreAwarded: isOpponentWord
          ? pointsAwarded
          : (activeTarget.scoreAwarded || 0) + pointsAwarded,
        history: [
          ...existingHistory,
          {
            action: isOpponentWord ? "stolen" : "extended",
            player: "human",
            description: isEightLetterBingo
              ? isOpponentWord
                ? `🎉 BINGO! Stole "${previousWordText}" with all 8 tiles into "${proposedWordText}" (+${pointsAwarded} pts)!`
                : `🎉 BINGO! Extended "${previousWordText}" with all 8 tiles into "${proposedWordText}" (+${pointsAwarded} pts)!`
              : isOpponentWord
                ? `⚡ Stole "${previousWordText}" with ${cardsAddedCount} added letter(s) into "${proposedWordText}" (+${pointsAwarded} pts)!`
                : `Extended "${previousWordText}" into "${proposedWordText}" (+${pointsAwarded} pts).`,
            timestamp: Date.now(),
          },
        ],
      };

      const updatedWordBoard = appendWordToBoard(
        gameState.wordBoard,
        updatedPlayedWord,
        [activeTarget.id],
      );

      const usedHandCardIds = new Set(newCardsFromHand.map((c) => c.id));
      const remainingHandRaw = gameState.humanHand.filter(
        (handCard) => !usedHandCardIds.has(handCard.id),
      );

      const { newHand: rawRemainingHand, newDeck } = replenishHand(
        remainingHandRaw,
        updatedDeck,
        8,
      );
      const remainingHand = rawRemainingHand.slice(0, 8);
      updatedDeck = newDeck;

      // 🛡️ UPDATED GAME-OVER CHECK
      const isMatchOver =
        updatedDeck.length === 0 &&
        (remainingHand.length === 0 || (gameState.consecutivePasses ?? 0) >= 4);

      let finalMatchScores: Record<"human" | "computer", number> = {
        human: gameState.matchScores.human + pointsAwarded,
        computer: gameState.matchScores.computer,
      };

      if (isOpponentWord && previousOwner && previousOwner !== "human") {
        if (gameState.scoringMode === "cutthroat") {
          const currentOwnerScore =
            finalMatchScores[previousOwner as "human" | "computer"] ?? 0;

          finalMatchScores[previousOwner as "human" | "computer"] = Math.max(
            0,
            currentOwnerScore - previousScore,
          );
        }
      }

      let matchWinner: "human" | "computer" | "tie" | "draw" | null = null;

      if (isMatchOver) {
        const activeComputerHand =
          gameState.computerHand && gameState.computerHand.length > 0
            ? gameState.computerHand
            : gameState.computerLeftoverHand || [];
        const humanPenalty = calculateHandPenalty(remainingHand);
        const compPenalty = calculateHandPenalty(activeComputerHand);

        finalMatchScores = {
          human: Math.max(0, finalMatchScores.human - humanPenalty),
          computer: Math.max(0, finalMatchScores.computer - compPenalty),
        };

        if (finalMatchScores.human > finalMatchScores.computer) {
          matchWinner = "human";
        } else if (finalMatchScores.computer > finalMatchScores.human) {
          matchWinner = "computer";
        } else {
          matchWinner = "tie";
        }

        triggerGameOver(
          matchWinner,
          finalMatchScores.human,
          finalMatchScores.computer,
          remainingHand,
          activeComputerHand,
        );
      }

      if (!isMatchOver && !isEightLetterBingo) {
        setAiStatusText(
          `${gameState.botName} is taking her turn after your word play...`,
        );
      }

      setGameState((prev) => {
        const resolvedComputerHand =
          prev.computerHand && prev.computerHand.length > 0
            ? prev.computerHand
            : prev.computerLeftoverHand || [];
        return {
          ...prev,
          wordBoard: updatedWordBoard,
          matchScores: finalMatchScores,
          humanHand: remainingHand,
          deck: updatedDeck,
          hasPlayedThisTurn: false,
          consecutivePasses: 0,
          isGameOver: isMatchOver,
          winner: matchWinner,
          currentTurn: isMatchOver ? "human" : "computer",
          humanLeftoverHand: isMatchOver
            ? remainingHand
            : prev.humanLeftoverHand,
          computerLeftoverHand: isMatchOver
            ? resolvedComputerHand
            : prev.computerLeftoverHand,
        };
      });
    } else if (isStandaloneWord) {
      // --- STANDARD NEW WORD PLAY ---
      const basePoints = calculateWordPoints(stagedCards);

      // 🌟 BINGO BONUS: Universal check for standalone words (8 cards staged = 8 cards from hand)
      const isEightLetterBingo = stagedCards.length === 8;
      const bingoBonus = isEightLetterBingo ? 50 : 0;
      const pointsAwarded = basePoints + bingoBonus;

      if (isEightLetterBingo) {
        setAiStatusText(`🎉 BINGO! Used all 8 letters for a +50 bonus!`);
      }

      matchWordsRef.current.push({
        word: proposedWordText,
        score: pointsAwarded,
        playerId: "human",
        isBingo: isEightLetterBingo,
      });

      const clonedStagedCards = stagedCards.map((c) => ({ ...c }));
      const newPlayedWord: PlayedWord = {
        id: `word-${Date.now()}`,
        word: proposedWordText,
        cards: clonedStagedCards,
        playedBy: "human",
        scoreAwarded: pointsAwarded,
        history: [
          {
            action: "created",
            player: "human",
            description: isEightLetterBingo
              ? `🎉 BINGO! Created "${proposedWordText}" using all 8 tiles (+${pointsAwarded} pts)!`
              : `Created new word "${proposedWordText}" for ${pointsAwarded} points.`,
            timestamp: Date.now(),
          },
        ],
      };

      const usedHandCardIds = new Set(stagedCards.map((c) => c.id));
      const remainingHandRaw = gameState.humanHand.filter(
        (handCard) => !usedHandCardIds.has(handCard.id),
      );

      const { newHand: rawRemainingHand, newDeck } = replenishHand(
        remainingHandRaw,
        updatedDeck,
        8,
      );
      const remainingHand = rawRemainingHand.slice(0, 8);
      updatedDeck = newDeck;

      const isMatchOver =
        updatedDeck.length === 0 &&
        (remainingHand.length === 0 || (gameState.consecutivePasses ?? 0) >= 4);

      let finalMatchScores = {
        human: gameState.matchScores.human + pointsAwarded,
        computer: gameState.matchScores.computer,
      };

      let matchWinner: "human" | "computer" | "tie" | "draw" | null = null;

      if (isMatchOver) {
        const activeComputerHand =
          gameState.computerHand && gameState.computerHand.length > 0
            ? gameState.computerHand
            : gameState.computerLeftoverHand || [];
        const humanPenalty = calculateHandPenalty(remainingHand);
        const compPenalty = calculateHandPenalty(activeComputerHand);

        finalMatchScores = {
          human: Math.max(0, finalMatchScores.human - humanPenalty),
          computer: Math.max(0, finalMatchScores.computer - compPenalty),
        };

        if (finalMatchScores.human > finalMatchScores.computer) {
          matchWinner = "human";
        } else if (finalMatchScores.computer > finalMatchScores.human) {
          matchWinner = "computer";
        } else {
          matchWinner = "tie";
        }

        triggerGameOver(
          matchWinner,
          finalMatchScores.human,
          finalMatchScores.computer,
          remainingHand,
          activeComputerHand,
        );
      }

      if (!isMatchOver && !isEightLetterBingo) {
        setAiStatusText(`${gameState.botName} is taking her turn...`);
      }

      setGameState((prev) => {
        const resolvedComputerHand =
          prev.computerHand && prev.computerHand.length > 0
            ? prev.computerHand
            : prev.computerLeftoverHand || [];
        return {
          ...prev,
          wordBoard: [...prev.wordBoard, newPlayedWord],
          matchScores: finalMatchScores,
          humanHand: remainingHand,
          deck: updatedDeck,
          isFirstTurn: false,
          hasPlayedThisTurn: false,
          currentTurn: isMatchOver ? "human" : "computer",
          consecutivePasses: 0,
          isGameOver: isMatchOver,
          winner: matchWinner,
          humanLeftoverHand: isMatchOver
            ? remainingHand
            : prev.humanLeftoverHand,
          computerLeftoverHand: isMatchOver
            ? resolvedComputerHand
            : prev.computerLeftoverHand,
        };
      });
    }

    setStagedCards([]);
    setTargetBoardWord(null);
  };
  // -------------------------------------------------------------
  // TURN ENDING ACTIONS: PASS & TRADE
  // -------------------------------------------------------------

  // 2. TRADE CARDS: Swap selected hand cards with deck and pass turn
  const handleTradeCards = (cardsToTrade: Card[]) => {
    if (gameState.currentTurn !== "human") return;

    if (!cardsToTrade || cardsToTrade.length === 0) {
      alert("Please select at least one card to trade!");
      return;
    }

    if (gameState.deck.length < cardsToTrade.length) {
      alert("Not enough cards remaining in the deck to trade!");
      return;
    }

    // Reset staging workspace
    handleClearWorkspace();

    // Remove traded cards from human hand
    const tradeIds = new Set(cardsToTrade.map((c) => c.id));
    const remainingHand = gameState.humanHand.filter(
      (c) => !tradeIds.has(c.id),
    );

    // Draw equal number of replacement cards from deck
    const drawnCards = gameState.deck.slice(0, cardsToTrade.length);

    // Return traded cards back into the deck and shuffle deck pool
    const poolWithTraded = [
      ...gameState.deck.slice(cardsToTrade.length),
      ...cardsToTrade,
    ];
    const updatedDeck = poolWithTraded.sort(() => Math.random() - 0.5);

    const updatedHand = [...remainingHand, ...drawnCards];

    // Reset pass counter on trade action
    setGameState((prev) => ({
      ...prev,
      humanHand: updatedHand,
      deck: updatedDeck,
      consecutivePasses: 0,
      currentTurn: "computer",
    }));

    setAiStatusText(`${gameState.botName} is thinking...`);
  };

  // Toggle card selection inside the trade modal
  const handleToggleTradeCardSelection = (cardId: string) => {
    setSelectedTradeCardIds((prev) =>
      prev.includes(cardId)
        ? prev.filter((id) => id !== cardId)
        : [...prev, cardId],
    );
  };

  // Confirm and execute trade
  const handleExecuteTradeAction = () => {
    const cardsToTrade = gameState.humanHand.filter((c) =>
      selectedTradeCardIds.includes(c.id),
    );

    handleTradeCards(cardsToTrade);
    setIsTradeModalOpen(false);
    setSelectedTradeCardIds([]);
  };

  // -------------------------------------------------------------
  // MONICA AI TURN ENGINE (Continuous Phase-Less Flow & Steal Mechanics)
  // -------------------------------------------------------------

  useEffect(() => {
    if (
      !isGameActive ||
      gameState.currentTurn !== "computer" ||
      gameState.isGameOver
    ) {
      return;
    }

    aiTurnCommittedRef.current = false;
    setIsAiThinking(true);

    let cancelled = false;
    let timer0: ReturnType<typeof setTimeout>;
    let timer1: ReturnType<typeof setTimeout>;
    let timer2: ReturnType<typeof setTimeout>;
    let timer3: ReturnType<typeof setTimeout>;

    const clearAllTimers = () => {
      cancelled = true;
      clearTimeout(timer0);
      clearTimeout(timer1);
      clearTimeout(timer2);
      clearTimeout(timer3);
      setIsAiThinking(false);
    };

    aiTimerRef.current = clearAllTimers;

    // Read latest state so coin-toss / first-turn timing is never stale
    const latestOnStart = gameStateRef.current;
    const isOpeningMonicaTurn =
      latestOnStart.isFirstTurn || gameState.isFirstTurn;
    const initialDelay = isOpeningMonicaTurn ? 2600 : 0;

    timer0 = setTimeout(() => {
      if (cancelled || gameStateRef.current.isGameOver) return;
      const latest = gameStateRef.current;
      if (latest.currentTurn !== "computer") return;
      setAiStatusText(`${latest.botName} is looking for plays...`);
    }, initialDelay);
    // 🛡️ SAFETY GUARD: Ensure any Wild Cards played by Monica have assignedLetter resolved
    const sanitizeAiCards = (
      cards: Card[],
      wordText: string,
      startIndex: number = 0,
    ): Card[] => {
      return cards.map((card, index) => {
        if (card.isWild || card.letter === "WILD") {
          const targetIndex = startIndex + index;
          const inferredLetter =
            card.assignedLetter || (wordText ? wordText[targetIndex] : "A");
          return {
            ...card,
            isWild: true,
            letter: "WILD" as any,
            assignedLetter: (inferredLetter || "A").toUpperCase(),
          };
        }
        return card;
      });
    };

    const formatWildSwapAnnouncement = (
      swaps: { letter: string; wordLabel: string }[],
    ): string => {
      const botName = gameStateRef.current.botName;
      if (swaps.length === 1) {
        return `🃏 ${botName} traded ${swaps[0].letter} for Wild ("${swaps[0].wordLabel}")`;
      }
      const letters = swaps.map((s) => s.letter).join(" & ");
      return `🃏 ${botName} traded ${letters} for ${swaps.length} Wilds!`;
    };

    // Step 1: Wildcard Swap Evaluation (3.5s)
    timer1 = setTimeout(() => {
      const latestState = gameStateRef.current;

      if (
        cancelled ||
        latestState.isGameOver ||
        latestState.currentTurn !== "computer"
      )
        return;

      let compHand = [...latestState.computerHand];
      let currentDeck = [...latestState.deck];
      let newBoard = latestState.wordBoard.map((w) => ({
        ...w,
        cards: [...w.cards],
      }));

      const swappedWilds: { letter: string; wordLabel: string }[] = [];
      const usedSwapCardIds = new Set<string>();

      newBoard = newBoard.map((playedWord) => {
        const originalWordLabel =
          playedWord.word || getConstructedWord(playedWord.cards) || "word";

        const updatedCards = playedWord.cards.map((card) => {
          if (card.isWild && card.assignedLetter) {
            const targetLetter = card.assignedLetter.toUpperCase();
            const matchingHandCard = compHand.find(
              (c) =>
                !c.isWild &&
                c.letter !== "WILD" &&
                c.letter?.toUpperCase() === targetLetter &&
                (!c.id || !usedSwapCardIds.has(c.id)),
            );

            if (matchingHandCard) {
              if (matchingHandCard.id) {
                usedSwapCardIds.add(matchingHandCard.id);
              }

              swappedWilds.push({
                letter: matchingHandCard.letter,
                wordLabel: originalWordLabel,
              });

              const reclaimedWildCard: Card = {
                ...card,
                id: `WILD-reclaimed-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                isWild: true,
                letter: "WILD" as any,
                assignedLetter: undefined,
              };

              compHand = [
                ...compHand.filter((c) => c.id !== matchingHandCard.id),
                reclaimedWildCard,
              ];

              return matchingHandCard;
            }
          }
          return card;
        });

        return { ...playedWord, cards: updatedCards };
      });

      const wildSwapOccurred = swappedWilds.length > 0;
      const wildSwapAnnouncement = wildSwapOccurred
        ? formatWildSwapAnnouncement(swappedWilds)
        : "";

      if (wildSwapOccurred) {
        setAiStatusText(wildSwapAnnouncement);
      }

      // Step 2: Word Evaluation & Play Execution (+3.0s)
      timer2 = setTimeout(() => {
        const currentState = gameStateRef.current;

        if (
          cancelled ||
          currentState.isGameOver ||
          currentState.currentTurn !== "computer"
        )
          return;

        let compScoreDelta = 0;
        let humanScorePenalty = 0;
        let aiPlayedWord = false;
        let aiDidStealThisTurn = false;
        let statusAnnouncement = wildSwapOccurred ? wildSwapAnnouncement : "";
        let pendingMatchWordRecord: {
          word: string;
          score: number;
          playerId: "computer";
          isBingo: boolean;
        } | null = null;

        try {
          const isFirstTurn = currentState.isFirstTurn;
          const normalizedDiff = String(
            currentState.aiDifficulty || "medium",
          ).toLowerCase();
          const level: "easy" | "medium" | "pro" =
            normalizedDiff === "easy" ||
            normalizedDiff === "medium" ||
            normalizedDiff === "pro"
              ? normalizedDiff
              : "medium";

          const hitStealCap =
            level === "easy" || level === "medium"
              ? monicaConsecutiveStealsRef.current >= 2
              : monicaConsecutiveStealsRef.current >= 3;

          // 🦹♂️ 1. CHECK FOR WORD STEAL OPPORTUNITY (Turn 2+ only, Medium/Pro difficulty)
          let stealCandidate = null;
          const shouldCheckStealCandidate =
            !isFirstTurn &&
            !hitStealCap &&
            (level === "pro"
              ? Math.random() < 0.6
              : level === "medium" && Math.random() < 0.3);

          if (shouldCheckStealCandidate) {
            const boardState = {
              ...currentState,
              computerHand: compHand,
              wordBoard: newBoard,
            };

            if (level === "medium") {
              const commonCandidate = findMonicaStealCandidate(
                boardState,
                (word) =>
                  Boolean(word) &&
                  isValidWord(word) &&
                  isCommonWordForDifficulty(word, "medium"),
              );
              stealCandidate =
                commonCandidate ??
                findMonicaStealCandidate(boardState, isValidWord);

              if (import.meta.env?.DEV) {
                console.log("[MonicaAI:stealFallback]", {
                  level,
                  usedFallback: !commonCandidate && Boolean(stealCandidate),
                  word: stealCandidate?.newWordText ?? null,
                });
              }
            } else {
              stealCandidate = findMonicaStealCandidate(
                boardState,
                isValidWord,
              );
            }
          }

          if (
            stealCandidate &&
            stealCandidate.cardsFromHand &&
            stealCandidate.cardsFromHand.length >= 1
          ) {
            aiPlayedWord = true;
            const targetWord = stealCandidate.targetWord;
            const previousOwner = targetWord.playedBy;
            const previousScore = targetWord.scoreAwarded || 0;

            if (previousOwner === "human") {
              aiDidStealThisTurn = true;
            }

            const fullCardsArray =
              "totalCards" in stealCandidate &&
              Array.isArray((stealCandidate as any).totalCards)
                ? (stealCandidate as any).totalCards
                : "newWordCards" in stealCandidate &&
                    Array.isArray((stealCandidate as any).newWordCards)
                  ? (stealCandidate as any).newWordCards
                  : [
                      ...targetWord.cards,
                      ...(stealCandidate.cardsFromHand || []),
                    ];

            const correctlyOrderedStealCards = reorderCardsToMatchWord(
              fullCardsArray,
              stealCandidate.newWordText,
            );

            const basePoints = calculateStealScore(
              targetWord.cards,
              stealCandidate.cardsFromHand,
              correctlyOrderedStealCards,
            );

            const isEightLetterBingo =
              (stealCandidate.cardsFromHand?.length || 0) === 8;
            const bingoBonus = isEightLetterBingo ? 50 : 0;
            const pointsAwarded = basePoints + bingoBonus;

            compScoreDelta += pointsAwarded;

            pendingMatchWordRecord = {
              word: stealCandidate.newWordText,
              score: pointsAwarded,
              playerId: "computer",
              isBingo: isEightLetterBingo,
            };

            const immediatePreviousWord =
              targetWord.word || getConstructedWord(targetWord.cards) || "word";

            if (previousOwner === "human") {
              const stolenWordText = immediatePreviousWord;
              const newWordText = stealCandidate.newWordText || "a new word";

              if (currentState.scoringMode === "cutthroat") {
                humanScorePenalty += previousScore;
              }
              statusAnnouncement = isEightLetterBingo
                ? `🎉 ${currentState.botName} scored a BINGO using all 8 letters! Stole "${stolenWordText}" into "${newWordText}" (+${pointsAwarded} pts)!`
                : `⚡ ${currentState.botName} stole your word "${stolenWordText}" to make "${newWordText}" (+${pointsAwarded} pts)!`;
            } else {
              const baseWordText = immediatePreviousWord;
              const newWordText = stealCandidate?.newWordText || "a new word";
              statusAnnouncement = isEightLetterBingo
                ? `🎉 ${currentState.botName} scored an 8-letter BINGO! Expanded "${baseWordText}" into "${newWordText}" (+${pointsAwarded} pts)!`
                : `${currentState.botName} expanded her word "${baseWordText}" into "${newWordText}" (+${pointsAwarded} pts)`;
            }

            const existingHistory = targetWord.history || [];
            const updatedStolenWord: PlayedWord = {
              ...targetWord,
              id: `word-ai-${Date.now()}-${Math.random()}`,
              word: stealCandidate.newWordText,
              cards: correctlyOrderedStealCards,
              playedBy: "computer" as const,
              scoreAwarded:
                previousOwner === "human"
                  ? pointsAwarded
                  : (targetWord.scoreAwarded || 0) + pointsAwarded,
              originalWord: targetWord.originalWord || targetWord.word,
              history: [
                ...existingHistory,
                {
                  action: (previousOwner === "human"
                    ? "stolen"
                    : "extended") as any,
                  player: "computer" as const,
                  description: isEightLetterBingo
                    ? previousOwner === "human"
                      ? `🎉 ${currentState.botName} scored a BINGO! Stole "${immediatePreviousWord}" and expanded it into "${stealCandidate.newWordText}" (+${pointsAwarded} pts)`
                      : `🎉 ${currentState.botName} scored an 8-letter BINGO! Expanded "${immediatePreviousWord}" into "${stealCandidate.newWordText}" (+${pointsAwarded} pts)`
                    : previousOwner === "human"
                      ? `${currentState.botName} stole "${immediatePreviousWord}" and expanded it into "${stealCandidate.newWordText}" (+${pointsAwarded} pts)`
                      : `${currentState.botName} expanded her word "${immediatePreviousWord}" into "${stealCandidate.newWordText}" (+${pointsAwarded} pts)`,
                  timestamp: Date.now(),
                },
              ],
            };

            const boardWithoutTarget = newBoard.filter(
              (w) => w.id !== targetWord.id,
            );
            newBoard = appendWordToBoard(
              boardWithoutTarget,
              updatedStolenWord,
              [targetWord.id],
            );

            const usedCardIds = new Set(
              (stealCandidate.cardsFromHand || [])
                .map((c) => c.id)
                .filter(Boolean),
            );

            compHand = compHand.filter((c) => c.id && !usedCardIds.has(c.id));
          } else {
            // 2. FALLBACK TO STANDARD PLAY EVALUATION (2-pass common-word fallback for Easy/Medium)
            const playResult = findMonicaPlayWithFallback(
              compHand,
              newBoard,
              level,
              undefined,
              currentDeck.length,
              {
                lastTurnWasSteal: monicaLastTurnWasStealRef.current,
                consecutiveSteals: monicaConsecutiveStealsRef.current,
              },
            );

            if (
              playResult &&
              playResult.cardsUsed &&
              playResult.cardsUsed.length > 0
            ) {
              aiPlayedWord = true;

              if (playResult.type === "new_word") {
                const basePoints = playResult.score;
                const isEightLetterBingo = playResult.cardsUsed.length === 8;
                const bingoBonus = isEightLetterBingo ? 50 : 0;
                const totalPoints = basePoints + bingoBonus;

                compScoreDelta += totalPoints;

                const sanitizedNewCards = sanitizeAiCards(
                  playResult.cardsUsed,
                  playResult.wordText,
                  0,
                );

                statusAnnouncement = isEightLetterBingo
                  ? `🎉 ${currentState.botName} hit an 8-letter BINGO playing "${playResult.wordText}" (+${totalPoints} pts)!`
                  : `${currentState.botName} played "${playResult.wordText}" (+${playResult.score} pts)!`;

                newBoard = [
                  ...newBoard,
                  {
                    id: `word-ai-${Date.now()}-${Math.random()}`,
                    word: playResult.wordText,
                    originalWord: playResult.wordText,
                    cards: sanitizedNewCards,
                    playedBy: "computer",
                    scoreAwarded: totalPoints,
                    history: [
                      {
                        action: "created",
                        player: "computer",
                        description: isEightLetterBingo
                          ? `🎉 ${currentState.botName} hit an 8-letter BINGO creating "${playResult.wordText}" (+${totalPoints} pts)`
                          : `${currentState.botName} created "${playResult.wordText}" (+${totalPoints} pts)`,
                        timestamp: Date.now(),
                      },
                    ],
                  },
                ];

                pendingMatchWordRecord = {
                  word: playResult.wordText,
                  score: totalPoints,
                  playerId: "computer",
                  isBingo: isEightLetterBingo,
                };
              } else if (
                !isFirstTurn &&
                !hitStealCap &&
                playResult.type === "extension" &&
                playResult.targetWordId
              ) {
                const existingWordObj = newBoard.find(
                  (w) => w.id === playResult.targetWordId,
                );
                const previousOwner = existingWordObj?.playedBy;
                const previousScore = existingWordObj?.scoreAwarded || 0;

                if (previousOwner === "human") {
                  aiDidStealThisTurn = true;
                }

                const existingIds = new Set(
                  (existingWordObj?.cards || []).map((c) => c.id),
                );
                const newHandTilesOnly = playResult.cardsUsed.filter(
                  (c) => !existingIds.has(c.id),
                );
                const mergedRawCards = [
                  ...(existingWordObj?.cards || []),
                  ...newHandTilesOnly,
                ];

                const sanitizedExtensionCards = sanitizeAiCards(
                  mergedRawCards,
                  playResult.wordText,
                  0,
                );

                const correctlyOrderedExtensionCards = reorderCardsToMatchWord(
                  sanitizedExtensionCards,
                  playResult.wordText,
                );

                const cardsAddedFromHand =
                  correctlyOrderedExtensionCards.filter(
                    (c) => !existingIds.has(c.id),
                  );

                const basePoints = calculateStealScore(
                  existingWordObj?.cards || [],
                  cardsAddedFromHand,
                  correctlyOrderedExtensionCards,
                );

                const isEightLetterBingo = cardsAddedFromHand.length === 8;
                const bingoBonus = isEightLetterBingo ? 50 : 0;
                const pointsAwarded = basePoints + bingoBonus;

                compScoreDelta += pointsAwarded;

                pendingMatchWordRecord = {
                  word: playResult.wordText,
                  score: pointsAwarded,
                  playerId: "computer",
                  isBingo: isEightLetterBingo,
                };

                const immediatePreviousWord = existingWordObj?.word || "word";

                if (previousOwner === "human") {
                  const stolenRootName = immediatePreviousWord;
                  if (currentState.scoringMode === "cutthroat") {
                    humanScorePenalty += previousScore;
                  }
                  statusAnnouncement = isEightLetterBingo
                    ? `🎉 ${currentState.botName} scored a BINGO! Stole your word "${stolenRootName}" into "${playResult.wordText}" (+${pointsAwarded} pts)!`
                    : `⚡ ${currentState.botName} stole your word "${stolenRootName}" and expanded it to "${playResult.wordText}" (+${pointsAwarded} pts)!`;
                } else {
                  statusAnnouncement = isEightLetterBingo
                    ? `🎉 ${currentState.botName} scored an 8-letter BINGO expanding a word to "${playResult.wordText}" (+${pointsAwarded} pts)!`
                    : `${currentState.botName} extended a word to "${playResult.wordText}" (+${pointsAwarded} pts)`;
                }

                if (existingWordObj) {
                  const existingHistory = existingWordObj.history || [];
                  const updatedExtendedWord: PlayedWord = {
                    ...existingWordObj,
                    id: `word-ai-${Date.now()}-${Math.random()}`,
                    word: playResult.wordText,
                    cards: correctlyOrderedExtensionCards,
                    playedBy: "computer",
                    scoreAwarded:
                      previousOwner === "human"
                        ? pointsAwarded
                        : (existingWordObj.scoreAwarded || 0) + pointsAwarded,
                    originalWord:
                      existingWordObj.originalWord || existingWordObj.word,
                    history: [
                      ...existingHistory,
                      {
                        action: (previousOwner === "human"
                          ? "stolen"
                          : "extended") as any,
                        player: "computer",
                        description: isEightLetterBingo
                          ? previousOwner === "human"
                            ? `🎉 ${currentState.botName} scored a BINGO! Stole word "${immediatePreviousWord}" to "${playResult.wordText}" (+${pointsAwarded} pts)`
                            : `🎉 ${currentState.botName} scored an 8-letter BINGO! Expanded "${immediatePreviousWord}" into "${playResult.wordText}" (+${pointsAwarded} pts)`
                          : previousOwner === "human"
                            ? `${currentState.botName} stole word "${immediatePreviousWord}" to "${playResult.wordText}" (+${pointsAwarded} pts)`
                            : `${currentState.botName} expanded her word "${immediatePreviousWord}" into "${playResult.wordText}" (+${pointsAwarded} pts)`,
                        timestamp: Date.now(),
                      },
                    ],
                  };

                  const boardWithoutExisting = newBoard.filter(
                    (w) => w.id !== existingWordObj.id,
                  );
                  newBoard = appendWordToBoard(
                    boardWithoutExisting,
                    updatedExtendedWord,
                    [existingWordObj.id],
                  );
                }
              }

              const usedHandCardIds = new Set(
                playResult.cardsUsed.map((c) => c.id).filter(Boolean),
              );

              compHand = compHand.filter(
                (c) => c.id && !usedHandCardIds.has(c.id),
              );
            }
          }

          // 🔄 AUTO-REFILL HAND TO 8 CARDS IF A PLAY WAS MADE
          if (aiPlayedWord) {
            const cardsNeeded = 8 - compHand.length;
            if (cardsNeeded > 0 && currentDeck.length > 0) {
              const drawnCards = currentDeck.slice(0, cardsNeeded);
              currentDeck = currentDeck.slice(cardsNeeded);

              const existingHandIds = new Set(compHand.map((c) => c.id));
              const uniqueDrawnCards = drawnCards.filter(
                (c) => !existingHandIds.has(c.id),
              );

              compHand = [...compHand, ...uniqueDrawnCards];
            }
          } else if (!wildSwapOccurred) {
            if (currentDeck.length >= 2) {
              const cardsToTradeCount = Math.min(3, currentDeck.length);
              const tradedCards = compHand.slice(0, cardsToTradeCount);
              const remainingHand = compHand.slice(cardsToTradeCount);
              const drawnCards = currentDeck.slice(0, cardsToTradeCount);

              currentDeck = [
                ...currentDeck.slice(cardsToTradeCount),
                ...tradedCards,
              ].sort(() => Math.random() - 0.5);

              const existingRemainingIds = new Set(
                remainingHand.map((c) => c.id),
              );
              const uniqueDrawnCards = drawnCards.filter(
                (c) => !existingRemainingIds.has(c.id),
              );

              compHand = [...remainingHand, ...uniqueDrawnCards];
              statusAnnouncement = `${currentState.botName} traded ${cardsToTradeCount} cards.`;
            } else {
              statusAnnouncement = `${currentState.botName} passed her turn.`;
            }
          }

          // ⚠️ APPEND REMAINING HAND COUNT IF MONICA DROPS BELOW 8 CARDS
          if (compHand.length < 8 && compHand.length > 0) {
            const cardLabel = compHand.length === 1 ? "card" : "cards";
            statusAnnouncement = `${statusAnnouncement} (${compHand.length} ${cardLabel} left in hand!)`;
          }
        } catch (err) {
          console.error("[MonicaAI:turnError]", err);
          compScoreDelta = 0;
          humanScorePenalty = 0;
          aiPlayedWord = false;
          aiDidStealThisTurn = false;
          pendingMatchWordRecord = null;
          compHand = [...currentState.computerHand];
          currentDeck = [...currentState.deck];
          newBoard = currentState.wordBoard.map((w) => ({
            ...w,
            cards: [...w.cards],
          }));
          statusAnnouncement = `${currentState.botName} passed her turn.`;
        }

        setAiStatusText(statusAnnouncement);

        // Step 3: Handoff to Player (+2.5s)
        timer3 = setTimeout(() => {
          if (
            cancelled ||
            aiTurnCommittedRef.current ||
            gameStateRef.current.isGameOver ||
            gameStateRef.current.currentTurn !== "computer"
          ) {
            return;
          }
          aiTurnCommittedRef.current = true;
          monicaLastTurnWasStealRef.current = aiDidStealThisTurn;
          monicaConsecutiveStealsRef.current = aiDidStealThisTurn
            ? monicaConsecutiveStealsRef.current + 1
            : 0;

          if (pendingMatchWordRecord) {
            matchWordsRef.current.push(pendingMatchWordRecord);
          }

          const liveState = gameStateRef.current;
          const nextHumanScore = Math.max(
            0,
            liveState.matchScores.human - humanScorePenalty,
          );
          const nextCompScore = liveState.matchScores.computer + compScoreDelta;

          const isDeckEmpty = currentDeck.length === 0;
          const isHandEmpty =
            compHand.length === 0 || liveState.humanHand.length === 0;
          const nextConsecutivePasses = aiPlayedWord
            ? 0
            : (liveState.consecutivePasses ?? 0) + 1;
          const isMatchOver =
            isDeckEmpty && (isHandEmpty || nextConsecutivePasses >= 4);

          if (isMatchOver) {
            const humanPenalty = calculateHandPenalty(liveState.humanHand);
            const compPenalty = calculateHandPenalty(compHand);

            const finalHumanScore = Math.max(0, nextHumanScore - humanPenalty);
            const finalCompScore = Math.max(0, nextCompScore - compPenalty);

            let matchWinner: "human" | "computer" | "tie" = "tie";
            if (finalHumanScore > finalCompScore) {
              matchWinner = "human";
            } else if (finalCompScore > finalHumanScore) {
              matchWinner = "computer";
            }

            setAiStatusText("Game over!");

            setGameState((prev) => ({
              ...prev,
              wordBoard: newBoard,
              matchScores: { human: finalHumanScore, computer: finalCompScore },
              computerHand: compHand,
              deck: currentDeck,
              isFirstTurn: false,
              hasPlayedThisTurn: false,
              consecutivePasses: nextConsecutivePasses,
            }));

            triggerGameOver(
              matchWinner,
              finalHumanScore,
              finalCompScore,
              liveState.humanHand,
              compHand,
            );

            setIsAiThinking(false);
            return;
          }

          setAiStatusText("Your turn! Make a move or swap/pass.");

          setGameState((prev) => ({
            ...prev,
            wordBoard: newBoard,
            matchScores: {
              human: Math.max(0, prev.matchScores.human - humanScorePenalty),
              computer: prev.matchScores.computer + compScoreDelta,
            },
            computerHand: compHand,
            deck: currentDeck,
            isFirstTurn: false,
            hasPlayedThisTurn: false,
            currentTurn: "human",
            consecutivePasses: nextConsecutivePasses,
          }));

          setIsAiThinking(false);
        }, 2500);
      }, 3000);
    }, 3000);

    return () => {
      clearAllTimers();
      if (aiTimerRef.current === clearAllTimers) {
        aiTimerRef.current = null;
      }
    };
  }, [isGameActive, gameState.currentTurn, gameState.isGameOver, matchId]);

  const handleConfirmSwapOrSkip = (selectedCardIds: string[]) => {
    if (selectedCardIds.length === 0) {
      // ⏭️ SKIP TURN
      const nextPasses = gameState.consecutivePasses + 1;

      // 🏁 Check for Stalemate Game Over
      const isStalemate =
        nextPasses >= 8 || (gameState.deck.length === 0 && nextPasses >= 4);

      if (isStalemate) {
        // 🛡️ 1. CALCULATE PENALTIES FOR UNPLAYED TILES
        const humanPenalty = calculateHandPenalty(gameState.humanHand);
        const compPenalty = calculateHandPenalty(gameState.computerHand); // ✅ Use gameState.computerHand here

        const finalHumanScore = Math.max(
          0,
          gameState.matchScores.human - humanPenalty,
        );
        const finalCompScore = Math.max(
          0,
          gameState.matchScores.computer - compPenalty,
        );

        let matchWinner: "human" | "computer" | "tie" = "tie";
        if (finalHumanScore > finalCompScore) {
          matchWinner = "human";
        } else if (finalCompScore > finalHumanScore) {
          matchWinner = "computer";
        }
        setAiStatusText("Game over!");
        // 🎯 2. ONE CLEAN CALL: Records stats, delays the game-over banner by 1.2s
        triggerGameOver(
          matchWinner,
          finalHumanScore,
          finalCompScore,
          gameState.humanHand,
          gameState.computerHand, // ✅ Pass gameState.computerHand so leftover tiles render correctly
        );

        return; // Stop here, don't run the normal skip turn logic
      }

      // Otherwise, normal skip logic continues
      setGameState((prev) => ({
        ...prev,
        currentTurn: "computer",
        consecutivePasses: nextPasses,
        hasPlayedThisTurn: false,
      }));

      setAiStatusText(`You passed your turn. ${gameState.botName} is up...`);
    } else {
      // 🔀 SWAP TILES
      const cardsToKeep = gameState.humanHand.filter(
        (c) => !selectedCardIds.includes(c.id),
      );
      const returnedCards = gameState.humanHand.filter((c) =>
        selectedCardIds.includes(c.id),
      );

      // Return discarded cards to deck and shuffle
      const newDeck = [...gameState.deck, ...returnedCards].sort(
        () => Math.random() - 0.5,
      );

      // Draw equal number back from deck
      const drawn = newDeck.slice(0, selectedCardIds.length);
      const remainingDeck = newDeck.slice(selectedCardIds.length);

      setGameState((prev) => ({
        ...prev,
        humanHand: [...cardsToKeep, ...drawn],
        deck: remainingDeck,
        currentTurn: "computer",
        consecutivePasses: 0,
        hasPlayedThisTurn: false,
      }));

      setAiStatusText(
        `You swapped ${selectedCardIds.length} letters. ${gameState.botName} is up...`,
      );
    }
  };

  // --- START NEW MATCH HANDLER ---
  const handleStartNewMatch = () => {
    // 🛑 Instantly cancel all pending AI timers and unlock UI state
    if (aiTimerRef.current) {
      aiTimerRef.current();
      aiTimerRef.current = null;
    }

    if (gameOverTimerRef.current) {
      clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }

    aiTurnCommittedRef.current = false;
    monicaLastTurnWasStealRef.current = false;
    monicaConsecutiveStealsRef.current = 0;
    matchEndedRef.current = false;
    setIsAiThinking(false);

    const deal = dealNewGame();
    const openingTurn = Math.random() < 0.5 ? "human" : "computer";

    const starterDisplayName = openingTurn === "human" ? " You!" : " Monica!";
    const tossMsg = `🎲 Coin Toss: Winner is${starterDisplayName} ${
      openingTurn === "human" ? "Make your move." : "Monica will start."
    }`;

    const validDifficulties: Array<"easy" | "medium" | "pro"> = [
      "easy",
      "medium",
      "pro",
    ];
    const preservedDifficulty = validDifficulties.includes(
      gameStateRef.current.aiDifficulty,
    )
      ? gameStateRef.current.aiDifficulty
      : "medium";

    const nextState: GameState = {
      matchScores: { human: 0, computer: 0 },
      consecutivePasses: 0,
      botName: "Monica",
      aiDifficulty: preservedDifficulty,
      humanHand: deal.humanHand,
      computerHand: deal.computerHand,
      deck: deal.deck,
      wordBoard: [],
      scoringMode,
      currentTurn: openingTurn,
      isFirstTurn: true,
      hasPlayedThisTurn: false,
      isGameOver: false,
      winner: null,
    };

    // Sync ref immediately so Monica's effect always sees isFirstTurn: true
    gameStateRef.current = nextState;
    matchWordsRef.current = [];
    setAiStatusText(tossMsg);
    setGameState(nextState);

    matchSeqRef.current += 1;
    setMatchId(matchSeqRef.current);

    setStagedCards([]);
    setTargetBoardWord(null);
    setIsEndingMatch(false);
    setShowPhotoLettersModal(false);
  };

  const adTransitionInFlightRef = useRef(false);

  const INTERSTITIAL_AD_UNIT_ID = "ca-app-pub-5301736411155940/3016534087"; // Google iOS interstitial test ID

  // Shared helper (defined once)
  const startMatchWithFirstGameGate = async (activateGame: boolean) => {
    if (adTransitionInFlightRef.current) return;
    adTransitionInFlightRef.current = true;
    setIsAdTransitioning(true);

    // Reset match state first so isGameOver is already false when the ad closes
    handleStartNewMatch();
    if (activateGame) {
      setIsGameActive(true);
    }

    try {
      await maybeShowInterstitialBeforeMatch({
        adUnitId: INTERSTITIAL_AD_UNIT_ID,
        isTesting: false,
        prepareTimeoutMs: 6000,
      });
    } finally {
      adTransitionInFlightRef.current = false;
      setIsAdTransitioning(false);
    }
  };

  // 1. Called by "Play vs Monica" on the Main Menu
  const handlePlayVsMonicaWithAd = () => {
    void startMatchWithFirstGameGate(true); // true = also sets setIsGameActive(true)
  };

  // 2. Called by "Start New Game" on the Game Over overlay
  const handleStartNewMatchWithAd = () => {
    void startMatchWithFirstGameGate(false); // false = already in-game
  };

  // 🧮 Compute exact potential score and true Bingo status for the submit button preview
  let potentialScore = 0;
  let isPreviewBingo = false;

  if (stagedCards.length >= 2) {
    const proposedWordText = getConstructedWord(stagedCards);
    if (isValidWord(proposedWordText)) {
      if (targetBoardWord !== null) {
        const originalCardIds = new Set(targetBoardWord.cards.map((c) => c.id));
        const newCardsFromHand = stagedCards.filter(
          (c) => !originalCardIds.has(c.id),
        );
        const isOpponentWord = targetBoardWord.playedBy !== "human";

        potentialScore = isOpponentWord
          ? calculateStealScore(
              targetBoardWord.cards,
              newCardsFromHand,
              stagedCards,
            )
          : calculateWordPoints(stagedCards);

        // 🌟 Only a Bingo if all 8 cards came from the player's hand
        isPreviewBingo = newCardsFromHand.length === 8;
      } else {
        potentialScore = calculateWordPoints(stagedCards);
        isPreviewBingo = stagedCards.length === 8;
      }
    }
  }

  const handleResetStats = () => {
    if (
      window.confirm(
        "Are you sure you want to reset all career statistics? This cannot be undone.",
      )
    ) {
      setStats(DEFAULT_STATS);
      saveStoredStats(DEFAULT_STATS);
    }
  };

  useEffect(() => {
    if (!gameState.isGameOver) {
      setIsInspectingBoard(false);
    }
  }, [gameState.isGameOver]);

  // -------------------------------------------------------------
  // 1. EARLY RETURN FOR MAIN MENU / LANDING VIEW
  // -------------------------------------------------------------

  return (
    <>
      {!isGameActive ? (
        <MainMenu
          botName={gameState.botName}
          aiDifficulty={gameState.aiDifficulty}
          scoringMode={gameState.scoringMode}
          onSelectScoringMode={handleScoringModeChange}
          onSelectDifficulty={(diff) =>
            setGameState((prev) => ({ ...prev, aiDifficulty: diff }))
          }
          onStartMatch={handlePlayVsMonicaWithAd}
          onOpenRules={() => setIsRulesOpen(true)}
          onOpenStats={() => setIsStatsModalOpen(true)}
        />
      ) : (
        <div className="max-w-md mx-auto h-dvh w-full bg-neutral-950 pt-safe pb-safe px-2 flex flex-col justify-start gap-1.5 relative overflow-hidden box-border">
          {/* Sticky Banner Wrapper */}
          <div className="shrink-0 bg-slate-950/90 backdrop-blur-md py-1 border-b border-slate-800/80 shadow-lg">
            <div className="text-center px-2">
              <div
                className={`w-full max-w-xl mx-auto py-1 px-2 rounded-xl text-center transition-all duration-300 shadow-md ${
                  gameState.isGameOver || isEndingMatch
                    ? "bg-slate-800/90 border border-amber-500/50 text-amber-200"
                    : gameState.currentTurn === "computer"
                      ? "bg-white border border-neutral-300 text-red-600 shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                      : "bg-red-950/80 border border-red-500/50 text-red-100"
                }`}
              >
                <div className="flex items-center justify-center gap-2">
                  <span className="relative flex h-2 w-2 shrink-0">
                    {!gameState.isGameOver && !isEndingMatch && (
                      <span
                        className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                          gameState.currentTurn === "computer"
                            ? "bg-red-500"
                            : "bg-red-400"
                        }`}
                      ></span>
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        gameState.isGameOver || isEndingMatch
                          ? "bg-amber-400"
                          : gameState.currentTurn === "computer"
                            ? "bg-red-600"
                            : "bg-red-500"
                      }`}
                    ></span>
                  </span>

                  <h2 className="text-xs font-extrabold tracking-wide leading-tight text-center">
                    {gameState.isGameOver || isEndingMatch
                      ? aiStatusText || "Game Over"
                      : gameState.currentTurn === "computer"
                        ? isAiThinking
                          ? aiStatusText
                          : `${gameState.botName}'s Turn...`
                        : gameState.isFirstTurn && aiStatusText
                          ? aiStatusText
                          : "👉 YOUR TURN!"}
                  </h2>
                </div>
              </div>
            </div>
          </div>

          <DragDropContext onDragEnd={handleDragEnd}>
            {/* Main Shared Playing Field */}
            <div className="flex-1 min-h-0 flex flex-col">
              <GameBoard
                gameState={gameState}
                targetBoardWord={targetBoardWord}
                onOpenRules={() => setIsRulesOpen(true)}
                onReturnToMenu={() => setIsGameActive(false)}
                onOpenWordsModal={() => {
                  console.log("📖 Words List button clicked!");
                  setIsWordsModalOpen(true);
                }}
                onCardClick={(card) => {
                  const isOnBoardWild = gameState.wordBoard.some((word) =>
                    word.cards.some((c) => c.id === card.id),
                  );

                  if (isOnBoardWild && card.isWild && card.assignedLetter) {
                    const matchingHandCard = gameState.humanHand.find(
                      (c) => c.letter === card.assignedLetter,
                    );

                    if (matchingHandCard) {
                      onHumanAttemptWildSwap(card, matchingHandCard);
                    }
                    return;
                  }

                  handleStageCard(card);
                }}
                onSelectWordForModification={handleInspectWord}
              />
            </div>

            {/* Workspace Staging Area */}
            <div className="mt-1 shrink-0">
              <Workspace
                stagedCards={stagedCards}
                onRemoveCard={handleUnstageCard}
                onClearWorkspace={handleClearWorkspace}
                onSubmitWord={handleSubmitWord}
                isPreviewBingo={isPreviewBingo}
                onOpenSwapSkip={() => setIsSwapSkipModalOpen(true)}
                isHumanTurn={gameState.currentTurn === "human"}
                isAiThinking={isAiThinking}
                potentialScore={potentialScore}
                hasBoardWords={gameState.wordBoard.length > 0}
              />
            </div>
          </DragDropContext>

          {/* 🏁 GAME-OVER OVERLAY BANNER */}
          {gameState.isGameOver &&
            !isInspectingBoard &&
            !isAdTransitioning &&
            (() => {
              const humanScore = gameState.matchScores.human;
              const computerScore = gameState.matchScores.computer;
              const pointDifferential = Math.abs(humanScore - computerScore);

              return (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
                  <div className="w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden bg-slate-900/95 border-2 border-amber-500/80 rounded-2xl p-4 sm:p-6 text-center shadow-2xl text-white">
                    {/* Scrollable Content */}
                    <div className="overflow-y-auto pr-0.5 space-y-3 sm:space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-300/90">
                          Match Complete
                        </span>

                        <button
                          type="button"
                          onClick={() => setIsInspectingBoard(true)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-400/60 text-xs sm:text-sm font-extrabold transition transform active:scale-[0.98] cursor-pointer flex items-center gap-1 shrink-0 shadow-sm"
                        >
                          <span>View Board</span>
                        </button>
                      </div>

                      <div>
                        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-wide leading-tight mb-1.5">
                          {gameState.winner === "human"
                            ? "🎉 You Won the Match!"
                            : gameState.winner === "computer"
                              ? `🤖 ${gameState.botName} Wins!`
                              : "🤝 It's a Tie / Stalemate!"}
                        </h2>

                        {/* Match Point Differential Callout */}
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/90 border border-amber-400/40 mb-1">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                            Point Differential:
                          </span>
                          <span
                            className={`text-xs sm:text-sm font-black ${
                              gameState.winner === "human"
                                ? "text-emerald-400"
                                : gameState.winner === "computer"
                                  ? "text-rose-400"
                                  : "text-amber-300"
                            }`}
                          >
                            {gameState.winner === "human"
                              ? `+${pointDifferential} pts`
                              : gameState.winner === "computer"
                                ? `-${pointDifferential} pts`
                                : "0 pts"}
                          </span>
                        </div>

                        <p className="text-slate-300 text-xs sm:text-sm">
                          Final scores with letter penalties incurred.
                        </p>
                      </div>

                      {/* Final Score Breakdown & Leftover Hands */}
                      <div className="grid grid-cols-2 gap-3 bg-slate-800/80 p-3.5 sm:p-4 rounded-xl text-left border border-slate-700 text-sm">
                        {/* Human Player */}
                        <div className="min-w-0">
                          <p className="font-bold text-amber-400 text-sm sm:text-base">
                            You
                          </p>
                          <p className="text-2xl sm:text-3xl font-black leading-tight">
                            {gameState.matchScores.human} pts
                          </p>
                          <div className="mt-1.5">
                            <span className="text-[11px] sm:text-xs font-semibold text-slate-400 block mb-1">
                              Letter Penalties:
                            </span>
                            {(() => {
                              const leftover =
                                gameState.humanLeftoverHand ?? [];
                              return leftover.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {leftover.map((c, idx) => {
                                    const isWildCard =
                                      c.isWild || c.letter === "WILD";
                                    const cardPoints = isWildCard
                                      ? 30
                                      : (c.points ??
                                        LETTER_VALUES[c.letter] ??
                                        0);
                                    return (
                                      <span
                                        key={c.id || `${c.letter}-${idx}`}
                                        className="bg-neutral-900 border border-rose-500/30 text-rose-300 px-1.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 shadow-sm"
                                      >
                                        <span className="font-black">
                                          {c.letter}
                                        </span>
                                        <span className="text-rose-400">
                                          (-{cardPoints})
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-xs text-slate-400">
                                  None (0 penalty)
                                </p>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Computer / Bot Player */}
                        <div className="min-w-0">
                          <p className="font-bold text-amber-400 text-sm sm:text-base">
                            {gameState.botName}
                          </p>
                          <p className="text-2xl sm:text-3xl font-black leading-tight">
                            {gameState.matchScores.computer} pts
                          </p>
                          <div className="mt-1.5">
                            <span className="text-[11px] sm:text-xs font-semibold text-slate-400 block mb-1">
                              Letter Penalties:
                            </span>
                            {(() => {
                              const leftover =
                                gameState.computerLeftoverHand ?? [];
                              return leftover.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {leftover.map((c, idx) => {
                                    const isWildCard =
                                      c.isWild || c.letter === "WILD";
                                    const cardPoints = isWildCard
                                      ? 30
                                      : (c.points ??
                                        LETTER_VALUES[c.letter] ??
                                        0);
                                    return (
                                      <span
                                        key={c.id || `${c.letter}-${idx}`}
                                        className="bg-neutral-900 border border-rose-500/30 text-rose-300 px-1.5 py-0.5 rounded text-xs font-bold flex items-center gap-1 shadow-sm"
                                      >
                                        <span className="font-black">
                                          {c.letter}
                                        </span>
                                        <span className="text-rose-400">
                                          (-{cardPoints})
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-xs text-slate-400">
                                  None (0 penalty)
                                </p>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* PhotoLetters Separate Modal Trigger */}
                      <button
                        type="button"
                        onClick={() => setShowPhotoLettersModal(true)}
                        className="w-full py-3 px-3.5 rounded-xl bg-gradient-to-r from-amber-950/90 via-slate-900 to-amber-950/90 hover:from-amber-900/90 hover:to-amber-900/90 border border-amber-400/60 text-amber-200 font-extrabold text-sm tracking-wide transition transform active:scale-[0.98] cursor-pointer flex items-center justify-between gap-2 shadow-[0_0_16px_rgba(245,158,11,0.18)] touch-manipulation"
                      >
                        <span className="text-left leading-snug">
                          Love the Letter Photography?
                        </span>
                        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs sm:text-sm font-black">
                          4×6 Prints →
                        </span>
                      </button>
                    </div>

                    {/* Action Footer */}
                    <div className="shrink-0 w-full flex flex-col gap-2.5 pt-3.5 mt-3.5 border-t border-slate-800/90">
                      <button
                        type="button"
                        onClick={() => {
                          setIsInspectingBoard(false);
                          setGameState((prev) => ({
                            ...prev,
                            isGameOver: false,
                          }));
                          setIsGameActive(false);
                        }}
                        className="w-full py-3 sm:py-3.5 bg-linear-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-sm sm:text-base uppercase tracking-wider rounded-xl shadow-lg transition transform active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
                      >
                        Return to Main Menu
                      </button>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setIsInspectingBoard(false);
                            handleStartNewMatchWithAd();
                          }}
                          className="py-2.5 sm:py-3 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/40 font-bold text-sm rounded-xl transition transform active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          Start New Game
                        </button>

                        <button
                          type="button"
                          onClick={() => setIsStatsModalOpen(true)}
                          className="py-2.5 sm:py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-bold text-sm rounded-xl transition transform active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          View Statistics
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          {/* 🔍 FLOATING PILL TO RESTORE FINAL RESULTS WHILE INSPECTING BOARD */}
          {gameState.isGameOver && isInspectingBoard && (
            <div className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => setIsInspectingBoard(false)}
                className="pointer-events-auto px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-2xl border border-amber-200/60 transition active:scale-[0.98] cursor-pointer"
              >
                🏆 Show Final Results
              </button>
            </div>
          )}

          {/* Game-Specific Modals */}
          <WordsPlayedModal
            isOpen={isWordsModalOpen}
            onClose={() => setIsWordsModalOpen(false)}
            wordBoard={gameState.wordBoard}
          />
          <TradeModal
            isOpen={isTradeModalOpen}
            humanHand={gameState.humanHand}
            selectedTradeCardIds={selectedTradeCardIds}
            onToggleCardSelection={handleToggleTradeCardSelection}
            onConfirmTrade={handleExecuteTradeAction}
            onClose={() => {
              setIsTradeModalOpen(false);
              setSelectedTradeCardIds([]);
            }}
          />
          <WordHistoryModal
            word={inspectingWord}
            humanHand={gameState.humanHand}
            onClose={() => setInspectingWord(null)}
            onSelectToModify={(word) => {
              handleSelectWordForModification(word);
            }}
            onSwapWildCard={(targetWildCard, handCard) => {
              onHumanAttemptWildSwap(targetWildCard, handCard);
            }}
          />
          {pendingWildCard && (
            <WildCardPickerModal
              isOpen={!!pendingWildCard}
              onSelectLetter={handleSelectWildLetter}
              onCancel={handleCancelWildPicker}
            />
          )}
          <SwapSkipModal
            isOpen={isSwapSkipModalOpen}
            onClose={() => setIsSwapSkipModalOpen(false)}
            handCards={gameState.humanHand}
            onConfirmSwapOrSkip={handleConfirmSwapOrSkip}
          />
        </div>
      )}

      {/* Shared Modals & Test Ad (Always Mounted Outside View Switch) */}
      <RulesModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} />

      <StatsModal
        isOpen={isStatsModalOpen}
        stats={stats}
        onResetStats={handleResetStats}
        onClose={() => setIsStatsModalOpen(false)}
        onNewMatch={() => {
          setIsStatsModalOpen(false);
          handleStartNewMatch();
        }}
      />

      <PhotoLettersModal
        isOpen={showPhotoLettersModal}
        onClose={() => setShowPhotoLettersModal(false)}
      />
    </>
  );
}

export default App;
