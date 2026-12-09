<script setup lang="ts">
import type { CanvasApi } from '~/components/SemanticCanvas.client.vue'
import type { Artwork } from '#shared/types/artwork'
import type { DataSource, PathErrorData, Route, SavedPair, WorkSearchResult } from '#shared/types/route'

useHead({ title: 'Semantic Canvas' })

interface PathResponse {
  route: Route
  jsonld: unknown
}

const from = ref<WorkSearchResult | null>(null)
const to = ref<WorkSearchResult | null>(null)
const source = ref<DataSource>('dmg')

const loading = ref(false)
const elapsed = ref(0)
const result = ref<PathResponse | null>(null)
const failure = ref<PathErrorData | null>(null)

const FAILURE_TITLE: Record<PathErrorData['reason'], string> = {
  timeout: 'Time-out',
  noRoute: 'Geen route',
  noWikidataLink: 'Geen Wikidata-koppeling',
  noWikidataRoute: 'Geen route via Wikidata',
  upstream: 'Fout',
  badRequest: 'Fout',
}

const validPair = computed(() => !!from.value && !!to.value && from.value.id !== to.value.id)
const canSearch = computed(() => validPair.value && !loading.value)

const savedPairs = useSavedPairs()
const pairSaved = computed(() => !!from.value && !!to.value && savedPairs.isSaved(from.value.id, to.value.id))

function savePair() {
  if (from.value && to.value && validPair.value) savedPairs.save(from.value, to.value)
}

/** Open a saved pair: fill both works and search the route in the source that is selected now. */
function openPair(pair: SavedPair) {
  from.value = { ...pair.from }
  to.value = { ...pair.to }
  findRoute()
}

// ---- save the canvas as a public artwork
let canvasApi: CanvasApi | undefined
function onCanvasReady(api: CanvasApi) {
  canvasApi = api
}
const artworkState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const artworkError = ref('')
/** The page of the artwork just saved. */
const artworkPage = ref('')
// A new route is a new composition: it can be saved again.
watch(result, () => {
  artworkState.value = 'idle'
  artworkError.value = ''
  artworkPage.value = ''
})

async function saveArtwork() {
  const route = result.value?.route
  if (!route || !canvasApi || artworkState.value === 'saving') return
  artworkState.value = 'saving'
  artworkError.value = ''
  try {
    const { png, positions } = await canvasApi.exportArtwork()
    const saved = await $fetch('/api/artworks', {
      method: 'POST',
      body: { from: route.nodes[0]!.id, to: route.nodes.at(-1)!.id, source: route.source, png, positions },
    })
    if (result.value?.route !== route) return
    artworkState.value = 'saved'
    artworkPage.value = `/art/${saved.id}`
  }
  catch (err) {
    if (result.value?.route !== route) return
    artworkState.value = 'error'
    artworkError.value = (err as { statusMessage?: string }).statusMessage ?? 'Het kunstwerk kon niet worden opgeslagen.'
  }
}

let ticker: ReturnType<typeof setInterval> | undefined
/** The running request. A new search aborts it, so a late answer can never overwrite a newer one. */
let pending: AbortController | undefined

async function findRoute() {
  if (!from.value || !to.value) return
  pending?.abort()
  const request = new AbortController()
  pending = request
  loading.value = true
  failure.value = null
  result.value = null
  clearInterval(ticker)
  const started = Date.now()
  elapsed.value = 0
  ticker = setInterval(() => (elapsed.value = (Date.now() - started) / 1000), 100)
  try {
    const response = await $fetch<PathResponse>('/api/path', {
      method: 'POST',
      body: { from: from.value.id, to: to.value.id, source: source.value },
      signal: request.signal,
    })
    if (pending === request) result.value = response
  }
  catch (err) {
    if (pending !== request) return
    const data = (err as { data?: { data?: PathErrorData } }).data?.data
    failure.value = data ?? { reason: 'upstream', message: 'Er ging iets mis bij het zoeken naar een route.' }
  }
  finally {
    if (pending === request) {
      clearInterval(ticker)
      loading.value = false
      pending = undefined
    }
  }
}

