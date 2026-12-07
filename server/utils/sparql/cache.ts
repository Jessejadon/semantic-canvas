// Server-side route cache. Switching the source back and forth, reloading the page or (later) rendering
// an artwork page must not re-run the SPARQL queries: they are slow and Wikidata rate-limits bursts (HTTP 429).
import { createHash } from 'node:crypto'
import type { DataSource, Route, WikidataStrategy } from '#shared/types/route'
import { findDmgRoute, type DmgConfig } from './dmg'
import { NoRouteError, NoWikidataLinkError, NoWikidataRouteError } from './errors'
import { attachImages } from './images'
import { addPredicateWeights } from './weights'
import { findWikidataRoute, type WikidataConfig } from './wikidata'

const ONE_DAY_SECONDS = 60 * 60 * 24
/** Bump when the route-finding rules change, so routes cached under the old rules are not served. */
const CACHE_VERSION = 7

interface SparqlConfigs {
  dmg: DmgConfig
  wikidata: WikidataConfig
}

/**
 * "There is no route" is an answer too, and just as expensive to find. These outcomes are cached;
 * timeouts and endpoint errors are not, because they say nothing about the two works.
 */
type KnownNoRoute
  = | { reason: 'noRoute', message: string }
    | { reason: 'noWikidataLink', work: string }
    | { reason: 'noWikidataRoute', sharedHubs: string[], tried: WikidataStrategy[] }

type Outcome = { route: Route } | { noRoute: KnownNoRoute }

function toKnownNoRoute(err: unknown): KnownNoRoute | null {
  if (err instanceof NoWikidataRouteError) return { reason: 'noWikidataRoute', sharedHubs: err.sharedHubs, tried: err.tried }
  if (err instanceof NoWikidataLinkError) return { reason: 'noWikidataLink', work: err.work }
  if (err instanceof NoRouteError) return { reason: 'noRoute', message: err.message }
  return null
}

function toError(noRoute: KnownNoRoute): Error {
  switch (noRoute.reason) {
    case 'noWikidataRoute': return new NoWikidataRouteError(noRoute.sharedHubs, noRoute.tried)
    case 'noWikidataLink': return new NoWikidataLinkError(noRoute.work)
    case 'noRoute': return new NoRouteError(noRoute.message)
  }
}

/** Set to false by the cached function when it actually runs, i.e. on a cache miss. */
interface CacheProbe {
  hit: boolean
}

const cachedRoute = defineCachedFunction(
  async (configs: SparqlConfigs, source: DataSource, from: string, to: string, probe: CacheProbe): Promise<Outcome> => {
    probe.hit = false
    try {
      const found = source === 'dmg'
        ? await findDmgRoute(configs.dmg, from, to)
        : await findWikidataRoute(configs.dmg, configs.wikidata, from, to)
      // Same weighting for both sources, so the canvas compares like with like (goal 3).
      const route = await addPredicateWeights(configs.dmg, found)
      return { route: { ...route, stats: { ...route.stats, computedAt: new Date().toISOString() } } }
    }
    catch (err) {
      const noRoute = toKnownNoRoute(err)
      if (noRoute) return { noRoute }
      throw err // timeouts and endpoint errors: not cached
    }
  },
  {
    name: 'sparql-route',
    maxAge: ONE_DAY_SECONDS,
    // No stale-while-revalidate: an expired route is recomputed in the request, not silently in the background.
    swr: false,
    // A route whose Wikidata labels could not be fetched is shown once, but not kept: the next request retries.
    validate: entry => entry.value !== undefined && !('route' in entry.value && entry.value.route.stats.labelsMissing),
    // Only source + direction identify a route. Hashed because IRIs contain ':' and '/', which storage drivers treat as separators.
    getKey: (_configs: SparqlConfigs, source: DataSource, from: string, to: string) =>
      `v${CACHE_VERSION}-${source}-${createHash('sha256').update(`${source}\n${from}\n${to}`).digest('hex').slice(0, 32)}`,
  },
)

/**
 * Route between two DMG works, served from the cache when possible.
 * Routes and definite "no route" answers are cached; the latter are thrown again as their original error.
 * The works' photos are attached afterwards, from their own cache.
 * Timeouts and endpoint errors are not stored, so the next attempt queries the endpoints again
 * (and can show the timeout warning again).
 */
export async function findRouteCached(configs: SparqlConfigs, source: DataSource, from: string, to: string): Promise<Route> {
  // Two simultaneous identical requests share one computation; the second then reports cached: true
  // even though it waited for that computation. Good enough for a "served from cache" indicator.
  const probe: CacheProbe = { hit: true }
  const outcome = await cachedRoute(configs, source, from, to, probe)
  if ('noRoute' in outcome) throw toError(outcome.noRoute)
  // Photos are looked up per work with a cache of their own (images.ts), so a cached route gets them too.
  const route = await attachImages(configs, outcome.route)
  return { ...route, stats: { ...route.stats, cached: probe.hit } }
}
