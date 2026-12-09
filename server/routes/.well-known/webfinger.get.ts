// WebFinger (RFC 7033): turns @bot@<domain> into the bot's actor URL.
import { BOT_NAME, botOf } from '../../utils/activitypub/bot'

export default defineEventHandler((event) => {
  const bot = botOf(useRuntimeConfig(event).public.siteUrl)
  const resource = String(getQuery(event).resource ?? '')
  const subject = `acct:${BOT_NAME}@${bot.host}`
  if (resource.toLowerCase() !== subject.toLowerCase() && resource !== bot.actor) {
    throw createError({ statusCode: 404, statusMessage: 'Unknown resource' })
  }
  setResponseHeader(event, 'Content-Type', 'application/jrd+json; charset=utf-8')
  setResponseHeader(event, 'Access-Control-Allow-Origin', '*')
  return JSON.stringify({
    subject,
    aliases: [bot.actor],
    links: [
      { rel: 'self', type: 'application/activity+json', href: bot.actor },
      { rel: 'http://webfinger.net/rel/profile-page', type: 'text/html', href: bot.base },
    ],
  })
})
