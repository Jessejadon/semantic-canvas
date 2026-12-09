import type { WorkSearchResult } from '#shared/types/route'

const DEBOUNCE_MS = 300
const MIN_LENGTH = 2

/** Debounced search in the DMG collection. Only the latest request may set the results. */
export function useWorkSearch() {
  const term = ref('')
  const results = ref<WorkSearchResult[]>([])
  const status = ref<'idle' | 'loading' | 'error'>('idle')
  const searched = computed(() => term.value.trim().length >= MIN_LENGTH)
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0

  watch(term, (value) => {
    clearTimeout(timer)
    const q = value.trim()
    if (q.length < MIN_LENGTH) {
      results.value = []
      status.value = 'idle'
      return
    }
    timer = setTimeout(async () => {
      const request = ++latest
      status.value = 'loading'
      try {
        const found = await $fetch<WorkSearchResult[]>('/api/search', { query: { q } })
        if (request !== latest) return
        results.value = found
        status.value = 'idle'
      }
      catch {
        if (request === latest) status.value = 'error'
      }
    }, DEBOUNCE_MS)
  })

  function clear() {
    term.value = ''
    results.value = []
  }

  onBeforeUnmount(() => clearTimeout(timer))

  return { term, results, status, searched, clear }
}
