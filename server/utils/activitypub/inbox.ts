import { acceptActivity } from './activitystreams'
import type { ApContext } from './bot'
import { deliver, type RemoteActor } from './remote'
import { removeFollower, saveFollower } from './store'

const idOf = (value: unknown) => (typeof value === 'string' ? value : (value as { id?: unknown } | null)?.id)

/** Follows are accepted straight away; everything else is acknowledged and ignored. */
export function handleActivity(activity: Record<string, unknown>, sender: RemoteActor, ctx: ApContext) {
  if (activity.type === 'Follow' && idOf(activity.object) === ctx.bot.actor) {
    saveFollower(sender.id, sender.sharedInbox ?? sender.inbox)
    deliver(sender.inbox, acceptActivity(ctx.bot, activity), ctx)
      .catch(err => console.warn('[activitypub] accept', sender.id, err instanceof Error ? err.message : err))
    return
  }
  const undone = activity.object as Record<string, unknown> | undefined
  if (activity.type === 'Undo' && undone?.type === 'Follow') removeFollower(sender.id)
}
