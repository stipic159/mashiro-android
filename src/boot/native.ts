import { defineBoot } from "#q-app/wrappers";
import { invoke } from "@tauri-apps/api/core";
import { onBackButtonPress } from "@tauri-apps/api/app";
import { usePlayerStore } from "@/stores/player";
import { Notify } from "quasar";

function isEditable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.closest) return false;
  return Boolean(el.closest("input, textarea, [contenteditable='true']"));
}

let lastBackPressTime = 0;
let lastExitConfirmTime = 0;

export async function handleBackNavigation(router: any): Promise<boolean> {
  const now = Date.now();
  if (now - lastBackPressTime < 180) {
    return true; // Debounce
  }
  lastBackPressTime = now;

  // 1. Check if any Quasar dialog / bottom-sheet is open
  const openDialog = document.querySelector(".q-dialog:not(.q-dialog--hidden)");
  if (openDialog) {
    const escEvent = new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(escEvent);
    return true;
  }

  // 2. Check if MobileFullscreenPlayer is open
  const player = usePlayerStore();
  if (player.fullscreen) {
    const fsEvent = new CustomEvent("mashiro-fs-back", { cancelable: true });
    window.dispatchEvent(fsEvent);
    if (fsEvent.defaultPrevented) {
      return true; // MobileFullscreenPlayer returned to cover or closed menu
    }
    player.fullscreen = false;
    return true;
  }

  // 3. Router navigation (if not on root page)
  const currentPath = router?.currentRoute?.value?.path ?? "/";
  if (currentPath !== "/" && (currentPath !== "/local" || window.history.state?.back)) {
    router.back();
    return true;
  }

  // 4. Keep the playback service alive when leaving the root page
  if (now - lastExitConfirmTime < 2000) {
    try {
      await invoke("move_to_background");
    } catch {}
    return true;
  }
  lastExitConfirmTime = now;
  Notify.create({
    message: "Нажмите назад ещё раз, чтобы свернуть Mashiro",
    timeout: 1800,
    position: "bottom",
  });
  return true;
}

export default defineBoot(({ router }) => {
  // Bind Tauri official back button listener
  try {
    void onBackButtonPress(async () => {
      await handleBackNavigation(router);
    });
  } catch (err) {
    console.warn("[boot/native] onBackButtonPress bind error:", err);
  }

  // Also bind custom DOM event fallback
  window.addEventListener("android-back-pressed", () => {
    void handleBackNavigation(router);
  });

  document.addEventListener(
    "contextmenu",
    (event) => {
      if (isEditable(event.target)) return;
      event.preventDefault();
    },
    { capture: true },
  );

  document.addEventListener("dragstart", (event) => {
    const el = event.target as HTMLElement | null;
    if (el && el.tagName === "IMG") event.preventDefault();
  });

  // Ensure window scroll stays at 0, preventing mobile viewport shifts/pans
  const resetScroll = () => {
    if (window.scrollX !== 0 || window.scrollY !== 0) {
      window.scrollTo(0, 0);
    }
  };

  document.addEventListener("focusout", (e) => {
    if (isEditable(e.target)) {
      requestAnimationFrame(resetScroll);
      setTimeout(resetScroll, 100);
      setTimeout(resetScroll, 300);
    }
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      requestAnimationFrame(resetScroll);
    });
  }
});
