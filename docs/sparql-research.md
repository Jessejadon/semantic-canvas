# SPARQL research: how Semantic Canvas finds routes between works of art

This document records every test we ran on the two data sources before writing application code. It covers what each test measured, the results, and the design decisions that follow. The decisions on routing and data sources rest on these results, so read this first if you want to know *why* the code works the way it does.

- Tests run: 24 November 2026 (sections 1–6) and 5 December 2026 (sections 7–12).
- All timings are wall-clock times from a home connection to public endpoints. They vary from run to run; treat them as orders of magnitude, not benchmarks.
- The test scripts are in [`spikes/`](spikes/). Each section names the script that produced its numbers. Run one with `node docs/spikes/<script>.mjs` (Node 26, no dependencies).

## Summary

| Question | Answer |
|---|---|
| Does the Design Museum Gent (DMG) have a SPARQL endpoint? | Not its own, but `https://stad.gent/sparql` holds the full DMG data in graph `<http://stad.gent/ldes/dmg>`. |
| Can one SPARQL property-path query find a shortest route of up to 6 hops in DMG? | **No.** The endpoint (Virtuoso) refuses any query longer than about 2 semantic hops. |
| What works instead? | A **bidirectional breadth-first search (BFS) in server code**, where each step is one small SPARQL query. Every tested pair of works connected in 4 hops, in under 1 s. |
| Can Wikidata answer the same question? | Yes, but only with a **narrow, DMG-like set of relations** and **short query shapes**. Open-ended queries time out or produce trivial routes. |
| Are DMG works in Wikidata? | Barely: 69 items, 21 matchable (0.4%). So Wikidata is reached through the works' **makers, materials, techniques and types**, which do map (91.7% of works have at least one). |
| Is the official Wikidata endpoint reliable? | Not entirely: we got HTTP 429, 502 and sporadic timeouts. Use the official endpoint first and **QLever as a fallback**. |

---

## 1. The DMG data on stad.gent/sparql

**Question:** Is the DMG collection queryable through SPARQL, and how is it structured?

**Method:** We listed the named graphs on `https://stad.gent/sparql`, counted the predicates in the DMG graph, and read one complete object record. (These were exploratory `curl` queries, not saved scripts.)

**Results:**
- The endpoint is Virtuoso. Simple queries return in about 0.1 s.
- Relevant graphs:

  | Graph | Triples |
  |---|---|
  | `ldes/dmg` | 2,985,309 |
  | `ldes/dmg-tentoonstellingen` | 1,832,574 |
  | `ldes/thesaurus` | 658,164 |
  | `ldes/personen` | 272,860 |

- The data is **LDES-versioned**. Every object exists in one or more versions, which link to a stable ID via `dct:isVersionOf` (5,947 versions).
- The vocabulary is **CIDOC-CRM**. An object never links to its maker or material directly; it goes through intermediate event or part nodes. The DMG "blank nodes" are ordinary IRIs (`https://stad.gent/id/blank_node/…`), so they can be traversed.

**The five relationship types ("semantic hops")** between a work and a shared *hub* entity:

| Hop | Property path from the object version | Hub |
|---|---|---|
| maker | `crm:P108i_was_produced_by / crm:P14_carried_out_by / la:equivalent` | agent (`stad.gent/id/agent/…`) |
| technique | `crm:P108i_was_produced_by / crm:P32_used_general_technique / crm:P2_has_type` | Getty AAT concept |
| material | `crm:P46_is_composed_of / crm:P45_consists_of / crm:P2_has_type` | Getty AAT concept |
| objectType | `crm:P41i_was_classified_by / crm:P42_assigned` | Getty AAT concept |
| place | `crm:P108i_was_produced_by / crm:P7_took_place_at / la:equivalent` | Getty TGN place |

`crm:P2_has_type` also points to `projectcest.be` "field type" IRIs (e.g. *Term_objectnaam*). These are cataloguing metadata, not concepts, and would connect every object to every other one. **They are excluded.**

**Conclusion:** The data is usable as is, so we don't need to download it or host our own copy. One semantic hop equals 3–5 raw RDF edges, so "6 hops" in the proposal must mean 6 *semantic* hops. With raw edges, a path would barely get from one object to the next.

## 2. Searching DMG by text

**Question:** Can a search box find works, makers and concepts quickly?

**Results:**
- `bif:contains` (Virtuoso full-text) on `rdfs:label` for "Wolfers" found 4 agents in **0.09 s**.
- A `FILTER(CONTAINS(LCASE(...)))` bound to a label predicate also took about 0.13 s. It found "van de Velde, Henry", and "zilver", "bladzilver" and similar AAT labels.
- A `FILTER(STRSTARTS(STR(?s), …))` over **all graphs without a bound predicate timed out after 90 s**.

