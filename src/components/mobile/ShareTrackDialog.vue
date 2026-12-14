<template>
  <q-dialog class="mobile-bottom-sheet" :model-value="!!sharing" position="bottom" :persistent="busy" @hide="sharing = null">
    <div v-if="sharing" class="share-sheet">
      <b class="ellipsis">{{ sharing.title }}</b>
      <button class="btn-solid" :disabled="busy" @click="send(trackUrl(sharing))">Отправить ссылку Яндекс Музыки</button>
      <button class="btn" :disabled="busy" @click="copy(trackUrl(sharing))">Скопировать ссылку</button>
      <details>
        <summary>Опубликовать MP3 по ссылке</summary>
        <p>Аудио и обложка будут загружены на выбранный сервер. Любой, у кого есть ссылка, сможет слушать трек.</p>
        <q-input v-model="server" label="Сервер Mashiro Share" :disable="busy" />
        <q-input v-model="token" label="Ключ сервера" type="password" :disable="busy" />
        <p v-if="!token">Введите ключ для этой публикации или сохраните его в настройках «Публикация треков».</p>
        <p v-if="error" role="alert">{{ error }}</p>
        <button v-if="!link" class="btn-solid q-mt-md" :disabled="busy || !token.trim()" @click="publish">
          {{ busy ? "Загрузка…" : "Загрузить и получить ссылку" }}
        </button>
        <div v-else class="row q-gutter-sm q-mt-md">
          <button class="btn-solid" @click="send(link)">Отправить</button>
          <button class="btn" @click="copy(link)">Скопировать</button>
        </div>
      </details>
      <button class="btn" :disabled="busy" @click="sharing = null">Закрыть</button>
    </div>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { Notify } from "quasar";
import { api } from "@/api/client";
import { trackUrl } from "@/lib/links";
import { artistNames } from "@/lib/format";
import { sharing, sendLink, readPublisher, checkServer, defaultServer } from "@/lib/share";

const busy = ref(false);
const link = ref("");
const error = ref("");
const server = ref("");
const token = ref("");
watch(sharing, async track => {
  token.value = link.value = error.value = "";
  if (!track) return;
  server.value = defaultServer;
  const saved = await readPublisher().catch(() => null);
  if (saved && sharing.value === track && !token.value && server.value === defaultServer) {
    server.value = saved.server;
    token.value = saved.token;
  }
});
watch(server, () => { token.value = ""; link.value = ""; }, { flush: "sync" });

async function send(url: string) {
  await sendLink(url);
  sharing.value = null;
}
async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    Notify.create({ message: "Ссылка скопирована" });
  } catch {
    await sendLink(url);
  }
  sharing.value = null;
}
async function publish() {
  const track = sharing.value;
  if (!track || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const base = checkServer(server.value);
    link.value = await api.shareTrack({
      server: base, token: token.value.trim(), id: track.id, source: trackUrl(track),
      title: track.title, artist: artistNames(track.artists), album: track.album_title || "",
      duration: Math.round((track.duration_ms || 0) / 1000), cover: track.cover_url_large || track.cover_url || "",
    });
  } catch (e) {
    error.value = e instanceof Error ? e.message : "Не удалось выполнить публикацию";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.share-sheet { display: grid; gap: 12px; background: var(--surface); color: var(--fg); border-radius: 22px 22px 0 0; padding: 22px 18px calc(18px + env(safe-area-inset-bottom)); max-height: 85dvh; overflow-y: auto; }
.share-sheet p { font-size: 13px; margin: 12px 0; }
.share-sheet summary { padding: 10px 0; }
</style>
