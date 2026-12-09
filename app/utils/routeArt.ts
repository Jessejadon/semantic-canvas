// The generative look of a route, as pure functions seeded by the route itself: the same route always makes
// the same piece. Kept free of p5 so it can be tested on its own.
import type { Route } from '#shared/types/route'

export interface Point { x: number, y: number }

/** FNV-1a */
export function hashString(text: string): number {
  let hash = 0x811C9DC5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Mulberry32, uniform in [0, 1) */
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

/** Direction matters: the same pair the other way round is another piece. */
export function routeSeed(route: Route): number {
  return hashString(`${route.source}|${route.nodes.map(node => node.id).join('|')}`)
}

export interface Thread {
  /** −1 to 1 across the bundle. */
  lane: number
  phase: number
  sway: number
  alpha: number
  width: number
}

export interface Particle {
  thread: number
  /** Position along the connection at time 0, 0–1. */
  phase: number
  /** Connections per second. */
  speed: number
  size: number
}

export interface BundleStyle {
  threads: Thread[]
  particles: Particle[]
}

/** Rarer link = more threads and particles. */
export const threadCount = (weight: number) => 3 + Math.round(9 * clamp01(weight))
export const particleCount = (weight: number) => 2 + Math.round(4 * clamp01(weight))

export function bundleStyle(random: () => number, weight: number): BundleStyle {
  const count = threadCount(weight)
  const threads = Array.from({ length: count }, (_, k) => ({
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
  reach: number
  /** Radians per second, either direction. */
  spin: number
}

/** Seeded by the work alone, so it looks the same in every route. */
export function glyphStyle(workId: string): GlyphStyle {
  const random = seededRandom(hashString(workId))
  return {
    petals: 5 + Math.floor(random() * 7),
    rotation: random() * Math.PI * 2,
    reach: 0.45 + random() * 0.35,
    spin: (random() < 0.5 ? -1 : 1) * (0.05 + random() * 0.1),
  }
}

/** A quadratic Bézier from a to b that passes through h halfway. */
export function curvePoints(a: Point, h: Point, b: Point, segments = 40): Point[] {
  const c = { x: 2 * h.x - (a.x + b.x) / 2, y: 2 * h.y - (a.y + b.y) / 2 }
  return Array.from({ length: segments + 1 }, (_, k) => {
    const t = k / segments
    const u = 1 - t
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }
  })
}

export function linePoints(a: Point, b: Point, segments = 20): Point[] {
  return Array.from({ length: segments + 1 }, (_, k) => ({ x: a.x + (b.x - a.x) * (k / segments), y: a.y + (b.y - a.y) * (k / segments) }))
}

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

/** Closed at both works, and at the hub when the connection is knotted there. */
export function bundleOpening(t: number, knotted: boolean): number {
  return knotted ? Math.abs(Math.sin(2 * Math.PI * t)) : Math.sin(Math.PI * t)
}

/** 3D noise in [0, 1], like p5's noise(). */
export type NoiseField = (x: number, y: number, z: number) => number

const waveField: NoiseField = (x, y, z) => 0.5 + 0.5 * Math.sin(z * 2 + y + x * 5)

/** Fraction of the bundle's half-width. */
const SWAY = 0.5

/** Noise x runs along the thread (smooth), y is its phase (threads move independently), z is time. */
export function threadPath(points: Point[], normals: Point[], thread: Thread, halfWidth: number, knotted: boolean, time: number, noise: NoiseField = waveField): Point[] {
  const last = Math.max(points.length - 1, 1)
  return points.map((point, k) => {
    const t = k / last
    const sway = (noise(t * 1.6, thread.phase * 3, time * thread.sway * 0.5) - 0.5) * 2 * SWAY
    const offset = (thread.lane + sway) * halfWidth * bundleOpening(t, knotted)
    return { x: point.x + normals[k]!.x * offset, y: point.y + normals[k]!.y * offset }
  })
}

/** For polylines whose points are evenly spaced in t. */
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
