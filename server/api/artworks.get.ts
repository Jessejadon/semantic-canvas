import type { ArtworkSummary } from '#shared/types/artwork'
import { listArtworks } from '../utils/artworks'

export default defineEventHandler((event): ArtworkSummary[] => {
  const limit = Number(getQuery(event).limit ?? 20)
  return listArtworks(useRuntimeConfig(event).public.siteUrl, Number.isFinite(limit) ? limit : 20)
})
