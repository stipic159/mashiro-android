<template>
  <q-page class="scroll-page search-page">
    <q-scroll-area class="scroll-page-area" :visible="false">
      <div class="scroll-page-inner search-page-inner">
        <div class="h1">Поиск</div>

        <div class="suggest-wrap q-mt-lg">
          <div class="field">
            <Icon name="mingcute:search-2-line" :size="16" class="faint" />
            <input
              v-model="text"
              type="text"
              spellcheck="false"
              placeholder="Треки, артисты, альбомы"
              @keyup.enter="submit"
              @keydown.esc="closeSuggest"
              @focus="suggestOpen = true"
              @blur="closeSuggestSoon"
            />
            <button
              v-if="text"
              class="icon-btn xs"
              type="button"
              title="Очистить"
              @click="clearQuery"
            >
              <Icon name="mingcute:close-line" :size="13" />
            </button>
          </div>

          <div v-if="suggestOpen && suggestions.length" class="suggest-list">
            <button
              v-for="hint in suggestions"
              :key="hint"
              class="suggest-item"
              type="button"
              @mousedown.prevent="pick(hint)"
            >
              <Icon name="mingcute:search-2-line" :size="14" class="faint" />
              <span class="ellipsis">{{ hint }}</span>
            </button>
          </div>
        </div>

        <template v-if="quick.length && !lines.length">
          <div class="h2 q-mt-md">На телефоне и в коллекции</div>
          <button v-for="(track,index) in quick" :key="track.id" class="quick-match" @click="player.playQueue(quick,index)">
            <Icon :name="track.id.startsWith('local:') ? 'mingcute:download-2-line' : 'mingcute:play-fill'" />
            <span class="col ellipsis">{{ track.artists.map(a=>a.name).join(', ') }} · {{ track.title }}</span>
          </button>
        </template>
        <button v-if="validLine(text)" class="btn-solid q-mt-md" @click="searchLyrics">
          <Icon name="mingcute:music-line" /> Найти по словам песни
        </button>
        <div v-if="lineMessage" class="q-mt-md">{{ lineMessage }}</div>
        <div v-for="row in lines" :key="row.artist + row.title" class="q-mt-lg">
          <div class="dim t-13">{{ row.source }} · {{ row.fragment }}</div>
          <TrackRow v-if="row.track" :track="row.track" :index="0" @play="player.playQueue([row.track])" />
          <div v-else class="q-mt-sm">
            {{ row.artist }} — {{ row.title }}
            <small>{{ row.status === 'loading' ? 'Ищу запись…' : 'Запись недоступна' }}</small>
          </div>
        </div>

        <div v-if="loading" class="q-mt-xl">
          <q-spinner size="24px" color="primary" />
        </div>

        <template v-else-if="result">
          <template v-if="result.artists.length">
            <div class="h2 q-mt-xl q-mb-md">Артисты</div>
            <div class="row no-wrap overflow-auto q-gutter-md q-pb-sm hide-scrollbar" style="max-width: 100%; -webkit-overflow-scrolling: touch;">
              <div v-for="a in result.artists" :key="a.id" class="col-auto" style="flex: 0 0 auto;">
                <div
                  class="card text-center"
                  style="width: 132px"
                  @click="router.push(`/artist/${a.id}`)"
                >
                  <div class="cover round" style="width: 100%; aspect-ratio: 1">
                    <img
                      v-if="avatarOf(a)"
                      loading="lazy"
                      decoding="async"
                      :src="avatarOf(a) ?? undefined"
                    />
                    <Icon v-else name="mingcute:user-2-line" :size="24" class="faint" />
                  </div>
                  <div class="t-13 w-500 ellipsis q-mt-sm">{{ a.name }}</div>
                </div>
              </div>
            </div>
          </template>

          <template v-if="genius.ready && genius.people.length">
            <div class="h2 q-mt-xl q-mb-md">Авторы и продюсеры</div>
            <div class="row no-wrap overflow-auto q-gutter-md q-pb-sm hide-scrollbar" style="max-width: 100%; -webkit-overflow-scrolling: touch;">
              <div v-for="p in genius.people" :key="p.id" class="col-auto" style="flex: 0 0 auto;">
                <div
                  class="card text-center"
                  style="width: 132px"
                  @click="openPerson(p.id)"
                >
                  <div class="cover round" style="width: 100%; aspect-ratio: 1">
                    <img
                      v-if="p.image"
                      loading="lazy"
                      decoding="async"
                      :src="p.image"
                    />
                    <Icon v-else name="mingcute:user-2-line" :size="24" class="faint" />
                  </div>
                  <div class="t-13 w-500 ellipsis q-mt-sm">{{ p.name }}</div>
                  <div class="faint t-11">
                    {{ p.verified ? "genius · ✓" : "genius" }}
                  </div>
                </div>
              </div>
            </div>
          </template>

          <template v-if="result.albums.length">
            <div class="h2 q-mt-xl q-mb-md">Альбомы</div>
            <div class="row no-wrap overflow-auto q-gutter-md q-pb-sm hide-scrollbar" style="max-width: 100%; -webkit-overflow-scrolling: touch;">
              <div v-for="al in result.albums" :key="al.id" class="col-auto" style="flex: 0 0 auto;">
                <div
                  class="card"
                  style="width: 150px"
                  @click="router.push(`/album/${al.id}`)"
                >
                  <div class="cover" style="width: 100%; aspect-ratio: 1">
                    <img
                      loading="lazy"
                      decoding="async"
                      v-if="al.cover_url"
                      :src="al.cover_url"
                    />
                    <Icon v-else name="mingcute:album-line" :size="24" class="faint" />
                  </div>
                  <div class="t-13 w-500 ellipsis q-mt-sm">{{ al.title }}</div>
                  <div class="faint t-11">{{ al.year || "" }}</div>
                </div>
              </div>
            </div>
          </template>

          <template v-if="result.tracks.length">
            <div class="h2 q-mt-xl q-mb-sm">Треки</div>
            <LazyTracks v-slot="{ item, index }" :items="result.tracks">
              <TrackRow :track="item" :index="index" @play="playFrom(index)" />
            </LazyTracks>
          </template>

          <div
            v-if="
              !result.tracks.length &&
              !result.artists.length &&
              !result.albums.length
            "
            class="dim t-13 q-mt-xl"
          >
            Ничего не нашлось
          </div>
        </template>
      </div>
    </q-scroll-area>
  </q-page>
