// Predicate weight per route step (Generative Art goal 2): how rare the concrete link is.
// weight = log(N / n) / log(N), with N = all DMG works and n = the DMG works that share the step's hub.
// 1 = a hub only one work has (a telling link), ~0.3 = "metaal" or "vaas" (hundreds of works).
// Why per concrete link and not per relationship type: docs/sparql-research.md, implementation note 8.
import type { Route, RouteStep } from '#shared/types/route'
import { QueryLog } from './client'
import { countWorks, hubWorkCounts, type DmgConfig } from './dmg'

/** Weight for a step whose hub only exists on Wikidata (counting it there is too slow, e.g. "staal": tens of thousands). */
export const DEFAULT_WEIGHT = 0.5

/** The collection hardly changes: count it once a day instead of per request. */
export const cachedWorkCount = defineCachedFunction(
  (cfg: DmgConfig) => countWorks(cfg),
  { name: 'dmg-work-count', maxAge: 60 * 60 * 24, swr: false, getKey: () => 'v1' },
)

export function inverseFrequency(sharedBy: number, total: number): number {
  if (total <= 1 || sharedBy <= 0) return DEFAULT_WEIGHT
  const n = Math.min(sharedBy, total)
  return Math.round((Math.log(total / n) / Math.log(total)) * 1000) / 1000
}

/**
 * Add `weight` (and `hubWorks` when known) to every step. Every step joins a work and a hub;
 * the hub is the step's end that is not a work. Hubs found in DMG (also in Wikidata routes, where
 * they are DMG hubs with a sameAs) are counted in DMG with one small query.
 */
export async function addPredicateWeights(cfg: DmgConfig, route: Route): Promise<Route> {
  const log = new QueryLog()
  const nodeById = new Map(route.nodes.map(node => [node.id, node]))
  const hubOf = (step: RouteStep) => (nodeById.get(step.from)?.kind === 'work' ? step.to : step.from)
  const dmgHubs = route.steps.map(hubOf).filter(hub => nodeById.get(hub)?.source === 'dmg')

  const [total, counts] = await Promise.all([cachedWorkCount(cfg), hubWorkCounts(cfg, log, dmgHubs)])
  const steps = route.steps.map((step) => {
    const hubWorks = counts.get(hubOf(step))
    return hubWorks === undefined
      ? { ...step, weight: DEFAULT_WEIGHT }
      : { ...step, weight: inverseFrequency(hubWorks, total), hubWorks }
  })
  return { ...route, steps, stats: { ...route.stats, queries: route.stats.queries + log.queries } }
}
