import type { PodArtwork } from '~/utils/solidPod'

/** The artworks in the logged-in user's Pod, loaded once the session is known. */
export function usePodGallery() {
  const { state: solid, authFetch } = useSolid()
  const items = ref<PodArtwork[]>([])
  const loading = ref(false)
  const error = ref('')

  async function load() {
    const podRoot = solid.value.profile?.podRoot
    if (!podRoot) return
    loading.value = true
    error.value = ''
    try {
      items.value = await listPodArtworks(podRoot, await authFetch())
    }
    catch (err) {
      console.error('[solid]', err)
      error.value = 'Je galerij kon niet uit je Pod gelezen worden.'
    }
    finally {
      loading.value = false
    }
  }

  watch(() => solid.value.status, status => (status === 'loggedIn' ? load() : (items.value = [])), { immediate: true })

  return { items, loading, error, load }
}
