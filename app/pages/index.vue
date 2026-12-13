<script setup lang="ts">
import type { SavedPair } from '#shared/types/route'

useHead({ title: 'Semantic Canvas' })

const search = useRouteSearch()
const { from, to, source, loading, elapsed, result, failure, findRoute } = search
const route = computed(() => result.value?.route)
const artwork = useArtworkSave(route)
const { startPositions } = useVariantStart(search)

function openPair(pair: SavedPair) {
  from.value = { ...pair.from }
  to.value = { ...pair.to }
  findRoute()
}
</script>

<template>
  <div class="stack">
    <header>
      <h1>Semantic Canvas</h1>
      <p>Kies twee werken uit de collectie van Design Museum Gent en ontdek de semantische route die ze verbindt.</p>
    </header>

    <RouteSearchForm
      v-model:from="from"
      v-model:to="to"
      v-model:source="source"
      :busy="loading"
      @search="findRoute"
    />

    <p
      v-if="loading"
      class="status"
      role="status"
    >
      Route zoeken in {{ SOURCE_NAME[source] }}…
      <!-- A live region: the ticking seconds would be read out ten times a second. -->
      <span aria-hidden="true">{{ elapsed.toFixed(1) }} s</span>
    </p>

    <RouteFailure
      v-if="failure"
      :failure="failure"
      :source="source"
      @show-dmg="source = 'dmg'"
    />

    <template v-if="route">
      <HintText v-if="route.stats.labelsMissing">
        Sommige Wikidata-labels konden niet geladen worden; je ziet hun Q-nummer. Zoek de route opnieuw om het nog eens te proberen.
      </HintText>
      <SemanticCanvas
        :route="route"
        :positions="startPositions"
        @ready="artwork.attachCanvas"
      />
      <ArtworkSaveBar
        :state="artwork.state.value"
        :error="artwork.error.value"
        :page="artwork.page.value"
        :disabled="route.stats.labelsMissing"
        @save="artwork.save"
      />
      <ClientOnly>
        <PodSave
          v-if="artwork.id.value"
          :artwork-id="artwork.id.value"
          auto
        />
      </ClientOnly>
    </template>

    <SavedPairs
      :open="!result && !loading"
      @open="openPair"
    />

    <template v-if="result">
      <RouteView :route="result.route" />
      <DebugPanel :data="result.jsonld" />
    </template>
  </div>
</template>

<style scoped>
h1 { margin: 0; font-size: 2rem; }
header p { margin: 0.25rem 0 0; color: var(--muted); }
.status { margin: 0; color: var(--muted); font-variant-numeric: tabular-nums; }
</style>
