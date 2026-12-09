<script setup lang="ts">
import type { Mention } from '#shared/types/webmention'

const props = defineProps<{ mention: Mention }>()

const host = computed(() => new URL(props.mention.source).host)
</script>

<template>
  <li class="mention">
    <a
      :href="props.mention.source"
      rel="noopener nofollow ugc"
    >{{ props.mention.title ?? host }}</a>
    <span class="meta">
      {{ props.mention.author ?? host }} · <time :datetime="props.mention.verifiedAt">{{ dutchDate(props.mention.verifiedAt) }}</time>
    </span>
    <p v-if="props.mention.excerpt">
      {{ props.mention.excerpt }}
    </p>
  </li>
</template>

<style scoped>
.mention { margin: 0 0 0.6rem; }
.meta { display: block; color: var(--muted); font-size: 0.8rem; }
p { margin: 0.2rem 0 0; color: var(--muted); }
</style>
