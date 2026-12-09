<script setup lang="ts">
import type { Route } from '#shared/types/route'

const props = defineProps<{
  route: Route
  index: number
  active: boolean
}>()

const node = computed(() => props.route.nodes[props.index]!)
</script>

<template>
  <li
    class="panel-node"
    :class="{ work: node.kind === 'work', active: props.active }"
  >
    <NodeMarker
      :node="node"
      :color="nodeColor(props.route, props.index)"
    />
    <span class="text">
      <a
        :href="node.page ?? node.id"
        target="_blank"
        rel="noopener"
      >{{ node.label }}</a>
      <span class="type">{{ nodeTypeLabel(props.route, props.index) }} · {{ SOURCE_LABEL[node.source] }}</span>
    </span>
  </li>
</template>

<style scoped>
.panel-node {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.5rem;
  border: 1px solid transparent;
  border-radius: 6px;
}
.work { border-color: var(--line); }
.active, .panel-node:hover { border-color: var(--accent); background: var(--accent-soft); }
.text { display: flex; flex-direction: column; min-width: 0; }
a { color: inherit; font-weight: 600; text-decoration-color: var(--line); overflow-wrap: anywhere; }
.type { color: var(--muted); font-size: 0.8rem; }
</style>
