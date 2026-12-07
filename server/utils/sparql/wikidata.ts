// Wikidata mode: route between two DMG works whose middle part runs through Wikidata.
// Background for every choice in this file: docs/sparql-research.md §5–9.
import type { HopType, Route, RouteNode, RouteStep, WikidataStrategy } from '#shared/types/route'
import gettyWikidata from '../../data/getty-wikidata.json'
import { isRetryable, QueryLog, sparqlIri, sparqlSelect, SparqlTimeoutError, type SparqlRow } from './client'
import { agentWikidataIds, DMG_HOP_PATHS, dmgLabels, hubsOfWork, nodeKindOf, workPages, type DmgConfig, type WorkHub } from './dmg'
import { NoWikidataLinkError, NoWikidataRouteError } from './errors'

export interface WikidataConfig {
  endpoint: string
  fallbackEndpoint: string
  timeoutMs: number
  minIntervalMs: number
  userAgent: string
}

const WD_PREFIXES = `
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`

/** The DMG hop types mirrored on Wikidata properties (§8). Order = preference when ranking. */
export const WIKIDATA_HOP_PROPERTIES: Record<HopType, string[]> = {
  maker: ['P170', 'P84', 'P287'], // creator, architect, designed by
  material: ['P186'], // made from material
  technique: ['P2079'], // fabrication method
  place: ['P1071'], // location of creation
  objectType: ['P31'], // instance of (on works)
}

const HOP_RANK: Record<HopType, number> = { maker: 0, material: 1, technique: 2, place: 3, objectType: 4 }
const PROPERTY_TO_HOP = new Map(
  Object.entries(WIKIDATA_HOP_PROPERTIES).flatMap(([hop, props]) => props.map(p => [p, hop as HopType] as const)),
)
const ALL_PROPERTIES = [...PROPERTY_TO_HOP.keys()].map(p => `wdt:${p}`).join(' ')
const MAKER_PROPERTIES = WIKIDATA_HOP_PROPERTIES.maker.map(p => `wdt:${p}`).join(' ')
const NON_MAKER_PROPERTIES = [...PROPERTY_TO_HOP].filter(([, hop]) => hop !== 'maker').map(([p]) => `wdt:${p}`).join(' ')

const WD_ENTITY = 'http://www.wikidata.org/entity/'
const WD_DIRECT = 'http://www.wikidata.org/prop/direct/'
/** "human" — never a meaningful hub between works. */
const BLOCKED_HUBS = new Set([`${WD_ENTITY}Q5`])

// ---------------------------------------------------------------- transport

let lastRequestAt = 0

/** Space requests out: both Wikidata endpoints answer bursts with HTTP 429. */
async function throttle(minIntervalMs: number): Promise<void> {
  const wait = lastRequestAt + minIntervalMs - Date.now()
  lastRequestAt = Date.now() + Math.max(wait, 0)
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
}

/**
 * Official endpoint first. On HTTP 429/5xx or a broken-off response, retry once on the QLever fallback.
 * A timeout is NOT retried: it propagates as SparqlTimeoutError and becomes the visual warning (goal 2).
 */
async function select(cfg: WikidataConfig, log: QueryLog, query: string): Promise<SparqlRow[]> {
  const full = `${WD_PREFIXES}\n${query}`
  await throttle(cfg.minIntervalMs)
  try {
    return log.record(await sparqlSelect(cfg.endpoint, full, cfg)).rows
  }
  catch (err) {
    if (isRetryable(err) && cfg.fallbackEndpoint) {
      return log.record(await sparqlSelect(cfg.fallbackEndpoint, full, cfg)).rows
    }
    throw err
  }
}

const propertyId = (iri: string) => iri.replace(WD_DIRECT, '')
const hopOfProperty = (iri: string) => PROPERTY_TO_HOP.get(propertyId(iri))!

// ---------------------------------------------------------------- mapping DMG hubs to Wikidata (§9c, §9d)

