<script setup lang="ts">
import type { PhotoCredit } from '~/utils/photoCredits'

const props = defineProps<{
  credits: PhotoCredit[]
  expanded: boolean
  canRestore: boolean
}>()
const overlay = defineModel<boolean>('overlay', { required: true })
const emit = defineEmits<{ restore: [], toggleExpanded: [] }>()
</script>

<template>
  <div class="toolbar">
    <details
      v-if="props.credits.length"
      class="credits"
    >
      <summary>
        <Icon name="lucide:camera" />
        Fotocredits ({{ props.credits.length }})
      </summary>
      <PhotoCreditList
        :credits="props.credits"
        link-works
      />
    </details>
    <AppButton
      v-if="props.canRestore"
      size="sm"
      icon="lucide:undo-2"
      class="restore"
      @click="emit('restore')"
    >
      Herstel compositie
    </AppButton>
    <AppButton
      size="sm"
      class="overlay-toggle"
      :icon="overlay ? 'lucide:play' : 'lucide:tags'"
      :pressed="overlay"
      @click="overlay = !overlay"
    >
      {{ overlay ? 'Hervat simulatie' : 'Semantic Overlay' }}
    </AppButton>
    <AppButton
      size="sm"
      class="expand-toggle"
      :icon="props.expanded ? 'lucide:minimize-2' : 'lucide:maximize-2'"
      @click="emit('toggleExpanded')"
    >
      {{ props.expanded ? 'Sluiten' : 'Vergroot' }}
    </AppButton>
  </div>
</template>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: flex-end; gap: 0.5rem 1rem; }
.credits { flex: 1; min-width: 14rem; color: var(--muted); font-size: 0.8rem; }
summary { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.45rem 0; cursor: pointer; }
.credits ul { margin-top: 0.25rem; }
</style>
