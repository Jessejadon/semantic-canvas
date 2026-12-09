<script setup lang="ts">
// The generative canvas: the current route drawn with p5.js.
// - goal 1: responsive canvas (follows its container)
// - goal 2: predicate weight → line thickness, relationship type → colour
// - goal 3: hand-written force simulation (app/utils/forceSimulation.ts); the degrees of separation set
//   the gravity and the distance between the two works
// - goal 4: drag and drop: grab a node, drag it, let go and the physics takes over again
// - goal 5: Semantic Overlay: a button pauses the simulation and draws clear, static labels on the nodes
// A click on a node (press and release without dragging) opens its page: the museum's object page or Wikidata.
// The generative look (seeded thread bundles, flowing particles with trails, work glyphs) is computed in
// app/utils/routeArt.ts. DMG links are woven threads; links through Wikidata are stippled, on a cooler ground.
// Works are shown by their photo (looked up by the server, see server/utils/sparql/images.ts) inside a ring in the
// colours of their relationships; a work without a photo (or while it loads) is a seeded rosette.
// "Vergroot" expands the canvas to the whole window (true fullscreen where the browser allows it) with the route
// as text in a side panel; hovering a row there highlights it on the canvas, and the other way round.
// Client-only (*.client.vue): p5 needs the browser. Instance mode, removed again on unmount.
import type p5 from 'p5'
import type { NodePosition } from '#shared/types/artwork'
import type { HopType, NodeKind, Route, RouteNode, RouteStep } from '#shared/types/route'
import type { BundleStyle, GlyphStyle, NoiseField, Point } from '~/utils/routeArt'

const props = withDefaults(defineProps<{
  route: Route
  /** A saved composition: every node starts here (0–1 of the canvas) and stays put until someone drags. */
  positions?: NodePosition[]
  /** Show the photo credits below the canvas (off where the page lists them itself). */
  credits?: boolean
}>(), { positions: undefined, credits: true })

/** What the parent can do with the canvas once p5 runs (a ref on a client-only component is unreliable). */
export interface CanvasApi {
  /** The current composition: a clean frame as PNG data URL, and every node's position (0–1 of the canvas). */
  exportArtwork: () => Promise<{ png: string, positions: NodePosition[] }>
}
const emit = defineEmits<{ ready: [api: CanvasApi] }>()

const container = ref<HTMLDivElement | null>(null)
const block = ref<HTMLDivElement | null>(null)

// ---- expanded view
/** True while the canvas fills the window, with the route as text beside it. */
const expanded = ref(false)

async function expand() {
  expanded.value = true
  document.documentElement.style.overflow = 'hidden'
  // True fullscreen hides the browser's own bars. Not everywhere available (iPhone Safari): then the
  // fixed layout alone fills the window.
  try {
    await block.value?.requestFullscreen?.()
  }
  catch {
    // Refused (e.g. not allowed without a user gesture): the window-filling layout still works.
  }
}

function collapse() {
  expanded.value = false
  document.documentElement.style.overflow = ''
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}

/** Esc in true fullscreen leaves it without a keydown event: follow it. */
function onFullscreenChange() {
  if (!document.fullscreenElement && expanded.value) collapse()
}

/** Esc in the window-filling layout (no true fullscreen). */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && expanded.value) collapse()
}

// ---- hover, shared between canvas and side panel
type PanelHighlight = { kind: 'node' | 'step', index: number } | null
/** The row hovered (or focused) in the side panel; the canvas draws it as hovered. */
const panelHighlight = ref<PanelHighlight>(null)
/** What the mouse points at on the canvas, as route node and step indexes; the panel marks those rows. */
const canvasHighlight = shallowRef<{ nodes: number[], steps: number[] }>({ nodes: [], steps: [] })
/** Goal 5: while on, the simulation is paused and every node is labelled. Read by the p5 draw loop. */
const overlay = ref(false)
watch(overlay, (on) => {
  if (!on) {
    holding.value = false
    simulation?.wake()
  }
})
let sketch: p5 | undefined
/** While true, the next frame is drawn for export: no hover state, the route as caption. */
let exporting = false
let resizeObserver: ResizeObserver | undefined
let disposed = false

/** Canvas height follows the width (and never takes more than ~70% of the window). */
const ASPECT = 0.55
const MIN_HEIGHT = 260
/** Weight of a step without one (older cached routes). Matches the server's DEFAULT_WEIGHT. */
const FALLBACK_WEIGHT = 0.5

const COLORS = {
  // Dark, like the rest of the app (app/app.vue).
  background: '#141716',
  /** Wikidata routes: a cooler ground, so the two sources read as two series. */
  backgroundWikidata: '#12151d',
  /** Overlay label cards. */
  card: '#1f2322',
  work: '#5fae94',
  wikidata: '#6f9cf0',
  label: '#ecebe6',
  muted: '#9b9c95',
}

const KIND_LABEL: Record<NodeKind, string> = { work: 'werk', agent: 'maker', concept: 'begrip', place: 'plaats' }

