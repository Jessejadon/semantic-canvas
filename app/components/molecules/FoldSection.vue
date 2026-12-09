<script setup lang="ts">
const props = defineProps<{
  title: string
  icon: string
  open?: boolean
}>()
</script>

<template>
  <details
    class="fold"
    :open="props.open"
  >
    <summary>
      <h2>
        <Icon
          name="lucide:chevron-right"
          class="chevron"
        />
        <Icon :name="props.icon" />
        {{ props.title }}
      </h2>
      <slot name="summary" />
    </summary>
    <slot />
  </details>
</template>

<style scoped>
summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.75rem;
  cursor: pointer;
  list-style: none;
}
summary::-webkit-details-marker { display: none; }
.fold[open] summary { margin-bottom: 0.75rem; }
h2 { display: inline-flex; align-items: center; gap: 0.4rem; margin: 0; font-size: 1rem; }
.chevron { transition: transform 0.15s; }
.fold[open] .chevron { transform: rotate(90deg); }
</style>