**Labels:** agents use `rdfs:label`, AAT concepts `skos:prefLabel`, and objects `crm:P102_has_title`.

**Conclusion:** Text search is fast as long as the query is bound to a label predicate. Never run unbound full-graph filters.

## 3. One SPARQL query per path length on DMG

**Question:** Can we compute a multi-hop route with a single SPARQL query (one query for 2 hops, one for 4, …), as goal 1 literally describes?

**Method:** We built chain queries between two makers, Philippe Wolfers and Henry van de Velde, with each hop written as a 5-way `UNION` of the edge types. Then we tried the same with SPARQL property-path alternation (`(pathA|pathB|…)`). These were exploratory `curl` queries.

**Results:**

| Query | Result |
|---|---|
| 2 hops (same object) | Returned in 0.19 s; no shared object exists. |
| 4 hops, 5-way `UNION` per hop | **Rejected:** *"The length of generated SQL text has exceeded 10000 lines of code"* |
| 4 hops, one endpoint accidentally unbound | **Rejected:** *"The estimated execution time 7858 (sec) exceeds the limit of 600 (sec)"* |
| 4 hops, property-path alternation `(a\|b\|c…)` | **Rejected:** same 10,000-line error. Virtuoso expands alternation into the same `UNION`s. |

**Conclusion:** A single query cannot compute routes longer than about 2 semantic hops on this endpoint. This is a hard limit of Virtuoso's SPARQL-to-SQL compiler, not something to work around with clever syntax.

## 4. Bidirectional BFS on DMG (makers and concepts as endpoints)

**Script:** [`spikes/bfs.mjs`](spikes/bfs.mjs)

**Method:** Search outward from both endpoints at the same time, always expanding the smaller side. Each expansion step is **one small SPARQL query**: a `VALUES` list of the current frontier (up to 200 nodes) plus the 5-way `UNION` of edge paths. We stop when the two sides meet.

**Results:**

| From → To | Hops | Time | Queries |
|---|---|---|---|
| Wolfers → van de Velde | 6 | 770 ms | 7 |
| Wolfers → zilver | 2 | 125 ms | 3 |
| van de Velde → beker op voet | 6 | 480 ms | 7 |

Example route: *Wolfers → Twee vazen 'Magnolia' → emailleren → Lijster op lijsterbes → metaal → Zetel uit Villa Hohenhof → van de Velde*.

**Conclusion:** BFS with small queries is fast and returns every intermediate node with its relationship type. That is exactly what the canvas needs.

## 5. Wikidata, any property

**Script:** [`spikes/wikidata.mjs`](spikes/wikidata.mjs). Endpoint `query.wikidata.org`, 5 s client timeout.

**Method:** One query per path length (1–3 hops) between makers, allowing any direct property in either direction. Separately, we measured the size of a single BFS step (all neighbours of one entity).

**Results:**

| Test | Result |
|---|---|
| Wolfers → van de Velde, 2 hops | Both are *exhibited creators* (P10661) of **Art Nouveau**. 0.5 s |
| Wolfers → van de Velde, 3 hops | Wolfers → *Belgium* → *Belgium* → van de Velde (citizenship). Meaningless, and it reuses a node. 1.1 s |
| Wolfers → Horta, 2 hops | HTTP **502** |
| Neighbours of Wolfers / van de Velde | 594 / 220 rows, 0.4–0.5 s |
| Neighbours of Art Nouveau | **Timeout** (>5 s) |
| Neighbours of Belgium | ≥ 20,000 rows (hit the limit) |

**Conclusion:**
- Generic properties (citizenship, country, instance of) create trivial routes.
- Wikidata hubs are far too large for BFS.
- Error handling must cover 5xx responses, not only timeouts.

## 6. Wikidata, hand-picked whitelist (superseded)

**Script:** [`spikes/wd2.mjs`](spikes/wd2.mjs)

**Method:** The same chain queries, limited to 19 "design-related" properties chosen by hand (movement, student of, educated at, employer, exhibited creator, …), with all path nodes required to be distinct.

**Results:**

| Pair | Result | Time |
|---|---|---|
| Wolfers → van de Velde | 2 hops via Art Nouveau | 0.6 s |
| Wolfers → Horta | 2 hops via Royal Academy of Fine Arts of Brussels | 2.4 s |
| van de Velde → Le Corbusier | 3 hops via Art Nouveau → an Italian art-history curriculum | 4.0 s |
| Wolfers → Van Gogh | timeout at 2, 3 and 4 hops | — |

