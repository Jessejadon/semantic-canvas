import type { ArtworkShare } from '#shared/types/activitypub'
import { useDb } from '../db'
import type { ArtworkNote } from './activitystreams'

interface ShareRow {
  artwork_id: string
  shared_at: string
  note_json: string
  target_account: string | null
  target_status: number | null
  permalink: string | null
}

export function saveFollower(actor: string, inbox: string) {
  useDb().prepare(`INSERT INTO followers (actor, inbox, followed_at) VALUES (?, ?, ?)
    ON CONFLICT (actor) DO UPDATE SET inbox = excluded.inbox`).run(actor, inbox, new Date().toISOString())
}

export function removeFollower(actor: string) {
  useDb().prepare('DELETE FROM followers WHERE actor = ?').run(actor)
}

export function followerInboxes(): string[] {
  return (useDb().prepare('SELECT DISTINCT inbox FROM followers').all() as { inbox: string }[]).map(row => row.inbox)
}

export function followerCount(): number {
  return (useDb().prepare('SELECT COUNT(*) AS n FROM followers').get() as { n: number }).n
}

const toShare = (row: ShareRow): ArtworkShare => ({
  noteUrl: (JSON.parse(row.note_json) as ArtworkNote).id,
  sharedAt: row.shared_at,
  target: row.target_account,
  status: row.target_status,
  permalink: row.permalink,
})

function shareRow(artworkId: string): ShareRow | undefined {
  return useDb().prepare('SELECT * FROM shares WHERE artwork_id = ?').get(artworkId) as ShareRow | undefined
}

export const getShare = (artworkId: string) => {
  const row = shareRow(artworkId)
  return row ? toShare(row) : null
}

export function getNote(artworkId: string): ArtworkNote | null {
  const row = shareRow(artworkId)
  return row ? JSON.parse(row.note_json) as ArtworkNote : null
}

/** Stored before delivery, so the Note's URL already answers when the receiving server looks it up. */
export function saveNote(artworkId: string, note: ArtworkNote, target: string | null) {
  useDb().prepare(`INSERT INTO shares (artwork_id, shared_at, note_json, target_account) VALUES (?, ?, ?, ?)
    ON CONFLICT (artwork_id) DO NOTHING`).run(artworkId, note.published, JSON.stringify(note), target)
}

export function finishShare(artworkId: string, status: number | null, permalink: string | null) {
  useDb().prepare('UPDATE shares SET target_status = ?, permalink = ? WHERE artwork_id = ?').run(status, permalink, artworkId)
}

export function recentNotes(limit = 20): ArtworkNote[] {
  return (useDb().prepare('SELECT note_json FROM shares ORDER BY shared_at DESC LIMIT ?').all(limit) as { note_json: string }[])
    .map(row => JSON.parse(row.note_json) as ArtworkNote)
}

export function noteCount(): number {
  return (useDb().prepare('SELECT COUNT(*) AS n FROM shares').get() as { n: number }).n
}
