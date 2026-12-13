import type { Ref } from 'vue'
import type { Route } from '#shared/types/route'
import type { SketchScene } from './sketch'

const STEP = 12
const BIG_STEP = 48
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

interface Options {
  route: () => Route
  scene: SketchScene
  /** The keyboard-selected node, -1 for none. */
  selected: Ref<number>
  holding: Ref<boolean>
}

/** The keyboard alternative to dragging: pick a node with 1–9 or N/P, move it with the arrows. */
export function createCanvasKeys({ route, scene, selected, holding }: Options) {
  function select(index: number) {
    const nodes = scene.simulation?.nodes
    if (!nodes) return
    if (selected.value >= 0 && nodes[selected.value]) nodes[selected.value]!.pinned = false
    selected.value = index
    // Pinned while selected, so the springs don't pull it back between key presses.
    if (index >= 0 && nodes[index]) nodes[index]!.pinned = true
    scene.simulation!.wake()
  }

  function move(dx: number, dy: number) {
    const sim = scene.simulation
    const node = sim?.nodes[selected.value]
    if (!sim || !node) return
    holding.value = false
    node.x = Math.min(Math.max(node.x + dx, 0), sim.params.width)
    node.y = Math.min(Math.max(node.y + dy, 0), sim.params.height)
    node.vx = 0
    node.vy = 0
    sim.wake()
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const count = route().nodes.length
    const key = event.key.toLowerCase()
    const arrow = ARROWS[event.key]
    if (arrow) {
      if (selected.value < 0) select(0)
      else move(arrow[0] * (event.shiftKey ? BIG_STEP : STEP), arrow[1] * (event.shiftKey ? BIG_STEP : STEP))
    }
    else if (/^[1-9]$/.test(key) && Number(key) <= count) select(Number(key) - 1)
    else if (key === 'n') select((selected.value + 1) % count)
    else if (key === 'p') select((selected.value - 1 + count) % count)
    else if (event.key === 'Enter' && selected.value >= 0) {
      const node = route().nodes[selected.value]
      if (node) window.open(node.page ?? node.id, '_blank', 'noopener')
    }
    else if (event.key === 'Escape' && selected.value >= 0) {
      select(-1)
      // Otherwise Esc also closes the enlarged view.
      event.stopPropagation()
    }
    else return
    event.preventDefault()
  }

  return { onKeydown, release: () => select(-1) }
}