interface MappedHub extends WorkHub {
  qid: string
}

/**
 * Getty AAT / TGN IRI → Wikidata QID (via P1014 / P1667), from the pre-built table
 * server/data/getty-wikidata.json (built by `pnpm data:wikidata-map`). A live lookup took 0.3–12 s
 * for the same IDs, so it is kept out of the 5 s route budget.
 */
function gettyToWikidata(hub: string): string | undefined {
  const [, vocab, id] = hub.match(/^http:\/\/vocab\.getty\.edu\/(aat|tgn)\/(\d+)$/) ?? []
  if (!vocab || !id) return undefined
  return (gettyWikidata[vocab as 'aat' | 'tgn'] as Record<string, string>)[id]
}

async function mappedHubsOfWorks(
  dmg: DmgConfig, log: QueryLog, works: [string, string],
): Promise<[MappedHub[], MappedHub[]]> {
  const hubs = await Promise.all(works.map(work => hubsOfWork(dmg, log, work)))
  const makers = [...new Set(hubs.flat().filter(h => h.hop === 'maker').map(h => h.hub))]
  const agents = await agentWikidataIds(dmg, log, makers)
  const qidOf = (h: WorkHub) => (h.hop === 'maker' ? agents.get(h.hub) : gettyToWikidata(h.hub))
  return hubs.map(list => list.flatMap((h) => {
    const qid = qidOf(h)
    return qid && !BLOCKED_HUBS.has(qid) ? [{ ...h, qid }] : []
  })) as [MappedHub[], MappedHub[]]
}

// ---------------------------------------------------------------- the three strategies

/** A route candidate before labels are attached. */
interface Candidate {
  strategy: WikidataStrategy
  ids: string[]
  steps: Omit<RouteStep, 'from' | 'to'>[]
  /** Nodes that only exist in Wikidata (not DMG hubs), with their kind. */
  wikidataNodes: Map<string, RouteNode['kind']>
}

const dmgStep = (hop: HopType) => ({ hop, property: DMG_HOP_PATHS[hop], source: 'dmg' as const })
const wdStep = (propertyIri: string) => ({ hop: hopOfProperty(propertyIri), property: `wdt:${propertyId(propertyIri)}`, source: 'wikidata' as const })

/**
 * DMG hubs that both works already share (e.g. "vaas"). A shared hub is the DMG route itself, so it is
 * never a Wikidata answer on its own; it can still be one end of a bridge through a Wikidata work.
 */
function sharedHubs(a: MappedHub[], b: MappedHub[]): string[] {
  const qidsB = new Set(b.map(h => h.qid))
  return [...new Set(a.filter(h => qidsB.has(h.qid)).map(h => h.hub))]
}

/** True when the two hub lists contain at least one pair of different QIDs (the bridges need ?ha != ?hb). */
const hasDistinctPair = (a: MappedHub[], b: MappedHub[]) => a.some(ha => b.some(hb => hb.qid !== ha.qid))

/** Strategies that actually sent a query, for the "no route via Wikidata" explanation. */
type Tried = WikidataStrategy[]

const qidValues = (hubs: MappedHub[]) => [...new Set(hubs.map(h => h.qid))].map(sparqlIri).join(' ')

/** Pick the most specific bridge row (maker/material before object type) and orient it from → to. */
function bestBridge(
  strategy: WikidataStrategy, from: string, to: string, rows: SparqlRow[],
  /** Which side the ?ha column belongs to. */
  haSide: 'a' | 'b', a: MappedHub[], b: MappedHub[],
): Candidate | null {
  if (!rows.length) return null
  const score = (row: SparqlRow) => HOP_RANK[hopOfProperty(row.pa!)] + HOP_RANK[hopOfProperty(row.pb!)]
  const best = [...rows].sort((x, y) => score(x) - score(y))[0]!
  // Normalise to: hubA (side a) —propA— work —propB— hubB (side b)
  const [qidA, propA, qidB, propB] = haSide === 'a'
    ? [best.ha!, best.pa!, best.hb!, best.pb!]
    : [best.hb!, best.pb!, best.ha!, best.pa!]
  const hubA = a.find(h => h.qid === qidA)!
  const hubB = b.find(h => h.qid === qidB)!
  return {
    strategy,
    ids: [from, hubA.hub, best.work!, hubB.hub, to],
    steps: [dmgStep(hubA.hop), wdStep(propA), wdStep(propB), dmgStep(hubB.hop)],
    wikidataNodes: new Map([[best.work!, 'work']]),
  }
}

