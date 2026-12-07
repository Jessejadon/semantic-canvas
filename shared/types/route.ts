// Types shared by the API (server/) and the UI (app/).

export type DataSource = 'dmg' | 'wikidata'

/** The five semantic hop types, mirrored on both sources (docs/sparql-research.md §1, §8). */
export type HopType = 'maker' | 'material' | 'technique' | 'objectType' | 'place'

export type NodeKind = 'work' | 'agent' | 'concept' | 'place'

/** A photo of a work: a small thumbnail for the canvas, with its rights as the source states them. */
export interface WorkImage {
  /** Thumbnail URL (CORS-enabled, so the canvas can still be exported as PNG). */
  src: string
  /** License IRI, e.g. https://creativecommons.org/publicdomain/zero/1.0/ (absent when the source gives none). */
  license?: string
  /** Credit line as the source gives it, e.g. "photographer: Foto Design Museum Gent, source: Design Museum Gent". */
  credit?: string
}

export interface RouteNode {
  /** IRI of the entity (DMG stable ID, Getty AAT/TGN IRI or Wikidata entity IRI). */
  id: string
  label: string
  kind: NodeKind
  /** Which dataset this node was found in. DMG hubs that were mapped to Wikidata keep their DMG IRI and get `sameAs`. */
  source: DataSource
  sameAs?: string
  /** Human-readable web page, when the IRI itself does not resolve (DMG works: the museum's object page). */
  page?: string
  /** Works only: a photo (DMG: the museum's IIIF image service; Wikidata: P18 on Wikimedia Commons). */
  image?: WorkImage
}

export interface RouteStep {
  /** IRI of the previous node in the route. */
  from: string
  /** IRI of the next node in the route. */
  to: string
  hop: HopType
  /** The SPARQL property path or Wikidata property that realises this hop. */
  property: string
  source: DataSource
  /**
   * Predicate weight, 0–1: how rare this concrete link is (inverse frequency of the hub in DMG).
   * Drives the line thickness on the canvas. Set by the route cache (server/utils/sparql/weights.ts).
   */
  weight?: number
  /** Number of DMG works that share this step's hub. Absent for hubs that only exist on Wikidata. */
  hubWorks?: number
}

/**
 * Wikidata search strategies, tried in this order (cheapest and most specific first).
 * Each one passes through at least one Wikidata work; a hub both works already share is not enough.
 */
export type WikidataStrategy = 'makerBridge' | 'makerMeetInMiddle' | 'hubBridge'

export interface Route {
  source: DataSource
  /** Ordered nodes: nodes[0] is the start work, nodes[nodes.length - 1] the end work. */
  nodes: RouteNode[]
  /** steps[i] connects nodes[i] and nodes[i + 1]. */
  steps: RouteStep[]
  hops: number
  stats: {
    queries: number
    durationMs: number
    /** Endpoints that actually answered (shows when the QLever fallback was used). */
    endpoints: string[]
    strategy?: WikidataStrategy
    /** ISO time at which the route was computed (set by the route cache). */
    computedAt?: string
    /** True when this response came from the server cache instead of fresh SPARQL queries. */
    cached?: boolean
    /** True when the Wikidata label query failed and QIDs are shown instead. Such routes are not cached. */
    labelsMissing?: boolean
  }
}

export interface WorkSearchResult {
  id: string
  title: string
  maker?: string
}

/** A start/end pair the user saved to open again later (direction matters: it is a different route). */
export interface SavedPair {
  from: WorkSearchResult
  to: WorkSearchResult
  /** ISO time of saving. */
  savedAt: string
}

/** Body of POST /api/path */
export interface PathRequest {
  from: string
  to: string
  source: DataSource
}

/** `data` of an error response from POST /api/path */
export interface PathErrorData {
  reason: 'timeout' | 'noRoute' | 'noWikidataLink' | 'noWikidataRoute' | 'upstream' | 'badRequest'
  message: string
  timeoutMs?: number
  /** noWikidataRoute: labels of the hubs both works already share in DMG. */
  sharedHubs?: string[]
  /** noWikidataRoute: the strategies that actually queried Wikidata. */
  tried?: WikidataStrategy[]
}
