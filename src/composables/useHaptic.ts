import { invoke } from "@tauri-apps/api/core";
import { useUiStore } from "@/stores/ui";

export type HapticType =
  | "tick"
  | "selection"
  | "clock"
  | "light"
  | "tap"
  | "medium"
  | "heavy"
  | "long_press"
  | "confirm"
  | "success"
  | "like"
  | "reject"
  | "error"
  | "dislike"
  | "gesture";

let lastTickTime = 0;
const TICK_THROTTLE_MS = 35;

function isTauriEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as any).__TAURI_INTERNALS__ ||
    (window as any).__TAURI__ ||
    (window as any).__TAURI_METADATA__
  );
}

function fallbackWebVibrate(type: HapticType): void {
  try {
    if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
    switch (type) {
      case "tick":
      case "selection":
      case "clock":
        navigator.vibrate(8);
        break;
      case "medium":
        navigator.vibrate(22);
        break;
      case "heavy":
      case "long_press":
        navigator.vibrate(40);
        break;
      case "confirm":
      case "success":
      case "like":
        navigator.vibrate([15, 30, 25]);
        break;
      case "reject":
      case "error":
      case "dislike":
        navigator.vibrate([30, 30, 15]);
        break;
      case "gesture":
        navigator.vibrate(12);
        break;
      default:
        navigator.vibrate(15);
        break;
    }
  } catch {
    // Ignore web vibration permission/unsupported errors
  }
}

/**
 * Triggers native haptic feedback on Android or fallback vibration in browser.
 */
export function triggerHaptic(type: HapticType = "light"): void {
  try {
    const ui = useUiStore();
    if (ui.settings.hapticFeedback === false) {
      return;
    }
  } catch {
    // If store is accessed before pinia is ready, proceed with haptic
  }

  // Throttle rapid ticks (e.g. during seekbar scrubbing)
  if (type === "tick" || type === "clock" || type === "selection") {
    const now = Date.now();
    if (now - lastTickTime < TICK_THROTTLE_MS) {
      return;
    }
    lastTickTime = now;
  }

  if (isTauriEnvironment()) {
    invoke("media_haptic", { payload: { type } }).catch(() => {
      fallbackWebVibrate(type);
    });
  } else {
    fallbackWebVibrate(type);
  }
}

export const haptic = {
  tick: () => triggerHaptic("tick"),
  tap: () => triggerHaptic("tap"),
  light: () => triggerHaptic("light"),
  medium: () => triggerHaptic("medium"),
  heavy: () => triggerHaptic("heavy"),
  longPress: () => triggerHaptic("long_press"),
  like: () => triggerHaptic("like"),
  confirm: () => triggerHaptic("confirm"),
  dislike: () => triggerHaptic("dislike"),
  reject: () => triggerHaptic("reject"),
  gesture: () => triggerHaptic("gesture"),
  trigger: triggerHaptic,
};

export function useHaptic() {
  return {
    haptic,
    triggerHaptic,
  };
}
