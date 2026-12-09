<script setup lang="ts">
const props = defineProps<{
  icon?: string
  busy?: boolean
}>()
</script>

<template>
  <button
    type="button"
    class="text-button"
    :class="{ 'with-icon': props.icon }"
    :disabled="props.busy"
  >
    <Icon
      v-if="props.icon"
      :name="props.icon"
      :class="{ spinning: props.busy }"
    />
    <slot />
  </button>
</template>

<style scoped>
.text-button { padding: 0; border: 0; background: none; color: var(--accent); text-decoration: underline; }
.with-icon { display: inline-flex; align-items: center; gap: 0.3rem; }
.text-button:disabled { cursor: wait; }
.spinning { animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinning { animation: none; } }
</style>
