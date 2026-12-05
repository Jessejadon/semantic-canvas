import type { H3Event } from 'h3'
import type { DmgConfig } from './dmg'
import type { WikidataConfig } from './wikidata'

/** Typed view on runtimeConfig.sparql (values from .env arrive as strings or numbers). */
export function sparqlConfig(event: H3Event): { dmg: DmgConfig, wikidata: WikidataConfig } {
  const c = useRuntimeConfig(event).sparql
  return {
    dmg: {
      endpoint: String(c.dmgEndpoint),
      graph: String(c.dmgGraph),
      timeoutMs: Number(c.dmgTimeoutMs),
      userAgent: String(c.userAgent),
    },
    wikidata: {
      endpoint: String(c.wikidataEndpoint),
      fallbackEndpoint: String(c.wikidataFallbackEndpoint ?? ''),
      timeoutMs: Number(c.wikidataTimeoutMs),
      minIntervalMs: Number(c.wikidataMinIntervalMs),
      userAgent: String(c.userAgent),
    },
  }
}
