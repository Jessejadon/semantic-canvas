import type { NodePosition } from '#shared/types/artwork'
import type { Route, RouteNode } from '#shared/types/route'
import { ForceSimulation } from '~/utils/forceSimulation'
import { routeSeed, seededRandom, type Point } from '~/utils/routeArt'
import { stepWeight } from '~/utils/routeStyle'

const ASPECT = 0.55
const MIN_HEIGHT = 260
/** ~17°, so the works stay well inside the canvas. */
const MAX_TILT = 0.3

export function canvasSize(container: HTMLElement | null, fill: boolean): { width: number, height: number } {
  const width = Math.max(container?.clientWidth ?? 600, 200)
  if (fill) return { width, height: Math.max(MIN_HEIGHT, container?.clientHeight ?? MIN_HEIGHT) }
  return { width, height: Math.round(Math.max(MIN_HEIGHT, Math.min(width * ASPECT, window.innerHeight * 0.7))) }
}

export const unitOf = (width: number, height: number) => Math.max(8, Math.min(width, height) * 0.035)

export const radiusOf = (node: RouteNode, unit: number) =>
  (node.kind === 'work' ? (node.image ? 2.3 : 1.4) : 0.6) * unit

/** Rarer link = wider bundle. */
export const bundleHalfWidth = (weight: number, unit: number) => unit * (0.6 + 2.2 * weight)

/** One drawn connection: work → hub → work, or a lone step when the route doesn't alternate. */
export interface Connection {
  from: number
  hub: number | null
  to: number
  steps: number[]
}

export function connectionsOf(route: Route): Connection[] {
  const connections: Connection[] = []
  let i = 0
  while (i < route.steps.length) {
    const hub = route.nodes[i + 1]
    const pairsUp = route.nodes[i]?.kind === 'work' && hub && hub.kind !== 'work'
      && route.nodes[i + 2]?.kind === 'work' && route.steps[i + 1]
    if (pairsUp) {
      connections.push({ from: i, hub: i + 1, to: i + 2, steps: [i, i + 1] })
      i += 2
    }
    else {
      connections.push({ from: i, hub: null, to: i + 1, steps: [i] })
      i += 1
    }
  }
  return connections
}

export const connectionWeight = (route: Route, connection: Connection) =>
  Math.max(...connection.steps.map(s => stepWeight(route.steps[s])))

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

export function distanceToPolyline(point: Point, points: Point[]): number {
  let best = Infinity
  for (let k = 1; k < points.length; k++) best = Math.min(best, distanceToSegment(point, points[k - 1]!, points[k]!))
  return best
}

/**
 * A simulation whose start is seeded by the route: a tilted axis between the works, the hubs scattered beside it.
 * Nodes already on the canvas (e.g. both works after switching source) keep their place.
 */
export function createSimulation(route: Route, width: number, height: number, previous: ForceSimulation | null): ForceSimulation {
  // A stream of its own, so restyling the bundles never moves the layout.
  const random = seededRandom(routeSeed(route) ^ 0x5EED)
  const tilt = (random() * 2 - 1) * MAX_TILT
  const links = route.steps.map((step, i) => ({ source: i, target: i + 1, weight: stepWeight(step) }))
  const simulation = new ForceSimulation([], links, { hops: route.hops, width, height, tilt })
  const start = simulation.anchor('start')
  const end = simulation.anchor('end')
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1
  const normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length }

  const last = Math.max(route.nodes.length - 1, 1)
  const kept = new Map(previous?.nodes.map(node => [node.id, node]))
  simulation.nodes = route.nodes.map((node, i) => {
    const isEnd = i === 0 || i === last
    const along = i / last + (isEnd ? 0 : (random() - 0.5) * 0.15)
    const beside = isEnd ? 0 : (random() * 2 - 1) * 0.32 * height
    const old = kept.get(node.id)
    return {
      id: node.id,
      x: old?.x ?? start.x + (end.x - start.x) * along + normal.x * beside,
      y: old?.y ?? start.y + (end.y - start.y) * along + normal.y * beside,
      vx: 0,
      vy: 0,
      pinned: false,
    }
  })
  return simulation
}

/** Put the nodes where a saved composition has them and stop the physics. */
export function placeComposition(simulation: ForceSimulation, positions: NodePosition[], width: number, height: number) {
  const saved = new Map(positions.map(position => [position.id, position]))
  for (const node of simulation.nodes) {
    const position = saved.get(node.id)
    if (position) {
      node.x = position.x * width
      node.y = position.y * height
    }
    node.vx = 0
    node.vy = 0
    node.pinned = false
  }
  simulation.asleep = true
}

export function compositionOf(simulation: ForceSimulation, width: number, height: number): NodePosition[] {
  const clamp = (v: number) => Math.min(Math.max(v, 0), 1)
  return simulation.nodes.map(node => ({ id: node.id, x: clamp(node.x / width), y: clamp(node.y / height) }))
}
