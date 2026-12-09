import type { Artwork } from '#shared/types/artwork'
import { type FetchOptions, readText, safeFetch } from '../safeFetch'
import { resolveUrl, webmentionLinkIn } from './html'
import { finishSent, recordSent, type SendResult } from './store'

function webmentionLinkHeader(header: string | null, base: string): string | null {
  for (const [, href, params] of (header ?? '').matchAll(/<([^>]*)>\s*((?:;[^;,]*)*)/g)) {
    const rel = params!.match(/;\s*rel\s*=\s*(?:"([^"]*)"|([^\s;]+))/i)
    if ((rel?.[1] ?? rel?.[2] ?? '').toLowerCase().split(/\s+/).includes('webmention')) return resolveUrl(href!, base)
  }
  return null
}

/** The Link header wins over the HTML. */
export async function discoverEndpoint(target: string, options: FetchOptions): Promise<string | null> {
  const { response, url } = await safeFetch(target, options, { headers: { Accept: 'text/html' } })
  const fromHeader = webmentionLinkHeader(response.headers.get('link'), url)
  if (fromHeader || !(response.headers.get('content-type') ?? '').includes('html')) {
    await response.body?.cancel()
    return fromHeader
  }
  return webmentionLinkIn(await readText(response), url)
}

export async function sendWebmention(source: string, target: string, options: FetchOptions): Promise<SendResult> {
  const endpoint = await discoverEndpoint(target, options)
  if (!endpoint) return { status: 'no-endpoint' }
  const { response } = await safeFetch(endpoint, options, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ source, target }).toString(),
  })
  // A refusal usually says why in its body.
  const reason = response.ok ? '' : (await readText(response)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)
  if (response.ok) await response.body?.cancel()
  const location = response.headers.get('location')
  return {
    status: response.ok ? 'accepted' : 'failed',
    endpoint,
    httpStatus: response.status,
    ...(location ? { location: resolveUrl(location, endpoint) ?? location } : {}),
    ...(reason ? { error: reason } : {}),
  }
}

/** Recorded first: the artwork page must link to the target by the time the receiver checks it. */
export function pingOnCreate(artwork: Artwork, configuredTarget: string, options: FetchOptions) {
  // Receivers compare the target exactly: "https://host" and "https://host/" are different strings to them.
  const target = resolveUrl(configuredTarget, 'invalid:') ?? configuredTarget
  const id = recordSent(artwork.id, target)
  sendWebmention(artwork.url, target, options)
    .catch((err): SendResult => {
      const error = err instanceof Error ? err.message : String(err)
      console.warn('[webmention] send', target, error)
      return { status: 'failed', error }
    })
    .then((result) => {
      finishSent(id, result)
      console.info('[webmention] sent', artwork.url, '→', target, result)
    })
}
