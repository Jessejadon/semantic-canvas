import type { Ref } from 'vue'
import type { Artwork } from '#shared/types/artwork'

/** Title, link-preview tags, Webmention endpoint and JSON-LD of an artwork, all in the server-rendered HTML. */
export function useArtworkHead(artwork: Ref<Artwork>, jsonld: Ref<unknown>) {
  const route = computed(() => artwork.value.route)
  const description = computed(() => `Een semantische route in ${route.value.hops} stappen via ${hopTypesLabel(route.value)}, `
    + `gevonden in ${SOURCE_NAME[route.value.source]} en als generatief kunstwerk opgeslagen op Semantic Canvas.`)

  useSeoMeta({
    title: () => `${artwork.value.title} · Semantic Canvas`,
    description,
    ogType: 'article',
    ogSiteName: 'Semantic Canvas',
    ogTitle: () => artwork.value.title,
    ogDescription: description,
    ogUrl: () => artwork.value.url,
    ogImage: () => artwork.value.imageUrl,
    ogImageAlt: () => artworkAlt(artwork.value),
    ogLocale: 'nl_BE',
    twitterCard: 'summary_large_image',
  })

  const { siteUrl } = useRuntimeConfig().public
  useHead({
    link: [
      { rel: 'canonical', href: () => artwork.value.url },
      { rel: 'webmention', href: `${siteUrl.replace(/\/$/, '')}/webmention` },
    ],
    script: [{
      type: 'application/ld+json',
      // Escaped so no label can close the script element early.
      innerHTML: () => JSON.stringify(jsonld.value).replace(/</g, '\\u003c'),
    }],
  })
}