/**
 * Strategy 1 — maker bridge: a Wikidata work BY a maker of one side that shares any hub with the other side.
 * A → maker ← work → hub ← B. Anchored on a maker (a few hundred works), so it stays well under 5 s.
 */
async function makerBridge(cfg: WikidataConfig, log: QueryLog, tried: Tried, from: string, to: string, a: MappedHub[], b: MappedHub[]): Promise<Candidate | null> {
  for (const [anchorSide, makers, other] of [['a', a, b], ['b', b, a]] as const) {
    const anchors = makers.filter(h => h.hop === 'maker')
    if (!anchors.length || !hasDistinctPair(anchors, other)) continue
    if (!tried.includes('makerBridge')) tried.push('makerBridge')
    const rows = await select(cfg, log, `
SELECT ?work ?pa ?ha ?pb ?hb WHERE {
  VALUES ?ha { ${qidValues(anchors)} }
  VALUES ?pa { ${MAKER_PROPERTIES} }
  ?work ?pa ?ha .
  VALUES ?hb { ${qidValues(other)} }
  VALUES ?pb { ${ALL_PROPERTIES} }
  ?work ?pb ?hb .
  FILTER(?ha != ?hb)
}
LIMIT 200`)
    const candidate = bestBridge('makerBridge', from, to, rows, anchorSide, a, b)
    if (candidate) return candidate
  }
  return null
}

/**
 * Strategy 3 (last resort) — hub bridge: a Wikidata work that shares a material/technique/type with BOTH works.
 * A → hubA ← work → hubB ← B (§9d). Expensive: hubs like "silver" or "vase" have tens of thousands of
 * works, so this is the query most likely to hit the 5 s timeout. Places are left out: they made it
 * 2–3× slower (France, Belgium, … are huge).
 */
async function hubBridge(cfg: WikidataConfig, log: QueryLog, tried: Tried, from: string, to: string, a: MappedHub[], b: MappedHub[]): Promise<Candidate | null> {
  const usable = (hubs: MappedHub[]) => hubs.filter(h => h.hop !== 'maker' && h.hop !== 'place')
  const ha = usable(a)
  const hb = usable(b)
  // Two works that only have "vaas" in common leave no pair to bridge: skip the (expensive) query.
  if (!hasDistinctPair(ha, hb)) return null
  tried.push('hubBridge')
  const rows = await select(cfg, log, `
SELECT ?work ?pa ?ha ?pb ?hb WHERE {
  VALUES ?ha { ${qidValues(ha)} }
  VALUES ?hb { ${qidValues(hb)} }
  VALUES ?pa { ${NON_MAKER_PROPERTIES} }
  VALUES ?pb { ${NON_MAKER_PROPERTIES} }
  ?work ?pa ?ha .
  ?work ?pb ?hb .
  FILTER(?ha != ?hb)
}
LIMIT 200`)
  return bestBridge('hubBridge', from, to, rows, 'a', a, b)
}

/**
 * Strategy 2 — maker meet in the middle (§8): for each side, the makers' Wikidata works and their
 * material/technique/place/type; intersect in code. A → maker ← workA → hub ← workB → maker ← B.
 * Only makers are expanded: material hubs are far too large (§9d).
 */