// Goal 3: switching the source recomputes the route for the same two works, also in the middle of a search.
// The abandoned search keeps running on the server and lands in its cache, so switching back is quick.
watch(source, () => {
  if (loading.value || result.value || failure.value) findRoute()
})

// ---- "Maak een variant" on an artwork page: /?variant=<id> opens the same two works and source, and starts the
// canvas from that artwork's composition. Saving creates a new artwork; the original never changes.
const variant = ref<Pick<Artwork, 'source' | 'positions'> & { from: string, to: string } | null>(null)
/** The composition to start from, only for the variant's own route (not after switching source or works). */
const startPositions = computed(() => {
  const route = result.value?.route
  const v = variant.value
  return route && v && route.source === v.source && route.nodes[0]?.id === v.from && route.nodes.at(-1)?.id === v.to
    ? v.positions
    : undefined
})

onMounted(async () => {
  const id = useRoute().query.variant
  if (typeof id !== 'string') return
  // The address stays clean: reloading the page should not start the variant again.
  await navigateTo('/', { replace: true })
  try {
    const { artwork } = await $fetch<{ artwork: Artwork }>(`/api/artworks/${encodeURIComponent(id)}`)
    const start = artwork.route.nodes[0]!
    const end = artwork.route.nodes.at(-1)!
    variant.value = { from: start.id, to: end.id, source: artwork.source, positions: artwork.positions }
    from.value = { id: start.id, title: start.label }
    to.value = { id: end.id, title: end.label }
    source.value = artwork.source
    // Let the source watcher run first (nothing to redo yet), then search once.
    await nextTick()
    findRoute()
  }
  catch {
    failure.value = { reason: 'upstream', message: 'Dit kunstwerk kon niet geladen worden om er een variant van te maken.' }
  }
})

onBeforeUnmount(() => {
  clearInterval(ticker)
  pending?.abort()
})
</script>

