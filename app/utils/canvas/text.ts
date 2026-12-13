import type p5 from 'p5'
import type { Route } from '#shared/types/route'
import { separationForHops, type ForceSimulation } from '~/utils/forceSimulation'
import { HOP_LABEL, SOURCE_LABEL } from '#shared/utils/labels'
import { HOP_COLOR, MUTED_COLOR, nodeColor, nodeTypeLabel } from '~/utils/routeStyle'
import { radiusOf } from './layout'

export const TEXT_COLOR = '#ecebe6'
const CARD_COLOR = '#1f2322'
const FOOTER_HEIGHT = 28

interface Box { x: number, y: number, w: number, h: number }

const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

export function fitText(p: p5, text: string, maxWidth: number): string {
  if (p.textWidth(text) <= maxWidth) return text
  let cut = text
  while (cut.length > 1 && p.textWidth(`${cut}…`) > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

export function drawLegend(p: p5, route: Route) {
  const hops = [...new Set(route.steps.map(step => step.hop))]
  p.textSize(12)
  p.textAlign(p.LEFT, p.CENTER)
  hops.forEach((hop, i) => {
    const y = 16 + i * 18
    p.stroke(HOP_COLOR[hop])
    p.strokeWeight(4)
    p.line(12, y, 32, y)
    p.noStroke()
    p.fill(TEXT_COLOR)
    p.text(HOP_LABEL[hop], 40, y)
  })
  p.fill(MUTED_COLOR)
  p.text('breder en dichter = zeldzamer verband', 12, 16 + hops.length * 18)
}

export function drawPhysicsInfo(p: p5, sim: ForceSimulation) {
  const { hops } = sim.params
  p.noStroke()
  p.fill(MUTED_COLOR)
  p.textSize(12)
  p.textAlign(p.RIGHT, p.TOP)
  p.text(`${hops} graden van scheiding`, p.width - 12, 10)
  p.text(`zwaartekracht ${sim.gravity.toFixed(4)} · afstand werken ${Math.round(separationForHops(hops) * 100)}%`, p.width - 12, 26)
}

/** `text` is shortened to fit; `keep` (the controls) stays whole, so a long title can't push them off. */
export function drawFooter(p: p5, text: string, color: string, keep = '') {
  p.noStroke()
  p.fill(color)
  p.textSize(13)
  p.textStyle(p.NORMAL)
  p.textAlign(p.LEFT, p.BOTTOM)
  const room = p.width - 24 - p.textWidth(keep)
  const line = room > 60 ? fitText(p, text, room) + keep : fitText(p, text + keep, p.width - 24)
  p.text(line, 12, p.height - 10)
}

/** A card per node, on the first side of it that covers nothing else (or else the side that covers least). */
export function drawOverlayLabels(p: p5, route: Route, sim: ForceSimulation, unit: number) {
  const titleSize = 13
  const metaSize = 11
  const padding = 6
  const gap = 6
  const maxWidth = Math.min(220, p.width * 0.3)
  const nodeBoxes: Box[] = route.nodes.map((node, i) => {
    const r = radiusOf(node, unit)
    return { x: sim.nodes[i]!.x - r, y: sim.nodes[i]!.y - r, w: r * 2, h: r * 2 }
  })
  const placed: Box[] = [{ x: 0, y: p.height - FOOTER_HEIGHT, w: p.width, h: FOOTER_HEIGHT }]
  const clamp = (box: Box): Box => ({
    ...box,
    x: Math.min(Math.max(box.x, 4), p.width - box.w - 4),
    y: Math.min(Math.max(box.y, 4), p.height - box.h - 4),
  })

  route.nodes.forEach((node, i) => {
    const { x, y } = sim.nodes[i]!
    const r = radiusOf(node, unit)
    const meta = `${nodeTypeLabel(route, i)} · ${SOURCE_LABEL[node.source]}`
    p.textSize(titleSize)
    p.textStyle(p.BOLD)
    const title = fitText(p, node.label, maxWidth - padding * 2)
    const titleWidth = p.textWidth(title)
    p.textStyle(p.NORMAL)
    p.textSize(metaSize)
    const w = Math.max(titleWidth, p.textWidth(meta)) + padding * 2
    const h = titleSize + metaSize + padding * 2 + 3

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

    p.stroke(nodeColor(route, i))
    p.strokeWeight(1.5)
    p.fill(CARD_COLOR)
    p.rect(box.x, box.y, box.w, box.h, 4)
    p.noStroke()
    p.textAlign(p.LEFT, p.TOP)
    p.fill(TEXT_COLOR)
    p.textSize(titleSize)
    p.textStyle(p.BOLD)
    p.text(title, box.x + padding, box.y + padding)
    p.textStyle(p.NORMAL)
    p.fill(MUTED_COLOR)
    p.textSize(metaSize)
    p.text(meta, box.x + padding, box.y + padding + titleSize + 3)
  })
}
