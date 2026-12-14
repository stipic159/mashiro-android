<template>
  <q-page class="wave-page">
    <div class="wave-scroll">
      <div class="wave-content">
        <header class="wave-hero" :style="heroColors">
          <div class="wave-hero-art">
            <img
              v-if="coverUrl"
              :src="coverUrl"
              alt=""
              loading="lazy"
              decoding="async"
            />
            <Icon v-else name="mingcute:wave-line" :size="26" class="faint" />
            <TrackMenu
              v-if="player.current"
              :context-menu="true"
              :track="player.current"
            />
          </div>

          <div class="wave-hero-body">
            <span class="wave-hero-eyebrow">{{ stationTitle }}</span>
            <h1>{{ hasCurrent ? currentTitle : "Моя волна" }}</h1>
            <p v-if="hasCurrent" class="wave-hero-sub">
              <ArtistsLine
                :artists="player.current?.artists ?? []"
                :limit="3"
              />
            </p>
            <p v-else class="wave-hero-sub">{{ heroSubtitle }}</p>

            <div class="wave-hero-row">
              <button type="button" class="wave-play" @click="onPrimary">
                <q-spinner v-if="player.loading" size="15px" />
                <Icon v-else :name="primaryIcon" :size="16" />
                <span>{{ primaryLabel }}</span>
              </button>

              <template v-if="hasCurrent">
                <button
                  type="button"
                  class="wave-ic"
                  title="Нравится"
                  @click="onLike"
                >
                  <Icon name="mingcute:heart-line" :size="16" />
                </button>
                <button
                  type="button"
                  class="wave-ic"
                  title="Не нравится"
                  @click="onDislike"
                >
                  <Icon name="mingcute:heart-crack-line" :size="16" />
                </button>
                <button
                  type="button"
                  class="wave-ic"
                  title="Следующий"
                  @click="onNext"
                >
                  <Icon name="mingcute:fast-forward-fill" :size="16" />
                </button>
              </template>
            </div>
          </div>
        </header>

        <p v-if="errorText" class="wave-notice">
          {{ errorText }}
          <button type="button" @click="refresh">Обновить</button>
        </p>

        <div class="wave-stations">
          <button
            v-show="canScrollLeft"
            type="button"
            class="wave-stations-arrow left"
            aria-label="Прокрутить влево"
            @click="scrollStations(-1)"
          >
            <Icon name="mingcute:left-line" :size="15" />
          </button>

          <nav
            ref="chipsEl"
            class="wave-chips"
            :class="{
              dragging,
              'edge-left': canScrollLeft,
              'edge-right': canScrollRight,
            }"
            @pointerdown="onDragStart"
            @wheel="onChipsWheel"
            @scroll="updateEdges"
          >
            <button
              v-for="item in stations"
              :key="item.id"
              type="button"
              class="wave-chip"
              :class="{ on: isActiveStation(item) }"
              @click="onChipClick(item)"
            >
              {{ item.name }}
            </button>
          </nav>

          <button
            v-show="canScrollRight"
            type="button"
            class="wave-stations-arrow right"
            aria-label="Прокрутить вправо"
            @click="scrollStations(1)"
          >
            <Icon name="mingcute:right-line" :size="15" />
          </button>
        </div>

        <section v-if="settingsGroups.length" class="wave-settings">
          <div
            v-for="group in settingsGroups"
            :key="group.key"
            class="wave-settings-row"
          >
            <span class="wave-settings-label">{{ group.label }}</span>
            <div class="settings-choice">
              <button
                v-for="option in group.options"
                :key="option.value"
                type="button"
                :class="{ on: group.current === option.value }"
                :disabled="applying"
                @click="applySetting(group.key, option.value)"
              >
                {{ option.name }}
              </button>
            </div>
          </div>
        </section>

        <section v-if="queueWindow.length" class="wave-list">
          <h3>Очередь</h3>
          <div
            v-for="item in queueWindow"
            :key="`${item.track.id}-${item.index}`"
            class="wave-item"
            :class="{
              'is-current': item.index === player.index,
              'is-played': item.index < player.index,
            }"
            @click="jumpTo(item.index)"
          >
            <span class="wave-item-art">
              <img
                v-if="item.track.cover_url"
                :src="item.track.cover_url"
                alt=""
                loading="lazy"
                decoding="async"
              />
              <Icon v-else name="mingcute:music-line" :size="14" class="faint" />
            </span>
            <span class="wave-item-copy">
              <span class="wave-item-title">{{ item.track.title }}</span>
              <span class="wave-item-sub">
                <ArtistsLine :artists="item.track.artists" :limit="2" />
              </span>
            </span>
            <Icon
              v-if="item.index === player.index"
              :name="player.isPlaying ? 'mingcute:pause-fill' : 'mingcute:play-fill'"
              :size="13"
              class="wave-item-state"
            />
            <TrackMenu :context-menu="true" :track="item.track" />
          </div>
        </section>

        <p v-else-if="!hasCurrent" class="wave-empty">
          Запусти волну - подберём музыку под твоё настроение.
        </p>
        <p v-else-if="!queueWindow.length" class="wave-empty">
          Загрузка треков волны...
        </p>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { api } from "@/api/client";
