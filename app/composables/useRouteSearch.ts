import type { DataSource, PathErrorData, Route, WorkSearchResult } from '#shared/types/route'

export interface PathResponse {
  route: Route
  jsonld: unknown
}

export function useRouteSearch() {
  const from = ref<WorkSearchResult | null>(null)
  const to = ref<WorkSearchResult | null>(null)
  const source = ref<DataSource>('dmg')
  const loading = ref(false)
  const elapsed = ref(0)
  const result = ref<PathResponse | null>(null)
  const failure = ref<PathErrorData | null>(null)

  let ticker: ReturnType<typeof setInterval> | undefined
  /** A new search aborts the running one, so a late answer never overwrites a newer one. */
  let pending: AbortController | undefined

  function startClock() {
    clearInterval(ticker)
    const started = Date.now()
    elapsed.value = 0
    ticker = setInterval(() => (elapsed.value = (Date.now() - started) / 1000), 100)
  }

  async function findRoute() {
    if (!from.value || !to.value) return
    pending?.abort()
    const request = new AbortController()
    pending = request
    loading.value = true
    failure.value = null
    result.value = null
    startClock()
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

  // The abandoned search keeps running on the server and lands in its cache, so switching back is quick.
  watch(source, () => {
    if (loading.value || result.value || failure.value) findRoute()
  })

  onBeforeUnmount(() => {
    clearInterval(ticker)
    pending?.abort()
  })

  return { from, to, source, loading, elapsed, result, failure, findRoute }
}
