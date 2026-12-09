// GET /api/artworks/:id → one saved artwork (route snapshot, composition and image URL).
import type { Artwork } from '#shared/types/artwork'
import { getArtwork } from '../../utils/artworks'

export default defineEventHandler((event): Artwork => {
  const artwork = getArtwork(getRouterParam(event, 'id') ?? '', useRuntimeConfig(event).public.siteUrl)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden' })
  return artwork
})
