<script setup lang="ts">
// The generative canvas (Interactive Generative Art, goal 1): the current route drawn with p5.js.
// Client-only (*.client.vue): p5 needs the browser. Instance mode, removed again on unmount.
// This first version uses a fixed wave layout; the force simulation, predicate weights, dragging and
// the Semantic Overlay (goals 2–5) build on it.
import type p5 from 'p5'
import type { NodeKind, Route, RouteNode } from '#shared/types/route'

const props = defineProps<{ route: Route }>()

const container = ref<HTMLDivElement | null>(null)
let sketch: p5 | undefined
let resizeObserver: ResizeObserver | undefined
let disposed = false

/** Canvas height follows the width (and never takes more than ~70% of the window). */
const ASPECT = 0.55
const MIN_HEIGHT = 260

const COLORS = {
  background: '#fafaf7',
  work: '#2f5d50',
  hub: '#b5651d',
  wikidata: '#3366cc',
  edge: '#9a9a93',
  label: '#1d1d1b',
  muted: '#6b6b66',
}

const KIND_LABEL: Record<NodeKind, string> = { work: 'werk', agent: 'maker', concept: 'begrip', place: 'plaats' }

/**
 * Node positions as fractions of the canvas (0–1), so a resize only rescales them.
 * Start work on the left, end work on the right; the nodes in between zigzag around the middle.
 */
function layout(nodes: RouteNode[]): { x: number, y: number }[] {
  const last = Math.max(nodes.length - 1, 1)
  return nodes.map((_, i) => ({
    x: 0.08 + 0.84 * (i / last),
    y: i === 0 || i === last ? 0.5 : 0.5 + (i % 2 === 1 ? -0.2 : 0.2),
  }))
}

let positions = layout(props.route.nodes)
// Re-layout when the route changes (e.g. after toggling DMG / Wikidata); the canvas itself stays.
watch(() => props.route, (route) => {
  positions = layout(route.nodes)
})

function canvasSize(): { width: number, height: number } {
  const width = Math.max(container.value?.clientWidth ?? 600, 200)
  const height = Math.max(MIN_HEIGHT, Math.min(width * ASPECT, window.innerHeight * 0.7))
  return { width, height: Math.round(height) }
}

function createSketch(p: p5) {
  const radiusOf = (node: RouteNode, unit: number) => (node.kind === 'work' ? 1.4 : 1) * unit

  function drawNode(node: RouteNode, x: number, y: number, r: number, hovered: boolean) {
    const color = node.source === 'wikidata' ? COLORS.wikidata : node.kind === 'work' ? COLORS.work : COLORS.hub
    p.stroke(color)
    p.strokeWeight(hovered ? 3 : 2)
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

  p.setup = () => {
    const { width, height } = canvasSize()
    p.createCanvas(width, height)
    p.textFont('system-ui, sans-serif')
  }

  p.draw = () => {
    const { nodes, steps } = props.route
    const unit = Math.max(8, Math.min(p.width, p.height) * 0.035)
    const at = (i: number) => ({ x: positions[i]!.x * p.width, y: positions[i]!.y * p.height })

    p.background(COLORS.background)

    // Connections. (Goal 2 will map the predicate weight onto thickness / colour.)
    p.stroke(COLORS.edge)
    p.strokeWeight(2)
    steps.forEach((_, i) => {
      const a = at(i)
      const b = at(i + 1)
      p.line(a.x, a.y, b.x, b.y)
    })

    // Hover: the node under the mouse is highlighted and named at the bottom.
    let hovered = -1
    nodes.forEach((node, i) => {
      const { x, y } = at(i)
      if (p.dist(p.mouseX, p.mouseY, x, y) <= radiusOf(node, unit) + 4) hovered = i
    })
    nodes.forEach((node, i) => {
      const { x, y } = at(i)
      drawNode(node, x, y, radiusOf(node, unit), i === hovered)
    })

    p.noStroke()
    p.textSize(13)
    p.textAlign(p.LEFT, p.BOTTOM)
    if (hovered >= 0) {
      const node = nodes[hovered]!
      p.fill(COLORS.label)
      p.text(`${node.label}  ·  ${KIND_LABEL[node.kind]} (${node.source === 'dmg' ? 'DMG' : 'Wikidata'})`, 12, p.height - 10)
      p.cursor(p.HAND)
    }
    else {
      p.fill(COLORS.muted)
      p.text(`${props.route.hops} stappen · wijs een knoop aan voor zijn naam`, 12, p.height - 10)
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
    if (sketch && (sketch.width !== width || sketch.height !== height)) sketch.resizeCanvas(width, height)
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
  <div
    ref="container"
    class="semantic-canvas"
    role="img"
    :aria-label="`Semantisch canvas: ${props.route.nodes.map(n => n.label).join(' → ')}`"
  />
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
</style>
