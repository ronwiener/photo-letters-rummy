import type { Letter } from "../types/game";

// Automatically scans all letter photos inside src/photo-letters/ (subfolders or root)
const imageModules = import.meta.glob<string>(
  "../photo-letters/**/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}",
  { eager: true, query: "?url", import: "default" },
);

export const NEON_ASSET_REGISTRY: Record<Letter, string[]> = {
  A: [],
  B: [],
  C: [],
  D: [],
  E: [],
  F: [],
  G: [],
  H: [],
  I: [],
  J: [],
  K: [],
  L: [],
  M: [],
  N: [],
  O: [],
  P: [],
  Q: [],
  R: [],
  S: [],
  T: [],
  U: [],
  V: [],
  W: [],
  X: [],
  Y: [],
  Z: [],
  WILD: [],
};

// Populate the registry with bundled asset URLs
Object.entries(imageModules).forEach(([path, url]) => {
  const normalizedPath = path.replace(/\\/g, "/");
  const relativeToRoot = normalizedPath.replace(/^.*\/photo-letters\//i, "");
  const parts = relativeToRoot.split("/");
  const fileName = parts[parts.length - 1] ?? "";
  const baseName = fileName.replace(/\.[^.]+$/, "");

  // Match a single-letter folder anywhere under photo-letters/, e.g. "C/C1.jpeg" or "C/neon/C1.jpeg"
  const folderMatch = parts
    .slice(0, -1)
    .find((segment) => /^[A-Z]$/i.test(segment));

  // Fallback to leading letter on filename, e.g. "C1.jpeg", "C17.jpg", "C_1.jpg", "C-1.jpg"
  const fileMatch = baseName.match(/^([A-Z])(?:[-_]?\d+|\b|[-_])/i);

  const rawLetter = folderMatch ?? fileMatch?.[1];
  const letter = rawLetter?.toUpperCase() as Letter | undefined;

  if (letter && letter in NEON_ASSET_REGISTRY) {
    NEON_ASSET_REGISTRY[letter].push(url);
  } else if (import.meta.env.DEV) {
    console.warn(`⚠️ Unmatched photo-letter asset skipped: ${path}`);
  }
});
