import type { Ref } from 'vue'
import type { ArtworkShare } from '#shared/types/activitypub'

/** Posts an artwork to the Fediverse through the bot; `mention` (@name@server) is tagged in a new post. */
export function useArtworkShare(artworkId: Ref<string>, initial: Ref<ArtworkShare | null>) {
  const share = ref<ArtworkShare | null>(initial.value)
  const sharing = ref(false)
  const error = ref('')

  async function shareNow(mention = '') {
    if (sharing.value) return
    sharing.value = true
    error.value = ''
    try {
      share.value = await $fetch<ArtworkShare>(`/api/artworks/${encodeURIComponent(artworkId.value)}/share`, {
        method: 'POST',
        body: { mention: mention.trim() },
      })
    }
    catch (err) {
      error.value = (err as { statusMessage?: string }).statusMessage ?? 'Delen op de Fediverse is mislukt.'
    }
    finally {
      sharing.value = false
    }
  }

  return { share, sharing, error, shareNow }
}
