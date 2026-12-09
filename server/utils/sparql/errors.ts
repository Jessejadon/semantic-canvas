import type { WikidataStrategy } from '#shared/types/route'

export class NoRouteError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NoRouteError'
  }
}

export class NoWikidataLinkError extends Error {
  constructor(public readonly work: string) {
    super(`Work ${work} has no maker, material, technique, type or place that maps to Wikidata`)
    this.name = 'NoWikidataLinkError'
  }
}

/** Carries what the UI needs to explain it: the hubs both works already share and what was tried. */
export class NoWikidataRouteError extends Error {
  constructor(
    public readonly sharedHubs: string[],
    public readonly tried: WikidataStrategy[],
  ) {
    super('No route through a Wikidata work between these works')
    this.name = 'NoWikidataRouteError'
  }
}
