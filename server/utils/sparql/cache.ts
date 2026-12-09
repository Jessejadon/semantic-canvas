// Routes are slow to find and Wikidata rate-limits bursts, so each route is computed once a day at most.
import { createHash } from 'node:crypto'
import type { DataSource, Route, WikidataStrategy } from '#shared/types/route'
import { findDmgRoute, type DmgConfig } from './dmg'
import { NoRouteError, NoWikidataLinkError, NoWikidataRouteError } from './errors'
import { attachImages } from './images'
import { addPredicateWeights } from './weights'
import { findWikidataRoute, type WikidataConfig } from './wikidata'

const ONE_DAY_SECONDS = 60 * 60 * 24
/** Bump when the route-finding rules change. */
const CACHE_VERSION = 7

interface SparqlConfigs {
  dmg: DmgConfig
  wikidata: WikidataConfig
}

/** "No route" is an answer too, and as expensive to find. Timeouts and endpoint errors are not cached. */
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

/** The cached function only runs on a miss, and sets hit to false. */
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
      const route = await addPredicateWeights(configs.dmg, found)
      return { route: { ...route, stats: { ...route.stats, computedAt: new Date().toISOString() } } }
    }
    catch (err) {
      const noRoute = toKnownNoRoute(err)
      if (noRoute) return { noRoute }
      throw err
    }
  },
  {
    name: 'sparql-route',
    maxAge: ONE_DAY_SECONDS,
    swr: false,
    // A route with missing Wikidata labels is shown once, not kept.
    validate: entry => entry.value !== undefined && !('route' in entry.value && entry.value.route.stats.labelsMissing),
    // Hashed: storage drivers treat the ':' and '/' in IRIs as separators.
    getKey: (_configs: SparqlConfigs, source: DataSource, from: string, to: string) =>
      `v${CACHE_VERSION}-${source}-${createHash('sha256').update(`${source}\n${from}\n${to}`).digest('hex').slice(0, 32)}`,
  },
)

export async function findRouteCached(configs: SparqlConfigs, source: DataSource, from: string, to: string): Promise<Route> {
  const probe: CacheProbe = { hit: true }
  const outcome = await cachedRoute(configs, source, from, to, probe)
  if ('noRoute' in outcome) throw toError(outcome.noRoute)
  const route = await attachImages(configs, outcome.route)
  return { ...route, stats: { ...route.stats, cached: probe.hit } }
}
