<script setup lang="ts">
import type { NodePosition } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'
import type { CanvasApi } from '~/utils/canvas/types'

const props = withDefaults(defineProps<{
  route: Route
  /** A saved composition to start from (0–1 of the canvas). */
  positions?: NodePosition[]
  /** Off where the page lists the photo credits itself. */
  credits?: boolean
}>(), { positions: undefined, credits: true })
const emit = defineEmits<{ ready: [api: CanvasApi] }>()

const block = ref<HTMLElement | null>(null)
const container = ref<HTMLElement | null>(null)

const { expanded, toggle: toggleExpanded } = useExpandedView(block)
const { overlay, panelHighlight, canvasHighlight, compositionChanged, restoreComposition } = useRouteCanvas(container, {
  route: () => props.route,
  positions: () => props.positions,
  fill: expanded,
  onReady: api => emit('ready', api),
})

const toolbarCredits = computed(() => props.credits && !expanded.value ? photoCreditsOf(props.route) : [])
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
      <RoutePanel
        v-if="expanded"
        :route="props.route"
        :highlight="canvasHighlight"
        @highlight="panelHighlight = $event"
      />
    </div>

    <CanvasToolbar
      v-model:overlay="overlay"
      :credits="toolbarCredits"
      :expanded="expanded"
      :can-restore="compositionChanged"
      @restore="restoreComposition"
      @toggle-expanded="toggleExpanded"
    />
  </div>
</template>

<style scoped>
.canvas-block { display: flex; flex-direction: column; gap: 0.5rem; }
.semantic-canvas {
  width: 100%;
  min-height: 260px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #141716;
}
.semantic-canvas :deep(canvas) { display: block; }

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

@media (max-width: 52rem) {
  .canvas-block.expanded { overflow-y: auto; }
  .expanded .stage { flex: none; grid-template-columns: 1fr; grid-template-rows: 65vh auto; }
}
</style>
