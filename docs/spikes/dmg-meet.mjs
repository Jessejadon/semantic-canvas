// Rebuild the demo pair's BFS state up to the last level, then time the meet check vs the full expansion.
const EP='https://stad.gent/sparql', G='http://stad.gent/ldes/dmg'
const PX=`PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>\nPREFIX dct: <http://purl.org/dc/terms/>\nPREFIX la: <https://linked.art/ns/terms/>\n`
const P={maker:'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent',technique:'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type',material:'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type',objectType:'crm:P41i_was_classified_by/crm:P42_assigned',place:'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent'}
const U=(o,h)=>Object.entries(P).map(([k,p])=>`{ ?version dct:isVersionOf ${o} ; ${p} ${h} . BIND("${k}" AS ?hop) }`).join('\n    UNION ')
const EXCL=h=>h.startsWith('https://www.projectcest.be')||h==='https://stad.gent/id/agent/530000494'
const V=a=>a.map(x=>`<${x}>`).join(' ')
async function q(query){for(let a=0;a<4;a++){try{return await q1(query)}catch(e){console.log("retry",e.message.slice(0,60));await new Promise(r=>setTimeout(r,800))}}process.exit(1)}
async function q1(query){const t=performance.now();const r=await fetch(EP,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/sparql-results+json'},body:new URLSearchParams({query:PX+query})});const txt=await r.text();if(r.status!==200)throw new Error("HTTP "+r.status);return {rows:JSON.parse(txt).results.bindings.map(b=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v.value]))),ms:Math.round(performance.now()-t),kb:Math.round(txt.length/1024),qkb:Math.round(query.length/1024)}}
async function all(frontier,kind){const out=[];for(let c=0;c<frontier.length;c+=200)for(let off=0;;off+=250){const {rows}=await q(`SELECT DISTINCT ?from ?to ?hop WHERE { GRAPH <${G}> { VALUES ?from { ${V(frontier.slice(c,c+200))} } ${kind==='work'?U('?from','?to'):U('?to','?from')} } } ORDER BY ?from ?to ?hop LIMIT 250 OFFSET ${off}`);out.push(...rows);if(rows.length<250)break}return out.filter(e=>!EXCL(kind==='work'?e.to:e.from))}
const A='https://stad.gent/id/mensgemaaktobject/dmg/530014057', B='https://stad.gent/id/mensgemaaktobject/dmg/530006029'
const aHubs=[...new Set((await all([A],'work')).map(e=>e.to))], aWorks=[...new Set((await all(aHubs,'hub')).map(e=>e.to))].filter(w=>w!==A)
const bHubs=[...new Set((await all([B],'work')).map(e=>e.to))], bWorks=[...new Set((await all(bHubs,'hub')).map(e=>e.to))].filter(w=>w!==B)
const bHubs2=[...new Set((await all(bWorks,'work')).map(e=>e.to))].filter(h=>!bHubs.includes(h))
console.log('A works', aWorks.length+1, 'B frontier hubs', bHubs2.length)
const targets=[A,...aWorks]
// Meet check: frontier hubs × the other side's works, in one query and in chunks of 200 hubs.
for (const chunk of [bHubs2.length, 200]) {
  let ms=0, hits=[], n=0, qkb=0
  for(let c=0;c<bHubs2.length;c+=chunk){n++;const r=await q(`SELECT DISTINCT ?from ?to ?hop WHERE { GRAPH <${G}> { VALUES ?from { ${V(bHubs2.slice(c,c+chunk))} } VALUES ?to { ${V(targets)} } ${U('?to','?from')} } } ORDER BY ?from ?to ?hop`);ms+=r.ms;hits.push(...r.rows);qkb=Math.max(qkb,r.qkb)}
  console.log(`meet check, hub chunks of ${chunk}: ${n} queries, ${ms} ms, query ≤${qkb} KB, ${hits.length} hits`, hits.slice(0,2).map(h=>h.from.split('/').pop()+' '+h.hop+' '+h.to.split('/').pop()).join(' | '))
}
{
  const r1 = await q(`SELECT ?from ?to ?hop WHERE { GRAPH <${G}> { VALUES ?from { ${V(bHubs2)} } VALUES ?to { ${V([A])} } ${U('?to','?from')} } } ORDER BY ?from ?to ?hop LIMIT 1`)
  const r2 = await q(`SELECT ?from ?to ?hop WHERE { GRAPH <${G}> { VALUES ?from { ${V(bHubs2)} } VALUES ?to { ${V(aWorks)} } ${U('?to','?from')} } } ORDER BY ?from ?to ?hop LIMIT 1`)
  console.log(`LIMIT 1 meet: depth-0 target ${r1.ms} ms ${r1.rows.length} hit; depth-2 targets ${r2.ms} ms`, r2.rows.map(h=>h.from.split('/').pop()+' '+h.hop+' '+h.to.split('/').pop()))
}
{
  // Grouped expansion as CSV: one row per new node, the smallest (from, hop) pair, so it is deterministic.
  const sel = `SELECT ?to (MIN(CONCAT(STR(?from), " ", ?hop)) AS ?via) WHERE { GRAPH <${G}> { VALUES ?from { ${V(bWorks.slice(0,200))} } ${U('?from','?to')} } } GROUP BY ?to ORDER BY ?to LIMIT 500 OFFSET 0`
  const t=performance.now();const r=await fetch(EP,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'text/csv'},body:new URLSearchParams({query:PX+sel})});const txt=await r.text()
  console.log('grouped csv', r.status, r.headers.get('content-type'), Math.round(performance.now()-t),'ms', txt.length,'B', txt.split('\n').length-2,'rows'); console.log(txt.split('\n').slice(0,3).join('\n'))
}
