<template>
  <q-dialog v-model="open" position="bottom" class="mobile-bottom-sheet">
    <div class="tools">
      <div class="row items-center justify-between">
        <b>Воспроизведение</b>
        <button class="icon-btn" aria-label="Закрыть" @click="open = false"><Icon name="mingcute:close-line" /></button>
      </div>
      <p class="faint">{{ player.playingLocal ? "На устройстве" : "Поток" }} · {{ player.currentCodec?.toUpperCase() || "Аудио" }} {{ player.currentBitrate ? player.currentBitrate + " кбит/с" : "" }}</p>
      <label>Громкость · {{ Math.round((player.muted ? 0 : player.volume) * 100) }}%
        <input type="range" min="0" max="1" step=".01" :value="player.muted ? 0 : player.volume"
          @input="player.setVolume(($event.target as HTMLInputElement).valueAsNumber)" />
      </label>
      <div class="choices">
        <button v-for="rate in [.5,.75,1,1.25,1.5,2]" :key="rate" :class="{ on: rate === player.playbackRate }" @click="player.setPlaybackRate(rate)">{{ rate }}×</button>
        <button @click="equalizer">Эквалайзер Android</button>
      </div>
      <q-toggle class="full-width" :model-value="ui.settings.playerVisualizer" label="Спектр под обложкой" @update:model-value="ui.set('playerVisualizer', $event)" />
      <q-toggle class="full-width q-mb-sm" :model-value="ui.settings.lyricsVisualizer" label="Спектр под текстом" @update:model-value="ui.set('lyricsVisualizer', $event)" />
      <b>Таймер сна · {{ sleep.label }}</b>
      <div class="choices">
        <button v-for="n in [15,30,45,60]" :key="n" @click="sleep.start(n)">{{ n }} мин</button>
        <button @click="sleep.startUntilTrackEnd()">До конца трека</button>
        <button v-if="sleep.active" @click="sleep.cancel()">Отключить</button>
      </div>
      <b>Текст песни</b>
      <div class="choices">
        <button v-for="item in sources" :key="item.id" :class="{on: (player.lyricsPick || ui.settings.lyricsSource) === item.id}"
          @click="player.setLyricsSource(item.id, true)">{{ item.title }}</button>
      </div>
      <q-toggle :model-value="ui.settings.lyricsTranslate" label="Перевод" @update:model-value="ui.set('lyricsTranslate', $event)" />
      <div v-if="ui.settings.lyricsTranslate" class="choices">
        <button v-for="lang in ['ru','en','uk','de','fr','es']" :key="lang" :class="{ on: ui.settings.lyricsTranslateTarget === lang }" @click="ui.set('lyricsTranslateTarget', lang)">{{ lang.toUpperCase() }}</button>
        <button @click="ui.set('lyricsTranslateMode', ui.settings.lyricsTranslateMode === 'under' ? 'replace' : 'under')">{{ ui.settings.lyricsTranslateMode === 'under' ? 'Под оригиналом' : 'Вместо оригинала' }}</button>
      </div>
      <div class="row items-center justify-between">
        <span>Сдвиг текста · {{ player.lyricsDelay }} мс</span>
        <div class="choices">
          <button @click="player.setLyricsDelay(player.lyricsDelay - 100)">−100</button>
          <button @click="player.setLyricsDelay(0)">Сброс</button>
          <button @click="player.setLyricsDelay(player.lyricsDelay + 100)">+100</button>
        </div>
      </div>
    </div>
  </q-dialog>
</template>
<script setup lang="ts">
import { Notify } from "quasar";
import { usePlayerStore } from "@/stores/player";
import { useSleepStore } from "@/stores/sleep";
import { useUiStore } from "@/stores/ui";
import { nativeOpenSystemEqualizer } from "@/lib/nativeAudio";
const open = defineModel<boolean>();
const player = usePlayerStore();
const sleep = useSleepStore();
const ui = useUiStore();
const sources = [
  { id: "auto", title: "Авто" }, { id: "yandex", title: "Яндекс" },
  { id: "lrclib", title: "LRCLIB" }, { id: "genius", title: "Genius" },
] as const;
function equalizer() {
  void nativeOpenSystemEqualizer().catch(() => Notify.create({ message: "Системный эквалайзер недоступен" }));
}
</script>
<style scoped>
.tools { width: 100%; max-height: 84dvh; overflow-y: auto; padding: 18px 18px calc(18px + env(safe-area-inset-bottom)); background: var(--surface); color: var(--fg); border-radius: 22px 22px 0 0; }
.tools b { display:block; font-size: 16px; }
.tools input { display: block; width: 100%; accent-color: var(--accent); height: 36px; }
.choices { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 18px; }
.choices button { background: #80808024; color: inherit; padding: 9px 12px; min-height: 40px; border-radius: 14px; border: 0; }
.choices .on { background: var(--accent); color: var(--accent-ink, #fff); }
</style>
