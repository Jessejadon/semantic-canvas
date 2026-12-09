// ActivityStreams 2.0 objects, built by hand: https://www.w3.org/TR/activitystreams-core/
import type { Artwork } from '#shared/types/artwork'
import { escapeXml as escapeHtml, routeSteps } from '../rss'
import { type Bot, noteUrl } from './bot'
import type { RemoteActor } from './remote'

const AS_CONTEXT = 'https://www.w3.org/ns/activitystreams'
const SECURITY_CONTEXT = 'https://w3id.org/security/v1'
export const PUBLIC = `${AS_CONTEXT}#Public`

export function actorDocument(bot: Bot, publicKeyPem: string) {
  return {
    '@context': [AS_CONTEXT, SECURITY_CONTEXT],
    'id': bot.actor,
    'type': 'Service',
    'preferredUsername': 'bot',
    'name': 'Semantic Canvas',
    'summary': '<p>Generatieve kunst uit semantische routes tussen werken van Design Museum Gent, via Linked Data en Wikidata.</p>',
    'url': bot.base,
    'inbox': bot.inbox,
    'outbox': bot.outbox,
    'followers': bot.followers,
    'manuallyApprovesFollowers': false,
    'discoverable': true,
    'publicKey': { id: bot.keyId, owner: bot.actor, publicKeyPem },
  }
}

function noteContent(artwork: Artwork, mention: RemoteActor | null): string {
  const [user] = mention?.handle.slice(1).split('@') ?? []
  const greeting = mention
    ? `<span class="h-card"><a href="${escapeHtml(mention.id)}" class="u-url mention">@<span>${escapeHtml(user ?? '')}</span></a></span> `
    : ''
  const steps = routeSteps(artwork.route).map(escapeHtml).join('<br>')
  return `<p>${greeting}Nieuw kunstwerk: ${escapeHtml(artwork.title)}</p>`
    + `<p>${steps}</p>`
    + `<p><a href="${escapeHtml(artwork.url)}">${escapeHtml(artwork.url)}</a></p>`
}

/** The route rides along as a JSON-LD string under our own term, which other servers ignore but keep. */
export function artworkNote(artwork: Artwork, routeJsonLd: object, bot: Bot, mention: RemoteActor | null, published: string) {
  const content = noteContent(artwork, mention)
  return {
    '@context': [AS_CONTEXT, { sc: `${bot.base}/ns#`, routeJsonLd: 'sc:routeJsonLd' }],
    'id': noteUrl(bot, artwork.id),
    'type': 'Note',
    'attributedTo': bot.actor,
    'published': published,
    'url': artwork.url,
    'to': [PUBLIC],
    'cc': [bot.followers, ...(mention ? [mention.id] : [])],
    content,
    'contentMap': { nl: content },
    'attachment': [{ type: 'Image', mediaType: 'image/png', url: artwork.imageUrl, name: `Generatief kunstwerk: ${artwork.title}` }],
    'tag': mention ? [{ type: 'Mention', href: mention.id, name: mention.handle }] : [],
    'routeJsonLd': JSON.stringify(routeJsonLd),
  }
}

export type ArtworkNote = ReturnType<typeof artworkNote>

export function createActivity(note: ArtworkNote) {
  const { '@context': context, ...object } = note
  return {
    '@context': context,
    'id': `${note.id}/activity`,
    'type': 'Create',
    'actor': note.attributedTo,
    'published': note.published,
    'to': note.to,
    'cc': note.cc,
    object,
  }
}

export function acceptActivity(bot: Bot, follow: Record<string, unknown>) {
  return {
    '@context': AS_CONTEXT,
    'id': `${bot.actor}#accepts/${crypto.randomUUID()}`,
    'type': 'Accept',
    'actor': bot.actor,
    'object': follow,
  }
}
