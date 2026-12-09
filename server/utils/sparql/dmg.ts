// Design Museum Gent on stad.gent/sparql. The reasoning behind the limits: docs/sparql-research.md.
import type { HopType, NodeKind, Route, RouteNode, RouteStep, WorkSearchResult } from '#shared/types/route'
import { isRetryable, QueryLog, sparqlIri, sparqlSelect, sparqlString, type SparqlRow } from './client'
import { NoRouteError } from './errors'

export interface DmgConfig {
  endpoint: string
  graph: string
  timeoutMs: number
  userAgent: string
}

export const DMG_PREFIXES = `
PREFIX adms: <http://www.w3.org/ns/adms#>
PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>
PREFIX dct: <http://purl.org/dc/terms/>
PREFIX la: <https://linked.art/ns/terms/>
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>`

/** One semantic hop: object version → hub. */
export const DMG_HOP_PATHS: Record<HopType, string> = {
  maker: 'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent',
  technique: 'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type',
  material: 'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type',
  objectType: 'crm:P41i_was_classified_by/crm:P42_assigned',
  place: 'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent',
}

const WORK_PREFIX = 'https://stad.gent/id/mensgemaaktobject/dmg/'
/** Cataloguing field types, not concepts: they would connect every object to every other. */
const EXCLUDED_HUB_PREFIX = 'https://www.projectcest.be'

/** Sharing an unknown maker is no connection, and its 1,338 works overload stad.gent. */
const PLACEHOLDER_HUBS = new Set([
  'https://stad.gent/id/agent/530000494', // onbekend
])
const isExcludedHub = (iri: string) => iri.startsWith(EXCLUDED_HUB_PREFIX) || PLACEHOLDER_HUBS.has(iri)

const MAX_HOPS = 6
const MAX_QUERIES = 100
const FRONTIER_CHUNK = 200
const NEIGHBOUR_LIMIT = 10000
/** stad.gent breaks off large responses (≥100 KB is risky): ~40 KB pages of CSV. */
const PAGE_SIZE = 400
const MEET_CHUNK = 600
/** Beyond this, the meet check costs more than the expansion it saves. */
const MEET_MAX_QUERIES = 6
/** Small enough to expand in one page, which finds any meeting too. */
const SMALL_WORK_FRONTIER = 20
const RETRY_DELAYS_MS = [500, 1500]

export function isDmgWork(iri: string): boolean {
  return iri.startsWith(WORK_PREFIX)
}

export function nodeKindOf(iri: string): NodeKind {
  if (isDmgWork(iri)) return 'work'
  if (iri.startsWith('https://stad.gent/id/agent/')) return 'agent'
  if (iri.startsWith('http://vocab.getty.edu/tgn/')) return 'place'
  return 'concept'
}

/** Retried after a 503 or a broken-off response, which stad.gent gives now and then. */
async function select(cfg: DmgConfig, log: QueryLog, query: string, format: 'json' | 'csv' = 'json'): Promise<SparqlRow[]> {
  const full = `${DMG_PREFIXES}\n${query}`
  for (let attempt = 0; ; attempt++) {
    try {
      return log.record(await sparqlSelect(cfg.endpoint, full, { ...cfg, format })).rows
    }
    catch (err) {
      const delay = RETRY_DELAYS_MS[attempt]
      if (delay === undefined || !isRetryable(err)) throw err
      console.warn(`[dmg] retry ${attempt + 1} after:`, (err as Error).message)
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }
}

function hopUnion(object: string, hub: string): string {
  return Object.entries(DMG_HOP_PATHS)
    .map(([hop, path]) => `{ ?version dct:isVersionOf ${object} ; ${path} ${hub} . BIND("${hop}" AS ?hop) }`)
    .join('\n    UNION ')
}

/** Works whose title or maker contains the term. Filters bound to a label predicate stay fast. */
export async function searchWorks(cfg: DmgConfig, term: string, limit = 25): Promise<WorkSearchResult[]> {
  const needle = sparqlString(term.toLowerCase())
  const rows = await select(cfg, new QueryLog(), `
SELECT ?work (SAMPLE(?title) AS ?t) (SAMPLE(?makerLabel) AS ?maker) WHERE {
  GRAPH <${cfg.graph}> {
    { ?version crm:P102_has_title ?title . FILTER(CONTAINS(LCASE(STR(?title)), ${needle})) }
    UNION
    { ?agent rdfs:label ?agentLabel . FILTER(CONTAINS(LCASE(STR(?agentLabel)), ${needle}))
      ?version ${DMG_HOP_PATHS.maker} ?agent ; crm:P102_has_title ?title }
    ?version dct:isVersionOf ?work .
    OPTIONAL { ?version ${DMG_HOP_PATHS.maker}/rdfs:label ?makerLabel }
  }
}
GROUP BY ?work
ORDER BY ?t
LIMIT ${Math.min(Math.max(limit, 1), 100)}`)
  return rows.map(row => ({ id: row.work!, title: row.t ?? row.work!, maker: row.maker }))
}

const titledWorks = (graph: string) => `
    SELECT DISTINCT ?work WHERE {
      GRAPH <${graph}> {
        ?version dct:isVersionOf ?work ; crm:P102_has_title [] .
        FILTER(STRSTARTS(STR(?work), "${WORK_PREFIX}"))
      }
    }`

export async function countWorks(cfg: DmgConfig): Promise<number> {
  const rows = await select(cfg, new QueryLog(), `SELECT (COUNT(*) AS ?n) WHERE { ${titledWorks(cfg.graph)} }`)
  return Number(rows[0]?.n ?? 0)
}

/** How many DMG works share each hub: the basis of the predicate weight. */
export async function hubWorkCounts(cfg: DmgConfig, log: QueryLog, hubs: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(hubs)]
  if (!unique.length) return new Map()
  const rows = await select(cfg, log, `
SELECT ?hub (COUNT(DISTINCT ?work) AS ?n) WHERE {
  GRAPH <${cfg.graph}> {
    VALUES ?hub { ${unique.map(sparqlIri).join(' ')} }
    ${hopUnion('?work', '?hub')}
  }
}
GROUP BY ?hub`)
  return new Map(rows.map(row => [row.hub!, Number(row.n)]))
}

