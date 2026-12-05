const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const SG = 'https://stad.gent/sparql', WD = 'https://query.wikidata.org/sparql', QL = 'https://qlever.cs.uni-freiburg.de/api/wikidata';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sparql(ep, query, timeout) {
  const t = performance.now();
  try {
    const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    if (!res.ok) return { error: `HTTP ${res.status}`, ms: performance.now() - t };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms: performance.now() - t };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT' : e.message, ms: performance.now() - t }; }
}
const dmg = (q) => sparql(SG, q, 60000);
async function wikidata(q, timeout = 5000) {
  await sleep(1500);
  const r = await sparql(WD, q, timeout);
  if (r.error && /HTTP (429|5\d\d)/.test(r.error)) { await sleep(1000); const f = await sparql(QL, q, timeout); return { ...f, note: `${r.error}->QLever` }; }
  return r;
}
const PX = `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/> PREFIX dct: <http://purl.org/dc/terms/> PREFIX la: <https://linked.art/ns/terms/> PREFIX owl: <http://www.w3.org/2002/07/owl#> PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#>`;
const AAT_EDGES = { technique: 'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type', material: 'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type', objectType: 'crm:P41i_was_classified_by/crm:P42_assigned' };
const MAKER = 'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent';

// ---------- 1. coverage ----------
console.log('== 1. Coverage');
const aatRows = [];
for (const [kind, path] of Object.entries(AAT_EDGES)) {
  const r = await dmg(`${PX} SELECT ?h (COUNT(DISTINCT ?o) AS ?works) WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; ${path} ?h FILTER(STRSTARTS(STR(?h), "http://vocab.getty.edu/aat/")) } } GROUP BY ?h`);
  if (r.error) { console.log(kind, r.error); continue; }
  r.rows.forEach((x) => aatRows.push({ kind, aat: x.h, works: +x.works }));
}
const aatIds = [...new Set(aatRows.map((x) => x.aat.split('/').pop()))];
const aat2q = new Map();
for (let i = 0; i < aatIds.length; i += 400) {
  const r = await wikidata(`${PX} SELECT ?id ?q WHERE { VALUES ?id { ${aatIds.slice(i, i + 400).map((x) => `"${x}"`).join(' ')} } ?q wdt:P1014 ?id }`, 30000);
  if (r.error) { console.log('  mapping batch failed', r.error); continue; }
  r.rows.forEach((x) => aat2q.set(x.id, x.q));
}
for (const kind of Object.keys(AAT_EDGES)) {
  const rows = aatRows.filter((x) => x.kind === kind);
  const mapped = rows.filter((x) => aat2q.has(x.aat.split('/').pop()));
  console.log(`  ${kind}: ${mapped.length} of ${rows.length} distinct AAT concepts map to a Wikidata QID`);
}
const allWorks = await dmg(`${PX} SELECT (COUNT(DISTINCT ?o) AS ?n) WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; crm:P102_has_title ?t } }`);
// works with at least one mapped AAT hub OR maker QID
const mappedAat = [...aat2q.keys()].map((id) => `<http://vocab.getty.edu/aat/${id}>`);
const worksAat = new Set();
for (let i = 0; i < mappedAat.length; i += 300) {
  for (const path of Object.values(AAT_EDGES)) {
    const r = await dmg(`${PX} SELECT DISTINCT ?o WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?h { ${mappedAat.slice(i, i + 300).join(' ')} } ?v dct:isVersionOf ?o ; ${path} ?h } }`);
    (r.rows ?? []).forEach((x) => worksAat.add(x.o));
  }
}
const mk = await dmg(`${PX} SELECT DISTINCT ?o WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; ${MAKER} ?a } ?av dct:isVersionOf ?a ; owl:sameAs ?q . FILTER(STRSTARTS(STR(?q), "http://www.wikidata.org/entity/Q")) }`);
const worksMaker = new Set((mk.rows ?? []).map((x) => x.o));
const either = new Set([...worksAat, ...worksMaker]);
const total = +allWorks.rows[0].n;
console.log(`  works with a maker QID: ${worksMaker.size}; with a mapped AAT hub: ${worksAat.size}; with either: ${either.size} of ${total} (${(100 * either.size / total).toFixed(1)}%)`);

