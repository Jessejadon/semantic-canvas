export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/icon'],
  // Atomic design folders, without prefixing the component names.
  components: [{ path: '~/components', pathPrefix: false }],
  devtools: { enabled: true },

  app: {
    head: {
      htmlAttrs: { lang: 'nl' },
      link: [
        { rel: 'alternate', type: 'application/rss+xml', title: 'Semantic Canvas', href: '/feed.xml' },
        // The .ico is for browsers and feed readers that can't use the SVG.
        { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },

  // Overridable in .env with NUXT_<KEY>.
  runtimeConfig: {
    activitypub: {
      // PEM from `pnpm ap:keygen`. Secret: only ever in .env.
      privateKey: '',
      // Or a path to the PEM (relative to the app root), for hosts that cap variables at 255 characters.
      privateKeyFile: '',
      // The Fediverse account every shared artwork is delivered to (not mentioned), e.g. @you@mastodon.social.
      targetAccount: '',
    },
    fetch: {
      // Comma-separated host:port pairs that may sit on a local address, e.g. a local Mastodon. Empty in production.
      privateHosts: '',
    },
    sparql: {
      dmgEndpoint: 'https://stad.gent/sparql',
      dmgGraph: 'http://stad.gent/ldes/dmg',
      dmgTimeoutMs: 30000,
      wikidataEndpoint: 'https://query.wikidata.org/sparql',
      wikidataFallbackEndpoint: 'https://qlever.dev/api/wikidata',
      wikidataTimeoutMs: 5000,
      // Bursts get HTTP 429.
      wikidataMinIntervalMs: 400,
      // Contact details belong in .env, not in code.
      userAgent: 'SemanticCanvas/0.1 (student project)',
    },
    webmention: {
      // A page that gets a Webmention from every newly saved artwork, e.g. your blog.
      pingTarget: '',
    },
    public: {
      siteUrl: 'http://localhost:3000',
    },
  },
  // Webmention discovery also works for clients that only read headers.
  routeRules: {
    '/art/**': { headers: { Link: '</webmention>; rel="webmention"' } },
  },
  compatibilityDate: '2025-07-15',

  // On disk, so the route cache survives restarts.
  nitro: {
    storage: { cache: { driver: 'fs', base: './.data/cache' } },
    devStorage: { cache: { driver: 'fs', base: './.data/cache' } },
  },

  eslint: { config: { stylistic: true } },

  // Served from the installed lucide set: no requests to the Iconify API.
  icon: {
    clientBundle: { scan: true },
    fallbackToApi: false,
    serverBundle: { collections: ['lucide'] },
  },
})
