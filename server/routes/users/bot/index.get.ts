import { actorDocument } from '../../../utils/activitypub/activitystreams'
import { apContext, sendActivityJson, wantsActivityJson } from '../../../utils/activitypub/bot'

/** Fediverse servers get the actor; browsers go to the site. */
export default defineEventHandler((event) => {
  if (!wantsActivityJson(event)) return sendRedirect(event, '/')
  const { bot, publicKeyPem } = apContext(event)
  return sendActivityJson(event, actorDocument(bot, publicKeyPem))
})