**Conclusion:** This was faster and more meaningful. However, the property list was an arbitrary editorial choice, which **weakens the comparison with DMG**: the routes reflect what we picked, not what the data says. It was replaced by the approach in sections 8–9.

## 7. Wikidata, blacklist ("open mode")

**Script:** [`spikes/wd3.mjs`](spikes/wd3.mjs)

**Method:** Allow every property except about 20 bookkeeping or trivial ones (instance of, subclass of, citizenship, country, language, …).

**Results:**

| Pair | Result | Time |
|---|---|---|
| Wolfers → van de Velde | **timeout** at 2 and 3 hops | 5 s |
| Wolfers → Horta | timeout at 2 hops; a 3-hop route through a collection property | 1.4 s |
| van de Velde → Le Corbusier | "both are **painters**" (occupation) | 0.7 s |
| Wolfers → Van Gogh | "both linked to **Brussels**" (birthplace / work location) | 0.2 s |

**Conclusion:** Opening up the properties makes results **slower and less interesting**. The cheapest route is almost always a trivial shared fact. This mode is still useful as an optional "open" contrast in the UI, where it genuinely triggers the 5 s timeout warning (goal 2).

## 8. Wikidata, mirroring the DMG model

**Scripts:** [`spikes/wd4.mjs`](spikes/wd4.mjs) (single query), [`spikes/wd5.mjs`](spikes/wd5.mjs) and [`spikes/wd6.mjs`](spikes/wd6.mjs) (meet in the middle)

**Idea:** Instead of choosing "interesting" properties, use **the same five relationship types as DMG**, mapped to their Wikidata equivalents. Both sources then answer the same question with the same kinds of relationship, so differences in the routes come from the data, not from our choices.

| DMG hop | Wikidata properties |
|---|---|
| maker | P170 creator, P84 architect, P287 designed by |
| material | P186 made from material |
| technique | P2079 fabrication method |
| objectType | P31 instance of (on works; the "human" class Q5 is blocked as a node) |
| place | P1071 location of creation |

**Results, single query per path length** (`wd4.mjs`): no route found for any pair. 2 and 3 hops returned nothing, and 4 hops timed out or got HTTP 429. Between two makers, this model needs 4 hops (maker → work → material → work → maker), which is too heavy for one query.

**Results, meet in the middle** (`wd5.mjs`, `wd6.mjs`):
1. One *side query* per endpoint: maker → their Wikidata works → those works' material/technique/type/place.
2. Intersect the two sides in code. That's 2 queries plus 1 for labels.

| Side query | WDQS (official) | QLever |
|---|---|---|
| Wolfers | 2.0 s (an earlier run: timeout) | 1.1 s |
| van de Velde | 0.2 s | 0.5 s |
| Horta | HTTP **429** | 0.4 s |
| Le Corbusier | 1.2 s (an earlier run: HTTP **502**) | 0.5 s |
| Van Gogh | 0.5 s | 0.5 s |

Every pair found a route. Examples:
- Wolfers → (work) → **mahogany** ← *desk of Leopold III* → van de Velde
- van de Velde → *Woman at the Window* → **oil paint** ← *The Fortune Teller* → Le Corbusier

Ranking shared hubs by how often they occur *within these two makers' works* sometimes put "work of art" first. Ranking needs a global measure of rarity (see open issues).

**Conclusion:**
- The mirrored model gives meaningful routes **when queried as two small side queries plus an intersection in code**, never as one long query.
- QLever (same Wikidata data, run by the University of Freiburg) was consistently fast and error-free. The official endpoint was not.

## 9. Routes between works of art (not makers)

The goal of the project is to connect **two DMG works of art**. Makers, materials and so on are nodes along the route, never its endpoints. Sections 4–8 used makers as endpoints, so this was re-tested.

### 9a. DMG, work → work

**Script:** [`spikes/works.mjs`](spikes/works.mjs). This is the same BFS as section 4, starting from two object IDs.

| From → To | Hops | Time | Queries | Route |
|---|---|---|---|---|
| *Coupe Monnaie du Pape* (Wolfers) → *Zetel uit Villa Hohenhof* (van de Velde) | 4 | 512 ms | 4 | → emailleren → *Lijster op lijsterbes* → metaal → |
| *Coupe Monnaie du Pape* → *Asters nr. 2* (Lalique) | 4 | 904 ms | 4 | → metaalbewerken → *Inktstel met narcissen* → Frankrijk → |
| *Zetel uit Villa Hohenhof* → *Vaas met ridderspoor* (Gallé) | 4 | 375 ms | 4 | → metaal → *Vaas met verzilverd montuur* → blazen (modelleren) → |