// ---------- helpers for pairs ----------
async function hubsOf(work) {
  const out = [];
  for (const [kind, path] of Object.entries(AAT_EDGES)) {
    const r = await dmg(`${PX} SELECT DISTINCT ?h ?l WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf <${work}> ; ${path} ?h . OPTIONAL { ?h skos:prefLabel ?l } FILTER(STRSTARTS(STR(?h), "http://vocab.getty.edu/aat/")) } }`);
    for (const x of r.rows ?? []) { const q = aat2q.get(x.h.split('/').pop()); if (q) out.push({ kind, q, label: x.l }); }
  }
  const m = await dmg(`${PX} SELECT DISTINCT ?q ?l WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf <${work}> ; ${MAKER} ?a . ?a rdfs:label ?l } ?av dct:isVersionOf ?a ; owl:sameAs ?q . FILTER(STRSTARTS(STR(?q), "http://www.wikidata.org/entity/Q")) }`);
  for (const x of m.rows ?? []) out.push({ kind: 'maker', q: x.q, label: x.l });
  return [...new Map(out.map((h) => [h.q, h])).values()];
}
const WD_WORK_PROPS = 'wdt:P170 wdt:P84 wdt:P287 wdt:P186 wdt:P2079 wdt:P31 wdt:P1071';
const label = async (ids) => { const r = await wikidata(`${PX} SELECT ?x ?l WHERE { VALUES ?x { ${[...new Set(ids)].map((i) => `<${i}>`).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l) = "nl") }`); return Object.fromEntries((r.rows ?? []).map((x) => [x.x, x.l])); };

// test pairs: works whose makers have NO QID, plus one with
const pick = async (title) => (await dmg(`${PX} SELECT ?o WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; crm:P102_has_title ?t . ?t bif:contains '"${title}"' } } LIMIT 1`)).rows[0]?.o;
const works = { 'Asters nr. 2 (Lalique)': await pick('Asters'), 'Vaas met ridderspoor (Galle)': await pick('ridderspoor'), 'Coupe Monnaie du Pape (Wolfers)': await pick('Monnaie du Pape'), 'Zetel uit Villa Hohenhof (vd Velde)': await pick('Hohenhof') };
const pairs = [['Asters nr. 2 (Lalique)', 'Vaas met ridderspoor (Galle)'], ['Asters nr. 2 (Lalique)', 'Zetel uit Villa Hohenhof (vd Velde)'], ['Vaas met ridderspoor (Galle)', 'Coupe Monnaie du Pape (Wolfers)']];

for (const [na, nb] of pairs) {
  console.log(`\n== "${na}" -> "${nb}"`);
  const [ha, hb] = [await hubsOf(works[na]), await hubsOf(works[nb])];
  console.log(`  mapped hubs A: ${ha.map((h) => `${h.label} (${h.kind})`).join(', ') || 'none'}`);
  console.log(`  mapped hubs B: ${hb.map((h) => `${h.label} (${h.kind})`).join(', ') || 'none'}`);
  const shared = ha.filter((h) => hb.some((x) => x.q === h.q));
  if (shared.length) console.log(`  (shared hub already: ${shared.map((h) => h.label).join(', ')} -> 2-hop path, DMG finds this too)`);
  // ---- 2. bridge: a Wikidata work that has a hub from A and a hub from B (4 hops) ----
  const A = ha.filter((h) => !hb.some((x) => x.q === h.q)), B = hb.filter((h) => !ha.some((x) => x.q === h.q));
  if (!A.length || !B.length) { console.log('  no distinct hubs to bridge'); continue; }
  const r = await wikidata(`${PX} SELECT ?w ?pa ?ha ?pb ?hb WHERE { VALUES ?ha { ${A.map((h) => `<${h.q}>`).join(' ')} } VALUES ?hb { ${B.map((h) => `<${h.q}>`).join(' ')} } VALUES ?pa { ${WD_WORK_PROPS} } VALUES ?pb { ${WD_WORK_PROPS} } ?w ?pa ?ha . ?w ?pb ?hb . } LIMIT 50`);
  if (r.error) console.log(`  BRIDGE (4 hops): ${r.error} [${r.ms.toFixed(0)} ms]${r.note ? ' ' + r.note : ''}`);
  else if (!r.rows.length) console.log(`  BRIDGE (4 hops): none [${r.ms.toFixed(0)} ms]`);
  else {
    const L = await label(r.rows.slice(0, 3).flatMap((x) => [x.w, x.ha, x.hb]));
    const combos = new Set(r.rows.map((x) => `${x.ha}|${x.hb}`));
    console.log(`  BRIDGE (4 hops): ${r.rows.length} bridging works, ${combos.size} hub combinations [${r.ms.toFixed(0)} ms]${r.note ? ' ' + r.note : ''}`);
    r.rows.slice(0, 3).forEach((x) => console.log(`    A -> ${L[x.ha] ?? x.ha} <- ${L[x.w] ?? x.w} -> ${L[x.hb] ?? x.hb} <- B`));
  }
  // ---- 3. 6-hop meet in the middle via the hubs (sizes) ----
  for (const [side, hubs] of [['A', A], ['B', B]]) {
    const s = await wikidata(`${PX} SELECT (COUNT(DISTINCT ?w) AS ?works) WHERE { VALUES ?h { ${hubs.map((h) => `<${h.q}>`).join(' ')} } VALUES ?p { ${WD_WORK_PROPS} } ?w ?p ?h }`);
    console.log(`  side ${side} expansion size: ${s.error ?? s.rows[0].works + ' Wikidata works use one of these hubs'} [${s.ms.toFixed(0)} ms]${s.note ? ' ' + s.note : ''}`);
  }
}
