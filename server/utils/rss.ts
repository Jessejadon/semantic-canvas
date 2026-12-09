// RSS 2.0, written by hand: https://www.rssboard.org/rss-specification
import type { Artwork } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import { HOP_LABEL, SOURCE_NAME } from '#shared/utils/labels'

export interface FeedItem {
  artwork: Artwork
  imageBytes: number | null
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Not &apos;: the description is also HTML, which doesn't know it.
    .replace(/'/g, '&#39;')
}

/** RFC 822, which RSS 2.0 requires: "Wed, 09 Dec 2026 07:43:54 GMT". */
const rfc822 = (iso: string) => new Date(iso).toUTCString()

/** One line per step: the nodes it joins, the relationship and the SPARQL property that realises it. */
export function routeSteps(route: Route): string[] {
  const label = (iri: string) => route.nodes.find(node => node.id === iri)?.label ?? iri
  return route.steps.map(step =>
    `${label(step.from)} → ${label(step.to)} (${HOP_LABEL[step.hop]}, ${SOURCE_NAME[step.source]}: ${step.property})`)
}

/** Feed readers render the description as HTML, so the plain-text steps go in a list to keep their lines. */
function description(artwork: Artwork): string {
  const { route } = artwork
  const steps = routeSteps(route).map(line => `<li>${escapeXml(line)}</li>`).join('')
  return `<p><img src="${escapeXml(artwork.imageUrl)}" alt="${escapeXml(artwork.title)}"></p>`
    + `<p>Een route in ${route.hops} stappen via ${SOURCE_NAME[route.source]}:</p>`
    + `<ol>${steps}</ol>`
}

function item({ artwork, imageBytes }: FeedItem): string {
  return [
    '<item>',
    `<title>${escapeXml(artwork.title)}</title>`,
    `<link>${escapeXml(artwork.url)}</link>`,
    // The ID, not the URL: the GUID must not change when the site moves to another domain.
    `<guid isPermaLink="false">semantic-canvas:artwork:${artwork.id}</guid>`,
    `<pubDate>${rfc822(artwork.createdAt)}</pubDate>`,
    `<description>${escapeXml(description(artwork))}</description>`,
    imageBytes === null ? '' : `<enclosure url="${escapeXml(artwork.imageUrl)}" length="${imageBytes}" type="image/png"/>`,
    '</item>',
  ].filter(Boolean).join('\n')
}

export function rssFeed(items: FeedItem[], siteUrl: string): string {
  const base = siteUrl.replace(/\/$/, '')
  const updated = items[0]?.artwork.createdAt ?? new Date(0).toISOString()
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Semantic Canvas</title>
<link>${escapeXml(`${base}/`)}</link>
<description>Nieuw ontdekte semantische routes tussen werken van Design Museum Gent, als generatieve kunstwerken.</description>
<language>nl-BE</language>
<lastBuildDate>${rfc822(updated)}</lastBuildDate>
<atom:link href="${escapeXml(`${base}/feed.xml`)}" rel="self" type="application/rss+xml"/>
${items.map(item).join('\n')}
</channel>
</rss>
`
}
