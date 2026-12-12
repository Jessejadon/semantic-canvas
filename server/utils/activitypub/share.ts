import type { ArtworkShare } from '#shared/types/activitypub'
import type { Artwork } from '#shared/types/artwork'
import { routeToJsonLd } from '../sparql/jsonld'
import { artworkNote, createActivity, type ArtworkNote } from './activitystreams'
import type { ApContext } from './bot'
import { deliver, resolveAccount, type RemoteActor } from './remote'
import { finishShare, followerInboxes, getNote, getShare, saveNote } from './store'

/** The 202 carries no URL, so the recipient's instance opens our Note through its own search. */
const permalinkOn = (recipient: RemoteActor, noteId: string) =>
  `https://${new URL(recipient.id).host}/authorize_interaction?uri=${encodeURIComponent(noteId)}`

async function deliverToOthers(activity: object, ctx: ApContext, inboxes: string[], skip: (string | undefined)[]) {
  for (const inbox of new Set([...inboxes, ...followerInboxes()].filter(inbox => !skip.includes(inbox)))) {
    await deliver(inbox, activity, ctx).catch(err => console.warn('[activitypub] deliver', inbox, err instanceof Error ? err.message : err))
  }
}

async function deliverTo(artworkId: string, note: ArtworkNote, recipient: RemoteActor | null, ctx: ApContext) {
  const activity = createActivity(note)
  const status = recipient ? await deliver(recipient.inbox, activity, ctx) : null
  finishShare(artworkId, status, recipient && status! < 300 ? permalinkOn(recipient, note.id) : null)
  return activity
}

/**
 * One public post per artwork. Only a visitor who asks for it is mentioned; the configured target account
 * (the Mastodon test account) still gets the post in its inbox, and sees it in its timeline by following the bot.
 * Sharing again only retries a delivery that failed.
 */
export async function shareArtwork(artwork: Artwork, ctx: ApContext, targetAccount: string, siteUrl: string, mention: RemoteActor | null): Promise<ArtworkShare> {
  const existing = getShare(artwork.id)
  if (existing) {
    const account = existing.target ?? targetAccount
    if (existing.status !== null ? existing.status < 300 : !account) return existing
    await deliverTo(artwork.id, getNote(artwork.id)!, await resolveAccount(account, ctx), ctx)
    return getShare(artwork.id)!
  }

  const target = targetAccount ? await resolveAccount(targetAccount, ctx) : null
  // The tagged visitor gets the permalink on their own instance.
  const recipient = mention ?? target
  const note = artworkNote(artwork, routeToJsonLd(artwork.route, siteUrl), ctx.bot, mention, new Date().toISOString())
  saveNote(artwork.id, note, recipient?.handle ?? null)
  const activity = await deliverTo(artwork.id, note, recipient, ctx)
  void deliverToOthers(activity, ctx, target ? [target.inbox] : [], [recipient?.inbox, recipient?.sharedInbox])
  return getShare(artwork.id)!
}
