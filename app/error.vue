<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)

useHead({ title: () => `${notFound.value ? 'Niet gevonden' : 'Fout'} · Semantic Canvas` })
</script>

<template>
  <NuxtLayout>
    <div class="error">
      <p class="code">
        {{ props.error.statusCode }}
      </p>
      <h1>{{ notFound ? 'Deze pagina bestaat niet' : 'Er ging iets mis' }}</h1>
      <p>
        {{ notFound
          ? 'Misschien is de link onvolledig, of bestaat dit kunstwerk niet.'
          : props.error.statusMessage || 'Probeer het later opnieuw.' }}
      </p>
      <AppButton
        variant="primary"
        @click="clearError({ redirect: '/' })"
      >
        Naar Semantic Canvas
      </AppButton>
    </div>
  </NuxtLayout>
</template>

<style scoped>
.error { max-width: 36rem; padding-top: 2rem; }
h1 { margin: 0.25rem 0 0.5rem; }
p { color: var(--muted); }
.code { margin: 0; font-variant-numeric: tabular-nums; }
</style>
