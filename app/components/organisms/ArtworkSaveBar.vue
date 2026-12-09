<script setup lang="ts">
import type { ArtworkSaveState } from '~/composables/useArtworkSave'

const props = defineProps<{
  state: ArtworkSaveState
  error: string
  page: string
  disabled?: boolean
}>()
const emit = defineEmits<{ save: [] }>()

const LABEL: Record<ArtworkSaveState, string> = {
  idle: 'Opslaan als kunstwerk',
  saving: 'Opslaan…',
  saved: 'Opgeslagen',
  error: 'Opslaan als kunstwerk',
}
const ICON: Record<ArtworkSaveState, string> = {
  idle: 'lucide:image-down',
  saving: 'lucide:loader',
  saved: 'lucide:check',
  error: 'lucide:image-down',
}
</script>

<template>
  <div class="artwork-bar">
    <AppButton
      :icon="ICON[props.state]"
      :disabled="props.disabled || props.state === 'saving' || props.state === 'saved'"
      @click="emit('save')"
    >
      {{ LABEL[props.state] }}
    </AppButton>
    <IconLink
      v-if="props.state === 'saved' && props.page"
      :to="props.page"
      trailing-icon="lucide:arrow-right"
      class="artwork-link"
    >
      Bekijk kunstwerk
    </IconLink>
    <HintText
      v-else-if="props.state === 'error'"
      error
    >
      {{ props.error }}
    </HintText>
    <HintText v-else>
      Bewaart het canvas zoals je het nu ziet, openbaar en met de route erbij.
    </HintText>
  </div>
</template>

<style scoped>
.artwork-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-top: -0.75rem; }
</style>
