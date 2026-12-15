/**
 * Install-prompt store for the PWA.
 *
 * Chromium-based browsers fire `beforeinstallprompt` when the app can be installed. The event is
 * kept here and shown through a button; calling `prompt()` on it must happen from a user gesture.
 * Browsers that never fire the event (Safari, Firefox) keep the button hidden.
 *
 * The listeners are registered at module load so an early event is not lost before hydration.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event: Event) => {
    // Stop the browser's own mini-banner; the header button asks for the install instead.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    notify();
  });
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Snapshot for useSyncExternalStore. Returns the captured event, or null when none is waiting. */
export function getInstallPrompt(): BeforeInstallPromptEvent | null {
  return deferredPrompt;
}

export type InstallPromptResult = "accepted" | "dismissed" | "unavailable";

/**
 * Shows the browser's install dialog. A captured event can be prompted once, so it is cleared
 * before the dialog opens. Returns "unavailable" when no prompt is waiting.
 */
export async function showInstallPrompt(): Promise<InstallPromptResult> {
  const event = deferredPrompt;
  if (!event) return "unavailable";

  deferredPrompt = null;
  notify();

  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome === "accepted" ? "accepted" : "dismissed";
  } catch {
    return "dismissed";
  }
}
