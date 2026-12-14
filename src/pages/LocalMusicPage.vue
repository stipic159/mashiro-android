<template>
  <q-page class="scroll-page">
    <q-scroll-area class="scroll-page-area">
      <div class="scroll-page-inner local-library">
        <div class="row items-center">
          <h1 class="h1 col">На устройстве</h1>
          <button class="icon-btn" aria-label="Обновить список" @click="refresh(); scan()">
            <Icon name="mingcute:refresh-2-line" />
          </button>
        </div>
        <p class="faint">Эти треки можно слушать без интернета.</p>
        <div class="row q-gutter-sm">
          <button class="btn-solid" :disabled="busy" @click="importFiles">
            <Icon name="mingcute:add-line" /> Добавить
          </button>
          <button class="btn" :disabled="scanning" @click="scan(true)">Подключить папку</button>
          <button class="btn-solid" :disabled="switching" @click="toggleTransfer">
            <Icon name="mingcute:wifi-line" />
            {{ url ? "Остановить" : "Загрузить с ПК" }}
          </button>
        </div>
        <q-linear-progress v-if="scanning" indeterminate class="q-mt-sm" />
        <div v-for="folder in folders" :key="folder.uri" class="row items-center no-wrap q-my-sm">
          <span class="col ellipsis">{{ folder.name }}</span>
          <button class="btn" :disabled="scanning" @click="scan(false, folder.uri)">Отключить</button>
        </div>
        <div v-if="url" class="transfer">
          На компьютере в той же сети Wi-Fi откройте в браузере
          <strong>{{ url }}</strong>
          После передачи нажмите «Остановить». Адрес действует, пока включена передача.
        </div>
        <p v-if="error" role="alert">{{ error }}</p>
        <p v-else-if="!tracks.length && !busy" class="q-mt-lg faint">
          Выберите аудиофайл или нажмите «Скачать на устройство» в меню трека.
        </p>
        <q-linear-progress v-if="busy" indeterminate class="q-mt-md" />
        <template v-if="tracks.length">
          <q-input v-model="query" dense clearable placeholder="Поиск по названию или исполнителю" class="q-my-md" />
          <div class="row items-center no-wrap" v-for="(track, index) in filtered" :key="track.id">
          <button class="song col" :class="{ active: player.current?.id === track.id }"
            @click="player.playQueue(filtered, index)">
            <Icon :name="player.current?.id === track.id && player.isPlaying ? 'mingcute:volume-line' : 'mingcute:play-fill'" />
            <span class="col">
              <b class="ellipsis">{{ track.title }}</b>
              <small class="ellipsis faint">{{ track.artists[0]?.name || "Локальный файл" }}</small>
            </span>
          </button>
          <button class="icon-btn" aria-label="Действия с файлом" @click="selected = track">
            <Icon name="mingcute:more-2-line" />
          </button>
          </div>
          <p v-if="!filtered.length">Ничего не найдено</p>
        </template>
      </div>
    </q-scroll-area>
    <q-dialog :model-value="!!selected" position="bottom" class="mobile-bottom-sheet" @hide="selected = null">
      <div v-if="selected" class="file-actions">
        <b class="ellipsis">{{ selected.title }}</b>
        <button class="btn" @click="player.playNext(selected); selected = null">Включить следующим</button>
        <button class="btn" @click="player.enqueue(selected); selected = null">Добавить в очередь</button>
        <button v-if="!selected.id.startsWith('local:tree:')" class="btn text-negative" @click="removeFile(selected)">Удалить файл с устройства</button>
      </div>
    </q-dialog>
  </q-page>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { Notify } from "quasar";
import { api } from "@/api/client";
import type { Track } from "@/api/types";
import { usePlayerStore } from "@/stores/player";
import { audioFolders, folderTracks, fromFile } from "@/lib/localMusic";
import { matchTracks } from "@/lib/quickSearch";
import { askConfirm } from "@/lib/dialogs";
import { useUiStore } from "@/stores/ui";

