// Receives Webmentions (https://www.w3.org/TR/webmention/) for artwork pages; the check runs after the reply.
import { artworkPath, getArtwork } from '../utils/artworks'
import { createRateLimit } from '../utils/rateLimit'
import { fetchOptions } from '../utils/webmention/fetch'
import { verifyMention } from '../utils/webmention/receive'
import { saveMention } from '../utils/webmention/store'

const rateLimited = createRateLimit(20, 10 * 60 * 1000)

function httpUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2048) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  }
  catch {
    return null
  }
}

function fail(statusCode: number, message: string): never {
  throw createError({ statusCode, statusMessage: message })
}

export default defineEventHandler(async (event) => {
  if (rateLimited(getRequestIP(event, { xForwardedFor: true }) ?? 'unknown')) fail(429, 'Too many Webmentions, try again later')
  const body = await readBody<Record<string, unknown>>(event).catch(() => null)
  const source = httpUrl(body?.source)
  const target = httpUrl(body?.target)
  if (!source || !target) fail(400, 'source and target must be http(s) URLs')
  if (source.href === target.href) fail(400, 'source and target must differ')

  const config = useRuntimeConfig(event)
  const site = new URL(config.public.siteUrl)
  const id = target.pathname.match(/^\/art\/([^/]+)\/?$/)?.[1] ?? ''
  const artwork = target.origin === site.origin ? getArtwork(id, config.public.siteUrl) : null
  if (!artwork || target.pathname.replace(/\/$/, '') !== artworkPath(artwork.id)) fail(400, 'target is not an artwork on this site')

  const mentionId = saveMention(artwork.id, source.href, target.href)
  verifyMention(mentionId, fetchOptions(config)).catch(err => console.error('[webmention] verify', err))

  setResponseStatus(event, 202)
  setResponseHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  return 'Webmention accepted: the source will be checked for a link to the target.\n'
})