/** Not ORDER BY RAND(): stad.gent's cache would answer an identical query with the same work. */
export async function workAtOffset(cfg: DmgConfig, offset: number): Promise<WorkSearchResult | null> {
  const rows = await select(cfg, new QueryLog(), `
SELECT ?work (SAMPLE(?title) AS ?t) (SAMPLE(?makerLabel) AS ?maker) WHERE {
  { ${titledWorks(cfg.graph)}
    ORDER BY ?work
    OFFSET ${Math.max(0, Math.floor(offset))}
    LIMIT 1
  }
  GRAPH <${cfg.graph}> {
    ?version dct:isVersionOf ?work ; crm:P102_has_title ?title .
    OPTIONAL { ?version ${DMG_HOP_PATHS.maker}/rdfs:label ?makerLabel }
  }
}
GROUP BY ?work`)
  const row = rows[0]
  return row ? { id: row.work!, title: row.t ?? row.work!, maker: row.maker } : null
}

export async function dmgLabels(cfg: DmgConfig, log: QueryLog, iris: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(iris)]
  if (!unique.length) return new Map()
  const rows = await select(cfg, log, `
SELECT ?node (SAMPLE(?l) AS ?label) WHERE {
  GRAPH <${cfg.graph}> {
    VALUES ?node { ${unique.map(sparqlIri).join(' ')} }
    { ?node rdfs:label|skos:prefLabel ?l }
    UNION
    { ?version dct:isVersionOf ?node ; crm:P102_has_title ?l }
  }
}
GROUP BY ?node`)
  return new Map(rows.map(row => [row.node!, row.label!]))
}

const OBJECT_NUMBER_TYPE = 'https://www.projectcest.be/wiki/Publicatie:Invulboek_objecten/Veld/Waarde_objectnummer'
const MUSEUM_OBJECT_PAGE = 'https://designmuseumgent.be/nl/object/'

/** Inventory numbers ("1999-0065"): the key of the museum's object page and of its photos. */
export async function workNumbers(cfg: DmgConfig, log: QueryLog, iris: string[]): Promise<Map<string, string>> {
  const works = [...new Set(iris.filter(isDmgWork))]
  if (!works.length) return new Map()
  const rows = await select(cfg, log, `
SELECT ?work (SAMPLE(?number) AS ?n) WHERE {
  GRAPH <${cfg.graph}> {
    VALUES ?work { ${works.map(sparqlIri).join(' ')} }
    ?version dct:isVersionOf ?work ; adms:identifier ?id .
    ?id crm:P2_has_type <${OBJECT_NUMBER_TYPE}> ; skos:notation ?number .
  }
}
GROUP BY ?work`)
  return new Map(rows.map(row => [row.work!, row.n!]))
}

