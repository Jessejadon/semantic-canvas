export type PodSaveState = 'idle' | 'saving' | 'saved' | 'error'

export function usePodSave() {
  const { state: solid, authFetch } = useSolid()
  const state = ref<PodSaveState>('idle')
  const fileUrl = ref('')
  const error = ref('')

  async function save(artworkId: string) {
    const podRoot = solid.value.profile?.podRoot
    if (!podRoot || state.value === 'saving') return
    state.value = 'saving'
    error.value = ''
    try {
      fileUrl.value = await saveArtworkToPod(artworkId, podRoot, await authFetch())
      state.value = 'saved'
    }
    catch (err) {
      console.error('[solid]', err)
      state.value = 'error'
      error.value = 'Bewaren in je Pod is mislukt. Heeft deze app schrijfrechten (en controle over toegang) gekregen bij het inloggen?'
    }
  }

  return { state, fileUrl, error, save }
}
