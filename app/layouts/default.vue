<template>
  <div>
    <SiteHeader />
    <main class="page">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.page { max-width: 60rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
</style>
