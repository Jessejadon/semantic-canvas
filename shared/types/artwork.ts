// A saved artwork: a route frozen at the moment of saving, with the composition the user made of it.
import type { DataSource, Route } from './route'

/** Where a node was on the canvas when the artwork was saved, as fractions of the canvas width and height. */
export interface NodePosition {
  id: string
  x: number
  y: number
}

export interface Artwork {
  /** Short random ID, also the last part of its URL (/art/<id>). */
  id: string
  /** "<start work> → <end work>". */
  title: string
  /** ISO time of saving. */
  createdAt: string
  source: DataSource
  /** The route as it was when saved: later changes in the data or the route cache do not change the artwork. */
  route: Route
  /** The composition: node positions at the moment of saving (absent: the default seeded layout). */
  positions?: NodePosition[]
  /** Absolute URLs of the artwork's page and of its PNG. */
  url: string
  imageUrl: string
}

/** POST /api/artworks */
export interface SaveArtworkRequest {
  from: string
  to: string
  source: DataSource
  /** The canvas as a PNG data URL (data:image/png;base64,…). */
  png: string
  positions?: NodePosition[]
}

/** A saved artwork in a list (no route). */
export type ArtworkSummary = Pick<Artwork, 'id' | 'title' | 'createdAt' | 'source' | 'url' | 'imageUrl'> & { hops: number }
