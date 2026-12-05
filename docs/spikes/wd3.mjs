const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const PREFIX = `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX wikibase: <http://wikiba.se/ontology#> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
const strip = (s) => s.replace('http://www.wikidata.org/entity/', '').replace('http://www.wikidata.org/prop/direct/', '');
async function q(endpoint, query, timeout = 5000) {
  const t = performance.now();
  try {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    const ms = performance.now() - t;
    if (!res.ok) return { error: `HTTP ${res.status}`, ms };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, strip(v.value)]))), ms };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT' : e.message, ms: performance.now() - t }; }
}
const WD = 'https://query.wikidata.org/sparql';
const label = async (ids) => { const r = await q(WD, `${PREFIX} SELECT ?x ?l WHERE { VALUES ?x { ${ids.map((i) => 'wd:' + i).join(' ')} } ?x rdfs:label ?l FILTER(LANG(?l)="en") }`); return Object.fromEntries((r.rows ?? []).map((x) => [x.x, x.l])); };

// BLACKLIST: only trivial / bookkeeping properties removed; all other entity-valued direct properties allowed
const BL = ['P31','P279','P27','P17','P21','P1412','P103','P1343','P972','P5008','P2184','P495','P407','P910','P1424','P373','P1001','P361','P530','P150','P131','P36','P6','P463x'].map((p) => `wdt:${p}`);
const step = (x, y, p) => `{ ${x} ${p} ${y} } UNION { ${y} ${p} ${x} } ?prop${p.slice(2)} wikibase:directClaim ${p} . FILTER(${p} NOT IN (${BL.join(',')}))`;
const pairs = [['Q2057733','Q154083','Wolfers -> van de Velde'],['Q2057733','Q49744','Wolfers -> Horta'],['Q154083','Q42207','van de Velde -> Le Corbusier'],['Q2057733','Q5582','Wolfers -> Van Gogh']];
console.log('== Blacklist mode (all properties except ~20 trivial ones)');
for (const [a, b, name] of pairs) {
  for (const hops of [2, 3]) {
    const nodes = [`wd:${a}`, ...Array.from({ length: hops - 1 }, (_, i) => `?n${i + 1}`), `wd:${b}`];
    const vars = nodes.filter((n) => n.startsWith('?'));
    const body = nodes.slice(0, -1).map((n, i) => step(n, nodes[i + 1], `?p${i + 1}`)).join(' ');
    const ent = vars.map((v) => `FILTER(STRSTARTS(STR(${v}), "http://www.wikidata.org/entity/Q") && ${v} != wd:${a} && ${v} != wd:${b})`).join(' ') + (vars.length > 1 ? ` FILTER(?n1 != ?n2)` : '');
    const r = await q(WD, `${PREFIX} SELECT ${[...vars, ...Array.from({ length: hops }, (_, i) => `?p${i + 1}`)].join(' ')} WHERE { ${body} ${ent} } LIMIT 1`);
    let out = r.error ?? 'none';
    if (r.rows?.length) { const row = r.rows[0]; const ids = [...vars.map((v) => row[v.slice(1)]), ...Object.keys(row).filter((k) => k.startsWith('p')).sort().map((k) => row[k])]; const L = await label(ids); out = 'FOUND ' + vars.map((v) => L[row[v.slice(1)]] ?? row[v.slice(1)]).join(' -> ') + '  via ' + Object.keys(row).filter((k) => k.startsWith('p')).sort().map((k) => L[row[k]] ?? row[k]).join(', '); }
    console.log(`  ${name}, ${hops} hops: ${out}  [${r.ms.toFixed(0)} ms]`);
    if (r.rows?.length) break;
  }
}

console.log('\n== Do DMG entities link to Wikidata?');
const SG = 'https://stad.gent/sparql';
for (const [g, label] of [['http://stad.gent/ldes/dmg', 'dmg'], ['http://stad.gent/ldes/personen', 'personen']]) {
  const r = await q(SG, `SELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { GRAPH <${g}> { ?s ?p ?o FILTER(STRSTARTS(STR(?o), "http://www.wikidata.org/entity/Q")) } }`, 60000);
  console.log(`  ${label}: ${r.error ?? r.rows[0].n + ' subjects with a Wikidata link'} [${r.ms.toFixed(0)} ms]`);
}
const r = await q(SG, `SELECT ?p ?o WHERE { GRAPH ?g { ?v <http://purl.org/dc/terms/isVersionOf> <https://stad.gent/id/agent/530000705> . ?v ?p ?o } } LIMIT 60`, 60000);
console.log('  Wolfers agent record:'); (r.rows ?? []).filter((x) => /wikidata|sameAs|equivalent|label|name/i.test(x.p + x.o)).forEach((x) => console.log('   ', x.p, x.o));
