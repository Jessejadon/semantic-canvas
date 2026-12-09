<template>
  <header class="site-header">
    <nav aria-label="Hoofdmenu">
      <NuxtLink
        to="/"
        class="brand"
      >
        Semantic Canvas
      </NuxtLink>
      <NuxtLink to="/galerij">
        Mijn Galerij
      </NuxtLink>
    </nav>
    <!-- The session lives in the browser only. -->
    <ClientOnly>
      <SolidAccount />
    </ClientOnly>
  </header>
</template>

<style scoped>
.site-header {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem 1.5rem;
  max-width: 60rem; margin: 0 auto; padding: 0.9rem 1.25rem; border-bottom: 1px solid var(--line);
}
nav { display: flex; align-items: baseline; gap: 1.25rem; }
a { color: var(--muted); text-decoration: none; }
a:hover, a.router-link-exact-active { color: var(--fg); }
.brand { color: var(--fg); font-weight: 700; }
</style>
