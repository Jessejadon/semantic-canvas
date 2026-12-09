// The bot actor (@bot@<domain>): its URLs, key and the context every ActivityPub request needs.
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto'
import type { H3Event } from 'h3'
import { fetchOptions, type FetchOptions } from '../safeFetch'

export const BOT_NAME = 'bot'

export interface Bot {
  base: string
  host: string
  actor: string
  keyId: string
  inbox: string
  outbox: string
  followers: string
}

export function botOf(siteUrl: string): Bot {
  const base = siteUrl.replace(/\/$/, '')
  const actor = `${base}/users/${BOT_NAME}`
  return {
    base,
    host: new URL(base).host,
    actor,
    keyId: `${actor}#main-key`,
    inbox: `${actor}/inbox`,
    outbox: `${actor}/outbox`,
    followers: `${actor}/followers`,
  }
}

export const noteUrl = (bot: Bot, artworkId: string) => `${bot.actor}/notes/${artworkId}`

interface BotKeys {
  privateKey: KeyObject
  publicKeyPem: string
}

let cachedKeys: { pem: string, keys: BotKeys } | undefined

/** .env files and hosting panels often keep the PEM on one line with literal \n. */
function botKeys(pem: string): BotKeys {
  if (!pem) throw createError({ statusCode: 503, statusMessage: 'ActivityPub is not configured: NUXT_ACTIVITYPUB_PRIVATE_KEY is missing' })
  if (cachedKeys?.pem === pem) return cachedKeys.keys
  const privateKey = createPrivateKey(pem.replaceAll(String.raw`\n`, '\n'))
  const publicKeyPem = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString()
  cachedKeys = { pem, keys: { privateKey, publicKeyPem } }
  return cachedKeys.keys
}

export interface ApContext {
  bot: Bot
  privateKey: KeyObject
  publicKeyPem: string
  fetch: FetchOptions
}

export function apContext(event: H3Event): ApContext {
  const config = useRuntimeConfig(event)
  const keys = botKeys(config.activitypub.privateKey)
  return { bot: botOf(config.public.siteUrl), ...keys, fetch: fetchOptions(config) }
}

export const wantsActivityJson = (event: H3Event) =>
  /application\/(activity\+json|ld\+json)/.test(getRequestHeader(event, 'accept') ?? '')

export function sendActivityJson(event: H3Event, document: unknown): string {
  setResponseHeader(event, 'Content-Type', 'application/activity+json; charset=utf-8')
  setResponseHeader(event, 'Access-Control-Allow-Origin', '*')
  return JSON.stringify(document)
}
