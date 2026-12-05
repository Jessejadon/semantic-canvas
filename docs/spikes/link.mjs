const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
async function q(ep, query, timeout = 30000) {
  const t = performance.now();
  try {
    const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    if (!res.ok) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 150)}`, ms: performance.now() - t };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms: performance.now() - t };
  } catch (e) { return { error: e.name, ms: performance.now() - t }; }
}
const SG = 'https://stad.gent/sparql', QL = 'https://qlever.cs.uni-freiburg.de/api/wikidata';
const P = 'PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>';

console.log('== 1. In DMG: which predicates point from objects (or their nodes) to Wikidata?');
let r = await q(SG, `SELECT ?p (COUNT(*) AS ?n) (SAMPLE(?o) AS ?ex) WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?s ?p ?o FILTER(STRSTARTS(STR(?o), "http://www.wikidata.org/entity/Q")) } } GROUP BY ?p ORDER BY DESC(?n)`);
console.log(r.error ?? r.rows.map((x) => `  ${x.p}  ${x.n}  e.g. ${x.ex}`).join('\n'));

console.log('\n== 2. In Wikidata: items in the Design Museum Gent collection (P195 = Q1809071)');
r = await q(QL, `${P} SELECT (COUNT(DISTINCT ?w) AS ?n) (COUNT(DISTINCT ?inv) AS ?withInv) WHERE { ?w wdt:P195 wd:Q1809071 . OPTIONAL { ?w wdt:P217 ?inv } }`);
console.log(r.error ?? `  ${r.rows[0].n} items, ${r.rows[0].withInv} with inventory number (P217)`);
r = await q(QL, `${P} SELECT ?w ?l ?inv WHERE { ?w wdt:P195 wd:Q1809071 ; wdt:P217 ?inv . OPTIONAL { ?w rdfs:label ?l FILTER(LANG(?l)="nl") } } LIMIT 5`);
console.log(r.error ?? r.rows.map((x) => `  ${x.w}  inv=${x.inv}  ${x.l ?? ''}`).join('\n'));
console.log('  any Wikidata property mentioning Design Museum Gent IDs?');
r = await q(QL, `${P} SELECT ?prop ?l WHERE { ?prop a <http://wikiba.se/ontology#Property> ; rdfs:label ?l FILTER(LANG(?l)="en" && (CONTAINS(LCASE(?l), "design museum") || CONTAINS(LCASE(?l), "gent") || CONTAINS(LCASE(?l), "ghent"))) }`);
console.log(r.error ?? r.rows.map((x) => `  ${x.prop}  ${x.l}`).join('\n'));

console.log('\n== 3. DMG inventory numbers (skos:notation / identifiers) for the Wolfers coupe');
r = await q(SG, `SELECT ?id ?p ?o WHERE { GRAPH <http://stad.gent/ldes/dmg> { <https://stad.gent/id/mensgemaaktobject/dmg/530009633/2022-06-25T00:01:19.405Z> <http://www.w3.org/ns/adms#identifier> ?id . ?id ?p ?o } }`);
console.log(r.error ?? r.rows.map((x) => `  ${x.p}  ${x.o}`).join('\n'));
