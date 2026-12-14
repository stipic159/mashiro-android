<template>
  <q-page class="home-page">
    <q-scroll-area class="home-scroll">
      <div class="home-content" style="display: flex; flex-direction: column">
        <div class="h1">{{ greeting }}</div>

        <div class="home-actions">
          <button class="btn" type="button" @click="router.push('/playlists')">Коллекция</button>
          <button class="btn-solid" type="button" @click="openWave">
            <Icon name="mingcute:wave-line" :size="15" />
            <span>Моя волна</span>
          </button>

          <button class="btn" type="button" @click="router.push('/liked')">
            <Icon name="mingcute:heart-fill" :size="15" />
            <span>Мне нравится</span>
          </button>

          <button class="btn" type="button" @click="router.push('/concerts')">
            <Icon name="mingcute:calendar-line" :size="15" />
            <span>Концерты</span>
          </button>

          <button class="btn" type="button" @click="router.push('/library')">
            <Icon name="mingcute:search-2-line" :size="15" />
            <span>Поиск в библиотеке</span>
          </button>
        </div>

        <section v-if="visiblePlaylists.length && !ui.settings.homeHidden.includes('playlists')"
          :style="{ order: ui.settings.homeOrder.indexOf('playlists') + 1, minWidth: 0 }">
          <div class="home-section-head">
            <div class="h2">{{ ui.settings.homeLabels.playlists || homeBlocks.playlists }}</div>
            <button
              class="more-link"
              type="button"
              @click="router.push('/playlists')"
            >
              <span>Вся коллекция</span>
              <Icon name="mingcute:right-line" :size="14" />
            </button>
          </div>

          <div class="row q-col-gutter-md">
            <div v-for="pl in visiblePlaylists" :key="pl.kind" class="col-auto">
              <div
                class="card home-card"
                style="width: 150px"
                @click="router.push(`/playlists/${pl.kind}`)"
              >
                <div class="cover home-card-art">
                  <img
                    v-if="pl.cover_url"
                    loading="lazy"
                    decoding="async"
                    :src="pl.cover_url"
                  />
                  <Icon v-else name="mingcute:playlist-2-line" :size="24" class="faint" />

                  <button
                    class="home-card-play"
                    type="button"
                    title="Слушать"
                    @click.stop="playPlaylist(pl)"
                  >
                    <Icon name="mingcute:play-fill" :size="16" />
                  </button>

                  <span
                    v-if="library.isPinned(pl.kind)"
                    class="home-card-pin"
                    title="Закреплён в боковой панели"
                  >
                    <Icon name="mingcute:pin-2-line" :size="11" />
                  </span>
                </div>

                <div class="t-13 w-500 ellipsis q-mt-sm">{{ pl.title }}</div>
                <div class="faint t-11">
                  {{ plural(pl.track_count, "трек", "трека", "треков") }}
                </div>

                <q-menu context-menu touch-position class="menu">
                  <div class="menu-body" style="min-width: 216px">
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="playPlaylist(pl)"
                    >
                      <Icon name="mingcute:play-fill" :size="17" />
                      <span>Слушать</span>
                    </div>
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="router.push(`/playlists/${pl.kind}`)"
                    >
                      <Icon name="mingcute:playlist-2-line" :size="17" />
                      <span>Открыть плейлист</span>
                    </div>
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="library.togglePin(pl.kind)"
                    >
                      <Icon
                        :name="library.isPinned(pl.kind) ? 'gravity-ui:pin-slash' : 'mingcute:pin-2-line'"
                        :size="17"
                      />
                      <span>{{
                        library.isPinned(pl.kind) ? "Открепить" : "Закрепить"
                      }}</span>
                    </div>

                    <div class="menu-sep" />

                    <div class="menu-item" v-close-popup @click="rename(pl)">
                      <Icon name="mingcute:pencil-line" :size="17" />
                      <span>Переименовать</span>
                    </div>
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="library.setPlaylistPublic(pl.kind, true)"
                    >
                      <Icon name="mingcute:share-2-line" :size="17" />
                      <span>Сделать публичным</span>
                    </div>
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="library.setPlaylistPublic(pl.kind, false)"
                    >
                      <Icon name="mingcute:user-2-line" :size="17" />
                      <span>Сделать личным</span>
                    </div>

                    <div class="menu-sep" />

                    <div
                      class="menu-item danger"
                      v-close-popup
                      @click="removePlaylist(pl)"
                    >
                      <Icon name="mingcute:delete-2-line" :size="17" />
                      <span>Удалить плейлист</span>
                    </div>
                  </div>
                </q-menu>
              </div>
            </div>
          </div>
        </section>

        <section v-if="picks.length && !ui.settings.homeHidden.includes('picks')"
          :style="{ order: ui.settings.homeOrder.indexOf('picks') + 1, minWidth: 0 }">
          <div class="home-section-head">
            <div class="h2">{{ ui.settings.homeLabels.picks || homeBlocks.picks }}</div>
          </div>

          <div class="row q-col-gutter-md">
            <div v-for="p in picks" :key="`${p.kind}-${p.id}`" class="col-auto">
              <div
                class="card home-card"
                style="width: 150px"
                @click="openPick(p)"
              >
                <div
                  class="cover home-card-art"
                  :class="{ round: p.kind === 'artist' }"
                  :style="p.color ? { background: p.color } : {}"
                >
                  <img
                    v-if="p.cover_url"
                    loading="lazy"
                    decoding="async"
                    :src="p.cover_url"
                  />
                  <Icon
                    v-else
                    :name="p.kind === 'artist' ? 'mingcute:user-2-line' : 'mingcute:album-line'"
                    :size="24"
                    class="faint"
                  />

                  <button
                    class="home-card-play"
                    type="button"
                    title="Слушать"
                    @click.stop="playPick(p)"
                  >
                    <Icon name="mingcute:play-fill" :size="16" />
                  </button>
                </div>

                <div class="t-13 w-500 ellipsis q-mt-sm">{{ p.name }}</div>
                <div class="faint t-11 ellipsis">
                  {{
                    p.artists.length ? artistNames(p.artists) : p.description
                  }}
                </div>

                <q-menu context-menu touch-position class="menu">
                  <div class="menu-body" style="min-width: 212px">
                    <div class="menu-item" v-close-popup @click="playPick(p)">
                      <Icon name="mingcute:play-fill" :size="17" />
                      <span>Слушать</span>
                    </div>
                    <div class="menu-item" v-close-popup @click="openPick(p)">
                      <Icon
                        :name="p.kind === 'artist' ? 'mingcute:mic-line' : 'mingcute:album-line'"
                        :size="17"
                      />
                      <span>{{
                        p.kind === "artist"
                          ? "Открыть артиста"
                          : "Открыть альбом"
                      }}</span>
                    </div>
                    <div class="menu-item" v-close-popup @click="waveFrom(p)">
                      <Icon name="mingcute:wave-line" :size="17" />
                      <span>Волна по этому</span>
                    </div>
                  </div>
                </q-menu>
              </div>
            </div>
          </div>
        </section>

        <section v-if="waves.length && !ui.settings.homeHidden.includes('waves')"
          :style="{ order: ui.settings.homeOrder.indexOf('waves') + 1, minWidth: 0 }">
          <div class="home-section-head">
            <div class="h2">{{ ui.settings.homeLabels.waves || homeBlocks.waves }}</div>
            <button
              class="more-link"
              type="button"
              @click="router.push('/wave')"
            >
              <span>Все станции</span>
              <Icon name="mingcute:right-line" :size="14" />
            </button>
          </div>

          <div class="row q-col-gutter-md">
            <div v-for="w in waves" :key="w.id" class="col-auto">
              <div
                class="card home-card"
                style="width: 150px"
                @click="playWave(w)"
              >
                <div
                  class="cover round home-card-art"
                  :style="w.color ? { background: w.color } : {}"
                >
                  <img
                    v-if="w.cover_url"
                    loading="lazy"
                    decoding="async"
                    :src="w.cover_url"
                  />
                  <Icon v-else name="mingcute:wave-line" :size="22" class="faint" />

                  <span class="home-card-play" title="Запустить">
                    <Icon name="mingcute:play-fill" :size="16" />
                  </span>
                </div>

                <div class="t-13 w-500 clamp-2 q-mt-sm">{{ w.name }}</div>
                <div class="faint t-11 ellipsis">{{ w.description }}</div>

                <q-menu context-menu touch-position class="menu">
                  <div class="menu-body" style="min-width: 200px">
                    <div class="menu-item" v-close-popup @click="playWave(w)">
                      <Icon name="mingcute:play-fill" :size="17" />
                      <span>Запустить волну</span>
                    </div>
                    <div
                      class="menu-item"
                      v-close-popup
                      @click="router.push('/wave')"
                    >
                      <Icon name="mingcute:wave-line" :size="17" />
                      <span>Открыть страницу волны</span>
                    </div>
                  </div>
                </q-menu>
              </div>
            </div>
          </div>
        </section>

        <!-- New Releases -->
        <section v-if="releases.length && !ui.settings.homeHidden.includes('releases')"
          :style="{ order: ui.settings.homeOrder.indexOf('releases') + 1, minWidth: 0 }">
          <div class="home-section-head q-mt-lg">
            <div class="h2">{{ ui.settings.homeLabels.releases || homeBlocks.releases }}</div>
          </div>

          <div class="row q-col-gutter-md no-wrap overflow-x-auto q-pb-sm">
            <div
              v-for="rel in releases.slice(0, 16)"
              :key="rel.id"
              class="col-auto"
            >
              <div
                class="card home-card"
                style="width: 150px"
                @click="router.push(`/album/${rel.id}`)"
              >
                <div class="cover home-card-art">
                  <img
                    v-if="rel.cover_url"
                    loading="lazy"
                    decoding="async"
                    :src="rel.cover_url"
                  />
                  <Icon v-else name="mingcute:album-line" :size="24" class="faint" />

                  <button
                    class="home-card-play"
                    type="button"
                    title="Слушать альбом"
                    @click.stop="playRelease(rel)"
                  >
                    <Icon name="mingcute:play-fill" :size="16" />
                  </button>
                </div>

                <div class="t-13 w-500 ellipsis q-mt-sm">{{ rel.title }}</div>
                <div class="faint t-11 ellipsis">{{ rel.artist || 'Альбом' }}</div>
              </div>
            </div>
          </div>
        </section>

        <!-- Concerts -->
        <section v-if="concerts.length && !ui.settings.homeHidden.includes('concerts')"
          :style="{ order: ui.settings.homeOrder.indexOf('concerts') + 1, minWidth: 0 }">
          <div class="home-section-head q-mt-lg">
            <div class="h2">{{ ui.settings.homeLabels.concerts || homeBlocks.concerts }}</div>
            <button
              class="more-link"
              type="button"
              @click="router.push('/concerts')"
            >
              <span>Все {{ concerts.length }}</span>
              <Icon name="mingcute:right-line" :size="14" />
            </button>
          </div>

          <div class="row q-col-gutter-md no-wrap overflow-x-auto q-pb-sm">
            <div
              v-for="c in concerts.slice(0, 8)"
              :key="c.id"
              class="col-auto"
            >
              <ConcertCard :concert="c" width="220px" />
            </div>
          </div>
        </section>

        <!-- Neuromusic -->
        <section v-if="neuroItems.length && !ui.settings.homeHidden.includes('neuro')"
          :style="{ order: ui.settings.homeOrder.indexOf('neuro') + 1, minWidth: 0 }">
          <div class="home-section-head q-mt-lg">
            <div>
              <div class="h2">{{ ui.settings.homeLabels.neuro || homeBlocks.neuro }}</div>
              <div class="faint t-12 q-mt-xs">Бесконечные генеративные фоновые потоки</div>
            </div>
          </div>

          <div class="row q-col-gutter-sm no-wrap overflow-x-auto q-pb-sm">
            <div
              v-for="n in neuroItems"
              :key="n.id"
              class="col-auto"
            >
              <button
                type="button"
                class="neuro-card"
                :style="n.color ? { background: n.color } : {}"
                @click="playNeuro(n)"
              >
                <div class="neuro-card-icon">
                  <Icon
                    :name="neuro.item?.id === n.id && neuro.playing ? 'mingcute:pause-fill' : 'mingcute:play-fill'"
                    :size="16"
                  />
                </div>
                <span class="neuro-card-title">{{ n.title }}</span>
              </button>
            </div>
          </div>
        </section>

        <div v-if="loading" class="q-mt-xl">
          <q-spinner size="24px" color="primary" />
        </div>
      </div>
    </q-scroll-area>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { Notify } from "quasar";
