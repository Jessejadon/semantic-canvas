import { createActivity } from '../../../utils/activitypub/activitystreams'
import { botOf, sendActivityJson } from '../../../utils/activitypub/bot'
import { noteCount, recentNotes } from '../../../utils/activitypub/store'

export default defineEventHandler((event) => {
  const bot = botOf(useRuntimeConfig(event).public.siteUrl)
  return sendActivityJson(event, {
    '@context': 'https://www.w3.org/ns/activitystreams',
    'id': bot.outbox,
    'type': 'OrderedCollection',
    'totalItems': noteCount(),
    'orderedItems': recentNotes().map(note => createActivity(note)).map(({ '@context': _context, ...activity }) => activity),
  })
})
