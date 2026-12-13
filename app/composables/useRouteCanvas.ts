import type p5 from 'p5'
import type { Ref } from 'vue'
import type { NodePosition } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import { canvasSize, compositionOf, placeComposition } from '~/utils/canvas/layout'
import { createCanvasKeys } from '~/utils/canvas/keyboard'
import { createRouteSketch } from '~/utils/canvas/sketch'
import type { CanvasApi, CanvasHighlight, PanelHighlight } from '~/utils/canvas/types'

interface Options {
  route: () => Route
  positions: () => NodePosition[] | undefined
  /** Fill the container's height instead of following the width. */
  fill: Ref<boolean>
  onReady: (api: CanvasApi) => void
}

/** Runs the p5 sketch of a route inside `container`. Client-only: p5 is imported on mount. */
export function useRouteCanvas(container: Ref<HTMLElement | null>, options: Options) {
  const overlay = ref(false)
  /** A saved composition is shown untouched: resizing scales it, but the physics stay off. */
  const holding = ref(false)
  const selected = ref(-1)
  const panelHighlight = ref<PanelHighlight>(null)
  const canvasHighlight = shallowRef<CanvasHighlight>({ nodes: [], steps: [] })

  const composition = () => {
    const positions = options.positions()
    return positions?.length === options.route().nodes.length ? positions : undefined
  }
  const compositionChanged = computed(() => !!composition() && !holding.value)

  const { sketch, scene } = createRouteSketch({
    route: options.route,
    composition,
    size: () => canvasSize(container.value, options.fill.value),
    overlay,
    holding,
    selected,
    panelHighlight,
    canvasHighlight,
  })
  const keys = createCanvasKeys({ route: options.route, scene, selected, holding })
  let instance: p5 | undefined
  let resizeObserver: ResizeObserver | undefined
  let disposed = false

  watch(overlay, (on) => {
    if (on) return
    holding.value = false
    scene.simulation?.wake()
  })

  function restoreComposition() {
    const positions = composition()
    if (!scene.simulation || !instance || !positions) return
    placeComposition(scene.simulation, positions, instance.width, instance.height)
    holding.value = true
  }

  async function exportArtwork() {
    const canvas = container.value?.querySelector('canvas')
    if (!instance || !canvas || !scene.simulation) throw new Error('The canvas is not ready yet')
    scene.exporting = true
    try {
      await instance.redraw()
      return {
        png: canvas.toDataURL('image/png'),
        positions: compositionOf(scene.simulation, instance.width, instance.height),
      }
    }
    finally {
      scene.exporting = false
    }
  }

  function followSize() {
    const { width, height } = canvasSize(container.value, options.fill.value)
    if (!instance || (instance.width === width && instance.height === height)) return
    instance.resizeCanvas(width, height)
    scene.simulation?.resize(width, height)
    if (holding.value && scene.simulation) scene.simulation.asleep = true
  }

  onMounted(async () => {
    const { default: P5 } = await import('p5')
    if (disposed || !container.value) return
    instance = new P5(sketch, container.value)
    resizeObserver = new ResizeObserver(followSize)
    resizeObserver.observe(container.value)
    options.onReady({ exportArtwork })
  })

  onBeforeUnmount(() => {
    disposed = true
    resizeObserver?.disconnect()
    instance?.remove()
  })

  return {
    overlay,
    selected,
    panelHighlight,
    canvasHighlight,
    compositionChanged,
    restoreComposition,
    onKeydown: keys.onKeydown,
    releaseSelection: keys.release,
  }
}
