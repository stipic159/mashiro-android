<template>
  <TrailerButton v-bind="$attrs" :kind="kind" :id="id" :uid="uid" :heading="heading" :subtitle="subtitle" :cover="cover" :play-full="playFull" />
</template>

<script setup lang="ts">
import TrailerButton from "./common/TrailerButton.vue";
import type { TrailerKind } from "@/lib/trailer";

defineProps<{
  kind: TrailerKind;
  id: string;
  uid?: number | null;
  heading: string;
  subtitle?: string;
  cover?: string | null;
  playFull?: () => unknown;
}>();
</script>
