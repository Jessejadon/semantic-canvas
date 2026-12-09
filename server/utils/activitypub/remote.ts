// Other servers' actors: found through WebFinger, fetched with a signed GET (needed by instances in secure mode).
import { readText, safeFetch } from '../safeFetch'
import type { ApContext } from './bot'
import { signedHeaders } from './signature'

const ACTIVITY_JSON = 'application/activity+json, application/ld+json; profile="https://www.w3.org/ns/activitystreams"'

export interface RemoteActor {
  id: string
  inbox: string
  sharedInbox?: string
  /** @user@host */
  handle: string
  publicKeys: { id: string, owner: string, publicKeyPem: string }[]
}

async function fetchJson(url: string, ctx: ApContext, accept: string, signed: boolean): Promise<Record<string, unknown>> {
  const headers = { Accept: accept, ...(signed ? signedHeaders('GET', url, ctx.bot.keyId, ctx.privateKey) : {}) }
  const { response } = await safeFetch(url, ctx.fetch, { headers })
  const text = await readText(response)
  if (!response.ok) throw new Error(`GET ${url}: HTTP ${response.status}`)
  return JSON.parse(text) as Record<string, unknown>
}

const asString = (value: unknown) => (typeof value === 'string' ? value : undefined)

export async function fetchActor(url: string, ctx: ApContext): Promise<RemoteActor> {
  const document = await fetchJson(url, ctx, ACTIVITY_JSON, true)
  const id = asString(document.id)
  const inbox = asString(document.inbox)
  // An actor can only speak for its own server.
  if (!id || !inbox || new URL(id).host !== new URL(url).host) throw new Error(`Not a valid actor: ${url}`)
  const keys = [document.publicKey].flat().filter((key): key is Record<string, unknown> => typeof key === 'object' && key !== null)
  const endpoints = document.endpoints as Record<string, unknown> | undefined
  return {
    id,
    inbox,
    sharedInbox: asString(endpoints?.sharedInbox),
    handle: `@${asString(document.preferredUsername) ?? '?'}@${new URL(id).host}`,
    publicKeys: keys.map(key => ({ id: asString(key.id) ?? '', owner: asString(key.owner) ?? '', publicKeyPem: asString(key.publicKeyPem) ?? '' })),
  }
}

/** @user@host → the actor, through https://host/.well-known/webfinger. */
export async function resolveAccount(account: string, ctx: ApContext): Promise<RemoteActor> {
  const [, user, host] = account.trim().match(/^@?([^@\s/]+)@([^@\s/]+)$/) ?? []
  if (!user || !host) throw new Error(`Not a Fediverse account: ${account}`)
  const finger = await fetchJson(`https://${host}/.well-known/webfinger?resource=${encodeURIComponent(`acct:${user}@${host}`)}`,
    ctx, 'application/jrd+json, application/json', false)
  const self = (finger.links as Record<string, unknown>[] | undefined)
    ?.find(link => link.rel === 'self' && /activity\+json|ld\+json/.test(asString(link.type) ?? ''))
  const href = asString(self?.href)
  if (!href) throw new Error(`No ActivityPub actor for ${account}`)
  return { ...(await fetchActor(href, ctx)), handle: `@${user}@${host}` }
}

/** POSTs a signed activity to an inbox and returns its HTTP status (Mastodon answers 202). */
export async function deliver(inbox: string, activity: object, ctx: ApContext): Promise<number> {
  const body = JSON.stringify(activity)
  const { response } = await safeFetch(inbox, ctx.fetch, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/activity+json',
      ...signedHeaders('POST', inbox, ctx.bot.keyId, ctx.privateKey, body),
    },
    body,
  })
  const text = await readText(response)
  if (!response.ok) console.warn('[activitypub] deliver', inbox, response.status, text.slice(0, 300))
  return response.status
}
