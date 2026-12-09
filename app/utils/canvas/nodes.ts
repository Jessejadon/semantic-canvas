import type p5 from 'p5'
import type { Route, RouteNode } from '#shared/types/route'
import { glyphStyle, type GlyphStyle } from '~/utils/routeArt'

type Photo = Awaited<ReturnType<p5['loadImage']>>
interface PhotoEntry { image?: Photo, loadedAt: number }

const PHOTO_FADE_MS = 500

export interface WorkLook {
  ringColors: string[]
  core: string
  ground: string
  /** The route's two ends get a halo. */
  end: boolean
  hovered: boolean
  time: number
}

export function createNodePainter(p: p5) {
  const photos = new Map<string, PhotoEntry>()
  const context = () => p.drawingContext as CanvasRenderingContext2D
  const dashed = (node: RouteNode, dash: number[]) => context().setLineDash(node.source === 'wikidata' ? dash : [])

  /** p5 requests images with CORS, which keeps the canvas exportable as PNG. */
  function loadPhotos(route: Route) {
    for (const node of route.nodes) {
      const src = node.image?.src
      if (!src || photos.has(src)) continue
      const entry: PhotoEntry = { loadedAt: 0 }
      photos.set(src, entry)
      p.loadImage(src)
        .then((image) => {
          entry.image = image
          entry.loadedAt = p.millis()
        })
        .catch(() => {})
    }
  }

  /** The shape tells the kind: square maker, triangle place, diamond concept. */
  function drawHub(node: RouteNode, color: string, x: number, y: number, r: number, hovered: boolean, ground: string) {
    p.stroke(color)
    p.strokeWeight(hovered ? 4 : 2.5)
    p.fill(ground)
    dashed(node, [4, 3])
    if (node.kind === 'agent') p.square(x - r * 0.85, y - r * 0.85, r * 1.7, 3)
    else if (node.kind === 'place') p.triangle(x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8)
    else p.quad(x, y - r, x + r, y, x, y + r, x - r, y)
    context().setLineDash([])
  }

  function drawWork(node: RouteNode, x: number, y: number, r: number, look: WorkLook) {
    const glyph = glyphStyle(node.id)
    const photo = node.image ? photos.get(node.image.src) : undefined
    p.push()
    p.translate(x, y)
    if (look.end || look.hovered) {
      p.noFill()
      p.stroke(look.core)
      p.strokeWeight(look.hovered ? 2.5 : 1)
      p.circle(0, 0, r * (look.end ? 2.45 : 2.25))
    }
    if (photo?.image) drawPhoto(node, photo.image, photo.loadedAt, glyph, r, look)
    else drawRosette(node, glyph, r, look)
    p.pop()
  }

  function drawPhoto(node: RouteNode, image: Photo, loadedAt: number, glyph: GlyphStyle, r: number, look: WorkLook) {
    const ringWidth = r * 0.16
    const gap = 0.14
    const turn = glyph.rotation + glyph.spin * look.time
    const arc = (Math.PI * 2) / glyph.petals
    p.noFill()
    p.strokeCap(p.SQUARE)
    p.strokeWeight(ringWidth)
    for (let k = 0; k < glyph.petals; k++) {
      const start = turn + k * arc
      p.stroke(look.ringColors[k % look.ringColors.length] ?? look.core)
      p.arc(0, 0, (r - ringWidth / 2) * 2, (r - ringWidth / 2) * 2, start + gap / 2, start + arc - gap / 2)
    }
    p.strokeCap(p.ROUND)

    const inner = r - ringWidth - 2
    p.noStroke()
    p.fill(look.core)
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

    const wikidata = node.source === 'wikidata'
    p.noFill()
    p.stroke(wikidata ? look.core : look.ground)
    p.strokeWeight(wikidata ? 2 : 1.5)
    dashed(node, [4, 3])
    p.circle(0, 0, inner * 2)
    ctx.setLineDash([])
  }

  function drawRosette(node: RouteNode, glyph: GlyphStyle, r: number, look: WorkLook) {
    p.push()
    p.rotate(glyph.rotation + glyph.spin * look.time)
    p.noStroke()
    for (let k = 0; k < glyph.petals; k++) {
      const color = p.color(look.ringColors[k % look.ringColors.length] ?? look.core)
      color.setAlpha(190)
      p.fill(color)
      p.ellipse(r * (0.35 + 0.3 * glyph.reach), 0, r * (0.5 + 0.6 * glyph.reach), r * 0.42)
      p.rotate((Math.PI * 2) / glyph.petals)
    }
    p.fill(look.core)
    p.stroke(look.ground)
    p.strokeWeight(1.5)
    dashed(node, [3, 2])
    p.circle(0, 0, r * 1.05)
    context().setLineDash([])
    p.noStroke()
    p.fill(look.ground)
    p.circle(0, 0, r * 0.28)
    p.pop()
  }

  return { loadPhotos, drawHub, drawWork }
}
