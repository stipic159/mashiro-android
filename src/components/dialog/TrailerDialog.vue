<template>
  <q-dialog v-model="open" position="bottom" class="trailer-dialog">
    <div
      class="flex flex-col w-full max-w-[600px] max-h-[85vh] rounded-t-[20px] sm:rounded-[20px] bg-[var(--surface)] border border-[color:var(--line)] overflow-hidden shadow-2xl"
    >
      <!-- Mobile drag handle -->
      <div class="flex items-center justify-center pt-2 sm:hidden">
        <div class="w-10 h-1 rounded-full bg-[color:var(--line)]" />
      </div>

      <!-- Header -->
      <div class="flex items-center gap-[14px] pt-[14px] pr-[18px] pb-[14px] pl-[20px]">
        <div
          class="relative flex-none w-[56px] h-[56px] rounded-[12px] bg-[var(--surface-2)] overflow-hidden shadow-sm"
        >
          <img
            v-if="trailerDialog.cover"
            :src="trailerDialog.cover"
            class="block w-full h-full object-cover rounded-[12px]"
            alt=""
          />
          <Icon
            v-else
            name="mingcute:music-2-line"
            :size="24"
            class="absolute inset-0 m-auto text-[color:var(--fg-faint)]"
          />
          <div
            class="absolute -right-[6px] -bottom-[6px] flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[color:var(--line)] bg-[var(--surface-2)] text-[color:var(--fg-dim)]"
          >
            <Icon name="mingcute:volume-line" :size="13" />
          </div>
        </div>

        <div class="flex-1 min-w-0">
          <div class="text-[17px] font-bold leading-[1.2] truncate">
            {{ trailerDialog.heading }}
          </div>
          <div
            v-if="trailerDialog.subtitle"
            class="mt-[2px] text-[13px] text-[color:var(--fg-dim)] truncate"
          >
            {{ trailerDialog.subtitle }}
          </div>
        </div>

        <button
          class="flex h-[32px] w-[32px] flex-none items-center justify-center rounded-full border-0 bg-[var(--surface-2)] text-[color:var(--fg-dim)] cursor-pointer transition-colors hover:bg-[var(--hover)] hover:text-[color:var(--fg)] active:scale-95"
          type="button"
          title="Закрыть"
          @click="open = false"
        >
          <Icon name="mingcute:close-line" :size="18" />
        </button>
      </div>

      <!-- Track List -->
      <div class="flex-auto min-h-0 overflow-y-auto px-[12px] pb-[4px]">
        <div v-if="loading" class="flex items-center justify-center py-[46px]">
          <q-spinner size="28px" color="primary" />
        </div>

        <div
          v-else-if="error"
          class="px-[12px] py-[34px] text-center text-[13.5px] leading-[1.5] text-[color:var(--fg-dim)]"
        >
          {{ error }}
        </div>

        <div v-else class="flex flex-col gap-[2px]">
          <div
            v-for="(track, index) in trailers"
            :key="track.id"
            class="group flex items-center gap-[12px] rounded-[10px] px-[8px] py-[7px] cursor-pointer select-none transition-colors hover:bg-[var(--hover)] active:scale-[0.99]"
            :class="{ 'bg-[var(--hover)]': isCurrent(index) }"
            @click="playAt(index)"
          >
            <!-- Track Cover / Play Icon -->
            <div
              class="relative flex-none w-[44px] h-[44px] rounded-[8px] overflow-hidden bg-[var(--surface-2)]"
            >
              <img
                v-if="track.cover_url"
                :src="track.cover_url"
                class="block h-full w-full object-cover"
                loading="lazy"
                alt=""
              />
              <Icon
                v-else
                name="mingcute:music-2-line"
                :size="18"
                class="absolute inset-0 m-auto text-[color:var(--fg-faint)]"
              />
              <div
                class="absolute inset-0 flex items-center justify-center bg-[rgba(0,0,0,0.45)] transition-opacity duration-[100ms]"
                :class="
                  isCurrent(index)
                    ? 'opacity-[1]'
                    : 'opacity-[0] group-hover:opacity-[1]'
                "
              >
                <Icon
                  :name="
                    isCurrent(index) && player.isPlaying
                      ? 'mingcute:pause-fill'
                      : 'mingcute:play-fill'
                  "
                  :size="18"
                  class="text-white"
                />
              </div>
            </div>

            <!-- Meta -->
            <div class="flex-1 min-w-0">
              <div class="text-[14px] font-medium leading-[1.25] truncate">
                <TrackTitle :track="track" />
              </div>
              <div
                class="mt-[2px] text-[12px] leading-[1.25] text-[color:var(--fg-dim)] truncate"
              >
                <ArtistsLine :artists="track.artists" :limit="2" />
              </div>
            </div>

            <!-- Like button -->
            <button
              class="flex h-[32px] w-[32px] flex-none items-center justify-center rounded-full border-0 bg-transparent cursor-pointer text-[color:var(--fg-faint)] transition-colors hover:bg-[var(--hover)] hover:text-[color:var(--fg)] active:scale-95"
              :class="{ '!text-[color:var(--accent)]': liked(track.id) }"
              type="button"
              :title="liked(track.id) ? 'Убрать из «Мне нравится»' : 'Нравится'"
              @click.stop="library.toggleLike(track)"
            >
              <Icon
                :name="liked(track.id) ? 'mingcute:heart-fill' : 'mingcute:heart-line'"
                :size="18"
              />
            </button>

            <!-- Duration -->
            <div
              class="w-[42px] flex-none text-right text-[12px] text-[color:var(--fg-faint)] tabular-nums"
            >
              {{ formatDuration(track.preview_duration_ms ?? track.duration_ms) }}
            </div>

            <TrackMenu :context-menu="true" :track="track" />
          </div>
        </div>
      </div>

      <!-- Footer button -->
      <div class="flex items-center px-[20px] pt-[12px] pb-[calc(16px+env(safe-area-inset-bottom))]">
        <button
          class="inline-flex w-full h-[42px] items-center justify-center gap-[8px] rounded-[12px] border-0 bg-[var(--accent)] px-[18px] text-[14px] font-semibold text-white cursor-pointer select-none transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none"
          type="button"
          :disabled="!trailerDialog.playFull || !trailers.length"
          @click="playFull"
        >
          <Icon name="mingcute:play-fill" :size="16" />
          <span>Слушать полностью</span>
        </button>
      </div>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "@/api/client";