/** Credit lines for the photos on the canvas: one per work with a photo. */
const photoCredits = computed(() => photoCreditsOf(props.route))

/** Largest tilt of the axis between the two works: ~17°, so the works stay well inside the canvas. */
const MAX_TILT = 0.3

/**
 * Starting positions for a new simulation, seeded by the route (the same route always settles into the same
 * shape; another route into another one): the axis between the two works gets a tilt, and the nodes between
 * them start scattered on both sides of it. Nodes that were already on the canvas (e.g. the two works after
 * toggling DMG / Wikidata) keep their place.
 */
function buildSimulation(route: Route, width: number, height: number, previous: ForceSimulation | null, composition?: NodePosition[]): ForceSimulation {
  // Its own stream from the route seed, so the layout doesn't shift when the bundle styling changes.
  const random = seededRandom(routeSeed(route) ^ 0x5EED)
  const tilt = (random() * 2 - 1) * MAX_TILT
  const links = route.steps.map((step, i) => ({ source: i, target: i + 1, weight: step.weight ?? FALLBACK_WEIGHT }))
  const simulation = new ForceSimulation([], links, { hops: route.hops, width, height, tilt })
  const start = simulation.anchor('start')
  const end = simulation.anchor('end')
  // Unit normal of the axis: the direction "beside" it.
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1
  const normal = { x: -(end.y - start.y) / length, y: (end.x - start.x) / length }

  const last = Math.max(route.nodes.length - 1, 1)
  // A saved composition wins over the seeded start; otherwise nodes already on the canvas keep their place.
  const kept = new Map<string, { x: number, y: number }>(composition
    ? composition.map(position => [position.id, { x: position.x * width, y: position.y * height }])
    : previous?.nodes.map(node => [node.id, node]))
  simulation.nodes = route.nodes.map((node, i) => {
    const old = kept.get(node.id)
    const along = i / last + (i === 0 || i === last ? 0 : (random() - 0.5) * 0.15)
    const beside = i === 0 || i === last ? 0 : (random() * 2 - 1) * 0.32 * height
    return {
      id: node.id,
      x: old?.x ?? start.x + (end.x - start.x) * along + normal.x * beside,
      y: old?.y ?? start.y + (end.y - start.y) * along + normal.y * beside,
      vx: 0,
      vy: 0,
      pinned: false,
    }
  })
  if (composition) {
    simulation.asleep = true
    return simulation
  }
  // Without animation (prefers-reduced-motion), show the settled picture straight away.
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (let i = 0; i < 2000 && simulation.tick(); i++);
  }
  return simulation
}

let simulation: ForceSimulation | null = null
/** True while a saved composition is shown as it was saved: resizing scales it, but the physics stay off. */
const holding = ref(false)
/** A saved composition was given and has since been changed (dragged, or handed back to the physics). */
const compositionChanged = computed(() => props.positions?.length === props.route.nodes.length && !holding.value)

/** Put every node back where the saved composition has it, and hold it there again. */
function restoreComposition() {
  if (!simulation || !sketch || !props.positions) return
  const saved = new Map(props.positions.map(position => [position.id, position]))
  for (const node of simulation.nodes) {
    const position = saved.get(node.id)
    if (position) {
      node.x = position.x * sketch.width
      node.y = position.y * sketch.height
    }
    node.vx = 0
    node.vy = 0
    node.pinned = false
  }
  simulation.asleep = true
  holding.value = true
}
/** The route the current simulation was built for; a different one rebuilds it on the next frame. */
let simulatedRoute: Route | null = null

/** Normally the height follows the width; in the expanded view the canvas fills its whole area. */
function canvasSize(): { width: number, height: number } {
  const width = Math.max(container.value?.clientWidth ?? 600, 200)
  if (expanded.value) return { width, height: Math.max(MIN_HEIGHT, container.value?.clientHeight ?? MIN_HEIGHT) }
  const height = Math.max(MIN_HEIGHT, Math.min(width * ASPECT, window.innerHeight * 0.7))
  return { width, height: Math.round(height) }
}

/**
 * Goal 2: half the width of a connection's thread bundle grows with the predicate weight (rarer link = wider,
 * denser bundle; the thread count grows too, see threadCount), relative to the canvas size.
 */
const bundleHalfWidth = (weight: number, unit: number) => unit * (0.6 + 2.2 * weight)
const weightOf = (step: RouteStep | undefined) => step?.weight ?? FALLBACK_WEIGHT

/**
 * What the canvas draws as one connection: work → hub → work. Both halves always share the hub (and so its
 * weight), so they are one curve with the hub as a knot on it. A step that does not fit this pattern
 * (not expected: routes alternate work and hub) is drawn on its own.
 */
interface Connection {
  from: number
  /** Index of the hub node, or null for a lone step. */
  hub: number | null
  to: number
  /** Indexes of the steps this connection draws (two, or one for a lone step). */
  steps: number[]
}