</template>

<script setup lang="ts">
import { matchTracks } from "@/lib/quickSearch";
import { readCache } from "@/lib/cache";
import { audioFolders, folderTracks, fromFile } from "@/lib/localMusic";
import type { Track, Playlist } from "@/api/types";
import { useUiStore } from "@/stores/ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import LazyTracks from "@/components/LazyTracks.vue";
import TrackRow from "@/components/TrackRow.vue";
import { api } from "@/api/client";
import type { Artist, SearchResult } from "@/api/types";
import { cachedAvatar, fetchAvatars } from "@/lib/artistAvatar";
import { usePlayerStore } from "@/stores/player/index";
import { useGeniusStore } from "@/stores/genius";

const route = useRoute();
const router = useRouter();
import { validLine, resolveLines, type LineResult } from "@/lib/lyricSearch";

const player = usePlayerStore();
const lines = ref<LineResult[]>([]);
const lineMessage = ref("");
let generation = 0;
async function searchLyrics() {
  const request = ++generation;
  const current = () => generation === request;
  closeSuggest();
  result.value = null;
  lines.value = [];
  loading.value = true;
  lineMessage.value = "";
  try {
    const hits = await api.searchLine(text.value.trim());
    if (!current()) return;
    lines.value = hits.map(hit => ({ ...hit, track: null, status: "loading" }));
    if (!hits.length) lineMessage.value = "Совпадений в текстах нет";
    loading.value = false;
    await resolveLines(lines.value, api.search, current);
  } catch {
    if (current()) lineMessage.value = "Не удалось выполнить поиск по тексту";
  } finally {
    if (current()) loading.value = false;
  }
}
function resetLines() {
  generation++;
  lines.value = [];
  lineMessage.value = "";
  loading.value = false;
}
onBeforeUnmount(resetLines);
const genius = useGeniusStore();

