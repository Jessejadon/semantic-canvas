import type p5 from 'p5'
import type { Ref, ShallowRef } from 'vue'
import type { NodePosition } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import type { ForceSimulation } from '~/utils/forceSimulation'
import { bundleStyle, routeSeed, seededRandom, type BundleStyle, type NoiseField } from '~/utils/routeArt'
import { HOP_LABEL, KIND_LABEL, SOURCE_LABEL } from '#shared/utils/labels'
import { HOP_COLOR, MUTED_COLOR, nodeColor, stepWeight, sharedByLabel } from '~/utils/routeStyle'
import { connectionWeight, connectionsOf, createSimulation, distanceToPolyline, placeComposition, radiusOf, unitOf } from './layout'
import { createNodePainter } from './nodes'
import { drawFooter, drawLegend, drawOverlayLabels, drawPhysicsInfo, TEXT_COLOR } from './text'
import { drawParticles, drawThreads, layoutConnections, paintTrails, particlesOf, threadPathsOf, type DrawnConnection } from './threads'
import type { CanvasHighlight, PanelHighlight } from './types'

const BACKGROUND = { dmg: '#141716', wikidata: '#12151d' }
/** A press and release closer than this is a click, not a drag. */
const CLICK_SLOP = 4

export interface SketchContext {
  route: () => Route
  /** A saved composition for the current route, if any. */
  composition: () => NodePosition[] | undefined
  size: () => { width: number, height: number }
  overlay: Ref<boolean>
  holding: Ref<boolean>
  /** The node picked with the keyboard, -1 for none. */
  selected: Ref<number>
  panelHighlight: Ref<PanelHighlight>
  canvasHighlight: ShallowRef<CanvasHighlight>
}

/** What the component reaches into from outside the draw loop. */
export interface SketchScene {
  simulation: ForceSimulation | null
  /** Draw the next frame for export: no hover state, the route as caption. */
  exporting: boolean
}

interface Hover {
  node: number
  connection: number
  /** The node under the mouse itself, not one highlighted from the side panel. */
  pointed: boolean
  /** The node is the keyboard selection. */
  keyed: boolean
}

