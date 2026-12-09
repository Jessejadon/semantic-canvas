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
</script>

<template>
  <div
    v-if="solid.status !== 'pending'"
    class="pod-save"
  >
    <HintText v-if="!loggedIn">
      Log in met Solid om {{ props.auto ? 'je kunstwerken ook' : 'dit kunstwerk' }} in je eigen Pod te bewaren.
    </HintText>
    <template v-else-if="pod.state.value === 'saved'">
      <HintText>
        <Icon name="lucide:check" /> Bewaard in je Pod, openbaar leesbaar.
      </HintText>
      <IconLink
        :to="pod.fileUrl.value"
        icon="lucide:file-json"
        external
      >
        JSON-LD in je Pod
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
        icon="lucide:hard-drive-upload"
        @click="pod.save(props.artworkId)"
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
.pod-save { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; }
</style>
