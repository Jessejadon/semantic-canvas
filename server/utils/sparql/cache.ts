// Server-side route cache. Switching the source back and forth, reloading the page or (later) rendering
// an artwork page must not re-run the SPARQL queries: they are slow and Wikidata rate-limits bursts (HTTP 429).
import { createHash } from 'node:crypto'
import type { DataSource, Route } from '#shared/types/route'
import { findDmgRoute, type DmgConfig } from './dmg'
import { findWikidataRoute, type WikidataConfig } from './wikidata'

const ONE_DAY_SECONDS = 60 * 60 * 24
/** Bump when the route-finding rules change, so routes cached under the old rules are not served. */
const CACHE_VERSION = 4

interface SparqlConfigs {
  dmg: DmgConfig
  wikidata: WikidataConfig
}

/** Set to false by the cached function when it actually runs, i.e. on a cache miss. */
interface CacheProbe {
  hit: boolean
}

const cachedRoute = defineCachedFunction(
  async (configs: SparqlConfigs, source: DataSource, from: string, to: string, probe: CacheProbe): Promise<Route> => {
    probe.hit = false
    const route = source === 'dmg'
      ? await findDmgRoute(configs.dmg, from, to)
      : await findWikidataRoute(configs.dmg, configs.wikidata, from, to)
    return { ...route, stats: { ...route.stats, computedAt: new Date().toISOString() } }
  },
  {
    name: 'sparql-route',
    maxAge: ONE_DAY_SECONDS,
    // No stale-while-revalidate: an expired route is recomputed in the request, not silently in the background.
    swr: false,
    // A route whose Wikidata labels could not be fetched is shown once, but not kept: the next request retries.
    validate: entry => entry.value !== undefined && !entry.value.stats.labelsMissing,
    // Only source + direction identify a route. Hashed because IRIs contain ':' and '/', which storage drivers treat as separators.
    getKey: (_configs: SparqlConfigs, source: DataSource, from: string, to: string) =>
      `v${CACHE_VERSION}-${source}-${createHash('sha256').update(`${source}\n${from}\n${to}`).digest('hex').slice(0, 32)}`,
  },
)

/**
 * Route between two DMG works, served from the cache when possible.
 * Only successful routes are cached: a timeout or "no route" throws, nothing is stored,
 * so the next attempt queries the endpoints again (and can show the timeout warning again).
 */
export async function findRouteCached(configs: SparqlConfigs, source: DataSource, from: string, to: string): Promise<Route> {
  // Two simultaneous identical requests share one computation; the second then reports cached: true
  // even though it waited for that computation. Good enough for a "served from cache" indicator.
  const probe: CacheProbe = { hit: true }
  const route = await cachedRoute(configs, source, from, to, probe)
  return { ...route, stats: { ...route.stats, cached: probe.hit } }
}
