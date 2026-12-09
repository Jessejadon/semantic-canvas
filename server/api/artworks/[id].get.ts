// GET /api/artworks/:id → one saved artwork (route snapshot, composition and image URL) and its JSON-LD.
import type { Artwork } from '#shared/types/artwork'
import { artworkToJsonLd, getArtwork, type ArtworkJsonLd } from '../../utils/artworks'

export default defineEventHandler((event): { artwork: Artwork, jsonld: ArtworkJsonLd } => {
  const { siteUrl } = useRuntimeConfig(event).public
  const artwork = getArtwork(getRouterParam(event, 'id') ?? '', siteUrl)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden' })
  return { artwork, jsonld: artworkToJsonLd(artwork, siteUrl) }
})
