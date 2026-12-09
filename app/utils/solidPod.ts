// The user's Pod through Inrupt's solid-client, imported on demand: it only runs in the browser.
import type { Artwork } from '#shared/types/artwork'

type AuthFetch = typeof globalThis.fetch

const FOLDER = 'semantic-canvas/'
const SCHEMA = 'https://schema.org/'
const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type'
const FOAF_NAME = 'http://xmlns.com/foaf/0.1/name'
const VCARD_FN = 'http://www.w3.org/2006/vcard/ns#fn'

export interface PodProfile {
  name: string
  podRoot: string
}

export interface PodArtwork {
  file: string
  title: string
  createdAt: string | null
  page: string | null
  image: string | null
}

const solidClient = () => import('@inrupt/solid-client')
const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`)
const statusOf = (err: unknown) => (err as { statusCode?: number }).statusCode

export async function loadProfile(webId: string, fetch: AuthFetch): Promise<PodProfile> {
  const sc = await solidClient()
  const profile = sc.getThing(await sc.getSolidDataset(webId, { fetch }), webId)
  const name = profile && (sc.getStringNoLocale(profile, FOAF_NAME) ?? sc.getStringNoLocale(profile, VCARD_FN))
  const pods = await sc.getPodUrlAll(webId, { fetch }).catch(() => [])
  return { name: name || new URL(webId).hostname, podRoot: withSlash(pods[0] ?? new URL('/', webId).href) }
}

/**
 * Copies an artwork into a public folder of the Pod: the PNG, and the artwork's JSON-LD (with the route)
 * pointing at that copy. Rights are set per resource, as a folder's rights don't reach its files everywhere.
 */
export async function saveArtworkToPod(artworkId: string, podRoot: string, fetch: AuthFetch): Promise<string> {
  const sc = await solidClient()
  const { artwork, jsonld } = await $fetch<{ artwork: Artwork, jsonld: Record<string, unknown> }>(`/api/artworks/${encodeURIComponent(artworkId)}`)
  const folder = withSlash(podRoot) + FOLDER
  const pngUrl = `${folder}${artwork.id}.png`
  const fileUrl = `${folder}${artwork.id}.jsonld`

  const png = await (await globalThis.fetch(artwork.imageUrl)).blob()
  await sc.overwriteFile(pngUrl, png, { contentType: 'image/png', fetch })
  const document = { ...jsonld, image: { '@id': pngUrl, '@type': 'schema:ImageObject' } }
  await sc.overwriteFile(fileUrl, new Blob([JSON.stringify(document, null, 2)], { type: 'application/ld+json' }), {
    contentType: 'application/ld+json',
    fetch,
  })

  for (const url of [folder, pngUrl, fileUrl]) {
    const access = await sc.universalAccess.setPublicAccess(url, { read: true }, { fetch })
    if (!access?.read) throw new Error(`Could not make ${url} public`)
  }
  return fileUrl
}

/** Read as RDF, so it doesn't matter how the Pod server stores or reserialises the JSON-LD. */
export async function listPodArtworks(podRoot: string, fetch: AuthFetch): Promise<PodArtwork[]> {
  const sc = await solidClient()
  const folder = withSlash(podRoot) + FOLDER
  let container
  try {
    container = await sc.getSolidDataset(folder, { fetch })
  }
  catch (err) {
    if (statusOf(err) === 404) return []
    throw err
  }
  const files = sc.getContainedResourceUrlAll(container).filter(url => url.endsWith('.jsonld'))
  const items = await Promise.all(files.map(async (file): Promise<PodArtwork | null> => {
    try {
      const dataset = await sc.getSolidDataset(file, { fetch })
      const thing = sc.getThingAll(dataset).find(t => sc.getUrlAll(t, RDF_TYPE).includes(`${SCHEMA}VisualArtwork`))
      if (!thing) return null
      return {
        file,
        title: sc.getStringNoLocale(thing, `${SCHEMA}name`) ?? file,
        createdAt: sc.getDatetime(thing, `${SCHEMA}dateCreated`)?.toISOString() ?? null,
        page: sc.getUrl(thing, `${SCHEMA}url`),
        image: sc.getUrl(thing, `${SCHEMA}image`),
      }
    }
    catch {
      return null
    }
  }))
  return items.filter(item => item !== null).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
}