import { api } from "@/api/client";
import type { AlbumBrief, ConcertBrief, NeuroItem, Playlist, Track, WheelItem } from "@/api/types";
import { artistNames, plural } from "@/lib/format";
import { askConfirm, askText } from "@/lib/dialogs";
import { readCache, swr, writeCache } from "@/lib/cache";
import { neuro, startNeuro } from "@/lib/neuro";
import { useLibraryStore } from "@/stores/library";
import { usePlayerStore } from "@/stores/player/index";
import ConcertCard from "@/components/common/ConcertCard.vue";

import { homeBlocks } from "@/stores/ui/defaults";
import { useUiStore } from "@/stores/ui";
const ui = useUiStore();
const router = useRouter();
const player = usePlayerStore();
const library = useLibraryStore();
const playlists = ref<Playlist[]>([]);
const wheel = ref<WheelItem[]>([]);
const releases = ref<AlbumBrief[]>([]);
const concerts = ref<ConcertBrief[]>([]);
const neuroItems = ref<NeuroItem[]>([]);
const loading = ref(false);

function playNeuro(item: NeuroItem) {
  if (neuro.item?.id === item.id && neuro.playing) {
    Notify.create({ message: "Уже играет: " + item.title });
    return;
  }
  void startNeuro(item);
}

