// POST /api/artworks { from, to, source, png, positions } → save the canvas as a public artwork.
// The route itself is looked up again on the server (normally a cache hit), so a client can only
// choose the composition, never invent the semantic route it claims to show.
import type { NodePosition, SaveArtworkRequest } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import { createArtwork, decodePng, MAX_PNG_BYTES } from '../utils/artworks'
import { findRouteCached } from '../utils/sparql/cache'
import { sparqlConfig } from '../utils/sparql/config'
import { isDmgWork } from '../utils/sparql/dmg'

const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_MAX = 10
/** Save times per client IP, in memory only: the IP is never written to disk. */
const recentSaves = new Map<string, number[]>()

function rateLimited(ip: string): boolean {
  const now = Date.now()
  const times = (recentSaves.get(ip) ?? []).filter(t => now - t < RATE_WINDOW_MS)
  if (times.length >= RATE_MAX) {
    recentSaves.set(ip, times)
    return true
  }
  times.push(now)
  recentSaves.set(ip, times)
  // Forget clients whose window has passed, so the map cannot grow without bound.
  if (recentSaves.size > 1000) {
    for (const [key, list] of recentSaves) if (list.every(t => now - t >= RATE_WINDOW_MS)) recentSaves.delete(key)
  }
  return false
}

/** Positions for nodes of this route only, normalized to the canvas (0–1). */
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
  // The PNG arrives base64-encoded: about 4/3 of its size, plus the rest of the body.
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

  const artwork = createArtwork(route, image, validPositions(body?.positions, route), useRuntimeConfig(event).public.siteUrl)
  setResponseStatus(event, 201)
  setResponseHeader(event, 'Location', artwork.url)
  return { id: artwork.id, url: artwork.url, imageUrl: artwork.imageUrl }
})
