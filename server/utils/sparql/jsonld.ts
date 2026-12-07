// Serialise a Route as a JSON-LD document. This is the "dataset" that the canvas visualises,
// that the debug panel shows raw (goal 4), and that will later be stored in Solid and shared via ActivityPub.
import type { Route, NodeKind } from '#shared/types/route'

const TYPE_OF_KIND: Record<NodeKind, string> = {
  work: 'Work',
  agent: 'Agent',
  concept: 'Concept',
  place: 'Place',
}

export function routeToJsonLd(route: Route, siteUrl: string) {
  const base = siteUrl.replace(/\/$/, '')
  return {
    '@context': {
      '@vocab': `${base}/ns#`,
      'rdfs': 'http://www.w3.org/2000/01/rdf-schema#',
      'owl': 'http://www.w3.org/2002/07/owl#',
      'xsd': 'http://www.w3.org/2001/XMLSchema#',
      'label': 'rdfs:label',
      'foaf': 'http://xmlns.com/foaf/0.1/',
      'schema': 'https://schema.org/',
      'image': { '@id': 'schema:image' },
      'license': { '@id': 'schema:license', '@type': '@id' },
      'creditText': 'schema:creditText',
      'sameAs': { '@id': 'owl:sameAs', '@type': '@id' },
      'page': { '@id': 'foaf:page', '@type': '@id' },
      'start': { '@type': '@id' },
      'end': { '@type': '@id' },
      'from': { '@type': '@id' },
      'to': { '@type': '@id' },
      'nodes': { '@container': '@list' },
      'steps': { '@container': '@list' },
      'endpoint': { '@type': '@id', '@container': '@set' },
      'hops': { '@type': 'xsd:integer' },
      'position': { '@type': 'xsd:integer' },
      'weight': { '@type': 'xsd:decimal' },
      'hubWorks': { '@type': 'xsd:integer' },
      'queries': { '@type': 'xsd:integer' },
      'durationMs': { '@type': 'xsd:integer' },
      'computedAt': { '@type': 'xsd:dateTime' },
      'cached': { '@type': 'xsd:boolean' },
    },
    '@type': 'SemanticRoute',
    'source': route.source,
    'start': route.nodes[0]?.id,
    'end': route.nodes.at(-1)?.id,
    'hops': route.hops,
    'strategy': route.stats.strategy,
    'queries': route.stats.queries,
    'durationMs': route.stats.durationMs,
    'endpoint': route.stats.endpoints,
    'computedAt': route.stats.computedAt,
    'cached': route.stats.cached,
    'nodes': route.nodes.map(node => ({
      '@id': node.id,
      '@type': TYPE_OF_KIND[node.kind],
      'label': node.label,
      'source': node.source,
      ...(node.sameAs ? { sameAs: node.sameAs } : {}),
      ...(node.page ? { page: node.page } : {}),
      ...(node.image
        ? {
            image: {
              '@id': node.image.src,
              '@type': 'schema:ImageObject',
              ...(node.image.license ? { license: node.image.license } : {}),
              ...(node.image.credit ? { creditText: node.image.credit } : {}),
            },
          }
        : {}),
    })),
    'steps': route.steps.map((step, i) => ({
      '@type': 'RouteStep',
      'position': i + 1,
      'from': step.from,
      'to': step.to,
      'hop': step.hop,
      'property': step.property,
      'source': step.source,
      ...(step.weight !== undefined ? { weight: step.weight } : {}),
      ...(step.hubWorks !== undefined ? { hubWorks: step.hubWorks } : {}),
    })),
  }
}

export type RouteJsonLd = ReturnType<typeof routeToJsonLd>
