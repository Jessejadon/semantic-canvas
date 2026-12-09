<script setup lang="ts">
import type { SavedPair } from '#shared/types/route'

const props = defineProps<{ pair: SavedPair }>()
const emit = defineEmits<{ open: [], remove: [] }>()

const dateFormat = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<template>
  <li class="saved-pair">
    <button
      type="button"
      class="open"
      :title="`Zoek de route van ‘${props.pair.from.title}’ naar ‘${props.pair.to.title}’`"
      @click="emit('open')"
    >
      <WorkLabel
        :work="props.pair.from"
        truncate
      />
      <Icon
        name="lucide:arrow-right"
        class="arrow"
      />
      <WorkLabel
        :work="props.pair.to"
        truncate
      />
      <time
        class="date"
        :datetime="props.pair.savedAt"
      >{{ dateFormat.format(new Date(props.pair.savedAt)) }}</time>
    </button>
    <button
      type="button"
      class="remove"
      :aria-label="`Verwijder ‘${props.pair.from.title}’ → ‘${props.pair.to.title}’`"
      @click="emit('remove')"
    >
      <Icon name="lucide:trash-2" />
    </button>
  </li>
</template>

<style scoped>
.saved-pair { display: flex; align-items: stretch; gap: 0.4rem; }
.open {
  flex: 1;
  display: grid;
  grid-template-columns: 1fr auto 1fr auto;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: inherit;
}
.open:hover, .open:focus-visible { border-color: var(--accent); background: var(--accent-soft); outline: none; }
.arrow, .date { color: var(--muted); }
.date { font-size: 0.8rem; }
.remove {
  padding: 0 0.7rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  color: var(--muted);
}
.remove:hover, .remove:focus-visible { border-color: var(--error-fg); color: var(--error-fg); outline: none; }
@media (max-width: 40rem) {
  .open { grid-template-columns: 1fr; gap: 0.2rem; }
  .arrow { transform: rotate(90deg); }
}
</style>
