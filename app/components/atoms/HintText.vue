<script setup lang="ts">
const props = defineProps<{ error?: boolean }>()
</script>

<template>
  <p
    class="hint"
    :class="{ error: props.error }"
    :role="props.error ? 'alert' : undefined"
  >
    <slot />
  </p>
</template>

<style scoped>
.hint { margin: 0; color: var(--muted); font-size: 0.875rem; }
.error { color: var(--error-fg); }
</style>
