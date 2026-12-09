// Saved start/end pairs, in localStorage for now. All storage access lives here, so it can move to Solid later.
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
function readStorage(): SavedPair[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isSavedPair) : []
  }
  catch {
    return []
  }
}

const samePair = (pair: SavedPair, from: string, to: string) => pair.from.id === from && pair.to.id === to

export function useSavedPairs() {
  // Filled on mount: localStorage doesn't exist during server rendering.
  const pairs = useState<SavedPair[]>('saved-pairs', () => [])
  const loaded = useState('saved-pairs-loaded', () => false)

  onMounted(() => {
    if (loaded.value) return
    pairs.value = readStorage()
    loaded.value = true
  })

  function write(next: SavedPair[]) {
    pairs.value = next
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    }
    catch (err) {
      // Private mode or full storage: keep the list for this visit only.
      console.warn('[saved-pairs] could not write localStorage:', err)
    }
  }

  const isSaved = (from: string, to: string) => pairs.value.some(pair => samePair(pair, from, to))

  function save(from: WorkSearchResult, to: WorkSearchResult) {
    if (isSaved(from.id, to.id)) return
    write([{ from, to, savedAt: new Date().toISOString() }, ...pairs.value])
  }

  function remove(pair: SavedPair) {
    write(pairs.value.filter(p => !samePair(p, pair.from.id, pair.to.id)))
  }

  return { pairs: readonly(pairs), loaded: readonly(loaded), isSaved, save, remove }
}
