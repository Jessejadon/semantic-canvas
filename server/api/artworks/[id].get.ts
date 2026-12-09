import type { ArtworkShare } from '#shared/types/activitypub'
import type { Artwork } from '#shared/types/artwork'
import type { Mention, SentMention } from '#shared/types/webmention'
import { getShare } from '../../utils/activitypub/store'
import { artworkToJsonLd, getArtwork, type ArtworkJsonLd } from '../../utils/artworks'
import { sentMentions, verifiedMentions } from '../../utils/webmention/store'

export interface ArtworkResponse {
  artwork: Artwork
  jsonld: ArtworkJsonLd
  mentions: Mention[]
  sent: SentMention[]
  share: ArtworkShare | null
}

export default defineEventHandler((event): ArtworkResponse => {
  const { siteUrl } = useRuntimeConfig(event).public
  const artwork = getArtwork(getRouterParam(event, 'id') ?? '', siteUrl)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden' })
  return {
    artwork,
    jsonld: artworkToJsonLd(artwork, siteUrl),
    mentions: verifiedMentions(artwork.id),
    sent: sentMentions(artwork.id),
    share: getShare(artwork.id),
  }
})
