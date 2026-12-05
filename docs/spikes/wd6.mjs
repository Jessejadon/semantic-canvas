const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
const strip = (s) => s.replace('http://www.wikidata.org/entity/', '').replace('http://www.wikidata.org/prop/direct/', '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EP = { WDQS: 'https://query.wikidata.org/sparql', QLever: 'https://qlever.cs.uni-freiburg.de/api/wikidata' };
async function q(ep, query, timeout = 20000) {
  await sleep(1500);
  const t = performance.now();
  try {
    const res = await fetch(EP[ep], { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status} ${(await res.text()).slice(0, 120).replace(/\s+/g, ' ')}`, ms };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, strip(v.value)]))), ms };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT (20 s)' : e.message, ms: performance.now() - t }; }
}
const side = (id) => `${PREFIX} SELECT ?work ?mp ?hp ?hub WHERE { VALUES ?mp { wdt:P170 wdt:P84 wdt:P287 } ?work ?mp wd:${id} . VALUES ?hp { wdt:P186 wdt:P2079 wdt:P31 wdt:P1071 } ?work ?hp ?hub . FILTER(isIRI(?hub)) } LIMIT 20000`;
const people = { Q2057733: 'Wolfers', Q154083: 'van de Velde', Q49744: 'Horta', Q42207: 'Le Corbusier', Q5582: 'Van Gogh' };
const data = { WDQS: {}, QLever: {} };
for (const ep of ['WDQS', 'QLever']) {
  console.log(`== ${ep}: side queries (person -> works -> material/technique/type/place)`);
  for (const [id, name] of Object.entries(people)) { const r = await q(ep, side(id)); data[ep][id] = r; console.log(`  ${name}: ${r.error ?? r.rows.length + ' rows'} [${r.ms.toFixed(0)} ms]`); }
}
// path quality from whichever endpoint answered
const pick = (id) => (data.QLever[id].rows ? data.QLever[id] : data.WDQS[id]);
const lbl = await q('QLever', `${PREFIX} SELECT ?x ?l WHERE { VALUES ?x { ${[...new Set(Object.keys(people).flatMap((id) => (pick(id).rows ?? []).flatMap((r) => [r.work, r.hub, r.hp])))].map((i) => 'wd:' + i).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l)="en") }`, 30000);
const L = Object.fromEntries((lbl.rows ?? []).map((x) => [x.x, x.l]));
console.log('\n== Best 4-hop paths (rarest shared hub first)');
for (const [a, b] of [['Q2057733','Q154083'],['Q2057733','Q49744'],['Q154083','Q42207'],['Q2057733','Q5582']]) {
  const ix = (rows) => { const m = new Map(); for (const r of rows ?? []) { if (!m.has(r.hub)) m.set(r.hub, []); m.get(r.hub).push(r); } return m; };
  const A = ix(pick(a).rows), B = ix(pick(b).rows);
  const shared = [...A.keys()].filter((h) => B.has(h)).sort((x, y) => A.get(x).length + B.get(x).length - (A.get(y).length + B.get(y).length));
  console.log(`  ${people[a]} -> ${people[b]}: ${shared.length} shared hubs`);
  for (const h of shared.slice(0, 3)) { const ra = A.get(h)[0], rb = B.get(h)[0]; console.log(`    ${people[a]} -> ${L[ra.work] ?? ra.work} -[${L[ra.hp] ?? ra.hp}]-> ${L[h] ?? h} <- ${L[rb.work] ?? rb.work} -> ${people[b]}`); }
}