### 9b. Are DMG works in Wikidata?

**Scripts:** [`spikes/link.mjs`](spikes/link.mjs), [`spikes/link2.mjs`](spikes/link2.mjs), [`spikes/match.mjs`](spikes/match.mjs)

- DMG objects have **no direct Wikidata links**. The only Wikidata IRIs in the DMG graph point to the museum itself (`P50_has_current_keeper`, `P22_transferred_title_to` → Q1809071).
- Wikidata has only **69 items** in the DMG collection (P195 = Q1809071), with 131 inventory numbers (P217) in two formats (`2011-0026_00-11` and `2011/26`).
- Matching DMG inventory numbers (e.g. `1452_2-2`) against Wikidata: **21 of 5,786 objects (0.4%)**.
- Of Wolfers' works in Wikidata, 167 are in the Royal Museums of Art and History and only 10 in DMG.

**Conclusion:** Wikidata cannot be used as a separate graph of DMG works. Instead, it must be reached through the works' hubs.

### 9c. Entering Wikidata through makers

- 179 of 462 DMG makers have an `owl:sameAs` Wikidata QID (in graph `ldes/personen`; e.g. Wolfers → Q2057733). Those makers cover **2,848 of 5,734 works with a maker (≈ 50%)**.
- Full example (`works.mjs`): *Coupe Monnaie du Pape* → Wolfers ⇢ (Wolfers work) → **mahonie** ← *bureau van Leopold III* ⇢ van de Velde → *Zetel uit Villa Hohenhof*. During this run, WDQS returned **HTTP 429** and the QLever fallback answered.
- Lalique's and Gallé's works failed: their makers have no QID in the DMG data.
- (`works.mjs` also prints a coverage line that reports 0. That query was faulty; the correct numbers above came from a separate query.)

### 9d. Entering Wikidata through materials, techniques and types

**Script:** [`spikes/material.mjs`](spikes/material.mjs). Wikidata stores Getty AAT IDs (P1014), so DMG's AAT concepts map to QIDs (e.g. *zilver* AAT 300011029 = Q1090 *silver*).

**Coverage:**

| DMG hub type | Distinct AAT concepts mapped |
|---|---|
| material | 134 of 138 |
| technique | 54 of 65 |
| objectType | 331 of 430 |

Works with a maker QID: 2,848. With a mapped AAT hub: 5,222. **With either: 5,433 of 5,923 (91.7%).**

**Bridge query:** one query looks for a Wikidata work that has a hub from work A *and* a hub from work B (4 hops: work A → hubA ← Wikidata work → hubB ← work B).

| Pair | Result | Time |
|---|---|---|
| *Asters nr. 2* → *Vaas met ridderspoor* | none (hubs: persen/kom vs glasblazen/vaas) | 1.4 s |
| *Asters nr. 2* → *Zetel uit Villa Hohenhof* | 17 bridging works, e.g. → kom ← *Punchbowl Ch 56* → hout ← | 1.3 s |
| *Vaas met ridderspoor* → *Coupe Monnaie du Pape* | 50 bridging works, e.g. → vaas ← *Vase d'Entéména* → zilver ← | 3.0 s |

**Expanding outward from materials** (needed for longer routes): the side sizes were 2,044, 4,275 and 54,369 Wikidata works, and two side queries **timed out**.

**Conclusion:** Materials, techniques and types are good *entry points* and work well in a single bridge query. They are far too large to expand outward from. Only maker sides are small enough for that.

---

## Design decisions

1. **Endpoints of a route are always two DMG works.**
2. **DMG mode:** bidirectional BFS in server code over the five semantic hop types. Each step is one small SPARQL query (`VALUES` frontier + 5-way `UNION` of property paths), with a maximum of 6 semantic hops. Before expanding a level, a meet check asks only for links into the other side's nodes (implementation note 9). Object versions are collapsed to stable IDs; `projectcest.be` hubs are excluded. *(Sections 1, 3, 4, 9a.)*
3. **Wikidata mode:** the same two DMG works. The route passes through Wikidata via the works' mapped hubs: makers through `owl:sameAs`, AAT concepts through P1014, TGN places through P1667 (not yet tested). Only the five mirrored relationship types are used. Search order, stopping at the first hit:
   1. maker bridge → 4 hops;
   2. maker meet-in-the-middle (only when both works have a maker QID) → 6 hops;
   3. hub bridge (materials, techniques, types) → 4 hops;
   4. otherwise the UI says "geen route via Wikidata".

   Every Wikidata route passes through **at least one Wikidata work**. A hub that both works already share is the DMG route, so it is not an answer in Wikidata mode (implementation note 5).

   *(Sections 5–9.)*
