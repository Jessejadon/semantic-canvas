import type { Mention, SentMention, SentStatus } from '#shared/types/webmention'
import { useDb } from '../db'
import type { PageMeta } from './html'

export type MentionStatus = 'pending' | 'verified' | 'rejected' | 'deleted'

/** A repeated mention is an update: it goes back to pending and is checked again. */
export function saveMention(artworkId: string, source: string, target: string): number {
  const row = useDb().prepare(`INSERT INTO webmentions (artwork_id, source, target, status, received_at)
    VALUES (?, ?, ?, 'pending', ?)
    ON CONFLICT (source, target) DO UPDATE SET status = 'pending', received_at = excluded.received_at
    RETURNING id`).get(artworkId, source, target, new Date().toISOString()) as { id: number }
  return row.id
}

export function pendingMention(id: number): { source: string, target: string } | undefined {
  return useDb().prepare('SELECT source, target FROM webmentions WHERE id = ? AND status = \'pending\'')
    .get(id) as { source: string, target: string } | undefined
}

export function finishMention(id: number, status: Exclude<MentionStatus, 'pending'>, meta?: PageMeta) {
  useDb().prepare(`UPDATE webmentions SET status = ?, verified_at = ?, title = ?, author = ?, excerpt = ? WHERE id = ?`)
    .run(status, new Date().toISOString(), meta?.title ?? null, meta?.author ?? null, meta?.excerpt ?? null, id)
}

export function verifiedMentions(artworkId: string): Mention[] {
  return useDb().prepare(`SELECT source, title, author, excerpt, verified_at AS verifiedAt FROM webmentions
    WHERE artwork_id = ? AND status = 'verified' ORDER BY verified_at`).all(artworkId) as unknown as Mention[]
}

export function recordSent(artworkId: string, target: string): number {
  const row = useDb().prepare(`INSERT INTO sent_webmentions (artwork_id, target, status, sent_at)
    VALUES (?, ?, 'sending', ?) RETURNING id`).get(artworkId, target, new Date().toISOString()) as { id: number }
  return row.id
}

export interface SendResult {
  status: Exclude<SentStatus, 'sending'>
  endpoint?: string
  httpStatus?: number
  location?: string
  /** Why it failed: the receiver's answer, or what went wrong before it. */
  error?: string
}

export function finishSent(id: number, { status, endpoint, httpStatus, location, error }: SendResult) {
  useDb().prepare('UPDATE sent_webmentions SET status = ?, endpoint = ?, http_status = ?, location = ?, error = ? WHERE id = ?')
    .run(status, endpoint ?? null, httpStatus ?? null, location ?? null, error ?? null, id)
}

export function sentMentions(artworkId: string): SentMention[] {
  return useDb().prepare(`SELECT target, status, sent_at AS sentAt, http_status AS httpStatus, error FROM sent_webmentions
    WHERE artwork_id = ? ORDER BY sent_at`).all(artworkId) as unknown as SentMention[]
}
