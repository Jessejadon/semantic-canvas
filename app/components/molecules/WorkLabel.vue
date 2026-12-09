<script setup lang="ts">
import type { WorkSearchResult } from '#shared/types/route'

const props = defineProps<{
  work: WorkSearchResult
  /** One line each, cut off with an ellipsis. */
  truncate?: boolean
}>()
</script>

<template>
  <span
    class="work-label"
    :class="{ truncate: props.truncate }"
  >
    <strong>{{ props.work.title }}</strong>
    <span
      v-if="props.work.maker"
      class="maker"
    >{{ props.work.maker }}</span>
  </span>
</template>

<style scoped>
.work-label { display: flex; flex-direction: column; min-width: 0; text-align: left; }
.truncate strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.maker { color: var(--muted); font-size: 0.85rem; }
</style>
