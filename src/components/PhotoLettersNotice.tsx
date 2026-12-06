import React, { useMemo, useState } from "react";

export interface PhotoLetterItem {
  id: string;
  letter: string;
  variantLabel?: string;
  photoUrl?: string;
  price?: number;
}

interface PhotoLettersModalProps {
  isOpen: boolean;
  onClose: () => void;
  email?: string;
  pricePerPrint?: number;
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Loads all image files from every letter subfolder: src/photo-letters/A/* ... Z/*
const letterModules = import.meta.glob(
  "../photo-letters/*/*.{png,PNG,jpg,JPG,jpeg,JPEG,webp,WEBP}",
  {
    eager: true,
    import: "default",
  },
) as Record<string, string>;

function loadPhotoLettersFromSubfolders(
  pricePerPrint: number,
): PhotoLetterItem[] {
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();

  const parsed = Object.entries(letterModules)
    .map(([filePath, photoUrl]) => {
      if (!photoUrl || seenUrls.has(photoUrl)) return null;
      seenUrls.add(photoUrl);

      const parts = filePath.split("/");
      const rawFileName =
        parts
          .pop()
          ?.replace(/\.[^.]+$/, "")
          .trim() ?? "";
      const parentFolder = parts.pop()?.trim().toUpperCase() ?? "";

      const letter = /^[A-Z]$/.test(parentFolder)
        ? parentFolder
        : rawFileName.charAt(0).toUpperCase();

      if (!/^[A-Z]$/.test(letter) || !rawFileName) return null;

      const normalizedId = rawFileName.toUpperCase();
      let uniqueId = normalizedId;
      let counter = 2;
      while (seenIds.has(uniqueId)) {
        uniqueId = `${normalizedId}-${counter}`;
        counter += 1;
      }
      seenIds.add(uniqueId);

      const suffix = normalizedId.startsWith(letter)
        ? normalizedId.slice(letter.length).replace(/^[-_\s]+/, "")
        : normalizedId;

      return {
        letter,
        id: uniqueId,
        variantLabel: suffix ? `#${suffix}` : uniqueId,
        photoUrl,
        price: pricePerPrint,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) =>
      a.letter === b.letter
        ? a.id.localeCompare(b.id, undefined, { numeric: true })
        : a.letter.localeCompare(b.letter),
    );

  return parsed.map((entry): PhotoLetterItem => entry);
}

export const PhotoLettersModal: React.FC<PhotoLettersModalProps> = ({
  isOpen,
  onClose,
  email = "photoletters@yahoo.com",
  pricePerPrint = 5,
}) => {
  const [wordInput, setWordInput] = useState<string>("");
  const [wordVariantIndices, setWordVariantIndices] = useState<
    Record<number, number>
  >({});
  const [activeLetter, setActiveLetter] = useState<string>("ALL");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [shippingName, setShippingName] = useState<string>("");
  const [shippingAddress, setShippingAddress] = useState<string>("");
  const [copiedOrder, setCopiedOrder] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const items: PhotoLetterItem[] = useMemo(() => {
    const fromFolders = loadPhotoLettersFromSubfolders(pricePerPrint);
    if (fromFolders.length > 0) return fromFolders;

    return ALPHABET.map((letter) => ({
      id: `${letter}-1`,
      letter,
      variantLabel: "#1",
      price: pricePerPrint,
    }));
  }, [pricePerPrint]);

  const itemsByLetter = useMemo(() => {
    const grouped: Record<string, PhotoLetterItem[]> = {};
    for (const letter of ALPHABET) {
      grouped[letter] = [];
    }
    for (const item of items) {
      const upper = item.letter.toUpperCase();
      if (!grouped[upper]) grouped[upper] = [];
      grouped[upper].push(item);
    }
    return grouped;
  }, [items]);

  const spelledCharacters = useMemo(
    () =>
      wordInput
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
        .slice(0, 14)
        .split(""),
    [wordInput],
  );

  const spelledWordTiles = useMemo(() => {
    return spelledCharacters.map((char, idx) => {
      const variants = itemsByLetter[char] ?? [];
      const selectedIdx =
        variants.length > 0
          ? (wordVariantIndices[idx] ?? 0) % variants.length
          : 0;
      const chosenItem = variants[selectedIdx] ?? {
        id: `${char}-1`,
        letter: char,
        variantLabel: "#1",
        price: pricePerPrint,
      };
      return {
        position: idx,
        char,
        variantsCount: variants.length,
        item: chosenItem,
      };
    });
  }, [spelledCharacters, itemsByLetter, wordVariantIndices, pricePerPrint]);

  const visibleGalleryItems = useMemo(() => {
    if (activeLetter === "ALL") return items;
    return itemsByLetter[activeLetter] ?? [];
  }, [activeLetter, items, itemsByLetter]);

  const selectedLines = useMemo(() => {
    return items
      .filter((item) => (quantities[item.id] ?? 0) > 0)
      .map((item) => {
        const qty = quantities[item.id];
        const unitPrice = item.price ?? pricePerPrint;
        return {
          ...item,
          qty,
          unitPrice,
          lineTotal: qty * unitPrice,
          label: `${qty}× Letter ${item.letter} (${item.id})`,
        };
      });
  }, [items, quantities, pricePerPrint]);

  const totalPrints = useMemo(
    () => selectedLines.reduce((sum, line) => sum + line.qty, 0),
    [selectedLines],
  );

  const estimatedSubtotal = useMemo(
    () => selectedLines.reduce((sum, line) => sum + line.lineTotal, 0),
    [selectedLines],
  );

  const isShippingComplete =
    shippingName.trim().length > 0 && shippingAddress.trim().length > 0;
  const canSubmitOrder = totalPrints > 0 && isShippingComplete;

  const orderSummaryText = useMemo(() => {
    const cleanWord = spelledCharacters.join("");
    const nameLine = `Shipping Name: ${shippingName.trim() || "[Required]"}`;
    const addressLine = `Shipping Address: ${
      shippingAddress.trim() || "[Required]"
    }`;

    if (selectedLines.length === 0) {
      return [
        "Hello PhotoLetters,",
        "",
        "I would like to order physical 4×6 photo prints.",
        cleanWord ? `Word I am spelling: ${cleanWord}` : "",
        "Payment: Venmo is the accepted payment.",
        "",
        nameLine,
        addressLine,
      ]
        .filter(Boolean)
        .join("\n");
    }

    return [
      "Hello PhotoLetters,",
      "",
      "I would like to order the following physical 4×6 photo prints:",
      ...selectedLines.map(
        (line) => `- ${line.label} — $${line.lineTotal.toFixed(2)}`,
      ),
      cleanWord ? `\nSpelled Word Reference: ${cleanWord}` : "",
      "",
      `Total Prints: ${totalPrints}`,
      `Print total: $${estimatedSubtotal.toFixed(2)} (shipping/tax included)`,
      "Payment: Venmo is the accepted payment.",
      "",
      nameLine,
      addressLine,
    ]
      .filter(Boolean)
      .join("\n");
  }, [
    selectedLines,
    totalPrints,
    estimatedSubtotal,
    spelledCharacters,
    shippingName,
    shippingAddress,
  ]);

  const mailtoHref = useMemo(() => {
    const subject =
      totalPrints > 0
        ? `PhotoLetters 4×6 Print Order (${totalPrints} ${
            totalPrints === 1 ? "print" : "prints"
          })`
        : "PhotoLetters 4×6 Print Inquiry";
    return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
      subject,
    )}&body=${encodeURIComponent(orderSummaryText)}`;
  }, [email, totalPrints, orderSummaryText]);

  if (!isOpen) return null;

  const incrementQty = (id: string) => {
    setQuantities((prev) => ({
      ...prev,
      [id]: (prev[id] ?? 0) + 1,
    }));
  };

  const decrementQty = (id: string) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) - 1);
      const updated = { ...prev };
      if (next === 0) {
        delete updated[id];
      } else {
        updated[id] = next;
      }
      return updated;
    });
  };

  const handleCycleWordTile = (position: number, char: string) => {
    setActiveLetter(char);
    setWordVariantIndices((prev) => ({
      ...prev,
      [position]: (prev[position] ?? 0) + 1,
    }));
  };

  const handleAddSpelledWordToOrder = () => {
    if (spelledWordTiles.length === 0) return;
    setQuantities((prev) => {
      const next = { ...prev };
      for (const tile of spelledWordTiles) {
        next[tile.item.id] = (next[tile.item.id] ?? 0) + 1;
      }
      return next;
    });
  };

  const clearSelection = () => {
    setQuantities({});
  };

  const copyToClipboard = async (text: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  };

  const handleCopyOrder = async () => {
    try {
      await copyToClipboard(orderSummaryText);
      setCopiedOrder(true);
      setTimeout(() => setCopiedOrder(false), 2200);
    } catch {
      setCopiedOrder(false);
    }
  };

  const handleCopyEmail = async () => {
    try {
      await copyToClipboard(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      setCopiedEmail(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] px-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="photoletters-modal-title"
    >
      <div
        className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-slate-900 border border-amber-400/50 p-5 shadow-2xl text-slate-100 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-center space-y-1">
          <h3
            id="photoletters-modal-title"
            className="text-xl font-extrabold text-amber-300"
          >
            PhotoLetter 4×6 Prints
          </h3>
          <p className="text-sm leading-relaxed text-slate-200">
            Physical{" "}
            <span className="font-semibold text-amber-300">
              4×6 photo prints
            </span>{" "}
            (${pricePerPrint} each, shipping/tax included). Venmo is the
            accepted payment.
          </p>
          <p className="text-xs font-semibold text-amber-300">
            Spell a word or tap a letter below.
          </p>
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-amber-500/35 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="spell-word-input"
              className="text-sm font-extrabold text-amber-300"
            >
              Spell Your Word
            </label>
            {wordInput && (
              <button
                type="button"
                onClick={() => {
                  setWordInput("");
                  setWordVariantIndices({});
                }}
                className="text-xs font-bold text-slate-300 hover:text-white cursor-pointer touch-manipulation"
              >
                Clear Word
              </button>
            )}
          </div>

          <input
            id="spell-word-input"
            type="text"
            value={wordInput}
            onChange={(e) => setWordInput(e.target.value)}
            placeholder="Type a word (e.g. LOVE)"
            maxLength={14}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-base font-extrabold tracking-widest uppercase text-white placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal"
          />

          {spelledWordTiles.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {spelledWordTiles.map((tile) => (
                  <button
                    key={`${tile.position}-${tile.char}`}
                    type="button"
                    onClick={() =>
                      handleCycleWordTile(tile.position, tile.char)
                    }
                    onContextMenu={(e) => e.preventDefault()}
                    className="relative shrink-0 w-14 aspect-[3/4] rounded-lg overflow-hidden border-2 border-amber-400/80 bg-slate-800 flex items-center justify-center cursor-pointer touch-manipulation select-none"
                    title={
                      tile.variantsCount > 1
                        ? "Tap to switch photo variant"
                        : `Letter ${tile.char}`
                    }
                  >
                    {tile.item.photoUrl ? (
                      <>
                        <img
                          src={tile.item.photoUrl}
                          alt={`${tile.char} photo letter ${tile.item.id}`}
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none select-none"
                          style={{ WebkitTouchCallout: "none" }}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center -rotate-30 text-[8px] font-black uppercase text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] whitespace-nowrap"
                        >
                          © PhotoLetters
                        </span>
                      </>
                    ) : (
                      <span className="text-xl font-black text-amber-300">
                        {tile.char}
                      </span>
                    )}

                    <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-black/80 text-[10px] font-extrabold text-amber-300">
                      {tile.item.id}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-300">
                  Tap any tile to filter or cycle photo variants
                </span>
                <button
                  type="button"
                  onClick={handleAddSpelledWordToOrder}
                  className="shrink-0 px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer touch-manipulation"
                >
                  + Add All {spelledWordTiles.length} Prints
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-200">
              Browse by Letter
            </span>
            <span className="text-xs text-slate-300">
              {activeLetter === "ALL"
                ? `Showing all (${items.length})`
                : `Letter ${activeLetter} (${visibleGalleryItems.length})`}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveLetter("ALL")}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer touch-manipulation ${
                activeLetter === "ALL"
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-700"
              }`}
            >
              All
            </button>
            {ALPHABET.map((letter) => {
              const countForLetter = itemsByLetter[letter]?.length ?? 0;
              const isSelected = activeLetter === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => setActiveLetter(letter)}
                  className={`w-8 h-8 rounded-lg text-xs font-extrabold transition cursor-pointer touch-manipulation ${
                    isSelected
                      ? "bg-amber-400 text-slate-950"
                      : countForLetter > 0
                        ? "bg-slate-800 text-slate-100 hover:bg-slate-700 border border-slate-700"
                        : "bg-slate-900 text-slate-500 border border-slate-800"
                  }`}
                >
                  {letter}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {visibleGalleryItems.map((item) => {
            const count = quantities[item.id] ?? 0;
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-1.5 flex flex-col items-center gap-1.5 transition ${
                  count > 0
                    ? "bg-amber-950/60 border-amber-400 ring-2 ring-amber-400/40"
                    : "bg-slate-950/80 border-slate-700/80"
                }`}
              >
                <button
                  type="button"
                  onClick={() => incrementQty(item.id)}
                  onContextMenu={(e) => e.preventDefault()}
                  className="relative w-full aspect-[3/4] rounded-lg overflow-hidden bg-slate-800 flex items-center justify-center cursor-pointer touch-manipulation select-none"
                  aria-label={`Add ${item.id} 4×6 print`}
                >
                  {item.photoUrl ? (
                    <>
                      <img
                        src={item.photoUrl}
                        alt={`${item.letter} letter photography ${item.id}`}
                        draggable={false}
                        loading="eager"
                        decoding="async"
                        className="w-full h-full object-cover pointer-events-none select-none"
                        style={{ WebkitTouchCallout: "none" }}
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
                      >
                        <span className="-rotate-30 text-[10px] font-black tracking-widest uppercase text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] whitespace-nowrap">
                          © PhotoLetters
                        </span>
                      </div>
                    </>
                  ) : (
                    <span className="text-2xl font-black text-amber-300">
                      {item.letter}
                    </span>
                  )}

                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-xs font-extrabold text-amber-300">
                    {item.id}
                  </span>
                </button>

                {count > 0 ? (
                  <div className="w-full flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => decrementQty(item.id)}
                      className="w-7 h-7 rounded-md bg-slate-800 hover:bg-slate-700 text-sm font-extrabold text-white cursor-pointer touch-manipulation"
                      aria-label={`Decrease quantity for ${item.id}`}
                    >
                      −
                    </button>
                    <span className="text-sm font-extrabold text-amber-300">
                      ×{count}
                    </span>
                    <button
                      type="button"
                      onClick={() => incrementQty(item.id)}
                      className="w-7 h-7 rounded-md bg-amber-400 hover:bg-amber-300 text-sm font-extrabold text-slate-950 cursor-pointer touch-manipulation"
                      aria-label={`Increase quantity for ${item.id}`}
                    >
                      +
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => incrementQty(item.id)}
                    className="w-full py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer touch-manipulation"
                  >
                    + Add
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-slate-700 p-3.5 space-y-3 text-left">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-amber-300">
              Order Summary ({totalPrints}{" "}
              {totalPrints === 1 ? "print" : "prints"})
            </span>
            {totalPrints > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                className="text-xs font-bold text-amber-300 hover:underline cursor-pointer touch-manipulation"
              >
                Clear
              </button>
            )}
          </div>

          {selectedLines.length === 0 ? (
            <p className="text-sm text-slate-300">
              No prints added yet. Spell a word above or tap any photo to add
              it.
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {selectedLines.map((line) => (
                  <span
                    key={line.id}
                    className="px-2 py-1 rounded-md bg-slate-800 text-xs font-bold text-slate-100"
                  >
                    {line.qty}× {line.id}
                  </span>
                ))}
              </div>
              <p className="text-sm font-bold text-slate-200 pt-1">
                Total: ${estimatedSubtotal.toFixed(2)} shipping/tax included
              </p>
              <p className="text-xs text-slate-300">
                Venmo is the accepted payment.
              </p>
            </div>
          )}

          {totalPrints > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div>
                <label
                  htmlFor="shipping-name-input"
                  className="block text-xs font-bold text-slate-200 mb-1"
                >
                  Shipping Name *
                </label>
                <input
                  id="shipping-name-input"
                  type="text"
                  value={shippingName}
                  onChange={(e) => setShippingName(e.target.value)}
                  placeholder="Full Name"
                  autoComplete="name"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white placeholder:text-slate-400"
                />
              </div>

              <div>
                <label
                  htmlFor="shipping-address-input"
                  className="block text-xs font-bold text-slate-200 mb-1"
                >
                  Shipping Address *
                </label>
                <textarea
                  id="shipping-address-input"
                  rows={2}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Street Address, City, State, ZIP"
                  autoComplete="street-address"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white placeholder:text-slate-400 resize-none"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          {canSubmitOrder ? (
            <a
              href={mailtoHref}
              className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold text-center transition touch-manipulation"
            >
              {`Email Order (${totalPrints} ${
                totalPrints === 1 ? "Print" : "Prints"
              })`}
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="w-full py-3 px-4 rounded-xl bg-slate-800 text-slate-400 border border-slate-700 text-sm font-extrabold text-center cursor-not-allowed"
            >
              {totalPrints === 0
                ? "Select Prints to Order"
                : "Enter Name & Shipping Address to Email Order"}
            </button>
          )}

          <p className="text-xs leading-relaxed text-slate-300 text-center">
            If your mail app doesn&apos;t open automatically, use the Copy
            buttons below to paste your order into any email app.
          </p>

          <button
            type="button"
            onClick={handleCopyOrder}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm font-bold text-slate-100 active:scale-95 transition touch-manipulation cursor-pointer"
          >
            {copiedOrder ? "✓ Copied Order Summary!" : "Copy Order Summary"}
          </button>

          <button
            type="button"
            onClick={handleCopyEmail}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-sm font-semibold text-slate-200 active:scale-95 transition touch-manipulation cursor-pointer"
          >
            {copiedEmail ? `✓ Copied ${email}!` : `Copy (${email})`}
          </button>
        </div>

        <p className="text-sm leading-relaxed text-slate-300 text-center">
          All letter card photographs are the property and © of{" "}
          <span className="font-semibold text-amber-300">PhotoLetters</span>.
          Physical 4×6 prints only; reproduction or duplication is prohibited.
        </p>

        <div className="text-center">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-bold text-slate-200 hover:text-white py-1.5 px-5 touch-manipulation cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
