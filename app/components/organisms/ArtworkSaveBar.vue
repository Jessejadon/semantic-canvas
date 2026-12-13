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

// The disabled button drops keyboard focus: hand it to the new link instead.
const pageLink = ref<{ $el: HTMLElement } | null>(null)
watch(() => props.state, async (state) => {
  const active = document.activeElement as HTMLButtonElement | null
  if (state !== 'saved' || (active && active !== document.body && !active.disabled)) return
  await nextTick()
  pageLink.value?.$el.focus()
})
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
    <span
      class="visually-hidden"
      aria-live="polite"
    >{{ props.state === 'saved' ? 'Kunstwerk opgeslagen.' : '' }}</span>
    <IconLink
      v-if="props.state === 'saved' && props.page"
      ref="pageLink"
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
  </div>
</template>

<style scoped>
.artwork-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-top: -0.75rem; }
</style>
