// The app's SQLite database (artworks now; webmentions and followers later), with Node's built-in node:sqlite:
// no native package to install or build. The file lives in .data/ (gitignored), next to the route cache.
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** Where the database file is, relative to the working directory (the project root in dev and in preview). */
export const DATA_DIR = resolve('.data')
const DB_FILE = resolve(DATA_DIR, 'semantic-canvas.db')

/**
 * Schema migrations, applied in order. PRAGMA user_version records how many have run, so a new one is just
 * appended here (never edit one that has shipped).
 */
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

/** The open database, created and migrated on first use. */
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