4. **Wikidata endpoint:** `https://query.wikidata.org/sparql` by default. On HTTP 429 or 5xx, fall back to QLever (`https://qlever.dev/api/wikidata`; the old `qlever.cs.uni-freiburg.de` address now answers with a 308 redirect). Both are configurable through `runtimeConfig` / `.env`. A **timeout (>5 s) is not retried**: it shows the visual timeout warning from goal 2. The one exception is the label query that runs after a route was found (implementation note 7). Requests carry a generic `User-Agent` and are spaced out to avoid 429s. *(Sections 5, 8, 9c.)*
5. **No open or blacklist mode by default.** It may be offered as an explicit "open" contrast mode. *(Section 7.)*

## Implementation notes (5 December 2026, while building `/api/path`)

These findings came from running the real API (`server/utils/sparql/`) against the live endpoints. They changed two details of the design above.

**1. The AAT/TGN → Wikidata lookup moved out of the request.**
- Timing the same lookup query (8 AAT IDs and 2 TGN IDs) on `query.wikidata.org`:

  | Variant | Time |
  |---|---|
  | `UNION` + `GROUP BY` (uncached) | timed out (>5 s) |
  | AAT only | 3.0 s |
  | TGN only | 12.0 s |
  | `VALUES (?p ?id)` pairs | 6.0 s |
  | `UNION` + `GROUP BY` (repeat, cached) | 0.3 s |

- This is a fixed vocabulary alignment, not route finding, so it is now built once by `pnpm data:wikidata-map` (`scripts/build-wikidata-mapping.mjs`, with retries and fallback) into `server/data/getty-wikidata.json`.
- Result: 516 of 630 AAT concepts and 131 of 203 TGN places used by DMG are mapped. The build itself hit an HTTP 502 and an HTTP 429 and needed its retries.

**2. The bridge query was split, and places were removed from the expensive variant.**
- Bridge query timings (`docs/spikes/bridge.mjs`):

  | Pair | All hubs, WDQS | All hubs, QLever | Without places, WDQS | Without places, QLever |
  |---|---|---|---|---|
  | Coupe → Zetel | timeout (15 s) | 4.8 s | 9.8 s | HTTP 429 |
  | Coupe → Asters | 6.3 s | 1.5 s | 2.3 s | 0.6 s |
  | Vaas → Coupe | 5.5 s | 1.0 s | 2.7 s | 0.8 s |

- **Anchoring the bridge on a maker** (`docs/spikes/bridge2.mjs`: works *by* the maker that share any hub with the other work) took 0.6–4.1 s on WDQS and found a bridge for 3 of 5 pairs.
- New Wikidata search order:
  1. shared hub
  2. **maker bridge** (cheap)
  3. maker meet-in-the-middle (cheap)
  4. **hub bridge**: materials/techniques/types only, no places. This is the expensive last resort and the query most likely to trigger the timeout warning.

**3. End-to-end results via the API** (official endpoint, QLever fallback on 429/5xx):

| Pair | Result |
|---|---|
| *Coupe Monnaie du Pape* → *Zetel uit Villa Hohenhof* | maker bridge: → zilver ← *Spaardoos* → van de Velde →, 5.4 s total |
| *Coupe Monnaie du Pape* → *Asters nr. 2* | maker bridge: → Wolfers ← *Kom Raisins met dienlepel* → kom →, 1.7 s (one query answered by QLever) |
| *Zetel uit Villa Hohenhof* → *Vaas met ridderspoor* | timeout warning (hub bridge) |
| *Asters nr. 2* → *Vaas met ridderspoor* | "no route" (no maker QIDs; hub bridge empty) |
| *Vaas met ridderspoor* → *Coupe Monnaie du Pape* | timeout warning; the same maker-bridge query took 0.9–3.4 s in earlier runs |

The official endpoint's response times varied by a factor of 3–10 between runs for identical queries. QLever was consistently faster (see section 8). The endpoint is configurable (`NUXT_SPARQL_WIKIDATA_ENDPOINT`) if the official one is too slow during a demo.

**4. Client fix:** the 5 s timeout must cover reading the response body as well as waiting for headers. A timeout while downloading the body surfaced as a generic error until `server/utils/sparql/client.ts` handled it.

