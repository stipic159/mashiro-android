<template>
  <section id="settings-layout" class="settings-group">
    <div class="settings-group-head">
      <h2>Интерфейс</h2>
      <p>Размеры применяются ко всему приложению, включая меню и панели.</p>
    </div>

    <h3>Панели телефона</h3>
    <label class="setting-row">Заголовок
      <input class="field" maxlength="18" :value="ui.settings.headerTitle" @change="ui.set('headerTitle', ($event.target as HTMLInputElement).value.trim())" />
    </label>
    <label class="setting-row">Шрифт приложения
      <select class="field" :value="ui.settings.appFont" @change="ui.set('appFont', ($event.target as HTMLSelectElement).value)">
        <option value="">По умолчанию</option><option value="system-ui">Системный</option>
        <option value="sans-serif-condensed">Узкий</option><option value="serif">С засечками</option>
        <option value="monospace">Моноширинный</option>
      </select>
    </label>
    <div class="mobile-slots">
      <label v-for="(slot,index) in ui.settings.shortcuts" :key="index">
        Кнопка {{ index + 2 }}
        <select :value="slot" @change="changeSlot(index, ($event.target as HTMLSelectElement).value)">
          <option v-for="[path,label] in shortcuts" :key="path" :value="path">{{ label }}</option>
        </select>
      </label>
    </div>
    <SettingToggle v-for="[key,label] in toggles" description="" :key="key" :label="label"
      :model-value="ui.settings[key]" @update:model-value="ui.set(key,$event)" />
    <h3>Разделы главной</h3>
    <div v-for="(key,i) in ui.settings.homeOrder" :key="key" class="block-editor">
      <q-checkbox :aria-label="homeBlocks[key]" :model-value="!ui.settings.homeHidden.includes(key)"
        @update:model-value="ui.set('homeHidden', $event ? ui.settings.homeHidden.filter(k => k !== key) : [...ui.settings.homeHidden,key])" />
      <input :value="ui.settings.homeLabels[key]" :placeholder="homeBlocks[key]" maxlength="36" :aria-label="homeBlocks[key]"
        @change="ui.set('homeLabels',{ ...ui.settings.homeLabels, [key]: ($event.target as HTMLInputElement).value.trim() })" />
      <button class="icon-btn" :disabled="i === 0" aria-label="Выше" @click="moveBlock(i,-1)">↑</button>
      <button class="icon-btn" :disabled="i === ui.settings.homeOrder.length-1" aria-label="Ниже" @click="moveBlock(i,1)">↓</button>
    </div>
    <SettingSlider
      v-for="item in visibleSliders"
      :key="item.key"
      :label="item.label"
      :description="item.description"
      :model-value="ui.settings[item.key]"
      :min="item.min"
      :max="item.max"
      :step="item.step"
      :suffix="item.suffix"
      @update:model-value="ui.set(item.key, $event)"
    />

    <div class="setting-row">
      <div class="setting-copy">
        <b>Плотность списков</b><span>Высота строк с треками.</span>
      </div>
      <div class="settings-choice">
        <button
          v-for="option in densities"
          :key="option.value"
          :class="{ on: ui.settings.density === option.value }"
          @click="ui.set('density', option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <div class="setting-row">
      <div class="setting-copy">
        <b>Форма обложек</b
        ><span>Отдельно от общего скругления интерфейса.</span>
      </div>
      <div class="settings-choice">
        <button
          v-for="option in coverStyles"
          :key="option.value"
          :class="{ on: ui.settings.coverStyle === option.value }"
          @click="ui.set('coverStyle', option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import SettingSlider from "@/components/settings/SettingSlider.vue";
import { useMobile } from "@/composables/useMobile";
import type { CoverStyle, Density } from "@/stores/ui/index";
import { useUiStore } from "@/stores/ui/index";

import { homeBlocks, shortcuts } from "@/stores/ui/defaults";
import SettingToggle from "@/components/settings/SettingToggle.vue";
const ui = useUiStore();
const toggles = [
  ["showTabLabels","Подписи нижней панели"], ["showPlayerArtwork","Обложка в мини-плеере"],
  ["miniTime","Время в мини-плеере"], ["miniPrevious","Предыдущий трек вместо лайка"],
  ["waveArtwork","Цвета обложки в «Моей волне»"],
] as const;
function changeSlot(index: number, path: string) {
  const tabs = [...ui.settings.shortcuts];
  const old = tabs.indexOf(path);
  if (old >= 0) tabs[old] = tabs[index];
  tabs[index] = path;
  ui.set("shortcuts", tabs);
}
function moveBlock(index: number, delta: number) {
  const order = [...ui.settings.homeOrder];
  order.splice(index + delta, 0, ...order.splice(index, 1));
  ui.set("homeOrder", order);
}
const { isMobile } = useMobile();

type SliderKey =
  | "textScale"
  | "radius"
  | "pagePadding"
  | "cardSize"
  | "sidebarWidth"
  | "searchWidth";

const sliders: Array<{
  key: SliderKey;
  label: string;
  description: string;
  min: number;
  max: number;
  step: number;
  suffix: string;
}> = [
  {
    key: "textScale",
    label: "Масштаб текста",
    description: "Текст в навигации, меню, плеере и на страницах.",
    min: 85,
    max: 125,
    step: 1,
    suffix: "%",
  },
  {
    key: "radius",
    label: "Скругление",
    description: "Карточки, меню, кнопки, поля и переключатели.",
    min: 0,
    max: 24,
    step: 1,
    suffix: " px",
  },
  {
    key: "pagePadding",
    label: "Отступы страниц",
    description: "Расстояние между содержимым и краями окна.",
    min: 16,
    max: 64,
    step: 2,
    suffix: " px",
  },
  {
    key: "cardSize",
    label: "Размер карточек",
    description: "Обложки на главной странице и в подборках.",
    min: 120,
    max: 210,
    step: 2,
    suffix: " px",
  },
  {
    key: "sidebarWidth",
    label: "Ширина боковой панели",
    description: "Навигация и список плейлистов.",
    min: 200,
    max: 320,
    step: 2,
    suffix: " px",
  },
  {
    key: "searchWidth",
    label: "Ширина поиска",
    description: "Поисковая строка в верхней панели.",
    min: 240,
    max: 540,
    step: 10,
    suffix: " px",
  },
];

const visibleSliders = computed(() =>
  sliders.filter(
    (item) =>
      !isMobile.value ||
      (item.key !== "sidebarWidth" && item.key !== "searchWidth"),
  ),
);

const densities: Array<{ value: Density; label: string }> = [
  { value: "compact", label: "Плотно" },
  { value: "comfortable", label: "Обычно" },
  { value: "spacious", label: "Свободно" },
];

const coverStyles: Array<{ value: CoverStyle; label: string }> = [
  { value: "square", label: "Строго" },
  { value: "soft", label: "Мягко" },
  { value: "rounded", label: "Круглее" },
];
</script>

<style scoped>
h3 { font-size: 17px; line-height: 1.25; font-weight: 650; margin: 20px 0 12px; }
.mobile-slots { display:grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap:6px; margin:14px 0; font-size:12px; }
.mobile-slots select, .block-editor input { border:0; color:inherit; background:#80808022; border-radius:10px; height:42px; padding:6px; width:100%; min-width:0; }
.block-editor { display:flex; align-items:center; gap:4px; margin:8px 0; }
.block-editor button { min-width:36px; font-size:20px; }
.block-editor button:disabled { opacity:.25; }
</style>
