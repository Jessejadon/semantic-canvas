// Spike: bidirectional BFS over DMG "semantic hops" using small SPARQL queries on stad.gent/sparql.
// Graph model: object (stable id) <-> hub (agent / AAT concept / TGN place) via 5 edge types.
const ENDPOINT = 'https://stad.gent/sparql';
const PREFIX = `PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/> PREFIX dct: <http://purl.org/dc/terms/> PREFIX la: <https://linked.art/ns/terms/>`;
const EDGES = {
  maker: 'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent',
  technique: 'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type',
  material: 'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type',
  objectType: 'crm:P41i_was_classified_by/crm:P42_assigned',
  place: 'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent',
};
const isHub = (h) => !h.startsWith('https://www.projectcest.be');
let queries = 0, totalMs = 0;

async function sparql(q) {
  const t = performance.now();
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json' },
    body: new URLSearchParams({ query: q }),
    signal: AbortSignal.timeout(30000),
  });
  const ms = performance.now() - t; queries++; totalMs += ms;
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  return { rows: json.results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value]))), ms };
}

const unionFor = (objVar, hubVar) => Object.entries(EDGES)
  .map(([name, path]) => `{ ?v dct:isVersionOf ${objVar} ; ${path} ${hubVar} . BIND("${name}" AS ?pred) }`).join(' UNION ');

// hubs -> objects, and objects -> hubs. Each returns Map(neighbour -> {pred})
async function neighbours(nodes, kind) {
  const values = nodes.map((n) => `<${n}>`).join(' ');
  const q = kind === 'hub'
    ? `${PREFIX} SELECT DISTINCT ?from ?to ?pred WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?from { ${values} } ${unionFor('?to', '?from')} } } LIMIT 5000`
    : `${PREFIX} SELECT DISTINCT ?from ?to ?pred WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?from { ${values} } ${unionFor('?from', '?to')} } } LIMIT 5000`;
  const { rows, ms } = await sparql(q);
  return { rows: rows.filter((r) => isHub(kind === 'hub' ? r.from : r.to)), ms };
}

async function shortestPath(a, b, maxHops = 6) {
  // side state: parent map + frontier + which kind the frontier holds
  const sides = [
    { parent: new Map([[a, null]]), frontier: [a], kind: 'hub', depth: 0 },
    { parent: new Map([[b, null]]), frontier: [b], kind: 'hub', depth: 0 },
  ];
  while (sides[0].depth + sides[1].depth < maxHops) {
    // expand the smaller frontier
    const i = sides[0].frontier.length <= sides[1].frontier.length ? 0 : 1;
    const s = sides[i], other = sides[1 - i];
    if (!s.frontier.length) return null;
    const next = [];
    for (let k = 0; k < s.frontier.length; k += 200) {
      const { rows, ms } = await neighbours(s.frontier.slice(k, k + 200), s.kind);
      console.log(`  side ${i} depth ${s.depth + 1}: ${s.frontier.length} ${s.kind}s -> ${rows.length} edges (${ms.toFixed(0)} ms)`);
      for (const r of rows) {
        if (s.parent.has(r.to)) continue;
        s.parent.set(r.to, { prev: r.from, pred: r.pred });
        next.push(r.to);
        if (other.parent.has(r.to)) { s.depth++; return build(sides, r.to); }
      }
    }
    s.frontier = next; s.kind = s.kind === 'hub' ? 'object' : 'hub'; s.depth++;
  }
  return null;
}

function build(sides, meet) {
  const walk = (side) => { const out = []; let n = meet; while (side.parent.get(n)) { const p = side.parent.get(n); out.push({ node: n, pred: p.pred, prev: p.prev }); n = p.prev; } return out; };
  const left = walk(sides[0]).reverse(), right = walk(sides[1]);
  const nodes = [left[0]?.prev ?? meet, ...left.map((x) => x.node), ...right.map((x) => x.prev)];
  const preds = [...left.map((x) => x.pred), ...right.map((x) => x.pred)];
  return { hops: preds.length, nodes, preds };
}

async function labels(nodes) {
  const values = nodes.map((n) => `<${n}>`).join(' ');
  const { rows } = await sparql(`${PREFIX} SELECT ?n (SAMPLE(?l) AS ?label) WHERE { GRAPH <http://stad.gent/ldes/dmg> { VALUES ?n { ${values} }
    { ?n <http://www.w3.org/2000/01/rdf-schema#label>|<http://www.w3.org/2004/02/skos/core#prefLabel> ?l } UNION { ?v dct:isVersionOf ?n ; crm:P102_has_title ?l } } } GROUP BY ?n`);
  return Object.fromEntries(rows.map((r) => [r.n, r.label]));
}

const pairs = [
  ['https://stad.gent/id/agent/530000705', 'https://stad.gent/id/agent/530013517'], // Wolfers -> van de Velde
  ['https://stad.gent/id/agent/530000705', 'http://vocab.getty.edu/aat/300011029'], // Wolfers -> zilver
  ['https://stad.gent/id/agent/530013517', 'http://vocab.getty.edu/aat/300195548'], // van de Velde -> beker op voet
];
for (const [a, b] of pairs) {
  queries = 0; totalMs = 0;
  console.log(`\n${a}  ->  ${b}`);
  const t = performance.now();
  const path = await shortestPath(a, b);
  const wall = performance.now() - t;
  if (!path) { console.log('  no path within 6 hops'); continue; }
  const L = await labels(path.nodes);
  console.log(`  FOUND ${path.hops} hops in ${wall.toFixed(0)} ms (${queries} queries):`);
  path.nodes.forEach((n, j) => console.log(`    ${L[n] ?? n}${j < path.preds.length ? `  --${path.preds[j]}-->` : ''}`));
}