async function makerMeetInMiddle(cfg: WikidataConfig, log: QueryLog, tried: Tried, from: string, to: string, a: MappedHub[], b: MappedHub[]): Promise<Candidate | null> {
  const makersA = a.filter(h => h.hop === 'maker')
  const makersB = b.filter(h => h.hop === 'maker')
  if (!makersA.length || !makersB.length) return null
  tried.push('makerMeetInMiddle')

  const side = (makers: MappedHub[]) => select(cfg, log, `
SELECT ?maker ?mp ?work ?hp ?hub WHERE {
  VALUES ?maker { ${makers.map(m => sparqlIri(m.qid)).join(' ')} }
  VALUES ?mp { ${MAKER_PROPERTIES} }
  VALUES ?hp { ${NON_MAKER_PROPERTIES} }
  ?work ?mp ?maker .
  ?work ?hp ?hub .
  FILTER(isIRI(?hub))
}
LIMIT 20000`)
  const sideA = await side(makersA)
  const sideB = await side(makersB)

  const byHub = (rows: SparqlRow[]) => {
    const map = new Map<string, SparqlRow[]>()
    for (const row of rows) {
      if (BLOCKED_HUBS.has(row.hub!)) continue
      map.set(row.hub!, [...(map.get(row.hub!) ?? []), row])
    }
    return map
  }
  const hubsA = byHub(sideA)
  const hubsB = byHub(sideB)
  // Rarest shared hub first: fewer works using it = more specific connection.
  // TODO: replace with global inverse frequency (predicate weight) — see docs/sparql-research.md open issues.
  const shared = [...hubsA.keys()]
    .filter(hub => hubsB.has(hub))
    .sort((x, y) => hubsA.get(x)!.length + hubsB.get(x)!.length - hubsA.get(y)!.length - hubsB.get(y)!.length)
  if (!shared.length) return null

  const hub = shared[0]!
  const ra = hubsA.get(hub)![0]!
  const rb = hubsB.get(hub)![0]!
  const makerA = makersA.find(m => m.qid === ra.maker)!
  const makerB = makersB.find(m => m.qid === rb.maker)!
  const hubKind = hopOfProperty(ra.hp!) === 'place' ? 'place' : 'concept'
  return {
    strategy: 'makerMeetInMiddle',
    ids: [from, makerA.hub, ra.work!, hub, rb.work!, makerB.hub, to],
    steps: [dmgStep('maker'), wdStep(ra.mp!), wdStep(ra.hp!), wdStep(rb.hp!), wdStep(rb.mp!), dmgStep('maker')],
    wikidataNodes: new Map<string, RouteNode['kind']>([[ra.work!, 'work'], [hub, hubKind], [rb.work!, 'work']]),
  }
}

/** The image (P18) of a Wikidata item: a Commons "Special:FilePath" IRI, or null. */
export async function wikidataImageFile(cfg: WikidataConfig, log: QueryLog, item: string): Promise<string | null> {
  const [row] = await select(cfg, log, `SELECT ?file WHERE { ${sparqlIri(item)} wdt:P18 ?file } LIMIT 1`)
  return row?.file ?? null
}

// ---------------------------------------------------------------- labels and entry point

/** Label languages in order of preference. "mul" is Wikidata's language-independent default label. */
const LABEL_LANGUAGES = ['nl', 'en', 'mul']

/**
 * Dutch label, then English, then "mul"; the QID only as last resort (§9d: many works lack a Dutch label).
 * Unlike route queries, a timeout here is retried on the fallback endpoint: the route is already found,
 * so the 5 s warning (goal 2) is not at stake, and a route without labels is not worth showing.
 */