const text = ref("");
const ui = useUiStore();
const localTracks = ref<Track[]>([]);
const cachedTracks = [
  ...(readCache<Track[]>("liked.tracks") || []),
  ...(readCache<Playlist[]>("home.playlists") || []).flatMap(pl => readCache<Track[]>("playlist." + pl.kind) || []),
];
const quick = computed(() => {
  if (!text.value.trim()) return [];
  return matchTracks([...localTracks.value, ...player.queue, ...cachedTracks], text.value, 8);
});
onMounted(async () => {
  const files = await api.localLibrary(ui.settings.downloadDir).catch(() => []);
  localTracks.value = files.map(fromFile);
  const linked = await audioFolders().then(folderTracks).catch(() => []);
  localTracks.value.push(...linked);
});
const result = ref<SearchResult | null>(null);
const loading = ref(false);
const avatars = ref<Record<string, string | null>>({});

function avatarOf(artist: Artist): string | null {
  return artist.cover_url || avatars.value[artist.id] || null;
}

async function loadAvatars(artists: Artist[]) {
  const missing = artists.filter((a) => !a.cover_url);
  if (!missing.length) return;
  const next: Record<string, string | null> = { ...avatars.value };
  for (const artist of missing) {
    const cached = cachedAvatar(artist.id);
    if (cached) next[artist.id] = cached;
  }
  avatars.value = next;
  const loaded = await fetchAvatars(missing.map((a) => a.id));
  avatars.value = { ...avatars.value, ...loaded };
}

function playFrom(i: number) {
  const tracks = result.value?.tracks || [];
  if (tracks.length)
    void player.playQueue(tracks, i, {
      source: { type: "search" },
    });
}

const suggestions = ref<string[]>([]);
const suggestOpen = ref(false);
let suggestTimer: ReturnType<typeof setTimeout> | undefined;
let blurTimer: ReturnType<typeof setTimeout> | undefined;

function closeSuggest() {
  suggestOpen.value = false;
}

function closeSuggestSoon() {
  blurTimer = setTimeout(closeSuggest, 120);
}

function clearQuery() {
  text.value = "";
  suggestions.value = [];
  result.value = null;
}

function pick(hint: string) {
  clearTimeout(blurTimer);
  text.value = hint;
  suggestions.value = [];
  suggestOpen.value = false;
  void run();
}

function submit() {
  suggestions.value = [];
  suggestOpen.value = false;
  void run();
}

watch(text, (value) => {
  resetLines();
  result.value = null;
  clearTimeout(suggestTimer);
  const q = value.trim();
  if (!navigator.onLine || q.length < 2) {
    suggestions.value = [];
    return;
  }
  suggestTimer = setTimeout(() => {
    void api
      .searchSuggest(q)
      .then((list) => {
        if (q !== text.value.trim()) return;
        suggestions.value = list.filter(
          (hint) => hint.toLowerCase() !== q.toLowerCase(),
        );
      })
      .catch(() => {
        suggestions.value = [];
      });
  }, 220);
}, { flush: "sync" });

async function run() {
  resetLines();
  const request = generation;
  const q = text.value.trim();
  if (!q) return;
  if (!navigator.onLine) {
    result.value = null;
    lineMessage.value = quick.value.length ? "" : "Нет совпадений на телефоне. Для поиска в каталоге нужен интернет.";
    return;
  }
  loading.value = true;
  if (genius.ready) void genius.searchPeople(q);
  const found = await api.search(q).catch(() => null);
  if (!found && generation === request) lineMessage.value = "Не удалось загрузить каталог. Повторите поиск позже.";
  if (generation !== request) return;
  result.value = found;
  loading.value = false;
  void loadAvatars(result.value?.artists ?? []);
}

function openPerson(id: number) {
  void router.push({ name: "genius-artist", params: { id: String(id) } });
}

watch(
  () => route.query.q,
  (q) => {
    if (typeof q === "string" && q) {
      text.value = q;
      void run();
    }
  },
);

onMounted(() => {
  const q = route.query.q;
  if (typeof q === "string" && q) {
    text.value = q;
    void run();
  }
});
onBeforeUnmount(() => {
  clearTimeout(suggestTimer);
  clearTimeout(blurTimer);
});
</script>

<style scoped>
.search-page {
  max-width: 100vw;
  overflow-x: hidden;
}

.search-page-inner {
  max-width: 100vw;
  overflow-x: hidden;
  box-sizing: border-box;
}

.hide-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.hide-scrollbar::-webkit-scrollbar {
  display: none;
}
</style>

<style scoped>
.quick-match { display:flex; align-items:center; gap:12px; padding:12px 0; background:none; border:0; color:inherit; width:100%; text-align:left; }
.quick-match span { min-width:0; }
</style>
