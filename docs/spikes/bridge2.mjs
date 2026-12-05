import { readFileSync } from 'node:fs'
const src = readFileSync('bridge.mjs', 'utf8')
// reuse helpers from bridge.mjs (everything before the PROPS line)
eval(src.slice(src.indexOf('const UA'), src.indexOf('const PROPS')).replace(/^const /gm, 'globalThis.').replace(/^async function (\w+)/gm, 'globalThis.$1 = async function $1'))
globalThis.map = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const ALL = 'wdt:P170 wdt:P84 wdt:P287 wdt:P186 wdt:P2079 wdt:P1071 wdt:P31'
const MAKER = 'wdt:P170 wdt:P84 wdt:P287'
// maker-anchored: works BY one of side X's makers that also have one of side Y's hubs
const anchored = (makers, other) => `PREFIX wdt: <http://www.wikidata.org/prop/direct/> SELECT ?work ?pa ?ha ?pb ?hb WHERE { VALUES ?ha { ${makers.map((h) => `<${h.qid}>`).join(' ')} } VALUES ?pa { ${MAKER} } ?work ?pa ?ha . VALUES ?hb { ${other.map((h) => `<${h.qid}>`).join(' ')} } VALUES ?pb { ${ALL} } ?work ?pb ?hb . FILTER(?ha != ?hb) } LIMIT 200`
const W = (n) => `https://stad.gent/id/mensgemaaktobject/dmg/${n}`
const pairs = [['530009633', '530010628', 'Coupe -> Zetel'], ['530009633', '530006928', 'Coupe -> Asters'], ['530002610', '530009633', 'Vaas -> Coupe'], ['530010628', '530002610', 'Zetel -> Vaas'], ['530006928', '530002610', 'Asters -> Vaas']]
for (const [x, y, name] of pairs) {
  const [a, b] = [await hubs(W(x)), await hubs(W(y))]
  console.log(`\n${name}`)
  for (const [label, makers, other] of [['A makers x B hubs', a.filter((h) => h.hop === 'maker'), b], ['B makers x A hubs', b.filter((h) => h.hop === 'maker'), a]]) {
    if (!makers.length) { console.log(`  ${label}: (no maker QID)`); continue }
    await sleep(2000)
    const r = await q('https://query.wikidata.org/sparql', anchored(makers, other))
    console.log(`  ${label}: ${r.error ?? r.rows.length + ' rows'}  [${r.ms.toFixed(0)} ms]${r.rows?.[0] ? '  e.g. ' + r.rows[0].work.value.split('/').pop() + ' via ' + r.rows[0].hb.value.split('/').pop() : ''}`)
  }
}
