// Saved start/end pairs: in a private file in the Solid Pod when logged in, otherwise in this browser's localStorage.
import type { SavedPair, WorkSearchResult } from '#shared/types/route'

const STORAGE_KEY = 'semantic-canvas:saved-pairs'

const isWork = (value: unknown): value is WorkSearchResult =>
  typeof value === 'object' && value !== null
  && typeof (value as WorkSearchResult).id === 'string'
  && typeof (value as WorkSearchResult).title === 'string'

const isSavedPair = (value: unknown): value is SavedPair =>
  typeof value === 'object' && value !== null
  && isWork((value as SavedPair).from) && isWork((value as SavedPair).to)
  && typeof (value as SavedPair).savedAt === 'string'

/** Malformed entries (older format, manual edits) are skipped. */
function parsePairs(value: unknown): SavedPair[] {
  const list = Array.isArray(value) ? value : (value as { pairs?: unknown } | null)?.pairs
  return Array.isArray(list) ? list.filter(isSavedPair) : []
}

function readLocal(): SavedPair[] {
  try {
    return parsePairs(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'))
  }
  catch {
    return []
  }
}

function writeLocal(pairs: SavedPair[]) {
  try {
    if (pairs.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(pairs))
    else localStorage.removeItem(STORAGE_KEY)
  }
  catch (err) {
    // Private mode or full storage: keep the list for this visit only.
    console.warn('[saved-pairs] could not write localStorage:', err)
  }
}

const samePair = (pair: SavedPair, from: string, to: string) => pair.from.id === from && pair.to.id === to

const merge = (first: SavedPair[], second: SavedPair[]) =>
  [...first, ...second.filter(pair => !first.some(p => samePair(p, pair.from.id, pair.to.id)))]
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))

interface PairsState {
  pairs: SavedPair[]
  where: 'local' | 'pod'
  /** 'local' or the WebID whose Pod was read; null until the first read. */
  loadedFor: string | null
  error: string
}

// Shared by every component using the composable (client only): one read per session, writes one after another.
let loadingFor: string | null = null
let podWrites = Promise.resolve()

export function useSavedPairs() {
  const { state: solid, authFetch } = useSolid()
  const store = useState<PairsState>('saved-pairs', () => ({ pairs: [], where: 'local', loadedFor: null, error: '' }))

  const wanted = () => (solid.value.status === 'loggedIn' ? solid.value.webId : solid.value.status === 'loggedOut' ? 'local' : null)
  const loaded = computed(() => store.value.loadedFor !== null && store.value.loadedFor === wanted())

  async function load() {
    const want = wanted()
    if (!want || store.value.loadedFor === want || loadingFor === want) return
    loadingFor = want
    try {
      const podRoot = solid.value.profile?.podRoot
      if (want === 'local' || !podRoot) {
        store.value = { pairs: readLocal(), where: 'local', loadedFor: want, error: '' }
        return
      }
      const fetch = await authFetch()
      const local = readLocal()
      const pairs = merge(parsePairs(await readPodPairs(podRoot, fetch)), local)
      store.value = { pairs, where: 'pod', loadedFor: want, error: '' }
      // Pairs saved in this browser before logging in move into the Pod.
      if (local.length) {
        await writePodPairs(podRoot, pairs, fetch)
        writeLocal([])
      }
    }
    catch (err) {
      console.error('[saved-pairs]', err)
      store.value = {
        pairs: readLocal(),
        where: 'local',
        loadedFor: want,
        error: 'Je Pod kon niet gelezen worden; je ziet en bewaart de verbindingen van deze browser.',
      }
    }
    finally {
      loadingFor = null
    }
  }

  onMounted(() => watch(wanted, load, { immediate: true }))

  function write(next: SavedPair[]) {
    store.value.pairs = next
    const podRoot = solid.value.profile?.podRoot
    if (store.value.where === 'local' || !podRoot) return writeLocal(next)
    podWrites = podWrites
      .then(async () => {
        await writePodPairs(podRoot, next, await authFetch())
        store.value.error = ''
      })
      .catch((err) => {
        console.error('[saved-pairs]', err)
        store.value.error = 'Opslaan in je Pod is mislukt. Probeer het opnieuw.'
      })
  }

  const isSaved = (from: string, to: string) => store.value.pairs.some(pair => samePair(pair, from, to))

  function save(from: WorkSearchResult, to: WorkSearchResult) {
    if (isSaved(from.id, to.id)) return
    write([{ from, to, savedAt: new Date().toISOString() }, ...store.value.pairs])
  }

  function remove(pair: SavedPair) {
    write(store.value.pairs.filter(p => !samePair(p, pair.from.id, pair.to.id)))
  }

  return {
    pairs: computed(() => store.value.pairs),
    where: computed(() => store.value.where),
    error: computed(() => store.value.error),
    loaded,
    isSaved,
    save,
    remove,
  }
}
