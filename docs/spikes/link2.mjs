const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function q(query, timeout = 30000) {
  await sleep(3000);
  const t = performance.now();
  try {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    if (!res.ok) return { error: `HTTP ${res.status}`, ms: performance.now() - t };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms: performance.now() - t };
  } catch (e) { return { error: e.name, ms: performance.now() - t }; }
}
const P = 'PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>';
let r = await q(`${P} SELECT (COUNT(DISTINCT ?w) AS ?n) (COUNT(DISTINCT ?inv) AS ?withInv) WHERE { ?w wdt:P195 wd:Q1809071 . OPTIONAL { ?w wdt:P217 ?inv } }`);
console.log('DMG-collection items in Wikidata:', r.error ?? `${r.rows[0].n} items, ${r.rows[0].withInv} inventory numbers`, `[${r.ms.toFixed(0)} ms]`);
r = await q(`${P} SELECT ?w ?l ?inv WHERE { ?w wdt:P195 wd:Q1809071 ; wdt:P217 ?inv . OPTIONAL { ?w rdfs:label ?l FILTER(LANG(?l)="nl") } } LIMIT 6`);
console.log(r.error ?? r.rows.map((x) => `  ${x.w.split('/').pop()}  inv=${x.inv}  ${x.l ?? ''}`).join('\n'));
r = await q(`${P} SELECT ?w ?l WHERE { ?w wdt:P217 "1452_2-2" . OPTIONAL { ?w rdfs:label ?l FILTER(LANG(?l)="nl") } }`);
console.log('Wolfers coupe 1452_2-2 in Wikidata:', r.error ?? (r.rows.length ? r.rows.map((x) => x.w + ' ' + (x.l ?? '')).join(', ') : 'not found'));
r = await q(`${P} SELECT ?w ?inv WHERE { ?w wdt:P170 wd:Q2057733 ; wdt:P195 ?c . FILTER(?c = wd:Q1809071) OPTIONAL { ?w wdt:P217 ?inv } } LIMIT 5`);
console.log('Wolfers works in DMG collection on Wikidata:', r.error ?? r.rows.map((x) => `${x.w.split('/').pop()} inv=${x.inv}`).join(', '));
r = await q(`${P} SELECT ?c ?cl (COUNT(?w) AS ?n) WHERE { ?w wdt:P170 wd:Q2057733 ; wdt:P195 ?c . OPTIONAL { ?c rdfs:label ?cl FILTER(LANG(?cl)="en") } } GROUP BY ?c ?cl ORDER BY DESC(?n) LIMIT 5`);
console.log('Where Wolfers works on Wikidata are kept:', r.error ?? r.rows.map((x) => `${x.cl ?? x.c}: ${x.n}`).join('; '));
