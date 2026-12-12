import type { ArtworkShare } from '#shared/types/activitypub'
import { getArtwork } from '../../../utils/artworks'
import { apContext } from '../../../utils/activitypub/bot'
import { resolveAccount, type RemoteActor } from '../../../utils/activitypub/remote'
import { shareArtwork } from '../../../utils/activitypub/share'
import { getShare } from '../../../utils/activitypub/store'
import { createRateLimit } from '../../../utils/rateLimit'

const rateLimited = createRateLimit(5, 10 * 60 * 1000)

export default defineEventHandler(async (event): Promise<ArtworkShare> => {
  const config = useRuntimeConfig(event)
  const artwork = getArtwork(getRouterParam(event, 'id') ?? '', config.public.siteUrl)
  if (!artwork) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden' })
  if (rateLimited(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')) {
    throw createError({ statusCode: 429, statusMessage: 'Te veel deelpogingen na elkaar. Probeer het over enkele minuten opnieuw.' })
  }

  const ctx = apContext(event)
  const body = await readBody<{ mention?: unknown }>(event).catch(() => null)
  const account = typeof body?.mention === 'string' ? body.mention.trim().slice(0, 300) : ''
  // A mention only matters for a new post: an existing Note is never changed.
  let mention: RemoteActor | null = null
  if (account && !getShare(artwork.id)) {
    mention = await resolveAccount(account, ctx).catch(() => null)
    if (!mention) throw createError({ statusCode: 400, statusMessage: `${account} werd niet gevonden. Gebruik de vorm @naam@server.` })
  }

  let share: ArtworkShare
  try {
    share = await shareArtwork(artwork, ctx, config.activitypub.targetAccount, config.public.siteUrl, mention)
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
