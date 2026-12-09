<script setup lang="ts">
import type { WorkSearchResult } from '#shared/types/route'

const props = defineProps<{
  label: string
  /** The work on the other side, which a random pick must not return. */
  exclude?: string
}>()
const selected = defineModel<WorkSearchResult | null>({ default: null })

const { term, results, status, searched, clear } = useWorkSearch()
const randomStatus = ref<'idle' | 'loading' | 'error'>('idle')
const inputId = useId()

function choose(work: WorkSearchResult) {
  selected.value = work
  clear()
}

async function pickRandom() {
  randomStatus.value = 'loading'
  try {
    choose(await $fetch<WorkSearchResult>('/api/random-work', { query: props.exclude ? { exclude: props.exclude } : {} }))
    randomStatus.value = 'idle'
  }
  catch {
    randomStatus.value = 'error'
  }
}
</script>

<template>
  <div class="work-search">
    <div class="head">
      <label :for="inputId">{{ props.label }}</label>
      <TextButton
        icon="lucide:dices"
        :busy="randomStatus === 'loading'"
        @click="pickRandom"
      >
        Willekeurig
      </TextButton>
    </div>
    <HintText
      v-if="randomStatus === 'error'"
      error
    >
      Kon geen willekeurig werk ophalen.
    </HintText>

    <div
      v-if="selected"
      class="chosen"
    >
      <WorkLabel :work="selected" />
      <TextButton @click="selected = null">
        Wijzig
      </TextButton>
    </div>

    <template v-else>
      <input
        :id="inputId"
        v-model="term"
        type="search"
        autocomplete="off"
        placeholder="Titel of maker, bv. ‘vaas’ of ‘Wolfers’"
      >
      <HintText v-if="status === 'loading'">
        Zoeken…
      </HintText>
      <HintText
        v-else-if="status === 'error'"
        error
      >
        De collectie is niet bereikbaar.
      </HintText>
      <HintText v-else-if="searched && !results.length">
        Geen werken gevonden.
      </HintText>
      <ul
        v-if="results.length"
        class="results"
      >
        <li
          v-for="work in results"
          :key="work.id"
        >
          <button
            type="button"
            @click="choose(work)"
          >
            <WorkLabel :work="work" />
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.work-search { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
label { font-weight: 600; }
input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
  font: inherit;
}
input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.results {
  max-height: 16rem;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--surface);
}
.results button {
  display: block;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  color: inherit;
}
.results li:last-child button { border-bottom: 0; }
.results button:hover, .results button:focus-visible { background: var(--accent-soft); outline: none; }
.chosen {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--accent-soft);
}
</style>
