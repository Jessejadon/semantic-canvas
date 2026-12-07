// The generative layer of the semantic canvas: everything that makes a route look like a piece, not a diagram.
// Pure functions, no p5: the canvas component only draws what these return.
//
// - Seeded: the random choices (thread spread, phases, glyph shapes) come from a generator seeded with the route
//   itself (its source and node IRIs). The same route always makes the same piece; another route another one.
// - Thread bundles: a connection is a bundle of thin threads instead of one line. A rarer (heavier) link gets
//   more threads and a wider bundle, so the predicate weight still reads as "thicker" (goal 2). The threads pinch
//   together at the works and at the hub knot, and bulge in between. They sway on Perlin noise (p5's noise(),
//   passed in by the canvas), so the motion is organic rather than a regular wave.
// - Particles: small lights flow along the threads from the start work towards the end work, the direction of
//   the route. Heavier links carry more of them.
// - Work glyphs: every work is a rosette whose petal count and rotation come from its own IRI, coloured with the
//   relationship types that touch it.
import type { Route } from '#shared/types/route'

export interface Point { x: number, y: number }

/** FNV-1a: a small, stable string hash (the same IRI always gives the same number). */
export function hashString(text: string): number {
  let hash = 0x811C9DC5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Mulberry32: a tiny seeded random generator, uniform in [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The seed of a route: its source and its nodes, in order (the same pair in another direction is another piece). */
export function routeSeed(route: Route): number {
  return hashString(`${route.source}|${route.nodes.map(node => node.id).join('|')}`)
}

export interface Thread {
  /** Where the thread runs in the bundle, −1 to 1 (multiplied by the bundle's half-width). */
  lane: number
  /** Phase (also where the thread reads the noise field) and speed of its slow sway. */
  phase: number
  sway: number
  /** Opacity 0–1 and stroke width in px. */
  alpha: number
  width: number
}

export interface Particle {
  /** Which thread it rides on. */
  thread: number
  /** Position along the connection at time 0 (0–1) and speed in connections per second. */
  phase: number
  speed: number
  size: number
}

export interface BundleStyle {
  threads: Thread[]
  particles: Particle[]
}

/** Threads per connection: 3 for the most common links, up to 12 for a link only a few works share. */
export const threadCount = (weight: number) => 3 + Math.round(9 * clamp01(weight))
/** Particles per connection: 2 to 6, also growing with the weight. */
export const particleCount = (weight: number) => 2 + Math.round(4 * clamp01(weight))

/** The seeded look of one connection's bundle. */
export function bundleStyle(random: () => number, weight: number): BundleStyle {
  const count = threadCount(weight)
  const threads = Array.from({ length: count }, (_, k) => ({
    // Spread evenly over the bundle, with a little jitter so it doesn't look ruled.
    lane: count === 1 ? 0 : -1 + (2 * k) / (count - 1) + (random() - 0.5) * 0.25,
    phase: random() * Math.PI * 2,
    sway: 0.3 + random() * 0.5,
    alpha: 0.35 + random() * 0.45,
    width: 0.6 + random() * 1.1,
  }))
  const particles = Array.from({ length: particleCount(weight) }, () => ({
    thread: Math.floor(random() * count),
    phase: random(),
    speed: 0.05 + random() * 0.06,
    size: 3.5 + random() * 2.5,
  }))
  return { threads, particles }
}

export interface GlyphStyle {
  petals: number
  rotation: number
  /** Petal length relative to the work's radius. */
  reach: number
  /** Direction (+1 / −1) and speed of its slow turn, in radians per second. */
  spin: number
}

/** A work's rosette, seeded by its own IRI: the same work looks the same in every route it appears in. */
export function glyphStyle(workId: string): GlyphStyle {
  const random = seededRandom(hashString(workId))
  return {
    petals: 5 + Math.floor(random() * 7),
    rotation: random() * Math.PI * 2,
    reach: 0.45 + random() * 0.35,
    spin: (random() < 0.5 ? -1 : 1) * (0.05 + random() * 0.1),
  }
}

/** Points along the curve from a to b through h: a quadratic Bézier whose control point puts h exactly halfway. */
export function curvePoints(a: Point, h: Point, b: Point, segments = 40): Point[] {
  const c = { x: 2 * h.x - (a.x + b.x) / 2, y: 2 * h.y - (a.y + b.y) / 2 }
  return Array.from({ length: segments + 1 }, (_, k) => {
    const t = k / segments
    const u = 1 - t
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }
  })
}

/** Points along the straight line from a to b (a step that is not part of a work–hub–work connection). */
export function linePoints(a: Point, b: Point, segments = 20): Point[] {
  return Array.from({ length: segments + 1 }, (_, k) => ({ x: a.x + (b.x - a.x) * (k / segments), y: a.y + (b.y - a.y) * (k / segments) }))
}

/** Unit normals of a polyline (perpendicular to the direction at each point). */
export function normalsOf(points: Point[]): Point[] {
  return points.map((_, k) => {
    const before = points[Math.max(k - 1, 0)]!
    const after = points[Math.min(k + 1, points.length - 1)]!
    const dx = after.x - before.x
    const dy = after.y - before.y
    const length = Math.hypot(dx, dy) || 1
    return { x: -dy / length, y: dx / length }
  })
}

/**
 * How far the bundle opens at position t (0–1): closed at both works, and at the hub knot as well when the
 * connection has one, so the threads look tied there.
 */
export function bundleOpening(t: number, knotted: boolean): number {
  return knotted ? Math.abs(Math.sin(2 * Math.PI * t)) : Math.sin(Math.PI * t)
}

/** 3D noise in [0, 1], like p5's noise(x, y, z). */
export type NoiseField = (x: number, y: number, z: number) => number

/** Without p5 (e.g. in tests): a regular wave with the same range as the noise. */
const waveField: NoiseField = (x, y, z) => 0.5 + 0.5 * Math.sin(z * 2 + y + x * 5)

/** How far a thread may sway off its lane, as a fraction of the bundle's half-width. */
const SWAY = 0.5

/**
 * The path of one thread: the connection's centre line pushed sideways by the thread's lane, the bundle's
 * opening at that point and a slow sway. The sway reads a noise field: x runs along the thread (so the thread
 * stays smooth), y is the thread's own phase (so neighbouring threads move independently) and z is time.
 */
export function threadPath(points: Point[], normals: Point[], thread: Thread, halfWidth: number, knotted: boolean, time: number, noise: NoiseField = waveField): Point[] {
  const last = Math.max(points.length - 1, 1)
  return points.map((point, k) => {
    const t = k / last
    const sway = (noise(t * 1.6, thread.phase * 3, time * thread.sway * 0.5) - 0.5) * 2 * SWAY
    const offset = (thread.lane + sway) * halfWidth * bundleOpening(t, knotted)
    return { x: point.x + normals[k]!.x * offset, y: point.y + normals[k]!.y * offset }
  })
}

/** The point at position t (0–1) along a polyline whose points are evenly spaced in t. */
export function pointAt(points: Point[], t: number): Point {
  const scaled = clamp01(t) * (points.length - 1)
  const k = Math.min(Math.floor(scaled), points.length - 2)
  const f = scaled - k
  const a = points[k]!
  const b = points[k + 1] ?? a
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1)
}
