// Just enough HTML reading for Webmention: tags and their attributes, no DOM.
const HIDDEN = /<!--[\s\S]*?-->|<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi
const TAG = /<([a-z][a-z0-9-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/gi
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' }

interface Tag {
  name: string
  attrs: Map<string, string>
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? entity
    const point = code[1]?.toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
    return point > 0 && point <= 0x10FFFF ? String.fromCodePoint(point) : entity
  })
}

function tagsOf(html: string): Tag[] {
  return [...html.replace(HIDDEN, '').matchAll(TAG)].map(([, name, attrs]) => ({
    name: name!.toLowerCase(),
    attrs: new Map([...(attrs ?? '').matchAll(ATTRIBUTE)].reverse()
      .map(([, key, double, single, bare]) => [key!.toLowerCase(), decodeEntities(double ?? single ?? bare ?? '')])),
  }))
}

export function resolveUrl(value: string, base: string): string | null {
  try {
    return new URL(value.trim(), base).href
  }
  catch {
    return null
  }
}

const withoutHash = (url: string) => url.replace(/#.*$/, '')

/** The Webmention check: does any href or src on the page point at the target? */
export function linksTo(html: string, base: string, target: string): boolean {
  const wanted = withoutHash(new URL(target).href)
  return tagsOf(html).some(({ attrs }) => ['href', 'src'].some((key) => {
    const value = attrs.get(key)
    const url = value === undefined ? null : resolveUrl(value, base)
    return url !== null && withoutHash(url) === wanted
  }))
}

const hasRel = (tag: Tag, rel: string) => (tag.attrs.get('rel') ?? '').toLowerCase().split(/\s+/).includes(rel)

/** The first <link> or <a> with rel="webmention", in document order. An empty href means the page itself. */
export function webmentionLinkIn(html: string, base: string): string | null {
  const tag = tagsOf(html).find(t => (t.name === 'link' || t.name === 'a') && t.attrs.has('href') && hasRel(t, 'webmention'))
  return tag ? resolveUrl(tag.attrs.get('href')!, base) : null
}

function clip(text: string | undefined, max: number): string | null {
  const clean = text?.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

export function pageMeta(html: string) {
  const tags = tagsOf(html)
  const meta = (key: string) => tags.find(t => t.name === 'meta' && (t.attrs.get('name') === key || t.attrs.get('property') === key))
    ?.attrs.get('content')
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  return {
    title: clip(meta('og:title') ?? (title ? decodeEntities(title) : undefined), 200),
    author: clip(meta('author') ?? meta('article:author') ?? meta('og:site_name'), 100),
    excerpt: clip(meta('description') ?? meta('og:description'), 280),
  }
}

export type PageMeta = ReturnType<typeof pageMeta>
