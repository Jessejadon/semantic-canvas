const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX bd: <http://www.bigdata.com/rdf#>`;
async function sparql(q) {
  const t = performance.now();
  try {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query: q }), signal: AbortSignal.timeout(5000) });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status}`, ms };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace('http://www.wikidata.org/entity/', '').replace('http://www.wikidata.org/prop/direct/', '')]))), ms };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT (>5 s)' : e.message, ms: performance.now() - t }; }
}
const label = async (ids) => { const r = await sparql(`${PREFIX} SELECT ?x ?l WHERE { VALUES ?x { ${ids.map((i) => (i.startsWith('P') ? 'wd:' : 'wd:') + i).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l)="en") }`); return Object.fromEntries((r.rows ?? []).map((x) => [x.x, x.l])); };
console.log('labels:', await label(['Q110891258', 'P10661', 'Q59913519']));

// design-relevant properties (no country/citizenship/instance-of)
const WL = 'wdt:P135 wdt:P1066 wdt:P802 wdt:P800 wdt:P170 wdt:P108 wdt:P463 wdt:P737 wdt:P69 wdt:P10661 wdt:P608 wdt:P1344 wdt:P3919 wdt:P921 wdt:P84 wdt:P287 wdt:P180 wdt:P1830 wdt:P127';
const step = (x, y, p) => `{ ${x} ${p} ${y} } UNION { ${y} ${p} ${x} }`;
const pairs = [['Q2057733', 'Q154083', 'Wolfers -> van de Velde'], ['Q2057733', 'Q49744', 'Wolfers -> Horta'], ['Q154083', 'Q42207', 'van de Velde -> Le Corbusier'], ['Q2057733', 'Q5582', 'Wolfers -> Van Gogh']];
for (const [a, b, name] of pairs) {
  for (const hops of [2, 3, 4]) {
    const nodes = [`wd:${a}`, ...Array.from({ length: hops - 1 }, (_, i) => `?n${i + 1}`), `wd:${b}`];
    const vars = nodes.filter((n) => n.startsWith('?'));
    const body = nodes.slice(0, -1).map((n, i) => `VALUES ?p${i + 1} { ${WL} } ` + step(n, nodes[i + 1], `?p${i + 1}`)).join(' ');
    const distinct = vars.length ? `FILTER(${[...vars.flatMap((v, i) => [`${v} != wd:${a}`, `${v} != wd:${b}`, ...vars.slice(i + 1).map((w) => `${v} != ${w}`)])].join(' && ')})` : '';
    const r = await sparql(`${PREFIX} SELECT * WHERE { ${body} ${distinct} } LIMIT 1`);
    let out = r.error ?? 'none';
    if (r.rows?.length) { const row = r.rows[0]; const L = await label(Object.values(row)); out = 'FOUND ' + [a, ...vars.map((v) => row[v.slice(1)]), b].map((x) => L[x] ?? x).join(' -> ') + '  via ' + Object.keys(row).filter((k) => k.startsWith('p')).sort().map((k) => row[k]).join(','); }
    console.log(`  ${name}, ${hops} hops: ${out}  [${r.ms.toFixed(0)} ms]`);
    if (r.rows?.length) break;
  }
}
