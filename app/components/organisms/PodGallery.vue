<script setup lang="ts">
const { state: solid } = useSolid()
const { items, loading, error, load } = usePodGallery()
</script>

<template>
  <section class="pod-gallery">
    <HintText v-if="solid.status === 'loggedOut'">
      Log in met Solid om je galerij te zien.
    </HintText>
    <HintText v-else-if="solid.status === 'pending' || loading">
      Je Pod lezen…
    </HintText>
    <template v-else-if="error">
      <HintText error>
        {{ error }}
      </HintText>
      <AppButton
        icon="lucide:refresh-cw"
        size="sm"
        @click="load"
      >
        Opnieuw
      </AppButton>
    </template>
    <HintText v-else-if="!items.length">
      Nog niets in je Pod.
    </HintText>
    <template v-else>
      <ul class="grid">
        <PodArtworkCard
          v-for="item in items"
          :key="item.file"
          :item="item"
        />
      </ul>
    </template>
  </section>
</template>

<style scoped>
.pod-gallery { display: flex; flex-direction: column; gap: 0.75rem; align-items: flex-start; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); gap: 1rem; width: 100%; margin: 0; padding: 0; list-style: none; }
</style>
