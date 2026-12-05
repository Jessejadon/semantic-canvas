// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint'],
  devtools: { enabled: true },
  compatibilityDate: '2025-07-15',
  // Formatting rules (@stylistic) on top of the code-quality rules: 2 spaces, single quotes, no semicolons.
  eslint: { config: { stylistic: true } },
})