import { Notify } from "quasar";
import type { StationInfo, Track, WheelItem } from "@/api/types";
import ArtistsLine from "@/components/ArtistsLine.vue";
import TrackMenu from "@/components/TrackMenu.vue";
import { readCache, swr } from "@/lib/cache";
import { usePlayerStore } from "@/stores/player/index";
import { haptic } from "@/composables/useHaptic";

const DEFAULT_STATION = "user:onyourwave";

function station(id: string, name: string): WheelItem {
  return {
    id,
    kind: "wave",
    name,
    description: null,
    cover_url: null,
    color: null,
    station: id,
    artists: [],
  };
}

const FALLBACK_STATIONS: WheelItem[] = [
  station(DEFAULT_STATION, "Моя волна"),
  station("personal:collection", "Коллекция"),
  station("mood:all", "По настроению"),
  station("genre:all", "По жанру"),
  station("activity:all", "Под занятие"),
];

const player = usePlayerStore();

const items = ref<WheelItem[]>([]);
const loadError = ref<string | null>(null);
const info = ref<StationInfo | null>(null);
const applying = ref(false);

type SettingKey = "moodEnergy" | "diversity" | "language";

function withOption(
  options: Array<{ value: string; name: string }> | undefined | null,
  extra: { value: string; name: string },
) {
  const arr = Array.isArray(options) ? options : [];
  if (arr.some((o) => o.value === extra.value)) return arr;
  return [...arr, extra];
}

const settingsGroups = computed(() => {
  const data = info.value;
  if (!data) return [];
  const moods = Array.isArray(data.moods) ? data.moods : [];
  const diversities = Array.isArray(data.diversities) ? data.diversities : [];
  const languages = withOption(data.languages, {
    value: "without-words",
    name: "Без слов",
  });

  const groups: Array<{
    key: SettingKey;
    label: string;
    current: string | null;
    options: Array<{
      value: string;
      name: string;
      serialized_seed?: string;
      unspecified?: boolean;
    }>;
  }> = [
    {
      key: "moodEnergy",
      label: "Настроение",
      current: player.waveSettings?.moodEnergy ?? data.mood_energy ?? null,
      options: moods,
    },
    {
      key: "diversity",
      label: "Разнообразие",
      current: player.waveSettings?.diversity ?? data.diversity ?? null,
      options: diversities,
    },
    {
      key: "language",
      label: "Язык",
      current: player.waveSettings?.language ?? data.language ?? null,
      options: languages,
    },
  ];
  return groups.filter((group) => Array.isArray(group.options) && group.options.length > 1);
});

async function loadInfo() {
  try {
    const data = await api.stationInfo(player.stationId ?? DEFAULT_STATION);
    info.value = data;
    if (data) {
      if (data.mood_energy && !player.waveSettings.moodEnergy) {
        player.waveSettings.moodEnergy = data.mood_energy;
      }
      if (data.diversity && !player.waveSettings.diversity) {
        player.waveSettings.diversity = data.diversity;
      }
      if (data.language && !player.waveSettings.language) {
        player.waveSettings.language = data.language;
      }
    }
  } catch {
    info.value = null;
  }
}

async function applySetting(key: SettingKey, value: string) {
  if (applying.value) return;
  haptic.tick();
  applying.value = true;
  try {
    const station = player.stationId ?? DEFAULT_STATION;
    const currentData = info.value;

    const meVal =
      key === "moodEnergy"
        ? value
        : (player.waveSettings.moodEnergy ?? currentData?.mood_energy ?? "all");
    const divVal =
      key === "diversity"
        ? value
        : (player.waveSettings.diversity ?? currentData?.diversity ?? "default");
    const langVal =
      key === "language"
        ? value
        : (player.waveSettings.language ?? currentData?.language ?? "any");

    // Optimistically update
    if (info.value) {
      if (key === "moodEnergy") info.value.mood_energy = value;
      else if (key === "diversity") info.value.diversity = value;
      else if (key === "language") info.value.language = value;
    }

    const seeds: string[] = [station];
    const findSeed = (groupKey: SettingKey, val: string) => {
      const group = settingsGroups.value.find((g) => g.key === groupKey);
      const opt = group?.options.find((o) => o.value === val);
      if (opt?.unspecified) return null;
      if (opt?.serialized_seed) return opt.serialized_seed;
      if (groupKey === "moodEnergy" && val !== "all") return `settingMoodEnergy:${val}`;
      if (groupKey === "diversity" && val !== "default") return `settingDiversity:${val}`;
      if (groupKey === "language" && val !== "any") return `settingLanguage:${val}`;
      return null;
    };

    const s1 = findSeed("moodEnergy", meVal);
    if (s1) seeds.push(s1);
    const s2 = findSeed("diversity", divVal);
    if (s2) seeds.push(s2);
    const s3 = findSeed("language", langVal);
    if (s3) seeds.push(s3);

    await player.updateWaveFilters({
      station,
      moodEnergy: meVal,
      diversity: divVal,
      language: langVal,
      seeds,
    });
  } catch {
    Notify.create({ message: "Не удалось обновить настройки волны" });
  } finally {
    applying.value = false;
  }
}

