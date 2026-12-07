<script setup lang="ts">
// The generative canvas: the current route drawn with p5.js.
// - goal 1: responsive canvas (follows its container)
// - goal 2: predicate weight → line thickness, relationship type → colour
// - goal 3: hand-written force simulation (app/utils/forceSimulation.ts); the degrees of separation set
//   the gravity and the distance between the two works
// - goal 4: drag and drop: grab a node, drag it, let go and the physics takes over again
// - goal 5: Semantic Overlay: a button pauses the simulation and draws clear, static labels on the nodes
// Client-only (*.client.vue): p5 needs the browser. Instance mode, removed again on unmount.
import type p5 from 'p5'
import type { HopType, NodeKind, Route, RouteNode, RouteStep } from '#shared/types/route'

const props = defineProps<{ route: Route }>()

const container = ref<HTMLDivElement | null>(null)
/** Goal 5: while on, the simulation is paused and every node is labelled. Read by the p5 draw loop. */
const overlay = ref(false)
watch(overlay, (on) => {
  if (!on) simulation?.wake()
})
let sketch: p5 | undefined
let resizeObserver: ResizeObserver | undefined
let disposed = false

/** Canvas height follows the width (and never takes more than ~70% of the window). */
const ASPECT = 0.55
const MIN_HEIGHT = 260
/** Weight of a step without one (older cached routes). Matches the server's DEFAULT_WEIGHT. */
const FALLBACK_WEIGHT = 0.5

const COLORS = {
  background: '#fafaf7',
  work: '#2f5d50',
  wikidata: '#3366cc',
  label: '#1d1d1b',
  muted: '#6b6b66',
}

const KIND_LABEL: Record<NodeKind, string> = { work: 'werk', agent: 'maker', concept: 'begrip', place: 'plaats' }

/**
 * Starting positions for a new simulation: nodes that were already on the canvas (e.g. the two works
 * after toggling DMG / Wikidata) keep their place; new ones start on a zigzag from left to right.
 */
function buildSimulation(route: Route, width: number, height: number, previous: ForceSimulation | null): ForceSimulation {
  const last = Math.max(route.nodes.length - 1, 1)
  const kept = new Map(previous?.nodes.map(node => [node.id, node]))
  const nodes = route.nodes.map((node, i) => {
    const old = kept.get(node.id)
    return {
      id: node.id,
      x: old?.x ?? (0.08 + 0.84 * (i / last)) * width,
      y: old?.y ?? (i === 0 || i === last ? 0.5 : i % 2 === 1 ? 0.3 : 0.7) * height,
      vx: 0,
      vy: 0,
      pinned: false,
    }
  })
  const links = route.steps.map((step, i) => ({ source: i, target: i + 1, weight: step.weight ?? FALLBACK_WEIGHT }))
  const simulation = new ForceSimulation(nodes, links, { hops: route.hops, width, height })
  // Without animation (prefers-reduced-motion), show the settled picture straight away.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (let i = 0; i < 2000 && simulation.tick(); i++);
  }
  return simulation
}

let simulation: ForceSimulation | null = null
/** The route the current simulation was built for; a different one rebuilds it on the next frame. */
let simulatedRoute: Route | null = null

function canvasSize(): { width: number, height: number } {
  const width = Math.max(container.value?.clientWidth ?? 600, 200)
  const height = Math.max(MIN_HEIGHT, Math.min(width * ASPECT, window.innerHeight * 0.7))
  return { width, height: Math.round(height) }
}

/** Goal 2: line thickness grows with the predicate weight (rarer link = thicker line), relative to the canvas size. */
const edgeWidth = (step: RouteStep, unit: number) => unit * (0.1 + 0.6 * (step.weight ?? FALLBACK_WEIGHT))

/** Distance from point (px, py) to the segment a–b, for hovering a connection. */
function distanceToSegment(px: number, py: number, a: { x: number, y: number }, b: { x: number, y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lengthSquared)) : 0
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy))
}

