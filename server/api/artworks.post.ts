// The route is looked up again (normally a cache hit): a client chooses the composition, never the route.
import type { NodePosition, SaveArtworkRequest } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import { createArtwork, decodePng, MAX_PNG_BYTES } from '../utils/artworks'
import { findRouteCached } from '../utils/sparql/cache'
import { sparqlConfig } from '../utils/sparql/config'
import { isDmgWork } from '../utils/sparql/dmg'
import { createRateLimit } from '../utils/rateLimit'
import { fetchOptions } from '../utils/webmention/fetch'
import { pingOnCreate } from '../utils/webmention/send'

const rateLimited = createRateLimit(10, 10 * 60 * 1000)

function validPositions(value: unknown, route: Route): NodePosition[] | undefined {
  if (!Array.isArray(value)) return undefined
  const ids = new Set(route.nodes.map(n => n.id))
  const positions = value.filter((p): p is NodePosition =>
    typeof p === 'object' && p !== null
    && typeof p.id === 'string' && ids.has(p.id)
    && typeof p.x === 'number' && p.x >= 0 && p.x <= 1
    && typeof p.y === 'number' && p.y >= 0 && p.y <= 1)
  return positions.length === ids.size ? positions.map(({ id, x, y }) => ({ id, x, y })) : undefined
}

export default defineEventHandler(async (event) => {
  // Base64 is about 4/3 of the PNG's size.
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_PNG_BYTES * 1.4) {
    throw createError({ statusCode: 413, statusMessage: 'De afbeelding is te groot' })
  }
  const body = await readBody<Partial<SaveArtworkRequest>>(event)
  const { from, to, source, png } = body ?? {}
  if (typeof from !== 'string' || typeof to !== 'string' || !isDmgWork(from) || !isDmgWork(to) || from === to) {
    throw createError({ statusCode: 400, statusMessage: 'from and to must be two different Design Museum Gent work IRIs' })
  }
  if (source !== 'dmg' && source !== 'wikidata') throw createError({ statusCode: 400, statusMessage: 'source must be "dmg" or "wikidata"' })
  const image = typeof png === 'string' ? decodePng(png) : null
  if (!image) throw createError({ statusCode: 400, statusMessage: 'png must be a PNG data URL' })

  if (rateLimited(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')) {
    throw createError({ statusCode: 429, statusMessage: 'Te veel kunstwerken na elkaar opgeslagen. Probeer het over enkele minuten opnieuw.' })
  }

  let route: Route
  try {
    route = await findRouteCached(sparqlConfig(event), source, from, to)
  }
  catch (err) {
    console.error('[artworks]', err)
    throw createError({ statusCode: 502, statusMessage: 'De route kon niet opnieuw worden opgehaald. Probeer het opnieuw.' })
  }

  const config = useRuntimeConfig(event)
  const artwork = createArtwork(route, image, validPositions(body?.positions, route), config.public.siteUrl)
  if (config.webmention.pingTarget) pingOnCreate(artwork, config.webmention.pingTarget, fetchOptions(config))
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', artwork.url)
  return { id: artwork.id, url: artwork.url, imageUrl: artwork.imageUrl }
})
