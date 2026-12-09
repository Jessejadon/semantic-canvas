import type { ArtworkShare } from '#shared/types/activitypub'
import { getArtwork } from '../../../utils/artworks'
import { apContext } from '../../../utils/activitypub/bot'
import { shareArtwork } from '../../../utils/activitypub/share'
import { createRateLimit } from '../../../utils/rateLimit'

const rateLimited = createRateLimit(5, 10 * 60 * 1000)

export default defineEventHandler(async (event): Promise<ArtworkShare> => {
  const config = useRuntimeConfig(event)
  const artwork = getArtwork(getRouterParam(event, 'id') ?? '', config.public.siteUrl)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden' })
  if (rateLimited(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')) {
    throw createError({ statusCode: 429, statusMessage: 'Te veel deelpogingen na elkaar. Probeer het over enkele minuten opnieuw.' })
  }

  let share: ArtworkShare
  try {
    share = await shareArtwork(artwork, apContext(event), config.activitypub.targetAccount, config.public.siteUrl)
  }
  catch (err) {
    console.error('[activitypub] share', err)
    throw createError({ statusCode: 502, statusMessage: 'Delen op de Fediverse is mislukt. Probeer het later opnieuw.' })
  }
  if (share.status !== null && share.status >= 300) {
    throw createError({ statusCode: 502, statusMessage: `De Fediverse-server weigerde het bericht (HTTP ${share.status}).` })
  }
  return share
})
