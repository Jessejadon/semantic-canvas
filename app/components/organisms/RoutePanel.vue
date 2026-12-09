<script setup lang="ts">
import type { Route } from '#shared/types/route'
import type { CanvasHighlight, PanelHighlight } from '~/utils/canvas/types'

const props = defineProps<{
  route: Route
  /** What the mouse points at on the canvas. */
  highlight: CanvasHighlight
}>()
const emit = defineEmits<{ highlight: [row: PanelHighlight] }>()

const credits = computed(() => photoCreditsOf(props.route))
</script>

<template>
  <aside
    class="route-panel"
    aria-label="Route als tekst"
  >
    <h2>{{ routeTitle(props.route) }}</h2>
    <p class="meta">
      {{ props.route.hops }} stappen · via {{ SOURCE_NAME[props.route.source] }}
    </p>
    <ol>
      <template
        v-for="(node, i) in props.route.nodes"
        :key="node.id + i"
      >
        <RoutePanelNode
          :route="props.route"
          :index="i"
          :active="props.highlight.nodes.includes(i)"
          @mouseenter="emit('highlight', { kind: 'node', index: i })"
          @mouseleave="emit('highlight', null)"
          @focusin="emit('highlight', { kind: 'node', index: i })"
          @focusout="emit('highlight', null)"
        />
        <RoutePanelStep
          v-if="props.route.steps[i]"
          :step="props.route.steps[i]!"
          :active="props.highlight.steps.includes(i)"
          @mouseenter="emit('highlight', { kind: 'step', index: i })"
          @mouseleave="emit('highlight', null)"
        />
      </template>
    </ol>
    <section
      v-if="credits.length"
      class="credits"
    >
      <h3>Fotocredits</h3>
      <PhotoCreditList :credits="credits" />
    </section>
  </aside>
</template>

<style scoped>
.route-panel {
  overflow-y: auto;
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
}
h2 { margin: 0; font-size: 1rem; line-height: 1.35; }
.meta { margin: 0.25rem 0 0.75rem; color: var(--muted); font-size: 0.85rem; }
ol { margin: 0; padding: 0; list-style: none; }
.credits { margin-top: 1rem; font-size: 0.75rem; }
h3 { margin: 0 0 0.25rem; color: var(--muted); font-size: 0.8rem; }
@media (max-width: 52rem) {
  .route-panel { overflow: visible; }
}
</style>
