// Predicate weight = how rare a step's concrete hub is: log(N / n) / log(N) over the DMG works.
// 1 = only one work has it, ~0.3 = "metaal" or "vaas".
import type { Route, RouteStep } from '#shared/types/route'
import { QueryLog } from './client'
import { countWorks, hubWorkCounts, type DmgConfig } from './dmg'

/** For hubs that only exist on Wikidata: counting there is too slow. */
export const DEFAULT_WEIGHT = 0.5

export const cachedWorkCount = defineCachedFunction(
  (cfg: DmgConfig) => countWorks(cfg),
  { name: 'dmg-work-count', maxAge: 60 * 60 * 24, swr: false, getKey: () => 'v1' },
)

export function inverseFrequency(sharedBy: number, total: number): number {
  if (total <= 1 || sharedBy <= 0) return DEFAULT_WEIGHT
  const n = Math.min(sharedBy, total)
  return Math.round((Math.log(total / n) / Math.log(total)) * 1000) / 1000
}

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
