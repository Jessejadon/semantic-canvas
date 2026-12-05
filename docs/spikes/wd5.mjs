const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
const strip = (s) => s.replace('http://www.wikidata.org/entity/', '').replace('http://www.wikidata.org/prop/direct/', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function q(query, timeout = 5000) {
  await sleep(1500); // be polite: avoid 429
  const t = performance.now();
  try {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status}`, ms };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, strip(v.value)]))), ms };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT' : e.message, ms: performance.now() - t }; }
}
const label = async (ids) => { const r = await q(`${PREFIX} SELECT ?x ?l WHERE { VALUES ?x { ${[...new Set(ids)].map((i) => 'wd:' + i).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l)="en") }`); return Object.fromEntries((r.rows ?? []).map((x) => [x.x, x.l])); };

// side query: person -> works (maker edge) -> hubs (material/technique/type/place edges)
const side = (id) => q(`${PREFIX} SELECT ?work ?mp ?hp ?hub WHERE {
  VALUES ?mp { wdt:P170 wdt:P84 wdt:P287 } ?work ?mp wd:${id} .
  VALUES ?hp { wdt:P186 wdt:P2079 wdt:P31 wdt:P1071 } ?work ?hp ?hub . FILTER(isIRI(?hub)) } LIMIT 20000`);

const people = { Q2057733: 'Wolfers', Q154083: 'van de Velde', Q49744: 'Horta', Q42207: 'Le Corbusier', Q5582: 'Van Gogh' };
const pairs = [['Q2057733','Q154083'],['Q2057733','Q49744'],['Q154083','Q42207'],['Q2057733','Q5582']];
const cache = {};
for (const [a, b] of pairs) {
  console.log(`\n${people[a]} -> ${people[b]}`);
  for (const id of [a, b]) if (!cache[id]) { cache[id] = await side(id); console.log(`  side ${people[id]}: ${cache[id].error ?? cache[id].rows.length + ' work-hub rows'} [${cache[id].ms.toFixed(0)} ms]`); }
  if (cache[a].error || cache[b].error) continue;
  const index = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.hub)) m.set(r.hub, []); m.get(r.hub).push(r); } return m; };
  const A = index(cache[a].rows), B = index(cache[b].rows);
  const shared = [...A.keys()].filter((h) => B.has(h));
  if (!shared.length) { console.log('  no shared hub -> no 4-hop path'); continue; }
  // rank: rarest hub first = fewest works on both sides combined (local proxy for inverse frequency)
  shared.sort((x, y) => A.get(x).length + B.get(x).length - (A.get(y).length + B.get(y).length));
  const top = shared.slice(0, 3);
  const L = await label([...top, ...top.flatMap((h) => [A.get(h)[0].work, B.get(h)[0].work, A.get(h)[0].hp])]);
  console.log(`  ${shared.length} shared hubs; best 4-hop paths (rarest hub first):`);
  for (const h of top) { const ra = A.get(h)[0], rb = B.get(h)[0]; console.log(`    ${people[a]} -> ${L[ra.work] ?? ra.work} -[${L[ra.hp] ?? ra.hp}]-> ${L[h] ?? h} <- ${L[rb.work] ?? rb.work} -> ${people[b]}`); }
}
