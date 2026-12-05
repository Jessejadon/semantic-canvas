// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    // Research spikes are throwaway measurement scripts, kept as evidence for docs/sparql-research.md.
    ignores: ['docs/spikes/**'],
  },
)
