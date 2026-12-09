import type { Ref } from 'vue'
import type { Route } from '#shared/types/route'
import type { CanvasApi } from '~/utils/canvas/types'

export type ArtworkSaveState = 'idle' | 'saving' | 'saved' | 'error'

/** Saves what the canvas shows for `route` as a public artwork. A new route can be saved again. */
export function useArtworkSave(route: Ref<Route | undefined>) {
  const state = ref<ArtworkSaveState>('idle')
  const error = ref('')
  const page = ref('')
  const id = ref('')
  let canvas: CanvasApi | undefined

  watch(route, () => {
    state.value = 'idle'
    error.value = ''
    page.value = ''
    id.value = ''
  })

  function attachCanvas(api: CanvasApi) {
    canvas = api
  }

  async function save() {
    const saving = route.value
    if (!saving || !canvas || state.value === 'saving') return
    state.value = 'saving'
    error.value = ''
    try {
      const { png, positions } = await canvas.exportArtwork()
      const saved = await $fetch('/api/artworks', {
        method: 'POST',
        body: { from: saving.nodes[0]!.id, to: saving.nodes.at(-1)!.id, source: saving.source, png, positions },
      })
      if (route.value !== saving) return
      state.value = 'saved'
      page.value = `/art/${saved.id}`
      id.value = saved.id
    }
    catch (err) {
      if (route.value !== saving) return
      state.value = 'error'
      error.value = (err as { statusMessage?: string }).statusMessage ?? 'Het kunstwerk kon niet worden opgeslagen.'
    }
  }

  return { state, error, page, id, attachCanvas, save }
}
