// Fetches URLs that strangers choose (Webmention sources, Fediverse actors): private and local addresses stay out of reach.
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'

const TIMEOUT_MS = 5000
const MAX_BYTES = 1024 * 1024
const MAX_REDIRECTS = 5

const PRIVATE = new BlockList()
for (const [net, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  PRIVATE.addSubnet(net, prefix, 'ipv4')
}
for (const [net, prefix] of [['::', 127], ['fc00::', 7], ['fe80::', 10]] as const) {
  PRIVATE.addSubnet(net, prefix, 'ipv6')
}

export interface FetchOptions {
  userAgent: string
  /** Hosts allowed even on a local address: our own, plus any in NUXT_FETCH_PRIVATE_HOSTS (e.g. a local Mastodon). */
  trustedHosts: string[]
}

export function fetchOptions(config: {
  sparql: { userAgent: string }
  fetch: { privateHosts: string }
  public: { siteUrl: string }
}): FetchOptions {
  const extra = config.fetch.privateHosts.split(',').map(host => host.trim()).filter(Boolean)
  return { userAgent: config.sparql.userAgent, trustedHosts: [new URL(config.public.siteUrl).host, ...extra] }
}

interface Request {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
}

async function isPublicHost(hostname: string): Promise<boolean> {
  const host = hostname.replace(/^\[|\]$/g, '')
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true })
  return addresses.length > 0
    && addresses.every(({ address, family }) => !PRIVATE.check(address, family === 6 ? 'ipv6' : 'ipv4'))
}

/** Follows GET redirects by hand, so every hop gets the same host check. */
export async function safeFetch(url: string, options: FetchOptions, request: Request = {}): Promise<{ response: Response, url: string }> {
  let current = new URL(url)
  for (let hop = 0; ; hop++) {
    if (current.protocol !== 'http:' && current.protocol !== 'https:') throw new Error(`Not an http(s) URL: ${current.href}`)
    if (!options.trustedHosts.includes(current.host) && !(await isPublicHost(current.hostname))) {
      throw new Error(`Not a public host: ${current.host}`)
    }
    const response = await fetch(current, {
      method: request.method ?? 'GET',
      body: request.body,
      headers: { 'User-Agent': options.userAgent, ...request.headers },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const location = response.headers.get('location')
    const redirect = response.status >= 300 && response.status < 400 && location
    if (!redirect || request.method === 'POST') return { response, url: current.href }
    await response.body?.cancel()
    if (hop >= MAX_REDIRECTS) throw new Error(`Too many redirects: ${url}`)
    current = new URL(location, current)
  }
}

/** At most 1 MB: enough for a page's links and head, or an actor document. */
export async function readText(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  await reader.cancel().catch(() => {})
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, MAX_BYTES))
}
