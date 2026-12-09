<script setup lang="ts">
import type { SavedPair } from '#shared/types/route'

const props = defineProps<{ open?: boolean }>()
const emit = defineEmits<{ open: [pair: SavedPair] }>()

const { pairs, loaded, remove } = useSavedPairs()
</script>

<template>
  <FoldSection
    class="saved"
    title="Bewaarde verbindingen"
    icon="lucide:bookmark"
    :open="props.open"
  >
    <template #summary>
      <AppPill v-if="loaded && pairs.length">
        {{ pairs.length }}
      </AppPill>
    </template>

    <!-- Rendered only once localStorage is read, so the empty hint never flashes. -->
    <template v-if="loaded">
      <HintText v-if="!pairs.length">
        Nog niets bewaard. Kies twee werken en klik op ‘Bewaar verbinding’.
      </HintText>
      <ul v-else>
        <SavedPairItem
          v-for="pair in pairs"
          :key="pair.from.id + pair.to.id"
          :pair="pair as SavedPair"
          @open="emit('open', pair as SavedPair)"
          @remove="remove(pair as SavedPair)"
        />
      </ul>
    </template>
  </FoldSection>
</template>

<style scoped>
ul { display: flex; flex-direction: column; gap: 0.4rem; margin: 0; padding: 0; list-style: none; }
</style>
