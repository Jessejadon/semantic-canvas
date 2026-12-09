<script setup lang="ts">
import type { DataSource, PathErrorData } from '#shared/types/route'

const props = defineProps<{
  failure: PathErrorData
  source: DataSource
}>()
const emit = defineEmits<{ showDmg: [] }>()

const TITLE: Record<PathErrorData['reason'], string> = {
  timeout: 'Time-out',
  noRoute: 'Geen route',
  noWikidataLink: 'Geen Wikidata-koppeling',
  noWikidataRoute: 'Geen route via Wikidata',
  upstream: 'Fout',
  badRequest: 'Fout',
}

const offerDmg = computed(() => props.failure.reason === 'noWikidataRoute' || props.failure.reason === 'noWikidataLink')
</script>

<template>
  <AlertBox
    v-if="props.failure.reason === 'timeout'"
    tone="warn"
    icon="lucide:triangle-alert"
    :title="TITLE.timeout"
  >
    <p>
      {{ props.source === 'wikidata' ? 'Wikidata' : 'Het eindpunt' }} deed er langer dan
      {{ (props.failure.timeoutMs ?? 5000) / 1000 }} seconden over en de query werd afgebroken.
      Probeer andere werken, of schakel over naar Design Museum Gent.
    </p>
  </AlertBox>
  <AlertBox
    v-else
    tone="error"
    :title="TITLE[props.failure.reason]"
  >
    <p>{{ props.failure.message }}</p>
    <AppButton
      v-if="offerDmg"
      variant="ghost"
      size="sm"
      @click="emit('showDmg')"
    >
      Toon DMG-route
    </AppButton>
  </AlertBox>
</template>
