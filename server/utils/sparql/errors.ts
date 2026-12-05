import type { WikidataStrategy } from '#shared/types/route'

/** No route exists within the hop limit. */
export class NoRouteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NoRouteError'
  }
}

/** A work has no hub that maps to a Wikidata entity, so Wikidata mode cannot start from it. */
export class NoWikidataLinkError extends Error {
  constructor(public readonly work: string) {
    super(`Work ${work} has no maker, material, technique, type or place that maps to Wikidata`)
    this.name = 'NoWikidataLinkError'
  }
}

/**
 * Both works map to Wikidata, but no route passes through a Wikidata work.
 * Carries what the explanation in the UI needs: the hubs the works already share in DMG
 * (which would be the "route", but adds nothing over DMG mode) and the strategies that ran a query.
 */
export class NoWikidataRouteError extends Error {
  constructor(
    public readonly sharedHubs: string[],
    public readonly tried: WikidataStrategy[],
  ) {
    super('No route through a Wikidata work between these works')
    this.name = 'NoWikidataRouteError'
  }
}
