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