const stations = computed(() => {
  const wheel = items.value.filter((item) => item?.kind === "wave");
  const list = wheel.length ? wheel : FALLBACK_STATIONS;
  const base = list.some((item) => stationIdOf(item) === DEFAULT_STATION)
    ? list
    : [FALLBACK_STATIONS[0] as WheelItem, ...list];

  const currentSt = player.stationId;
  if (
    currentSt &&
    currentSt !== DEFAULT_STATION &&
    !base.some((item) => stationIdOf(item) === currentSt)
  ) {
    const contextualChip: WheelItem = {
      id: currentSt,
      kind: "wave",
      name: player.stationName || "Контекстная волна",
      description: null,
      cover_url: null,
      color: null,
      station: currentSt,
      artists: [],
    };
    return [contextualChip, ...base];
  }

  return base;
});

const hasCurrent = computed(() => Boolean(player.current));
const stationTitle = computed(() => player.stationName || "Моя волна");
const errorText = computed(() => player.waveError || loadError.value);

const currentTitle = computed(() => player.current?.title ?? "");
import { artworkPalette } from "@/lib/artworkPalette";
import { useUiStore } from "@/stores/ui";
import { watch as watchArtwork } from "vue";
const appearance = useUiStore();
const coverUrl = computed(() => player.current?.cover_url ?? null);
const heroColors = ref<Record<string,string>>({});
watchArtwork(() => appearance.settings.waveArtwork && coverUrl.value, async (url, _, cleanup) => {
  let stale = false;
  cleanup(() => { stale = true; });
  if (!url) { heroColors.value = {}; return; }
  const [a,b,c] = await artworkPalette(url);
  if (!stale) heroColors.value = { backgroundImage: "linear-gradient(120deg," + a + "55," + b + "33," + c + "11)" };
}, { immediate: true });

const heroSubtitle = computed(() =>
  hasCurrent.value
    ? "Бесконечный поток, который подстраивается под тебя"
    : "Выбери станцию или просто нажми «Запустить»",
);

const primaryIcon = computed(() =>
  hasCurrent.value && player.isPlaying ? "mingcute:pause-fill" : "mingcute:play-fill",
);

const primaryLabel = computed(() => {
  if (!hasCurrent.value) return "Запустить";
  return player.isPlaying ? "Пауза" : "Продолжить";
});

const queueWindow = computed(() => {
  const queue = player.queue ?? [];
  const idx = player.index;
  const start = Math.max(0, idx - 10);
  const end = Math.min(queue.length, idx + 13);
  const out: Array<{ track: Track; index: number }> = [];
  for (let i = start; i < end; i++) {
    const track = queue[i];
    if (track) out.push({ track, index: i });
  }
  return out;
});

function stationIdOf(item: WheelItem | undefined): string {
  if (!item) return DEFAULT_STATION;
  return item.station || item.id || DEFAULT_STATION;
}

function isActiveStation(item: WheelItem): boolean {
  return stationIdOf(item) === (player.stationId ?? DEFAULT_STATION);
}

function onPrimary() {
  haptic.tap();
  if (!hasCurrent.value) void player.startWave();
  else player.toggle();
}

function onLike() {
  haptic.like();
  void player.like();
}

function onDislike() {
  haptic.dislike();
  void player.dislike();
}

function onNext() {
  haptic.tap();
  void player.next(false);
}

function playStation(item: WheelItem) {
  haptic.tick();
  void player.startWave(stationIdOf(item), item.name);
}

const chipsEl = ref<HTMLElement | null>(null);
const dragging = ref(false);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);

let activePointer: number | null = null;
let startX = 0;
let startScroll = 0;
let travelled = 0;
let lastX = 0;
let lastAt = 0;
let velocity = 0;
let glideFrame = 0;

