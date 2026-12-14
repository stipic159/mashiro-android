<template>
  <section id="settings-player" class="settings-group">
    <div class="settings-group-head">
      <h2>Плеер</h2>
      <p>Кнопки в полноэкранном плеере расположены слева направо. Стрелками можно поменять их местами.</p>
    </div>
    <div v-for="(id, index) in controls" :key="id" class="control-row">
      <Icon :name="meta(id).icon" :size="19" />
      <span class="col">{{ meta(id).label }}</span>
      <button class="icon-btn" :disabled="!index" aria-label="Левее" @click="move(index,-1)">←</button>
      <button class="icon-btn" :disabled="index === controls.length-1" aria-label="Правее" @click="move(index,1)">→</button>
      <q-checkbox :model-value="ui.playerZone(id) !== 'off'" :disable="id === 'play'"
        :aria-label="meta(id).label" @update:model-value="ui.setPlayerZone(id,$event ? 'center' : 'off')" />
    </div>

    <SettingToggle
      label="Визуализатор"
      description="Показывать спектр звука под обложкой во время воспроизведения."
      :model-value="ui.settings.playerVisualizer"
      @update:model-value="ui.set('playerVisualizer', $event)"
    />

    <SettingToggle
      label="Показывать тайминги"
      description="Текущее время и длительность по краям полосы прогресса."
      :model-value="ui.settings.playerShowTimes"
      @update:model-value="ui.set('playerShowTimes', $event)"
    />

    <div class="setting-row">
      <div class="setting-copy">
        <b>Сбросить раскладку кнопок</b>
        <span>Восстановить порядок и видимость кнопок плеера.</span>
      </div>
      <button
        class="settings-reset-button"
        type="button"
        @click="ui.resetPlayerButtons()"
      >
        Сбросить
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import SettingToggle from "@/components/settings/SettingToggle.vue";
import { useUiStore } from "@/stores/ui/index";

import { computed } from "vue";
import { playerButtonCatalog, type PlayerButtonId } from "@/stores/ui/playerButtons";
const ui = useUiStore();
const controls = computed(() => ui.settings.playerOrder.filter(id =>
  ["prev", "next", "shuffle", "repeat", "play"].includes(id)));
function meta(id: PlayerButtonId) {
  return playerButtonCatalog.find(item => item.id === id)!;
}
function move(index: number, step: number) {
  const order = [...ui.settings.playerOrder];
  const a = order.indexOf(controls.value[index]);
  const b = order.indexOf(controls.value[index + step]);
  [order[a],order[b]] = [order[b],order[a]];
  ui.set("playerOrder",order);
}
</script>
<style scoped>
.control-row { display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid var(--line); }
.control-row button { min-width:34px; min-height:40px; font-size:19px; }
.control-row button:disabled { opacity:.25; }
</style>
