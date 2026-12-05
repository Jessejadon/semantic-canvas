// GET /api/random-work?exclude=<work IRI> → one random DMG work, never the excluded one.
import type { WorkSearchResult } from '#shared/types/route'
import { sparqlConfig } from '../utils/sparql/config'
import { countWorks, workAtOffset, type DmgConfig } from '../utils/sparql/dmg'

/** The collection hardly changes: count it once a day instead of on every pick. */
const cachedWorkCount = defineCachedFunction(
  (cfg: DmgConfig) => countWorks(cfg),
  { name: 'dmg-work-count', maxAge: 60 * 60 * 24, swr: false, getKey: () => 'v1' },
)

export default defineEventHandler(async (event): Promise<WorkSearchResult> => {
  const exclude = String(getQuery(event).exclude ?? '')
  const cfg = sparqlConfig(event).dmg
  try {
    const count = await cachedWorkCount(cfg)
    if (count < 2) throw new Error(`Only ${count} works to pick from`)
    const offset = Math.floor(Math.random() * count)
    const work = await workAtOffset(cfg, offset)
    // Picked the other side's work: take its neighbour in the sorted list instead.
    const pick = work?.id === exclude ? await workAtOffset(cfg, (offset + 1) % count) : work
    if (!pick) throw new Error(`No work at offset ${offset}`)
    return pick
  }
  catch (err) {
    console.error('[random-work]', err)
    throw createError({ statusCode: 502, statusMessage: 'Kon geen willekeurig werk ophalen' })
  }
})