<template>
  <main>
    <header>
      <h1>Semantic Canvas</h1>
      <p>Kies twee werken uit de collectie van Design Museum Gent en ontdek de semantische route die ze verbindt.</p>
    </header>

    <form
      class="controls"
      @submit.prevent="findRoute"
    >
      <div class="works">
        <WorkSearch
          v-model="from"
          label="Vertrekwerk"
          :exclude="to?.id"
        />
        <WorkSearch
          v-model="to"
          label="Bestemmingswerk"
          :exclude="from?.id"
        />
      </div>
      <div class="actions">
        <SourceToggle v-model="source" />
        <div class="buttons">
          <button
            type="button"
            class="save"
            :disabled="!validPair || pairSaved"
            @click="savePair"
          >
            <Icon :name="pairSaved ? 'lucide:bookmark-check' : 'lucide:bookmark-plus'" />
            {{ pairSaved ? 'Bewaard' : 'Bewaar verbinding' }}
          </button>
          <button
            type="submit"
            class="primary"
            :disabled="!canSearch"
          >
            Zoek route
          </button>
        </div>
      </div>
      <p
        v-if="from && to && from.id === to.id"
        class="hint"
      >
        Kies twee verschillende werken.
      </p>
    </form>

    <p
      v-if="loading"
      class="status"
      role="status"
    >
      Route zoeken in {{ source === 'dmg' ? 'Design Museum Gent' : 'Wikidata' }}… {{ elapsed.toFixed(1) }} s
    </p>

    <!-- Goal 2: visual warning when a Wikidata query exceeds the 5 s budget. -->
    <div
      v-if="failure?.reason === 'timeout'"
      class="alert warn"
      role="alert"
    >
      <strong class="title">
        <Icon name="lucide:triangle-alert" />
        Time-out
      </strong>
      <p>
        {{ source === 'wikidata' ? 'Wikidata' : 'Het eindpunt' }} deed er langer dan
        {{ (failure.timeoutMs ?? 5000) / 1000 }} seconden over en de query werd afgebroken.
        Probeer andere werken, of schakel over naar Design Museum Gent.
      </p>
    </div>
    <div
      v-else-if="failure"
      class="alert error"
      role="alert"
    >
      <strong>{{ FAILURE_TITLE[failure.reason] }}</strong>
      <p>{{ failure.message }}</p>
      <button
        v-if="failure.reason === 'noWikidataRoute' || failure.reason === 'noWikidataLink'"
        type="button"
        class="secondary"
        @click="source = 'dmg'"
      >
        Toon DMG-route
      </button>
    </div>

    <template v-if="result">
      <p
        v-if="result.route.stats.labelsMissing"
        class="notice"
      >
        Sommige Wikidata-labels konden niet geladen worden; je ziet hun Q-nummer. Zoek de route opnieuw om het nog eens te proberen.
      </p>
      <SemanticCanvas
        :route="result.route"
        :positions="startPositions"
        @ready="onCanvasReady"
      />
      <div class="artwork-bar">
        <button
          type="button"
          class="save"
          :disabled="artworkState === 'saving' || artworkState === 'saved' || result.route.stats.labelsMissing"
          @click="saveArtwork"
        >
          <Icon :name="artworkState === 'saved' ? 'lucide:check' : artworkState === 'saving' ? 'lucide:loader' : 'lucide:image-down'" />
          {{ artworkState === 'saved' ? 'Opgeslagen' : artworkState === 'saving' ? 'Opslaan…' : 'Opslaan als kunstwerk' }}
        </button>
        <NuxtLink
          v-if="artworkState === 'saved' && artworkPage"
          :to="artworkPage"
          class="artwork-link"
        >
          Bekijk kunstwerk
          <Icon name="lucide:arrow-right" />
        </NuxtLink>
        <span
          v-else-if="artworkState === 'error'"
          class="artwork-error"
          role="alert"
        >{{ artworkError }}</span>
        <span
          v-else
          class="hint"
        >Bewaart het canvas zoals je het nu ziet, openbaar en met de route erbij.</span>
      </div>
    </template>

    <!-- Below the canvas: the pairs to try next (folded away while a route is searched or shown), then the route as text
         and the raw JSON-LD for whoever wants the details. -->
    <SavedPairs
      :open="!result && !loading"
      @open="openPair"
    />

    <template v-if="result">
      <RouteView :route="result.route" />
      <DebugPanel :data="result.jsonld" />
    </template>
  </main>
</template>

<style scoped>
main { max-width: 60rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; display: flex; flex-direction: column; gap: 1.5rem; }
header h1 { margin: 0; font-size: 2rem; }
header p { margin: 0.25rem 0 0; color: var(--muted); }
.controls { display: flex; flex-direction: column; gap: 1rem; }
.works { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: 1rem; }
.actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
.buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.save {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.6rem 1rem;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--surface);
  color: var(--accent);
  font-weight: 600;
}
.primary {
  padding: 0.6rem 1.4rem;
  border: 0;
  border-radius: 6px;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.secondary {
  margin-top: 0.6rem;
  padding: 0.35rem 0.9rem;
  border: 1px solid currentcolor;
  border-radius: 6px;
  background: transparent;
  color: inherit;
}
.artwork-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-top: -0.75rem; }
.artwork-bar .hint { font-size: 0.875rem; }
.artwork-link { display: inline-flex; align-items: center; gap: 0.3rem; color: var(--accent); font-weight: 600; }
.artwork-error { color: var(--error-fg); font-size: 0.875rem; }
.save:disabled { opacity: 0.7; }
.hint, .status { margin: 0; color: var(--muted); }
.status { font-variant-numeric: tabular-nums; }
.notice { margin: 0; color: var(--warn-fg); font-size: 0.875rem; }
.alert { padding: 0.75rem 1rem; border-radius: 6px; }
.alert .title { display: inline-flex; align-items: center; gap: 0.35rem; }
.alert p { margin: 0.25rem 0 0; }
.alert.warn { background: var(--warn-bg); color: var(--warn-fg); border: 1px solid var(--warn-line); }
.alert.error { background: var(--error-bg); color: var(--error-fg); border: 1px solid var(--error-line); }
</style>
