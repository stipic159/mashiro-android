<template>
  <TrackTitle v-bind="$attrs" :track="track" />
</template>

<script setup lang="ts">
import TrackTitle from "./common/TrackTitle.vue";
import type { Track } from "@/api/types";

defineProps<{ track: Track }>();
</script>
