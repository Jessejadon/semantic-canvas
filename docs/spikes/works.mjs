// Artwork -> artwork paths. DMG mode: BFS inside DMG. Wikidata mode: DMG work -> maker (sameAs QID) -> Wikidata meet-in-middle -> maker -> DMG work.
const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const SG = 'https://stad.gent/sparql';
const WD = process.env.WIKIDATA_ENDPOINT ?? 'https://query.wikidata.org/sparql';
const WD_FALLBACK = 'https://qlever.cs.uni-freiburg.de/api/wikidata';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sparql(ep, query, timeout) {
  const t = performance.now();
  try {
    const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) });
    if (!res.ok) return { error: `HTTP ${res.status}`, ms: performance.now() - t };
    return { rows: (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms: performance.now() - t };
  } catch (e) { return { error: e.name === 'TimeoutError' ? 'TIMEOUT' : e.message, ms: performance.now() - t }; }
}
const dmg = (q) => sparql(SG, q, 30000);
// official endpoint first; on 429/5xx fall back to QLever (a timeout is reported, not retried: that is the 5 s warning)
async function wikidata(q) {
  await sleep(1200);
  const r = await sparql(WD, q, 5000);
  if (r.error && /HTTP (429|5\d\d)/.test(r.error)) { const f = await sparql(WD_FALLBACK, q, 5000); return { ...f, note: `${r.error} on WDQS -> QLever fallback` }; }
  return r;
}
const PX = `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/> PREFIX dct: <http://purl.org/dc/terms/> PREFIX la: <https://linked.art/ns/terms/> PREFIX owl: <http://www.w3.org/2002/07/owl#> PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>`;
const EDGES = { maker: 'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent', technique: 'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type', material: 'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type', objectType: 'crm:P41i_was_classified_by/crm:P42_assigned', place: 'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent' };
const unionFor = (o, h) => Object.entries(EDGES).map(([n, p]) => `{ ?v dct:isVersionOf ${o} ; ${p} ${h} . BIND("${n}" AS ?pred) }`).join(' UNION ');

// ---------- coverage ----------
const cov = await dmg(`${PX} SELECT (COUNT(DISTINCT ?o) AS ?all) (COUNT(DISTINCT ?ow) AS ?withQid) WHERE {
  GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; ${EDGES.maker} ?a }
  OPTIONAL { GRAPH <http://stad.gent/ldes/personen> { ?av dct:isVersionOf ?a ; owl:sameAs ?q FILTER(STRSTARTS(STR(?q), "http://www.wikidata.org/entity/Q")) } BIND(?o AS ?ow) } }`);
console.log('Coverage:', cov.error ?? `${cov.rows[0].withQid} of ${cov.rows[0].all} DMG works with a maker have a maker with a Wikidata QID`, `[${cov.ms.toFixed(0)} ms]`);

// ---------- DMG mode: BFS starting from works ----------
async function dmgPath(a, b, maxHops = 6) {
  const sides = [{ parent: new Map([[a, null]]), frontier: [a], kind: 'object', depth: 0 }, { parent: new Map([[b, null]]), frontier: [b], kind: 'object', depth: 0 }];
  let queries = 0;
  while (sides[0].depth + sides[1].depth < maxHops) {
    const i = sides[0].frontier.length <= sides[1].frontier.length ? 0 : 1; const s = sides[i], o = sides[1 - i];
    if (!s.frontier.length) return null;
    const next = [];
    for (let k = 0; k < s.frontier.length; k += 200) {
      const vals = s.frontier.slice(k, k + 200).map((n) => `<${n}>`).join(' ');
      const r = await dmg(`${PX} SELECT DISTINCT ?from ?to ?pred WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?from { ${vals} } ${s.kind === 'hub' ? unionFor('?to', '?from') : unionFor('?from', '?to')} } } LIMIT 5000`); queries++;
      if (r.error) throw new Error(r.error);
      for (const row of r.rows) {
        const hub = s.kind === 'hub' ? row.from : row.to; if (hub.startsWith('https://www.projectcest.be')) continue;
        if (s.parent.has(row.to)) continue; s.parent.set(row.to, { prev: row.from, pred: row.pred }); next.push(row.to);
        if (o.parent.has(row.to)) { const walk = (side) => { const out = []; let n = row.to; while (side.parent.get(n)) { const p = side.parent.get(n); out.push([n, p.pred, p.prev]); n = p.prev; } return out; };
          const L = walk(sides[0]).reverse(), R = walk(sides[1]); return { queries, nodes: [a, ...L.map((x) => x[0]), ...R.map((x) => x[2])], preds: [...L.map((x) => x[1]), ...R.map((x) => x[1])] }; }
      }
    }
    s.frontier = next; s.kind = s.kind === 'hub' ? 'object' : 'hub'; s.depth++;
  }
  return null;
}

