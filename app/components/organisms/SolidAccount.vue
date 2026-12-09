<script setup lang="ts">
const { state, login, logout } = useSolid()
const choosing = ref(false)
const issuer = ref(SOLID_ISSUERS[0]!)
const busy = ref(false)

async function start() {
  busy.value = true
  await login(issuer.value.trim()).catch(() => (busy.value = false))
}
</script>

<template>
  <div class="solid-account">
    <template v-if="state.status === 'loggedIn' && state.webId">
      <a
        :href="state.webId"
        class="me"
        target="_blank"
        rel="noopener"
      >
        <Icon name="lucide:circle-user" />
        {{ state.profile?.name }}
      </a>
      <TextButton @click="logout">
        Uitloggen
      </TextButton>
    </template>

    <form
      v-else-if="state.status === 'loggedOut' && choosing"
      class="issuer"
      @submit.prevent="start"
    >
      <label for="solid-issuer">Pod-provider</label>
      <input
        id="solid-issuer"
        v-model="issuer"
        type="url"
        list="solid-issuers"
        required
      >
      <datalist id="solid-issuers">
        <option
          v-for="option in SOLID_ISSUERS"
          :key="option"
          :value="option"
        />
      </datalist>
      <AppButton
        type="submit"
        size="sm"
        variant="primary"
        :icon="busy ? 'lucide:loader' : 'lucide:log-in'"
        :disabled="busy"
      >
        Inloggen
      </AppButton>
      <TextButton @click="choosing = false">
        Annuleren
      </TextButton>
    </form>

    <AppButton
      v-else-if="state.status === 'loggedOut'"
      size="sm"
      icon="lucide:log-in"
      @click="choosing = true"
    >
      Inloggen met Solid
    </AppButton>
  </div>
</template>

<style scoped>
.solid-account, .issuer { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; }
.me { display: inline-flex; align-items: center; gap: 0.35rem; color: var(--fg); text-decoration: none; font-weight: 600; }
.me:hover { text-decoration: underline; }
label { color: var(--muted); font-size: 0.875rem; }
input {
  width: 15rem; padding: 0.3rem 0.5rem; border: 1px solid var(--line); border-radius: 6px;
  background: var(--surface); color: var(--fg); font: inherit; font-size: 0.875rem;
}
</style>