async function wikidataLabels(cfg: WikidataConfig, log: QueryLog, iris: string[]): Promise<Map<string, string>> {
  if (!iris.length) return new Map()
  const query = `
SELECT ?item ?label (LANG(?label) AS ?lang) WHERE {
  VALUES ?item { ${iris.map(sparqlIri).join(' ')} }
  ?item rdfs:label ?label .
  FILTER(LANG(?label) IN (${LABEL_LANGUAGES.map(l => `"${l}"`).join(', ')}))
}`
  let rows: SparqlRow[]
  try {
    rows = await select(cfg, log, query)
  }
  catch (err) {
    if (!(err instanceof SparqlTimeoutError) || !cfg.fallbackEndpoint) throw err
    rows = await select({ ...cfg, endpoint: cfg.fallbackEndpoint, fallbackEndpoint: '' }, log, query)
  }
  const rank = (lang?: string) => LABEL_LANGUAGES.indexOf(lang ?? '')
  const best = new Map<string, SparqlRow>()
  for (const row of rows) {
    const current = best.get(row.item!)
    if (!current || rank(row.lang) < rank(current.lang)) best.set(row.item!, row)
  }
  return new Map([...best].map(([item, row]) => [item, row.label!]))
}

export async function findWikidataRoute(dmg: DmgConfig, wd: WikidataConfig, from: string, to: string): Promise<Route> {
  const started = performance.now()
  const log = new QueryLog()

  const [hubsA, hubsB] = await mappedHubsOfWorks(dmg, log, [from, to])
  if (!hubsA.length) throw new NoWikidataLinkError(from)
  if (!hubsB.length) throw new NoWikidataLinkError(to)

  // Every Wikidata-mode route passes through at least one Wikidata work: a hub the two works already
  // share is the DMG route, so it is not an answer here (docs/sparql-research.md §10).
  // Cheapest and most specific first; the expensive hub bridge is the last resort.
  const tried: Tried = []
  const candidate = await makerBridge(wd, log, tried, from, to, hubsA, hubsB)
    ?? await makerMeetInMiddle(wd, log, tried, from, to, hubsA, hubsB)
    ?? await hubBridge(wd, log, tried, from, to, hubsA, hubsB)
  if (!candidate) {
    const shared = sharedHubs(hubsA, hubsB)
    const labels = await dmgLabels(dmg, log, shared)
    throw new NoWikidataRouteError(shared.map(hub => labels.get(hub) ?? hub), tried)
  }

  const wikidataIds = [...candidate.wikidataNodes.keys()]
  const dmgIds = candidate.ids.filter(id => !candidate.wikidataNodes.has(id))
  let labelsMissing = false
  const [dmgLabelMap, pages, wdLabelMap] = await Promise.all([
    dmgLabels(dmg, log, dmgIds),
    workPages(dmg, log, dmgIds),
    // A failed label query must not throw away a route that was found: show QIDs, but flag the route
    // so the cache does not keep it (server/utils/sparql/cache.ts).
    wikidataLabels(wd, log, wikidataIds).catch((err) => {
      console.warn('[wikidata] label query failed, showing QIDs instead:', (err as Error).message)
      labelsMissing = true
      return new Map<string, string>()
    }),
  ])
  const sameAs = new Map([...hubsA, ...hubsB].map(h => [h.hub, h.qid]))

  const nodes: RouteNode[] = candidate.ids.map((id) => {
    const wdKind = candidate.wikidataNodes.get(id)
    if (wdKind) {
      return { id, label: wdLabelMap.get(id) ?? id.replace(WD_ENTITY, ''), kind: wdKind, source: 'wikidata' }
    }
    return {
      id,
      label: dmgLabelMap.get(id) ?? id,
      kind: nodeKindOf(id),
      source: 'dmg',
      sameAs: sameAs.get(id),
      ...(pages.has(id) ? { page: pages.get(id) } : {}),
    }
  })
  const steps: RouteStep[] = candidate.steps.map((step, i) => ({ ...step, from: candidate.ids[i]!, to: candidate.ids[i + 1]! }))

  return {
    source: 'wikidata',
    nodes,
    steps,
    hops: steps.length,
    stats: {
      queries: log.queries,
      durationMs: Math.round(performance.now() - started),
      endpoints: [...log.endpoints],
      strategy: candidate.strategy,
      ...(labelsMissing ? { labelsMissing } : {}),
    },
  }
}
