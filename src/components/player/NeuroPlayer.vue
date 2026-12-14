<template>
  <div
    v-if="neuro.item"
    class="neuro-banner"
  >
    <div
      class="relative h-[42px] w-[42px] flex-none overflow-hidden rounded-[10px] bg-[var(--surface-2)] shadow-sm"
    >
      <img
        v-if="neuro.stream?.cover_url"
        :src="neuro.stream.cover_url"
        alt=""
        class="h-full w-full object-cover"
      />
      <Icon
        v-else
        name="mingcute:sparkles-line"
        :size="20"
        class="absolute inset-0 m-auto text-[color:var(--fg-faint)]"
      />
    </div>

    <div class="min-w-0 flex-1">
      <div class="truncate text-[13px] font-semibold text-[color:var(--fg)]">
        {{ neuro.stream?.title || neuro.item.title }}
      </div>
      <div class="truncate text-[11.5px] text-[color:var(--fg-faint)]">
        {{
          neuro.stream?.subtitle ||
          "Нейромузыка Яндекса"
        }}
      </div>
    </div>

    <div v-if="neuro.loading" class="flex-none px-2">
      <q-spinner size="18px" color="primary" />
    </div>

    <button
      v-else
      type="button"
      class="grid h-[34px] w-[34px] flex-none place-items-center rounded-full bg-[var(--accent)] text-white shadow-sm transition-transform active:scale-95"
      @click="togglePlay"
    >
      <Icon
        :name="neuro.playing ? 'mingcute:pause-fill' : 'mingcute:play-fill'"
        :size="16"
      />
    </button>

    <button
      type="button"
      class="flex h-[28px] w-[28px] flex-none items-center justify-center rounded-full border-0 bg-transparent text-[color:var(--fg-dim)] cursor-pointer hover:text-[color:var(--fg)] active:scale-95"
      title="Выключить нейромузыку"
      @click="stopNeuro"
    >
      <Icon name="mingcute:close-line" :size="16" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { pauseNeuro, resumeNeuro, stopNeuro, neuro } from "@/lib/neuro";

function togglePlay() {
  if (neuro.playing) {
    pauseNeuro();
  } else {
    resumeNeuro();
  }
}
</script>

<style scoped>
.neuro-banner {
  position: fixed;
  z-index: 60;
  left: 12px;
  right: 12px;
  bottom: calc(72px + env(safe-area-inset-bottom));
  max-width: 520px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface);
  padding: 8px 12px;
  box-shadow: 0 12px 36px -10px rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(12px);
}

@media (min-width: 640px) {
  .neuro-banner {
    left: max(16px, calc(var(--sidebar-width, 240px) + 16px));
    right: auto;
    bottom: 84px;
    width: 380px;
  }
}
</style>