**5. A shared hub is not a Wikidata route.**
- *Vaas met landschap* (Cristallerie Gallé) → *Alterego nr. 212* (onbekend / Alterego) returned the 2-hop shared-hub route *→ vaas (Q191851) ←* in Wikidata mode. That is exactly the DMG route, and **no Wikidata query was sent**, so the toggle (goal 3) compared nothing.
- What these two works offer Wikidata:

  | Hub type | Vaas met landschap | Alterego nr. 212 |
  |---|---|---|
  | Maker | Cristallerie Gallé: no `owl:sameAs` | "onbekend": only a ULAN IRI (500471379), no QID; Alterego: none |
  | Technique | etsen, blazen: no P1014 match | none |
  | Place | Nancy (Q40898) | Amsterdam (Q727), Tsjechië (Q213) |
  | Object type | vaas (shared) | vaas (shared) |

- A place bridge was tested as well: Wikidata has only **6 works** with P1071 = Nancy, and **no vases** with P1071 in Nancy, Amsterdam or Tsjechië (0.7 s). Not worth an extra strategy.
- Across DMG, 181 of 462 makers have a Wikidata QID. Another 10 have only a ULAN link.
- **Decision:** the shared-hub strategy was removed. Shared hubs can still be one end of a bridge (a Wikidata vase by a maker of one side is a valid route), but a route must pass through a Wikidata work. When none is found, the API returns `noWikidataRoute` (HTTP 404) with the shared hubs and the strategies that ran. The UI explains this and offers a "Toon DMG-route" button. Strategies that cannot produce a pair of different hubs are skipped without a query, so this pair now fails in about 0.5 s with zero Wikidata queries.
- The route cache key got a version prefix (`v2-`), so shared-hub routes cached under the old rules are not served.

**6. stad.gent breaks off large responses, and "onbekend" is not a maker.**
- *Vismes 207 Moderne* (Wolfers Frères) → *Alterego nr. 212* returned HTTP 502 in DMG mode every time, after ~5.3 s.
- Cause: the search expanded the maker **"onbekend"** (`agent/530000494`), the "maker" of **1,338 works**. Its neighbour query returns ~217 KB of JSON, and stad.gent stopped sending it after ~5.3 s (`UND_ERR_RES_CONTENT_LENGTH_MISMATCH` in Node, exit code 18 "partial file" in curl over HTTP/1.1 too, with or without compression). The 502 came from our code: the broken-off response surfaced as a generic error without a retry.
- The cut-offs are **random but grow with the response size** (same queries, repeated, ~1 s apart):

  | Response | Broken off |
  |---|---|
  | ~200–217 KB (old code, `LIMIT 10000`) | 9 of 10 |
  | ~113 KB (500 rows) | 4 of 10 |
  | 45–67 KB (200–300 rows) | 0 of 25 |

  Earlier in the same session a 700-row (156 KB) answer worked repeatedly, so there is no fixed size limit. stad.gent's Varnish cache also returned occasional `503 Service Unavailable` HTML pages in ~0.1 s.
- **Changes:**
  - "onbekend" is excluded as a hub, like the `projectcest.be` field types. Sharing an unknown maker is not a semantic connection. It is the only placeholder among the makers with the most works (next: Stockmans, 759 works, a real maker).
  - Neighbour queries are paged: `ORDER BY ?from ?to ?hop LIMIT 250 OFFSET n` (~56 KB a page, ~0.1 s). The query limit per search went from 30 to 100.
  - DMG queries are retried twice (after 0.5 s and 1.5 s) on a 503 or a broken-off response. Wikidata treats a broken-off response like a 429/5xx: retry on QLever.
  - A broken-off response that still fails shows its own message ("Het antwoord van het SPARQL-eindpunt werd onderweg afgebroken").
- Result: *Vismes 207 Moderne* → metaalbewerken → *Vaas in montuur* → vaas → *Alterego nr. 212* in 1.4 s (9 queries). *Coupe* → *Zetel* and *Coupe* → *Asters nr. 2* still take 0.6–1.0 s.
- The route cache key went to `v3-`, so routes through "onbekend" are not served from the cache.

