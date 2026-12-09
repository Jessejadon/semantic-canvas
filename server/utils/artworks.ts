// An artwork: a route snapshot and its composition in SQLite, the canvas as a PNG file beside it.
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Artwork, ArtworkSummary, NodePosition } from '#shared/types/artwork'
import type { DataSource, Route } from '#shared/types/route'
import { DATA_DIR, useDb } from './db'
import { routeToJsonLd } from './sparql/jsonld'

const IMAGE_DIR = resolve(DATA_DIR, 'artworks')
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
export const MAX_PNG_BYTES = 8 * 1024 * 1024
/** No 0/o or 1/l. 32 letters, so every random byte maps evenly. */
const ID_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789'
const ID_LENGTH = 8

interface ArtworkRow {
  id: string
  created_at: string
  source: DataSource
  title: string
  route_json: string
  positions_json: string | null
}

/** IDs end up in file paths. */
export const isArtworkId = (id: string) => new RegExp(`^[${ID_ALPHABET}]{${ID_LENGTH}}$`).test(id)

function newId(): string {
  return [...randomBytes(ID_LENGTH)].map(byte => ID_ALPHABET[byte % ID_ALPHABET.length]).join('')
}

export const artworkPath = (id: string) => `/art/${id}`
export const artworkImagePath = (id: string) => `/images/art/${id}.png`
const imageFile = (id: string) => resolve(IMAGE_DIR, `${id}.png`)

export function decodePng(dataUrl: string): Buffer | null {
  const [, base64] = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/) ?? []
  if (!base64 || (base64.length * 3) / 4 > MAX_PNG_BYTES) return null
  const bytes = Buffer.from(base64, 'base64')
  return bytes.subarray(0, 8).equals(PNG_SIGNATURE) ? bytes : null
}

export function titleOf(route: Route): string {
  return `${route.nodes[0]?.label ?? '?'} → ${route.nodes.at(-1)?.label ?? '?'}`
}

function toArtwork(row: ArtworkRow, siteUrl: string): Artwork {
  const base = siteUrl.replace(/\/$/, '')
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    source: row.source,
    route: JSON.parse(row.route_json) as Route,
    ...(row.positions_json ? { positions: JSON.parse(row.positions_json) as NodePosition[] } : {}),
    url: base + artworkPath(row.id),
    imageUrl: base + artworkImagePath(row.id),
  }
}

/** The PNG first, so a row never points at a missing image. */
export function createArtwork(route: Route, png: Buffer, positions: NodePosition[] | undefined, siteUrl: string): Artwork {
  const db = useDb()
  mkdirSync(IMAGE_DIR, { recursive: true })
  let id = newId()
  while (db.prepare('SELECT 1 FROM artworks WHERE id = ?').get(id)) id = newId()
  writeFileSync(imageFile(id), png)
  const row: ArtworkRow = {
    id,
    created_at: new Date().toISOString(),
    source: route.source,
    title: titleOf(route),
    route_json: JSON.stringify({ ...route, stats: { ...route.stats, cached: undefined } }),
    positions_json: positions ? JSON.stringify(positions) : null,
  }
  db.prepare(`INSERT INTO artworks (id, created_at, source, from_work, to_work, title, route_json, positions_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(row.id, row.created_at, row.source, route.nodes[0]!.id, route.nodes.at(-1)!.id, row.title, row.route_json, row.positions_json)
  return toArtwork(row, siteUrl)
}

export function getArtwork(id: string, siteUrl: string): Artwork | null {
  if (!isArtworkId(id)) return null
  const row = useDb().prepare('SELECT * FROM artworks WHERE id = ?').get(id) as ArtworkRow | undefined
  return row ? toArtwork(row, siteUrl) : null
}

export function recentArtworks(siteUrl: string, limit = 20): Artwork[] {
  const rows = useDb().prepare('SELECT * FROM artworks ORDER BY created_at DESC LIMIT ?')
    .all(Math.min(Math.max(limit, 1), 100)) as unknown as ArtworkRow[]
  return rows.map(row => toArtwork(row, siteUrl))
}

export function listArtworks(siteUrl: string, limit = 20): ArtworkSummary[] {
  return recentArtworks(siteUrl, limit).map(({ route, positions: _positions, ...summary }) => ({ ...summary, hops: route.hops }))
}

export function artworkImageBytes(id: string): number | null {
  if (!isArtworkId(id)) return null
  try {
    return statSync(imageFile(id)).size
  }
  catch {
    return null
  }
}

export function readArtworkImage(id: string): Buffer | null {
  if (!isArtworkId(id)) return null
  try {
    return readFileSync(imageFile(id))
  }
  catch {
    return null
  }
}

/** A schema.org VisualArtwork about the route it shows. */
export function artworkToJsonLd(artwork: Artwork, siteUrl: string) {
  const { '@context': context, ...route } = routeToJsonLd(artwork.route, siteUrl)
  return {
    '@context': {
      ...context,
      name: 'schema:name',
      url: { '@id': 'schema:url', '@type': '@id' },
      dateCreated: { '@id': 'schema:dateCreated', '@type': 'xsd:dateTime' },
      about: { '@id': 'schema:about' },
      composition: { '@id': 'composition', '@container': '@list' },
    },
    '@id': artwork.url,
    '@type': 'schema:VisualArtwork',
    'name': artwork.title,
    'url': artwork.url,
    'dateCreated': artwork.createdAt,
    'image': { '@id': artwork.imageUrl, '@type': 'schema:ImageObject' },
    'about': route,
    ...(artwork.positions
      ? { composition: artwork.positions.map(({ id, x, y }) => ({ node: { '@id': id }, x, y })) }
      : {}),
  }
}

export type ArtworkJsonLd = ReturnType<typeof artworkToJsonLd>
