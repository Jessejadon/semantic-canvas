// Measure the DMG BFS for one pair: per level frontier size, rows, distinct new nodes, bytes, time.
// usage: node measure.mjs <format json|csv> <pageSize> [grouped]
const EP='https://stad.gent/sparql', G='http://stad.gent/ldes/dmg'
const PX=`PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>\nPREFIX dct: <http://purl.org/dc/terms/>\nPREFIX la: <https://linked.art/ns/terms/>\n`
const P={maker:'crm:P108i_was_produced_by/crm:P14_carried_out_by/la:equivalent',technique:'crm:P108i_was_produced_by/crm:P32_used_general_technique/crm:P2_has_type',material:'crm:P46_is_composed_of/crm:P45_consists_of/crm:P2_has_type',objectType:'crm:P41i_was_classified_by/crm:P42_assigned',place:'crm:P108i_was_produced_by/crm:P7_took_place_at/la:equivalent'}
const U=(o,h)=>Object.entries(P).map(([k,p])=>`{ ?version dct:isVersionOf ${o} ; ${p} ${h} . BIND("${k}" AS ?hop) }`).join('\n    UNION ')
const EXCL=h=>h.startsWith('https://www.projectcest.be')||h==='https://stad.gent/id/agent/530000494'
const [fmt='json', size='250', grouped] = process.argv.slice(2); const PAGE=+size
let n=0, bytes=0, qms=0, fails=0
function parseCsv(t){const lines=t.trim().split(/\r?\n/);const head=lines.shift().split(',').map(s=>s.replace(/"/g,''));return lines.filter(Boolean).map(l=>{const cells=l.split(',').map(s=>s.replace(/^"|"$/g,''));return Object.fromEntries(head.map((h,i)=>[h,cells[i]]))})}
async function q(query){for(let a=0;a<3;a++){n++;const t=performance.now();try{const r=await fetch(EP,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:fmt==='csv'?'text/csv':'application/sparql-results+json','User-Agent':'semantic-canvas-spike'},body:new URLSearchParams({query:PX+query}),signal:AbortSignal.timeout(30000)});const txt=await r.text();const ms=performance.now()-t;qms+=ms;if(n===1)console.log('content-encoding:',r.headers.get('content-encoding'),'content-type:',r.headers.get('content-type'));if(r.status!==200){fails++;console.log(`  HTTP ${r.status}`);continue}bytes+=txt.length;return fmt==='csv'?parseCsv(txt):JSON.parse(txt).results.bindings.map(b=>Object.fromEntries(Object.entries(b).map(([k,v])=>[k,v.value])))}catch(e){fails++;qms+=performance.now()-t;console.log('  ERR',e.cause?.code??e.message)}}process.exit(1)}
const sides=['530014057','530006029'].map(id=>{const w='https://stad.gent/id/mensgemaaktobject/dmg/'+id;return{v:new Set([w]),f:[w],k:'work',d:0}})
const t0=performance.now();let meet=false
while(!meet&&sides[0].d+sides[1].d<6){const i=sides[0].f.length<=sides[1].f.length?0:1,s=sides[i],o=sides[1-i],next=[];const lq=n,lb=bytes,lt=performance.now();let rowsN=0
 for(let c=0;c<s.f.length;c+=200){const chunk=s.f.slice(c,c+200)
  for(let off=0;off<20000;off+=PAGE){
   const sel = grouped ? `SELECT ?to (SAMPLE(?from0) AS ?from) (SAMPLE(?hop0) AS ?hop) WHERE { GRAPH <${G}> { VALUES ?from0 { ${chunk.map(x=>`<${x}>`).join(' ')} } ${(s.k==='work'?U('?from0','?to'):U('?to','?from0')).replaceAll('?hop)','?hop0)')} } } GROUP BY ?to ORDER BY ?to`
     : `SELECT DISTINCT ?from ?to ?hop WHERE {\n  GRAPH <${G}> {\n    VALUES ?from { ${chunk.map(x=>`<${x}>`).join(' ')} }\n    ${s.k==='work'?U('?from','?to'):U('?to','?from')}\n  }\n}\nORDER BY ?from ?to ?hop`
   const rows=await q(`${sel}\nLIMIT ${PAGE} OFFSET ${off}`);rowsN+=rows.length
   for(const e of rows){if(EXCL(s.k==='work'?e.to:e.from))continue;if(s.v.has(e.to))continue;s.v.add(e.to);next.push(e.to);if(o.v.has(e.to))meet=true}
   if(rows.length<PAGE)break}}
 console.log(`side ${i} d${s.d} expand ${s.f.length} ${s.k}s: ${n-lq} queries, ${rowsN} rows, ${next.length} new, ${Math.round((bytes-lb)/1024)} KB, ${Math.round(performance.now()-lt)} ms`)
 s.f=next;s.k=s.k==='work'?'hub':'work';s.d++}
console.log(`${fmt} page ${PAGE}${grouped?' grouped':''}: meet ${meet}, ${n} queries (${fails} failed), ${Math.round(bytes/1024)} KB, ${Math.round(performance.now()-t0)} ms, avg ${Math.round(qms/n)} ms/query, ${Math.round(bytes/Math.max(n-fails,1)/1024)} KB/response`)
