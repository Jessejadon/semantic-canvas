// Spike: how far can Wikidata go within a 5 s budget?
const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const TIMEOUT = 5000;
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;

async function sparql(q, timeout = TIMEOUT) {
  const t = performance.now();
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA },
      body: new URLSearchParams({ query: q }),
      signal: AbortSignal.timeout(timeout),
    });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 160).replace(/\s+/g, ' ')}`, ms };
    const json = await res.json();
    return { rows: json.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms };
  } catch (e) {
    return { error: e.name === 'TimeoutError' ? 'TIMEOUT (>5 s)' : e.message, ms: performance.now() - t };
  }
}

// Only "real" entity-valued direct properties, undirected step: ?a ?p ?b or ?b ?p ?a
const step = (x, y, p) => `{ ${x} ${p} ${y} } UNION { ${y} ${p} ${x} } ?prop_${p.slice(1)} wikibase:directClaim ${p} . FILTER(isIRI(${y}) && STRSTARTS(STR(${y}), "http://www.wikidata.org/entity/Q"))`;

const A = 'wd:Q2057733'; // Philippe Wolfers
const B = 'wd:Q154083';  // Henry van de Velde
const C = 'wd:Q49744';   // Victor Horta

console.log('== A: single query per path length (any direct property, undirected)');
for (const [a, b, name] of [[A, B, 'Wolfers -> van de Velde'], [A, C, 'Wolfers -> Horta']]) {
  for (const hops of [1, 2, 3]) {
    const nodes = [a, ...Array.from({ length: hops - 1 }, (_, i) => `?n${i + 1}`), b];
    const body = nodes.slice(0, -1).map((n, i) => step(n, nodes[i + 1], `?p${i + 1}`)).join(' ');
    const sel = [...nodes.filter((n) => n.startsWith('?')), ...Array.from({ length: hops }, (_, i) => `?p${i + 1}`)].join(' ');
    const r = await sparql(`${PREFIX} SELECT ${sel} WHERE { ${body} } LIMIT 1`);
    console.log(`  ${name}, ${hops} hop(s): ${r.error ?? (r.rows.length ? 'FOUND ' + JSON.stringify(r.rows[0]).replaceAll('http://www.wikidata.org/', '') : 'none')}  [${r.ms.toFixed(0)} ms]`);
  }
}

console.log('\n== B: neighbour query sizes (one BFS step)');
for (const [ent, name] of [[A, 'Wolfers'], [B, 'van de Velde'], ['wd:Q34636', 'Art Nouveau (hub)'], ['wd:Q31', 'Belgium (hub)']]) {
  const r = await sparql(`${PREFIX} SELECT ?n ?p WHERE { { ${ent} ?p ?n } UNION { ?n ?p ${ent} } ?prop wikibase:directClaim ?p . FILTER(STRSTARTS(STR(?n), "http://www.wikidata.org/entity/Q")) } LIMIT 20000`);
  console.log(`  neighbours of ${name}: ${r.error ?? r.rows.length + ' rows'}  [${r.ms.toFixed(0)} ms]`);
}
