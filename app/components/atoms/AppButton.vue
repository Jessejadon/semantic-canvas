<script setup lang="ts">
const props = withDefaults(defineProps<{
  variant?: 'primary' | 'outline' | 'ghost' | 'quiet'
  size?: 'md' | 'sm'
  icon?: string
  /** Makes it a toggle button. */
  pressed?: boolean
  type?: 'button' | 'submit'
}>(), { variant: 'outline', size: 'md', icon: undefined, pressed: undefined, type: 'button' })
</script>

<template>
  <button
    :type="props.type"
    class="app-button"
    :class="[props.variant, props.size, { pressed: props.pressed }]"
    :aria-pressed="props.pressed"
  >
    <Icon
      v-if="props.icon"
      :name="props.icon"
    />
    <slot />
  </button>
</template>

<style scoped>
.app-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  border: 1px solid var(--accent);
  border-radius: 6px;
  font-weight: 600;
}
.md { padding: 0.6rem 1.1rem; }
.sm { padding: 0.4rem 0.9rem; }
.primary, .pressed { background: var(--accent); color: var(--on-accent); }
.outline:not(.pressed) { background: var(--surface); color: var(--accent); }
.ghost { border-color: currentcolor; background: transparent; color: inherit; }
.quiet { border-color: var(--line); background: var(--surface); color: var(--fg); font-weight: 400; }
</style>
