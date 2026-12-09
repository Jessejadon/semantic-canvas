<script setup lang="ts">
const props = defineProps<{
  tone: 'warn' | 'error'
  title: string
  icon?: string
}>()
</script>

<template>
  <div
    class="alert"
    :class="props.tone"
    role="alert"
  >
    <strong class="title">
      <Icon
        v-if="props.icon"
        :name="props.icon"
      />
      {{ props.title }}
    </strong>
    <slot />
  </div>
</template>

<style scoped>
.alert { padding: 0.75rem 1rem; border: 1px solid; border-radius: 6px; }
.title { display: inline-flex; align-items: center; gap: 0.35rem; }
.alert :slotted(p) { margin: 0.25rem 0 0.6rem; }
.warn { border-color: var(--warn-line); background: var(--warn-bg); color: var(--warn-fg); }
.error { border-color: var(--error-line); background: var(--error-bg); color: var(--error-fg); }
</style>
