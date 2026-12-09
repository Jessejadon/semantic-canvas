<script setup lang="ts">
const props = withDefaults(defineProps<{ tone?: 'accent' | 'warn' }>(), { tone: 'accent' })
</script>

<template>
  <span
    class="pill"
    :class="props.tone"
  ><slot /></span>
</template>

<style scoped>
.pill { padding: 0.05rem 0.5rem; border-radius: 999px; font-size: 0.8rem; font-weight: 400; }
.accent { background: var(--accent-soft); color: var(--accent); }
.warn { background: var(--warn-bg); color: var(--warn-fg); }
</style>
