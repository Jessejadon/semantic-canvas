// POST /api/path { from, to, source } → the route between two DMG works, as data and as JSON-LD.
import type { PathErrorData, PathRequest, Route } from '#shared/types/route'
import { SparqlHttpError, SparqlTimeoutError } from '../utils/sparql/client'
import { sparqlConfig } from '../utils/sparql/config'
import { findDmgRoute, isDmgWork } from '../utils/sparql/dmg'
import { NoRouteError, NoWikidataLinkError } from '../utils/sparql/errors'
import { routeToJsonLd, type RouteJsonLd } from '../utils/sparql/jsonld'
import { findWikidataRoute } from '../utils/sparql/wikidata'

function fail(statusCode: number, data: PathErrorData): never {
  throw createError({ statusCode, statusMessage: data.message, data })
}

export default defineEventHandler(async (event): Promise<{ route: Route, jsonld: RouteJsonLd }> => {
  const body = await readBody<Partial<PathRequest>>(event)
  const { from, to, source } = body ?? {}
  if (typeof from !== 'string' || typeof to !== 'string' || !isDmgWork(from) || !isDmgWork(to)) {
    fail(400, { reason: 'badRequest', message: 'from and to must be Design Museum Gent work IRIs' })
  }
  if (from === to) fail(400, { reason: 'badRequest', message: 'Kies twee verschillende werken' })
  if (source !== 'dmg' && source !== 'wikidata') fail(400, { reason: 'badRequest', message: 'source must be "dmg" or "wikidata"' })

  const config = sparqlConfig(event)
  try {
    const route = source === 'dmg'
      ? await findDmgRoute(config.dmg, from, to)
      : await findWikidataRoute(config.dmg, config.wikidata, from, to)
    return { route, jsonld: routeToJsonLd(route, useRuntimeConfig(event).public.siteUrl) }
  }
  catch (err) {
    if (err instanceof SparqlTimeoutError) {
      fail(504, {
        reason: 'timeout',
        message: `De query duurde langer dan ${err.timeoutMs / 1000} seconden en werd afgebroken`,
        timeoutMs: err.timeoutMs,
      })
    }
    if (err instanceof NoWikidataLinkError) {
      fail(422, { reason: 'noWikidataLink', message: 'Een van de werken heeft geen koppeling met Wikidata' })
    }
    if (err instanceof NoRouteError) fail(404, { reason: 'noRoute', message: 'Geen route gevonden tussen deze werken' })
    console.error('[path]', err)
    const upstream = err instanceof SparqlHttpError ? ` (HTTP ${err.status})` : ''
    fail(502, { reason: 'upstream', message: `Het SPARQL-eindpunt gaf een fout${upstream}` })
  }
})
