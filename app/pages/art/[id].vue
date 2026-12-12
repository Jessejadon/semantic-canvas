<script setup lang="ts">
// Server-rendered, so link previews, feed readers and Webmention discovery see everything without JavaScript.
// The page is an h-entry (microformats), so Webmention receivers find its title, author, date and image.
import type { ArtworkShare } from '#shared/types/activitypub'
import type { Artwork } from '#shared/types/artwork'
import type { Mention, SentMention } from '#shared/types/webmention'

const id = useRoute().params.id as string
const { data } = await useFetch<{
  artwork: Artwork
  jsonld: unknown
  mentions: Mention[]
  sent: SentMention[]
  share: ArtworkShare | null
}>(
  `/api/artworks/${encodeURIComponent(id)}`,
)
if (!data.value) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden', fatal: true })

const artwork = computed(() => data.value!.artwork)
const jsonld = computed(() => data.value!.jsonld)
const credits = computed(() => photoCreditsOf(artwork.value.route))

useArtworkHead(artwork, jsonld)
</script>

<template>
  <div class="stack h-entry">
    <ArtworkHeader :artwork="artwork" />

    <ClientOnly>
      <SemanticCanvas
        :route="artwork.route"
        :positions="artwork.positions"
        :credits="false"
      />
      <template #fallback>
        <img
          class="still u-photo"
          :src="artwork.imageUrl"
          :alt="artworkAlt(artwork)"
        >
      </template>
    </ClientOnly>

    <div class="actions">
      <FediverseShare
        :artwork-id="artwork.id"
        :initial="data!.share"
      />
      <ClientOnly>
        <PodSave :artwork-id="artwork.id" />
      </ClientOnly>
      <p class="links">
        <IconLink
          :to="artwork.imageUrl"
          icon="lucide:download"
          external
          :download="`semantic-canvas-${artwork.id}.png`"
        >
          PNG
        </IconLink>
        <!-- Saved artworks never change; a new arrangement becomes a new artwork. -->
        <IconLink
          :to="{ path: '/', query: { variant: artwork.id } }"
          icon="lucide:copy-plus"
        >
          Maak een variant
        </IconLink>
      </p>
    </div>

    <RouteView :route="artwork.route" />

    <ArtworkMentions
      :target="artwork.url"
      :mentions="data!.mentions"
      :sent="data!.sent"
    />

    <FoldSection
      v-if="credits.length"
      class="credits"
      title="Fotocredits"
      icon="lucide:camera"
    >
      <template #summary>
        <AppPill>{{ credits.length }}</AppPill>
      </template>
      <PhotoCreditList
        :credits="credits"
        link-works
      />
    </FoldSection>

    <DebugPanel :data="jsonld" />
  </div>
</template>

<style scoped>
.still { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 8px; }
.actions {
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1.5rem;
  margin: -0.75rem 0 0; padding: 0.75rem 1rem; border: 1px solid var(--line); border-radius: 8px;
}
.links { display: flex; gap: 1.25rem; margin: 0 0 0 auto; }
.credits { font-size: 0.875rem; }
</style>
