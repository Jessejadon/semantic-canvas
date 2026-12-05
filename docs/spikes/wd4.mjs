const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
const strip = (s) => s.replace('http://www.wikidata.org/entity/', '').replace('http://www.wikidata.org/prop/direct/', '');
async function q(query, timeout = 5000) {
  const t = performance.now();
  try {
    const res = await fetch('https://query.wikidata.org/sparql', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status}`, ms };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, strip(v.value)]))), ms };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT' : e.message, ms: performance.now() - t }; }
}
const label = async (ids) => { const r = await q(`${PREFIX} SELECT ?x ?l WHERE { VALUES ?x { ${[...new Set(ids)].map((i) => 'wd:' + i).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l)="en") }`); return Object.fromEntries((r.rows ?? []).map((x) => [x.x, x.l])); };

const people = { Q2057733: 'Wolfers', Q154083: 'van de Velde', Q49744: 'Horta', Q42207: 'Le Corbusier', Q5582: 'Van Gogh' };
console.log('== Works per person in Wikidata (P170/P84/P287), and how many have material / technique');
for (const [id, name] of Object.entries(people)) {
  const r = await q(`${PREFIX} SELECT (COUNT(DISTINCT ?w) AS ?works) (COUNT(DISTINCT ?m) AS ?withMat) (COUNT(DISTINCT ?t) AS ?withTech) WHERE { VALUES ?p { wdt:P170 wdt:P84 wdt:P287 } ?w ?p wd:${id} . OPTIONAL { ?w wdt:P186 ?mat BIND(?w AS ?m) } OPTIONAL { ?w wdt:P2079 ?tech BIND(?w AS ?t) } }`, 20000);
  console.log(`  ${name}: ${r.error ?? `${r.rows[0].works} works, ${r.rows[0].withMat} with material, ${r.rows[0].withTech} with technique`} [${r.ms.toFixed(0)} ms]`);
}

const M = 'wdt:P170 wdt:P84 wdt:P287 wdt:P186 wdt:P2079 wdt:P31 wdt:P1071';
const step = (x, y, p) => `VALUES ${p} { ${M} } { ${x} ${p} ${y} } UNION { ${y} ${p} ${x} }`;
const pairs = [['Q2057733','Q154083','Wolfers -> van de Velde'],['Q2057733','Q49744','Wolfers -> Horta'],['Q154083','Q42207','van de Velde -> Le Corbusier'],['Q2057733','Q5582','Wolfers -> Van Gogh']];
console.log('\n== Mirrored DMG model (5 s budget per query)');
for (const [a, b, name] of pairs) {
  for (const hops of [2, 3, 4]) {
    const nodes = [`wd:${a}`, ...Array.from({ length: hops - 1 }, (_, i) => `?n${i + 1}`), `wd:${b}`];
    const vars = nodes.filter((n) => n.startsWith('?'));
    const body = nodes.slice(0, -1).map((n, i) => step(n, nodes[i + 1], `?p${i + 1}`)).join(' ');
    const filt = vars.map((v, i) => `FILTER(${v} != wd:Q5 && ${v} != wd:${a} && ${v} != wd:${b}${vars.slice(i + 1).map((w) => ` && ${v} != ${w}`).join('')})`).join(' ');
    const r = await q(`${PREFIX} SELECT * WHERE { ${body} ${filt} } LIMIT 1`);
    let out = r.error ?? 'none';
    if (r.rows?.length) { const row = r.rows[0]; const L = await label(Object.values(row)); out = 'FOUND ' + [people[a], ...vars.map((v) => L[row[v.slice(1)]] ?? row[v.slice(1)]), people[b]].join(' -> ') + '  via ' + Object.keys(row).filter((k) => /^p\d/.test(k)).sort().map((k) => L[row[k]] ?? row[k]).join(', '); }
    console.log(`  ${name}, ${hops} hops: ${out}  [${r.ms.toFixed(0)} ms]`);
    if (r.rows?.length) break;
  }
}
