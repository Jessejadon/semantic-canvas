<script setup lang="ts">
// A saved artwork. Server-rendered (CLAUDE.md): the title, the PNG, the route as text, the photo credits, the
// Open Graph tags and the JSON-LD are all in the HTML the server sends, so link previews, feed readers and
// (later) Webmention discovery see them without running JavaScript. The live canvas takes over in the browser.
import type { Artwork } from '#shared/types/artwork'
import type { HopType } from '#shared/types/route'

const id = useRoute().params.id as string
const { data } = await useFetch<{ artwork: Artwork, jsonld: unknown }>(`/api/artworks/${encodeURIComponent(id)}`)
if (!data.value) throw createError({ statusCode: 404, statusMessage: 'Kunstwerk niet gevonden', fatal: true })

const artwork = computed(() => data.value!.artwork)
const route = computed(() => artwork.value.route)
const credits = computed(() => photoCreditsOf(route.value))
const sourceLabel = computed(() => route.value.source === 'dmg' ? 'Design Museum Gent' : 'Wikidata')
// One time zone on server and client, so the date is the same on both sides of hydration.
const savedOn = computed(() => new Date(artwork.value.createdAt)
  .toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' }))
/** The relationship types along the route, in order of first appearance ("techniek, materiaal en objecttype"). */
const hopTypes = computed(() => {
  const labels = [...new Set(route.value.steps.map(step => step.hop))].map((hop: HopType) => HOP_LABEL[hop])
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} en ${labels.at(-1)}` : labels[0] ?? ''
})
const description = computed(() => `Een semantische route in ${route.value.hops} stappen via ${hopTypes.value}, `
  + `gevonden in ${sourceLabel.value} en als generatief kunstwerk opgeslagen op Semantic Canvas.`)

useSeoMeta({
  title: () => `${artwork.value.title} · Semantic Canvas`,
  description,
  ogType: 'article',
  ogSiteName: 'Semantic Canvas',
  ogTitle: () => artwork.value.title,
  ogDescription: description,
  ogUrl: () => artwork.value.url,
  ogImage: () => artwork.value.imageUrl,
  ogImageAlt: () => `Generatief kunstwerk: ${route.value.nodes.map(node => node.label).join(' → ')}`,
  ogLocale: 'nl_BE',
  twitterCard: 'summary_large_image',
})
useHead({
  link: [{ rel: 'canonical', href: () => artwork.value.url }],
  script: [{
    type: 'application/ld+json',
    // "<" escaped, so no label can close the script element early.
    innerHTML: () => JSON.stringify(data.value?.jsonld).replace(/</g, '\\u003c'),
  }],
})
</script>

<template>
  <main>
    <header>
      <NuxtLink
        to="/"
        class="back"
      >
        <Icon name="lucide:arrow-left" />
        Semantic Canvas
      </NuxtLink>
      <h1>{{ artwork.title }}</h1>
      <p class="meta">
        Opgeslagen op <time :datetime="artwork.createdAt">{{ savedOn }}</time>
        · {{ route.hops }} stappen via {{ hopTypes }} · {{ sourceLabel }}
      </p>
    </header>

    <!-- The saved PNG is what the server sends; in the browser the live canvas replaces it, in the same composition. -->
    <ClientOnly>
      <SemanticCanvas
        :route="route"
        :positions="artwork.positions"
        :credits="false"
      />
      <template #fallback>
        <img
          class="still"
          :src="artwork.imageUrl"
          :alt="`Generatief kunstwerk: ${route.nodes.map(node => node.label).join(' → ')}`"
        >
      </template>
    </ClientOnly>

    <p class="actions">
      <a
        :href="artwork.imageUrl"
        :download="`semantic-canvas-${artwork.id}.png`"
      >
        <Icon name="lucide:download" />
        Download PNG
      </a>
      <!-- A saved artwork never changes (its PNG and page are shared and cached elsewhere): a new arrangement
           is a new artwork, starting from this composition on the home page. -->
      <NuxtLink :to="{ path: '/', query: { variant: artwork.id } }">
        <Icon name="lucide:copy-plus" />
        Maak een variant
      </NuxtLink>
    </p>

    <RouteView :route="route" />

    <section
      v-if="credits.length"
      class="credits"
    >
      <h2>Fotocredits</h2>
      <ul>
        <li
          v-for="credit in credits"
          :key="credit.id"
        >
          <a
            :href="credit.page"
            target="_blank"
            rel="noopener"
          >{{ credit.work }}</a>
          <template v-if="credit.credit">
            · {{ credit.credit }}
          </template>
          <template v-if="credit.license">
            · <a
              :href="credit.license"
              target="_blank"
              rel="noopener license"
            >{{ licenseLabel(credit.license) }}</a>
          </template>
        </li>
      </ul>
    </section>

    <DebugPanel :data="data!.jsonld" />
  </main>
</template>

<style scoped>
main { max-width: 60rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; display: flex; flex-direction: column; gap: 1.5rem; }
header h1 { margin: 0.5rem 0 0; font-size: 1.75rem; line-height: 1.25; }
.back { display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent); text-decoration: none; font-weight: 600; }
.back:hover { text-decoration: underline; }
.meta { margin: 0.35rem 0 0; color: var(--muted); }
.still { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 8px; }
.actions { display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; margin: -0.75rem 0 0; }
.actions a { display: inline-flex; align-items: center; gap: 0.35rem; color: var(--accent); }
.credits h2 { margin: 0 0 0.5rem; font-size: 1rem; }
.credits ul { margin: 0; padding-left: 1.1rem; color: var(--muted); font-size: 0.875rem; }
.credits a { color: var(--fg); }
</style>