async function playRelease(rel: AlbumBrief) {
  try {
    const page = await api.album(rel.id);
    if (page?.tracks?.length) {
      await player.playQueue(page.tracks, 0, {
        source: { type: "album", id: String(rel.id) },
      });
    }
  } catch {
    Notify.create({ message: "Не удалось загрузить альбом" });
  }
}

const visiblePlaylists = computed(() =>
  playlists.value.filter((pl) => !library.isHidden(pl.kind)),
);

const FALLBACK_WAVES: WheelItem[] = [
  {
    id: "user:onyourwave",
    kind: "wave",
    name: "Моя волна",
    description: "Бесконечный поток музыки под твоё настроение",
    cover_url: null,
    color: "#ff3355",
    station: "user:onyourwave",
    artists: [],
  },
  {
    id: "personal:collection",
    kind: "wave",
    name: "Коллекция",
    description: "Треки из твоей медиатеки и похожие",
    cover_url: null,
    color: "#7952b3",
    station: "personal:collection",
    artists: [],
  },
  {
    id: "mood:all",
    kind: "wave",
    name: "По настроению",
    description: "Бодрое, спокойное, весёлое или грустное",
    cover_url: null,
    color: "#00aaff",
    station: "mood:all",
    artists: [],
  },
  {
    id: "genre:all",
    kind: "wave",
    name: "По жанру",
    description: "Рок, поп, электроника, хип-хоп и другое",
    cover_url: null,
    color: "#ff8800",
    station: "genre:all",
    artists: [],
  },
  {
    id: "activity:all",
    kind: "wave",
    name: "Под занятие",
    description: "Для работы, тренировок, дороги или отдыха",
    cover_url: null,
    color: "#20c997",
    station: "activity:all",
    artists: [],
  },
];