**7. Wikidata labels went missing, and the route was cached that way.**
- *Halfronde, donkerpaarse schaal* (Despret) → *Stoel '.03' in de oorspronkelijke kleur zwart* (Vitra) showed **Q106768870** instead of *Persistent Bodies*. The item has an English label; the label query had failed (rate limit or timeout), the route fell back to QIDs as designed, and the cache then kept that route for 24 h.
- **Changes:**
  - The label query also tries QLever after a timeout. The route is already found at that point, so the timeout warning (goal 2) is not involved.
  - Labels fall back from `nl` to `en` to `mul` (Wikidata's language-independent default label) before the QID.
  - A route that still lacks labels gets `stats.labelsMissing`. The UI says so, and the cache does not store it (Nitro `validate`), so the next request tries again. Cache key `v4-`.
  - QLever moved to `https://qlever.dev/api/wikidata`. The old address answers with a 308 redirect, which `fetch` follows, but it costs an extra round trip.

**8. Predicate weight: per concrete link, not per relationship type** (Generative Art goal 2, 7 December 2026).
- The data has no weights, so we define one. Two candidates were measured on DMG:
  - **Per relationship type** (how common that kind of link is):

    | Type | Work–hub links | Different hubs |
    |---|---|---|
    | technique | 2,851 | 82 |
    | material | 3,976 | 198 |
    | place | 5,774 | 218 |
    | maker | 7,596 | 462 |
    | objectType | 8,070 | 527 |

    The rarest type is only ~2.8× rarer than the most common one: five line thicknesses that are hard to tell apart, and "zilver" would weigh the same as "metaal".
  - **Per concrete link** (how many works share that exact hub):

    | Works per hub | Hubs |
    |---|---|
    | 1 | 515 |
    | 2–5 | 465 |
    | 6–25 | 308 |
    | 26–100 | 138 |
    | 101–500 | 54 |
    | over 500 | 4 |

    For example metaal 464, vaas 361, hout 339, zilver 65 works.
- **Decision:** goal 2 allows "lijndikte of kleur", so both are used:
  - **Thickness = predicate weight of the concrete link**: `weight = log(N / n) / log(N)`, with N = all titled DMG works (5,923) and n = the works that share the step's hub. 1 = a hub of one single work; metaal ≈ 0.29, vaas ≈ 0.33, aluminium (100 works) ≈ 0.47.
  - **Colour = relationship type** (maker, material, technique, object type, place), with a legend on the canvas.
- Computed on the server for both sources (`server/utils/sparql/weights.ts`), with one extra DMG query per route (~0.4 s), and stored in the JSON-LD per step (`weight`, `hubWorks`). In Wikidata routes almost every hub is a DMG hub (with `sameAs`) and is counted in DMG. A hub that only exists on Wikidata (the middle of a maker meet-in-the-middle route) gets a fixed 0.5: counting its works on Wikidata (e.g. "staal": tens of thousands) is too slow.
- Routes found by the BFS tend to pass through common hubs, so weights in practice are mostly 0.3–0.5. The line thickness differs visibly, but not dramatically.

**9. The DMG search was slow: meet check, one row per node, CSV** (7 December 2026).
- The demo pair (*Halfronde, donkerpaarse schaal* → *Stoel '.03'*) took 5–15 s and 65–68 queries. Measured per BFS level (`docs/spikes/dmg-speed.mjs`):

  | Level | Frontier | Queries | Rows | Time |
  |---|---|---|---|---|
  | 0 (both sides) | 1 work each | 2 | 15 | 0.8 s |
  | 1 (both sides) | 5 and 8 hubs | 6 | 1,457 | 0.6 s |
  | 2 | 533 works | 16 | 3,495 | 2.7 s |
  | 3 | 362 hubs | 41 | 10,036 | 11.3 s |

- Every query costs ~0.22 s whatever its page size: Virtuoso evaluates and sorts the whole result again for each `OFFSET`. The number of queries is what counts. stad.gent does not compress its responses (no `Content-Encoding`).
- The last level fetched 10,036 rows only to find that one of them reaches a work the other side already had. Three changes:
  1. **Meet check** before expanding a level: a query with *both* sets in `VALUES` (this frontier × the other side's nodes of the right kind), `ORDER BY ?from ?to ?hop LIMIT 1`, nearest depth of the other side first. On the last level: 2 queries (0.3 s + 0.9 s) instead of 41 (`docs/spikes/dmg-meet.mjs`). Without `LIMIT 1` it returned 803 hits (~180 KB), which stad.gent broke off. When the check finds nothing and the search can't go deeper, the expansion is skipped altogether. Small work frontiers (≤ 20 works, one page) are expanded straight away.
  2. **One row per reached node** instead of one per edge: `GROUP BY ?to` with `MIN(CONCAT(STR(?from), " ", ?hop))`. That picks the same edge as the old `ORDER BY ?from ?to ?hop` version, so routes don't change. Level 2 went from 3,495 to 549 rows.
  3. **CSV instead of JSON** (`text/csv`): 24 KB instead of 51 KB per 250 rows. Pages went to **400 rows (~40 KB)**, inside the range that never broke off (note 6). CSV has no closing bracket, so the client rejects a body that doesn't end with a line break or has a row with the wrong number of fields, and retries it like any broken-off response.

  | Variant (whole demo search) | Queries | Time |
  |---|---|---|
  | JSON, 250 rows (old) | 65 | 15.3 s |
  | CSV, 600 rows | 31 | 7.2 s |
  | JSON, 250 rows, grouped | 32 | 7.0 s |

- **Result through the API**, six pairs that were cached with the old code, searched again (all found the **same route**; queries include labels, pages and weights):

  | Pair | Old | New |
  |---|---|---|
  | 530012988 → 530026811 | 64 queries, 13.0 s | 17 queries, 2.5 s |
  | 530012988 → 530018454 | 51 queries, 9.9 s | 16 queries, 2.7 s |
  | 530023014 → 530006029 | 73 queries, 5.8 s | 20 queries, 3.5 s |
  | 530014057 → 530006029 (demo) | 68 queries, 5.3 s | 18 queries, 2.8 s |
  | 530012988 → 530010972 | 29 queries, 4.4 s | 16 queries, 1.7 s |
  | 530012988 → 530007947 | 19 queries, 1.8 s | 9 queries, 0.6 s |

**10. Photos of the works** (7 December 2026).
- The stad.gent RDF links each work to a IIIF Presentation 2 manifest (`crm:P129i_is_subject_of` → `api.collectie.gent/iiif/presentation/v2/manifest/dmg:<nr>`); 6,006 works have one. That API was unusable from the server: one 504, then a manifest in 8.1 s, then HTTP 503 within 0.1 s on every request, with any `User-Agent`.
- DMG's own data API (`data.designmuseumgent.be/v2/id/object/<nr>`; v1 was retired on 2026-07-01) links a newer IIIF Presentation 3 manifest on **`beeldbank.stad.gent/iiif/dmg:<nr>`**, keyed by the inventory number we already look up for the museum's object page. It answered in ~0.6 s, and inventory numbers like `1999-0065` work too.
- **Rights are set per photo** (`rights` + `requiredStatement` on each canvas). For *Halfronde, donkerpaarse schaal* the first photo is `rightsstatements.org/vocab/InC` (in copyright) and the next four are CC0. *Stoel '.03'* is CC BY-NC-ND (rights holder Maarten Van Severen). The code takes the **first openly licensed photo** (CC0, PDM, CC BY, CC BY-SA) and only falls back to another one when there is none. License and credit are kept with the photo, shown under the canvas ("Fotocredits") and written to the JSON-LD as a `schema:ImageObject`. They matter again when artworks are shared (Solid, ActivityPub).
- Thumbnails: the manifest's `thm` size is 239 KB, so the code asks the IIIF Image service for `full/250,/0/default.jpg` (~5 KB, 0.6–1.5 s). Wikidata works use P18, turned into a 250 px thumbnail on `upload.wikimedia.org` (path from the MD5 of the file name; 250 px is a standard Wikimedia thumbnail size). Both image servers send `Access-Control-Allow-Origin: *`, so a canvas with photos can still be exported as PNG.
- Lookups are cached per work for a week (`server/utils/sparql/images.ts`), separately from the route cache. A failed lookup is not cached; "no photo" is. Cached routes get their photos without new route queries.

## How this relates to the project goals (Linked Data & SPARQL)

- **Goal 1** (*SPARQL property path query on DMG that computes the shortest path up to 6 hops and returns the intermediate nodes*): every expansion step is a SPARQL property-path query, and the route with all intermediate nodes is returned. The shortest-path search itself runs in server code across several queries, because section 3 shows that a single query cannot express routes longer than about 2 hops on this endpoint. This deviation is deliberate and documented here.
- **Goal 2** (*comparable query on Wikidata with a visual timeout warning after 5 s*): the mirrored model makes the query comparable. The tests show the 5 s limit is genuinely reached (sections 5–9), so the warning is a real feature, not a staged one.
- **Goal 3** (*toggle between DMG and Wikidata*): both modes take the same two DMG works as input, so the toggle compares like with like. For Wolfers → van de Velde, DMG connects them via *emailleren / metaal* and Wikidata via *mahonie*.
- **Goal 4** (*debug panel with the raw JSON-LD*): not covered by these tests. The routes will be serialised as JSON-LD by the API.

## Open issues

- **Ranking:** shared hubs should be ranked by global rarity (the planned *predicate weight* / inverse frequency), so generic hubs like "work of art" don't win.
- **TGN places → Wikidata** (P1667) is untested.
- **Rate limits:** both Wikidata endpoints returned 429 under bursts. The production code needs spacing and backoff.
- **Labels:** many Wikidata works have no Dutch label. Use `nl` and fall back to `en`.
