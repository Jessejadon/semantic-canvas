import { botOf, sendActivityJson } from '../../../utils/activitypub/bot'
import { followerCount } from '../../../utils/activitypub/store'

/** Only the count: who follows the bot is nobody else's business. */
export default defineEventHandler((event) => {
  const bot = botOf(useRuntimeConfig(event).public.siteUrl)
  return sendActivityJson(event, {
    '@context': 'https://www.w3.org/ns/activitystreams',
    'id': bot.followers,
    'type': 'OrderedCollection',
    'totalItems': followerCount(),
  })
})
