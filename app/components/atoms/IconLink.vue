<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

const props = defineProps<{
  to: RouteLocationRaw
  icon?: string
  trailingIcon?: string
}>()
</script>

<template>
  <NuxtLink
    :to="props.to"
    class="icon-link"
  >
    <Icon
      v-if="props.icon"
      :name="props.icon"
    />
    <slot />
    <Icon
      v-if="props.trailingIcon"
      :name="props.trailingIcon"
    />
  </NuxtLink>
</template>

<style scoped>
.icon-link { display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent); font-weight: 600; }
</style>
