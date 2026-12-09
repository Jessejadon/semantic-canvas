export type DataSource = 'dmg' | 'wikidata'

export type HopType = 'maker' | 'material' | 'technique' | 'objectType' | 'place'

export type NodeKind = 'work' | 'agent' | 'concept' | 'place'

export interface WorkImage {
  /** Must allow CORS, or the canvas can't be exported. */
  src: string
  /** License IRI */
  license?: string
  credit?: string
}

export interface RouteNode {
  id: string
  label: string
  kind: NodeKind
  /** DMG hubs mapped to Wikidata keep their DMG IRI and get `sameAs`. */
  source: DataSource
  sameAs?: string
  /** For IRIs that don't dereference (DMG works). */
  page?: string
  image?: WorkImage
}

export interface RouteStep {
  from: string
  to: string
  hop: HopType
  property: string
  source: DataSource
  /** Predicate weight 0–1: how rare the step's hub is in DMG. */
  weight?: number
  /** Absent for hubs that only exist on Wikidata. */
  hubWorks?: number
}

/** Tried in this order: cheapest and most specific first. */
export type WikidataStrategy = 'makerBridge' | 'makerMeetInMiddle' | 'hubBridge'

export interface Route {
  source: DataSource
  nodes: RouteNode[]
  /** steps[i] connects nodes[i] and nodes[i + 1]. */
  steps: RouteStep[]
  hops: number
  stats: {
    queries: number
    durationMs: number
    /** Shows when the QLever fallback answered. */
    endpoints: string[]
    strategy?: WikidataStrategy
    computedAt?: string
    cached?: boolean
    /** QIDs are shown instead of labels; such routes are not cached. */
    labelsMissing?: boolean
  }
}

export interface WorkSearchResult {
  id: string
  title: string
  maker?: string
}

/** Direction matters: the other way round is a different route. */
export interface SavedPair {
  from: WorkSearchResult
  to: WorkSearchResult
  savedAt: string
}

export interface PathRequest {
  from: string
  to: string
  source: DataSource
}

export interface PathErrorData {
  reason: 'timeout' | 'noRoute' | 'noWikidataLink' | 'noWikidataRoute' | 'upstream' | 'badRequest'
  message: string
  timeoutMs?: number
  sharedHubs?: string[]
  tried?: WikidataStrategy[]
}
