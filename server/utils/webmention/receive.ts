import { type FetchOptions, readText, safeFetch } from '../safeFetch'
import { linksTo, pageMeta } from './html'
import { finishMention, pendingMention } from './store'

/** Runs after the 202: fetches the source and keeps the mention only if it really links to the target. */
export async function verifyMention(id: number, options: FetchOptions): Promise<void> {
  const mention = pendingMention(id)
  if (!mention) return
  try {
    const { response, url } = await safeFetch(mention.source, options, { headers: { Accept: 'text/html, text/plain;q=0.5' } })
    if (!response.ok) {
      await response.body?.cancel()
      return finishMention(id, response.status === 410 ? 'deleted' : 'rejected')
    }
    const body = await readText(response)
    const html = (response.headers.get('content-type') ?? '').includes('html')
    const linked = html ? linksTo(body, url, mention.target) : body.includes(mention.target)
    finishMention(id, linked ? 'verified' : 'rejected', linked && html ? pageMeta(body) : undefined)
  }
  catch (err) {
    console.warn('[webmention] verify', mention.source, err instanceof Error ? err.message : err)
    finishMention(id, 'rejected')
  }
}