// ---------- Wikidata mode ----------
async function makersWithQid(work) {
  const r = await dmg(`${PX} SELECT DISTINCT ?a ?q WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf <${work}> ; ${EDGES.maker} ?a } GRAPH <http://stad.gent/ldes/personen> { ?av dct:isVersionOf ?a ; owl:sameAs ?q FILTER(STRSTARTS(STR(?q), "http://www.wikidata.org/entity/Q")) } }`);
  return r.rows ?? [];
}
const side = (qids) => `${PX} SELECT ?person ?work ?hp ?hub WHERE { VALUES ?person { ${qids.map((q) => `<${q}>`).join(' ')} } VALUES ?mp { wdt:P170 wdt:P84 wdt:P287 } ?work ?mp ?person . VALUES ?hp { wdt:P186 wdt:P2079 wdt:P31 wdt:P1071 } ?work ?hp ?hub . FILTER(isIRI(?hub)) } LIMIT 20000`;
async function wikidataPath(a, b) {
  const [ma, mb] = [await makersWithQid(a), await makersWithQid(b)];
  if (!ma.length || !mb.length) return { error: 'a work has no maker with a Wikidata QID' };
  const shared = ma.find((x) => mb.some((y) => y.q === x.q));
  if (shared) return { path: `work A -maker-> ${shared.q} <-maker- work B (same maker)` };
  const ra = await wikidata(side(ma.map((x) => x.q))); const rb = await wikidata(side(mb.map((x) => x.q)));
  const notes = [ra.note, rb.note].filter(Boolean);
  if (ra.error || rb.error) return { error: `${ra.error ?? ''} ${rb.error ?? ''}`.trim(), ms: ra.ms + rb.ms, notes };
  const ix = (rows) => { const m = new Map(); for (const r of rows) { if (!m.has(r.hub)) m.set(r.hub, []); m.get(r.hub).push(r); } return m; };
  const A = ix(ra.rows), B = ix(rb.rows);
  const sh = [...A.keys()].filter((h) => B.has(h)).sort((x, y) => A.get(x).length + B.get(x).length - (A.get(y).length + B.get(y).length));
  if (!sh.length) return { error: 'no shared hub', ms: ra.ms + rb.ms, notes };
  const h = sh[0], x = A.get(h)[0], y = B.get(h)[0];
  const lbl = await wikidata(`${PX} SELECT ?x ?l WHERE { VALUES ?x { <${x.person}> <${x.work}> <${h}> <${y.work}> <${y.person}> <${x.hp}> } { ?x rdfs:label ?l } UNION { ?p <http://wikiba.se/ontology#directClaim> ?x ; rdfs:label ?l } FILTER(LANG(?l) IN ("nl","en")) }`);
  const L = Object.fromEntries((lbl.rows ?? []).map((r) => [r.x, r.l])); const n = (u) => L[u] ?? u.split('/').pop();
  return { path: `work A -maker-> ${n(x.person)} <-creator- ${n(x.work)} -[${n(x.hp)}]-> ${n(h)} <- ${n(y.work)} -creator-> ${n(y.person)} <-maker- work B`, hops: 6, ms: ra.ms + rb.ms, notes, shared: sh.length };
}

// ---------- test pairs: DMG works by different makers ----------
const byMaker = async (agent) => (await dmg(`${PX} SELECT DISTINCT ?o ?t WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?o ; ${EDGES.maker} <${agent}> ; crm:P102_has_title ?t } } LIMIT 1`)).rows[0];
const searchMaker = async (name) => (await dmg(`${PX} SELECT ?a WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?a rdfs:label ?l . ?l bif:contains '"${name}"' } } LIMIT 1`)).rows[0]?.a;
const names = ['Wolfers', 'Velde', 'Horta', 'Lalique', 'Gallé'];
const works = [];
for (const nm of names) { const a = await searchMaker(nm); const w = a && (await byMaker(a)); if (w) works.push({ ...w, maker: nm }); }
console.log('Test works:', works.map((w) => `${w.t} (${w.maker})`).join(' | '));
const titleCache = {};
const titles = async (ids) => { const need = ids.filter((i) => i.startsWith('https://stad.gent/id/mensgemaaktobject') || i.startsWith('https://stad.gent/id/agent') || i.includes('getty')); const vals = need.map((n) => `<${n}>`).join(' '); const r = await dmg(`${PX} SELECT ?n (SAMPLE(?l) AS ?label) WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?n { ${vals} } { ?n rdfs:label|<http://www.w3.org/2004/02/skos/core#prefLabel> ?l } UNION { ?v dct:isVersionOf ?n ; crm:P102_has_title ?l } } } GROUP BY ?n`); for (const x of r.rows ?? []) titleCache[x.n] = x.label; };
for (const [i, j] of [[0, 1], [0, 2], [1, 3], [2, 4]]) {
  const A = works[i], B = works[j]; if (!A || !B) continue;
  console.log(`\n"${A.t}" (${A.maker})  ->  "${B.t}" (${B.maker})`);
  let t = performance.now(); const p = await dmgPath(A.o, B.o);
  if (p) { await titles(p.nodes); console.log(`  DMG:      ${p.preds.length} hops, ${(performance.now() - t).toFixed(0)} ms, ${p.queries} queries\n            ${p.nodes.map((n, k) => (titleCache[n] ?? n.split('/').pop()) + (k < p.preds.length ? ` -${p.preds[k]}->` : '')).join(' ')}`); } else console.log('  DMG:      no path within 6 hops');
  t = performance.now(); const w = await wikidataPath(A.o, B.o);
  console.log(`  Wikidata: ${w.error ? 'FAILED: ' + w.error : w.path} [${(performance.now() - t).toFixed(0)} ms${w.shared ? `, ${w.shared} shared hubs` : ''}]${w.notes?.length ? '  (' + w.notes.join('; ') + ')' : ''}`);
}
