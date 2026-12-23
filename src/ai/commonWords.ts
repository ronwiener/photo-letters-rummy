import rawWordList from "./top_english_words_lower_50000.txt?raw";

let easyWordsSet: Set<string> | null = null;
let mediumWordsSet: Set<string> | null = null;

function buildWordSet(limit: number): Set<string> {
  const words = rawWordList
    .split(/\r?\n/)
    .map((w) => w.trim().toUpperCase())
    .filter((w) => w.length >= 2 && w.length <= 8);

  return new Set(words.slice(0, limit));
}

export function isCommonWordForDifficulty(
  word: string,
  difficulty: "easy" | "medium" | "pro",
): boolean {
  const clean = word.trim().toUpperCase();
  if (clean.length < 2 || clean.length > 8) return false;

  if (difficulty === "pro") return true;

  if (difficulty === "easy") {
    if (!easyWordsSet) easyWordsSet = buildWordSet(12000);
    return easyWordsSet.has(clean);
  }

  // medium: use all remaining valid 2–8 letter words from the 50k list
  if (!mediumWordsSet) mediumWordsSet = buildWordSet(50000);
  return mediumWordsSet.has(clean);
}