function createSketch(p: p5) {
  const radiusOf = (node: RouteNode, unit: number) => (node.kind === 'work' ? 1.4 : 1) * unit

  /** A hub takes the colour of the relationship that reaches it; works keep their own colour. */
  function nodeColor(node: RouteNode, hop: HopType | undefined): string {
    if (node.kind === 'work') return node.source === 'wikidata' ? COLORS.wikidata : COLORS.work
    return hop ? HOP_COLOR[hop] : COLORS.muted
  }

  function drawNode(node: RouteNode, hop: HopType | undefined, x: number, y: number, r: number, hovered: boolean) {
    const color = nodeColor(node, hop)
    p.stroke(color)
    p.strokeWeight(hovered ? 4 : 2.5)
    p.fill(node.kind === 'work' ? color : COLORS.background)
    // Wikidata nodes get a dashed outline, like in the route list. (2D renderer, so the context is 2D.)
    const context = p.drawingContext as CanvasRenderingContext2D
    context.setLineDash(node.source === 'wikidata' ? [4, 3] : [])
    if (node.kind === 'work') p.circle(x, y, r * 2)
    else if (node.kind === 'agent') p.square(x - r * 0.85, y - r * 0.85, r * 1.7, 3)
    else if (node.kind === 'place') p.triangle(x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8)
    else p.quad(x, y - r, x + r, y, x, y + r, x - r, y)
    context.setLineDash([])
  }

  /** Legend (top left): the relationship types in this route, and what thickness means. */
  function drawLegend(steps: RouteStep[]) {
    const hops = [...new Set(steps.map(step => step.hop))]
    p.textSize(12)
    p.textAlign(p.LEFT, p.CENTER)
    hops.forEach((hop, i) => {
      const y = 16 + i * 18
      p.stroke(HOP_COLOR[hop])
      p.strokeWeight(4)
      p.line(12, y, 32, y)
      p.noStroke()
      p.fill(COLORS.label)
      p.text(HOP_LABEL[hop], 40, y)
    })
    p.fill(COLORS.muted)
    p.text('dikker = zeldzamer verband', 12, 16 + hops.length * 18)
  }

  const unitOf = () => Math.max(8, Math.min(p.width, p.height) * 0.035)

  /** Index of the node under (x, y), or -1. Later nodes are drawn on top, so they win. */
  function nodeAt(x: number, y: number): number {
    let found = -1
    props.route.nodes.forEach((node, i) => {
      const simNode = simulation?.nodes[i]
      if (simNode && p.dist(x, y, simNode.x, simNode.y) <= radiusOf(node, unitOf()) + 4) found = i
    })
    return found
  }

  // ---- goal 4: drag and drop
  /** Index of the node being dragged, or -1. */
  let dragging = -1
  /** Last mouse movement while dragging, so letting go can "throw" the node. */
  let dragVelocity = { x: 0, y: 0 }

  const mouseOnCanvas = () => p.mouseX >= 0 && p.mouseX <= p.width && p.mouseY >= 0 && p.mouseY <= p.height

  p.mousePressed = () => {
    // p5 reports presses anywhere on the page: only react to the canvas.
    if (!simulation || !mouseOnCanvas()) return
    dragging = nodeAt(p.mouseX, p.mouseY)
    if (dragging < 0) return
    // A pinned node ignores the forces but still pulls on its neighbours through the springs.
    simulation.nodes[dragging]!.pinned = true
    dragVelocity = { x: 0, y: 0 }
    simulation.wake()
  }

  p.mouseDragged = () => {
    const node = dragging >= 0 ? simulation?.nodes[dragging] : undefined
    if (!node || !simulation) return
    node.x = Math.min(Math.max(p.mouseX, 0), p.width)
    node.y = Math.min(Math.max(p.mouseY, 0), p.height)
    dragVelocity = { x: p.mouseX - p.pmouseX, y: p.mouseY - p.pmouseY }
    simulation.wake()
  }

  p.mouseReleased = () => {
    const node = dragging >= 0 ? simulation?.nodes[dragging] : undefined
    dragging = -1
    if (!node || !simulation) return
    // Let go: the node rejoins the simulation with a bit of the drag's momentum.
    // During the Semantic Overlay the physics is paused, so the node stays where it was dropped.
    node.pinned = false
    node.vx = overlay.value ? 0 : dragVelocity.x * 0.5
    node.vy = overlay.value ? 0 : dragVelocity.y * 0.5
    simulation.wake()
  }

  // ---- goal 5: Semantic Overlay labels
  interface Box { x: number, y: number, w: number, h: number }
  /** Area two boxes have in common (0 when they don't overlap). */
  const overlapArea = (a: Box, b: Box) =>
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
    * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

  /** Shorten text with an ellipsis until it fits maxWidth at the current text size. */
  function fitText(text: string, maxWidth: number): string {
    if (p.textWidth(text) <= maxWidth) return text
    let cut = text
    while (cut.length > 1 && p.textWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
    return `${cut.trimEnd()}…`
  }

  /**
   * One label card per node: the label and a line with its type and source. Each card is placed above,
   * below, right or left of its node: the first spot that covers no other card, node or the hint line,
   * or else the spot that covers the least.
   */
  function drawOverlayLabels(sim: ForceSimulation, nodes: RouteNode[], steps: RouteStep[], unit: number) {
    const titleSize = 13
    const metaSize = 11
    const padding = 6
    const gap = 6
    const maxWidth = Math.min(220, p.width * 0.3)
    const nodeBoxes: Box[] = nodes.map((node, i) => {
      const r = radiusOf(node, unit)
      return { x: sim.nodes[i]!.x - r, y: sim.nodes[i]!.y - r, w: r * 2, h: r * 2 }
    })
    // The hint line at the bottom of the canvas stays readable.
    const placed: Box[] = [{ x: 0, y: p.height - 28, w: p.width, h: 28 }]

    nodes.forEach((node, i) => {
      const { x, y } = sim.nodes[i]!
      const r = radiusOf(node, unit)
      const hop = node.kind === 'work' ? undefined : (steps[i - 1]?.hop ?? steps[i]?.hop)
      const meta = `${node.kind === 'work' ? 'werk' : hop ? HOP_LABEL[hop] : KIND_LABEL[node.kind]} · ${node.source === 'dmg' ? 'DMG' : 'Wikidata'}`
      p.textSize(titleSize)
      p.textStyle(p.BOLD)
      const title = fitText(node.label, maxWidth - padding * 2)
      const titleWidth = p.textWidth(title)
      p.textStyle(p.NORMAL)
      p.textSize(metaSize)
      const w = Math.max(titleWidth, p.textWidth(meta)) + padding * 2
      const h = titleSize + metaSize + padding * 2 + 3

      const clamp = (box: Box): Box => ({
        ...box,
        x: Math.min(Math.max(box.x, 4), p.width - box.w - 4),
        y: Math.min(Math.max(box.y, 4), p.height - box.h - 4),
      })
      const candidates = [
        { x: x - w / 2, y: y - r - gap - h, w, h },
        { x: x - w / 2, y: y + r + gap, w, h },
        { x: x + r + gap, y: y - h / 2, w, h },
        { x: x - r - gap - w, y: y - h / 2, w, h },
      ].map(clamp)
      const covered = (box: Box) => placed.reduce((sum, other) => sum + overlapArea(box, other), 0)
        + nodeBoxes.reduce((sum, other, j) => sum + (j === i ? 0 : overlapArea(box, other)), 0)
      const box = candidates.find(candidate => covered(candidate) === 0)
        ?? candidates.reduce((best, candidate) => (covered(candidate) < covered(best) ? candidate : best))
      placed.push(box)

      p.stroke(nodeColor(node, hop))
      p.strokeWeight(1.5)
      p.fill(255)
      p.rect(box.x, box.y, box.w, box.h, 4)
      p.noStroke()
      p.textAlign(p.LEFT, p.TOP)
      p.fill(COLORS.label)
      p.textSize(titleSize)
      p.textStyle(p.BOLD)
      p.text(title, box.x + padding, box.y + padding)
      p.textStyle(p.NORMAL)
      p.fill(COLORS.muted)
      p.textSize(metaSize)
      p.text(meta, box.x + padding, box.y + padding + titleSize + 3)
    })
  }

  p.setup = () => {
    const { width, height } = canvasSize()
    p.createCanvas(width, height)
    p.textFont('system-ui, sans-serif')
  }

  /** Goal 3 made visible: the variables the degrees of separation set (top right). */
  function drawPhysicsInfo(sim: ForceSimulation) {
    p.noStroke()
    p.fill(COLORS.muted)
    p.textSize(12)
    p.textAlign(p.RIGHT, p.TOP)
    const { hops } = sim.params
    p.text(`${hops} graden van scheiding`, p.width - 12, 10)
    p.text(`zwaartekracht ${sim.gravity.toFixed(4)} · afstand werken ${Math.round(separationForHops(hops) * 100)}%`, p.width - 12, 26)
  }

  p.draw = () => {
    const { nodes, steps } = props.route
    if (!simulation || simulatedRoute !== props.route) {
      simulation = buildSimulation(props.route, p.width, p.height, simulation)
      simulatedRoute = props.route
      dragging = -1
    }
    const sim = simulation
    // Goal 5: the Semantic Overlay pauses the physics.
    if (!overlay.value) sim.tick()
    const unit = unitOf()
    const at = (i: number) => ({ x: sim.nodes[i]!.x, y: sim.nodes[i]!.y })
    // A hub's relationship type is the one of the step that reaches it.
    const hopOfNode = (i: number) => steps[i - 1]?.hop ?? steps[i]?.hop

    p.background(COLORS.background)

    // Hover: a node wins over a connection, so nodes stay easy to point at. A dragged node stays "hovered".
    const hoveredNode = dragging >= 0 ? dragging : mouseOnCanvas() ? nodeAt(p.mouseX, p.mouseY) : -1
    let hoveredStep = -1
    if (hoveredNode < 0) {
      steps.forEach((step, i) => {
        if (distanceToSegment(p.mouseX, p.mouseY, at(i), at(i + 1)) <= edgeWidth(step, unit) / 2 + 4) hoveredStep = i
      })
    }

    // Connections (goal 2): colour = relationship type, thickness = predicate weight.
    steps.forEach((step, i) => {
      const a = at(i)
      const b = at(i + 1)
      p.stroke(HOP_COLOR[step.hop])
      p.strokeWeight(edgeWidth(step, unit) + (i === hoveredStep ? 3 : 0))
      p.line(a.x, a.y, b.x, b.y)
    })

    nodes.forEach((node, i) => {
      const { x, y } = at(i)
      drawNode(node, node.kind === 'work' ? undefined : hopOfNode(i), x, y, radiusOf(node, unit), i === hoveredNode)
    })

    // The overlay's cards name every type themselves, so the legend and physics info make room for them.
    if (overlay.value) {
      drawOverlayLabels(sim, nodes, steps, unit)
    }
    else {
      drawLegend(steps)
      drawPhysicsInfo(sim)
    }

    p.noStroke()
    p.textSize(13)
    p.textStyle(p.NORMAL)
    p.textAlign(p.LEFT, p.BOTTOM)
    /** The bottom line, shortened so it never runs off a narrow canvas. */
    const footer = (text: string) => p.text(fitText(text, p.width - 24), 12, p.height - 10)
    if (hoveredNode >= 0) {
      const node = nodes[hoveredNode]!
      p.fill(COLORS.label)
      footer(`${node.label}  ·  ${KIND_LABEL[node.kind]} (${node.source === 'dmg' ? 'DMG' : 'Wikidata'})`)
      p.cursor(dragging >= 0 ? 'grabbing' : 'grab')
    }
    else if (hoveredStep >= 0) {
      const step = steps[hoveredStep]!
      p.fill(COLORS.label)
      footer(`${HOP_LABEL[step.hop]}  ·  gewicht ${(step.weight ?? FALLBACK_WEIGHT).toFixed(2)}  ·  ${sharedByLabel(step.hubWorks)}`)
      p.cursor(p.HAND)
    }
    else {
      p.fill(COLORS.muted)
      footer(overlay.value
        ? 'Semantic Overlay: simulatie gepauzeerd · sleep knopen om de labels te ordenen'
        : `${props.route.hops} stappen · wijs een knoop of verbinding aan, of sleep een knoop`)
      p.cursor(p.ARROW)
    }
  }
}

onMounted(async () => {
  const { default: P5 } = await import('p5')
  if (disposed || !container.value) return
  sketch = new P5(createSketch, container.value)
  // Goal 1: follow the size of the container (window resize, sidebar, rotation), not only window events.
  resizeObserver = new ResizeObserver(() => {
    const { width, height } = canvasSize()
    if (sketch && (sketch.width !== width || sketch.height !== height)) {
      sketch.resizeCanvas(width, height)
      simulation?.resize(width, height)
    }
  })
  resizeObserver.observe(container.value)
})

onBeforeUnmount(() => {
  disposed = true
  resizeObserver?.disconnect()
  sketch?.remove()
})
</script>

<template>
  <div class="canvas-block">
    <div
      ref="container"
      class="semantic-canvas"
      role="img"
      :aria-label="`Semantisch canvas: ${props.route.nodes.map(n => n.label).join(' → ')}`"
    />
    <div class="toolbar">
      <button
        type="button"
        class="overlay-toggle"
        :aria-pressed="overlay"
        @click="overlay = !overlay"
      >
        <Icon :name="overlay ? 'lucide:play' : 'lucide:tags'" />
        {{ overlay ? 'Hervat simulatie' : 'Semantic Overlay' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.semantic-canvas {
  width: 100%;
  min-height: 260px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fafaf7;
}
.semantic-canvas :deep(canvas) { display: block; }
.canvas-block { display: flex; flex-direction: column; gap: 0.5rem; }
.toolbar { display: flex; justify-content: flex-end; }
.overlay-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: #fff;
  color: var(--accent);
  font-weight: 600;
}
.overlay-toggle[aria-pressed="true"] { background: var(--accent); color: #fff; }
</style>
