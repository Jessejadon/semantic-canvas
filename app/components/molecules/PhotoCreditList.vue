<script setup lang="ts">
import type { PhotoCredit } from '~/utils/photoCredits'

const props = defineProps<{
  credits: PhotoCredit[]
  /** Link each work to its own page. */
  linkWorks?: boolean
}>()
</script>

<template>
  <ul class="credits">
    <li
      v-for="credit in props.credits"
      :key="credit.id"
    >
      <a
        v-if="props.linkWorks"
        :href="credit.page"
        target="_blank"
        rel="noopener"
      >{{ credit.work }}</a>
      <template v-else>
        {{ credit.work }}
      </template>
      <template v-if="credit.credit">
        · {{ credit.credit }}
      </template>
      <template v-if="credit.license">
        · <a
          :href="credit.license"
          target="_blank"
          rel="noopener license"
        >{{ licenseLabel(credit.license) }}</a>
      </template>
    </li>
  </ul>
</template>

<style scoped>
.credits { margin: 0; padding-left: 1.1rem; color: var(--muted); }
li { margin: 0.15rem 0; }
a { color: inherit; }
</style>