const waves = computed(() => {
  const fromWheel = wheel.value.filter((item) => item.kind === "wave");
  return fromWheel.length ? fromWheel : FALLBACK_WAVES;
});
const picks = computed(() =>
  wheel.value.filter((item) => item.kind !== "wave"),
);

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return "Доброй ночи";
  if (hour < 12) return "Доброе утро";
  if (hour < 18) return "Добрый день";
  return "Добрый вечер";
});

function openWave() {
  if (!player.current || !player.isWave) {
    void player.startWave();
  }
  void router.push("/wave");
}

async function playPlaylist(pl: Playlist) {
  try {
    const tracks =
      readCache<Track[]>(`playlist.${pl.kind}`) ??
      (await api.playlistTracks(pl.kind));
    if (!tracks.length) {
      Notify.create({ message: "Плейлист пуст" });
      return;
    }
    await player.playQueue(tracks, 0);
  } catch {
    Notify.create({ message: "Не удалось загрузить плейлист" });
  }
}

async function playPick(item: WheelItem) {
  if (item.kind === "album") {
    try {
      const album = await api.album(item.id);
      if (!album.tracks.length) {
        Notify.create({ message: "В альбоме нет доступных треков" });
        return;
      }
      await player.playQueue(album.tracks, 0);
    } catch {
      Notify.create({ message: "Не удалось загрузить альбом" });
    }
    return;
  }
  waveFrom(item);
}

