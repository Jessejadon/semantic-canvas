// Hand-written force simulation for the semantic canvas (Interactive Generative Art, goal 3).
// No p5 and no physics library: plain vectors, so the maths is visible and testable on its own.
//
// Forces per tick:
// - springs along the route: Hooke's law towards a rest length; a heavier (rarer) link is a shorter spring
// - repulsion between every pair of nodes (inverse square), so the route does not fold onto itself
// - the degrees of separation (hops) set two variables, so distance on the canvas mirrors semantic distance:
//   - gravity towards the centre = BASE_GRAVITY × 2 / hops: a 2-hop route (two works sharing a hub) is
//     pulled tightly together, a 6-hop route gets a third of that pull and drifts apart
//   - the separation of the two works: start and end are pulled towards anchors on either side of the
//     centre, separationForHops(hops) × width apart (2 hops: 42% of the width, 6 hops: 86%), on an axis
//     tilted by `tilt` (seeded per route by the canvas, so not every route lies flat; the distance stays)
// Integration: semi-implicit Euler with damping; the simulation sleeps once it is (almost) still.

export interface SimNode {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  /** Pinned nodes are not moved by forces (used for dragging, goal 4). */
  pinned: boolean
}

export interface SimLink {
  source: number
  target: number
  /** Predicate weight 0–1 (rarer link = higher). */
  weight: number
}

export interface SimParams {
  /** Degrees of separation: the number of hops in the route. */
  hops: number
  width: number
  height: number
  /** Angle of the axis between the two works, in radians (0 = horizontal). Keep within ±0.3. */
  tilt?: number
  /** Smallest distance (px) between a node's centre and the edge; at least MARGIN_FACTOR of the canvas size. */
  margin?: number
}

const BASE_GRAVITY = 0.02
const SPRING_STIFFNESS = 0.03
const ANCHOR_STIFFNESS = 0.02
const REPULSION = 0.1
const DAMPING = 0.75
const MAX_SPEED_FACTOR = 0.04
const MARGIN_FACTOR = 0.06
/** Below this average speed (px per tick) the simulation sleeps until something wakes it. */
const REST_SPEED = 0.02

/** Goal 3: the gravity variable as a function of the degrees of separation. */
export function gravityForHops(hops: number): number {
  return BASE_GRAVITY * 2 / Math.max(hops, 1)
}

/** Goal 3: the distance between the two works, as a fraction of the canvas width. */
export function separationForHops(hops: number): number {
  return Math.min(0.86, 0.2 + 0.11 * Math.max(hops, 1))
}

/** Rest length of a spring: a fraction of the canvas, shorter for heavier links. */
export function restLength(weight: number, size: number): number {
  return size * 0.28 * (1.15 - 0.3 * Math.min(Math.max(weight, 0), 1))
}

export class ForceSimulation {
  nodes: SimNode[]
  links: SimLink[]
  params: SimParams
  /** True once the nodes have come to rest; any change calls wake(). */
  asleep = false

  constructor(nodes: SimNode[], links: SimLink[], params: SimParams) {
    this.nodes = nodes
    this.links = links
    this.params = params
  }

  get gravity(): number {
    return gravityForHops(this.params.hops)
  }

  wake() {
    this.asleep = false
  }

  /** Where the start or end work is pulled to: separationForHops apart, on the tilted axis through the centre. */
  anchor(end: 'start' | 'end'): { x: number, y: number } {
    const { width, height, hops, tilt = 0 } = this.params
    const half = ((separationForHops(hops) * width) / 2) * (end === 'start' ? -1 : 1)
    return { x: width / 2 + half * Math.cos(tilt), y: height / 2 + half * Math.sin(tilt) }
  }

  /** Keep the picture when the canvas changes size: scale every position along. */
  resize(width: number, height: number) {
    const sx = width / (this.params.width || width)
    const sy = height / (this.params.height || height)
    for (const node of this.nodes) {
      node.x *= sx
      node.y *= sy
    }
    this.params = { ...this.params, width, height }
    this.wake()
  }

  /** One tick. Returns false while asleep, so the caller can skip work. */
  tick(): boolean {
    if (this.asleep) return false
    const { width, height } = this.params
    const size = Math.min(width, height)
    const fx = Array.from({ length: this.nodes.length }, () => 0)
    const fy = Array.from({ length: this.nodes.length }, () => 0)

    // Springs along the route.
    for (const link of this.links) {
      const a = this.nodes[link.source]!
      const b = this.nodes[link.target]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy) || 0.01
      const force = SPRING_STIFFNESS * (distance - restLength(link.weight, size))
      const ux = dx / distance
      const uy = dy / distance
      fx[link.source]! += force * ux
      fy[link.source]! += force * uy
      fx[link.target]! -= force * ux
      fy[link.target]! -= force * uy
    }

    // Repulsion between every pair (n ≤ 7, so O(n²) is nothing).
    const repulsion = REPULSION * size * size
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        const a = this.nodes[i]!
        const b = this.nodes[j]!
        let dx = b.x - a.x
        let dy = b.y - a.y
        let distanceSquared = dx * dx + dy * dy
        if (distanceSquared < 1) {
          // Two nodes on the same spot: push them apart in a fixed direction.
          dx = 1
          dy = 0
          distanceSquared = 1
        }
        const distance = Math.sqrt(distanceSquared)
        const force = Math.min(repulsion / distanceSquared, size * 0.05)
        fx[i]! -= force * dx / distance
        fy[i]! -= force * dy / distance
        fx[j]! += force * dx / distance
        fy[j]! += force * dy / distance
      }
    }

    // Gravity towards the centre (goal 3: weaker for more degrees of separation).
    const gravity = this.gravity
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i]!
      fx[i]! += gravity * (width / 2 - node.x)
      fy[i]! += gravity * (height / 2 - node.y)
    }

    // The two works pulled apart, further for more degrees of separation (goal 3).
    const last = this.nodes.length - 1
    if (last > 0) {
      for (const [i, anchor] of [[0, this.anchor('start')], [last, this.anchor('end')]] as const) {
        const node = this.nodes[i]!
        fx[i]! += ANCHOR_STIFFNESS * (anchor.x - node.x)
        fy[i]! += ANCHOR_STIFFNESS * (anchor.y - node.y)
      }
    }

    // Integrate, damp, cap the speed and keep everything on the canvas.
    const maxSpeed = size * MAX_SPEED_FACTOR
    // Never more than a third of the canvas, so there is always room left in the middle.
    const margin = Math.min(Math.max(size * MARGIN_FACTOR, this.params.margin ?? 0), size / 3)
    let totalSpeed = 0
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i]!
      if (node.pinned) {
        node.vx = 0
        node.vy = 0
        continue
      }
      node.vx = (node.vx + fx[i]!) * DAMPING
      node.vy = (node.vy + fy[i]!) * DAMPING
      const speed = Math.hypot(node.vx, node.vy)
      if (speed > maxSpeed) {
        node.vx *= maxSpeed / speed
        node.vy *= maxSpeed / speed
      }
      node.x = Math.min(Math.max(node.x + node.vx, margin), width - margin)
      node.y = Math.min(Math.max(node.y + node.vy, margin), height - margin)
      totalSpeed += Math.hypot(node.vx, node.vy)
    }

    if (totalSpeed / Math.max(this.nodes.length, 1) < REST_SPEED) this.asleep = true
    return true
  }
}
