<script setup lang="ts">
import type { RouteNode } from '#shared/types/route'

const props = defineProps<{
  node: RouteNode
  color: string
}>()
</script>

<template>
  <img
    v-if="props.node.image"
    :src="props.node.image.src"
    alt=""
    class="photo"
    loading="lazy"
  >
  <span
    v-else
    class="shape"
    :class="props.node.kind"
    :style="{ '--marker': props.color }"
  />
</template>

<style scoped>
.photo, .shape.work { flex: none; width: 2.6rem; height: 2.6rem; border-radius: 50%; }
.photo { object-fit: cover; background: #fff; }
.shape { flex: none; width: 0.8rem; height: 0.8rem; margin: 0 0.4rem; border: 2px solid var(--marker); background: var(--surface); }
.shape.work { margin: 0; background: var(--marker); }
.shape.concept { transform: rotate(45deg); }
.shape.agent { border-radius: 2px; }
.shape.place { border-radius: 50% 50% 2px 50%; }
</style>
