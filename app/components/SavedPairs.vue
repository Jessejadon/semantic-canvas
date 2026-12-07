<script setup lang="ts">
import type { SavedPair } from '#shared/types/route'

/** `open`: unfolded on load. The page folds the list away while a route is shown; the user can still toggle it. */
const props = defineProps<{ open?: boolean }>()
const emit = defineEmits<{ open: [pair: SavedPair] }>()

const { pairs, loaded, remove } = useSavedPairs()

const dateFormat = new Intl.DateTimeFormat('nl-BE', { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<template>
  <details
    class="saved"
    :open="props.open"
  >
    <summary>
      <h2>
        <Icon
          name="lucide:chevron-right"
          class="chevron"
        />
        <Icon name="lucide:bookmark" />
        Bewaarde verbindingen
        <span
          v-if="loaded && pairs.length"
          class="count"
        >{{ pairs.length }}</span>
      </h2>
    </summary>

    <!-- Nothing until localStorage is read in the browser, so the empty hint never flashes. -->
    <template v-if="loaded">
      <p
        v-if="!pairs.length"
        class="hint"
      >
        Nog niets bewaard. Kies twee werken en klik op ‘Bewaar verbinding’.
      </p>
      <ul v-else>
        <li
          v-for="pair in pairs"
          :key="pair.from.id + pair.to.id"
        >
          <button
            type="button"
            class="open"
            :title="`Zoek de route van ‘${pair.from.title}’ naar ‘${pair.to.title}’`"
            @click="emit('open', pair as SavedPair)"
          >
            <span class="work">
              <strong>{{ pair.from.title }}</strong>
              <span
                v-if="pair.from.maker"
                class="maker"
              >{{ pair.from.maker }}</span>
            </span>
            <Icon
              name="lucide:arrow-right"
              class="arrow"
            />
            <span class="work">
              <strong>{{ pair.to.title }}</strong>
              <span
                v-if="pair.to.maker"
                class="maker"
              >{{ pair.to.maker }}</span>
            </span>
            <time
              class="date"
              :datetime="pair.savedAt"
            >{{ dateFormat.format(new Date(pair.savedAt)) }}</time>
          </button>
          <button
            type="button"
            class="remove"
            :aria-label="`Verwijder ‘${pair.from.title}’ → ‘${pair.to.title}’`"
            @click="remove(pair as SavedPair)"
          >
            <Icon name="lucide:trash-2" />
          </button>
        </li>
      </ul>
    </template>
  </details>
</template>

<style scoped>
.saved summary { cursor: pointer; list-style: none; }
.saved summary::-webkit-details-marker { display: none; }
.saved[open] summary { margin-bottom: 0.5rem; }
h2 { display: flex; align-items: center; gap: 0.4rem; margin: 0; font-size: 1rem; }
.chevron { transition: transform 0.15s; }
.saved[open] .chevron { transform: rotate(90deg); }
.count {
  padding: 0 0.45rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.8rem;
}
.hint { margin: 0; color: var(--muted); font-size: 0.875rem; }
ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.4rem; }
li { display: flex; align-items: stretch; gap: 0.4rem; }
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
  text-align: left;
}
.open:hover, .open:focus-visible { border-color: var(--accent); background: var(--accent-soft); outline: none; }
.work { display: flex; flex-direction: column; min-width: 0; }
.work strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.maker, .date { color: var(--muted); font-size: 0.8rem; }
.arrow { color: var(--muted); }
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
