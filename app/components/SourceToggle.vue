<script setup lang="ts">
import type { DataSource } from '#shared/types/route'

// Goal 3 (Linked Data & SPARQL): switch the data source of the canvas between DMG and Wikidata.
const source = defineModel<DataSource>({ required: true })

const options: { value: DataSource, label: string }[] = [
  { value: 'dmg', label: 'Design Museum Gent' },
  { value: 'wikidata', label: 'Wikidata' },
]
</script>

<template>
  <fieldset class="toggle">
    <legend>Databron</legend>
    <label
      v-for="option in options"
      :key="option.value"
      :class="{ active: source === option.value }"
    >
      <input
        v-model="source"
        type="radio"
        name="source"
        :value="option.value"
      >
      {{ option.label }}
    </label>
  </fieldset>
</template>

<style scoped>
.toggle {
  display: inline-flex;
  margin: 0;
  padding: 0;
  border: 1px solid var(--accent);
  border-radius: 999px;
  overflow: hidden;
}
legend {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
label { padding: 0.45rem 1rem; cursor: pointer; color: var(--accent); }
label.active { background: var(--accent); color: var(--on-accent); }
label:has(input:focus-visible) { outline: 2px solid var(--fg); outline-offset: -3px; }
input { position: absolute; opacity: 0; pointer-events: none; }
</style>