/** Work IRIs don't dereference (404), so link to the museum's object page instead. */
export async function workPages(cfg: DmgConfig, log: QueryLog, iris: string[]): Promise<Map<string, string>> {
  const numbers = await workNumbers(cfg, log, iris)
  return new Map([...numbers].map(([work, number]) => [work, MUSEUM_OBJECT_PAGE + encodeURIComponent(number)]))
}

export interface WorkHub {
  hub: string
  hop: HopType
}

export async function hubsOfWork(cfg: DmgConfig, log: QueryLog, work: string): Promise<WorkHub[]> {
  const rows = await select(cfg, log, `
SELECT DISTINCT ?hub ?hop WHERE {
  GRAPH <${cfg.graph}> {
    ${hopUnion(sparqlIri(work), '?hub')}
  }
}`)
  return rows
    .filter(row => !isExcludedHub(row.hub!))
    .map(row => ({ hub: row.hub!, hop: row.hop as HopType }))
}

/** From owl:sameAs on the agent records (graph ldes/personen). */
export async function agentWikidataIds(cfg: DmgConfig, log: QueryLog, agents: string[]): Promise<Map<string, string>> {
  if (!agents.length) return new Map()
  const rows = await select(cfg, log, `
SELECT ?agent (SAMPLE(?qid) AS ?q) WHERE {
  VALUES ?agent { ${agents.map(sparqlIri).join(' ')} }
  ?record dct:isVersionOf ?agent ; owl:sameAs ?qid .
  FILTER(STRSTARTS(STR(?qid), "http://www.wikidata.org/entity/Q"))
}
GROUP BY ?agent`)
  return new Map(rows.map(row => [row.agent!, row.q!]))
}

interface Visit {
  prev: string | null
  hop: HopType | null
  depth: number
}

interface Side {
  visited: Map<string, Visit>
  frontier: string[]
  frontierKind: 'work' | 'hub'
  depth: number
}

interface Edge {
  from: string
  to: string
  hop: HopType
}

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, k) => items.slice(k * size, (k + 1) * size))

/** Every node the frontier reaches, one row each (MIN keeps the chosen edge stable), in ORDER BY pages. */
async function expand(cfg: DmgConfig, log: QueryLog, frontier: string[], kind: 'work' | 'hub'): Promise<Edge[]> {
  const values = frontier.map(sparqlIri).join(' ')
  const union = kind === 'work' ? hopUnion('?from', '?to') : hopUnion('?to', '?from')
  const rows: SparqlRow[] = []
  for (let offset = 0; offset < NEIGHBOUR_LIMIT; offset += PAGE_SIZE) {
    if (log.queries >= MAX_QUERIES) throw new NoRouteError(`Gave up after ${MAX_QUERIES} queries`)
    const page = await select(cfg, log, `
SELECT ?to (MIN(CONCAT(STR(?from), " ", ?hop)) AS ?via) WHERE {
  GRAPH <${cfg.graph}> {
    VALUES ?from { ${values} }
    ${union}
  }
}
GROUP BY ?to
ORDER BY ?to
LIMIT ${PAGE_SIZE} OFFSET ${offset}`, 'csv')
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }
  return rows
    .map((row) => {
      const [from, hop] = row.via!.split(' ')
      return { from: from!, to: row.to!, hop: hop as HopType }
    })
    .filter(edge => !isExcludedHub(kind === 'work' ? edge.to : edge.from))
}

/**
 * Does this frontier touch the other side? A few small queries instead of dozens of expansion pages.
 * The other side is tried nearest first, so the first hit is the shortest route.
 * Returns null when there is no meeting and undefined when the sets are too big to check.
 */
async function findMeeting(cfg: DmgConfig, log: QueryLog, frontier: string[], kind: 'work' | 'hub', other: Side): Promise<Edge | null | undefined> {
  const targetIsWork = kind === 'hub'
  const byDepth = new Map<number, string[]>()
  for (const [node, visit] of other.visited) {
    if (isDmgWork(node) !== targetIsWork) continue
    byDepth.set(visit.depth, [...(byDepth.get(visit.depth) ?? []), node])
  }
  const groups = [...byDepth.entries()].sort(([a], [b]) => a - b).map(([, nodes]) => nodes)
  const frontierChunks = chunks(frontier, MEET_CHUNK)
  const queries = groups.reduce((sum, group) => sum + frontierChunks.length * Math.ceil(group.length / MEET_CHUNK), 0)
  if (queries > MEET_MAX_QUERIES) return undefined

  const union = kind === 'work' ? hopUnion('?from', '?to') : hopUnion('?to', '?from')
  for (const group of groups) {
    for (const fromChunk of frontierChunks) {
      for (const toChunk of chunks(group, MEET_CHUNK)) {
        const [row] = await select(cfg, log, `
SELECT ?from ?to ?hop WHERE {
  GRAPH <${cfg.graph}> {
    VALUES ?from { ${fromChunk.map(sparqlIri).join(' ')} }
    VALUES ?to { ${toChunk.map(sparqlIri).join(' ')} }
    ${union}
  }
}
ORDER BY ?from ?to ?hop
LIMIT 1`, 'csv')
        if (row && !isExcludedHub(kind === 'work' ? row.to! : row.from!)) {
          return { from: row.from!, to: row.to!, hop: row.hop as HopType }
        }
      }
    }
  }
  return null
}

