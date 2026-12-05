// Builds server/data/getty-wikidata.json: the Getty AAT / TGN concepts used by Design Museum Gent,
// mapped to Wikidata QIDs via P1014 (AAT ID) and P1667 (TGN ID).
//
// Why a pre-built file instead of a live query: this is a fixed vocabulary alignment of a few hundred
// concepts, and the live lookup on query.wikidata.org varied from 0.3 s to 12 s for the same IDs
// (docs/sparql-research.md, "Implementation notes"). The 5 s budget is for the route queries themselves.
//
// Run: pnpm data:wikidata-map   (re-run when the DMG collection changes)
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const UA = process.env.NUXT_SPARQL_USER_AGENT ?? 'SemanticCanvas/0.1 (student project)'
const DMG = process.env.NUXT_SPARQL_DMG_ENDPOINT ?? 'https://stad.gent/sparql'
const WIKIDATA = [
  process.env.NUXT_SPARQL_WIKIDATA_ENDPOINT ?? 'https://query.wikidata.org/sparql',
  process.env.NUXT_SPARQL_WIKIDATA_FALLBACK_ENDPOINT ?? 'https://qlever.cs.uni-freiburg.de/api/wikidata',
]
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'data', 'getty-wikidata.json')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

async function select(endpoints, query) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const endpoint = endpoints[attempt % endpoints.length]
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/sparql-results+json', 'User-Agent': UA },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(60000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      return json.results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])))
    }
    catch (err) {
      console.warn(`  ${endpoint}: ${err.message} — retrying`)
      await sleep(3000 * (attempt + 1))
    }
  }
  throw new Error('Gave up after 6 attempts')
}

// 1. All AAT and TGN hubs used in the DMG graph (same property paths as server/utils/sparql/dmg.ts).
const HUB_PATHS = [
  'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type',
  'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type',
  'crm:P41i_was_classified_by/crm:P42_assigned',
  'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent',
]
const hubs = new Set()
for (const path of HUB_PATHS) {
  const rows = await select([DMG], `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/> PREFIX la: <https://linked.art/ns/terms/>
SELECT DISTINCT ?hub WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v ${path} ?hub .
  FILTER(STRSTARTS(STR(?hub), "http://vocab.getty.edu/aat/") || STRSTARTS(STR(?hub), "http://vocab.getty.edu/tgn/")) } }`)
  rows.forEach(r => hubs.add(r.hub))
}
const ids = { aat: [], tgn: [] }
for (const hub of hubs) ids[hub.includes('/aat/') ? 'aat' : 'tgn'].push(hub.split('/').pop())
console.log(`DMG uses ${ids.aat.length} AAT and ${ids.tgn.length} TGN concepts`)

// 2. Map them to Wikidata in batches.
const mapping = { aat: {}, tgn: {} }
for (const [vocab, property] of [['aat', 'P1014'], ['tgn', 'P1667']]) {
  for (let i = 0; i < ids[vocab].length; i += 200) {
    const values = ids[vocab].slice(i, i + 200).map(id => `"${id}"`).join(' ')
    const rows = await select(WIKIDATA, `SELECT ?id (SAMPLE(?item) AS ?qid) WHERE { VALUES ?id { ${values} } ?item <http://www.wikidata.org/prop/direct/${property}> ?id } GROUP BY ?id`)
    for (const r of rows) mapping[vocab][r.id] = r.qid
    await sleep(1500)
  }
  console.log(`  ${vocab}: ${Object.keys(mapping[vocab]).length} of ${ids[vocab].length} mapped`)
}

mkdirSync(dirname(OUT), { recursive: true })
const sorted = obj => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)))
writeFileSync(OUT, `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  description: 'Getty AAT/TGN concepts used by Design Museum Gent, mapped to Wikidata via P1014 / P1667',
  aat: sorted(mapping.aat),
  tgn: sorted(mapping.tgn),
}, null, 2)}\n`)
console.log(`Wrote ${OUT}`)
