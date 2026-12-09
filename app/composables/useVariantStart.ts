import type { Artwork, NodePosition } from '#shared/types/artwork'
import type { Route } from '#shared/types/route'

type RouteSearch = ReturnType<typeof useRouteSearch>

interface Variant {
  from: string
  to: string
  source: Route['source']
  positions?: NodePosition[]
}

/**
 * `/?variant=<id>`: search the same route as that artwork and start the canvas from its composition.
 * Returns the composition, but only while the shown route is still the variant's own.
 */
export function useVariantStart(search: RouteSearch) {
  const variant = ref<Variant | null>(null)

  const startPositions = computed(() => {
    const route = search.result.value?.route
    const v = variant.value
    const same = route && v && route.source === v.source && route.nodes[0]?.id === v.from && route.nodes.at(-1)?.id === v.to
    return same ? v.positions : undefined
  })

  onMounted(async () => {
    const id = useRoute().query.variant
    if (typeof id !== 'string') return
    // A reload must not start the variant again.
    await navigateTo('/', { replace: true })
    try {
      const { artwork } = await $fetch<{ artwork: Artwork }>(`/api/artworks/${encodeURIComponent(id)}`)
      const start = artwork.route.nodes[0]!
      const end = artwork.route.nodes.at(-1)!
      variant.value = { from: start.id, to: end.id, source: artwork.source, positions: artwork.positions }
      search.from.value = { id: start.id, title: start.label }
      search.to.value = { id: end.id, title: end.label }
      search.source.value = artwork.source
      // Let the source watcher see an idle search first, so the route is searched once.
      await nextTick()
      search.findRoute()
    }
    catch {
      search.failure.value = { reason: 'upstream', message: 'Dit kunstwerk kon niet geladen worden om er een variant van te maken.' }
    }
  })

  return { startPositions }
}
