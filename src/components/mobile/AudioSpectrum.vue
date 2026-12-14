<template>
  <div class="spectrum" aria-hidden="true">
    <i v-for="(level, i) in levels" :key="i" :style="{transform: 'scaleY(' + Math.max(.07,level/100) + ')'}" />
  </div>
</template>
<script setup lang="ts">
import { shallowRef, onMounted, onUnmounted } from "vue";
import { invoke } from "@tauri-apps/api/core";
const levels = shallowRef<number[]>([]);
const motion = matchMedia("(prefers-reduced-motion: reduce)");
function update(event: Event) {
  levels.value = (event as CustomEvent<{ levels: number[] }>).detail.levels;
}
function toggle(enabled: boolean) {
  void invoke("media_spectrum", { enabled }).catch(() => undefined);
  if (!enabled) levels.value = [];
}
function visibility() { toggle(!document.hidden && !motion.matches); }
onMounted(() => {
  window.addEventListener("media-spectrum", update);
  document.addEventListener("visibilitychange", visibility);
  motion.addEventListener("change", visibility);
  visibility();
});
onUnmounted(() => {
  window.removeEventListener("media-spectrum", update);
  document.removeEventListener("visibilitychange", visibility);
  motion.removeEventListener("change", visibility);
  toggle(false);
});
</script>
<style scoped>
.spectrum { display:flex; align-items:center; gap:3px; height:22px; width:72%; align-self:center; z-index:2; pointer-events:none; }
.spectrum i { flex:1; height:100%; background:currentColor; opacity:.68; border-radius:4px; transition:transform 95ms linear; }
.spectrum:empty { display:none; }
</style>