const player = usePlayerStore();
const ui = useUiStore();
const copies = ref<Track[]>([]);
const connected = ref<Track[]>([]);
const tracks = computed(() => [...copies.value, ...connected.value]);
const folders = ref<{ name: string; uri: string }[]>([]);
const scanning = ref(false);
async function scan(add = false, remove?: string) {
  if (scanning.value) return;
  scanning.value = true;
  try {
    const data = await audioFolders(add, remove, true);
    connected.value = folderTracks(data);
    folders.value = data.folders;
    if (data.skipped) Notify.create({ message: "Недоступных папок — " + data.skipped });
  } catch {
    Notify.create({ message: "Не удалось открыть папки. Проверьте доступ к файлам." });
  } finally { scanning.value = false; }
}
const selected = ref<Track | null>(null);
async function removeFile(track: Track) {
  selected.value = null;
  if (!await askConfirm({ title: "Удалить файл?", message: track.id.slice(6), danger: true, okLabel: "Удалить" })) return;
  try {
    await api.removeLocalTrack(track.id, ui.settings.downloadDir);
    await refresh();
  } catch {
    Notify.create({ message: "Не удалось удалить файл" });
  }
}
const query = ref("");
const url = ref("");
const error = ref("");
const busy = ref(false);
const switching = ref(false);
const filtered = computed(() => {
  const text = query.value?.trim().toLowerCase();
  return text ? matchTracks(tracks.value, text) : tracks.value;
});

async function refresh() {
  error.value = "";
  try {
    const names = await api.localLibrary(ui.settings.downloadDir);
    const sorted = [...new Set(names)].sort((a, b) => a.localeCompare(b, "ru"));
    if (sorted.length !== copies.value.length || sorted.some((name, i) => copies.value[i].id !== "local:" + name))
      copies.value = sorted.map(fromFile);
  } catch {
    error.value = "Не удалось прочитать папку. Проверьте путь в настройках загрузок.";
  }
}

async function importFiles() {
  busy.value = true;
  try {
    await api.importAudio(ui.settings.downloadDir);
  } catch (e) {
    Notify.create({ type: "negative", message: e instanceof Error ? e.message : "Не удалось импортировать файл" });
  } finally {
    busy.value = false;
    await refresh();
  }
}

let timer: ReturnType<typeof setInterval> | undefined;
let closed = false;
async function toggleTransfer() {
  switching.value = true;
  try {
    if (url.value) {
      await api.stopSyncServer();
      url.value = "";
      clearInterval(timer);
      await refresh();
    } else {
      url.value = await api.startSyncServer(ui.settings.downloadDir);
      if (closed) await api.stopSyncServer();
      else timer = setInterval(refresh, 4000);
    }
  } catch (e) {
    Notify.create({ type: "negative", message: e instanceof Error ? e.message : "Ошибка передачи" });
  } finally {
    switching.value = false;
  }
}
onMounted(async () => {
  void refresh();
  void scan();
  if (await api.isSyncServerRunning().catch(() => false) && !closed && !switching.value && !url.value)
    await toggleTransfer();
});
onUnmounted(() => {
  closed = true;
  clearInterval(timer);
  if (url.value) void api.stopSyncServer();
});
</script>

<style scoped>
.local-library { padding-bottom: 170px; }
.transfer { margin-top: 16px; padding: 14px; border-radius: 14px; background: #80808020; }
.transfer strong { display: block; margin: 8px 0; user-select: text; overflow-wrap: anywhere; }
.file-actions { display:grid; gap:12px; padding:24px 18px calc(24px + env(safe-area-inset-bottom)); background:var(--bg); border-radius:20px 20px 0 0; }
.song { display: flex; min-width: 0; gap: 14px; align-items: center; padding: 12px 4px; background: none; border: 0; color: inherit; text-align: left; }
.song span { min-width: 0; }
.song b, .song small { display: block; }
.song.active { color: var(--accent); }
</style>
