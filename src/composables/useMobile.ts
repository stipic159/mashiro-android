import { computed, ref } from "vue";
import { Platform } from "quasar";
import { triggerHaptic as triggerHapticNative, haptic, type HapticType } from "./useHaptic";

const width = ref(typeof window !== "undefined" ? window.innerWidth : 1024);

function onResize() {
  width.value = window.innerWidth;
}

if (typeof window !== "undefined") {
  window.addEventListener("resize", onResize, { passive: true });
}

export function vibrateTick(durationMsOrType: number | HapticType = 15) {
  if (typeof durationMsOrType === "string") {
    triggerHapticNative(durationMsOrType);
    return;
  }
  if (durationMsOrType <= 10) {
    triggerHapticNative("tick");
  } else if (durationMsOrType <= 20) {
    triggerHapticNative("tap");
  } else if (durationMsOrType <= 30) {
    triggerHapticNative("medium");
  } else {
    triggerHapticNative("heavy");
  }
}

export function useMobile() {
  const isMobile = computed(() => {
    return width.value <= 768 || Boolean(Platform.is.mobile) || Boolean(Platform.is.android);
  });

  const isTablet = computed(() => {
    return width.value > 768 && width.value <= 1024;
  });

  const triggerHaptic = (durationMsOrType: number | HapticType = 15) => {
    vibrateTick(durationMsOrType);
  };

  return {
    isMobile,
    isTablet,
    triggerHaptic,
    haptic,
  };
}
