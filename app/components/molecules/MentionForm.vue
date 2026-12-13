<script setup lang="ts">
const props = defineProps<{ target: string }>()

const { state, error, send } = useSendMention(toRef(props, 'target'))
const source = ref('')
</script>

<template>
  <form
    class="mention-form"
    @submit.prevent="send(source)"
  >
    <label for="mention-source">Reageer via Webmention</label>
    <div class="row">
      <input
        id="mention-source"
        v-model="source"
        type="url"
        placeholder="Adres van je bericht dat hiernaar linkt"
        required
      >
      <AppButton
        type="submit"
        size="sm"
        :icon="state === 'sending' ? 'lucide:loader' : 'lucide:send'"
        :disabled="state === 'sending'"
      >
        Stuur
      </AppButton>
    </div>
    <div aria-live="polite">
      <HintText v-if="state === 'accepted'">
        Ontvangen; je reactie verschijnt na de controle.
      </HintText>
      <HintText
        v-else-if="state === 'error'"
        error
      >
        {{ error }}
      </HintText>
    </div>
  </form>
</template>

<style scoped>
.mention-form { display: flex; flex-direction: column; gap: 0.4rem; margin-top: 1rem; }
label { font-weight: 600; }
.row { display: flex; flex-wrap: wrap; gap: 0.5rem; }
input {
  flex: 1 1 18rem; padding: 0.35rem 0.6rem; border: 1px solid var(--line); border-radius: 6px;
  background: var(--surface); color: var(--fg); font: inherit; font-size: 0.875rem;
}
</style>
