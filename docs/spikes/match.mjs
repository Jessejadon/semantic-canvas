const UA = 'SemanticCanvasSpike/0.1 (student course project; generic client)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function q(ep, query, timeout = 60000) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/sparql-results+json', 'User-Agent': UA }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(timeout) }).catch((e) => ({ ok: false, status: e.name }));
    if (res.ok) return (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
    console.log(`  (${res.status}, retry in ${5 * (attempt + 1)} s)`); await sleep(5000 * (attempt + 1));
  }
  throw new Error('gave up');
}
const wd = await q('https://query.wikidata.org/sparql', `PREFIX wd: <http://www.wikidata.org/entity/> PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT ?w ?inv WHERE { ?w wdt:P195 wd:Q1809071 . OPTIONAL { ?w wdt:P217 ?inv } }`);
const wdItems = new Set(wd.map((r) => r.w));
console.log(`Wikidata: ${wdItems.size} items in DMG collection, ${wd.filter((r) => r.inv).length} inventory numbers`);
const dmg = await q('https://stad.gent/sparql', `PREFIX dct: <http://purl.org/dc/terms/> SELECT DISTINCT ?obj ?inv WHERE { GRAPH <http://stad.gent/ldes/dmg> { ?v dct:isVersionOf ?obj ; <http://www.w3.org/ns/adms#identifier> ?id . ?id <http://www.w3.org/2004/02/skos/core#notation> ?inv ; <http://www.cidoc-crm.org/cidoc-crm/P2_has_type> <https://www.projectcest.be/wiki/Publicatie:Invulboek_objecten/Veld/Waarde_objectnummer> } } LIMIT 20000`);
const dmgObjs = new Set(dmg.map((r) => r.obj));
console.log(`DMG: ${dmgObjs.size} objects, ${dmg.length} inventory numbers. Samples: ${dmg.slice(0, 8).map((r) => r.inv).join(', ')}`);
const norm = (s) => s.trim().toUpperCase();
const wdByInv = new Map(wd.filter((r) => r.inv).map((r) => [norm(r.inv), r.w]));
const matched = new Map();
for (const r of dmg) { const w = wdByInv.get(norm(r.inv)); if (w) matched.set(r.obj, w); }
console.log(`\nExact inventory-number matches: ${matched.size} of ${dmgObjs.size} DMG objects (${(100 * matched.size / dmgObjs.size).toFixed(1)}%)`);
console.log('Examples:', [...matched].slice(0, 5).map(([o, w]) => `${o.split('/').pop()} -> ${w.split('/').pop()}`).join(', '));
// unmatched sample formats
const un = dmg.filter((r) => !matched.has(r.obj)).slice(0, 12).map((r) => r.inv);
console.log('Unmatched DMG number samples:', un.join(', '));
console.log('Wikidata number samples:', wd.filter((r) => r.inv).slice(0, 12).map((r) => r.inv).join(', '));
import('node:fs').then((fs) => fs.writeFileSync('dmg-wikidata-matches.json', JSON.stringify(Object.fromEntries(matched), null, 1)));
