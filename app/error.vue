<script setup lang="ts">
// Shown for any fatal error, e.g. an unknown artwork ID (404).
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)

useHead({ title: () => `${notFound.value ? 'Niet gevonden' : 'Fout'} · Semantic Canvas` })
</script>

<template>
  <main>
    <p class="code">
      {{ props.error.statusCode }}
    </p>
    <h1>{{ notFound ? 'Deze pagina bestaat niet' : 'Er ging iets mis' }}</h1>
    <p>
      {{ notFound
        ? 'Misschien is de link onvolledig, of bestaat dit kunstwerk niet.'
        : props.error.statusMessage || 'Probeer het later opnieuw.' }}
    </p>
    <button
      type="button"
      @click="clearError({ redirect: '/' })"
    >
      Naar Semantic Canvas
    </button>
  </main>
</template>

<style scoped>
main { max-width: 36rem; margin: 0 auto; padding: 4rem 1.25rem; }
.code { margin: 0; color: var(--muted); font-variant-numeric: tabular-nums; }
h1 { margin: 0.25rem 0 0.5rem; }
p { color: var(--muted); }
button {
  margin-top: 1rem;
  padding: 0.6rem 1.2rem;
  border: 0;
  border-radius: 6px;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
</style>
