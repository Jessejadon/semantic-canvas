import type { DataSource, Route } from './route'

/** Fractions of the canvas width and height. */
export interface NodePosition {
  id: string
  x: number
  y: number
}

export interface Artwork {
  id: string
  title: string
  createdAt: string
  source: DataSource
  /** Frozen when saved. */
  route: Route
  positions?: NodePosition[]
  url: string
  imageUrl: string
}

export interface SaveArtworkRequest {
  from: string
  to: string
  source: DataSource
  /** data:image/png;base64,… */
  png: string
  positions?: NodePosition[]
}

export type ArtworkSummary = Pick<Artwork, 'id' | 'title' | 'createdAt' | 'source' | 'url' | 'imageUrl'> & { hops: number }
