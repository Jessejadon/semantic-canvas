<script setup lang="ts">
import type { Artwork } from '#shared/types/artwork'

const props = defineProps<{ artwork: Artwork }>()

// One time zone on server and client, so hydration sees the same date.
const savedOn = computed(() => new Date(props.artwork.createdAt)
  .toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }))
</script>

<template>
  <header class="artwork-header">
    <IconLink
      to="/"
      icon="lucide:arrow-left"
    >
      Semantic Canvas
    </IconLink>
    <h1>{{ props.artwork.title }}</h1>
    <p>
      Opgeslagen op <time :datetime="props.artwork.createdAt">{{ savedOn }}</time>
      · {{ props.artwork.route.hops }} stappen via {{ hopTypesLabel(props.artwork.route) }}
      · {{ SOURCE_NAME[props.artwork.source] }}
    </p>
  </header>
</template>

<style scoped>
h1 { margin: 0.5rem 0 0; font-size: 1.75rem; line-height: 1.25; }
p { margin: 0.35rem 0 0; color: var(--muted); }
</style>
