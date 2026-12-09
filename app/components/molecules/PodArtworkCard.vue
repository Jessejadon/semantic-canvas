<script setup lang="ts">
import type { PodArtwork } from '~/utils/solidPod'

const props = defineProps<{ item: PodArtwork }>()
</script>

<template>
  <li class="pod-card">
    <img
      v-if="props.item.image"
      :src="props.item.image"
      :alt="`Generatief kunstwerk: ${props.item.title}`"
      loading="lazy"
    >
    <h2>{{ props.item.title }}</h2>
    <p
      v-if="props.item.createdAt"
      class="date"
    >
      <time :datetime="props.item.createdAt">{{ dutchDate(props.item.createdAt) }}</time>
    </p>
    <p class="links">
      <IconLink
        v-if="props.item.page"
        :to="props.item.page"
        icon="lucide:palette"
        external
      >
        Bekijk
      </IconLink>
      <IconLink
        :to="props.item.file"
        icon="lucide:file-json"
        external
      >
        In je Pod
      </IconLink>
    </p>
  </li>
</template>

<style scoped>
.pod-card { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.75rem; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 4px; background: var(--bg); }
h2 { margin: 0.25rem 0 0; font-size: 0.95rem; line-height: 1.35; }
p { margin: 0; font-size: 0.875rem; }
.date { color: var(--muted); }
.links { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; }
</style>
