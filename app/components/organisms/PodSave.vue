<script setup lang="ts">
const props = defineProps<{
  artworkId: string
  /** Save as soon as someone is logged in, instead of waiting for a click. */
  auto?: boolean
}>()

const { state: solid } = useSolid()
const pod = usePodSave()
const loggedIn = computed(() => solid.value.status === 'loggedIn')

watch([loggedIn, () => props.artworkId], ([isIn]) => {
  if (props.auto && isIn) pod.save(props.artworkId)
}, { immediate: true })

// The button is swapped out while saving: after a click, bring focus back to the outcome.
const result = ref<{ $el: HTMLElement } | null>(null)
const retry = ref<{ $el: HTMLElement } | null>(null)
async function saveNow() {
  await pod.save(props.artworkId)
  await nextTick()
  if (pod.state.value === 'saved') result.value?.$el.focus()
  else retry.value?.$el.focus()
}
</script>

<template>
  <!-- Logged out: nothing, the login is in the header. -->
  <div
    v-if="loggedIn"
    class="pod-save"
  >
    <template v-if="pod.state.value === 'saved'">
      <HintText
        ref="result"
        tabindex="-1"
      >
        <Icon name="lucide:check" /> In je Pod
      </HintText>
      <IconLink
        :to="pod.fileUrl.value"
        icon="lucide:file-json"
        external
      >
        JSON-LD
      </IconLink>
      <IconLink
        to="/galerij"
        icon="lucide:images"
      >
        Mijn Galerij
      </IconLink>
    </template>
    <HintText v-else-if="pod.state.value === 'saving'">
      Bewaren in je Pod…
    </HintText>
    <template v-else>
      <AppButton
        ref="retry"
        icon="lucide:hard-drive-upload"
        @click="saveNow"
      >
        {{ pod.state.value === 'error' ? 'Opnieuw proberen' : 'Bewaar in mijn Pod' }}
      </AppButton>
      <HintText
        v-if="pod.state.value === 'error'"
        error
      >
        {{ pod.error.value }}
      </HintText>
    </template>
  </div>
</template>

<style scoped>
.pod-save { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
</style>
