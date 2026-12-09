// node:sqlite is built into Node, so there is no native package to build.
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const DATA_DIR = resolve('.data')
const DB_FILE = resolve(DATA_DIR, 'semantic-canvas.db')

/** PRAGMA user_version counts the ones that ran: only ever append. */
const MIGRATIONS: string[] = [
  `CREATE TABLE artworks (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('dmg', 'wikidata')),
    from_work TEXT NOT NULL,
    to_work TEXT NOT NULL,
    title TEXT NOT NULL,
    route_json TEXT NOT NULL,
    positions_json TEXT
  );
  CREATE INDEX artworks_created_at ON artworks (created_at DESC);`,
]

let db: DatabaseSync | undefined

export function useDb(): DatabaseSync {
  if (db) return db
  mkdirSync(dirname(DB_FILE), { recursive: true })
  const opened = new DatabaseSync(DB_FILE)
  opened.exec('PRAGMA journal_mode = WAL')
  const { user_version: version } = opened.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let i = version; i < MIGRATIONS.length; i++) {
    opened.exec('BEGIN')
    try {
      opened.exec(MIGRATIONS[i]!)
      opened.exec(`PRAGMA user_version = ${i + 1}`)
      opened.exec('COMMIT')
    }
    catch (err) {
      opened.exec('ROLLBACK')
      throw err
    }
  }
  db = opened
  return db
}