import type { Trailer } from "@/api/types";
import ArtistsLine from "@/components/ArtistsLine.vue";
import TrackMenu from "@/components/TrackMenu.vue";
import TrackTitle from "@/components/common/TrackTitle.vue";
import { trailerDialog } from "@/lib/dialogs";
import { formatDuration } from "@/lib/format";
import { useLibraryStore } from "@/stores/library";
import { usePlayerStore } from "@/stores/player/index";

const open = computed({
  get: () => trailerDialog.open,
  set: (value: boolean) => {
    if (!value && trailerDialog.open) player.stopPreview();
    trailerDialog.open = value;
  },
});

const player = usePlayerStore();
const library = useLibraryStore();

const trailer = ref<Trailer | null>(null);
const loading = ref(false);
const error = ref("");
let seq = 0;

const trailers = computed(() => trailer.value?.tracks ?? []);

async function load() {
  const ticket = ++seq;
  trailer.value = null;
  error.value = "";
  loading.value = true;
  try {
    const found = await api.trailer(
      trailerDialog.kind,
      trailerDialog.id,
      trailerDialog.uid,
    );
    if (ticket !== seq) return;
    if (!found.tracks.length) {
      error.value = "Трейлер не найден";
      return;
    }
    trailer.value = found;
    if (!trailerDialog.open) return;
    await start(0);
  } catch (e) {
    if (ticket !== seq) return;
    error.value =
      e instanceof Error ? e.message : "Не удалось получить трейлер";
  } finally {
    if (ticket === seq) loading.value = false;
  }
}

watch(
  () => [trailerDialog.open, trailerDialog.id] as const,
  ([isOpen]) => {
    if (isOpen) void load();
  },
);

function liked(id: string): boolean {
  return library.liked(id);
}

function isCurrent(index: number): boolean {
  return (
    player.previewMode &&
    Boolean(player.current) &&
    player.current?.id === trailers.value[index]?.id
  );
}

async function start(index: number) {
  if (!trailer.value) return;
  if (isCurrent(index)) {
    await player.toggle();
    return;
  }
  await player.playQueue(trailer.value.tracks, index, { preview: true });
}

function playAt(index: number) {
  void start(index).catch(() => undefined);
}

function playFull() {
  const action = trailerDialog.playFull;
  player.stopPreview({ restore: false });
  trailerDialog.open = false;
  if (action) void action();
}
</script>

<style scoped>
.trailer-dialog :deep(.q-dialog__inner--bottom) {
  padding: 0 !important;
}
</style>
