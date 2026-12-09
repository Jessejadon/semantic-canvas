// Springs along the route, repulsion between all nodes, and two forces set by the degrees of separation:
// gravity towards the centre and the distance between the two works. Semi-implicit Euler with damping.

export interface SimNode {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  pinned: boolean
}

export interface SimLink {
  source: number
  target: number
  /** Predicate weight 0–1: rarer link = higher = shorter spring. */
  weight: number
}

export interface SimParams {
  hops: number
  width: number
  height: number
  /** Angle of the axis between the two works, in radians. */
  tilt?: number
  /** Smallest distance (px) between a node's centre and the edge. */
  margin?: number
}

const BASE_GRAVITY = 0.02
const SPRING_STIFFNESS = 0.03
const ANCHOR_STIFFNESS = 0.02
const REPULSION = 0.1
const DAMPING = 0.75
const MAX_SPEED_FACTOR = 0.04
const MARGIN_FACTOR = 0.06
/** Average speed (px per tick) below which the simulation sleeps. */
const REST_SPEED = 0.02

export function gravityForHops(hops: number): number {
  return BASE_GRAVITY * 2 / Math.max(hops, 1)
}

/** The distance between the two works, as a fraction of the canvas width. */
export function separationForHops(hops: number): number {
  return Math.min(0.86, 0.2 + 0.11 * Math.max(hops, 1))
}

export function restLength(weight: number, size: number): number {
  return size * 0.28 * (1.15 - 0.3 * Math.min(Math.max(weight, 0), 1))
}

export class ForceSimulation {
  nodes: SimNode[]
  links: SimLink[]
  params: SimParams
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

  /** Where the start or end work is pulled to, on the tilted axis through the centre. */
  anchor(end: 'start' | 'end'): { x: number, y: number } {
    const { width, height, hops, tilt = 0 } = this.params
    const half = ((separationForHops(hops) * width) / 2) * (end === 'start' ? -1 : 1)
    return { x: width / 2 + half * Math.cos(tilt), y: height / 2 + half * Math.sin(tilt) }
  }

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

  /** Run until still, for when there is no animation. */
  settle(maxTicks = 2000) {
    for (let i = 0; i < maxTicks && this.tick(); i++);
  }

  /** Returns false while asleep. */
  tick(): boolean {
    if (this.asleep) return false
    const { width, height } = this.params
    const size = Math.min(width, height)
    const fx = Array.from({ length: this.nodes.length }, () => 0)
    const fy = Array.from({ length: this.nodes.length }, () => 0)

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

    // At most 7 nodes, so every pair is cheap.
    const repulsion = REPULSION * size * size
    for (let i = 0; i < this.nodes.length; i++) {
      for (let j = i + 1; j < this.nodes.length; j++) {
        const a = this.nodes[i]!
        const b = this.nodes[j]!
        let dx = b.x - a.x
        let dy = b.y - a.y
        let distanceSquared = dx * dx + dy * dy
        if (distanceSquared < 1) {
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

    const gravity = this.gravity
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i]!
      fx[i]! += gravity * (width / 2 - node.x)
      fy[i]! += gravity * (height / 2 - node.y)
    }

    const last = this.nodes.length - 1
    if (last > 0) {
      for (const [i, anchor] of [[0, this.anchor('start')], [last, this.anchor('end')]] as const) {
        const node = this.nodes[i]!
        fx[i]! += ANCHOR_STIFFNESS * (anchor.x - node.x)
        fy[i]! += ANCHOR_STIFFNESS * (anchor.y - node.y)
      }
    }

    const maxSpeed = size * MAX_SPEED_FACTOR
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
