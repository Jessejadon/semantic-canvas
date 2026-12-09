<script setup lang="ts">
import type { DataSource, WorkSearchResult } from '#shared/types/route'

const props = defineProps<{ busy: boolean }>()
const from = defineModel<WorkSearchResult | null>('from', { required: true })
const to = defineModel<WorkSearchResult | null>('to', { required: true })
const source = defineModel<DataSource>('source', { required: true })
const emit = defineEmits<{ search: [] }>()

const savedPairs = useSavedPairs()
const samePick = computed(() => !!from.value && !!to.value && from.value.id === to.value.id)
const validPair = computed(() => !!from.value && !!to.value && !samePick.value)
const pairSaved = computed(() => validPair.value && savedPairs.isSaved(from.value!.id, to.value!.id))

function savePair() {
  if (validPair.value) savedPairs.save(from.value!, to.value!)
}
</script>

<template>
  <form
    class="controls"
    @submit.prevent="emit('search')"
  >
    <div class="works">
      <WorkSearch
        v-model="from"
        label="Vertrekwerk"
        :exclude="to?.id"
      />
      <WorkSearch
        v-model="to"
        label="Bestemmingswerk"
        :exclude="from?.id"
      />
    </div>
    <div class="actions">
      <SourceToggle v-model="source" />
      <div class="buttons">
        <AppButton
          class="save"
          :icon="pairSaved ? 'lucide:bookmark-check' : 'lucide:bookmark-plus'"
          :disabled="!validPair || pairSaved"
          @click="savePair"
        >
          {{ pairSaved ? 'Bewaard' : 'Bewaar verbinding' }}
        </AppButton>
        <AppButton
          type="submit"
          variant="primary"
          :disabled="!validPair || props.busy"
        >
          Zoek route
        </AppButton>
      </div>
    </div>
    <HintText v-if="samePick">
      Kies twee verschillende werken.
    </HintText>
  </form>
</template>

<style scoped>
.controls { display: flex; flex-direction: column; gap: 1rem; }
.works { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
