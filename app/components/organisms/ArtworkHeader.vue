<script setup lang="ts">
import type { Artwork } from '#shared/types/artwork'

const props = defineProps<{ artwork: Artwork }>()

const savedOn = computed(() => dutchDate(props.artwork.createdAt))
const site = useRuntimeConfig().public.siteUrl.replace(/\/$/, '')
</script>

<template>
  <header class="artwork-header">
    <h1 class="p-name">
      {{ props.artwork.title }}
    </h1>
    <p class="p-summary">
      Opgeslagen op <time
        class="dt-published"
        :datetime="props.artwork.createdAt"
      >{{ savedOn }}</time>
      · {{ props.artwork.route.hops }} stappen via {{ hopTypesLabel(props.artwork.route) }}
      · {{ SOURCE_NAME[props.artwork.source] }}
    </p>
    <!-- Microformats only: Webmention receivers (webmention.io) read the author and URL from these. -->
    <p hidden>
      <a
        class="u-url u-uid"
        :href="props.artwork.url"
      >{{ props.artwork.url }}</a>
      <span class="p-author h-card">
        <img
          class="u-photo"
          :src="`${site}/apple-touch-icon.png`"
          alt=""
        >
        <a
          class="p-name u-url"
          :href="`${site}/`"
        >Semantic Canvas</a>
      </span>
    </p>
  </header>
</template>

<style scoped>
h1 { margin: 0; font-size: 1.75rem; line-height: 1.25; }
p { margin: 0.35rem 0 0; color: var(--muted); }
</style>
