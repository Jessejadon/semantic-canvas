// Work photos: DMG via the beeldbank IIIF manifests (the api.collectie.gent ones the RDF links to kept failing),
// Wikidata via P18. Both servers send CORS *, which keeps the canvas exportable. Cached per work, not per route.
import { createHash } from 'node:crypto'
import type { Route, WorkImage } from '#shared/types/route'
import { QueryLog } from './client'
import { workNumbers, type DmgConfig } from './dmg'
import { wikidataImageFile, type WikidataConfig } from './wikidata'

const ONE_WEEK_SECONDS = 60 * 60 * 24 * 7
const BEELDBANK_MANIFEST = 'https://beeldbank.stad.gent/iiif/dmg:'
const THUMB_WIDTH = 250
const MANIFEST_TIMEOUT_MS = 4000
const MANIFEST_ATTEMPTS = 2
/** Works whose photo isn't there in time keep their rosette. */
const ATTACH_BUDGET_MS = 6000
/** CC0, Public Domain Mark, CC BY, CC BY-SA */
const OPEN_RIGHTS = /creativecommons\.org\/(publicdomain\/|licenses\/by(-sa)?\/)/

interface ImageConfigs {
  dmg: DmgConfig
  wikidata: WikidataConfig
}

type LanguageMap = Record<string, string[] | undefined>

/** The parts of a IIIF Presentation 3 manifest we read. Rights are per photo. */
interface IiifManifest {
  items?: {
    rights?: string
    requiredStatement?: { value?: LanguageMap }
    items?: { items?: { body?: { id?: string, service?: { 'id'?: string, '@id'?: string }[] } }[] }[]
  }[]
}

function inLanguage(map: LanguageMap | undefined): string | undefined {
  return map?.nl?.[0] ?? map?.en?.[0] ?? Object.values(map ?? {})[0]?.[0]
}

/** The first openly licensed photo, else the first one. */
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

/** Null for a 404; other failures throw, so they aren't cached. */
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

/** MediaWiki's thumbnail path comes from the MD5 of the file name. Multi-page formats need a page prefix: skipped. */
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

const cachedWorkImage = defineCachedFunction(
  async (configs: ImageConfigs, work: string): Promise<{ image: WorkImage | null }> => ({ image: await lookUpImage(configs, work) }),
  {
    name: 'work-image',
    maxAge: ONE_WEEK_SECONDS,
    swr: false,
    getKey: (_configs: ImageConfigs, work: string) => `v2-${createHash('sha256').update(work).digest('hex').slice(0, 32)}`,
  },
)

/** Never fails: a work whose lookup fails keeps its rosette. */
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