function connectionsOf(route: Route): Connection[] {
  const connections: Connection[] = []
  let i = 0
  while (i < route.steps.length) {
    const hub = route.nodes[i + 1]
    if (route.nodes[i]?.kind === 'work' && hub && hub.kind !== 'work' && route.nodes[i + 2]?.kind === 'work' && route.steps[i + 1]) {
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

/** Distance from point (px, py) to the segment a–b, for hovering a connection. */
function distanceToSegment(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lengthSquared)) : 0
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy))
}

/** Shortest distance from (px, py) to a polyline. */
function distanceToPolyline(px: number, py: number, points: Point[]): number {
  let best = Infinity
  for (let k = 1; k < points.length; k++) best = Math.min(best, distanceToSegment(px, py, points[k - 1]!, points[k]!))
  return best
}

function createSketch(p: p5) {
  /** Works are the main nodes (larger with a photo); a hub is a small knot on its connection. */
  const radiusOf = (node: RouteNode, unit: number) => (node.kind === 'work' ? (node.image ? 2.3 : 1.4) : 0.6) * unit

  // ---- photos of the works
  type Photo = Awaited<ReturnType<typeof p.loadImage>>
  /** Per thumbnail URL: the loaded image, when it arrived (for the fade-in), or that it failed. */
  const photos = new Map<string, { image?: Photo, loadedAt: number, failed?: boolean }>()
  /** Photo fade-in, in ms. */
  const PHOTO_FADE_MS = 500

  /** Start loading the photos of a route. p5 asks for them with CORS, so the canvas stays exportable. */
  function loadPhotos(route: Route) {
    for (const node of route.nodes) {
      const src = node.image?.src
      if (!src || photos.has(src)) continue
      const entry: { image?: Photo, loadedAt: number, failed?: boolean } = { loadedAt: 0 }
      photos.set(src, entry)
      p.loadImage(src)
        .then((image) => {
          entry.image = image
          entry.loadedAt = p.millis()
        })
        .catch(() => {
          // The work keeps its rosette.
          entry.failed = true
        })
    }
  }

  /** A hub takes the colour of the relationship that reaches it; works keep their own colour. */
  function nodeColor(node: RouteNode, hop: HopType | undefined): string {
    if (node.kind === 'work') return node.source === 'wikidata' ? COLORS.wikidata : COLORS.work
    return hop ? HOP_COLOR[hop] : COLORS.muted
  }

  /** The 2D context, for line dashes (the default renderer is 2D). */
  const context = () => p.drawingContext as CanvasRenderingContext2D

  /** A hub: the knot where its thread bundle is tied. The shape tells the kind (maker, place, concept). */
  function drawHub(node: RouteNode, hop: HopType | undefined, x: number, y: number, r: number, hovered: boolean, ground: string) {
    const color = nodeColor(node, hop)
    p.stroke(color)
    p.strokeWeight(hovered ? 4 : 2.5)
    p.fill(ground)
    // Wikidata nodes get a dashed outline, like in the route list.
    context().setLineDash(node.source === 'wikidata' ? [4, 3] : [])
    if (node.kind === 'agent') p.square(x - r * 0.85, y - r * 0.85, r * 1.7, 3)
    else if (node.kind === 'place') p.triangle(x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8)
    else p.quad(x, y - r, x + r, y, x, y + r, x - r, y)
    context().setLineDash([])
  }

  /**
   * A work. With a photo: the photo in a disc, inside a ring of arcs in the colours of the relationships that
   * touch it (arc count and slow turn seeded by the work's IRI). Without one: a rosette seeded the same way,
   * petals in those colours around a core in the work's colour. The two ends of the route get a halo.
   */
  function drawWork(node: RouteNode, x: number, y: number, r: number, ringColors: string[], end: boolean, hovered: boolean, ground: string) {
    const glyph = glyphStyle(node.id)
    const core = nodeColor(node, undefined)
    const photo = node.image ? photos.get(node.image.src) : undefined
    p.push()
    p.translate(x, y)
    if (end || hovered) {
      p.noFill()
      p.stroke(core)
      p.strokeWeight(hovered ? 2.5 : 1)
      p.circle(0, 0, r * (end ? 2.45 : 2.25))
    }
    if (photo?.image) drawPhotoWork(node, photo.image, photo.loadedAt, glyph, r, ringColors, core, ground)
    else drawRosette(node, glyph, r, ringColors, core, ground)
    p.pop()
  }

  /** The ring of relationship colours with the photo inside it (drawn around the current origin). */
  function drawPhotoWork(node: RouteNode, image: Photo, loadedAt: number, glyph: GlyphStyle, r: number, ringColors: string[], core: string, ground: string) {
    const ringWidth = r * 0.16
    const gap = 0.14
    const turn = glyph.rotation + glyph.spin * time
    p.noFill()
    p.strokeCap(p.SQUARE)
    p.strokeWeight(ringWidth)
    for (let k = 0; k < glyph.petals; k++) {
      const start = turn + (k * Math.PI * 2) / glyph.petals
      p.stroke(ringColors[k % ringColors.length] ?? core)
      p.arc(0, 0, (r - ringWidth / 2) * 2, (r - ringWidth / 2) * 2, start + gap / 2, start + (Math.PI * 2) / glyph.petals - gap / 2)
    }
    p.strokeCap(p.ROUND)

    // The photo, cropped to a disc ("cover": the shorter side fills it), fading in from the work's colour.
    const inner = r - ringWidth - 2
    p.noStroke()
    p.fill(core)
    p.circle(0, 0, inner * 2)
    const ctx = context()
    ctx.save()
    ctx.beginPath()
    ctx.arc(0, 0, inner, 0, Math.PI * 2)
    ctx.clip()
    ctx.globalAlpha = Math.min(1, (p.millis() - loadedAt) / PHOTO_FADE_MS)
    const scale = (inner * 2) / Math.min(image.width, image.height)
    p.image(image, (-image.width * scale) / 2, (-image.height * scale) / 2, image.width * scale, image.height * scale)
    ctx.restore()
    p.noFill()
    p.stroke(node.source === 'wikidata' ? core : ground)
    p.strokeWeight(node.source === 'wikidata' ? 2 : 1.5)
    ctx.setLineDash(node.source === 'wikidata' ? [4, 3] : [])
    p.circle(0, 0, inner * 2)
    ctx.setLineDash([])
  }

  /** The seeded rosette of a work without a photo (drawn around the current origin). */
  function drawRosette(node: RouteNode, glyph: GlyphStyle, r: number, petalColors: string[], core: string, ground: string) {
    p.push()
    p.rotate(glyph.rotation + glyph.spin * time)
    p.noStroke()
    for (let k = 0; k < glyph.petals; k++) {
      const color = p.color(petalColors[k % petalColors.length] ?? core)
      color.setAlpha(190)
      p.fill(color)
      p.ellipse(r * (0.35 + 0.3 * glyph.reach), 0, r * (0.5 + 0.6 * glyph.reach), r * 0.42)
      p.rotate((Math.PI * 2) / glyph.petals)
    }
    p.fill(core)
    p.stroke(ground)
    p.strokeWeight(1.5)
    context().setLineDash(node.source === 'wikidata' ? [3, 2] : [])
    p.circle(0, 0, r * 1.05)
    context().setLineDash([])
    p.noStroke()
    p.fill(ground)
    p.circle(0, 0, r * 0.28)
    p.pop()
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
    p.text('breder en dichter = zeldzamer verband', 12, 16 + hops.length * 18)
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
  /** Where the press started: a release close to it is a click, not a drag. */
  let pressedAt = { x: 0, y: 0 }
  /** Mouse movement (px) below which a press and release still count as a click. */
  const CLICK_SLOP = 4

  const mouseOnCanvas = () => p.mouseX >= 0 && p.mouseX <= p.width && p.mouseY >= 0 && p.mouseY <= p.height

  p.mousePressed = () => {
    // p5 reports presses anywhere on the page: only react to the canvas.
    if (!simulation || !mouseOnCanvas()) return
    dragging = nodeAt(p.mouseX, p.mouseY)
    if (dragging < 0) return
    // Touching the composition hands it back to the physics.
    holding.value = false
    // A pinned node ignores the forces but still pulls on its neighbours through the springs.
    simulation.nodes[dragging]!.pinned = true
    dragVelocity = { x: 0, y: 0 }
    pressedAt = { x: p.mouseX, y: p.mouseY }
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
    const index = dragging
    const node = index >= 0 ? simulation?.nodes[index] : undefined
    dragging = -1
    if (!node || !simulation) return
    if (Math.hypot(p.mouseX - pressedAt.x, p.mouseY - pressedAt.y) < CLICK_SLOP) {
      // A click: open the node's page. This runs inside the user's gesture, so popup blockers allow the tab.
      node.pinned = false
      const routeNode = props.route.nodes[index]
      if (routeNode) window.open(routeNode.page ?? routeNode.id, '_blank', 'noopener')
      return
    }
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
      p.fill(COLORS.card)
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

  // ---- the generative layer (app/utils/routeArt.ts)
  /** Seconds of animation so far. It stands still during the Semantic Overlay and with reduced motion. */
  let time = 0
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  /** The seeded look of each connection, rebuilt when the route changes. */
  let bundles: BundleStyle[] = []
  /** The particles' fading tracks, on their own layer under the threads. */
  let trails: ReturnType<typeof p.createGraphics> | undefined

  function buildBundles(route: Route) {
    const random = seededRandom(routeSeed(route))
    bundles = connectionsOf(route).map(connection =>
      bundleStyle(random, Math.max(...connection.steps.map(s => weightOf(route.steps[s])))))
  }

  /** p5's Perlin noise as the field the threads sway on (routeArt.ts stays free of p5). */
  const swayNoise: NoiseField = (x, y, z) => p.noise(x, y, z)

  /** A colour from a hex string with an alpha of 0–255. */
  function withAlpha(hex: string, alpha: number) {
    const color = p.color(hex)
    color.setAlpha(Math.round(Math.min(Math.max(alpha, 0), 255)))
    return color
  }

  p.setup = () => {
    const { width, height } = canvasSize()
    p.createCanvas(width, height)
    p.textFont('system-ui, sans-serif')
    // Two octaves of Perlin noise: smooth, with a little fine detail (p5's default of 4 makes thin threads jittery).
    p.noiseDetail(2, 0.5)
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
      // The saved composition belongs to its own route only.
      const composition = props.positions?.length === props.route.nodes.length ? props.positions : undefined
      simulation = buildSimulation(props.route, p.width, p.height, simulation, composition)
      holding.value = !!composition
      simulatedRoute = props.route
      buildBundles(props.route)
      // Seed p5's Perlin noise with the route too, so its threads always sway the same way.
      p.noiseSeed(routeSeed(props.route))
      loadPhotos(props.route)
      trails?.clear()
      dragging = -1
    }
    const sim = simulation
    const unit = unitOf()
    // Keep every node whole on the canvas: the margin is the largest node (a work with a photo and its halo).
    sim.params.margin = Math.max(...nodes.map(node => radiusOf(node, unit))) * 1.25 + 4
    // Goal 5: the Semantic Overlay pauses the physics, and the animation with it.
    const animating = !overlay.value && !reducedMotion
    if (!overlay.value) sim.tick()
    if (animating) time += Math.min(p.deltaTime, 100) / 1000
    const at = (i: number) => ({ x: sim.nodes[i]!.x, y: sim.nodes[i]!.y })
    // A hub's relationship type is the one of the step that reaches it.
    const hopOfNode = (i: number) => steps[i - 1]?.hop ?? steps[i]?.hop
    const ground = props.route.source === 'wikidata' ? COLORS.backgroundWikidata : COLORS.background

    p.background(ground)

    // Each connection as its centre line (a curve through its hub, or a straight lone step) and its bundle.
    const connections = connectionsOf(props.route).map((connection, i) => {
      const points = connection.hub === null
        ? linePoints(at(connection.from), at(connection.to))
        : curvePoints(at(connection.from), at(connection.hub), at(connection.to))
      const weight = Math.max(...connection.steps.map(s => weightOf(steps[s])))
      return { ...connection, points, normals: normalsOf(points), halfWidth: bundleHalfWidth(weight, unit), bundle: bundles[i]! }
    })

    // Hover: a node wins over a connection, so nodes stay easy to point at. A dragged node stays "hovered".
    const pointing = !exporting && mouseOnCanvas()
    const pointedNode = exporting ? -1 : dragging >= 0 ? dragging : pointing ? nodeAt(p.mouseX, p.mouseY) : -1
    let pointedConnection = -1
    if (pointedNode < 0 && pointing) {
      connections.forEach((connection, i) => {
        if (distanceToPolyline(p.mouseX, p.mouseY, connection.points) <= connection.halfWidth * 0.8 + 4) pointedConnection = i
      })
    }
    // Tell the side panel what the mouse points at (only when it changes: this runs every frame).
    const pointed = pointedNode >= 0
      ? { nodes: [pointedNode], steps: [] }
      : pointedConnection >= 0
        ? { nodes: [], steps: connections[pointedConnection]!.steps }
        : { nodes: [], steps: [] }
    if (!exporting && (pointed.nodes.join() !== canvasHighlight.value.nodes.join() || pointed.steps.join() !== canvasHighlight.value.steps.join())) {
      canvasHighlight.value = pointed
    }
    // Without a mouse on the canvas, a row hovered in the side panel is shown as hovered.
    let hoveredNode = pointedNode
    let hoveredConnection = pointedConnection
    const fromPanel = exporting ? null : panelHighlight.value
    if (hoveredNode < 0 && hoveredConnection < 0 && fromPanel) {
      if (fromPanel.kind === 'node') hoveredNode = fromPanel.index
      else hoveredConnection = connections.findIndex(connection => connection.steps.includes(fromPanel.index))
    }

    // The path of every thread, at this moment.
    const threadPaths = connections.map(connection => connection.bundle.threads.map(thread =>
      threadPath(connection.points, connection.normals, thread, connection.halfWidth, connection.hub !== null, time, swayNoise)))
    /** The step a position t (0–1) on a connection belongs to: the first half or the second. */
    const stepAt = (connection: typeof connections[number], t: number) =>
      steps[connection.steps[connection.steps.length === 2 && t > 0.5 ? 1 : 0]!]!
    // Particles flow from the start work towards the end work, along their thread.
    const particles = connections.flatMap((connection, i) => connection.bundle.particles.map((particle) => {
      const t = (particle.phase + time * particle.speed) % 1
      return { ...pointAt(threadPaths[i]![particle.thread]!, t), step: stepAt(connection, t), size: particle.size * (unit / 18) }
    }))

    // Trails: the particles also paint into a layer that fades a little every frame.
    if (!trails || trails.width !== p.width || trails.height !== p.height) {
      trails?.remove()
      trails = p.createGraphics(p.width, p.height)
    }
    if (animating) {
      // Fade a little every frame. Faint leftovers would round back to themselves forever (8-bit alpha), so
      // every 20th frame fades harder and clears them.
      trails.erase(p.frameCount % 20 === 0 ? 80 : 18, 0)
      trails.rect(0, 0, trails.width, trails.height)
      trails.noErase()
      trails.noStroke()
      for (const particle of particles) {
        trails.fill(withAlpha(HOP_COLOR[particle.step.hop], 140))
        trails.circle(particle.x, particle.y, particle.size * 0.9)
      }
      p.image(trails, 0, 0)
    }
    else if (overlay.value) {
      trails.clear()
    }

    // Threads (goal 2): colour = relationship type; how many and how wide the bundle opens = predicate weight.
    // Each thread is drawn as the halves of its connection, each in the style of its own step: woven lines on DMG,
    // stippled dots where the step goes through Wikidata.
    p.noFill()
    connections.forEach((connection, i) => {
      const hovered = i === hoveredConnection
      connection.bundle.threads.forEach((thread, k) => {
        const path = threadPaths[i]![k]!
        const half = Math.floor(path.length / 2)
        const parts = connection.steps.length === 2 ? [path.slice(0, half + 1), path.slice(half)] : [path]
        parts.forEach((part, h) => {
          const step = steps[connection.steps[h]!]!
          const stippled = step.source === 'wikidata'
          p.stroke(withAlpha(HOP_COLOR[step.hop], 255 * Math.min(1, thread.alpha * (hovered ? 1.5 : 1) * (stippled ? 1.3 : 1))))
          p.strokeWeight((thread.width + (hovered ? 0.8 : 0)) * (stippled ? 1.6 : 1))
          p.strokeCap(p.ROUND)
          context().setLineDash(stippled ? [0.1, 4 + thread.width * 2] : [])
          p.beginShape()
          for (const point of part) p.vertex(point.x, point.y)
          p.endShape()
        })
      })
    })
    context().setLineDash([])

    // Particle heads: a soft glow and a bright core (hidden in the overlay, where the labels need the room).
    if (!overlay.value) {
      p.noStroke()
      for (const particle of particles) {
        const color = HOP_COLOR[particle.step.hop]
        p.fill(withAlpha(color, 50))
        p.circle(particle.x, particle.y, particle.size * 2.6)
        p.fill(color)
        if (particle.step.source === 'wikidata') p.square(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size)
        else p.circle(particle.x, particle.y, particle.size)
      }
    }

    nodes.forEach((node, i) => {
      const { x, y } = at(i)
      const r = radiusOf(node, unit)
      if (node.kind === 'work') {
        const petalColors = [...new Set([steps[i - 1]?.hop, steps[i]?.hop].filter(hop => hop !== undefined))].map(hop => HOP_COLOR[hop])
        drawWork(node, x, y, r, petalColors, i === 0 || i === nodes.length - 1, i === hoveredNode, ground)
      }
      else {
        drawHub(node, hopOfNode(i), x, y, r, i === hoveredNode, ground)
      }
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
    if (exporting) {
      // The saved image names its route instead of explaining the controls.
      p.fill(COLORS.label)
      footer(nodes.map(node => node.label).join('  →  '))
    }
    else if (hoveredNode >= 0) {
      const node = nodes[hoveredNode]!
      p.fill(COLORS.label)
      footer(`${node.label}  ·  ${KIND_LABEL[node.kind]} (${node.source === 'dmg' ? 'DMG' : 'Wikidata'})  ·  klik om te openen`)
      p.cursor(dragging >= 0 ? 'grabbing' : pointedNode >= 0 ? 'grab' : p.ARROW)
    }
    else if (hoveredConnection >= 0) {
      const connection = connections[hoveredConnection]!
      const step = steps[connection.steps[0]!]!
      const via = connection.hub === null ? '' : `via ${nodes[connection.hub]!.label}  ·  `
      p.fill(COLORS.label)
      footer(`${via}${HOP_LABEL[step.hop]}  ·  gewicht ${(step.weight ?? FALLBACK_WEIGHT).toFixed(2)}  ·  ${sharedByLabel(step.hubWorks)}`)
      p.cursor(p.ARROW)
    }
    else {
      p.fill(COLORS.muted)
      footer(overlay.value
        ? 'Semantic Overlay: simulatie gepauzeerd · sleep knopen om de labels te ordenen'
        : `${props.route.hops} stappen · wijs een knoop of verbinding aan, sleep een knoop of klik om hem te openen`)
      p.cursor(p.ARROW)
    }
  }
}

async function exportArtwork(): Promise<{ png: string, positions: NodePosition[] }> {
  const canvas = container.value?.querySelector('canvas')
  if (!sketch || !canvas) throw new Error('The canvas is not ready yet')
  exporting = true
  try {
    // Draw one clean frame right now and capture it before the next regular frame replaces it.
    await sketch.redraw()
    const png = canvas.toDataURL('image/png')
    const sim = simulation!
    const clamp = (v: number) => Math.min(Math.max(v, 0), 1)
    const positions = props.route.nodes.map((node, i) => ({
      id: node.id,
      x: clamp(sim.nodes[i]!.x / sketch!.width),
      y: clamp(sim.nodes[i]!.y / sketch!.height),
    }))
    return { png, positions }
  }
  finally {
    exporting = false
  }
}

onMounted(async () => {
  const { default: P5 } = await import('p5')
  if (disposed || !container.value) return
  sketch = new P5(createSketch, container.value)
  emit('ready', { exportArtwork })
  // Goal 1: follow the size of the container (window resize, sidebar, rotation), not only window events.
  resizeObserver = new ResizeObserver(() => {
    const { width, height } = canvasSize()
    if (sketch && (sketch.width !== width || sketch.height !== height)) {
      sketch.resizeCanvas(width, height)
      simulation?.resize(width, height)
      if (holding.value && simulation) simulation.asleep = true
    }
  })
  resizeObserver.observe(container.value)
  document.addEventListener('fullscreenchange', onFullscreenChange)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  disposed = true
  resizeObserver?.disconnect()
  sketch?.remove()
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  window.removeEventListener('keydown', onKeydown)
  if (expanded.value) collapse()
})
</script>

<template>
  <div
    ref="block"
    class="canvas-block"
    :class="{ expanded }"
    :role="expanded ? 'dialog' : undefined"
    :aria-modal="expanded ? 'true' : undefined"
    :aria-label="expanded ? 'Vergroot canvas' : undefined"
  >
    <div class="stage">
      <div
        ref="container"
        class="semantic-canvas"
        role="img"
        :aria-label="`Semantisch canvas: ${props.route.nodes.map(n => n.label).join(' → ')}`"
      />

      <!-- Expanded view: the route as text beside the canvas. Hovering a row highlights it on the canvas. -->
      <aside
        v-if="expanded"
        class="route-panel"
        aria-label="Route als tekst"
      >
        <h2>{{ props.route.nodes[0]?.label }} → {{ props.route.nodes.at(-1)?.label }}</h2>
        <p class="panel-meta">
          {{ props.route.hops }} stappen · via {{ props.route.source === 'dmg' ? 'Design Museum Gent' : 'Wikidata' }}
        </p>
        <ol>
          <template
            v-for="(node, i) in props.route.nodes"
            :key="node.id + i"
          >
            <li
              class="panel-node"
              :class="[node.kind === 'work' ? 'work' : 'hub', { active: canvasHighlight.nodes.includes(i) }]"
              @mouseenter="panelHighlight = { kind: 'node', index: i }"
              @mouseleave="panelHighlight = null"
              @focusin="panelHighlight = { kind: 'node', index: i }"
              @focusout="panelHighlight = null"
            >
              <img
                v-if="node.image"
                :src="node.image.src"
                alt=""
                class="thumb"
                loading="lazy"
              >
              <span
                v-else
                class="marker"
                :class="node.kind"
                :style="{ '--marker': node.kind === 'work' ? (node.source === 'wikidata' ? COLORS.wikidata : COLORS.work) : HOP_COLOR[(props.route.steps[i - 1] ?? props.route.steps[i])!.hop] }"
              />
              <span class="text">
                <a
                  :href="node.page ?? node.id"
                  target="_blank"
                  rel="noopener"
                >{{ node.label }}</a>
                <span class="kind">
                  {{ node.kind === 'work' ? 'werk' : HOP_LABEL[(props.route.steps[i - 1] ?? props.route.steps[i])!.hop] }}
                  · {{ node.source === 'dmg' ? 'DMG' : 'Wikidata' }}
                </span>
              </span>
            </li>
            <li
              v-if="props.route.steps[i]"
              class="panel-step"
              :class="{ active: canvasHighlight.steps.includes(i) }"
              :style="{ '--hop': HOP_COLOR[props.route.steps[i]!.hop] }"
              @mouseenter="panelHighlight = { kind: 'step', index: i }"
              @mouseleave="panelHighlight = null"
            >
              <span class="bar" />
              <span>
                {{ HOP_LABEL[props.route.steps[i]!.hop] }}
                · gewicht {{ (props.route.steps[i]!.weight ?? FALLBACK_WEIGHT).toFixed(2) }}
                <span class="shared">{{ sharedByLabel(props.route.steps[i]!.hubWorks) }}</span>
              </span>
            </li>
          </template>
        </ol>
        <section
          v-if="photoCredits.length"
          class="panel-credits"
        >
          <h3>Fotocredits</h3>
          <ul>
            <li
              v-for="credit in photoCredits"
              :key="credit.id"
            >
              {{ credit.work }}<template v-if="credit.credit">
                · {{ credit.credit }}
              </template><template v-if="credit.license">
                · <a
                  :href="credit.license"
                  target="_blank"
                  rel="noopener license"
                >{{ licenseLabel(credit.license) }}</a>
              </template>
            </li>
          </ul>
        </section>
      </aside>
    </div>

    <div class="toolbar">
      <button
        v-if="compositionChanged"
        type="button"
        class="restore"
        @click="restoreComposition"
      >
        <Icon name="lucide:undo-2" />
        Herstel compositie
      </button>
      <details
        v-if="props.credits && photoCredits.length && !expanded"
        class="credits"
      >
        <summary>
          <Icon name="lucide:camera" />
          Fotocredits ({{ photoCredits.length }})
        </summary>
        <ul>
          <li
            v-for="credit in photoCredits"
            :key="credit.id"
          >
            <a
              :href="credit.page"
              target="_blank"
              rel="noopener"
            >{{ credit.work }}</a>
            <template v-if="credit.credit">
              · {{ credit.credit }}
            </template>
            <template v-if="credit.license">
              · <a
                :href="credit.license"
                target="_blank"
                rel="noopener license"
              >{{ licenseLabel(credit.license) }}</a>
            </template>
          </li>
        </ul>
      </details>
      <button
        type="button"
        class="overlay-toggle"
        :aria-pressed="overlay"
        @click="overlay = !overlay"
      >
        <Icon :name="overlay ? 'lucide:play' : 'lucide:tags'" />
        {{ overlay ? 'Hervat simulatie' : 'Semantic Overlay' }}
      </button>
      <button
        type="button"
        class="expand-toggle"
        :aria-pressed="expanded"
        @click="expanded ? collapse() : expand()"
      >
        <Icon :name="expanded ? 'lucide:minimize-2' : 'lucide:maximize-2'" />
        {{ expanded ? 'Sluiten' : 'Vergroot' }}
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
  background: #141716;
}
.semantic-canvas :deep(canvas) { display: block; }
.canvas-block { display: flex; flex-direction: column; gap: 0.5rem; }
.toolbar { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: flex-end; gap: 0.5rem 1rem; }
.credits { flex: 1; min-width: 14rem; color: var(--muted); font-size: 0.8rem; }
.credits summary { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.45rem 0; cursor: pointer; }
.credits ul { margin: 0.25rem 0 0; padding-left: 1.1rem; }
.credits li { margin: 0.15rem 0; }
.credits a { color: inherit; }
.overlay-toggle, .expand-toggle, .restore {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--surface);
  color: var(--accent);
  font-weight: 600;
}
.overlay-toggle[aria-pressed="true"] { background: var(--accent); color: var(--on-accent); }

/* ---- expanded view: the whole window, canvas left, route as text right */
.canvas-block.expanded {
  position: fixed;
  inset: 0;
  z-index: 100;
  padding: 1rem;
  background: var(--bg);
}
.expanded .stage {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 22rem;
  gap: 1rem;
}
.expanded .semantic-canvas { height: 100%; min-height: 0; }
.route-panel {
  overflow-y: auto;
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
}
.route-panel h2 { margin: 0; font-size: 1rem; line-height: 1.35; }
.panel-meta { margin: 0.25rem 0 0.75rem; color: var(--muted); font-size: 0.85rem; }
.route-panel ol { list-style: none; margin: 0; padding: 0; }
.panel-node {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 6px;
}
.panel-node.work { border-color: var(--line); }
.panel-node.active, .panel-node:hover, .panel-step.active, .panel-step:hover { border-color: var(--accent); background: var(--accent-soft); }
.thumb { flex: none; width: 2.6rem; height: 2.6rem; border-radius: 50%; object-fit: cover; background: #fff; }
.marker { flex: none; width: 0.8rem; height: 0.8rem; margin: 0 0.4rem; border: 2px solid var(--marker); background: var(--surface); }
.marker.work { width: 2.6rem; height: 2.6rem; margin: 0; border-radius: 50%; background: var(--marker); }
.marker.concept { transform: rotate(45deg); }
.marker.agent { border-radius: 2px; }
.marker.place { border-radius: 50% 50% 2px 50%; }
.text { display: flex; flex-direction: column; min-width: 0; }
.text a { color: inherit; font-weight: 600; text-decoration-color: var(--line); overflow-wrap: anywhere; }
.kind, .shared { color: var(--muted); font-size: 0.8rem; }
.shared { display: block; }
.panel-step {
  display: flex;
  align-items: stretch;
  gap: 0.6rem;
  margin: 0.1rem 0;
  padding: 0.25rem 0.5rem 0.25rem 1.5rem;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 0.85rem;
}
.panel-step .bar { flex: none; width: 3px; border-radius: 2px; background: var(--hop); }
.panel-credits { margin-top: 1rem; color: var(--muted); font-size: 0.75rem; }
.panel-credits h3 { margin: 0 0 0.25rem; font-size: 0.8rem; }
.panel-credits ul { margin: 0; padding-left: 1rem; }
.panel-credits a { color: inherit; }

/* Narrow windows: the panel goes below the canvas and the whole view scrolls. */
@media (max-width: 52rem) {
  .canvas-block.expanded { overflow-y: auto; }
  .expanded .stage { flex: none; grid-template-columns: 1fr; grid-template-rows: 65vh auto; }
  .route-panel { overflow: visible; }
}
</style>
