// POST /api/path { from, to, source } → the route between two DMG works, as data and as JSON-LD.
import type { PathErrorData, PathRequest, Route, WikidataStrategy } from '#shared/types/route'
import { findRouteCached } from '../utils/sparql/cache'
import { SparqlHttpError, SparqlIncompleteResponseError, SparqlTimeoutError } from '../utils/sparql/client'
import { sparqlConfig } from '../utils/sparql/config'
import { isDmgWork } from '../utils/sparql/dmg'
import { NoRouteError, NoWikidataLinkError, NoWikidataRouteError } from '../utils/sparql/errors'
import { routeToJsonLd, type RouteJsonLd } from '../utils/sparql/jsonld'

const TRIED_LABEL: Record<WikidataStrategy, string> = {
  makerBridge: 'werken van hun makers',
  makerMeetInMiddle: 'werken van beide makers',
  hubBridge: 'werken met hun materialen, technieken of objecttypes',
}

/** Dutch explanation of why Wikidata mode found nothing beyond what DMG already shows. */
function noWikidataRouteMessage(err: NoWikidataRouteError): string {
  const shared = err.sharedHubs.length
    ? `Deze werken delen enkel ${err.sharedHubs.map(label => `'${label}'`).join(', ')}, en die verbinding toont de DMG-route al. `
    : ''
  const tried = err.tried.length
    ? `Op Wikidata werd gezocht via ${err.tried.map(s => TRIED_LABEL[s]).join(' en ')}, zonder resultaat.`
    : 'Er was geen startpunt voor een Wikidata-query: geen van de makers heeft een Wikidata-koppeling en de overige kenmerken leveren geen bruikbaar paar op.'
  return shared + tried
}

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
    const route = await findRouteCached(config, source, from, to)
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
    if (err instanceof NoWikidataRouteError) {
      fail(404, { reason: 'noWikidataRoute', message: noWikidataRouteMessage(err), sharedHubs: err.sharedHubs, tried: err.tried })
    }
    if (err instanceof NoRouteError) fail(404, { reason: 'noRoute', message: 'Geen route gevonden tussen deze werken' })
    console.error('[path]', err)
    if (err instanceof SparqlIncompleteResponseError) {
      fail(502, { reason: 'upstream', message: 'Het antwoord van het SPARQL-eindpunt werd onderweg afgebroken. Probeer het opnieuw.' })
    }
    const upstream = err instanceof SparqlHttpError ? ` (HTTP ${err.status})` : ''
    fail(502, { reason: 'upstream', message: `Het SPARQL-eindpunt gaf een fout${upstream}` })
  }
})