function updateEdges() {
  const el = chipsEl.value;
  if (!el) return;
  const max = el.scrollWidth - el.clientWidth;
  canScrollLeft.value = el.scrollLeft > 4;
  canScrollRight.value = max > 4 && el.scrollLeft < max - 4;
}

function stopGlide() {
  if (glideFrame) cancelAnimationFrame(glideFrame);
  glideFrame = 0;
}

function glide() {
  const el = chipsEl.value;
  if (!el) return stopGlide();
  velocity *= 0.93;
  if (Math.abs(velocity) < 0.2) return stopGlide();
  el.scrollLeft -= velocity;
  updateEdges();
  glideFrame = requestAnimationFrame(glide);
}

function onDragMove(event: PointerEvent) {
  const el = chipsEl.value;
  if (!el || event.pointerId !== activePointer) return;
  const shift = event.clientX - startX;
  if (!dragging.value && Math.abs(shift) > 4) dragging.value = true;
  if (!dragging.value) return;
  travelled = Math.abs(shift);
  el.scrollLeft = startScroll - shift;
  const elapsed = event.timeStamp - lastAt;
  if (elapsed > 0) velocity = ((event.clientX - lastX) / elapsed) * 16;
  lastX = event.clientX;
  lastAt = event.timeStamp;
  updateEdges();
}

function onDragEnd(event: PointerEvent) {
  if (activePointer !== null && event.pointerId !== activePointer) return;
  window.removeEventListener("pointermove", onDragMove);
  window.removeEventListener("pointerup", onDragEnd);
  window.removeEventListener("pointercancel", onDragEnd);
  activePointer = null;
  if (dragging.value && Math.abs(velocity) > 0.6) glide();
  window.setTimeout(() => {
    dragging.value = false;
    travelled = 0;
  }, 0);
  updateEdges();
}

function onDragStart(event: PointerEvent) {
  const el = chipsEl.value;
  if (!el || event.button !== 0) return;
  if (el.scrollWidth <= el.clientWidth) return;
  stopGlide();
  activePointer = event.pointerId;
  startX = event.clientX;
  lastX = event.clientX;
  lastAt = event.timeStamp;
  startScroll = el.scrollLeft;
  travelled = 0;
  velocity = 0;
  window.addEventListener("pointermove", onDragMove);
  window.addEventListener("pointerup", onDragEnd);
  window.addEventListener("pointercancel", onDragEnd);
}

function onChipClick(item: WheelItem) {
  if (travelled > 6) return;
  playStation(item);
}

function onChipsWheel(event: WheelEvent) {
  const el = chipsEl.value;
  if (!el || el.scrollWidth <= el.clientWidth) return;
  const shift =
    Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.deltaY;
  if (!shift) return;
  event.preventDefault();
  stopGlide();
  el.scrollLeft += shift;
  updateEdges();
}

function scrollStations(direction: number) {
  const el = chipsEl.value;
  if (!el) return;
  stopGlide();
  el.scrollBy({
    left: direction * Math.max(180, el.clientWidth * 0.8),
    behavior: "smooth",
  });
  window.setTimeout(updateEdges, 340);
}

function jumpTo(index: number) {
  const queue = player.queue ?? [];
  if (index < 0 || index >= queue.length) return;
  haptic.tick();
  player.index = index;
  void player.loadCurrent();
}

async function load() {
  const cached = readCache<WheelItem[]>("wave.wheel");
  if (cached?.length) items.value = cached;
  await swr<WheelItem[]>("wave.wheel", () => api.wheel(), {
    onData: (data) => {
      if (Array.isArray(data)) items.value = data;
      loadError.value = null;
    },
    onError: () => {
      if (!items.value.length) {
        loadError.value = "Не удалось загрузить список станций";
      }
    },
  });
}

function refresh() {
  loadError.value = null;
  void load();
}

let chipsResize: ResizeObserver | null = null;

watch(stations, () => {
  void nextTick(updateEdges);
});

watch(
  () => player.stationId,
  () => {
    void loadInfo();
  },
);

onMounted(() => {
  void loadInfo();
  void load();

  void nextTick(() => {
    updateEdges();
    const el = chipsEl.value;
    if (el && typeof ResizeObserver !== "undefined") {
      chipsResize = new ResizeObserver(updateEdges);
      chipsResize.observe(el);
    }
  });
  window.addEventListener("resize", updateEdges);
});

onBeforeUnmount(() => {
  stopGlide();
  chipsResize?.disconnect();
  chipsResize = null;
  window.removeEventListener("resize", updateEdges);
  window.removeEventListener("pointermove", onDragMove);
  window.removeEventListener("pointerup", onDragEnd);
  window.removeEventListener("pointercancel", onDragEnd);
});
</script>
