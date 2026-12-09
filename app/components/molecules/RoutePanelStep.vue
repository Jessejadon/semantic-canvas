<script setup lang="ts">
import type { RouteStep } from '#shared/types/route'

const props = defineProps<{
  step: RouteStep
  active: boolean
}>()
</script>

<template>
  <li
    class="panel-step"
    :class="{ active: props.active }"
    :style="{ '--hop': HOP_COLOR[props.step.hop] }"
  >
    <span class="bar" />
    <span>
      {{ HOP_LABEL[props.step.hop] }} · gewicht {{ stepWeight(props.step).toFixed(2) }}
      <span class="shared">{{ sharedByLabel(props.step.hubWorks) }}</span>
    </span>
  </li>
</template>

<style scoped>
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
.active, .panel-step:hover { border-color: var(--accent); background: var(--accent-soft); }
.bar { flex: none; width: 3px; border-radius: 2px; background: var(--hop); }
.shared { display: block; color: var(--muted); font-size: 0.8rem; }
</style>