function chainToRoot(side: Side, meet: string): { nodes: string[], hops: HopType[] } {
  const nodes = [meet]
  const hops: HopType[] = []
  let visit = side.visited.get(meet)
  while (visit?.prev) {
    hops.push(visit.hop!)
    nodes.push(visit.prev)
    visit = side.visited.get(visit.prev)
  }
  return { nodes, hops }
}

export async function findDmgRoute(cfg: DmgConfig, from: string, to: string): Promise<Route> {
  const started = performance.now()
  const log = new QueryLog()
  const sides: [Side, Side] = [
    { visited: new Map([[from, { prev: null, hop: null, depth: 0 }]]), frontier: [from], frontierKind: 'work', depth: 0 },
    { visited: new Map([[to, { prev: null, hop: null, depth: 0 }]]), frontier: [to], frontierKind: 'work', depth: 0 },
  ]

  let meet: string | null = null
  while (!meet && sides[0].depth + sides[1].depth < MAX_HOPS) {
    if (!sides[0].frontier.length || !sides[1].frontier.length) break
    const index = sides[0].frontier.length <= sides[1].frontier.length ? 0 : 1
    const side = sides[index]
    const other = sides[1 - index]!

    if (side.frontierKind === 'hub' || side.frontier.length > SMALL_WORK_FRONTIER) {
      const meeting = await findMeeting(cfg, log, side.frontier, side.frontierKind, other)
      if (meeting) {
        side.visited.set(meeting.to, { prev: meeting.from, hop: meeting.hop, depth: side.depth + 1 })
        meet = meeting.to
        break
      }
      // Without a meeting, expanding only helps if there is a level left to search.
      if (meeting === null && side.depth + 1 + other.depth >= MAX_HOPS) break
    }

    const next: string[] = []
    let best: { node: string, length: number } | null = null

    for (let i = 0; i < side.frontier.length; i += FRONTIER_CHUNK) {
      for (const edge of await expand(cfg, log, side.frontier.slice(i, i + FRONTIER_CHUNK), side.frontierKind)) {
        if (side.visited.has(edge.to)) continue
        side.visited.set(edge.to, { prev: edge.from, hop: edge.hop, depth: side.depth + 1 })
        next.push(edge.to)
        // The first meeting node is not always the shortest, so finish the level first.
        const otherVisit = other.visited.get(edge.to)
        if (otherVisit) {
          const length = side.depth + 1 + otherVisit.depth
          if (!best || length < best.length) best = { node: edge.to, length }
        }
      }
    }
    side.frontier = next
    side.frontierKind = side.frontierKind === 'work' ? 'hub' : 'work'
    side.depth++
    meet = best?.node ?? null
  }

  if (!meet) throw new NoRouteError(`No route within ${MAX_HOPS} hops in the DMG data`)

  const left = chainToRoot(sides[0], meet) // [meet … from]
  const right = chainToRoot(sides[1], meet) // [meet … to]
  const ids = [...left.nodes.reverse(), ...right.nodes.slice(1)]
  const hops = [...left.hops.reverse(), ...right.hops]

  const [labels, pages] = await Promise.all([dmgLabels(cfg, log, ids), workPages(cfg, log, ids)])
  const nodes: RouteNode[] = ids.map(id => ({
    id,
    label: labels.get(id) ?? id,
    kind: nodeKindOf(id),
    source: 'dmg',
    ...(pages.has(id) ? { page: pages.get(id) } : {}),
  }))
  const steps: RouteStep[] = hops.map((hop, i) => ({
    from: ids[i]!,
    to: ids[i + 1]!,
    hop,
    property: DMG_HOP_PATHS[hop],
    source: 'dmg',
  }))

  return {
    source: 'dmg',
    nodes,
    steps,
    hops: steps.length,
    stats: { queries: log.queries, durationMs: Math.round(performance.now() - started), endpoints: [...log.endpoints] },
  }
}