export function createRouteSketch(ctx: SketchContext) {
  const scene: SketchScene = { simulation: null, exporting: false }

  function sketch(p: p5) {
    const painter = createNodePainter(p)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const swayNoise: NoiseField = (x, y, z) => p.noise(x, y, z)
    let builtFor: Route | null = null
    let bundles: BundleStyle[] = []
    let trails: p5.Graphics | undefined
    let time = 0
    let dragging = -1
    let dragVelocity = { x: 0, y: 0 }
    let pressedAt = { x: 0, y: 0 }

    const mouseOnCanvas = () => p.mouseX >= 0 && p.mouseX <= p.width && p.mouseY >= 0 && p.mouseY <= p.height

    function nodeAt(x: number, y: number): number {
      const unit = unitOf(p.width, p.height)
      let found = -1
      ctx.route().nodes.forEach((node, i) => {
        const simNode = scene.simulation?.nodes[i]
        if (simNode && p.dist(x, y, simNode.x, simNode.y) <= radiusOf(node, unit) + 4) found = i
      })
      return found
    }

    function build(route: Route) {
      const simulation = createSimulation(route, p.width, p.height, scene.simulation)
      const composition = ctx.composition()
      if (composition) placeComposition(simulation, composition, p.width, p.height)
      else if (reducedMotion) simulation.settle()
      scene.simulation = simulation
      ctx.holding.value = !!composition
      const random = seededRandom(routeSeed(route))
      bundles = connectionsOf(route).map(connection => bundleStyle(random, connectionWeight(route, connection)))
      p.noiseSeed(routeSeed(route))
      painter.loadPhotos(route)
      trails?.clear()
      dragging = -1
      ctx.selected.value = -1
      builtFor = route
    }

    function hoverOf(connections: DrawnConnection[]): Hover {
      if (scene.exporting) return { node: -1, connection: -1, pointed: false, keyed: false }
      const keyed = ctx.selected.value
      if (keyed >= 0 && dragging < 0) {
        const current = ctx.canvasHighlight.value
        if (current.nodes.join() !== String(keyed) || current.steps.length) ctx.canvasHighlight.value = { nodes: [keyed], steps: [] }
        return { node: keyed, connection: -1, pointed: false, keyed: true }
      }
      const pointing = mouseOnCanvas()
      const node = dragging >= 0 ? dragging : pointing ? nodeAt(p.mouseX, p.mouseY) : -1
      let connection = -1
      if (node < 0 && pointing) {
        const mouse = { x: p.mouseX, y: p.mouseY }
        connections.forEach((c, i) => {
          if (distanceToPolyline(mouse, c.points) <= c.halfWidth * 0.8 + 4) connection = i
        })
      }

      const pointedAt = { nodes: node >= 0 ? [node] : [], steps: connection >= 0 ? connections[connection]!.steps : [] }
      const current = ctx.canvasHighlight.value
      if (pointedAt.nodes.join() !== current.nodes.join() || pointedAt.steps.join() !== current.steps.join()) {
        ctx.canvasHighlight.value = pointedAt
      }

      const fromPanel = ctx.panelHighlight.value
      if (node >= 0 || connection >= 0 || !fromPanel) return { node, connection, pointed: node >= 0, keyed: false }
      return fromPanel.kind === 'node'
        ? { node: fromPanel.index, connection: -1, pointed: false, keyed: false }
        : { node: -1, connection: connections.findIndex(c => c.steps.includes(fromPanel.index)), pointed: false, keyed: false }
    }

    function drawNodes(route: Route, sim: ForceSimulation, unit: number, hover: Hover, ground: string) {
      const last = route.nodes.length - 1
      route.nodes.forEach((node, i) => {
        const { x, y } = sim.nodes[i]!
        const r = radiusOf(node, unit)
        const hovered = i === hover.node
        if (node.kind !== 'work') {
          painter.drawHub(node, nodeColor(route, i), x, y, r, hovered, ground)
          return
        }
        const hops = new Set([route.steps[i - 1]?.hop, route.steps[i]?.hop].filter(hop => hop !== undefined))
        painter.drawWork(node, x, y, r, {
          ringColors: [...hops].map(hop => HOP_COLOR[hop]),
          core: nodeColor(route, i),
          ground,
          end: i === 0 || i === last,
          hovered,
          time,
        })
      })
    }

    function drawStatusLine(route: Route, connections: DrawnConnection[], hover: Hover) {
      if (scene.exporting) {
        drawFooter(p, route.nodes.map(node => node.label).join('  →  '), TEXT_COLOR)
        return
      }
      p.cursor(dragging >= 0 ? 'grabbing' : hover.pointed ? 'grab' : p.ARROW)
      if (hover.node >= 0) {
        const node = route.nodes[hover.node]!
        const action = hover.keyed ? 'pijltjes: verplaatsen · Enter: openen · Esc: loslaten' : 'klik om te openen'
        drawFooter(p, node.label, TEXT_COLOR, `  ·  ${KIND_LABEL[node.kind]} (${SOURCE_LABEL[node.source]})  ·  ${action}`)
      }
      else if (hover.connection >= 0) {
        const connection = connections[hover.connection]!
        const step = route.steps[connection.steps[0]!]!
        const details = `${HOP_LABEL[step.hop]}  ·  gewicht ${stepWeight(step).toFixed(2)}  ·  ${sharedByLabel(step.hubWorks)}`
        if (connection.hub === null) drawFooter(p, details, TEXT_COLOR)
        else drawFooter(p, `via ${route.nodes[connection.hub]!.label}`, TEXT_COLOR, `  ·  ${details}`)
      }
      else {
        const focused = document.activeElement === (p.drawingContext.canvas as HTMLCanvasElement).parentElement
        drawFooter(p, focused
          ? 'Toetsenbord: kies een knoop met 1–9 of N/P, verplaats hem met de pijltjes'
          : ctx.overlay.value
            ? 'Semantic Overlay: simulatie gepauzeerd · sleep knopen om de labels te ordenen'
            : `${route.hops} stappen · wijs een knoop of verbinding aan, sleep een knoop of klik om hem te openen`, MUTED_COLOR)
      }
    }

    p.setup = () => {
      const { width, height } = ctx.size()
      p.createCanvas(width, height)
      p.textFont('system-ui, sans-serif')
      // p5's default of 4 octaves makes thin threads jittery.
      p.noiseDetail(2, 0.5)
    }

    p.draw = () => {
      const route = ctx.route()
      if (!scene.simulation || builtFor !== route) build(route)
      const sim = scene.simulation!
      const unit = unitOf(p.width, p.height)
      const paused = ctx.overlay.value
      const animating = !paused && !reducedMotion
      sim.params.margin = Math.max(...route.nodes.map(node => radiusOf(node, unit))) * 1.25 + 4
      if (!paused) sim.tick()
      if (animating) time += Math.min(p.deltaTime, 100) / 1000

      const ground = BACKGROUND[route.source]
      p.background(ground)
      const connections = layoutConnections(route, bundles, sim, unit)
      const hover = hoverOf(connections)
      const paths = threadPathsOf(connections, time, swayNoise)
      const particles = particlesOf(route, connections, paths, time, unit)

      if (!trails || trails.width !== p.width || trails.height !== p.height) {
        trails?.remove()
        trails = p.createGraphics(p.width, p.height)
      }
      if (animating) paintTrails(p, trails, particles)
      else if (paused) trails.clear()

      drawThreads(p, route, connections, paths, hover.connection)
      if (!paused) drawParticles(p, particles)
      drawNodes(route, sim, unit, hover, ground)
      if (paused) {
        drawOverlayLabels(p, route, sim, unit)
      }
      else {
        drawLegend(p, route)
        drawPhysicsInfo(p, sim)
      }
      drawStatusLine(route, connections, hover)
    }

    p.mousePressed = () => {
      // p5 reports presses anywhere on the page.
      if (!scene.simulation || !mouseOnCanvas()) return
      const keyed = scene.simulation.nodes[ctx.selected.value]
      if (keyed) keyed.pinned = false
      ctx.selected.value = -1
      dragging = nodeAt(p.mouseX, p.mouseY)
      if (dragging < 0) return
      ctx.holding.value = false
      scene.simulation.nodes[dragging]!.pinned = true
      dragVelocity = { x: 0, y: 0 }
      pressedAt = { x: p.mouseX, y: p.mouseY }
      scene.simulation.wake()
    }

    p.mouseDragged = () => {
      const node = dragging >= 0 ? scene.simulation?.nodes[dragging] : undefined
      if (!node) return
      node.x = Math.min(Math.max(p.mouseX, 0), p.width)
      node.y = Math.min(Math.max(p.mouseY, 0), p.height)
      dragVelocity = { x: p.mouseX - p.pmouseX, y: p.mouseY - p.pmouseY }
      scene.simulation!.wake()
    }

    p.mouseReleased = () => {
      const index = dragging
      const node = index >= 0 ? scene.simulation?.nodes[index] : undefined
      dragging = -1
      if (!node) return
      node.pinned = false
      if (Math.hypot(p.mouseX - pressedAt.x, p.mouseY - pressedAt.y) < CLICK_SLOP) {
        // Still inside the user's gesture, so popup blockers allow the new tab.
        const routeNode = ctx.route().nodes[index]
        if (routeNode) window.open(routeNode.page ?? routeNode.id, '_blank', 'noopener')
        return
      }
      const thrown = ctx.overlay.value ? 0 : 0.5
      node.vx = dragVelocity.x * thrown
      node.vy = dragVelocity.y * thrown
      scene.simulation!.wake()
    }
  }

  return { sketch, scene }
}
