<template>
  <nav class="mobile-bottom-nav">
    <div
      v-for="tab in tabs"
      :key="tab.to"
      class="nav-tab"
      :aria-label="tab.label"
      :class="{ active: currentPath === tab.to }"
      @click="navigate(tab.to)"
    >
      <div class="nav-icon-wrap">
        <Icon
          :name="currentPath === tab.to ? tab.activeIcon : tab.icon"
          :size="22"
        />
      </div>
      <span v-if="ui.settings.showTabLabels" class="nav-label">{{ tab.label }}</span>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useMobile } from "@/composables/useMobile";

import { shortcuts } from "@/stores/ui/defaults";
import { useUiStore } from "@/stores/ui";
const ui = useUiStore();
const route = useRoute();
const router = useRouter();
const { triggerHaptic } = useMobile();

const currentPath = computed(() => {
  if (ui.settings.shortcuts.includes(route.path)) return route.path;
  if (route.path === "/local" || route.path.startsWith("/playlists")) return "/playlists";
  if (route.path.startsWith("/artist") || route.path.startsWith("/album")) return "/playlists";
  return route.path;
});

const tabs = computed(() => [
  { to: "/", label: "Главная", icon: "mingcute:home-4-line", activeIcon: "mingcute:home-4-fill" },
  ...ui.settings.shortcuts.flatMap(path => {
    const item = shortcuts.find(([to]) => to === path);
    if (!item) return [];
    return [{ to: path, label: item[1], icon: "mingcute:" + item[2] + "-line", activeIcon: "mingcute:" + item[2] + "-fill" }];
  }),
  { to: "/settings", label: "Настройки", icon: "mingcute:settings-3-line", activeIcon: "mingcute:settings-3-fill" },
]);

function navigate(to: string) {
  triggerHaptic(12);
  if (route.path !== to) {
    router.push(to);
  }
}
</script>

<style scoped>
.mobile-bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: calc(56px + env(safe-area-inset-bottom, 0px));
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: var(--bg-surface-glass, rgba(14, 14, 16, 0.94));
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-top: 1px solid var(--line, rgba(255, 255, 255, 0.08));
  display: flex;
  align-items: center;
  justify-content: space-around;
  z-index: 1000;
  transform: translateZ(0);
  contain: paint layout;
  user-select: none;
  -webkit-user-select: none;
}

.nav-tab {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 52px;
  color: var(--text-dim, rgba(255, 255, 255, 0.55));
  cursor: pointer;
  transition: color 0.18s ease, transform 0.12s ease;
  position: relative;
}

.nav-tab:active {
  transform: scale(0.92);
}

.nav-tab.active {
  color: var(--accent, #ffffff);
}

.nav-icon-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 24px;
}

.nav-label {
  max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
}
</style>
