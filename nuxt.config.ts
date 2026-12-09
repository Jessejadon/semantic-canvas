// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/icon'],
  // Atomic design folders (atoms/, molecules/, organisms/) without prefixing the component names.
  components: [{ path: '~/components', pathPrefix: false }],
  devtools: { enabled: true },

  // Every value can be overridden in .env with NUXT_<KEY> (see .env.example).
  runtimeConfig: {
    sparql: {
      // Design Museum Gent data lives on the Stad Gent Virtuoso endpoint (docs/sparql-research.md §1).
      dmgEndpoint: 'https://stad.gent/sparql',
      dmgGraph: 'http://stad.gent/ldes/dmg',
      dmgTimeoutMs: 30000,
      // Official Wikidata endpoint first; QLever only on HTTP 429/5xx, never after a timeout (§8, §9c).
      wikidataEndpoint: 'https://query.wikidata.org/sparql',
      wikidataFallbackEndpoint: 'https://qlever.dev/api/wikidata',
      wikidataTimeoutMs: 5000,
      // Minimum gap between two Wikidata requests: bursts get HTTP 429.
      wikidataMinIntervalMs: 400,
      // Wikimedia asks for a descriptive User-Agent. Put contact details here via .env, not in code.
      userAgent: 'SemanticCanvas/0.1 (student project)',
    },
    public: {
      siteUrl: 'http://localhost:3000',
    },
  },
  compatibilityDate: '2025-07-15',

  // Route cache (server/utils/sparql/cache.ts) on disk, so it survives restarts. .data/ is gitignored.
  nitro: {
    storage: { cache: { driver: 'fs', base: './.data/cache' } },
    devStorage: { cache: { driver: 'fs', base: './.data/cache' } },
  },

  // Formatting rules (@stylistic) on top of the code-quality rules: 2 spaces, single quotes, no semicolons.
  eslint: { config: { stylistic: true } },

  // Iconify icons via <Icon name="lucide:…" />, served from the installed @iconify-json/lucide set
  // (no requests to the public Iconify API at runtime).
  icon: {
    clientBundle: { scan: true },
    fallbackToApi: false,
    serverBundle: { collections: ['lucide'] },
  },
})
