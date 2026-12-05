<script setup lang="ts">
import type { WorkSearchResult } from '#shared/types/route'

const props = defineProps<{ label: string }>()
const selected = defineModel<WorkSearchResult | null>({ default: null })

const term = ref('')
const results = ref<WorkSearchResult[]>([])
const status = ref<'idle' | 'loading' | 'error'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined
let latest = 0

watch(term, (value) => {
  clearTimeout(timer)
  const q = value.trim()
  if (q.length < 2) {
    results.value = []
    status.value = 'idle'
    return
  }
  // Debounce: only search once the user stops typing for 300 ms.
  timer = setTimeout(async () => {
    const request = ++latest
    status.value = 'loading'
    try {
      const found = await $fetch<WorkSearchResult[]>('/api/search', { query: { q } })
      if (request === latest) {
        results.value = found
        status.value = 'idle'
      }
    }
    catch {
      if (request === latest) status.value = 'error'
    }
  }, 300)
})

function choose(work: WorkSearchResult) {
  selected.value = work
  term.value = ''
  results.value = []
}

const inputId = useId()
</script>

<template>
  <div class="work-search">
    <label :for="inputId">{{ props.label }}</label>

    <div
      v-if="selected"
      class="chosen"
    >
      <div>
        <strong>{{ selected.title }}</strong>
        <span
          v-if="selected.maker"
          class="maker"
        >{{ selected.maker }}</span>
      </div>
      <button
        type="button"
        class="link"
        @click="selected = null"
      >
        Wijzig
      </button>
    </div>

    <template v-else>
      <input
        :id="inputId"
        v-model="term"
        type="search"
        autocomplete="off"
        placeholder="Titel of maker, bv. ‘vaas’ of ‘Wolfers’"
      >
      <p
        v-if="status === 'loading'"
        class="hint"
      >
        Zoeken…
      </p>
      <p
        v-else-if="status === 'error'"
        class="hint error"
      >
        De collectie is niet bereikbaar.
      </p>
      <p
        v-else-if="term.trim().length >= 2 && !results.length"
        class="hint"
      >
        Geen werken gevonden.
      </p>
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
            <strong>{{ work.title }}</strong>
            <span
              v-if="work.maker"
              class="maker"
            >{{ work.maker }}</span>
          </button>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.work-search { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
label { font-weight: 600; }
input {
  width: 100%;
  padding: 0.6rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  font: inherit;
  background: #fff;
}
input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.results {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 16rem;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
}
.results button {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 0.5rem 0.75rem;
  border: 0;
  border-bottom: 1px solid var(--line);
  background: none;
  text-align: left;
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
.chosen div { display: flex; flex-direction: column; }
.maker { color: var(--muted); font-size: 0.875rem; }
.hint { margin: 0; color: var(--muted); font-size: 0.875rem; }
.hint.error { color: var(--error-fg); }
.link { border: 0; background: none; color: var(--accent); text-decoration: underline; padding: 0; }
</style>