function waveFrom(item: WheelItem) {
  const station =
    item.kind === "artist" ? `artist:${item.id}` : `album:${item.id}`;
  void player.startWave(station, item.name);
  void router.push("/wave");
}

function playWave(item: WheelItem) {
  void player.startWave(item.station || item.id, item.name);
  void router.push("/wave");
}

function openPick(item: WheelItem) {
  if (item.kind === "album") void router.push(`/album/${item.id}`);
  else if (item.kind === "artist") void router.push(`/artist/${item.id}`);
}

function syncCache() {
  writeCache("home.playlists", playlists.value);
}

async function rename(pl: Playlist) {
  const next = await askText({
    title: "Переименовать плейлист",
    value: pl.title,
    placeholder: "Название плейлиста",
  });
  if (!next || next === pl.title) return;
  if (await library.renamePlaylist(pl.kind, next)) {
    pl.title = next;
    syncCache();
  }
}

async function removePlaylist(pl: Playlist) {
  const ok = await askConfirm({
    title: "Удалить плейлист?",
    message: `«${pl.title}» исчезнет из Яндекс Музыки.`,
    okLabel: "Удалить",
    danger: true,
  });
  if (!ok) return;
  if (await library.deletePlaylist(pl.kind)) {
    playlists.value = playlists.value.filter((item) => item.kind !== pl.kind);
    syncCache();
  }
}

onMounted(() => {
  playlists.value = readCache<Playlist[]>("home.playlists") ?? [];
  wheel.value = readCache<WheelItem[]>("home.wheel") ?? [];
  loading.value = !playlists.value.length && !wheel.value.length;

  void swr<Playlist[]>("home.playlists", () => api.playlists(), {
    onData: (data) => {
      playlists.value = data;
    },
    onSettled: () => {
      loading.value = false;
    },
  });

  void swr<WheelItem[]>("home.wheel", () => api.wheel(), {
    onData: (data) => {
      wheel.value = data;
    },
    onSettled: () => {
      loading.value = false;
    },
  });

  releases.value = readCache<AlbumBrief[]>("home.releases") ?? [];
  void swr<AlbumBrief[]>("home.releases", () => api.newReleases(), {
    onData: (data) => {
      releases.value = data;
    },
  });

  concerts.value = readCache<ConcertBrief[]>("home.concerts") ?? [];
  void swr<ConcertBrief[]>("home.concerts", () => api.concertsFeed(), {
    onData: (data) => {
      concerts.value = data;
    },
  });

  neuroItems.value = readCache<NeuroItem[]>("home.neuro") ?? [];
  void swr<NeuroItem[]>("home.neuro", () => api.neuroItems(), {
    onData: (data) => {
      neuroItems.value = data;
    },
  });
});
</script>

<style scoped>
.neuro-card {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 48px;
  padding: 0 16px;
  border-radius: 14px;
  border: 0;
  background: var(--surface-2);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.15s ease, filter 0.15s ease;
  white-space: nowrap;
}
.neuro-card:active {
  transform: scale(0.96);
}
.neuro-card-icon {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
