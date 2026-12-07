// Shared look of the five relationship types, used by the canvas and the route list.
import type { HopType } from '#shared/types/route'

export const HOP_LABEL: Record<HopType, string> = {
  maker: 'maker',
  material: 'materiaal',
  technique: 'techniek',
  objectType: 'objecttype',
  place: 'plaats',
}

/** Okabe–Ito colours: distinguishable with the common forms of colour blindness. */
export const HOP_COLOR: Record<HopType, string> = {
  maker: '#d55e00',
  material: '#e69f00',
  technique: '#009e73',
  objectType: '#cc79a7',
  place: '#56b4e9',
}

/** "gedeeld door 361 werken" / "1 werk": the basis of a step's predicate weight. */
export function sharedByLabel(hubWorks: number | undefined): string {
  if (hubWorks === undefined) return 'enkel op Wikidata, standaardgewicht'
  return hubWorks === 1 ? 'enkel dit werk' : `gedeeld door ${hubWorks} werken`
}
