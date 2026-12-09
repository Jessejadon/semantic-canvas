<script setup lang="ts">
useHead({ title: 'Mijn Galerij · Semantic Canvas' })
</script>

<template>
  <div class="stack">
    <header>
      <h1>Mijn Galerij</h1>
      <p>De kunstwerken die je in je eigen Solid Pod bewaarde, rechtstreeks uit je Pod gelezen.</p>
    </header>
    <!-- Everything here comes from the user's Pod, which only the browser can reach. -->
    <ClientOnly>
      <PodGallery />
    </ClientOnly>
  </div>
</template>

<style scoped>
h1 { margin: 0; font-size: 2rem; }
header p { margin: 0.25rem 0 0; color: var(--muted); }
</style>
