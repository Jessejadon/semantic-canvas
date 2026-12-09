import type { ArtworkShare } from '#shared/types/activitypub'
import type { Artwork } from '#shared/types/artwork'
import { routeToJsonLd } from '../sparql/jsonld'
import { artworkNote, createActivity } from './activitystreams'
import type { ApContext } from './bot'
import { deliver, resolveAccount, type RemoteActor } from './remote'
import { finishShare, followerInboxes, getNote, getShare, saveNote } from './store'

/** The 202 carries no URL, so the target's instance opens our Note through its own search. */
const permalinkOn = (target: RemoteActor, noteId: string) =>
  `https://${new URL(target.id).host}/authorize_interaction?uri=${encodeURIComponent(noteId)}`

async function deliverToFollowers(activity: object, ctx: ApContext, skip: (string | undefined)[]) {
  for (const inbox of followerInboxes().filter(inbox => !skip.includes(inbox))) {
    await deliver(inbox, activity, ctx).catch(err => console.warn('[activitypub] follower', inbox, err instanceof Error ? err.message : err))
  }
}

/** One post per artwork: sharing again only retries a delivery that failed. */
export async function shareArtwork(artwork: Artwork, ctx: ApContext, targetAccount: string, siteUrl: string): Promise<ArtworkShare> {
  const existing = getShare(artwork.id)
  if (existing && (existing.status === null ? !targetAccount : existing.status < 300)) return existing

  const target = targetAccount ? await resolveAccount(targetAccount, ctx) : null
  let note = getNote(artwork.id)
  const isNew = !note
  if (!note) {
    note = artworkNote(artwork, routeToJsonLd(artwork.route, siteUrl), ctx.bot, target, new Date().toISOString())
    saveNote(artwork.id, note, target?.handle ?? null)
  }
  const activity = createActivity(note)
  const status = target ? await deliver(target.inbox, activity, ctx) : null
  finishShare(artwork.id, status, target && status! < 300 ? permalinkOn(target, note.id) : null)
  if (isNew) void deliverToFollowers(activity, ctx, [target?.inbox, target?.sharedInbox])
  return getShare(artwork.id)!
}
