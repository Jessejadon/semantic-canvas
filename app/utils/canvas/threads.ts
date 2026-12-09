import type p5 from 'p5'
import type { Route, RouteStep } from '#shared/types/route'
import type { ForceSimulation } from '~/utils/forceSimulation'
import { curvePoints, linePoints, normalsOf, pointAt, threadPath, type BundleStyle, type NoiseField, type Point } from '~/utils/routeArt'
import { HOP_COLOR } from '~/utils/routeStyle'
import { bundleHalfWidth, connectionWeight, connectionsOf, type Connection } from './layout'

export interface DrawnConnection extends Connection {
  points: Point[]
  normals: Point[]
  halfWidth: number
  bundle: BundleStyle
}

export interface FlowParticle extends Point {
  step: RouteStep
  size: number
}

export function withAlpha(p: p5 | p5.Graphics, hex: string, alpha: number) {
  const color = p.color(hex)
  color.setAlpha(Math.round(Math.min(Math.max(alpha, 0), 255)))
  return color
}

export function layoutConnections(route: Route, bundles: BundleStyle[], sim: ForceSimulation, unit: number): DrawnConnection[] {
  const at = (i: number) => ({ x: sim.nodes[i]!.x, y: sim.nodes[i]!.y })
  return connectionsOf(route).map((connection, i) => {
    const points = connection.hub === null
      ? linePoints(at(connection.from), at(connection.to))
      : curvePoints(at(connection.from), at(connection.hub), at(connection.to))
    return {
      ...connection,
      points,
      normals: normalsOf(points),
      halfWidth: bundleHalfWidth(connectionWeight(route, connection), unit),
      bundle: bundles[i]!,
    }
  })
}

export function threadPathsOf(connections: DrawnConnection[], time: number, noise: NoiseField): Point[][][] {
  return connections.map(connection => connection.bundle.threads.map(thread =>
    threadPath(connection.points, connection.normals, thread, connection.halfWidth, connection.hub !== null, time, noise)))
}

export function particlesOf(route: Route, connections: DrawnConnection[], paths: Point[][][], time: number, unit: number): FlowParticle[] {
  return connections.flatMap((connection, i) => connection.bundle.particles.map((particle) => {
    const t = (particle.phase + time * particle.speed) % 1
    const half = connection.steps.length === 2 && t > 0.5 ? 1 : 0
    return {
      ...pointAt(paths[i]![particle.thread]!, t),
      step: route.steps[connection.steps[half]!]!,
      size: particle.size * (unit / 18),
    }
  }))
}

/** Each half of a thread takes the style of its own step: woven on DMG, stippled through Wikidata. */
export function drawThreads(p: p5, route: Route, connections: DrawnConnection[], paths: Point[][][], hovered: number) {
  const context = p.drawingContext as CanvasRenderingContext2D
  p.noFill()
  p.strokeCap(p.ROUND)
  connections.forEach((connection, i) => {
    const boost = i === hovered
    connection.bundle.threads.forEach((thread, k) => {
      const path = paths[i]![k]!
      const middle = Math.floor(path.length / 2)
      const halves = connection.steps.length === 2 ? [path.slice(0, middle + 1), path.slice(middle)] : [path]
      halves.forEach((half, h) => {
        const step = route.steps[connection.steps[h]!]!
        const stippled = step.source === 'wikidata'
        p.stroke(withAlpha(p, HOP_COLOR[step.hop], 255 * Math.min(1, thread.alpha * (boost ? 1.5 : 1) * (stippled ? 1.3 : 1))))
        p.strokeWeight((thread.width + (boost ? 0.8 : 0)) * (stippled ? 1.6 : 1))
        context.setLineDash(stippled ? [0.1, 4 + thread.width * 2] : [])
        p.beginShape()
        for (const point of half) p.vertex(point.x, point.y)
        p.endShape()
      })
    })
  })
  context.setLineDash([])
}

export function drawParticles(p: p5, particles: FlowParticle[]) {
  p.noStroke()
  for (const { x, y, size, step } of particles) {
    const color = HOP_COLOR[step.hop]
    p.fill(withAlpha(p, color, 50))
    p.circle(x, y, size * 2.6)
    p.fill(color)
    if (step.source === 'wikidata') p.square(x - size / 2, y - size / 2, size)
    else p.circle(x, y, size)
  }
}

/** Fades a little every frame. Faint leftovers never reach zero in 8-bit alpha, so every 20th frame fades harder. */
export function paintTrails(p: p5, trails: p5.Graphics, particles: FlowParticle[]) {
  trails.erase(p.frameCount % 20 === 0 ? 80 : 18, 0)
  trails.rect(0, 0, trails.width, trails.height)
  trails.noErase()
  trails.noStroke()
  for (const { x, y, size, step } of particles) {
    trails.fill(withAlpha(trails, HOP_COLOR[step.hop], 140))
    trails.circle(x, y, size * 0.9)
  }
  p.image(trails, 0, 0)
}
