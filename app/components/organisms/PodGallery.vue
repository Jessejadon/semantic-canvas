<script setup lang="ts">
const { state: solid } = useSolid()
const { items, loading, error, load } = usePodGallery()
</script>

<template>
  <section class="pod-gallery">
    <HintText v-if="solid.status === 'loggedOut'">
      Log in met Solid (rechtsboven) om de kunstwerken in je Pod te zien.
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
      Nog niets in je Pod. Open een kunstwerk en kies "Bewaar in mijn Pod", of sla een nieuw kunstwerk op terwijl je ingelogd bent.
    </HintText>
    <template v-else>
      <HintText>
        {{ items.length }} {{ items.length === 1 ? 'kunstwerk' : 'kunstwerken' }} in <code>{{ solid.profile?.podRoot }}semantic-canvas/</code>
      </HintText>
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
code { overflow-wrap: anywhere; }
</style>
