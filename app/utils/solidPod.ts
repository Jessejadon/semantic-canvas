// The user's Pod through Inrupt's solid-client, imported on demand: it only runs in the browser.
import type { Artwork } from '#shared/types/artwork'

type AuthFetch = typeof globalThis.fetch

const FOLDER = 'semantic-canvas/'
const PRIVATE_FOLDER = 'semantic-canvas-private/'
const PAIRS_FILE = 'saved-pairs.json'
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

type SolidClient = Awaited<ReturnType<typeof solidClient>>

const READ_ONLY = { read: true, append: false, write: false, control: false }
const NO_ACCESS = { read: false, append: false, write: false, control: false }

/** Sets public access in a WAC resource's own ACL (created from the inherited one if needed); `inherit` also covers a folder's files. */
async function setPublicWac(sc: SolidClient, url: string, fetch: AuthFetch, inherit: boolean, access = READ_ONLY) {
  const resource = await sc.getResourceInfoWithAcl(url, { fetch })
  if (!sc.hasAccessibleAcl(resource)) throw new Error(`No access to the rules of ${url}`)
  let acl = sc.hasResourceAcl(resource)
    ? sc.getResourceAcl(resource)
    : sc.hasFallbackAcl(resource) ? sc.createAclFromFallbackAcl(resource) : null
  if (!acl) throw new Error(`No rules to start from for ${url}`)
  acl = sc.setPublicResourceAccess(acl, access)
  if (inherit) acl = sc.setPublicDefaultAccess(acl, access)
  await sc.saveAclFor(resource, acl, { fetch })
}

/**
 * WAC (Community Solid Server, solidcommunity.net): one rule on the folder that its files inherit.
 * universalAccess silently skips WAC rules it fails to save, so it is only used for ACP (Inrupt).
 */
async function makePublic(sc: SolidClient, folder: string, files: string[], fetch: AuthFetch) {
  if (await sc.acp_ess_2.isAcpControlled(folder, { fetch })) {
    for (const url of [folder, ...files]) {
      const access = await sc.universalAccess.setPublicAccess(url, { read: true }, { fetch })
      if (!access?.read) throw new Error(`Could not make ${url} public`)
    }
    return
  }
  await setPublicWac(sc, folder, fetch, true)
  // A file with rules of its own doesn't inherit the folder's.
  for (const url of files) {
    if (sc.hasResourceAcl(await sc.getResourceInfoWithAcl(url, { fetch }))) await setPublicWac(sc, url, fetch, false)
  }
}

/** Asked without the session, the way an <img> or another app sees it. */
const isPublic = async (url: string) =>
  (await globalThis.fetch(url, { method: 'HEAD', credentials: 'omit', cache: 'no-store' })).ok

async function assertPublic(urls: string[]) {
  for (const url of urls) {
    if (!await isPublic(url)) throw new Error(`${url} is not public`)
  }
}

/** Copies an artwork into a public folder of the Pod: the PNG, and the artwork's JSON-LD (with the route) pointing at that copy. */
export async function saveArtworkToPod(artworkId: string, podRoot: string, fetch: AuthFetch): Promise<string> {
  const sc = await solidClient()
  const { artwork, jsonld } = await $fetch<{ artwork: Artwork, jsonld: Record<string, unknown> }>(`/api/artworks/${encodeURIComponent(artworkId)}`)
  const folder = withSlash(podRoot) + FOLDER
  const pngUrl = `${folder}${artwork.id}.png`
  const fileUrl = `${folder}${artwork.id}.jsonld`

  const image = await globalThis.fetch(artwork.imageUrl)
  if (!image.ok || image.headers.get('content-type') !== 'image/png') throw new Error(`No PNG at ${artwork.imageUrl}`)
  const png = await image.blob()
  await sc.overwriteFile(pngUrl, png, { contentType: 'image/png', fetch })
  const document = { ...jsonld, image: { '@id': pngUrl, '@type': 'schema:ImageObject' } }
  await sc.overwriteFile(fileUrl, new Blob([JSON.stringify(document, null, 2)], { type: 'application/ld+json' }), {
    contentType: 'application/ld+json',
    fetch,
  })

  await makePublic(sc, folder, [pngUrl, fileUrl], fetch)
  await assertPublic([pngUrl, fileUrl])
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

const pairsFile = (podRoot: string) => withSlash(podRoot) + PRIVATE_FOLDER + PAIRS_FILE

/** The saved pairs as stored, or null when there is no file yet. Plain JSON: only this app reads it. */
export async function readPodPairs(podRoot: string, fetch: AuthFetch): Promise<unknown> {
  const sc = await solidClient()
  try {
    return JSON.parse(await (await sc.getFile(pairsFile(podRoot), { fetch })).text())
  }
  catch (err) {
    if (statusOf(err) === 404) return null
    throw err
  }
}

/**
 * A new folder normally inherits the Pod root's owner-only rules, but some Pods make everything public,
 * so it is checked like the artworks are, the other way round.
 */
export async function writePodPairs(podRoot: string, pairs: unknown[], fetch: AuthFetch) {
  const sc = await solidClient()
  const url = pairsFile(podRoot)
  await sc.overwriteFile(url, new Blob([JSON.stringify({ pairs }, null, 2)], { type: 'application/json' }), {
    contentType: 'application/json',
    fetch,
  })
  if (!await isPublic(url)) return
  const folder = withSlash(podRoot) + PRIVATE_FOLDER
  if (await sc.acp_ess_2.isAcpControlled(folder, { fetch })) {
    for (const target of [folder, url]) await sc.universalAccess.setPublicAccess(target, { read: false, append: false, write: false }, { fetch })
  }
  else {
    await setPublicWac(sc, folder, fetch, true, NO_ACCESS)
    if (sc.hasResourceAcl(await sc.getResourceInfoWithAcl(url, { fetch }))) await setPublicWac(sc, url, fetch, false, NO_ACCESS)
  }
  if (await isPublic(url)) throw new Error(`${url} stays public`)
}
