// Photos of the works on the canvas.
// - DMG works: the IIIF Presentation 3 manifest on beeldbank.stad.gent, keyed by the work's inventory number
//   (DMG's own data API, data.designmuseumgent.be/v2, links it as crm:P129i_is_subject_of). Every photo in it
//   has its own rights statement: the first openly licensed photo is used, a copyrighted one only when there is
//   no other. The older manifests on api.collectie.gent that the stad.gent RDF links to were too unreliable
//   (8 s, then HTTP 503; docs/sparql-research.md, implementation note 10).
// - Wikidata works: P18 (image) → a thumbnail on upload.wikimedia.org.
// Both image servers send Access-Control-Allow-Origin: *, so the canvas stays exportable as PNG.
//
// Looked up per work, after the route (cached or not) is known, with its own cache: a photo belongs to a work,
// not to a route. A failed lookup is not cached (the next request tries again); "this work has no photo" is.
import { createHash } from 'node:crypto'
import type { Route, WorkImage } from '#shared/types/route'
import { QueryLog } from './client'
import { workNumbers, type DmgConfig } from './dmg'
import { wikidataImageFile, type WikidataConfig } from './wikidata'

const ONE_WEEK_SECONDS = 60 * 60 * 24 * 7
const BEELDBANK_MANIFEST = 'https://beeldbank.stad.gent/iiif/dmg:'
/** Thumbnail width in px: sharp enough for a disc on a high-density screen, ~5 KB a photo. */
const THUMB_WIDTH = 250
/** Per attempt; a manifest normally comes in ~0.6 s. */
const MANIFEST_TIMEOUT_MS = 4000
const MANIFEST_ATTEMPTS = 2
/** The whole photo step may not hold up a route longer than this: works still loading keep their glyph. */
const ATTACH_BUDGET_MS = 6000
/** Rights that allow showing and sharing the photo: CC0, the Public Domain Mark, CC BY and CC BY-SA. */
const OPEN_RIGHTS = /creativecommons\.org\/(publicdomain\/|licenses\/by(-sa)?\/)/

interface ImageConfigs {
  dmg: DmgConfig
  wikidata: WikidataConfig
}

type LanguageMap = Record<string, string[] | undefined>

/** The parts of a IIIF Presentation 3 manifest we read. */
interface IiifManifest {
  items?: {
    rights?: string
    requiredStatement?: { value?: LanguageMap }
    items?: { items?: { body?: { id?: string, service?: { 'id'?: string, '@id'?: string }[] } }[] }[]
  }[]
}

/** The first value of a IIIF language map, Dutch first (the UI language). */
function inLanguage(map: LanguageMap | undefined): string | undefined {
  return map?.nl?.[0] ?? map?.en?.[0] ?? Object.values(map ?? {})[0]?.[0]
}

/** The photo to show from a manifest: the first openly licensed one, else the first one, as a thumbnail. */
export function imageFromManifest(manifest: IiifManifest): WorkImage | null {
  const canvases = (manifest.items ?? []).filter(canvas => canvas.items?.[0]?.items?.[0]?.body)
  const canvas = canvases.find(c => c.rights && OPEN_RIGHTS.test(c.rights)) ?? canvases[0]
  const body = canvas?.items?.[0]?.items?.[0]?.body
  if (!canvas || !body) return null
  const service = body.service?.[0]
  const serviceId = service?.id ?? service?.['@id']
  const src = serviceId ? `${serviceId}/full/${THUMB_WIDTH},/0/default.jpg` : body.id
  if (!src?.startsWith('https://')) return null
  const credit = inLanguage(canvas.requiredStatement?.value)
  return { src, ...(canvas.rights ? { license: canvas.rights } : {}), ...(credit ? { credit } : {}) }
}

/** A work's manifest, or null when the image bank has none for it (HTTP 404). Other failures throw. */
async function fetchManifest(url: string, userAgent: string): Promise<IiifManifest | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'Accept': 'application/ld+json, application/json', 'User-Agent': userAgent }, signal: AbortSignal.timeout(MANIFEST_TIMEOUT_MS) })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return (await res.json()) as IiifManifest
    }
    catch (err) {
      if (attempt >= MANIFEST_ATTEMPTS) throw new Error(`IIIF manifest ${url}: ${(err as Error).message}`, { cause: err })
      await new Promise(resolve => setTimeout(resolve, 500))
    }
  }
}

/**
 * A Commons file ("Special:FilePath" IRI from P18) as a thumbnail URL on upload.wikimedia.org. The path is
 * derived from the MD5 of the file name, as MediaWiki stores it. 250 px is one of Wikimedia's standard
 * thumbnail sizes. Multi-page formats (TIFF, PDF, DjVu) need a page prefix and are skipped.
 */
export function commonsThumbnail(fileIri: string, width = THUMB_WIDTH): WorkImage | null {
  const [, encoded] = fileIri.match(/Special:FilePath\/(.+)$/) ?? []
  if (!encoded) return null
  const name = decodeURIComponent(encoded).replace(/ /g, '_')
  if (/\.(tiff?|pdf|djvu)$/i.test(name)) return null
  const md5 = createHash('md5').update(name).digest('hex')
  const file = encodeURIComponent(name)
  const suffix = /\.svg$/i.test(name) ? '.png' : ''
  return {
    src: `https://upload.wikimedia.org/wikipedia/commons/thumb/${md5[0]}/${md5.slice(0, 2)}/${file}/${width}px-${file}${suffix}`,
    credit: `Wikimedia Commons: ${name.replace(/_/g, ' ')}`,
  }
}

async function lookUpImage(configs: ImageConfigs, work: string): Promise<WorkImage | null> {
  const log = new QueryLog()
  if (work.startsWith('http://www.wikidata.org/entity/')) {
    const file = await wikidataImageFile(configs.wikidata, log, work)
    return file ? commonsThumbnail(file) : null
  }
  const number = (await workNumbers(configs.dmg, log, [work])).get(work)
  if (!number) return null
  const manifest = await fetchManifest(BEELDBANK_MANIFEST + encodeURIComponent(number), configs.dmg.userAgent)
  return manifest ? imageFromManifest(manifest) : null
}

/** One work's photo, cached for a week. Errors are thrown (and so not cached); "no photo" is cached as null. */
const cachedWorkImage = defineCachedFunction(
  async (configs: ImageConfigs, work: string): Promise<{ image: WorkImage | null }> => ({ image: await lookUpImage(configs, work) }),
  {
    name: 'work-image',
    maxAge: ONE_WEEK_SECONDS,
    swr: false,
    getKey: (_configs: ImageConfigs, work: string) => `v2-${createHash('sha256').update(work).digest('hex').slice(0, 32)}`,
  },
)

/** The route with a photo on every work that has one. Never fails: a work whose lookup fails keeps its glyph. */
export async function attachImages(configs: ImageConfigs, route: Route): Promise<Route> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const budget = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, ATTACH_BUDGET_MS, null)
  })
  const images = await Promise.all(route.nodes.map(async (node) => {
    if (node.kind !== 'work') return null
    const lookup = cachedWorkImage(configs, node.id)
      .then(result => result.image)
      .catch((err: unknown) => {
        console.warn('[images]', node.id, (err as Error).message)
        return null
      })
    return Promise.race([lookup, budget])
  }))
  clearTimeout(timer)
  return { ...route, nodes: route.nodes.map((node, i) => (images[i] ? { ...node, image: images[i] } : node)) }
}
