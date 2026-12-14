<template>
  <ConcertCard v-bind="$props" />
</template>

<script setup lang="ts">
import ConcertCard from "./common/ConcertCard.vue";
import type { ConcertBrief } from "@/api/types";

defineProps<{
  concert: ConcertBrief;
  artistId?: string | null;
  width?: string;
}>();
</script>
