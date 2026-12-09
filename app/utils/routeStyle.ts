import type { DataSource, HopType, NodeKind, Route, RouteStep } from '#shared/types/route'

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

export const WORK_COLOR: Record<DataSource, string> = { dmg: '#5fae94', wikidata: '#6f9cf0' }
export const MUTED_COLOR = '#9b9c95'

export const KIND_LABEL: Record<NodeKind, string> = { work: 'werk', agent: 'maker', concept: 'begrip', place: 'plaats' }
export const SOURCE_LABEL: Record<DataSource, string> = { dmg: 'DMG', wikidata: 'Wikidata' }
export const SOURCE_NAME: Record<DataSource, string> = { dmg: 'Design Museum Gent', wikidata: 'Wikidata' }

/** Matches the server's DEFAULT_WEIGHT, for steps cached before weights existed. */
export const FALLBACK_WEIGHT = 0.5
export const stepWeight = (step: RouteStep | undefined) => step?.weight ?? FALLBACK_WEIGHT

/** A hub takes the relationship of the step that reaches it. */
export const hopOfNode = (route: Route, index: number): HopType | undefined =>
  route.steps[index - 1]?.hop ?? route.steps[index]?.hop

export function nodeColor(route: Route, index: number): string {
  const node = route.nodes[index]!
  if (node.kind === 'work') return WORK_COLOR[node.source]
  const hop = hopOfNode(route, index)
  return hop ? HOP_COLOR[hop] : MUTED_COLOR
}

export function nodeTypeLabel(route: Route, index: number): string {
  const node = route.nodes[index]!
  const hop = hopOfNode(route, index)
  return node.kind === 'work' || !hop ? KIND_LABEL[node.kind] : HOP_LABEL[hop]
}

export const routeTitle = (route: Route) => `${route.nodes[0]?.label ?? '?'} → ${route.nodes.at(-1)?.label ?? '?'}`

/** "techniek, materiaal en objecttype" */
export function hopTypesLabel(route: Route): string {
  const labels = [...new Set(route.steps.map(step => HOP_LABEL[step.hop]))]
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} en ${labels.at(-1)}` : labels[0] ?? ''
}

export function sharedByLabel(hubWorks: number | undefined): string {
  if (hubWorks === undefined) return 'enkel op Wikidata, standaardgewicht'
  return hubWorks === 1 ? 'enkel dit werk' : `gedeeld door ${hubWorks} werken`
}
