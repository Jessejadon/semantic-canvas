import { readFileSync } from 'node:fs'
const map = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const UA = 'SemanticCanvas/0.1 (student project)'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function q(ep, query, timeout = 15000) {
  const t = performance.now()
  try {
    const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) })
    if (!res.ok) return { error: `HTTP ${res.status}`, ms: performance.now() - t }
    return { rows: (await res.json()).results.bindings, ms: performance.now() - t }
  } catch (e) { return { error: e.name, ms: performance.now() - t } }
}
const PATHS = { maker: 'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent', technique: 'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type', material: 'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type', objectType: 'crm:P41i_was_classified_by/crm:P42_assigned', place: 'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent' }
async function hubs(work) {
  const u = Object.entries(PATHS).map(([h, p]) => `{ ?v dct:isVersionOf <${work}> ; ${p} ?hub . BIND("${h}" AS ?hop) }`).join(' UNION ')
  const r = await q('https://stad.gent/sparql', `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/> PREFIX dct: <http://purl.org/dc/terms/> PREFIX la: <https://linked.art/ns/terms/> PREFIX owl: <http://www.w3.org/2002/07/owl#> SELECT DISTINCT ?hub ?hop ?q WHERE { GRAPH <http://stad.gent/ldes/dmg> { ${u} } OPTIONAL { ?r dct:isVersionOf ?hub ; owl:sameAs ?q FILTER(STRSTARTS(STR(?q),"http://www.wikidata.org/entity/Q")) } }`)
  return r.rows.map((b) => { const hub = b.hub.value, hop = b.hop.value; const m = hub.match(/getty\.edu\/(aat|tgn)\/(\d+)/); const qid = b.q?.value ?? (m ? map[m[1]][m[2]] : undefined); return { hub, hop, qid } }).filter((h) => h.qid)
}
const PROPS = 'wdt:P170 wdt:P84 wdt:P287 wdt:P186 wdt:P2079 wdt:P1071 wdt:P31'
const bridge = (a, b) => `PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT ?work ?pa ?ha ?pb ?hb WHERE { VALUES ?ha { ${a.map((h) => `<${h.qid}>`).join(' ')} } VALUES ?hb { ${b.map((h) => `<${h.qid}>`).join(' ')} } VALUES ?pa { ${PROPS} } VALUES ?pb { ${PROPS} } ?work ?pa ?ha . ?work ?pb ?hb . FILTER(?ha != ?hb) } LIMIT 200`
const W = (n) => `https://stad.gent/id/mensgemaaktobject/dmg/${n}`
const pairs = [['530009633', '530010628', 'Coupe -> Zetel'], ['530009633', '530006928', 'Coupe -> Asters'], ['530002610', '530009633', 'Vaas -> Coupe']]
const EP = { WDQS: 'https://query.wikidata.org/sparql', QLever: 'https://qlever.cs.uni-freiburg.de/api/wikidata' }
for (const [x, y, name] of pairs) {
  const [a, b] = [await hubs(W(x)), await hubs(W(y))]
  console.log(`\n${name}: A=${a.map((h) => h.hop).join(',')}  B=${b.map((h) => h.hop).join(',')}`)
  for (const [variant, fa, fb] of [['all hubs', a, b], ['without places', a.filter((h) => h.hop !== 'place'), b.filter((h) => h.hop !== 'place')]]) {
    for (const ep of ['WDQS', 'QLever']) {
      await sleep(2000)
      const r = await q(EP[ep], bridge(fa, fb))
      console.log(`  ${variant.padEnd(15)} ${ep.padEnd(7)} ${r.error ?? r.rows.length + ' rows'}  [${r.ms.toFixed(0)} ms]`)
    }
  }
}
