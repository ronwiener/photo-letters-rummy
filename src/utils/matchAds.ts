import { Capacitor } from "@capacitor/core";
import { AdMob, InterstitialAdPluginEvents } from "@capacitor-community/admob";

const FIRST_MATCH_DONE_KEY = "plww_has_completed_first_match_v1";

export function hasCompletedFirstMatch(): boolean {
  try {
    return localStorage.getItem(FIRST_MATCH_DONE_KEY) === "true";
  } catch {
    return false;
  }
}

export function markFirstMatchCompleted(): void {
  try {
    localStorage.setItem(FIRST_MATCH_DONE_KEY, "true");
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

let adGateInFlight = false;
let admobInitialized = false;
let isAdPrepared = false;
let preloadPromise: Promise<boolean> | null = null;

export async function ensureAdMobInitialized(
  initializeForTesting = false,
): Promise<void> {
  if (!Capacitor.isNativePlatform() || admobInitialized) return;

  await AdMob.initialize({
    initializeForTesting,
  });

  admobInitialized = true;
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${ms}ms`)),
          ms,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Quietly downloads the next interstitial into memory in the background.
 * Safe to call multiple times—if an ad is already loaded or loading, it no-ops.
 */
export async function preloadInterstitial(options: {
  adUnitId: string;
  isTesting?: boolean;
  prepareTimeoutMs?: number;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (typeof navigator !== "undefined" && !navigator.onLine) return false;
  if (isAdPrepared) return true;
  if (preloadPromise) return preloadPromise;

  const prepareTimeoutMs = options.prepareTimeoutMs ?? 6000;

  preloadPromise = (async () => {
    try {
      await ensureAdMobInitialized(options.isTesting ?? false);
      console.log("[AdGate] preloading interstitial in background...");
      await withTimeout(
        AdMob.prepareInterstitial({
          adId: options.adUnitId,
          isTesting: options.isTesting ?? false,
        }),
        prepareTimeoutMs,
        "preloadInterstitial",
      );
      isAdPrepared = true;
      console.log("[AdGate] preload ready");
      return true;
    } catch (err) {
      console.warn("[AdGate] preload failed/timed out:", err);
      isAdPrepared = false;
      return false;
    } finally {
      preloadPromise = null;
    }
  })();

  return preloadPromise;
}

export async function maybeShowInterstitialBeforeMatch(options: {
  adUnitId: string;
  isTesting?: boolean;
  prepareTimeoutMs?: number;
  dismissTimeoutMs?: number;
}): Promise<void> {
  const isFirstMatch = !hasCompletedFirstMatch();
  const isNative = Capacitor.isNativePlatform();
  const online = typeof navigator === "undefined" ? true : navigator.onLine;

  console.log("[AdGate]", {
    isFirstMatch,
    isNative,
    online,
    adGateInFlight,
    isAdPrepared,
    adUnitId: options.adUnitId,
    isTesting: options.isTesting ?? false,
  });

  if (isFirstMatch || !isNative || !online || adGateInFlight) {
    return;
  }

  adGateInFlight = true;
  const prepareTimeoutMs = options.prepareTimeoutMs ?? 3000;
  const dismissTimeoutMs = options.dismissTimeoutMs ?? 60000;
  const listeners: Array<{ remove: () => Promise<void> }> = [];

  try {
    // Use the preloaded ad if ready; otherwise await an in-flight preload or prepare now
    if (!isAdPrepared) {
      const ready = await preloadInterstitial({
        adUnitId: options.adUnitId,
        isTesting: options.isTesting,
        prepareTimeoutMs,
      });
      if (!ready) {
        console.log("[AdGate] skipping ad: not prepared in time");
        return;
      }
    }

    let settled = false;
    let resolveClosed!: (reason: string) => void;
    const closedOrFailed = new Promise<string>((resolve) => {
      resolveClosed = (reason: string) => {
        if (settled) return;
        settled = true;
        resolve(reason);
      };
    });

    listeners.push(
      await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => {
        console.log("[AdGate] event: Dismissed");
        resolveClosed("dismissed");
      }),
    );
    listeners.push(
      await AdMob.addListener(
        InterstitialAdPluginEvents.FailedToShow,
        (err) => {
          console.warn("[AdGate] FailedToShow:", err);
          resolveClosed("failed_to_show");
        },
      ),
    );

    // Mark consumed before showing so the next match can preload a fresh ad
    isAdPrepared = false;

    console.log("[AdGate] showing interstitial...");
    void AdMob.showInterstitial().catch((err) => {
      console.warn("[AdGate] showInterstitial rejected:", err);
      resolveClosed("show_rejected");
    });

    const reason = await withTimeout(
      closedOrFailed,
      dismissTimeoutMs,
      "waitForDismiss",
    );
    console.log("[AdGate] finished", { reason });
  } catch (err: unknown) {
    const errorObj = err as { message?: string; code?: string | number } | null;
    console.warn("[AdGate] ad flow error/timeout:", {
      message: errorObj?.message,
      code: errorObj?.code,
      raw: String(err),
    });
  } finally {
    await Promise.allSettled(listeners.map((h) => h.remove()));
    adGateInFlight = false;
    // Immediately queue up the next interstitial for the following match
    void preloadInterstitial({
      adUnitId: options.adUnitId,
      isTesting: options.isTesting,
    });
  }
}
